import { Router, Response } from 'express';
import { query } from '../database';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import * as chatAggregator from '../services/chatAggregator';
import { Platform } from '../types';
import { publish, CHANNELS } from '../services/redis';

const router = Router();

// Get chat history
router.get(
  '/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = parseInt(req.query.pageSize as string) || 100;
    const offset = (page - 1) * pageSize;
    const platform = req.query.platform as string;
    const search = req.query.search as string;

    // Verify access
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    let queryText = `
      SELECT id, platform, author_id, author_name, author_badges, content,
             timestamp, moderation_status, is_highlighted, is_pinned
      FROM chat_messages
      WHERE session_id = $1
    `;
    const params: unknown[] = [sessionId];
    let paramIndex = 2;

    if (platform) {
      queryText += ` AND platform = $${paramIndex++}`;
      params.push(platform);
    }

    if (search) {
      queryText += ` AND content ILIKE $${paramIndex++}`;
      params.push(`%${search}%`);
    }

    queryText += ` ORDER BY timestamp DESC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(pageSize, offset);

    const result = await query(queryText, params);

    res.json({
      success: true,
      data: result.rows,
    });
  })
);

// Send message to specific platform
router.post(
  '/:sessionId/send',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;
    const { platform, message } = req.body;

    if (!platform || !message) {
      throw new AppError('Platform and message are required', 400);
    }

    // Verify session ownership
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2 AND end_time IS NULL',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Active session not found', 404);
    }

    await chatAggregator.sendMessage(sessionId, platform as Platform, message);

    res.json({
      success: true,
      message: 'Message sent',
    });
  })
);

// Broadcast message to all platforms
router.post(
  '/:sessionId/broadcast',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;
    const { message } = req.body;

    if (!message) {
      throw new AppError('Message is required', 400);
    }

    // Verify session ownership
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2 AND end_time IS NULL',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Active session not found', 404);
    }

    await chatAggregator.broadcastMessage(sessionId, message);

    res.json({
      success: true,
      message: 'Message broadcast to all platforms',
    });
  })
);

// Delete message
router.delete(
  '/:sessionId/message/:messageId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, messageId } = req.params;

    // Verify ownership
    const result = await query(
      `UPDATE chat_messages
       SET moderation_status = 'deleted'
       WHERE id = $1 AND session_id = $2
       RETURNING platform, platform_message_id`,
      [messageId, sessionId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Message not found', 404);
    }

    // Publish deletion event
    await publish(CHANNELS.CHAT_DELETE, { messageId, sessionId });

    res.json({
      success: true,
      message: 'Message deleted',
    });
  })
);

// Pin message
router.post(
  '/:sessionId/message/:messageId/pin',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, messageId } = req.params;

    // Unpin all other messages first
    await query(
      'UPDATE chat_messages SET is_pinned = FALSE WHERE session_id = $1',
      [sessionId]
    );

    // Pin the new message
    const result = await query(
      'UPDATE chat_messages SET is_pinned = TRUE WHERE id = $1 AND session_id = $2 RETURNING *',
      [messageId, sessionId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Message not found', 404);
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  })
);

// Highlight message
router.post(
  '/:sessionId/message/:messageId/highlight',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, messageId } = req.params;

    const result = await query(
      'UPDATE chat_messages SET is_highlighted = TRUE WHERE id = $1 AND session_id = $2 RETURNING *',
      [messageId, sessionId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Message not found', 404);
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  })
);

// Get viewer history for a user
router.get(
  '/:sessionId/user/:authorId/history',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, authorId } = req.params;

    // Get all messages from this user across all sessions
    const result = await query(
      `SELECT cm.id, cm.content, cm.timestamp, cm.platform, ss.title as session_title
       FROM chat_messages cm
       JOIN stream_sessions ss ON cm.session_id = ss.id
       WHERE cm.author_id = $1 AND ss.user_id = $2
       ORDER BY cm.timestamp DESC
       LIMIT 50`,
      [authorId, req.user!.userId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  })
);

export default router;
