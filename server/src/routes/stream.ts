import { Router, Response } from 'express';
import { query } from '../database';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';
import * as chatAggregator from '../services/chatAggregator';
import * as youtubeService from '../services/youtube';
import { loadModerationRules } from '../services/moderation';

const router = Router();

// Start new stream session
router.post(
  '/start',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { title, youtubeStreamId, tiktokRoomId } = req.body;

    // Get user tokens
    const userResult = await query(
      'SELECT youtube_tokens, tiktok_tokens FROM users WHERE id = $1',
      [req.user!.userId]
    );

    const user = userResult.rows[0];
    let youtubeChatId: string | undefined;

    // Initialize YouTube if connected
    if (youtubeStreamId && user.youtube_tokens) {
      const tokens = user.youtube_tokens;
      youtubeService.initializeYouTube(tokens.accessToken, tokens.refreshToken);
      youtubeChatId = await youtubeService.getLiveChatId(youtubeStreamId) || undefined;
    }

    // Create session
    const sessionId = uuidv4();
    await query(
      `INSERT INTO stream_sessions
       (id, user_id, title, youtube_stream_id, tiktok_stream_id, start_time)
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
      [sessionId, req.user!.userId, title, youtubeStreamId, tiktokRoomId]
    );

    // Load moderation rules
    await loadModerationRules(req.user!.userId);

    // Start chat aggregator
    await chatAggregator.startAggregator(sessionId, req.user!.userId, {
      youtubeStreamId,
      youtubeChatId,
      tiktokRoomId,
    });

    res.status(201).json({
      success: true,
      data: {
        sessionId,
        title,
        youtubeStreamId,
        tiktokRoomId,
        startTime: new Date(),
      },
    });
  })
);

// End stream session
router.post(
  '/:sessionId/end',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    // Verify ownership
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    // Stop aggregator
    chatAggregator.stopAggregator(sessionId);

    // Update session
    await query(
      'UPDATE stream_sessions SET end_time = CURRENT_TIMESTAMP WHERE id = $1',
      [sessionId]
    );

    res.json({
      success: true,
      message: 'Stream session ended',
    });
  })
);

// Get active stream status
router.get(
  '/active',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const result = await query(
      `SELECT id, title, youtube_stream_id, tiktok_stream_id, start_time,
              peak_concurrent_viewers, chat_message_count, total_earnings
       FROM stream_sessions
       WHERE user_id = $1 AND end_time IS NULL
       ORDER BY start_time DESC
       LIMIT 1`,
      [req.user!.userId]
    );

    if (result.rows.length === 0) {
      res.json({ success: true, data: null });
      return;
    }

    const session = result.rows[0];
    const viewerCount = await chatAggregator.getCurrentViewerCount(session.id);

    res.json({
      success: true,
      data: {
        ...session,
        currentViewers: viewerCount,
        isAggregatorRunning: chatAggregator.isAggregatorRunning(session.id),
      },
    });
  })
);

// List past streams
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = parseInt(req.query.pageSize as string) || 20;
    const offset = (page - 1) * pageSize;

    const result = await query(
      `SELECT id, title, start_time, end_time, youtube_stream_id, tiktok_stream_id,
              peak_concurrent_viewers, total_unique_viewers, chat_message_count, total_earnings
       FROM stream_sessions
       WHERE user_id = $1
       ORDER BY start_time DESC
       LIMIT $2 OFFSET $3`,
      [req.user!.userId, pageSize, offset]
    );

    const countResult = await query(
      'SELECT COUNT(*) FROM stream_sessions WHERE user_id = $1',
      [req.user!.userId]
    );

    const total = parseInt(countResult.rows[0].count);

    res.json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  })
);

// Get stream details
router.get(
  '/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    const result = await query(
      `SELECT * FROM stream_sessions WHERE id = $1 AND user_id = $2`,
      [sessionId, req.user!.userId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  })
);

// Get YouTube broadcasts
router.get(
  '/youtube/broadcasts',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userResult = await query(
      'SELECT youtube_tokens FROM users WHERE id = $1',
      [req.user!.userId]
    );

    if (!userResult.rows[0]?.youtube_tokens) {
      throw new AppError('YouTube not connected', 400);
    }

    const tokens = userResult.rows[0].youtube_tokens;
    youtubeService.initializeYouTube(tokens.accessToken, tokens.refreshToken);

    const broadcasts = await youtubeService.getLiveBroadcasts();

    res.json({
      success: true,
      data: broadcasts.map((b) => ({
        id: b.id,
        title: b.snippet?.title,
        status: b.status?.lifeCycleStatus,
        scheduledStartTime: b.snippet?.scheduledStartTime,
      })),
    });
  })
);

export default router;
