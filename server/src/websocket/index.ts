import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { logger } from '../utils/logger';
import { JWTPayload } from '../types';
import { subscribe, CHANNELS } from '../services/redis';

interface AuthenticatedSocket extends Socket {
  user?: JWTPayload;
  sessionId?: string;
}

export function setupSocketHandlers(io: SocketIOServer): void {
  // Authentication middleware
  io.use((socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as JWTPayload;
      socket.user = decoded;
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  // Connection handler
  io.on('connection', (socket: AuthenticatedSocket) => {
    logger.info(`Client connected: ${socket.id}, User: ${socket.user?.userId}`);

    // Join session room
    socket.on('join-session', (sessionId: string) => {
      socket.sessionId = sessionId;
      socket.join(`session:${sessionId}`);
      logger.info(`Socket ${socket.id} joined session ${sessionId}`);
    });

    // Leave session room
    socket.on('leave-session', (sessionId: string) => {
      socket.leave(`session:${sessionId}`);
      socket.sessionId = undefined;
      logger.info(`Socket ${socket.id} left session ${sessionId}`);
    });

    // Send chat message
    socket.on('send-message', async (data: { platform: string; message: string }) => {
      if (!socket.sessionId) {
        socket.emit('error', { message: 'Not in a session' });
        return;
      }

      // Message sending is handled through the chat aggregator
      // This event is for client-side feedback
      socket.emit('message-sent', { platform: data.platform, status: 'pending' });
    });

    // Poll vote
    socket.on('poll-vote', (data: { pollId: string; optionId: string }) => {
      if (!socket.sessionId) {
        socket.emit('error', { message: 'Not in a session' });
        return;
      }
      // Vote handling is done through the engagement service
    });

    // Disconnect handler
    socket.on('disconnect', () => {
      logger.info(`Client disconnected: ${socket.id}`);
    });
  });

  // Subscribe to Redis channels and broadcast to rooms
  setupRedisSubscriptions(io);
}

function setupRedisSubscriptions(io: SocketIOServer): void {
  // Chat messages
  subscribe(CHANNELS.CHAT_MESSAGE, (data: unknown) => {
    const { message, sessionId } = data as { message: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('chat-message', message);
  });

  // Chat deletions
  subscribe(CHANNELS.CHAT_DELETE, (data: unknown) => {
    const { messageId, sessionId } = data as { messageId: string; sessionId: string };
    io.to(`session:${sessionId}`).emit('chat-delete', { messageId });
  });

  // Viewer count updates
  subscribe(CHANNELS.VIEWER_COUNT, (data: unknown) => {
    const { sessionId, ...counts } = data as {
      sessionId: string;
      youtube: number;
      tiktok: number;
      total: number;
    };
    io.to(`session:${sessionId}`).emit('viewer-count', counts);
  });

  // Donations
  subscribe(CHANNELS.DONATION, (data: unknown) => {
    const { donation, sessionId } = data as { donation: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('donation', donation);
  });

  // Moderation actions
  subscribe(CHANNELS.MODERATION_ACTION, (data: unknown) => {
    const { action, sessionId } = data as { action: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('moderation-action', action);
  });

  // Stream health updates
  subscribe(CHANNELS.STREAM_HEALTH, (data: unknown) => {
    const { sessionId, ...health } = data as { sessionId: string; [key: string]: unknown };
    io.to(`session:${sessionId}`).emit('stream-health', health);
  });

  // Poll updates
  subscribe(CHANNELS.POLL_UPDATE, (data: unknown) => {
    const { poll, sessionId } = data as { poll: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('poll-update', poll);
  });

  // Poll votes
  subscribe(CHANNELS.POLL_VOTE, (data: unknown) => {
    const { pollId, optionId, sessionId } = data as {
      pollId: string;
      optionId: string;
      sessionId: string;
    };
    io.to(`session:${sessionId}`).emit('poll-vote', { pollId, optionId });
  });

  // Q&A questions
  subscribe(CHANNELS.QA_QUESTION, (data: unknown) => {
    const { question, sessionId } = data as { question: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('qa-question', question);
  });

  // Giveaway updates
  subscribe(CHANNELS.GIVEAWAY_UPDATE, (data: unknown) => {
    const { giveaway, sessionId } = data as { giveaway: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('giveaway-update', giveaway);
  });

  // Stream markers
  subscribe(CHANNELS.MARKER_CREATED, (data: unknown) => {
    const { marker, sessionId } = data as { marker: unknown; sessionId: string };
    io.to(`session:${sessionId}`).emit('marker-created', marker);
  });

  // Alerts
  subscribe(CHANNELS.ALERT, (data: unknown) => {
    const { sessionId, ...alert } = data as { sessionId: string; type: string; data: unknown };
    io.to(`session:${sessionId}`).emit('alert', alert);
  });

  logger.info('Redis subscriptions established for WebSocket broadcasting');
}
