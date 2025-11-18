import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { useSocket } from '../hooks/useSocket';
import { streams } from '../api';
import ChatPanel from '../components/ChatPanel';
import ViewerStats from '../components/ViewerStats';
import StreamControls from '../components/StreamControls';
import EngagementPanel from '../components/EngagementPanel';
import DonationFeed from '../components/DonationFeed';

export default function Dashboard() {
  const activeSession = useStore((state) => state.activeSession);
  const setActiveSession = useStore((state) => state.setActiveSession);
  const selectedTab = useStore((state) => state.selectedTab);
  const setSelectedTab = useStore((state) => state.setSelectedTab);
  const [loading, setLoading] = useState(true);

  // Connect to WebSocket for active session
  useSocket(activeSession?.id);

  useEffect(() => {
    // Fetch active session on mount
    streams
      .getActive()
      .then((res) => {
        setActiveSession(res.data.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [setActiveSession]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-400">Loading...</div>
      </div>
    );
  }

  if (!activeSession) {
    return (
      <div className="h-full flex flex-col">
        <StreamControls />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <h2 className="text-2xl font-bold text-white mb-2">No Active Stream</h2>
            <p className="text-slate-400">
              Start a stream session to begin monitoring chat and engagement
            </p>
          </div>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'chat', label: 'Chat', icon: '💬' },
    { id: 'engagement', label: 'Engagement', icon: '🎯' },
    { id: 'donations', label: 'Donations', icon: '💰' },
  ];

  return (
    <div className="h-full flex flex-col">
      {/* Stream info bar */}
      <div className="bg-slate-800 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">{activeSession.title}</h2>
            <p className="text-sm text-slate-400">
              Started {new Date(activeSession.startTime).toLocaleTimeString()}
            </p>
          </div>
          <ViewerStats />
        </div>
      </div>

      {/* Main content area */}
      <div className="flex-1 flex gap-4 min-h-0">
        {/* Left panel - Chat and tabs */}
        <div className="flex-1 flex flex-col bg-slate-800 rounded-lg overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b border-slate-700">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedTab(tab.id)}
                className={`px-4 py-3 text-sm font-medium transition-colors ${
                  selectedTab === tab.id
                    ? 'text-white border-b-2 border-primary-500'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className="mr-2">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-hidden">
            {selectedTab === 'chat' && <ChatPanel sessionId={activeSession.id} />}
            {selectedTab === 'engagement' && (
              <EngagementPanel sessionId={activeSession.id} />
            )}
            {selectedTab === 'donations' && (
              <DonationFeed sessionId={activeSession.id} />
            )}
          </div>
        </div>

        {/* Right panel - Controls */}
        <div className="w-80 flex flex-col gap-4">
          <StreamControls />
        </div>
      </div>
    </div>
  );
}
