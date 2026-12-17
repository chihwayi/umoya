import React, { useEffect, useState } from 'react';
import { Heart, Clock, AlertTriangle, CheckCircle, Activity } from 'lucide-react';
import { api } from '../services/api';

const PRIORITY_COLORS: Record<string, string> = {
  elective:        '#1E40AF',
  urgent:          '#92400E',
  stemi_primary_pci: '#9D174D',
  emergency:       '#9D174D',
};

const STATUS_COLORS: Record<string, string> = {
  scheduled:   '#1E40AF',
  in_progress: '#92400E',
  completed:   '#065F46',
  cancelled:   '#3F3F46',
};

export default function CathLabDashboard() {
  const [cases, setCases]   = useState<any[]>([]);
  const [dash, setDash]     = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/cathlab/cases'),
      api.get('/cathlab/dashboard'),
    ]).then(([c, d]) => {
      setCases(c.data ?? c);
      setDash(d.data ?? d);
    }).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="ug-card flex items-center justify-center h-64 text-[#3F3F46]">
        Loading…
      </div>
    );
  }

  const avgD2b = Number(dash?.stemi30d?.avg_d2b ?? 0);
  const d2bOk  = avgD2b > 0 && avgD2b <= 90;

  return (
    <div className="min-h-screen p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div className="p-2 rounded-xl" style={{ background: '#9D174D14' }}>
          <Heart size={24} color="#9D174D" />
        </div>
        <div>
          <h1
            className="ug-ink text-2xl font-bold"
            style={{ fontFamily: 'Plus Jakarta Sans', letterSpacing: '-0.02em' }}
          >
            Cardiac Catheterisation Lab
          </h1>
          <p className="text-[#3F3F46] text-sm">Zimbabwe's only CathLab — powered by Umoya</p>
        </div>
      </div>

      {/* D2B Quality Banner */}
      {dash?.d2bQuality && (
        <div
          className="mb-6 p-4 rounded-[14px] border"
          style={{ background: '#9D174D0D', borderColor: '#9D174D33' }}
        >
          <div className="flex items-center gap-2 mb-1">
            <Clock size={16} color="#9D174D" />
            <span className="text-sm font-semibold text-[#9D174D]">STEMI D2B Quality (90-day)</span>
          </div>
          <div className="flex gap-6 text-sm">
            <span>
              Target met:{' '}
              <strong style={{ color: '#065F46' }}>{dash.d2bQuality.met}</strong>
              {' '}/ {dash.d2bQuality.total}
            </span>
            <span>
              Avg D2B:{' '}
              <strong style={{ color: d2bOk ? '#065F46' : '#9D174D' }}>
                {avgD2b > 0 ? `${avgD2b} min` : '—'}
              </strong>
            </span>
            {!d2bOk && avgD2b > 0 && (
              <span className="flex items-center gap-1 text-[#9D174D]">
                <AlertTriangle size={13} />
                Exceeds 90-min target
              </span>
            )}
            {d2bOk && (
              <span className="flex items-center gap-1 text-[#065F46]">
                <CheckCircle size={13} />
                Within target
              </span>
            )}
          </div>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Scheduled', key: 'scheduled', icon: <Clock size={18} color="#1E40AF" />, color: '#1E40AF' },
          { label: 'In Progress', key: 'in_progress', icon: <Activity size={18} color="#92400E" />, color: '#92400E' },
          { label: 'Completed', key: 'completed', icon: <CheckCircle size={18} color="#065F46" />, color: '#065F46' },
        ].map(({ label, key, icon, color }) => {
          const count = (dash?.todayCases ?? []).find((r: any) => r.status === key)?.cnt ?? 0;
          return (
            <div
              key={key}
              className="p-4 rounded-[14px] border"
              style={{ background: `${color}11`, borderColor: `${color}33` }}
            >
              <div className="flex items-center gap-2 mb-2">{icon}<span className="text-xs text-[#3F3F46]">{label} today</span></div>
              <div className="ug-ink text-2xl font-bold" style={{ color }}>{count}</div>
            </div>
          );
        })}
      </div>

      {/* Case list */}
      <div className="ug-card rounded-[14px] p-5">
        <h2 className="ug-ink text-base font-semibold mb-4">All Cases</h2>
        {cases.length === 0 ? (
          <p className="text-[#3F3F46] text-sm">No cases found.</p>
        ) : (
          cases.map(c => (
            <div
              key={c.id}
              className="flex items-center gap-4 py-3 border-b border-slate-200/70 last:border-0"
            >
              <span
                className="text-xs font-bold px-2 py-1 rounded-full"
                style={{
                  background: `${PRIORITY_COLORS[c.priority] ?? '#1E40AF'}22`,
                  color: PRIORITY_COLORS[c.priority] ?? '#1E40AF',
                }}
              >
                {(c.priority ?? '').replace(/_/g, ' ').toUpperCase()}
              </span>
              <div className="flex-1">
                <div className="font-medium">{c.first_name} {c.last_name}</div>
                <div className="text-xs text-[#3F3F46]">
                  {(c.procedure_type ?? '').replace(/_/g, ' ')}
                </div>
              </div>
              <span
                className="text-xs px-2 py-0.5 rounded-full"
                style={{
                  background: `${STATUS_COLORS[c.status] ?? '#1E40AF'}22`,
                  color: STATUS_COLORS[c.status] ?? '#1E40AF',
                }}
              >
                {c.status}
              </span>
              <div className="text-xs text-[#3F3F46] w-16 text-right">
                {c.scheduled_at
                  ? new Date(c.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : 'TBD'}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
