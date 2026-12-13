/**
 * SuperAdminPage — platform command centre for Shema.
 *
 * This is intentionally more than a CRUD list: it gives the platform owner a
 * live operating picture across organizations, churches, people, sermons,
 * subscription readiness, and platform activity. Subscription enforcement is
 * represented by a persisted control flag, but no existing route consumes the
 * flag yet; church access therefore remains unchanged in this phase.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const TABS = [
  ['overview', 'Overview'],
  ['organizations', 'Organizations'],
  ['churches', 'Churches'],
  ['subscriptions', 'Subscriptions'],
  ['users', 'Users'],
  ['activity', 'Activity'],
  ['settings', 'Platform settings'],
];

const ROLES = [
  'super_admin', 'org_admin', 'church_admin', 'branch_admin', 'operator', 'pastor',
  'sermon_editor', 'finance_admin', 'event_manager', 'media_manager', 'church_member',
];

const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';
const INPUT = 'w-full bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]';

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function dateTimeLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function dateTimeInput(value) {
  return value ? String(value).replace(' ', 'T').slice(0, 16) : '';
}

function databaseDateTime(value) {
  return value ? `${value.replace('T', ' ')}:00` : null;
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function money(minor, currency = 'NGN') {
  if (minor === null || minor === undefined) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(minor) / 100);
  } catch {
    return `${currency} ${(Number(minor) / 100).toLocaleString()}`;
  }
}

function statusClass(status) {
  if (['active', 'trialing', 'connected'].includes(status)) return 'text-green-300 bg-green-950/60 border-green-900';
  if (['past_due', 'warning', 'pending'].includes(status)) return 'text-amber-300 bg-amber-950/60 border-amber-900';
  if (['suspended', 'cancelled', 'expired', 'failed'].includes(status)) return 'text-red-300 bg-red-950/60 border-red-900';
  return 'text-[#9aabbc] bg-[#152333] border-[#243444]';
}

function StatusBadge({ status = 'unknown' }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider font-sans ${statusClass(status)}`}>{String(status).replaceAll('_', ' ')}</span>;
}

function Kpi({ label, value, detail, icon, tone = 'gold' }) {
  return (
    <div className={`${CARD} p-5 relative overflow-hidden`}>
      <div className="absolute right-4 top-4 text-xl opacity-70">{icon}</div>
      <p className="text-[#718397] font-sans text-[10px] uppercase tracking-[0.18em]">{label}</p>
      <p className={`font-serif text-3xl mt-3 ${tone === 'muted' ? 'text-[#8191a2]' : 'text-[#d4af37]'}`}>{value}</p>
      <p className="text-[#4a5a6a] font-sans text-xs mt-1">{detail}</p>
    </div>
  );
}

function SectionTitle({ eyebrow, title, children }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-4">
      <div>
        {eyebrow && <p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.24em]">{eyebrow}</p>}
        <h2 className="font-serif text-2xl text-[#f5ead6] mt-1">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function EmptyState({ title, detail }) {
  return (
    <div className={`${CARD} px-6 py-12 text-center`}>
      <div className="text-3xl opacity-50">◌</div>
      <p className="text-[#c8b89a] font-sans text-sm mt-3">{title}</p>
      {detail && <p className="text-[#5a6a7a] font-sans text-xs mt-1">{detail}</p>}
    </div>
  );
}

async function readTable(table, configure) {
  let query = supabase.from(table).select('*');
  if (configure) query = configure(query);
  const result = await query;
  return { data: result.error ? [] : (result.data || []), error: result.error || null };
}

export default function SuperAdminPage() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [showOrgForm, setShowOrgForm] = useState(false);
  const [orgForm, setOrgForm] = useState({ name: '', slug: '' });
  const [savingOrg, setSavingOrg] = useState(false);
  const [savingSetting, setSavingSetting] = useState(false);
  const [savingSubscription, setSavingSubscription] = useState(false);
  const [subscriptionChurchId, setSubscriptionChurchId] = useState(null);
  const [subscriptionDraft, setSubscriptionDraft] = useState({ plan_id: '', status: 'trialing', current_period_start: '', current_period_end: '' });
  const [settingsReady, setSettingsReady] = useState(false);
  const [settings, setSettings] = useState({ subscription_enforcement_enabled: false });
  const [data, setData] = useState({
    organizations: [], churches: [], profiles: [], sermons: [],
    plans: [], subscriptions: [], activity: [], platformActivity: [],
  });
  const [tableReady, setTableReady] = useState({ subscriptions: false, activity: false, settings: false });
  const [tablePages, setTablePages] = useState({});
  const pageSize = 25;

  async function load({ silent = false } = {}) {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    const results = await Promise.all([
      readTable('organizations', q => q.order('created_at', { ascending: false })),
      readTable('churches', q => q.order('created_at', { ascending: false })),
      readTable('profiles', q => q.order('created_at', { ascending: false })),
      readTable('sermons', q => q.order('created_at', { ascending: false }).limit(250)),
      readTable('subscription_plans', q => q.order('created_at', { ascending: true })),
      readTable('church_subscriptions', q => q.order('updated_at', { ascending: false })),
      readTable('activity_logs', q => q.order('created_at', { ascending: false }).limit(100)),
      readTable('platform_activity_logs', q => q.order('created_at', { ascending: false }).limit(100)),
      readTable('platform_settings', q => q.eq('id', 1).maybeSingle()),
    ]);

    const [organizations, churches, profiles, sermons, plans, subscriptions, activity, platformActivity, platformSettings] = results;
    setData({ organizations: organizations.data, churches: churches.data, profiles: profiles.data, sermons: sermons.data, plans: plans.data, subscriptions: subscriptions.data, activity: activity.data, platformActivity: platformActivity.data });
    setTableReady({
      subscriptions: !plans.error && !subscriptions.error,
      activity: !platformActivity.error || !activity.error,
      settings: !platformSettings.error,
    });
    if (!platformSettings.error && platformSettings.data) {
      setSettings(platformSettings.data);
      setSettingsReady(true);
    } else {
      setSettingsReady(false);
    }
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  const organizationsById = useMemo(() => new Map(data.organizations.map(item => [item.id, item])), [data.organizations]);
  const churchesById = useMemo(() => new Map(data.churches.map(item => [item.id, item])), [data.churches]);
  const plansById = useMemo(() => new Map(data.plans.map(item => [item.id, item])), [data.plans]);

  const stats = useMemo(() => {
    const activeSubscriptions = data.subscriptions.filter(item => ['active', 'trialing'].includes(item.status));
    const pastDue = data.subscriptions.filter(item => item.status === 'past_due');
    const mrr = activeSubscriptions.reduce((total, item) => total + Number(plansById.get(item.plan_id)?.price_minor || 0), 0);
    const now = Date.now();
    const last30 = now - 30 * 24 * 60 * 60 * 1000;
    const recentChurches = data.churches.filter(item => new Date(item.created_at).getTime() >= last30).length;
    const recentUsers = data.profiles.filter(item => new Date(item.created_at).getTime() >= last30).length;
    return { activeSubscriptions, pastDue, mrr, recentChurches, recentUsers };
  }, [data, plansById]);

  const growth = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, offset) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - offset), 1);
      const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
      const count = data.churches.filter(item => {
        const created = new Date(item.created_at);
        return created >= date && created < next;
      }).length;
      return { label: date.toLocaleDateString(undefined, { month: 'short' }), count };
    });
  }, [data.churches]);

  const visibleOrganizations = data.organizations.filter(item => {
    const text = `${item.name} ${item.slug}`.toLowerCase();
    return !search || text.includes(search.toLowerCase());
  });
  const visibleChurches = data.churches.filter(item => {
    const org = organizationsById.get(item.org_id);
    const text = `${item.name} ${item.slug} ${org?.name || ''}`.toLowerCase();
    return !search || text.includes(search.toLowerCase());
  });
  const visibleProfiles = data.profiles.filter(item => {
    const church = churchesById.get(item.church_id);
    const text = `${item.full_name || ''} ${item.id} ${church?.name || ''} ${item.role || ''}`.toLowerCase();
    return (!search || text.includes(search.toLowerCase())) && (roleFilter === 'all' || item.role === roleFilter);
  });
  const selectedOrg = data.organizations.find(item => item.id === selectedOrgId) || null;
  const activityRows = [...data.platformActivity, ...data.activity].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  function tablePage(key) { return tablePages[key] || 1; }
  function tableItems(items, key) {
    const page = tablePage(key);
    return items.slice((page - 1) * pageSize, page * pageSize);
  }
  function setTablePage(key, page) { setTablePages(current => ({ ...current, [key]: page })); }
  useEffect(() => { setTablePages({}); }, [search, roleFilter]);

  function showNotice(type, message) {
    setNotice({ type, message });
    window.setTimeout(() => setNotice(null), 5000);
  }

  async function logPlatformAction(action, entityType, entityId, metadata = {}) {
    await supabase.from('platform_activity_logs').insert({
      actor_id: profile.id, action, entity_type: entityType, entity_id: entityId || null, metadata,
    });
  }

  async function createOrganization(event) {
    event.preventDefault();
    if (!orgForm.name.trim()) return;
    setSavingOrg(true);
    const payload = { name: orgForm.name.trim(), slug: slugify(orgForm.slug || orgForm.name) };
    const { data: created, error } = await supabase.from('organizations').insert(payload).select().single();
    if (error) showNotice('error', error.message);
    else {
      await logPlatformAction('organization.created', 'organization', created.id, { name: created.name });
      showNotice('success', `${created.name} was added to the platform.`);
      setOrgForm({ name: '', slug: '' });
      setShowOrgForm(false);
      load({ silent: true });
    }
    setSavingOrg(false);
  }

  async function toggleOrganization(item) {
    const next = item.platform_status === 'suspended' ? 'active' : 'suspended';
    const action = next === 'suspended' ? 'suspend' : 'restore';
    if (!window.confirm(`${action === 'suspend' ? 'Suspend' : 'Restore'} ${item.name}?`)) return;
    const { error } = await supabase.from('organizations').update({ platform_status: next }).eq('id', item.id);
    if (error) showNotice('error', `Organization status was not changed: ${error.message}`);
    else { await logPlatformAction(`organization.${action}d`, 'organization', item.id); showNotice('success', `${item.name} is now ${next}.`); load({ silent: true }); }
  }

  async function toggleChurch(item) {
    const next = item.platform_status === 'suspended' ? 'active' : 'suspended';
    const action = next === 'suspended' ? 'suspend' : 'restore';
    if (!window.confirm(`${action === 'suspend' ? 'Suspend' : 'Restore'} ${item.name}?`)) return;
    const payload = { platform_status: next, suspended_at: next === 'suspended' ? new Date().toISOString() : null, suspended_by: next === 'suspended' ? profile.id : null };
    const { error } = await supabase.from('churches').update(payload).eq('id', item.id);
    if (error) showNotice('error', `Church status was not changed: ${error.message}`);
    else { await logPlatformAction(`church.${action}d`, 'church', item.id); showNotice('success', `${item.name} is now ${next}.`); load({ silent: true }); }
  }

  async function changeRole(item, role) {
    if (item.id === profile.id && role !== 'super_admin' && !window.confirm('Changing your own platform role may remove this console access. Continue?')) return;
    const { error } = await supabase.from('profiles').update({ role }).eq('id', item.id);
    if (error) showNotice('error', error.message);
    else { await logPlatformAction('user.role_changed', 'profile', item.id, { role }); showNotice('success', 'User role updated.'); load({ silent: true }); }
  }

  async function toggleEnforcement() {
    if (!settingsReady) {
      showNotice('error', 'Run the CHMS foundation migration before changing platform settings.');
      return;
    }
    const next = !settings.subscription_enforcement_enabled;
    const message = next
      ? 'This will arm the global subscription setting for a future enforcement phase. No existing church routes are blocked yet. Continue?'
      : 'Turn off the prepared subscription-enforcement flag?';
    if (!window.confirm(message)) return;
    setSavingSetting(true);
    const { data: saved, error } = await supabase.from('platform_settings').upsert({ id: 1, subscription_enforcement_enabled: next, updated_by: profile.id, updated_at: new Date().toISOString() }, { onConflict: 'id' }).select().single();
    if (error) showNotice('error', error.message);
    else {
      setSettings(saved);
      await logPlatformAction(`platform.subscription_enforcement_${next ? 'armed' : 'disarmed'}`, 'platform_settings', null, { enforced: false });
      showNotice('success', `Subscription enforcement is ${next ? 'armed for a future release' : 'off'}. Existing church access is unchanged.`);
    }
    setSavingSetting(false);
  }

  function openSubscription(church) {
    const current = data.subscriptions.find(item => item.church_id === church.id);
    setSubscriptionChurchId(church.id);
    setSubscriptionDraft({
      plan_id: current?.plan_id || data.plans.find(plan => plan.is_active)?.id || data.plans[0]?.id || '',
      status: current?.status || 'trialing',
      current_period_start: dateTimeInput(current?.current_period_start),
      current_period_end: dateTimeInput(current?.current_period_end),
    });
  }

  async function saveSubscription(event) {
    event.preventDefault();
    if (!subscriptionChurchId || !subscriptionDraft.plan_id) return showNotice('error', 'Choose a plan before saving.');
    setSavingSubscription(true);
    const current = data.subscriptions.find(item => item.church_id === subscriptionChurchId);
    const payload = {
      church_id: subscriptionChurchId,
      plan_id: subscriptionDraft.plan_id,
      status: subscriptionDraft.status,
      current_period_start: databaseDateTime(subscriptionDraft.current_period_start),
      current_period_end: databaseDateTime(subscriptionDraft.current_period_end),
      provider: current?.provider || 'manual',
    };
    const result = current
      ? await supabase.from('church_subscriptions').update(payload).eq('id', current.id)
      : await supabase.from('church_subscriptions').insert({ ...payload, id: crypto.randomUUID() });
    if (result.error) showNotice('error', result.error.message);
    else { showNotice('success', 'Church subscription record saved. Enforcement remains unchanged.'); setSubscriptionChurchId(null); load({ silent: true }); }
    setSavingSubscription(false);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading platform command centre…</span></div>;

  const maxGrowth = Math.max(1, ...growth.map(item => item.count));
  const enforcementLabel = !settingsReady ? 'Migration needed' : (settings.subscription_enforcement_enabled ? 'Armed · not enforced' : 'Off');

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20">
        <ShemaBrand size="sm" />
        <span className="h-5 w-px bg-[#243444]" />
        <div>
          <p className="font-serif text-[#f5ead6] text-lg">Platform</p>
          <p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Super Administrator</p>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link>
          <Link to="/members" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Members</Link>
          <Link to="/events" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Events</Link>
          <Link to="/announcements" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Announcements</Link>
          <Link to="/sermon-review" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Sermon review</Link>
          <Link to="/operator" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Operator</Link>
          <Link to="/superadmin/access" className="text-[#d4af37] hover:text-[#f5ead6] font-sans text-sm">Access control</Link>
          <Link to="/superadmin/stripe" className="text-[#d4af37] hover:text-[#f5ead6] font-sans text-sm">Stripe settings</Link>
          <button onClick={() => load({ silent: true })} disabled={refreshing} className="text-[#8191a2] hover:text-[#d4af37] font-sans text-sm">{refreshing ? 'Refreshing…' : '↻ Refresh'}</button>
          <button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button>
        </div>
      </header>

      <main className="max-w-[1500px] mx-auto p-5 lg:p-8">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5 mb-7">
          <div>
            <p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Platform command centre</p>
            <h1 className="font-serif text-4xl text-[#f5ead6] mt-2">See everything. Act deliberately.</h1>
            <p className="text-[#718397] font-sans text-sm mt-2 max-w-2xl">A cross-tenant view of the Shema ecosystem, with operational signals and controlled platform actions—not just database records.</p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={settingsReady ? (settings.subscription_enforcement_enabled ? 'warning' : 'active') : 'pending'} />
            <span className="text-[#9aabbc] font-sans text-xs">Subscription enforcement: {enforcementLabel}</span>
          </div>
        </div>

        {notice && <div className={`mb-5 rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}

        <nav className="flex gap-1 overflow-x-auto bg-[#0b1825] border border-[#1e3050] rounded-xl p-1 mb-7">
          {TABS.map(([key, label]) => <button key={key} onClick={() => setTab(key)} className={`shrink-0 px-4 py-2.5 rounded-lg font-sans text-xs transition-colors ${tab === key ? 'bg-[#d4af37] text-[#07111b] font-semibold' : 'text-[#8191a2] hover:text-[#f5ead6]'}`}>{label}</button>)}
        </nav>

        {tab === 'overview' && (
          <div className="space-y-8">
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
              <Kpi label="Organizations" value={data.organizations.length} detail={`${stats.recentChurches} new churches in 30 days`} icon="◈" />
              <Kpi label="Churches" value={data.churches.length} detail="All platform tenants" icon="⌂" />
              <Kpi label="People" value={data.profiles.length} detail={`${stats.recentUsers} new users in 30 days`} icon="♙" />
              <Kpi label="Sermon sessions" value={data.sermons.length} detail="Across all churches" icon="▤" />
              <Kpi label="Live subscriptions" value={tableReady.subscriptions ? stats.activeSubscriptions.length : '—'} detail={tableReady.subscriptions ? `${stats.pastDue.length} need attention` : 'Migration required'} icon="◉" />
              <Kpi label="Recurring value" value={tableReady.subscriptions ? money(stats.mrr) : '—'} detail={tableReady.subscriptions ? 'From configured plans' : 'Provider not configured'} icon="₦" />
            </section>

            <section className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
              <div className={`${CARD} p-6`}>
                <SectionTitle eyebrow="Growth pulse" title="Church creation trend"><span className="text-[#5a6a7a] font-sans text-xs">Last six months</span></SectionTitle>
                <div className="h-48 flex items-end gap-3 border-b border-[#1e3050] pt-5">
                  {growth.map(item => <div key={item.label} className="flex-1 h-full flex flex-col items-center justify-end gap-2"><span className="text-[#c8b89a] font-sans text-xs">{item.count || ''}</span><div className="w-full max-w-12 rounded-t-md bg-gradient-to-t from-[#8e6d16] to-[#d4af37] transition-all" style={{ height: `${Math.max(item.count ? 12 : 3, (item.count / maxGrowth) * 100)}%` }} /><span className="text-[#5a6a7a] font-sans text-[10px]">{item.label}</span></div>)}
                </div>
              </div>

              <div className={`${CARD} p-6`}>
                <SectionTitle eyebrow="Control plane" title="Subscription readiness"><button onClick={() => setTab('settings')} className="text-[#d4af37] font-sans text-xs hover:underline">Open settings →</button></SectionTitle>
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#1e3050] pb-3"><span className="text-[#9aabbc] font-sans text-sm">Global flag</span><StatusBadge status={settingsReady ? (settings.subscription_enforcement_enabled ? 'warning' : 'active') : 'pending'} /></div>
                  <div className="flex items-center justify-between border-b border-[#1e3050] pb-3"><span className="text-[#9aabbc] font-sans text-sm">Plan ledger</span><StatusBadge status={tableReady.subscriptions ? 'connected' : 'pending'} /></div>
                  <div className="flex items-center justify-between border-b border-[#1e3050] pb-3"><span className="text-[#9aabbc] font-sans text-sm">Verified webhooks</span><StatusBadge status="pending" /></div>
                  <p className="text-[#5a6a7a] font-sans text-xs leading-relaxed">The enforcement flag is deliberately non-blocking in this release. It records platform intent while payment adapters and verified webhooks are completed.</p>
                </div>
              </div>
            </section>

            <section className="grid gap-5 xl:grid-cols-2">
              <div className={`${CARD} p-6`}>
                <SectionTitle eyebrow="Latest tenants" title="Recently added churches"><button onClick={() => setTab('churches')} className="text-[#d4af37] font-sans text-xs hover:underline">View all →</button></SectionTitle>
                <div className="space-y-2">{data.churches.slice(0, 5).map(item => <div key={item.id} className="flex items-center gap-3 py-2 border-b border-[#15283a] last:border-0"><div className="w-9 h-9 rounded-xl bg-[#1d3043] text-[#d4af37] flex items-center justify-center font-serif">{item.name?.[0] || 'C'}</div><div className="min-w-0 mr-auto"><p className="text-[#f5ead6] font-sans text-sm truncate">{item.name}</p><p className="text-[#5a6a7a] font-sans text-xs truncate">{organizationsById.get(item.org_id)?.name || 'Unknown organization'} · {dateLabel(item.created_at)}</p></div><StatusBadge status={item.platform_status || 'active'} /></div>)}{!data.churches.length && <EmptyState title="No churches yet" detail="New tenants will appear here." />}</div>
              </div>
              <div className={`${CARD} p-6`}>
                <SectionTitle eyebrow="Recent activity" title="Platform pulse"><button onClick={() => setTab('activity')} className="text-[#d4af37] font-sans text-xs hover:underline">Open activity →</button></SectionTitle>
                <div className="space-y-2">{data.platformActivity.slice(0, 5).map(item => <div key={item.id} className="py-2 border-b border-[#15283a] last:border-0"><p className="text-[#c8b89a] font-sans text-sm">{item.action}</p><p className="text-[#5a6a7a] font-sans text-xs mt-1">{dateTimeLabel(item.created_at)}</p></div>)}{!data.platformActivity.length && <p className="text-[#5a6a7a] font-sans text-sm py-5">No platform activity recorded yet. Actions from this console will appear here after the migration is applied.</p>}</div>
              </div>
            </section>
          </div>
        )}

        {tab === 'organizations' && (
          <div className="space-y-5">
            <SectionTitle eyebrow="Tenant management" title="Organizations"><button onClick={() => setShowOrgForm(value => !value)} className="bg-[#d4af37] text-[#07111b] font-sans font-semibold text-sm px-4 py-2 rounded-lg">{showOrgForm ? 'Close form' : '+ Add organization'}</button></SectionTitle>
            {showOrgForm && <form onSubmit={createOrganization} className={`${CARD} p-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]`}><input className={INPUT} placeholder="Organization name" value={orgForm.name} onChange={event => setOrgForm({ ...orgForm, name: event.target.value, slug: orgForm.slug || slugify(event.target.value) })} required /><input className={INPUT} placeholder="URL slug" value={orgForm.slug} onChange={event => setOrgForm({ ...orgForm, slug: slugify(event.target.value) })} required /><button disabled={savingOrg} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2 font-sans font-semibold text-sm">{savingOrg ? 'Creating…' : 'Create'}</button></form>}
            <div className="flex gap-3"><input className={`${INPUT} max-w-md`} placeholder="Search organizations…" value={search} onChange={event => setSearch(event.target.value)} /><button onClick={() => setSearch('')} className="text-[#8191a2] font-sans text-sm">Clear</button></div>
            <div className={`${CARD} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Organization</th><th className="px-5 py-3">Churches</th><th className="px-5 py-3">People</th><th className="px-5 py-3">Created</th><th className="px-5 py-3">Status</th><th className="px-5 py-3" /></tr></thead><tbody>{tableItems(visibleOrganizations, 'organizations').map(item => { const churchCount = data.churches.filter(church => church.org_id === item.id).length; const userCount = data.profiles.filter(user => user.org_id === item.id).length; return <tr key={item.id} className={`border-t border-[#15283a] hover:bg-[#102133] cursor-pointer ${selectedOrgId === item.id ? 'bg-[#11283b]' : ''}`} onClick={() => setSelectedOrgId(item.id)}><td className="px-5 py-4"><p className="text-[#f5ead6] font-sans text-sm">{item.name}</p><p className="text-[#5a6a7a] font-sans text-xs">/{item.slug}</p></td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{churchCount}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{userCount}</td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{dateLabel(item.created_at)}</td><td className="px-5 py-4"><StatusBadge status={item.platform_status || 'active'} /></td><td className="px-5 py-4 text-right"><button onClick={event => { event.stopPropagation(); toggleOrganization(item); }} className="text-[#8191a2] hover:text-red-300 font-sans text-xs">{item.platform_status === 'suspended' ? 'Restore' : 'Suspend'}</button></td></tr>; })}</tbody></table></div>{!visibleOrganizations.length && <EmptyState title="No matching organizations" />}<Pagination page={tablePage('organizations')} pageSize={pageSize} total={visibleOrganizations.length} onPage={page => setTablePage('organizations', page)} label="organizations" /></div>
            {selectedOrg && <div className={`${CARD} p-6`}><SectionTitle eyebrow="Selected organization" title={selectedOrg.name}><button onClick={() => setSelectedOrgId(null)} className="text-[#8191a2] font-sans text-xs">Close</button></SectionTitle><div className="grid gap-4 sm:grid-cols-3"><Kpi label="Churches" value={data.churches.filter(item => item.org_id === selectedOrg.id).length} detail="Owned tenants" icon="⌂" /><Kpi label="People" value={data.profiles.filter(item => item.org_id === selectedOrg.id).length} detail="Linked profiles" icon="♙" /><Kpi label="Sermons" value={data.sermons.filter(item => data.churches.some(church => church.org_id === selectedOrg.id && church.id === item.church_id)).length} detail="Recorded sessions" icon="▤" /></div><div className="mt-5 flex flex-wrap gap-3"><Link to="/admin" className="border border-[#243444] rounded-lg px-4 py-2 text-[#c8b89a] font-sans text-sm">Open organization admin</Link><span className="text-[#5a6a7a] font-sans text-xs self-center">Cross-tenant editing remains restricted to explicit platform actions.</span></div></div>}
          </div>
        )}

        {tab === 'churches' && (
          <div className="space-y-5">
            <SectionTitle eyebrow="Tenant management" title="All churches"><div className="flex gap-3"><input className="bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm w-64" placeholder="Search churches…" value={search} onChange={event => setSearch(event.target.value)} /><button onClick={() => setSearch('')} className="text-[#8191a2] font-sans text-sm">Clear</button></div></SectionTitle>
            <div className={`${CARD} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Church</th><th className="px-5 py-3">Organization</th><th className="px-5 py-3">People</th><th className="px-5 py-3">Sermons</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Action</th></tr></thead><tbody>{tableItems(visibleChurches, 'churches').map(item => { const members = data.profiles.filter(user => user.church_id === item.id).length; const sermons = data.sermons.filter(sermon => sermon.church_id === item.id).length; return <tr key={item.id} className="border-t border-[#15283a] hover:bg-[#102133]"><td className="px-5 py-4"><p className="text-[#f5ead6] font-sans text-sm">{item.name}</p><p className="text-[#5a6a7a] font-sans text-xs">/c/{item.slug}</p></td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{organizationsById.get(item.org_id)?.name || '—'}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{members}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{sermons}</td><td className="px-5 py-4"><StatusBadge status={item.platform_status || 'active'} /></td><td className="px-5 py-4"><button onClick={() => toggleChurch(item)} className="text-[#8191a2] hover:text-red-300 font-sans text-xs">{item.platform_status === 'suspended' ? 'Restore' : 'Suspend'}</button></td></tr>; })}</tbody></table></div>{!visibleChurches.length && <EmptyState title="No matching churches" />}<Pagination page={tablePage('churches')} pageSize={pageSize} total={visibleChurches.length} onPage={page => setTablePage('churches', page)} label="churches" /></div>
          </div>
        )}

        {tab === 'subscriptions' && (
          <div className="space-y-6">
            <SectionTitle eyebrow="Revenue operations" title="Subscriptions and entitlements"><button onClick={() => setTab('settings')} className="text-[#d4af37] font-sans text-xs hover:underline">Global controls →</button></SectionTitle>
            {!tableReady.subscriptions && <div className="border border-amber-900 bg-amber-950/30 rounded-xl px-5 py-4 text-amber-200 font-sans text-sm">Subscription tables are not available in this Supabase project yet. Apply the CHMS foundation migration first. No church access is being blocked.</div>}
            {subscriptionChurchId && <form onSubmit={saveSubscription} className={`${CARD} p-6 space-y-4`}><div className="flex items-start justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Manual entitlement record</p><h3 className="font-serif text-2xl mt-1">Assign a plan</h3><p className="text-[#718397] font-sans text-xs mt-2">This records billing state only. It does not activate payment processing or block church access.</p></div><button type="button" onClick={() => setSubscriptionChurchId(null)} className="text-[#8191a2] font-sans text-xs">Close</button></div><div className="grid gap-4 md:grid-cols-4"><div><label className="block text-[#c8b89a] font-sans text-xs mb-1">Church</label><div className="bg-[#152333] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm">{data.churches.find(church => church.id === subscriptionChurchId)?.name || 'Selected church'}</div></div><label className="block text-[#c8b89a] font-sans text-xs">Plan<select className={`${INPUT} mt-1`} value={subscriptionDraft.plan_id} onChange={event => setSubscriptionDraft({ ...subscriptionDraft, plan_id: event.target.value })} required>{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.price_minor, plan.currency)}</option>)}</select></label><label className="block text-[#c8b89a] font-sans text-xs">Status<select className={`${INPUT} mt-1`} value={subscriptionDraft.status} onChange={event => setSubscriptionDraft({ ...subscriptionDraft, status: event.target.value })}>{['incomplete', 'trialing', 'active', 'past_due', 'cancelled', 'expired'].map(status => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label><div className="flex items-end"><button disabled={savingSubscription} className="w-full bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{savingSubscription ? 'Saving…' : 'Save subscription'}</button></div></div><div className="grid gap-4 md:grid-cols-2"><label className="block text-[#c8b89a] font-sans text-xs">Period starts<input type="datetime-local" className={`${INPUT} mt-1`} value={subscriptionDraft.current_period_start} onChange={event => setSubscriptionDraft({ ...subscriptionDraft, current_period_start: event.target.value })} /></label><label className="block text-[#c8b89a] font-sans text-xs">Period ends<input type="datetime-local" className={`${INPUT} mt-1`} value={subscriptionDraft.current_period_end} onChange={event => setSubscriptionDraft({ ...subscriptionDraft, current_period_end: event.target.value })} /></label></div></form>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Active / trialing" value={tableReady.subscriptions ? stats.activeSubscriptions.length : '—'} detail="Current subscription records" icon="◉" /><Kpi label="Past due" value={tableReady.subscriptions ? stats.pastDue.length : '—'} detail="Needs billing attention" icon="!" tone="muted" /><Kpi label="Configured plans" value={tableReady.subscriptions ? data.plans.length : '—'} detail="Provider-independent catalog" icon="▦" /><Kpi label="Enforcement" value={enforcementLabel} detail="No route enforcement yet" icon="⚙" tone="muted" /></div>
            <div className="grid gap-5 xl:grid-cols-2"><div className={`${CARD} p-6`}><SectionTitle eyebrow="Catalog" title="Plans"><div className="text-[#5a6a7a] font-sans text-xs">Readiness view</div></SectionTitle>{data.plans.length ? <div className="space-y-3">{data.plans.map(plan => <div key={plan.id} className="flex items-center gap-4 border-b border-[#15283a] pb-3"><div className="w-9 h-9 rounded-lg bg-[#1d3043] text-[#d4af37] flex items-center justify-center">▦</div><div className="mr-auto"><p className="text-[#f5ead6] font-sans text-sm">{plan.name}</p><p className="text-[#5a6a7a] font-sans text-xs">{plan.code} · {plan.billing_interval}</p></div><p className="text-[#c8b89a] font-sans text-sm">{money(plan.price_minor, plan.currency)}</p><StatusBadge status={plan.is_active ? 'active' : 'suspended'} /></div>)}</div> : <EmptyState title="No plans configured" detail="Plans will appear after they are created in the platform catalog." />}</div><div className={`${CARD} p-6`}><SectionTitle eyebrow="Tenant billing" title="Subscription coverage" /><div className="space-y-3">{data.churches.slice(0, 12).map(church => { const subscription = data.subscriptions.find(item => item.church_id === church.id); const plan = subscription ? plansById.get(subscription.plan_id) : null; return <div key={church.id} className="flex items-center gap-3 border-b border-[#15283a] pb-3"><div className="mr-auto"><p className="text-[#f5ead6] font-sans text-sm">{church.name}</p><p className="text-[#5a6a7a] font-sans text-xs">{plan?.name || 'No subscription record'}{subscription?.current_period_end ? ` · Ends ${dateLabel(subscription.current_period_end)}` : ''}</p></div><StatusBadge status={subscription?.status || 'incomplete'} /><button onClick={() => openSubscription(church)} className="text-[#d4af37] hover:text-[#f5ead6] font-sans text-xs">{subscription ? 'Manage' : 'Assign'}</button></div>; })}{!data.churches.length && <EmptyState title="No churches to evaluate" />}</div></div></div>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-5"><SectionTitle eyebrow="Identity and access" title="All platform users"><div className="flex gap-3"><select className="bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#c8b89a] font-sans text-sm" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}><option value="all">All roles</option>{ROLES.map(role => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}</select><input className="bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm w-64" placeholder="Search users…" value={search} onChange={event => setSearch(event.target.value)} /></div></SectionTitle><div className={`${CARD} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Person</th><th className="px-5 py-3">Organization</th><th className="px-5 py-3">Church</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Joined</th></tr></thead><tbody>{tableItems(visibleProfiles, 'users').map(item => <tr key={item.id} className="border-t border-[#15283a] hover:bg-[#102133]"><td className="px-5 py-4"><p className="text-[#f5ead6] font-sans text-sm">{item.full_name || 'Unnamed member'}</p><p className="text-[#5a6a7a] font-sans text-xs">{item.id.slice(0, 8)}…</p></td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{organizationsById.get(item.org_id)?.name || '—'}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-sm">{churchesById.get(item.church_id)?.name || 'Unassigned'}</td><td className="px-5 py-4"><select value={item.role || 'church_member'} onChange={event => changeRole(item, event.target.value)} className="bg-[#09131e] border border-[#243444] text-[#c8b89a] rounded-lg px-2 py-1.5 text-xs font-sans">{ROLES.map(role => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}</select></td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{dateLabel(item.created_at)}</td></tr>)}</tbody></table></div>{!visibleProfiles.length && <EmptyState title="No matching users" />}<Pagination page={tablePage('users')} pageSize={pageSize} total={visibleProfiles.length} onPage={page => setTablePage('users', page)} label="users" /></div></div>
        )}

        {tab === 'activity' && (
          <div className="space-y-5"><SectionTitle eyebrow="Audit and observability" title="Platform activity"><span className="text-[#5a6a7a] font-sans text-xs">Newest first</span></SectionTitle>{!tableReady.activity && <div className="border border-amber-900 bg-amber-950/30 rounded-xl px-5 py-4 text-amber-200 font-sans text-sm">Activity tables are not available yet. Apply the foundation migration to begin recording platform actions.</div>}<div className={`${CARD} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Action</th><th className="px-5 py-3">Entity</th><th className="px-5 py-3">Actor</th><th className="px-5 py-3">When</th></tr></thead><tbody>{tableItems(activityRows, 'activity').map(item => <tr key={`${item.entity_type || 'church'}-${item.id}`} className="border-t border-[#15283a]"><td className="px-5 py-4 text-[#f5ead6] font-sans text-sm">{item.action}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-xs">{item.entity_type || 'church'} {item.entity_id ? `${item.entity_id.slice(0, 8)}…` : ''}</td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{item.actor_id ? `${item.actor_id.slice(0, 8)}…` : 'System'}</td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{dateTimeLabel(item.created_at)}</td></tr>)}</tbody></table></div>{!data.platformActivity.length && !data.activity.length && <EmptyState title="No activity recorded" detail="Platform actions will appear after the migration is applied." />}<Pagination page={tablePage('activity')} pageSize={pageSize} total={activityRows.length} onPage={page => setTablePage('activity', page)} label="activity records" /></div></div>
        )}

        {tab === 'settings' && (
          <div className="space-y-6 max-w-5xl"><SectionTitle eyebrow="Platform policy" title="Global settings"><StatusBadge status={settingsReady ? 'connected' : 'pending'} /></SectionTitle><div className={`${CARD} p-6`}><div className="flex items-start gap-5"><div className="w-12 h-12 rounded-2xl bg-[#2b2410] text-[#d4af37] flex items-center justify-center text-xl">⚙</div><div className="mr-auto"><h3 className="font-serif text-xl text-[#f5ead6]">Subscription enforcement</h3><p className="text-[#718397] font-sans text-sm mt-2 max-w-2xl">Prepare the platform to require an active subscription for selected cloud features. This control is persisted globally, but the application does not enforce it yet, so switching it will not lock out any existing church.</p><div className="mt-4"><StatusBadge status={settingsReady ? (settings.subscription_enforcement_enabled ? 'warning' : 'active') : 'pending'} /><span className="text-[#8191a2] font-sans text-xs ml-2">{enforcementLabel}</span></div></div><button onClick={toggleEnforcement} disabled={savingSetting || !settingsReady} className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${settings.subscription_enforcement_enabled ? 'bg-[#d4af37]' : 'bg-[#243444]'} disabled:opacity-40`} aria-label="Toggle subscription enforcement"><span className={`absolute top-1 w-6 h-6 rounded-full bg-[#f5ead6] transition-transform ${settings.subscription_enforcement_enabled ? 'translate-x-7' : 'translate-x-1'}`} /></button></div></div><div className="grid gap-5 md:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-[#d4af37] text-xl">1</p><h3 className="text-[#f5ead6] font-sans text-sm mt-3">Choose provider</h3><p className="text-[#718397] font-sans text-xs mt-1">Paystack, Flutterwave, or Stripe through an adapter.</p></div><div className={`${CARD} p-5`}><p className="text-[#d4af37] text-xl">2</p><h3 className="text-[#f5ead6] font-sans text-sm mt-3">Verify webhooks</h3><p className="text-[#718397] font-sans text-xs mt-1">Only server-side verified events can activate plans.</p></div><div className={`${CARD} p-5`}><p className="text-[#d4af37] text-xl">3</p><h3 className="text-[#f5ead6] font-sans text-sm mt-3">Enable enforcement</h3><p className="text-[#718397] font-sans text-xs mt-1">A later release will apply the flag to cloud-only features.</p></div></div><div className={`${CARD} p-6`}><SectionTitle eyebrow="Safety contract" title="What this release does not do" /><ul className="space-y-3 text-[#9aabbc] font-sans text-sm"><li>• It does not block a church because a subscription is missing.</li><li>• It does not accept payment success from a browser redirect.</li><li>• It does not store card numbers or payment credentials.</li><li>• It does record the platform setting and administrator action for a future enforcement release.</li></ul></div></div>
        )}
      </main>
    </div>
  );
}
