import { logger } from '../utils/logger';
import { query } from '../database';
import { ChatMessage, Donation, Platform } from '../types';
import { publish, CHANNELS, updateViewerCount, getViewerCount } from './redis';
import * as youtubeService from './youtube';
import * as tiktokService from './tiktok';
import { moderateMessage, isSpam, containsBlockedLink } from './moderation';

interface AggregatorState {
  sessionId: string;
  userId: string;
  youtubeStreamId?: string;
  youtubeChatId?: string;
  tiktokRoomId?: string;
  isRunning: boolean;
  recentMessages: ChatMessage[];
  viewerCountInterval?: NodeJS.Timeout;
}

const aggregatorStates = new Map<string, AggregatorState>();

export async function startAggregator(
  sessionId: string,
  userId: string,
  options: {
    youtubeStreamId?: string;
    youtubeChatId?: string;
    tiktokRoomId?: string;
  }
): Promise<void> {
  logger.info(`Starting chat aggregator for session ${sessionId}`);

  const state: AggregatorState = {
    sessionId,
    userId,
    youtubeStreamId: options.youtubeStreamId,
    youtubeChatId: options.youtubeChatId,
    tiktokRoomId: options.tiktokRoomId,
    isRunning: true,
    recentMessages: [],
  };

  aggregatorStates.set(sessionId, state);

  // Start YouTube chat polling
  if (options.youtubeChatId) {
    await youtubeService.startChatPolling(
      options.youtubeChatId,
      sessionId,
      (message) => handleMessage(state, message),
      (donation) => handleDonation(state, donation)
    );
  }

  // Start TikTok chat connection
  if (options.tiktokRoomId) {
    await tiktokService.startChatConnection(
      options.tiktokRoomId,
      sessionId,
      (message) => handleMessage(state, message),
      (donation) => handleDonation(state, donation)
    );
  }

  // Start viewer count polling
  state.viewerCountInterval = setInterval(
    () => updateViewerCounts(state),
    30000 // Every 30 seconds
  );

  // Initial viewer count update
  updateViewerCounts(state);
}

export function stopAggregator(sessionId: string): void {
  const state = aggregatorStates.get(sessionId);
  if (!state) return;

  state.isRunning = false;

  // Stop YouTube polling
  if (state.youtubeChatId) {
    youtubeService.stopChatPolling(sessionId);
  }

  // Stop TikTok connection
  if (state.tiktokRoomId) {
    tiktokService.stopChatConnection(sessionId);
  }

  // Stop viewer count polling
  if (state.viewerCountInterval) {
    clearInterval(state.viewerCountInterval);
  }

  aggregatorStates.delete(sessionId);
  logger.info(`Stopped chat aggregator for session ${sessionId}`);
}

async function handleMessage(
  state: AggregatorState,
  message: ChatMessage
): Promise<void> {
  try {
    // Add to recent messages (keep last 100)
    state.recentMessages.push(message);
    if (state.recentMessages.length > 100) {
      state.recentMessages.shift();
    }

    // Check for spam
    const spamCheck = isSpam(message, state.recentMessages);
    if (spamCheck.isSpam) {
      logger.debug(`Spam detected from ${message.authorName}: ${spamCheck.reason}`);
      message.moderationStatus = 'flagged';
    }

    // Check for blocked links
    if (containsBlockedLink(message.content)) {
      logger.debug(`Blocked link detected from ${message.authorName}`);
      message.moderationStatus = 'flagged';
    }

    // Run through moderation rules
    const modResult = await moderateMessage(message, state.sessionId);
    if (modResult.shouldBlock) {
      message.moderationStatus = modResult.action === 'delete' ? 'deleted' : 'flagged';
    }

    // Save to database
    await saveMessage(message);

    // Publish to Redis for real-time distribution
    await publish(CHANNELS.CHAT_MESSAGE, {
      message,
      sessionId: state.sessionId,
    });

    // Update session message count
    await query(
      'UPDATE stream_sessions SET chat_message_count = chat_message_count + 1 WHERE id = $1',
      [state.sessionId]
    );
  } catch (error) {
    logger.error('Error handling chat message:', error);
  }
}

async function handleDonation(
  state: AggregatorState,
  donation: Donation
): Promise<void> {
  try {
    // Save to database
    await saveDonation(donation);

    // Update session earnings
    await query(
      'UPDATE stream_sessions SET total_earnings = total_earnings + $1 WHERE id = $2',
      [donation.amount, state.sessionId]
    );

    // Publish for real-time updates
    await publish(CHANNELS.DONATION, {
      donation,
      sessionId: state.sessionId,
    });

    // Trigger alert
    await publish(CHANNELS.ALERT, {
      type: 'donation',
      data: donation,
      sessionId: state.sessionId,
    });

    logger.info(
      `Donation received: ${donation.amount} ${donation.currency} from ${donation.donorName}`
    );
  } catch (error) {
    logger.error('Error handling donation:', error);
  }
}

async function saveMessage(message: ChatMessage): Promise<void> {
  await query(
    `INSERT INTO chat_messages
     (id, session_id, platform, platform_message_id, author_id, author_name, author_badges,
      content, timestamp, moderation_status, sentiment_score, is_highlighted, is_pinned, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      message.id,
      message.sessionId,
      message.platform,
      message.platformMessageId,
      message.authorId,
      message.authorName,
      message.authorBadges,
      message.content,
      message.timestamp,
      message.moderationStatus,
      message.sentimentScore,
      message.isHighlighted,
      message.isPinned,
      message.createdAt,
    ]
  );
}

async function saveDonation(donation: Donation): Promise<void> {
  await query(
    `INSERT INTO donations
     (id, session_id, platform, donor_id, donor_name, amount, currency, message, gift_type, gift_name, timestamp, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      donation.id,
      donation.sessionId,
      donation.platform,
      donation.donorId,
      donation.donorName,
      donation.amount,
      donation.currency,
      donation.message,
      donation.giftType,
      donation.giftName,
      donation.timestamp,
      donation.createdAt,
    ]
  );
}

async function updateViewerCounts(state: AggregatorState): Promise<void> {
  try {
    let youtubeViewers = 0;
    let tiktokViewers = 0;

    // Get YouTube viewer count
    if (state.youtubeStreamId) {
      youtubeViewers = await youtubeService.getViewerCount(state.youtubeStreamId);
      await updateViewerCount(state.sessionId, 'youtube', youtubeViewers);
    }

    // Get TikTok viewer count
    if (state.tiktokRoomId) {
      tiktokViewers = await tiktokService.getViewerCount(state.tiktokRoomId);
      await updateViewerCount(state.sessionId, 'tiktok', tiktokViewers);
    }

    const total = youtubeViewers + tiktokViewers;

    // Save to history
    await query(
      `INSERT INTO viewer_count_history (session_id, youtube_viewers, tiktok_viewers, total_viewers, timestamp)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
      [state.sessionId, youtubeViewers, tiktokViewers, total]
    );

    // Update peak viewers if necessary
    await query(
      `UPDATE stream_sessions
       SET peak_concurrent_viewers = GREATEST(peak_concurrent_viewers, $1)
       WHERE id = $2`,
      [total, state.sessionId]
    );

    // Publish viewer count update
    await publish(CHANNELS.VIEWER_COUNT, {
      sessionId: state.sessionId,
      youtube: youtubeViewers,
      tiktok: tiktokViewers,
      total,
    });
  } catch (error) {
    logger.error('Error updating viewer counts:', error);
  }
}

// Send message to specific platform
export async function sendMessage(
  sessionId: string,
  platform: Platform,
  message: string
): Promise<void> {
  const state = aggregatorStates.get(sessionId);
  if (!state) {
    throw new Error('Aggregator not running for this session');
  }

  if (platform === 'youtube' && state.youtubeChatId) {
    await youtubeService.sendMessage(state.youtubeChatId, message);
  } else if (platform === 'tiktok' && state.tiktokRoomId) {
    await tiktokService.sendMessage(state.tiktokRoomId, message);
  } else {
    throw new Error(`Platform ${platform} not connected for this session`);
  }
}

// Send message to all platforms
export async function broadcastMessage(
  sessionId: string,
  message: string
): Promise<void> {
  const state = aggregatorStates.get(sessionId);
  if (!state) {
    throw new Error('Aggregator not running for this session');
  }

  const promises: Promise<void>[] = [];

  if (state.youtubeChatId) {
    promises.push(youtubeService.sendMessage(state.youtubeChatId, message));
  }

  if (state.tiktokRoomId) {
    promises.push(tiktokService.sendMessage(state.tiktokRoomId, message));
  }

  await Promise.allSettled(promises);
}

// Get current viewer counts
export async function getCurrentViewerCount(
  sessionId: string
): Promise<{ youtube: number; tiktok: number; total: number }> {
  return getViewerCount(sessionId);
}

// Check if aggregator is running
export function isAggregatorRunning(sessionId: string): boolean {
  const state = aggregatorStates.get(sessionId);
  return state?.isRunning || false;
}
