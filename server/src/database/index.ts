import { Pool, PoolClient } from 'pg';
import { config } from '../config';
import { logger } from '../utils/logger';

let pool: Pool;

export async function initializeDatabase(): Promise<void> {
  pool = new Pool({
    connectionString: config.database.url,
    max: config.database.poolSize,
  });

  // Test connection
  const client = await pool.connect();
  try {
    await client.query('SELECT NOW()');
    logger.info('Database connection established');

    // Run migrations
    await runMigrations(client);
  } finally {
    client.release();
  }
}

export function getPool(): Pool {
  if (!pool) {
    throw new Error('Database not initialized. Call initializeDatabase first.');
  }
  return pool;
}

export async function query(text: string, params?: unknown[]) {
  const start = Date.now();
  const result = await getPool().query(text, params);
  const duration = Date.now() - start;

  if (duration > 1000) {
    logger.warn(`Slow query (${duration}ms): ${text}`);
  }

  return result;
}

export async function getClient(): Promise<PoolClient> {
  return getPool().connect();
}

async function runMigrations(client: PoolClient): Promise<void> {
  logger.info('Running database migrations...');

  // Users table
  await client.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) UNIQUE NOT NULL,
      username VARCHAR(100) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      youtube_tokens JSONB,
      tiktok_tokens JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Stream sessions table
  await client.query(`
    CREATE TABLE IF NOT EXISTS stream_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(500),
      start_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      end_time TIMESTAMP WITH TIME ZONE,
      youtube_stream_id VARCHAR(255),
      tiktok_stream_id VARCHAR(255),
      peak_concurrent_viewers INTEGER DEFAULT 0,
      total_unique_viewers INTEGER DEFAULT 0,
      chat_message_count INTEGER DEFAULT 0,
      total_earnings DECIMAL(10, 2) DEFAULT 0,
      vod_references JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Chat messages table
  await client.query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      platform VARCHAR(20) NOT NULL,
      platform_message_id VARCHAR(255),
      author_id VARCHAR(255) NOT NULL,
      author_name VARCHAR(255) NOT NULL,
      author_badges TEXT[],
      content TEXT NOT NULL,
      timestamp TIMESTAMP(3) WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      moderation_status VARCHAR(20) DEFAULT 'approved',
      sentiment_score DECIMAL(3, 2),
      is_highlighted BOOLEAN DEFAULT FALSE,
      is_pinned BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create index for chat message queries
  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_chat_messages_session_timestamp
    ON chat_messages(session_id, timestamp DESC)
  `);

  // Moderation rules table
  await client.query(`
    CREATE TABLE IF NOT EXISTS moderation_rules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      rule_type VARCHAR(20) NOT NULL,
      pattern TEXT NOT NULL,
      action VARCHAR(20) NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      match_count INTEGER DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Moderation actions table
  await client.query(`
    CREATE TABLE IF NOT EXISTS moderation_actions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      target_user_id VARCHAR(255) NOT NULL,
      target_username VARCHAR(255) NOT NULL,
      platform VARCHAR(20) NOT NULL,
      action VARCHAR(20) NOT NULL,
      reason TEXT,
      rule_id UUID REFERENCES moderation_rules(id),
      moderator_type VARCHAR(20) NOT NULL,
      moderator_id UUID,
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      appeal_status VARCHAR(20)
    )
  `);

  // Donations table
  await client.query(`
    CREATE TABLE IF NOT EXISTS donations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      platform VARCHAR(20) NOT NULL,
      donor_id VARCHAR(255) NOT NULL,
      donor_name VARCHAR(255) NOT NULL,
      amount DECIMAL(10, 2) NOT NULL,
      currency VARCHAR(10) NOT NULL,
      message TEXT,
      gift_type VARCHAR(50) NOT NULL,
      gift_name VARCHAR(255),
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Stream markers table
  await client.query(`
    CREATE TABLE IF NOT EXISTS stream_markers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      timestamp_in_stream INTEGER NOT NULL,
      marker_type VARCHAR(20) NOT NULL,
      description TEXT,
      is_auto_generated BOOLEAN DEFAULT FALSE,
      chat_spike_data JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Polls table
  await client.query(`
    CREATE TABLE IF NOT EXISTS polls (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      options JSONB NOT NULL,
      duration INTEGER NOT NULL,
      start_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      end_time TIMESTAMP WITH TIME ZONE,
      is_active BOOLEAN DEFAULT TRUE,
      total_votes INTEGER DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Poll votes table
  await client.query(`
    CREATE TABLE IF NOT EXISTS poll_votes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      poll_id UUID REFERENCES polls(id) ON DELETE CASCADE,
      option_id VARCHAR(100) NOT NULL,
      voter_id VARCHAR(255) NOT NULL,
      voter_name VARCHAR(255) NOT NULL,
      platform VARCHAR(20) NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(poll_id, voter_id, platform)
    )
  `);

  // Q&A sessions table
  await client.query(`
    CREATE TABLE IF NOT EXISTS qa_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Q&A questions table
  await client.query(`
    CREATE TABLE IF NOT EXISTS qa_questions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      qa_session_id UUID REFERENCES qa_sessions(id) ON DELETE CASCADE,
      author_id VARCHAR(255) NOT NULL,
      author_name VARCHAR(255) NOT NULL,
      platform VARCHAR(20) NOT NULL,
      question TEXT NOT NULL,
      is_answered BOOLEAN DEFAULT FALSE,
      is_highlighted BOOLEAN DEFAULT FALSE,
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Giveaways table
  await client.query(`
    CREATE TABLE IF NOT EXISTS giveaways (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      eligibility_rules JSONB,
      winners TEXT[],
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      ended_at TIMESTAMP WITH TIME ZONE
    )
  `);

  // Giveaway participants table
  await client.query(`
    CREATE TABLE IF NOT EXISTS giveaway_participants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      giveaway_id UUID REFERENCES giveaways(id) ON DELETE CASCADE,
      user_id VARCHAR(255) NOT NULL,
      username VARCHAR(255) NOT NULL,
      platform VARCHAR(20) NOT NULL,
      joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(giveaway_id, user_id, platform)
    )
  `);

  // Stream health metrics table
  await client.query(`
    CREATE TABLE IF NOT EXISTS stream_health_metrics (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      platform VARCHAR(20) NOT NULL,
      bitrate INTEGER,
      dropped_frames INTEGER,
      fps DECIMAL(5, 2),
      audio_level DECIMAL(5, 2),
      connection_quality VARCHAR(20),
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Viewer count history table
  await client.query(`
    CREATE TABLE IF NOT EXISTS viewer_count_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID REFERENCES stream_sessions(id) ON DELETE CASCADE,
      youtube_viewers INTEGER DEFAULT 0,
      tiktok_viewers INTEGER DEFAULT 0,
      total_viewers INTEGER DEFAULT 0,
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  logger.info('Database migrations completed');
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    logger.info('Database connection closed');
  }
}
