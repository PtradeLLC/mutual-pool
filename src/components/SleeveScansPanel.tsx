import React, { useEffect, useState } from 'react';
import { QrCode, RefreshCw } from 'lucide-react';

interface ScanSummary {
  total: number;
  last7Days: number;
  last30Days: number;
  untagged: number;
  days: Array<{ day: string; scans: number }>;
  designs: Array<{ designId: string; scans: number; sponsorBrand: string; gearName: string; status: string | null }>;
}

/**
 * Admin Ops: visits from the "Advertise with us" QR code printed on every
 * courier sleeve, in total, by day and by the gear design they came from.
 */
export const SleeveScansPanel: React.FC = () => {
  const [data, setData] = useState<ScanSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/sleeve-scans');
      const body = await res.json().catch(() => null);
      if (res.ok && body) setData(body);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const peak = Math.max(1, ...(data?.days || []).map(d => d.scans));

  return (
    <div className="bg-white border border-[#DDE1E6] rounded-2xl p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-extrabold text-sm flex items-center gap-2"><QrCode className="w-4 h-4 text-[#005FB8]" /> Sleeve QR scans</h3>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DDE1E6] hover:bg-gray-50 text-[11px] font-semibold">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      <p className="text-[11px] text-slate-600">
        Visits from the "Advertise with us" QR code on courier sleeves. Each visitor counts once per design every 12 hours. Nothing about the visitor is stored.
      </p>
      {!data ? (
        <p className="text-[11px] text-slate-500">{loading ? 'Loading…' : 'No data.'}</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {[['Last 7 days', data.last7Days], ['Last 30 days', data.last30Days], ['All time', data.total]].map(([label, n]) => (
              <div key={label as string} className="rounded-xl border border-[#DDE1E6] p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
                <div className="text-lg font-extrabold text-slate-900">{(n as number).toLocaleString()}</div>
              </div>
            ))}
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Last 30 days</div>
            <div className="flex items-end gap-[2px] h-16" role="img" aria-label={`Sleeve scans per day over the last 30 days, ${data.last30Days} in total`}>
              {data.days.map(d => (
                <div key={d.day} title={`${d.day}: ${d.scans}`} className="flex-1 bg-[#005FB8]/80 rounded-t" style={{ height: `${Math.max(2, (d.scans / peak) * 100)}%`, opacity: d.scans ? 1 : 0.25 }} />
              ))}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">By gear design</div>
            {data.designs.length === 0 ? (
              <p className="text-[11px] text-slate-500">No scans traced to a design yet.{data.untagged ? ` ${data.untagged} came from sleeves printed before designs were tagged.` : ''}</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-[#DDE1E6] rounded-xl">
                {data.designs.map(d => (
                  <div key={d.designId} className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2">
                    <span className="truncate"><strong>{d.sponsorBrand}</strong>{d.gearName ? ` · ${d.gearName}` : ''}</span>
                    <span className="font-bold text-slate-900 shrink-0">{d.scans.toLocaleString()}</span>
                  </div>
                ))}
                {data.untagged > 0 && <div className="px-3 py-1.5 text-[11px] text-slate-500 flex justify-between"><span>Not tied to a design</span><span>{data.untagged}</span></div>}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
