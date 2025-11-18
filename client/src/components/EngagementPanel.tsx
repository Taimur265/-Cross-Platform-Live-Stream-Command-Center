import { useState } from 'react';
import { useStore } from '../store';
import { engagement } from '../api';

interface EngagementPanelProps {
  sessionId: string;
}

export default function EngagementPanel({ sessionId }: EngagementPanelProps) {
  const [activeTab, setActiveTab] = useState<'polls' | 'qa' | 'giveaway'>('polls');

  return (
    <div className="h-full flex flex-col">
      {/* Sub-tabs */}
      <div className="flex border-b border-slate-700">
        <button
          onClick={() => setActiveTab('polls')}
          className={`px-4 py-2 text-sm ${
            activeTab === 'polls' ? 'text-white border-b border-primary-500' : 'text-slate-400'
          }`}
        >
          Polls
        </button>
        <button
          onClick={() => setActiveTab('qa')}
          className={`px-4 py-2 text-sm ${
            activeTab === 'qa' ? 'text-white border-b border-primary-500' : 'text-slate-400'
          }`}
        >
          Q&A
        </button>
        <button
          onClick={() => setActiveTab('giveaway')}
          className={`px-4 py-2 text-sm ${
            activeTab === 'giveaway' ? 'text-white border-b border-primary-500' : 'text-slate-400'
          }`}
        >
          Giveaway
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {activeTab === 'polls' && <PollsSection sessionId={sessionId} />}
        {activeTab === 'qa' && <QASection sessionId={sessionId} />}
        {activeTab === 'giveaway' && <GiveawaySection sessionId={sessionId} />}
      </div>
    </div>
  );
}

function PollsSection({ sessionId }: { sessionId: string }) {
  const activePoll = useStore((state) => state.activePoll);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [duration, setDuration] = useState(60);
  const [creating, setCreating] = useState(false);

  const handleAddOption = () => {
    if (options.length < 6) {
      setOptions([...options, '']);
    }
  };

  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  const handleCreatePoll = async () => {
    const validOptions = options.filter((o) => o.trim());
    if (!question || validOptions.length < 2) return;

    setCreating(true);
    try {
      await engagement.createPoll({
        sessionId,
        question,
        options: validOptions,
        duration,
      });
      setQuestion('');
      setOptions(['', '']);
    } catch (error) {
      console.error('Failed to create poll:', error);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      {activePoll ? (
        <div className="bg-slate-700 rounded-lg p-4">
          <h4 className="font-bold text-white mb-2">{activePoll.question}</h4>
          <div className="space-y-2">
            {activePoll.options.map((option) => {
              const percentage =
                activePoll.totalVotes > 0
                  ? (option.votes / activePoll.totalVotes) * 100
                  : 0;
              return (
                <div key={option.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-slate-300">{option.text}</span>
                    <span className="text-white">{option.votes} votes</span>
                  </div>
                  <div className="h-2 bg-slate-600 rounded">
                    <div
                      className="h-full bg-primary-500 rounded"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Total votes: {activePoll.totalVotes}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Poll question"
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          {options.map((option, index) => (
            <input
              key={index}
              type="text"
              value={option}
              onChange={(e) => handleOptionChange(index, e.target.value)}
              placeholder={`Option ${index + 1}`}
              className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
            />
          ))}
          {options.length < 6 && (
            <button
              onClick={handleAddOption}
              className="text-sm text-primary-400 hover:text-primary-300"
            >
              + Add option
            </button>
          )}
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Duration:</label>
            <select
              value={duration}
              onChange={(e) => setDuration(parseInt(e.target.value))}
              className="bg-slate-700 border border-slate-600 rounded px-2 py-1 text-sm text-white"
            >
              <option value={30}>30 seconds</option>
              <option value={60}>1 minute</option>
              <option value={120}>2 minutes</option>
              <option value={300}>5 minutes</option>
            </select>
          </div>
          <button
            onClick={handleCreatePoll}
            disabled={creating || !question}
            className="w-full py-2 bg-primary-600 hover:bg-primary-700 text-white rounded font-medium disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Create Poll'}
          </button>
        </div>
      )}
    </div>
  );
}

function QASection({ sessionId }: { sessionId: string }) {
  const qaQuestions = useStore((state) => state.qaQuestions);
  const markQuestionAnswered = useStore((state) => state.markQuestionAnswered);
  const [qaActive, setQaActive] = useState(false);
  const [qaId, setQaId] = useState<string | null>(null);

  const handleStartQA = async () => {
    try {
      const res = await engagement.startQA(sessionId);
      setQaId(res.data.data.id);
      setQaActive(true);
    } catch (error) {
      console.error('Failed to start Q&A:', error);
    }
  };

  const handleEndQA = async () => {
    if (!qaId) return;
    try {
      await engagement.endQA(qaId);
      setQaActive(false);
      setQaId(null);
    } catch (error) {
      console.error('Failed to end Q&A:', error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {!qaActive ? (
          <button
            onClick={handleStartQA}
            className="flex-1 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium"
          >
            Start Q&A Session
          </button>
        ) : (
          <button
            onClick={handleEndQA}
            className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded font-medium"
          >
            End Q&A Session
          </button>
        )}
      </div>

      <div className="space-y-2">
        {qaQuestions
          .filter((q) => !q.isAnswered)
          .map((q) => (
            <div key={q.id} className="bg-slate-700 rounded p-3">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-xs text-slate-400">
                    {q.authorName} ({q.platform})
                  </span>
                  <p className="text-sm text-white">{q.question}</p>
                </div>
                <button
                  onClick={() => markQuestionAnswered(q.id)}
                  className="text-xs text-green-400 hover:text-green-300"
                >
                  Mark Answered
                </button>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

function GiveawaySection({ sessionId }: { sessionId: string }) {
  const [title, setTitle] = useState('');
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);
  const [giveawayId, setGiveawayId] = useState<string | null>(null);
  const [winners, setWinners] = useState<string[]>([]);

  const handleCreateGiveaway = async () => {
    if (!title) return;
    setCreating(true);
    try {
      const res = await engagement.createGiveaway({
        sessionId,
        title,
        eligibilityRules: keyword ? { keyword } : {},
      });
      setGiveawayId(res.data.data.id);
    } catch (error) {
      console.error('Failed to create giveaway:', error);
    } finally {
      setCreating(false);
    }
  };

  const handleDraw = async () => {
    if (!giveawayId) return;
    try {
      const res = await engagement.drawGiveaway(giveawayId, 1);
      setWinners(res.data.data.winners);
    } catch (error) {
      console.error('Failed to draw winner:', error);
    }
  };

  return (
    <div className="space-y-4">
      {!giveawayId ? (
        <div className="space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Giveaway title"
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Entry keyword (optional)"
            className="w-full bg-slate-700 border border-slate-600 rounded px-3 py-2 text-sm text-white"
          />
          <button
            onClick={handleCreateGiveaway}
            disabled={creating || !title}
            className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded font-medium disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Start Giveaway'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-slate-700 rounded p-3">
            <p className="text-white font-medium">{title}</p>
            {keyword && (
              <p className="text-xs text-slate-400">Keyword: {keyword}</p>
            )}
          </div>
          <button
            onClick={handleDraw}
            className="w-full py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded font-medium"
          >
            🎉 Draw Winner
          </button>
          {winners.length > 0 && (
            <div className="bg-green-500/20 border border-green-500 rounded p-3">
              <p className="text-sm text-white">Winners:</p>
              {winners.map((winner, i) => (
                <p key={i} className="text-green-400 font-bold">
                  {winner}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
