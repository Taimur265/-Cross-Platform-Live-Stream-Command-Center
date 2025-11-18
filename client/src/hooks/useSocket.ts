import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useStore } from '../store';
import { ChatMessage, ViewerCount, Donation, Poll } from '../types';

export function useSocket(sessionId?: string) {
  const socketRef = useRef<Socket | null>(null);
  const token = useStore((state) => state.token);
  const addMessage = useStore((state) => state.addMessage);
  const removeMessage = useStore((state) => state.removeMessage);
  const setViewerCount = useStore((state) => state.setViewerCount);
  const addDonation = useStore((state) => state.addDonation);
  const setActivePoll = useStore((state) => state.setActivePoll);
  const addQuestion = useStore((state) => state.addQuestion);

  useEffect(() => {
    if (!token) return;

    const socket = io('/', {
      auth: { token },
      transports: ['websocket'],
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('Socket connected');
      if (sessionId) {
        socket.emit('join-session', sessionId);
      }
    });

    socket.on('disconnect', () => {
      console.log('Socket disconnected');
    });

    // Chat events
    socket.on('chat-message', (message: ChatMessage) => {
      addMessage(message);
    });

    socket.on('chat-delete', ({ messageId }: { messageId: string }) => {
      removeMessage(messageId);
    });

    // Viewer count
    socket.on('viewer-count', (count: ViewerCount) => {
      setViewerCount(count);
    });

    // Donations
    socket.on('donation', (donation: Donation) => {
      addDonation(donation);
    });

    // Polls
    socket.on('poll-update', (poll: Poll) => {
      setActivePoll(poll.isActive ? poll : null);
    });

    // Q&A
    socket.on('qa-question', (question: unknown) => {
      addQuestion(question as Parameters<typeof addQuestion>[0]);
    });

    // Alerts
    socket.on('alert', (alert: unknown) => {
      console.log('Alert received:', alert);
      // Handle alert display
    });

    // Moderation actions
    socket.on('moderation-action', (action: unknown) => {
      console.log('Moderation action:', action);
    });

    // Markers
    socket.on('marker-created', (marker: unknown) => {
      console.log('Marker created:', marker);
    });

    return () => {
      if (sessionId) {
        socket.emit('leave-session', sessionId);
      }
      socket.disconnect();
    };
  }, [token, sessionId, addMessage, removeMessage, setViewerCount, addDonation, setActivePoll, addQuestion]);

  const joinSession = (newSessionId: string) => {
    if (socketRef.current) {
      socketRef.current.emit('join-session', newSessionId);
    }
  };

  const leaveSession = (oldSessionId: string) => {
    if (socketRef.current) {
      socketRef.current.emit('leave-session', oldSessionId);
    }
  };

  return { socket: socketRef.current, joinSession, leaveSession };
}
