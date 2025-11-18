import { Router, Response } from 'express';
import { query } from '../database';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import * as chatAggregator from '../services/chatAggregator';

const router = Router();

// Get real-time viewer count
router.get(
  '/viewers/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    const viewerCount = await chatAggregator.getCurrentViewerCount(sessionId);

    res.json({
      success: true,
      data: viewerCount,
    });
  })
);

// Get chat activity metrics
router.get(
  '/chat-activity/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    // Messages per minute over time
    const result = await query(
      `SELECT
         date_trunc('minute', timestamp) as minute,
         platform,
         COUNT(*) as message_count
       FROM chat_messages
       WHERE session_id = $1
       GROUP BY minute, platform
       ORDER BY minute`,
      [sessionId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  })
);

// Get earnings summary
router.get(
  '/earnings/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    // Total earnings by platform
    const byPlatform = await query(
      `SELECT platform, SUM(amount) as total, COUNT(*) as count
       FROM donations
       WHERE session_id = $1
       GROUP BY platform`,
      [sessionId]
    );

    // Top donors
    const topDonors = await query(
      `SELECT donor_id, donor_name, platform, SUM(amount) as total
       FROM donations
       WHERE session_id = $1
       GROUP BY donor_id, donor_name, platform
       ORDER BY total DESC
       LIMIT 10`,
      [sessionId]
    );

    // Total earnings
    const total = await query(
      'SELECT SUM(amount) as total FROM donations WHERE session_id = $1',
      [sessionId]
    );

    res.json({
      success: true,
      data: {
        byPlatform: byPlatform.rows,
        topDonors: topDonors.rows,
        total: parseFloat(total.rows[0]?.total || '0'),
      },
    });
  })
);

// Get stream analytics report
router.get(
  '/report/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;

    // Verify ownership
    const session = await query(
      `SELECT * FROM stream_sessions WHERE id = $1 AND user_id = $2`,
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    const sessionData = session.rows[0];

    // Viewer history
    const viewerHistory = await query(
      `SELECT youtube_viewers, tiktok_viewers, total_viewers, timestamp
       FROM viewer_count_history
       WHERE session_id = $1
       ORDER BY timestamp`,
      [sessionId]
    );

    // Chat statistics
    const chatStats = await query(
      `SELECT
         COUNT(*) as total_messages,
         COUNT(DISTINCT author_id) as unique_chatters,
         AVG(CASE WHEN sentiment_score IS NOT NULL THEN sentiment_score END) as avg_sentiment
       FROM chat_messages
       WHERE session_id = $1`,
      [sessionId]
    );

    // Chat by platform
    const chatByPlatform = await query(
      `SELECT platform, COUNT(*) as count
       FROM chat_messages
       WHERE session_id = $1
       GROUP BY platform`,
      [sessionId]
    );

    // Peak moments (by chat activity)
    const peakMoments = await query(
      `SELECT
         date_trunc('minute', timestamp) as minute,
         COUNT(*) as message_count
       FROM chat_messages
       WHERE session_id = $1
       GROUP BY minute
       ORDER BY message_count DESC
       LIMIT 5`,
      [sessionId]
    );

    // Donations summary
    const donations = await query(
      `SELECT platform, SUM(amount) as total, COUNT(*) as count
       FROM donations
       WHERE session_id = $1
       GROUP BY platform`,
      [sessionId]
    );

    // Moderation summary
    const moderation = await query(
      `SELECT action, COUNT(*) as count
       FROM moderation_actions
       WHERE session_id = $1
       GROUP BY action`,
      [sessionId]
    );

    // Calculate duration
    const duration = sessionData.end_time
      ? new Date(sessionData.end_time).getTime() - new Date(sessionData.start_time).getTime()
      : Date.now() - new Date(sessionData.start_time).getTime();

    res.json({
      success: true,
      data: {
        session: {
          id: sessionData.id,
          title: sessionData.title,
          startTime: sessionData.start_time,
          endTime: sessionData.end_time,
          duration: Math.round(duration / 1000 / 60), // in minutes
          peakViewers: sessionData.peak_concurrent_viewers,
          totalEarnings: parseFloat(sessionData.total_earnings),
        },
        viewers: {
          history: viewerHistory.rows,
          peak: sessionData.peak_concurrent_viewers,
        },
        chat: {
          total: parseInt(chatStats.rows[0]?.total_messages || '0'),
          uniqueChatters: parseInt(chatStats.rows[0]?.unique_chatters || '0'),
          averageSentiment: parseFloat(chatStats.rows[0]?.avg_sentiment || '0'),
          byPlatform: chatByPlatform.rows,
          peakMoments: peakMoments.rows,
        },
        donations: {
          byPlatform: donations.rows,
          total: parseFloat(sessionData.total_earnings),
        },
        moderation: moderation.rows,
      },
    });
  })
);

// Export stream data
router.get(
  '/export/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;
    const format = req.query.format || 'json';

    // Verify ownership
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    // Get all data
    const messages = await query(
      `SELECT * FROM chat_messages WHERE session_id = $1 ORDER BY timestamp`,
      [sessionId]
    );

    const donations = await query(
      `SELECT * FROM donations WHERE session_id = $1 ORDER BY timestamp`,
      [sessionId]
    );

    const markers = await query(
      `SELECT * FROM stream_markers WHERE session_id = $1 ORDER BY timestamp_in_stream`,
      [sessionId]
    );

    const data = {
      messages: messages.rows,
      donations: donations.rows,
      markers: markers.rows,
      exportedAt: new Date(),
    };

    if (format === 'csv') {
      // Convert to CSV format for messages
      const csvHeaders = 'timestamp,platform,author,content\n';
      const csvRows = messages.rows
        .map((m) => `${m.timestamp},${m.platform},"${m.author_name}","${m.content.replace(/"/g, '""')}"`)
        .join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=stream-${sessionId}.csv`);
      res.send(csvHeaders + csvRows);
    } else {
      res.json({
        success: true,
        data,
      });
    }
  })
);

// Compare streams
router.get(
  '/compare',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const sessionIds = (req.query.sessions as string)?.split(',');

    if (!sessionIds || sessionIds.length < 2) {
      throw new AppError('At least 2 session IDs required', 400);
    }

    const comparisons = await Promise.all(
      sessionIds.map(async (sessionId) => {
        const session = await query(
          `SELECT id, title, start_time, end_time, peak_concurrent_viewers,
                  chat_message_count, total_earnings
           FROM stream_sessions
           WHERE id = $1 AND user_id = $2`,
          [sessionId, req.user!.userId]
        );

        if (session.rows.length === 0) return null;

        return session.rows[0];
      })
    );

    res.json({
      success: true,
      data: comparisons.filter((c) => c !== null),
    });
  })
);

export default router;
