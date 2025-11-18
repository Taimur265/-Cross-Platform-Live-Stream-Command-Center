import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { auth, moderation } from '../api';
import { ModerationRule } from '../types';

export default function Settings() {
  const user = useStore((state) => state.user);
  const setUser = useStore((state) => state.setUser);
  const [activeTab, setActiveTab] = useState<'connections' | 'moderation'>('connections');

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Settings</h1>

      {/* Tabs */}
      <div className="flex border-b border-slate-700 mb-6">
        <button
          onClick={() => setActiveTab('connections')}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'connections'
              ? 'text-white border-b-2 border-primary-500'
              : 'text-slate-400'
          }`}
        >
          Platform Connections
        </button>
        <button
          onClick={() => setActiveTab('moderation')}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'moderation'
              ? 'text-white border-b-2 border-primary-500'
              : 'text-slate-400'
          }`}
        >
          Moderation Rules
        </button>
      </div>

      {activeTab === 'connections' && (
        <ConnectionsSection user={user} setUser={setUser} />
      )}
      {activeTab === 'moderation' && <ModerationSection />}
    </div>
  );
}

function ConnectionsSection({
  user,
  setUser,
}: {
  user: ReturnType<typeof useStore.getState>['user'];
  setUser: (user: ReturnType<typeof useStore.getState>['user']) => void;
}) {
  const handleConnectYouTube = async () => {
    try {
      const res = await auth.youtubeAuthUrl();
      window.location.href = res.data.data.url;
    } catch (error) {
      console.error('Failed to get YouTube auth URL:', error);
    }
  };

  const handleConnectTikTok = async () => {
    try {
      const res = await auth.tiktokAuthUrl();
      window.location.href = res.data.data.url;
    } catch (error) {
      console.error('Failed to get TikTok auth URL:', error);
    }
  };

  return (
    <div className="space-y-4">
      {/* YouTube */}
      <div className="bg-slate-800 rounded-lg p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-600 rounded flex items-center justify-center">
              <span className="text-white text-lg">▶</span>
            </div>
            <div>
              <h3 className="font-bold text-white">YouTube</h3>
              <p className="text-sm text-slate-400">
                {user?.youtubeConnected ? 'Connected' : 'Not connected'}
              </p>
            </div>
          </div>
          {user?.youtubeConnected ? (
            <span className="text-green-400 text-sm">✓ Connected</span>
          ) : (
            <button
              onClick={handleConnectYouTube}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded text-sm"
            >
              Connect
            </button>
          )}
        </div>
      </div>

      {/* TikTok */}
      <div className="bg-slate-800 rounded-lg p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-black rounded flex items-center justify-center border border-slate-600">
              <span className="text-white text-lg">♪</span>
            </div>
            <div>
              <h3 className="font-bold text-white">TikTok</h3>
              <p className="text-sm text-slate-400">
                {user?.tiktokConnected ? 'Connected' : 'Not connected'}
              </p>
            </div>
          </div>
          {user?.tiktokConnected ? (
            <span className="text-green-400 text-sm">✓ Connected</span>
          ) : (
            <button
              onClick={handleConnectTikTok}
              className="px-4 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded text-sm"
            >
              Connect
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ModerationSection() {
  const [rules, setRules] = useState<ModerationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    ruleType: 'word',
    pattern: '',
    action: 'delete',
  });

  useEffect(() => {
    loadRules();
  }, []);

  const loadRules = async () => {
    try {
      const res = await moderation.getRules();
      setRules(res.data.data);
    } catch (error) {
      console.error('Failed to load rules:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    try {
      await moderation.createRule(formData);
      setFormData({ name: '', ruleType: 'word', pattern: '', action: 'delete' });
      setShowForm(false);
      loadRules();
    } catch (error) {
      console.error('Failed to create rule:', error);
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!confirm('Are you sure you want to delete this rule?')) return;
    try {
      await moderation.deleteRule(ruleId);
      loadRules();
    } catch (error) {
      console.error('Failed to delete rule:', error);
    }
  };

  const handleToggle = async (rule: ModerationRule) => {
    try {
      await moderation.updateRule(rule.id, { isActive: !rule.isActive });
      loadRules();
    } catch (error) {
      console.error('Failed to update rule:', error);
    }
  };

  if (loading) {
    return <div className="text-slate-400">Loading...</div>;
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-white">Moderation Rules</h3>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-3 py-1 bg-primary-600 hover:bg-primary-700 text-white rounded text-sm"
        >
          {showForm ? 'Cancel' : '+ Add Rule'}
        </button>
      </div>

      {showForm && (
        <div className="bg-slate-800 rounded-lg p-4 mb-4 space-y-3">
          <input
            type="text"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="Rule name"
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          <div className="flex gap-3">
            <select
              value={formData.ruleType}
              onChange={(e) => setFormData({ ...formData, ruleType: e.target.value })}
              className="bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
            >
              <option value="word">Word Match</option>
              <option value="regex">Regex</option>
            </select>
            <select
              value={formData.action}
              onChange={(e) => setFormData({ ...formData, action: e.target.value })}
              className="bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
            >
              <option value="delete">Delete</option>
              <option value="flag">Flag</option>
              <option value="timeout">Timeout</option>
              <option value="ban">Ban</option>
            </select>
          </div>
          <input
            type="text"
            value={formData.pattern}
            onChange={(e) => setFormData({ ...formData, pattern: e.target.value })}
            placeholder={
              formData.ruleType === 'word'
                ? 'Words (comma-separated)'
                : 'Regex pattern'
            }
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          <button
            onClick={handleCreate}
            disabled={!formData.name || !formData.pattern}
            className="w-full py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium disabled:opacity-50"
          >
            Create Rule
          </button>
        </div>
      )}

      <div className="space-y-2">
        {rules.length === 0 ? (
          <p className="text-slate-400 text-sm">No moderation rules configured</p>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className="bg-slate-800 rounded-lg p-3 flex items-center justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-white">{rule.name}</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded ${
                      rule.isActive
                        ? 'bg-green-500/20 text-green-400'
                        : 'bg-slate-600 text-slate-400'
                    }`}
                  >
                    {rule.isActive ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {rule.ruleType} • {rule.action} • {rule.matchCount} matches
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleToggle(rule)}
                  className="text-sm text-primary-400 hover:text-primary-300"
                >
                  {rule.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  onClick={() => handleDelete(rule.id)}
                  className="text-sm text-red-400 hover:text-red-300"
                >
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
