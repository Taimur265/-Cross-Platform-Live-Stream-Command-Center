import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../database';
import { generateToken, AuthRequest, authMiddleware } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import * as youtubeService from '../services/youtube';
import * as tiktokService from '../services/tiktok';
import { logger } from '../utils/logger';

const router = Router();

// Register new user
router.post(
  '/register',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, username, password } = req.body;

    if (!email || !username || !password) {
      throw new AppError('Email, username, and password are required', 400);
    }

    // Check if user exists
    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      throw new AppError('Email already registered', 400);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create user
    const result = await query(
      `INSERT INTO users (email, username, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id, email, username, created_at`,
      [email, username, passwordHash]
    );

    const user = result.rows[0];
    const token = generateToken({ userId: user.id, email: user.email });

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
        },
        token,
      },
    });
  })
);

// Login
router.post(
  '/login',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Email and password are required', 400);
    }

    // Find user
    const result = await query(
      'SELECT id, email, username, password_hash FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      throw new AppError('Invalid credentials', 401);
    }

    const user = result.rows[0];

    // Verify password
    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      throw new AppError('Invalid credentials', 401);
    }

    const token = generateToken({ userId: user.id, email: user.email });

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
        },
        token,
      },
    });
  })
);

// Get current user
router.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const result = await query(
      `SELECT id, email, username, youtube_tokens IS NOT NULL as youtube_connected,
              tiktok_tokens IS NOT NULL as tiktok_connected, created_at
       FROM users WHERE id = $1`,
      [req.user!.userId]
    );

    if (result.rows.length === 0) {
      throw new AppError('User not found', 404);
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  })
);

// YouTube OAuth - Get auth URL
router.get('/youtube/authorize', authMiddleware, (req: AuthRequest, res: Response) => {
  const authUrl = youtubeService.getAuthUrl();
  res.json({ success: true, data: { url: authUrl } });
});

// YouTube OAuth - Callback
router.get(
  '/youtube/callback',
  asyncHandler(async (req: Request, res: Response) => {
    const { code, state } = req.query;

    if (!code) {
      throw new AppError('Authorization code required', 400);
    }

    try {
      const tokens = await youtubeService.getTokensFromCode(code as string);

      // In a real app, you'd use the state parameter to identify the user
      // For now, we'll return the tokens to be stored client-side
      res.json({
        success: true,
        data: {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresAt: tokens.expiry_date,
        },
      });
    } catch (error) {
      logger.error('YouTube OAuth error:', error);
      throw new AppError('Failed to authenticate with YouTube', 500);
    }
  })
);

// Store YouTube tokens
router.post(
  '/youtube/tokens',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { accessToken, refreshToken, expiresAt } = req.body;

    await query(
      `UPDATE users SET youtube_tokens = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [
        JSON.stringify({ accessToken, refreshToken, expiresAt }),
        req.user!.userId,
      ]
    );

    res.json({ success: true, message: 'YouTube tokens stored' });
  })
);

// TikTok OAuth - Get auth URL
router.get('/tiktok/authorize', authMiddleware, (req: AuthRequest, res: Response) => {
  const authUrl = tiktokService.getAuthUrl();
  res.json({ success: true, data: { url: authUrl } });
});

// TikTok OAuth - Callback
router.get(
  '/tiktok/callback',
  asyncHandler(async (req: Request, res: Response) => {
    const { code } = req.query;

    if (!code) {
      throw new AppError('Authorization code required', 400);
    }

    try {
      const tokens = await tiktokService.getTokensFromCode(code as string);

      res.json({
        success: true,
        data: {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresAt,
        },
      });
    } catch (error) {
      logger.error('TikTok OAuth error:', error);
      throw new AppError('Failed to authenticate with TikTok', 500);
    }
  })
);

// Store TikTok tokens
router.post(
  '/tiktok/tokens',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { accessToken, refreshToken, expiresAt } = req.body;

    await query(
      `UPDATE users SET tiktok_tokens = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [
        JSON.stringify({ accessToken, refreshToken, expiresAt }),
        req.user!.userId,
      ]
    );

    res.json({ success: true, message: 'TikTok tokens stored' });
  })
);

// Disconnect YouTube
router.delete(
  '/youtube/disconnect',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await query(
      'UPDATE users SET youtube_tokens = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [req.user!.userId]
    );

    res.json({ success: true, message: 'YouTube disconnected' });
  })
);

// Disconnect TikTok
router.delete(
  '/tiktok/disconnect',
  authMiddleware,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await query(
      'UPDATE users SET tiktok_tokens = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [req.user!.userId]
    );

    res.json({ success: true, message: 'TikTok disconnected' });
  })
);

export default router;
