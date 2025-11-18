import { useState } from 'react';
import { useStore } from '../store';
import { streams, markers } from '../api';

export default function StreamControls() {
  const activeSession = useStore((state) => state.activeSession);
  const setActiveSession = useStore((state) => state.setActiveSession);
  const clearMessages = useStore((state) => state.clearMessages);

  const [title, setTitle] = useState('');
  const [youtubeId, setYoutubeId] = useState('');
  const [tiktokId, setTiktokId] = useState('');
  const [loading, setLoading] = useState(false);
  const [markerNote, setMarkerNote] = useState('');

  const handleStartStream = async () => {
    if (!title) return;
    setLoading(true);
    try {
      const res = await streams.start({
        title,
        youtubeStreamId: youtubeId || undefined,
        tiktokRoomId: tiktokId || undefined,
      });
      setActiveSession(res.data.data);
      clearMessages();
    } catch (error) {
      console.error('Failed to start stream:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleEndStream = async () => {
    if (!activeSession) return;
    if (!confirm('Are you sure you want to end the stream?')) return;

    setLoading(true);
    try {
      await streams.end(activeSession.id);
      setActiveSession(null);
      clearMessages();
    } catch (error) {
      console.error('Failed to end stream:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMarker = async (type: 'clip' | 'note' | 'highlight') => {
    if (!activeSession) return;

    const startTime = new Date(activeSession.startTime).getTime();
    const timestampInStream = Date.now() - startTime;

    try {
      await markers.create({
        sessionId: activeSession.id,
        timestampInStream,
        markerType: type,
        description: markerNote || `${type} marker`,
      });
      setMarkerNote('');
    } catch (error) {
      console.error('Failed to create marker:', error);
    }
  };

  if (!activeSession) {
    return (
      <div className="bg-slate-800 rounded-lg p-4">
        <h3 className="text-lg font-bold text-white mb-4">Start Stream</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-sm text-slate-400 mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
              placeholder="Stream title"
            />
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">
              YouTube Stream ID (optional)
            </label>
            <input
              type="text"
              value={youtubeId}
              onChange={(e) => setYoutubeId(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
              placeholder="e.g., abc123xyz"
            />
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">
              TikTok Room ID (optional)
            </label>
            <input
              type="text"
              value={tiktokId}
              onChange={(e) => setTiktokId(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
              placeholder="e.g., 123456789"
            />
          </div>
          <button
            onClick={handleStartStream}
            disabled={loading || !title}
            className="w-full py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium disabled:opacity-50"
          >
            {loading ? 'Starting...' : 'Start Stream'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stream status */}
      <div className="bg-slate-800 rounded-lg p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-white">Stream Status</h3>
          <span className="flex items-center text-green-400 text-sm">
            <span className="w-2 h-2 bg-green-400 rounded-full mr-2 animate-pulse" />
            Live
          </span>
        </div>
        <button
          onClick={handleEndStream}
          disabled={loading}
          className="w-full py-2 bg-red-600 hover:bg-red-700 text-white rounded font-medium disabled:opacity-50"
        >
          {loading ? 'Ending...' : 'End Stream'}
        </button>
      </div>

      {/* Markers */}
      <div className="bg-slate-800 rounded-lg p-4">
        <h3 className="font-bold text-white mb-3">Stream Markers</h3>
        <div className="space-y-2">
          <input
            type="text"
            value={markerNote}
            onChange={(e) => setMarkerNote(e.target.value)}
            placeholder="Optional note..."
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          <div className="flex gap-2">
            <button
              onClick={() => handleAddMarker('clip')}
              className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm"
            >
              📹 Clip
            </button>
            <button
              onClick={() => handleAddMarker('highlight')}
              className="flex-1 py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-sm"
            >
              ⭐ Highlight
            </button>
            <button
              onClick={() => handleAddMarker('note')}
              className="flex-1 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded text-sm"
            >
              📝 Note
            </button>
          </div>
        </div>
      </div>

      {/* Quick stats */}
      <div className="bg-slate-800 rounded-lg p-4">
        <h3 className="font-bold text-white mb-3">Session Stats</h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400">Messages</span>
            <span className="text-white">{activeSession.chatMessageCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Peak Viewers</span>
            <span className="text-white">{activeSession.peakConcurrentViewers}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Earnings</span>
            <span className="text-green-400">
              ${activeSession.totalEarnings.toFixed(2)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
