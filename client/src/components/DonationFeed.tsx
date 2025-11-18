import { useStore } from '../store';

interface DonationFeedProps {
  sessionId: string;
}

export default function DonationFeed({ sessionId }: DonationFeedProps) {
  const donations = useStore((state) => state.donations);
  const totalEarnings = useStore((state) => state.totalEarnings);

  // Calculate top donors
  const donorTotals = donations.reduce((acc, d) => {
    const key = `${d.donorId}-${d.platform}`;
    acc[key] = (acc[key] || 0) + d.amount;
    return acc;
  }, {} as Record<string, number>);

  const topDonors = Object.entries(donorTotals)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5);

  return (
    <div className="h-full flex flex-col p-4">
      {/* Summary */}
      <div className="bg-slate-700 rounded-lg p-4 mb-4">
        <div className="text-center">
          <div className="text-3xl font-bold text-green-400">
            ${totalEarnings.toFixed(2)}
          </div>
          <div className="text-sm text-slate-400">Total Earnings</div>
        </div>
      </div>

      {/* Top donors */}
      {topDonors.length > 0 && (
        <div className="mb-4">
          <h4 className="text-sm font-bold text-white mb-2">Top Supporters</h4>
          <div className="space-y-1">
            {topDonors.map(([key, total], index) => {
              const donor = donations.find(
                (d) => `${d.donorId}-${d.platform}` === key
              );
              return (
                <div
                  key={key}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-slate-300">
                    {index + 1}. {donor?.donorName}
                  </span>
                  <span className="text-green-400">${total.toFixed(2)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent donations */}
      <div className="flex-1 overflow-auto">
        <h4 className="text-sm font-bold text-white mb-2">Recent</h4>
        {donations.length === 0 ? (
          <p className="text-sm text-slate-400">No donations yet</p>
        ) : (
          <div className="space-y-2">
            {donations.map((donation) => (
              <div
                key={donation.id}
                className="bg-slate-700 rounded p-3 border-l-4 border-green-500"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-medium text-white">
                      {donation.donorName}
                    </span>
                    <span
                      className={`ml-2 text-xs px-1.5 py-0.5 rounded ${
                        donation.platform === 'youtube'
                          ? 'badge-youtube'
                          : 'badge-tiktok'
                      }`}
                    >
                      {donation.platform === 'youtube' ? 'YT' : 'TT'}
                    </span>
                  </div>
                  <span className="font-bold text-green-400">
                    ${donation.amount.toFixed(2)}
                  </span>
                </div>
                {donation.message && (
                  <p className="text-sm text-slate-300 mt-1">
                    {donation.message}
                  </p>
                )}
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-slate-500">
                    {donation.giftType}
                    {donation.giftName && ` - ${donation.giftName}`}
                  </span>
                  <span className="text-xs text-slate-500">
                    {new Date(donation.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
