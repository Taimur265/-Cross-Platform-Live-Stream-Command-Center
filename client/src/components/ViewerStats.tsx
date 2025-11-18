import { useStore } from '../store';

export default function ViewerStats() {
  const viewerCount = useStore((state) => state.viewerCount);

  return (
    <div className="flex items-center gap-4">
      <div className="text-center">
        <div className="text-2xl font-bold text-white">{viewerCount.total}</div>
        <div className="text-xs text-slate-400">Total</div>
      </div>
      <div className="h-8 w-px bg-slate-600" />
      <div className="text-center">
        <div className="text-lg font-bold text-red-500">{viewerCount.youtube}</div>
        <div className="text-xs text-slate-400">YouTube</div>
      </div>
      <div className="text-center">
        <div className="text-lg font-bold text-white">{viewerCount.tiktok}</div>
        <div className="text-xs text-slate-400">TikTok</div>
      </div>
    </div>
  );
}
