import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';

let publisher: Redis;
let subscriber: Redis;

export async function initializeRedis(): Promise<void> {
  const redisConfig = {
    host: new URL(config.redis.url).hostname || 'localhost',
    port: parseInt(new URL(config.redis.url).port || '6379'),
    password: config.redis.password || undefined,
    retryDelayOnFailover: 100,
    maxRetriesPerRequest: 3,
  };

  publisher = new Redis(redisConfig);
  subscriber = new Redis(redisConfig);

  publisher.on('connect', () => {
    logger.info('Redis publisher connected');
  });

  publisher.on('error', (err) => {
    logger.error('Redis publisher error:', err);
  });

  subscriber.on('connect', () => {
    logger.info('Redis subscriber connected');
  });

  subscriber.on('error', (err) => {
    logger.error('Redis subscriber error:', err);
  });

  // Test connection
  await publisher.ping();
}

export function getPublisher(): Redis {
  if (!publisher) {
    throw new Error('Redis not initialized. Call initializeRedis first.');
  }
  return publisher;
}

export function getSubscriber(): Redis {
  if (!subscriber) {
    throw new Error('Redis not initialized. Call initializeRedis first.');
  }
  return subscriber;
}

// Pub/Sub channels
export const CHANNELS = {
  CHAT_MESSAGE: 'chat:message',
  CHAT_DELETE: 'chat:delete',
  VIEWER_COUNT: 'viewer:count',
  DONATION: 'donation',
  MODERATION_ACTION: 'moderation:action',
  STREAM_HEALTH: 'stream:health',
  POLL_UPDATE: 'poll:update',
  POLL_VOTE: 'poll:vote',
  QA_QUESTION: 'qa:question',
  GIVEAWAY_UPDATE: 'giveaway:update',
  MARKER_CREATED: 'marker:created',
  ALERT: 'alert',
};

// Publish message to a channel
export async function publish(channel: string, message: unknown): Promise<void> {
  await getPublisher().publish(channel, JSON.stringify(message));
}

// Subscribe to a channel
export function subscribe(
  channel: string,
  callback: (message: unknown) => void
): void {
  const sub = getSubscriber();
  sub.subscribe(channel);
  sub.on('message', (ch, msg) => {
    if (ch === channel) {
      try {
        const parsed = JSON.parse(msg);
        callback(parsed);
      } catch (error) {
        logger.error(`Error parsing message from ${channel}:`, error);
      }
    }
  });
}

// Cache operations
export async function setCache(
  key: string,
  value: unknown,
  ttlSeconds?: number
): Promise<void> {
  const serialized = JSON.stringify(value);
  if (ttlSeconds) {
    await getPublisher().setex(key, ttlSeconds, serialized);
  } else {
    await getPublisher().set(key, serialized);
  }
}

export async function getCache<T>(key: string): Promise<T | null> {
  const value = await getPublisher().get(key);
  if (value) {
    return JSON.parse(value) as T;
  }
  return null;
}

export async function deleteCache(key: string): Promise<void> {
  await getPublisher().del(key);
}

// Session viewer tracking
export async function updateViewerCount(
  sessionId: string,
  platform: string,
  count: number
): Promise<void> {
  const key = `viewers:${sessionId}:${platform}`;
  await getPublisher().set(key, count.toString());
  await getPublisher().expire(key, 300); // 5 minute expiry
}

export async function getViewerCount(
  sessionId: string
): Promise<{ youtube: number; tiktok: number; total: number }> {
  const youtube = parseInt(
    (await getPublisher().get(`viewers:${sessionId}:youtube`)) || '0'
  );
  const tiktok = parseInt(
    (await getPublisher().get(`viewers:${sessionId}:tiktok`)) || '0'
  );
  return {
    youtube,
    tiktok,
    total: youtube + tiktok,
  };
}

// Rate limiting helper
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const current = await getPublisher().incr(key);
  if (current === 1) {
    await getPublisher().expire(key, windowSeconds);
  }
  return current <= limit;
}

export async function closeRedis(): Promise<void> {
  if (publisher) {
    await publisher.quit();
  }
  if (subscriber) {
    await subscriber.quit();
  }
  logger.info('Redis connections closed');
}
