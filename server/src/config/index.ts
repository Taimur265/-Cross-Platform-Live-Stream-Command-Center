import dotenv from 'dotenv';

dotenv.config();

export const config = {
  // Server
  port: parseInt(process.env.PORT || '3001'),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',

  // Database
  database: {
    url: process.env.DATABASE_URL || 'postgresql://localhost:5432/stream_command_center',
    poolSize: parseInt(process.env.DATABASE_POOL_SIZE || '20'),
  },

  // Redis
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },

  // JWT
  jwt: {
    secret: process.env.JWT_SECRET || 'default-secret-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  // YouTube API
  youtube: {
    clientId: process.env.YOUTUBE_CLIENT_ID || '',
    clientSecret: process.env.YOUTUBE_CLIENT_SECRET || '',
    redirectUri: process.env.YOUTUBE_REDIRECT_URI || 'http://localhost:3001/api/auth/youtube/callback',
  },

  // TikTok API
  tiktok: {
    clientKey: process.env.TIKTOK_CLIENT_KEY || '',
    clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
    redirectUri: process.env.TIKTOK_REDIRECT_URI || 'http://localhost:3001/api/auth/tiktok/callback',
  },

  // AI Moderation
  perspectiveApiKey: process.env.PERSPECTIVE_API_KEY || '',

  // OBS WebSocket
  obs: {
    websocketUrl: process.env.OBS_WEBSOCKET_URL || 'ws://localhost:4455',
    password: process.env.OBS_WEBSOCKET_PASSWORD || '',
  },

  // Discord
  discord: {
    botToken: process.env.DISCORD_BOT_TOKEN || '',
    webhookUrl: process.env.DISCORD_WEBHOOK_URL || '',
  },

  // Push Notifications
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
  },

  // Rate Limiting
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  },
};
