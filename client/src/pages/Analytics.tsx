import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { analytics, streams } from '../api';
import { StreamSession } from '../types';

export default function Analytics() {
  const { sessionId } = useParams();
  const [sessions, setSessions] = useState<StreamSession[]>([]);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (sessionId) {
      // Load specific session analytics
      analytics
        .getReport(sessionId)
        .then((res) => {
          setReport(res.data.data);
        })
        .finally(() => setLoading(false));
    } else {
      // Load session list
      streams
        .list()
        .then((res) => {
          setSessions(res.data.data);
        })
        .finally(() => setLoading(false));
    }
  }, [sessionId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">Loading...</div>
      </div>
    );
  }

  if (!sessionId) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Stream Analytics</h1>
        {sessions.length === 0 ? (
          <p className="text-slate-400">No past streams found</p>
        ) : (
          <div className="grid gap-4">
            {sessions.map((session) => (
              <Link
                key={session.id}
                to={`/analytics/${session.id}`}
                className="bg-slate-800 rounded-lg p-4 hover:bg-slate-700 transition-colors"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-white">{session.title}</h3>
                    <p className="text-sm text-slate-400">
                      {new Date(session.startTime).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-white">
                      {session.peakConcurrentViewers}
                    </div>
                    <div className="text-xs text-slate-400">Peak Viewers</div>
                  </div>
                </div>
                <div className="mt-3 flex gap-4 text-sm">
                  <span className="text-slate-400">
                    Messages: {session.chatMessageCount}
                  </span>
                  <span className="text-green-400">
                    Earnings: ${session.totalEarnings.toFixed(2)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!report) {
    return <div className="text-slate-400">Failed to load analytics</div>;
  }

  return (
    <div>
      <div className="mb-6">
        <Link to="/analytics" className="text-primary-400 hover:text-primary-300 text-sm">
          ← Back to streams
        </Link>
        <h1 className="text-2xl font-bold text-white mt-2">
          {report.session.title}
        </h1>
        <p className="text-slate-400">
          {new Date(report.session.startTime).toLocaleString()} •{' '}
          {report.session.duration} minutes
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-800 rounded-lg p-4">
          <div className="text-2xl font-bold text-white">
            {report.viewers.peak}
          </div>
          <div className="text-sm text-slate-400">Peak Viewers</div>
        </div>
        <div className="bg-slate-800 rounded-lg p-4">
          <div className="text-2xl font-bold text-white">
            {report.chat.total}
          </div>
          <div className="text-sm text-slate-400">Chat Messages</div>
        </div>
        <div className="bg-slate-800 rounded-lg p-4">
          <div className="text-2xl font-bold text-white">
            {report.chat.uniqueChatters}
          </div>
          <div className="text-sm text-slate-400">Unique Chatters</div>
        </div>
        <div className="bg-slate-800 rounded-lg p-4">
          <div className="text-2xl font-bold text-green-400">
            ${report.donations.total.toFixed(2)}
          </div>
          <div className="text-sm text-slate-400">Total Earnings</div>
        </div>
      </div>

      {/* Platform breakdown */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-slate-800 rounded-lg p-4">
          <h3 className="font-bold text-white mb-3">Chat by Platform</h3>
          <div className="space-y-2">
            {report.chat.byPlatform.map((p) => (
              <div key={p.platform} className="flex justify-between">
                <span className="text-slate-300 capitalize">{p.platform}</span>
                <span className="text-white">{p.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-slate-800 rounded-lg p-4">
          <h3 className="font-bold text-white mb-3">Earnings by Platform</h3>
          <div className="space-y-2">
            {report.donations.byPlatform.map((p) => (
              <div key={p.platform} className="flex justify-between">
                <span className="text-slate-300 capitalize">{p.platform}</span>
                <span className="text-green-400">${parseFloat(p.total).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Peak moments */}
      <div className="bg-slate-800 rounded-lg p-4 mb-6">
        <h3 className="font-bold text-white mb-3">Peak Chat Moments</h3>
        <div className="space-y-2">
          {report.chat.peakMoments.map((moment, index) => (
            <div key={index} className="flex justify-between text-sm">
              <span className="text-slate-300">
                {new Date(moment.minute).toLocaleTimeString()}
              </span>
              <span className="text-white">{moment.message_count} messages/min</span>
            </div>
          ))}
        </div>
      </div>

      {/* Moderation summary */}
      {report.moderation.length > 0 && (
        <div className="bg-slate-800 rounded-lg p-4">
          <h3 className="font-bold text-white mb-3">Moderation Actions</h3>
          <div className="space-y-2">
            {report.moderation.map((action) => (
              <div key={action.action} className="flex justify-between text-sm">
                <span className="text-slate-300 capitalize">{action.action}</span>
                <span className="text-white">{action.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface AnalyticsReport {
  session: {
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    duration: number;
    peakViewers: number;
    totalEarnings: number;
  };
  viewers: {
    history: Array<{
      youtube_viewers: number;
      tiktok_viewers: number;
      total_viewers: number;
      timestamp: string;
    }>;
    peak: number;
  };
  chat: {
    total: number;
    uniqueChatters: number;
    averageSentiment: number;
    byPlatform: Array<{ platform: string; count: number }>;
    peakMoments: Array<{ minute: string; message_count: number }>;
  };
  donations: {
    byPlatform: Array<{ platform: string; total: string; count: number }>;
    total: number;
  };
  moderation: Array<{ action: string; count: number }>;
}
