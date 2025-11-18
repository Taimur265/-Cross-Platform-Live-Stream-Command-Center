import { create } from 'zustand';
import {
  User,
  StreamSession,
  ChatMessage,
  ViewerCount,
  Donation,
  Poll,
  QAQuestion,
  ModerationRule,
} from '../types';

interface AppState {
  // Auth
  user: User | null;
  token: string | null;
  setUser: (user: User | null) => void;
  setToken: (token: string | null) => void;
  logout: () => void;

  // Stream
  activeSession: StreamSession | null;
  setActiveSession: (session: StreamSession | null) => void;

  // Chat
  messages: ChatMessage[];
  addMessage: (message: ChatMessage) => void;
  removeMessage: (messageId: string) => void;
  clearMessages: () => void;

  // Viewers
  viewerCount: ViewerCount;
  setViewerCount: (count: ViewerCount) => void;

  // Donations
  donations: Donation[];
  addDonation: (donation: Donation) => void;
  totalEarnings: number;

  // Polls
  activePoll: Poll | null;
  setActivePoll: (poll: Poll | null) => void;

  // Q&A
  qaQuestions: QAQuestion[];
  addQuestion: (question: QAQuestion) => void;
  markQuestionAnswered: (questionId: string) => void;

  // Moderation
  moderationRules: ModerationRule[];
  setModerationRules: (rules: ModerationRule[]) => void;

  // UI
  isSidebarOpen: boolean;
  toggleSidebar: () => void;
  selectedTab: string;
  setSelectedTab: (tab: string) => void;
}

export const useStore = create<AppState>((set) => ({
  // Auth
  user: null,
  token: localStorage.getItem('token'),
  setUser: (user) => set({ user }),
  setToken: (token) => {
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
    }
    set({ token });
  },
  logout: () => {
    localStorage.removeItem('token');
    set({ user: null, token: null });
  },

  // Stream
  activeSession: null,
  setActiveSession: (session) => set({ activeSession: session }),

  // Chat
  messages: [],
  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages.slice(-499), message], // Keep last 500 messages
    })),
  removeMessage: (messageId) =>
    set((state) => ({
      messages: state.messages.filter((m) => m.id !== messageId),
    })),
  clearMessages: () => set({ messages: [] }),

  // Viewers
  viewerCount: { youtube: 0, tiktok: 0, total: 0 },
  setViewerCount: (count) => set({ viewerCount: count }),

  // Donations
  donations: [],
  addDonation: (donation) =>
    set((state) => ({
      donations: [donation, ...state.donations.slice(0, 99)],
      totalEarnings: state.totalEarnings + donation.amount,
    })),
  totalEarnings: 0,

  // Polls
  activePoll: null,
  setActivePoll: (poll) => set({ activePoll: poll }),

  // Q&A
  qaQuestions: [],
  addQuestion: (question) =>
    set((state) => ({
      qaQuestions: [question, ...state.qaQuestions],
    })),
  markQuestionAnswered: (questionId) =>
    set((state) => ({
      qaQuestions: state.qaQuestions.map((q) =>
        q.id === questionId ? { ...q, isAnswered: true } : q
      ),
    })),

  // Moderation
  moderationRules: [],
  setModerationRules: (rules) => set({ moderationRules: rules }),

  // UI
  isSidebarOpen: true,
  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
  selectedTab: 'chat',
  setSelectedTab: (tab) => set({ selectedTab: tab }),
}));
