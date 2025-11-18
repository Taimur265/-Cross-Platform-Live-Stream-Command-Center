import { config } from '../config';
import { logger } from '../utils/logger';
import { ChatMessage, Platform, Donation } from '../types';
import { publish, CHANNELS } from './redis';
import { v4 as uuidv4 } from 'uuid';
import WebSocket from 'ws';

// TikTok Live API configuration
interface TikTokTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

let tokens: TikTokTokens | null = null;

export function getAuthUrl(): string {
  const params = new URLSearchParams({
    client_key: config.tiktok.clientKey,
    redirect_uri: config.tiktok.redirectUri,
    response_type: 'code',
    scope: 'user.info.basic,live.room.info,live.room.manage',
  });

  return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
}

export async function getTokensFromCode(code: string): Promise<TikTokTokens> {
  const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_key: config.tiktok.clientKey,
      client_secret: config.tiktok.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: config.tiktok.redirectUri,
    }),
  });

  const data = await response.json();

  if (data.error) {
    throw new Error(`TikTok auth error: ${data.error_description}`);
  }

  tokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
  };

  return tokens;
}

export async function refreshAccessToken(): Promise<TikTokTokens> {
  if (!tokens?.refreshToken) {
    throw new Error('No refresh token available');
  }

  const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_key: config.tiktok.clientKey,
      client_secret: config.tiktok.clientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const data = await response.json();

  if (data.error) {
    throw new Error(`TikTok refresh error: ${data.error_description}`);
  }

  tokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
  };

  return tokens;
}

export function initializeTikTok(accessToken: string, refreshToken: string, expiresAt: Date): void {
  tokens = {
    accessToken,
    refreshToken,
    expiresAt,
  };
}

// TikTok WebSocket connection for live chat
interface TikTokWSState {
  ws: WebSocket | null;
  sessionId: string;
  roomId: string;
  isConnected: boolean;
  reconnectAttempts: number;
}

const wsStates = new Map<string, TikTokWSState>();

export async function startChatConnection(
  roomId: string,
  sessionId: string,
  onMessage: (message: ChatMessage) => void,
  onDonation: (donation: Donation) => void
): Promise<void> {
  if (!tokens?.accessToken) {
    throw new Error('TikTok not authenticated');
  }

  const state: TikTokWSState = {
    ws: null,
    sessionId,
    roomId,
    isConnected: false,
    reconnectAttempts: 0,
  };

  wsStates.set(sessionId, state);

  const connect = () => {
    // TikTok Live WebSocket endpoint (this is a simplified example)
    // In production, you would use TikTok's official WebSocket API
    const wsUrl = `wss://webcast.tiktok.com/webcast/im/fetch/?room_id=${roomId}`;

    state.ws = new WebSocket(wsUrl, {
      headers: {
        'Authorization': `Bearer ${tokens?.accessToken}`,
      },
    });

    state.ws.on('open', () => {
      logger.info(`TikTok WebSocket connected for room ${roomId}`);
      state.isConnected = true;
      state.reconnectAttempts = 0;
    });

    state.ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        handleTikTokMessage(message, sessionId, onMessage, onDonation);
      } catch (error) {
        logger.error('Error parsing TikTok message:', error);
      }
    });

    state.ws.on('close', () => {
      logger.info(`TikTok WebSocket closed for room ${roomId}`);
      state.isConnected = false;

      // Attempt reconnection
      if (state.reconnectAttempts < 5) {
        state.reconnectAttempts++;
        const delay = Math.pow(2, state.reconnectAttempts) * 1000;
        setTimeout(connect, delay);
      }
    });

    state.ws.on('error', (error) => {
      logger.error('TikTok WebSocket error:', error);
    });
  };

  connect();
}

function handleTikTokMessage(
  data: TikTokWebSocketMessage,
  sessionId: string,
  onMessage: (message: ChatMessage) => void,
  onDonation: (donation: Donation) => void
): void {
  // Handle different message types
  switch (data.type) {
    case 'chat':
      const chatMessage: ChatMessage = {
        id: uuidv4(),
        sessionId,
        platform: 'tiktok' as Platform,
        platformMessageId: data.msgId || '',
        authorId: data.user?.userId || '',
        authorName: data.user?.nickname || 'Unknown',
        authorBadges: getTikTokBadges(data.user),
        content: data.content || '',
        timestamp: new Date(data.timestamp || Date.now()),
        moderationStatus: 'approved',
        isHighlighted: false,
        isPinned: false,
        createdAt: new Date(),
      };
      onMessage(chatMessage);
      publish(CHANNELS.CHAT_MESSAGE, { message: chatMessage, sessionId });
      break;

    case 'gift':
      const donation: Donation = {
        id: uuidv4(),
        sessionId,
        platform: 'tiktok' as Platform,
        donorId: data.user?.userId || '',
        donorName: data.user?.nickname || 'Unknown',
        amount: calculateGiftValue(data.gift),
        currency: 'USD',
        message: '',
        giftType: 'tiktok_gift',
        giftName: data.gift?.name || 'Gift',
        timestamp: new Date(data.timestamp || Date.now()),
        createdAt: new Date(),
      };
      onDonation(donation);
      publish(CHANNELS.DONATION, { donation, sessionId });
      break;

    case 'like':
      // Handle like events if needed
      break;

    case 'follow':
      // Handle follow events if needed
      break;

    case 'share':
      // Handle share events if needed
      break;
  }
}

interface TikTokUser {
  userId?: string;
  nickname?: string;
  badges?: string[];
  isModerator?: boolean;
  isSubscriber?: boolean;
}

interface TikTokGift {
  name?: string;
  diamondCount?: number;
  repeatCount?: number;
}

interface TikTokWebSocketMessage {
  type: string;
  msgId?: string;
  user?: TikTokUser;
  content?: string;
  timestamp?: number;
  gift?: TikTokGift;
}

function getTikTokBadges(user?: TikTokUser): string[] {
  const badges: string[] = [];
  if (user?.badges) {
    badges.push(...user.badges);
  }
  if (user?.isModerator) badges.push('moderator');
  if (user?.isSubscriber) badges.push('subscriber');
  return badges;
}

function calculateGiftValue(gift?: TikTokGift): number {
  // TikTok gifts are measured in diamonds
  // Approximate conversion: 1 diamond ≈ $0.005 USD
  const diamondValue = 0.005;
  const diamonds = (gift?.diamondCount || 0) * (gift?.repeatCount || 1);
  return diamonds * diamondValue;
}

export function stopChatConnection(sessionId: string): void {
  const state = wsStates.get(sessionId);
  if (state?.ws) {
    state.ws.close();
    wsStates.delete(sessionId);
    logger.info(`Stopped TikTok chat connection for session ${sessionId}`);
  }
}

export async function sendMessage(roomId: string, message: string): Promise<void> {
  if (!tokens?.accessToken) {
    throw new Error('TikTok not authenticated');
  }

  // TikTok API endpoint for sending messages
  const response = await fetch(`https://open.tiktokapis.com/v2/live/message/send/`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      room_id: roomId,
      text: message,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to send TikTok message: ${response.statusText}`);
  }
}

export async function getLiveRoomInfo(): Promise<LiveRoomInfo | null> {
  if (!tokens?.accessToken) {
    throw new Error('TikTok not authenticated');
  }

  const response = await fetch('https://open.tiktokapis.com/v2/live/room/info/', {
    headers: {
      'Authorization': `Bearer ${tokens.accessToken}`,
    },
  });

  const data = await response.json();

  if (data.error) {
    logger.error('Error fetching TikTok room info:', data.error);
    return null;
  }

  return data.data;
}

interface LiveRoomInfo {
  room_id: string;
  title: string;
  status: string;
  viewer_count: number;
  start_time: number;
}

export async function getViewerCount(roomId: string): Promise<number> {
  try {
    const roomInfo = await getLiveRoomInfo();
    return roomInfo?.viewer_count || 0;
  } catch (error) {
    logger.error('Error fetching TikTok viewer count:', error);
    return 0;
  }
}
