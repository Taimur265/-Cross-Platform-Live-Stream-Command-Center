import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Auth
export const auth = {
  register: (data: { email: string; username: string; password: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  youtubeAuthUrl: () => api.get('/auth/youtube/authorize'),
  tiktokAuthUrl: () => api.get('/auth/tiktok/authorize'),
};

// Streams
export const streams = {
  start: (data: { title: string; youtubeStreamId?: string; tiktokRoomId?: string }) =>
    api.post('/streams/start', data),
  end: (sessionId: string) => api.post(`/streams/${sessionId}/end`),
  getActive: () => api.get('/streams/active'),
  list: (page = 1, pageSize = 20) =>
    api.get(`/streams?page=${page}&pageSize=${pageSize}`),
  get: (sessionId: string) => api.get(`/streams/${sessionId}`),
  getYoutubeBroadcasts: () => api.get('/streams/youtube/broadcasts'),
};

// Chat
export const chat = {
  getHistory: (sessionId: string, params?: { page?: number; platform?: string }) =>
    api.get(`/chat/${sessionId}`, { params }),
  send: (sessionId: string, platform: string, message: string) =>
    api.post(`/chat/${sessionId}/send`, { platform, message }),
  broadcast: (sessionId: string, message: string) =>
    api.post(`/chat/${sessionId}/broadcast`, { message }),
  delete: (sessionId: string, messageId: string) =>
    api.delete(`/chat/${sessionId}/message/${messageId}`),
  pin: (sessionId: string, messageId: string) =>
    api.post(`/chat/${sessionId}/message/${messageId}/pin`),
  highlight: (sessionId: string, messageId: string) =>
    api.post(`/chat/${sessionId}/message/${messageId}/highlight`),
};

// Moderation
export const moderation = {
  getRules: () => api.get('/moderation/rules'),
  createRule: (data: {
    name: string;
    ruleType: string;
    pattern: string;
    action: string;
  }) => api.post('/moderation/rules', data),
  updateRule: (ruleId: string, data: Partial<{ name: string; pattern: string; isActive: boolean }>) =>
    api.put(`/moderation/rules/${ruleId}`, data),
  deleteRule: (ruleId: string) => api.delete(`/moderation/rules/${ruleId}`),
  testRule: (pattern: string, ruleType: string, sampleText: string) =>
    api.post('/moderation/rules/test', { pattern, ruleType, sampleText }),
  getActions: (sessionId: string) => api.get(`/moderation/actions/${sessionId}`),
  timeout: (data: {
    sessionId: string;
    platform: string;
    userId: string;
    username: string;
    duration: number;
  }) => api.post('/moderation/timeout', data),
  ban: (data: {
    sessionId: string;
    platform: string;
    userId: string;
    username: string;
  }) => api.post('/moderation/ban', data),
};

// Engagement
export const engagement = {
  createPoll: (data: {
    sessionId: string;
    question: string;
    options: string[];
    duration: number;
  }) => api.post('/engagement/polls', data),
  getPoll: (pollId: string) => api.get(`/engagement/polls/${pollId}`),
  startQA: (sessionId: string) => api.post('/engagement/qa/start', { sessionId }),
  endQA: (qaId: string) => api.post(`/engagement/qa/${qaId}/end`),
  getQuestions: (qaId: string) => api.get(`/engagement/qa/${qaId}/questions`),
  createGiveaway: (data: {
    sessionId: string;
    title: string;
    eligibilityRules?: object;
  }) => api.post('/engagement/giveaways', data),
  drawGiveaway: (giveawayId: string, winnerCount = 1) =>
    api.post(`/engagement/giveaways/${giveawayId}/draw`, { winnerCount }),
};

// Analytics
export const analytics = {
  getViewers: (sessionId: string) => api.get(`/analytics/viewers/${sessionId}`),
  getChatActivity: (sessionId: string) =>
    api.get(`/analytics/chat-activity/${sessionId}`),
  getEarnings: (sessionId: string) => api.get(`/analytics/earnings/${sessionId}`),
  getReport: (sessionId: string) => api.get(`/analytics/report/${sessionId}`),
  export: (sessionId: string, format = 'json') =>
    api.get(`/analytics/export/${sessionId}?format=${format}`),
};

// Markers
export const markers = {
  create: (data: {
    sessionId: string;
    timestampInStream: number;
    markerType: string;
    description?: string;
  }) => api.post('/markers', data),
  list: (sessionId: string) => api.get(`/markers/${sessionId}`),
  delete: (markerId: string) => api.delete(`/markers/${markerId}`),
  exportEDL: (sessionId: string) => api.get(`/markers/${sessionId}/export/edl`),
  getSuggestions: (sessionId: string) =>
    api.get(`/markers/${sessionId}/suggestions`),
};

export default api;
