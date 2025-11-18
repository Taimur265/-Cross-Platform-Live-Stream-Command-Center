import { Router, Response } from 'express';
import { query } from '../database';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import * as moderationService from '../services/moderation';

const router = Router();

// List moderation rules
router.get(
  '/rules',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const result = await query(
      `SELECT id, name, rule_type, pattern, action, is_active, match_count, created_at, updated_at
       FROM moderation_rules
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user!.userId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  })
);

// Create moderation rule
router.post(
  '/rules',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { name, ruleType, pattern, action, isActive = true } = req.body;

    if (!name || !ruleType || !pattern || !action) {
      throw new AppError('Name, ruleType, pattern, and action are required', 400);
    }

    const validTypes = ['word', 'regex', 'ai'];
    if (!validTypes.includes(ruleType)) {
      throw new AppError('Invalid rule type', 400);
    }

    const validActions = ['delete', 'timeout', 'ban', 'flag'];
    if (!validActions.includes(action)) {
      throw new AppError('Invalid action', 400);
    }

    // Validate regex if rule type is regex
    if (ruleType === 'regex') {
      try {
        new RegExp(pattern);
      } catch {
        throw new AppError('Invalid regex pattern', 400);
      }
    }

    const rule = await moderationService.createRule(req.user!.userId, {
      name,
      ruleType,
      pattern,
      action,
      isActive,
    });

    res.status(201).json({
      success: true,
      data: rule,
    });
  })
);

// Update moderation rule
router.put(
  '/rules/:ruleId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { ruleId } = req.params;
    const updates = req.body;

    // Verify ownership
    const existing = await query(
      'SELECT id FROM moderation_rules WHERE id = $1 AND user_id = $2',
      [ruleId, req.user!.userId]
    );

    if (existing.rows.length === 0) {
      throw new AppError('Rule not found', 404);
    }

    await moderationService.updateRule(ruleId, updates);

    res.json({
      success: true,
      message: 'Rule updated',
    });
  })
);

// Delete moderation rule
router.delete(
  '/rules/:ruleId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { ruleId } = req.params;

    // Verify ownership
    const existing = await query(
      'SELECT id FROM moderation_rules WHERE id = $1 AND user_id = $2',
      [ruleId, req.user!.userId]
    );

    if (existing.rows.length === 0) {
      throw new AppError('Rule not found', 404);
    }

    await moderationService.deleteRule(ruleId);

    res.json({
      success: true,
      message: 'Rule deleted',
    });
  })
);

// Test rule against sample text
router.post(
  '/rules/test',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { pattern, ruleType, sampleText } = req.body;

    if (!pattern || !ruleType || !sampleText) {
      throw new AppError('Pattern, ruleType, and sampleText are required', 400);
    }

    const matches = moderationService.testRule(pattern, ruleType, sampleText);

    res.json({
      success: true,
      data: { matches },
    });
  })
);

// Get moderation action log
router.get(
  '/actions/:sessionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId } = req.params;
    const limit = parseInt(req.query.limit as string) || 100;
    const offset = parseInt(req.query.offset as string) || 0;

    // Verify session ownership
    const session = await query(
      'SELECT id FROM stream_sessions WHERE id = $1 AND user_id = $2',
      [sessionId, req.user!.userId]
    );

    if (session.rows.length === 0) {
      throw new AppError('Session not found', 404);
    }

    const actions = await moderationService.getActionHistory(sessionId, {
      limit,
      offset,
    });

    res.json({
      success: true,
      data: actions,
    });
  })
);

// Timeout user
router.post(
  '/timeout',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, platform, userId, username, duration, reason } = req.body;

    if (!sessionId || !platform || !userId || !duration) {
      throw new AppError('SessionId, platform, userId, and duration are required', 400);
    }

    // Log the action
    await moderationService.logModerationAction({
      id: require('uuid').v4(),
      sessionId,
      targetUserId: userId,
      targetUsername: username || 'Unknown',
      platform,
      action: 'timeout',
      reason: reason || `Timeout for ${duration} seconds`,
      moderatorType: 'human',
      moderatorId: req.user!.userId,
      timestamp: new Date(),
    });

    res.json({
      success: true,
      message: `User timed out for ${duration} seconds`,
    });
  })
);

// Ban user
router.post(
  '/ban',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { sessionId, platform, userId, username, reason } = req.body;

    if (!sessionId || !platform || !userId) {
      throw new AppError('SessionId, platform, and userId are required', 400);
    }

    // Log the action
    await moderationService.logModerationAction({
      id: require('uuid').v4(),
      sessionId,
      targetUserId: userId,
      targetUsername: username || 'Unknown',
      platform,
      action: 'ban',
      reason: reason || 'Banned by moderator',
      moderatorType: 'human',
      moderatorId: req.user!.userId,
      timestamp: new Date(),
    });

    res.json({
      success: true,
      message: 'User banned',
    });
  })
);

export default router;
