/**
 * DashboardPage — Phase 2 foundation dashboard.
 *
 * It deliberately reads only tables that exist in the current schema. Future
 * modules render an explicit unavailable state until their migrations land;
 * no production statistics are fabricated in the UI.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

const CARD_STYLE = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl p-5';

function MetricCard({ label, value, detail, tone = 'gold' }) {
  const valueColor = tone === 'muted' ? 'text-[#6a7a8a]' : 'text-[#d4af37]';
  return (
    <div className={CARD_STYLE}>
      <p className="text-[#6a7a8a] font-sans text-xs uppercase tracking-widest">{label}</p>
      <p className={`${valueColor} font-serif text-3xl mt-3`}>{value}</p>
      <p className="text-[#4a5a6a] font-sans text-xs mt-1">{detail}</p>
    </div>
  );
}

async function countRows(table, filters = []) {
  let query = supabase.from(table).select('*', { count: 'exact', head: true });
  for (const [column, value] of filters) query = query.eq(column, value);
  const { count, error } = await query;
  return error ? null : (count ?? 0);
}

export default function DashboardPage() {
  const { profile, church, isLocalMode, signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState({ members: null, churches: null, sermons: null, branches: null, events: null, announcements: null });

  useEffect(() => {
    let alive = true;

    async function load() {
      if (isLocalMode || !profile?.church_id) {
        if (alive) setLoading(false);
        return;
      }

      const [members, churches, sermons, branches, events, announcements] = await Promise.all([
        countRows('church_members', [['church_id', profile.church_id], ['status', 'active']]),
        countRows('churches', profile.org_id ? [['org_id', profile.org_id]] : []),
        countRows('sermons', [['church_id', profile.church_id]]),
        countRows('church_branches', [['church_id', profile.church_id], ['is_active', true]]),
        countRows('church_events', [['church_id', profile.church_id], ['status', 'scheduled']]),
        countRows('church_announcements', [['church_id', profile.church_id], ['status', 'published']]),
      ]);
      if (alive) {
        setMetrics({ members, churches, sermons, branches, events, announcements });
        setLoading(false);
      }
    }

    load();
    return () => { alive = false; };
  }, [isLocalMode, profile?.church_id, profile?.org_id]);

  const unavailable = '—';

  if (loading) return (
    <div className="min-h-screen bg-[#0a1520] flex flex-col items-center justify-center gap-3">
      <ShemaBrand size="md" />
      <span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading dashboard…</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0a1520] text-[#f5ead6]">
      <header className="bg-[#0d1b2a] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4">
        <ShemaBrand size="sm" />
        <span className="h-5 w-px bg-[#243444]" />
        <div>
          <h1 className="font-serif text-[#f5ead6] text-lg">Church Dashboard</h1>
          <p className="text-[#5a6a7a] font-sans text-xs">{church?.name || 'Shema'}</p>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Link to="/operator" className="text-[#6a7a8a] hover:text-[#c8b89a] font-sans text-sm">Operator</Link>
          <Link to="/admin" className="text-[#6a7a8a] hover:text-[#c8b89a] font-sans text-sm">Admin</Link>
          <Link to="/members" className="text-[#6a7a8a] hover:text-[#c8b89a] font-sans text-sm">Members</Link>
          <Link to="/events" className="text-[#6a7a8a] hover:text-[#c8b89a] font-sans text-sm">Events</Link>
          <Link to="/announcements" className="text-[#6a7a8a] hover:text-[#c8b89a] font-sans text-sm">Announcements</Link>
          <button onClick={signOut} className="text-[#6a7a8a] hover:text-red-400 font-sans text-sm">Sign out</button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-8">
        <div>
          <p className="text-[#d4af37] font-sans text-xs uppercase tracking-[0.25em]">Overview</p>
          <h2 className="font-serif text-3xl text-[#f5ead6] mt-2">Welcome back</h2>
          <p className="text-[#6a7a8a] font-sans text-sm mt-1">Live data from your church workspace.</p>
        </div>

        {isLocalMode && (
          <div className="border border-[#8b6d1d] bg-[#2a2412] rounded-xl px-4 py-3 text-[#d4af37] font-sans text-sm">
            Local/offline mode is active. Cloud membership, billing, and church-management data are unavailable until you sign in online.
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Active members" value={metrics.members ?? unavailable} detail={metrics.members === null ? 'Not available in this mode' : 'Current member records'} />
          <MetricCard label="Churches" value={metrics.churches ?? unavailable} detail={metrics.churches === null ? 'Not available in this mode' : 'In your organization'} />
          <MetricCard label="Sermons" value={metrics.sermons ?? unavailable} detail={metrics.sermons === null ? 'Not available in this mode' : 'Recorded sermon sessions'} />
          <MetricCard label="Active branches" value={metrics.branches ?? unavailable} detail={metrics.branches === null ? 'Phase 2 migration pending' : 'Configured locations'} />
        </section>

        <section>
          <h3 className="font-serif text-xl text-[#f5ead6] mb-4">Church management</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Review queue" value={unavailable} detail="Sermon workflow arrives in Phase 3" tone="muted" />
            <MetricCard label="Scheduled events" value={metrics.events ?? unavailable} detail={metrics.events === null ? 'Not available in this mode' : 'Upcoming church events'} />
            <MetricCard label="Published notices" value={metrics.announcements ?? unavailable} detail={metrics.announcements === null ? 'Not available in this mode' : 'Current church announcements'} />
            <MetricCard label="Payment activity" value={unavailable} detail="Verified billing backend not configured" tone="muted" />
          </div>
        </section>

        <section className={`${CARD_STYLE} flex flex-wrap gap-3 items-center`}>
          <div className="mr-auto">
            <h3 className="font-serif text-xl text-[#f5ead6]">Quick actions</h3>
            <p className="text-[#6a7a8a] font-sans text-sm mt-1">Manage the existing Bible Voice workspace while the new modules are added.</p>
          </div>
          <Link to="/operator" className="bg-[#d4af37] hover:bg-[#c4a030] text-[#0d1b2a] font-sans font-semibold px-4 py-2 rounded-lg text-sm">Open operator</Link>
          <Link to="/admin" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">Manage church</Link>
          <Link to="/members" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">Manage members</Link>
          <Link to="/events" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">Manage events</Link>
          <Link to="/announcements" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">Announcements</Link>
          <Link to="/archive" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">View sermons</Link>
          <Link to="/sermon-review" className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] font-sans px-4 py-2 rounded-lg text-sm">Review sermons</Link>
        </section>
      </main>
    </div>
  );
}
