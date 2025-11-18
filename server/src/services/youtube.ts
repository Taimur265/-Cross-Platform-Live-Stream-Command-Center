import { google, youtube_v3 } from 'googleapis';
import { config } from '../config';
import { logger } from '../utils/logger';
import { ChatMessage, Platform, Donation } from '../types';
import { publish, CHANNELS } from './redis';
import { v4 as uuidv4 } from 'uuid';

const oauth2Client = new google.auth.OAuth2(
  config.youtube.clientId,
  config.youtube.clientSecret,
  config.youtube.redirectUri
);

let youtube: youtube_v3.Youtube;

export function initializeYouTube(accessToken: string, refreshToken: string): void {
  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  youtube = google.youtube({
    version: 'v3',
    auth: oauth2Client,
  });
}

export function getAuthUrl(): string {
  const scopes = [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/youtube.force-ssl',
  ];

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent',
  });
}

export async function getTokensFromCode(code: string) {
  const { tokens } = await oauth2Client.getToken(code);
  return tokens;
}

export async function getLiveBroadcasts(): Promise<youtube_v3.Schema$LiveBroadcast[]> {
  try {
    const response = await youtube.liveBroadcasts.list({
      part: ['snippet', 'contentDetails', 'status'],
      broadcastStatus: 'active',
    });
    return response.data.items || [];
  } catch (error) {
    logger.error('Error fetching live broadcasts:', error);
    throw error;
  }
}

export async function getLiveChatId(broadcastId: string): Promise<string | null> {
  try {
    const response = await youtube.liveBroadcasts.list({
      part: ['snippet'],
      id: [broadcastId],
    });

    const broadcast = response.data.items?.[0];
    return broadcast?.snippet?.liveChatId || null;
  } catch (error) {
    logger.error('Error fetching live chat ID:', error);
    throw error;
  }
}

interface ChatPollingState {
  liveChatId: string;
  sessionId: string;
  nextPageToken?: string;
  isRunning: boolean;
  intervalId?: NodeJS.Timeout;
}

const chatPollingStates = new Map<string, ChatPollingState>();

export async function startChatPolling(
  liveChatId: string,
  sessionId: string,
  onMessage: (message: ChatMessage) => void,
  onDonation: (donation: Donation) => void
): Promise<void> {
  const state: ChatPollingState = {
    liveChatId,
    sessionId,
    isRunning: true,
  };

  chatPollingStates.set(sessionId, state);

  const poll = async () => {
    if (!state.isRunning) return;

    try {
      const response = await youtube.liveChatMessages.list({
        part: ['snippet', 'authorDetails'],
        liveChatId,
        pageToken: state.nextPageToken,
      });

      state.nextPageToken = response.data.nextPageToken || undefined;
      const pollingIntervalMillis = response.data.pollingIntervalMillis || 5000;

      const messages = response.data.items || [];

      for (const msg of messages) {
        const snippet = msg.snippet;
        const author = msg.authorDetails;

        if (!snippet || !author) continue;

        // Check if it's a Super Chat
        if (snippet.type === 'superChatEvent' || snippet.type === 'superStickerEvent') {
          const superChatDetails = snippet.superChatDetails || snippet.superStickerDetails;
          if (superChatDetails) {
            const donation: Donation = {
              id: uuidv4(),
              sessionId,
              platform: 'youtube' as Platform,
              donorId: author.channelId || '',
              donorName: author.displayName || 'Unknown',
              amount: superChatDetails.amountMicros
                ? parseInt(superChatDetails.amountMicros) / 1000000
                : 0,
              currency: superChatDetails.currency || 'USD',
              message: superChatDetails.userComment || '',
              giftType: snippet.type === 'superChatEvent' ? 'super_chat' : 'super_sticker',
              timestamp: new Date(snippet.publishedAt || Date.now()),
              createdAt: new Date(),
            };
            onDonation(donation);
            await publish(CHANNELS.DONATION, { donation, sessionId });
          }
        }

        // Regular chat message
        const chatMessage: ChatMessage = {
          id: uuidv4(),
          sessionId,
          platform: 'youtube' as Platform,
          platformMessageId: msg.id || '',
          authorId: author.channelId || '',
          authorName: author.displayName || 'Unknown',
          authorBadges: getBadges(author),
          content: snippet.displayMessage || snippet.textMessageDetails?.messageText || '',
          timestamp: new Date(snippet.publishedAt || Date.now()),
          moderationStatus: 'approved',
          isHighlighted: false,
          isPinned: false,
          createdAt: new Date(),
        };

        onMessage(chatMessage);
        await publish(CHANNELS.CHAT_MESSAGE, { message: chatMessage, sessionId });
      }

      // Schedule next poll
      if (state.isRunning) {
        state.intervalId = setTimeout(poll, pollingIntervalMillis);
      }
    } catch (error: unknown) {
      const apiError = error as { code?: number; message?: string };
      logger.error('Error polling YouTube chat:', error);

      // Handle quota exceeded
      if (apiError.code === 403) {
        logger.warn('YouTube API quota exceeded, stopping chat polling');
        state.isRunning = false;
        return;
      }

      // Retry with backoff
      if (state.isRunning) {
        state.intervalId = setTimeout(poll, 10000);
      }
    }
  };

  poll();
}

export function stopChatPolling(sessionId: string): void {
  const state = chatPollingStates.get(sessionId);
  if (state) {
    state.isRunning = false;
    if (state.intervalId) {
      clearTimeout(state.intervalId);
    }
    chatPollingStates.delete(sessionId);
    logger.info(`Stopped YouTube chat polling for session ${sessionId}`);
  }
}

function getBadges(author: youtube_v3.Schema$LiveChatMessageAuthorDetails): string[] {
  const badges: string[] = [];
  if (author.isChatOwner) badges.push('owner');
  if (author.isChatModerator) badges.push('moderator');
  if (author.isChatSponsor) badges.push('member');
  if (author.isVerified) badges.push('verified');
  return badges;
}

export async function sendMessage(liveChatId: string, message: string): Promise<void> {
  try {
    await youtube.liveChatMessages.insert({
      part: ['snippet'],
      requestBody: {
        snippet: {
          liveChatId,
          type: 'textMessageEvent',
          textMessageDetails: {
            messageText: message,
          },
        },
      },
    });
  } catch (error) {
    logger.error('Error sending YouTube message:', error);
    throw error;
  }
}

export async function deleteMessage(messageId: string): Promise<void> {
  try {
    await youtube.liveChatMessages.delete({
      id: messageId,
    });
  } catch (error) {
    logger.error('Error deleting YouTube message:', error);
    throw error;
  }
}

export async function banUser(liveChatId: string, channelId: string): Promise<void> {
  try {
    await youtube.liveChatBans.insert({
      part: ['snippet'],
      requestBody: {
        snippet: {
          liveChatId,
          type: 'permanent',
          bannedUserDetails: {
            channelId,
          },
        },
      },
    });
  } catch (error) {
    logger.error('Error banning YouTube user:', error);
    throw error;
  }
}

export async function timeoutUser(
  liveChatId: string,
  channelId: string,
  durationSeconds: number
): Promise<void> {
  try {
    await youtube.liveChatBans.insert({
      part: ['snippet'],
      requestBody: {
        snippet: {
          liveChatId,
          type: 'temporary',
          bannedUserDetails: {
            channelId,
          },
          banDurationSeconds: durationSeconds.toString(),
        },
      },
    });
  } catch (error) {
    logger.error('Error timing out YouTube user:', error);
    throw error;
  }
}

export async function getViewerCount(videoId: string): Promise<number> {
  try {
    const response = await youtube.videos.list({
      part: ['liveStreamingDetails'],
      id: [videoId],
    });

    const video = response.data.items?.[0];
    const concurrentViewers = video?.liveStreamingDetails?.concurrentViewers;
    return concurrentViewers ? parseInt(concurrentViewers) : 0;
  } catch (error) {
    logger.error('Error fetching YouTube viewer count:', error);
    return 0;
  }
}
