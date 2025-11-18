import { Router, Response } from 'express';
import { query } from '../database';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';
import { publish, CHANNELS } from '../services/redis';

const router = Router();

// Create poll
router.post(
  '/polls',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, question, options, duration } = req.body;

    if (!sessionId || !question || !options || !duration) {
      throw new AppError('SessionId, question, options, and duration are required', 400);
    }

    if (!Array.isArray(options) || options.length < 2) {
      throw new AppError('At least 2 options are required', 400);
    }

    const pollId = uuidv4();
    const pollOptions = options.map((text: string) => ({
      id: uuidv4(),
      text,
      votes: 0,
    }));

    await query(
      `INSERT INTO polls (id, session_id, question, options, duration, start_time, is_active)
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, TRUE)`,
      [pollId, sessionId, question, JSON.stringify(pollOptions), duration]
    );

    const poll = {
      id: pollId,
      sessionId,
      question,
      options: pollOptions,
      duration,
      startTime: new Date(),
      isActive: true,
      totalVotes: 0,
    };

    // Broadcast poll creation
    await publish(CHANNELS.POLL_UPDATE, { poll, sessionId });

    // Schedule poll end
    setTimeout(async () => {
      await query(
        'UPDATE polls SET is_active = FALSE, end_time = CURRENT_TIMESTAMP WHERE id = $1',
        [pollId]
      );

      const result = await query('SELECT * FROM polls WHERE id = $1', [pollId]);
      const endedPoll = result.rows[0];

      await publish(CHANNELS.POLL_UPDATE, {
        poll: { ...endedPoll, isActive: false },
        sessionId,
      });
    }, duration * 1000);

    res.status(201).json({
      success: true,
      data: poll,
    });
  })
);

// Get poll results
router.get(
  '/polls/:pollId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { pollId } = req.params;

    const result = await query(
      `SELECT p.*, ss.user_id
       FROM polls p
       JOIN stream_sessions ss ON p.session_id = ss.id
       WHERE p.id = $1`,
      [pollId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Poll not found', 404);
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  })
);

// Vote on poll
router.post(
  '/polls/:pollId/vote',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { pollId } = req.params;
    const { optionId, voterId, voterName, platform } = req.body;

    // Check if poll is active
    const pollResult = await query(
      'SELECT * FROM polls WHERE id = $1 AND is_active = TRUE',
      [pollId]
    );

    if (pollResult.rows.length === 0) {
      throw new AppError('Poll not found or not active', 404);
    }

    // Check for duplicate vote
    const existingVote = await query(
      'SELECT id FROM poll_votes WHERE poll_id = $1 AND voter_id = $2 AND platform = $3',
      [pollId, voterId, platform]
    );

    if (existingVote.rows.length > 0) {
      throw new AppError('Already voted', 400);
    }

    // Record vote
    await query(
      `INSERT INTO poll_votes (id, poll_id, option_id, voter_id, voter_name, platform)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [uuidv4(), pollId, optionId, voterId, voterName, platform]
    );

    // Update poll options
    const poll = pollResult.rows[0];
    const options = poll.options.map((opt: { id: string; votes: number }) => {
      if (opt.id === optionId) {
        return { ...opt, votes: opt.votes + 1 };
      }
      return opt;
    });

    await query(
      'UPDATE polls SET options = $1, total_votes = total_votes + 1 WHERE id = $2',
      [JSON.stringify(options), pollId]
    );

    // Broadcast vote
    await publish(CHANNELS.POLL_VOTE, {
      pollId,
      optionId,
      sessionId: poll.session_id,
    });

    res.json({
      success: true,
      message: 'Vote recorded',
    });
  })
);

// Start Q&A session
router.post(
  '/qa/start',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.body;

    const qaId = uuidv4();
    await query(
      'INSERT INTO qa_sessions (id, session_id, is_active) VALUES ($1, $2, TRUE)',
      [qaId, sessionId]
    );

    res.status(201).json({
      success: true,
      data: { id: qaId, sessionId, isActive: true },
    });
  })
);

// End Q&A session
router.post(
  '/qa/:qaId/end',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { qaId } = req.params;

    await query('UPDATE qa_sessions SET is_active = FALSE WHERE id = $1', [qaId]);

    res.json({
      success: true,
      message: 'Q&A session ended',
    });
  })
);

// Submit question
router.post(
  '/qa/:qaId/question',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { qaId } = req.params;
    const { authorId, authorName, platform, question } = req.body;

    const questionId = uuidv4();
    await query(
      `INSERT INTO qa_questions (id, qa_session_id, author_id, author_name, platform, question)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [questionId, qaId, authorId, authorName, platform, question]
    );

    const qaSession = await query(
      'SELECT session_id FROM qa_sessions WHERE id = $1',
      [qaId]
    );

    const newQuestion = {
      id: questionId,
      authorId,
      authorName,
      platform,
      question,
      isAnswered: false,
      isHighlighted: false,
      timestamp: new Date(),
    };

    await publish(CHANNELS.QA_QUESTION, {
      question: newQuestion,
      sessionId: qaSession.rows[0].session_id,
    });

    res.status(201).json({
      success: true,
      data: newQuestion,
    });
  })
);

// Get Q&A questions
router.get(
  '/qa/:qaId/questions',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { qaId } = req.params;

    const result = await query(
      `SELECT * FROM qa_questions WHERE qa_session_id = $1 ORDER BY timestamp DESC`,
      [qaId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  })
);

// Mark question as answered
router.post(
  '/qa/question/:questionId/answer',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { questionId } = req.params;

    await query(
      'UPDATE qa_questions SET is_answered = TRUE WHERE id = $1',
      [questionId]
    );

    res.json({
      success: true,
      message: 'Question marked as answered',
    });
  })
);

// Create giveaway
router.post(
  '/giveaways',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, title, eligibilityRules } = req.body;

    const giveawayId = uuidv4();
    await query(
      `INSERT INTO giveaways (id, session_id, title, eligibility_rules, is_active)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [giveawayId, sessionId, title, JSON.stringify(eligibilityRules || {})]
    );

    const giveaway = {
      id: giveawayId,
      sessionId,
      title,
      eligibilityRules,
      isActive: true,
      participants: [],
      winners: [],
    };

    await publish(CHANNELS.GIVEAWAY_UPDATE, { giveaway, sessionId });

    res.status(201).json({
      success: true,
      data: giveaway,
    });
  })
);

// Join giveaway
router.post(
  '/giveaways/:giveawayId/join',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { giveawayId } = req.params;
    const { userId, username, platform } = req.body;

    // Check if giveaway is active
    const giveaway = await query(
      'SELECT * FROM giveaways WHERE id = $1 AND is_active = TRUE',
      [giveawayId]
    );

    if (giveaway.rows.length === 0) {
      throw new AppError('Giveaway not found or not active', 404);
    }

    // Add participant (ignore if already joined)
    await query(
      `INSERT INTO giveaway_participants (id, giveaway_id, user_id, username, platform)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (giveaway_id, user_id, platform) DO NOTHING`,
      [uuidv4(), giveawayId, userId, username, platform]
    );

    res.json({
      success: true,
      message: 'Joined giveaway',
    });
  })
);

// Draw giveaway winners
router.post(
  '/giveaways/:giveawayId/draw',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { giveawayId } = req.params;
    const { winnerCount = 1 } = req.body;

    // Get participants
    const participants = await query(
      'SELECT * FROM giveaway_participants WHERE giveaway_id = $1',
      [giveawayId]
    );

    if (participants.rows.length === 0) {
      throw new AppError('No participants', 400);
    }

    // Randomly select winners
    const shuffled = participants.rows.sort(() => 0.5 - Math.random());
    const winners = shuffled.slice(0, Math.min(winnerCount, shuffled.length));
    const winnerIds = winners.map((w) => w.user_id);

    // Update giveaway
    await query(
      `UPDATE giveaways SET winners = $1, is_active = FALSE, ended_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [winnerIds, giveawayId]
    );

    const giveaway = await query('SELECT * FROM giveaways WHERE id = $1', [giveawayId]);

    await publish(CHANNELS.GIVEAWAY_UPDATE, {
      giveaway: { ...giveaway.rows[0], winners },
      sessionId: giveaway.rows[0].session_id,
    });

    res.json({
      success: true,
      data: { winners },
    });
  })
);

export default router;
