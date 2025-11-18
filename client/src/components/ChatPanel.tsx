import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { chat } from '../api';
import { ChatMessage, Platform } from '../types';

interface ChatPanelProps {
  sessionId: string;
}

export default function ChatPanel({ sessionId }: ChatPanelProps) {
  const messages = useStore((state) => state.messages);
  const clearMessages = useStore((state) => state.clearMessages);
  const [newMessage, setNewMessage] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | 'all'>('all');
  const [sending, setSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    // Load initial chat history
    chat.getHistory(sessionId).then((res) => {
      clearMessages();
      res.data.data.reverse().forEach((msg: ChatMessage) => {
        useStore.getState().addMessage(msg);
      });
    });
  }, [sessionId, clearMessages]);

  useEffect(() => {
    if (autoScroll) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, autoScroll]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    setSending(true);
    try {
      if (selectedPlatform === 'all') {
        await chat.broadcast(sessionId, newMessage);
      } else {
        await chat.send(sessionId, selectedPlatform, newMessage);
      }
      setNewMessage('');
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await chat.delete(sessionId, messageId);
    } catch (error) {
      console.error('Failed to delete message:', error);
    }
  };

  const filteredMessages =
    selectedPlatform === 'all'
      ? messages
      : messages.filter((m) => m.platform === selectedPlatform);

  return (
    <div className="h-full flex flex-col">
      {/* Filter bar */}
      <div className="p-3 border-b border-slate-700 flex items-center justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setSelectedPlatform('all')}
            className={`px-3 py-1 text-xs rounded ${
              selectedPlatform === 'all'
                ? 'bg-primary-600 text-white'
                : 'bg-slate-700 text-slate-300'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setSelectedPlatform('youtube')}
            className={`px-3 py-1 text-xs rounded ${
              selectedPlatform === 'youtube'
                ? 'bg-red-600 text-white'
                : 'bg-slate-700 text-slate-300'
            }`}
          >
            YouTube
          </button>
          <button
            onClick={() => setSelectedPlatform('tiktok')}
            className={`px-3 py-1 text-xs rounded ${
              selectedPlatform === 'tiktok'
                ? 'bg-black text-white'
                : 'bg-slate-700 text-slate-300'
            }`}
          >
            TikTok
          </button>
        </div>
        <button
          onClick={() => setAutoScroll(!autoScroll)}
          className={`text-xs ${autoScroll ? 'text-primary-400' : 'text-slate-400'}`}
        >
          {autoScroll ? '🔒 Auto-scroll' : '🔓 Manual'}
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filteredMessages.map((msg) => (
          <ChatMessageItem
            key={msg.id}
            message={msg}
            onDelete={() => handleDelete(msg.id)}
          />
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="p-3 border-t border-slate-700">
        <div className="flex gap-2">
          <select
            value={selectedPlatform}
            onChange={(e) => setSelectedPlatform(e.target.value as Platform | 'all')}
            className="bg-slate-700 border border-slate-600 rounded px-2 text-sm text-white"
          >
            <option value="all">All</option>
            <option value="youtube">YouTube</option>
            <option value="tiktok">TikTok</option>
          </select>
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
          />
          <button
            type="submit"
            disabled={sending || !newMessage.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded text-sm font-medium disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}

function ChatMessageItem({
  message,
  onDelete,
}: {
  message: ChatMessage;
  onDelete: () => void;
}) {
  const [showActions, setShowActions] = useState(false);

  return (
    <div
      className={`chat-message p-2 rounded hover:bg-slate-700/50 ${
        message.isHighlighted ? 'bg-yellow-500/20 border border-yellow-500/50' : ''
      } ${message.isPinned ? 'bg-primary-500/20 border border-primary-500/50' : ''}`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-2">
          {/* Platform badge */}
          <span
            className={`text-xs px-1.5 py-0.5 rounded ${
              message.platform === 'youtube' ? 'badge-youtube' : 'badge-tiktok'
            }`}
          >
            {message.platform === 'youtube' ? 'YT' : 'TT'}
          </span>

          <div>
            {/* Author */}
            <span className="font-medium text-sm text-white">
              {message.authorName}
              {message.authorBadges.map((badge) => (
                <span
                  key={badge}
                  className="ml-1 text-xs px-1 bg-slate-600 rounded"
                >
                  {badge}
                </span>
              ))}
            </span>

            {/* Content */}
            <p className="text-sm text-slate-300 break-words">{message.content}</p>

            {/* Timestamp */}
            <span className="text-xs text-slate-500">
              {new Date(message.timestamp).toLocaleTimeString()}
            </span>
          </div>
        </div>

        {/* Actions */}
        {showActions && (
          <div className="flex gap-1">
            <button
              onClick={onDelete}
              className="p-1 text-xs text-red-400 hover:text-red-300"
              title="Delete"
            >
              🗑️
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
