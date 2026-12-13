import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const CARD = 'rounded-2xl border border-[#243444] bg-[#0d1b2a]';
const INPUT = 'w-full rounded-lg border border-[#30465a] bg-[#102133] px-3 py-2.5 text-sm text-[#f3f5f8] outline-none placeholder:text-[#6f8294] focus:border-[#83d6e8]';
const TABS = [
  ['overview', 'Overview'], ['inbox', 'Inbox'], ['sent', 'Sent communications'],
  ['scheduled', 'Scheduled'], ['drafts', 'Drafts'], ['templates', 'Templates'],
  ['logs', 'Delivery logs'], ['settings', 'Communication settings'],
];

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function Stat({ label, value, detail }) {
  return <div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.22em] text-[#83d6e8]">{label}</p><p className="mt-3 font-serif text-3xl text-[#f3f5f8]">{value}</p>{detail && <p className="mt-2 text-xs text-[#7e96aa]">{detail}</p>}</div>;
}

export default function CommunicationCentrePage() {
  const { activeWorkspace, profile, signOut } = useAuth();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [context, setContext] = useState({ recipients: [], churches: [], branches: [], groups: [], channels: [] });
  const [communications, setCommunications] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [deliveryLogs, setDeliveryLogs] = useState([]);
  const [inbox, setInbox] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ subject: '', body: '', category: 'general', priority: 'normal', mode: 'workspace_all', targetIds: [], channel: 'in_app', schedule: '' });

  const scopeLabel = activeWorkspace?.type === 'organisation' ? 'Organisation' : activeWorkspace?.type === 'branch' ? 'Branch' : 'Church';
  const recipients = context.recipients || [];
  const selectedTargetIds = new Set(form.targetIds);
  const estimate = useMemo(() => {
    if (form.mode === 'workspace_all') return recipients.length;
    if (form.mode === 'individual') return form.targetIds.filter((id) => recipients.some((item) => item.id === id)).length;
    if (form.mode === 'church') return new Set(recipients.filter((item) => selectedTargetIds.has(item.church_id)).map((item) => item.id)).size;
    if (form.mode === 'branch') return new Set(recipients.filter((item) => selectedTargetIds.has(item.branch_id)).map((item) => item.id)).size;
    if (['ministry', 'department', 'group', 'team'].includes(form.mode)) return (context.groups || []).filter((item) => selectedTargetIds.has(item.id)).reduce((total, item) => total + Number(item.member_count || 0), 0);
    return 0;
  }, [form.mode, form.targetIds, recipients, context.groups]);

  async function load() {
    setLoading(true);
    const [overviewResult, contextResult, listResult, inboxResult, templatesResult, deliveriesResult] = await Promise.all([
      supabase.communications.overview(), supabase.communications.context(), supabase.communications.list(), supabase.notifications.inbox(), supabase.communications.templates(), supabase.communications.deliveries(),
    ]);
    const failure = [overviewResult, contextResult, listResult, inboxResult].find((result) => result.error);
    if (failure) setNotice({ type: 'error', message: failure.error.message });
    else setNotice(null);
    if (!overviewResult.error) setOverview(overviewResult.data);
    if (!contextResult.error) setContext(contextResult.data || {});
    if (!listResult.error) setCommunications(listResult.data || []);
    if (!inboxResult.error) { setInbox(inboxResult.data?.notifications || []); setUnread(Number(inboxResult.data?.unread_count || 0)); }
    if (!templatesResult.error) setTemplates(templatesResult.data || []);
    if (!deliveriesResult.error) setDeliveryLogs(deliveriesResult.data || []);
    setLoading(false);
  }

  useEffect(() => { if (profile) load(); }, [profile?.id, activeWorkspace?.id]);

  function update(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function toggleTarget(id) { setForm((current) => ({ ...current, targetIds: current.targetIds.includes(id) ? current.targetIds.filter((item) => item !== id) : [...current.targetIds, id] })); }
  function audiencePayload() {
    if (form.mode === 'workspace_all') return [{ type: 'workspace_all', include_mode: 'include' }];
    return form.targetIds.map((target_id) => ({ type: form.mode, target_id, include_mode: 'include' }));
  }
  function targetOptions() {
    if (form.mode === 'church') return context.churches || [];
    if (form.mode === 'branch') return context.branches || [];
    if (form.mode === 'individual') return recipients;
    if (['ministry', 'department', 'group', 'team'].includes(form.mode)) return (context.groups || []).filter((item) => form.mode === 'group' ? ['small_group', 'other'].includes(item.group_type) : item.group_type === form.mode);
    return [];
  }

  async function submit(event, status) {
    event.preventDefault();
    setSending(true); setNotice(null);
    const result = await supabase.communications.create({ subject: form.subject, body: form.body, category: form.category, priority: form.priority, channels: [form.channel], audiences: audiencePayload(), status, scheduled_at: form.schedule || null });
    if (result.error) setNotice({ type: 'error', message: result.error.message });
    else { setNotice({ type: 'success', message: status === 'send' ? `Communication sent to ${result.data.recipient_count} eligible recipient${result.data.recipient_count === 1 ? '' : 's'}.` : status === 'scheduled' ? 'Communication scheduled.' : 'Draft saved.' }); setForm({ subject: '', body: '', category: 'general', priority: 'normal', mode: 'workspace_all', targetIds: [], channel: 'in_app', schedule: '' }); setTab(status === 'send' ? 'sent' : status === 'scheduled' ? 'scheduled' : 'drafts'); await load(); }
    setSending(false);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#83d6e8] font-sans text-xl animate-pulse">Loading Communication Centre…</span></div>;

  const summary = overview?.summary || {};
  const deliveries = overview?.deliveries || {};
  const targetOptionsList = targetOptions();

  return <div className="min-h-screen bg-[#07111b] text-[#f3f5f8]">
    <header className="sticky top-0 z-20 flex items-center gap-4 border-b border-[#243444] bg-[#111923] px-6 py-3"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#30465a]" /><div><p className="font-serif text-lg">Communication Centre</p><p className="text-[10px] uppercase tracking-[0.2em] text-[#74899b]">{scopeLabel} communications</p></div><div className="ml-auto flex items-center gap-4"><Link to={activeWorkspace?.type === 'organisation' ? '/organisation' : '/dashboard'} className="text-sm text-[#9eb1c1] hover:text-white">Dashboard</Link><button onClick={signOut} className="text-sm text-[#9eb1c1] hover:text-red-200">Sign out</button></div></header>
    <main className="mx-auto max-w-[1500px] space-y-6 p-5 lg:p-8">
      {notice && <div className={`rounded-xl border px-4 py-3 text-sm ${notice.type === 'error' ? 'border-red-800 bg-red-950/40 text-red-200' : 'border-[#267d8e] bg-[#0c3441] text-[#b9f1fa]'}`}>{notice.message}</div>}
      <div><p className="text-[10px] uppercase tracking-[0.28em] text-[#83d6e8]">Church management</p><h1 className="mt-2 font-serif text-4xl">Communication Centre</h1><p className="mt-2 max-w-3xl text-sm text-[#8fa5b6]">Coordinate announcements, reminders and ministry communications within the active workspace. Personal notifications remain in the inbox.</p></div>
      <nav className="flex flex-wrap gap-2 border-b border-[#243444] pb-3">{TABS.map(([id, label]) => <button key={id} onClick={() => setTab(id)} className={`rounded-lg px-3 py-2 text-xs ${tab === id ? 'bg-[#83d6e8] font-semibold text-[#07111b]' : 'border border-[#243444] text-[#9eb1c1] hover:border-[#83d6e8]'}`}>{label}{id === 'inbox' && unread > 0 ? ` · ${unread}` : ''}</button>)}</nav>

      {tab === 'overview' && <>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6"><Stat label="Communications sent" value={summary.sent || 0} detail="Manual communications" /><Stat label="Delivered in app" value={deliveries.sent || 0} detail="Provider accepted" /><Stat label="Pending" value={summary.scheduled || 0} detail="Scheduled or queued" /><Stat label="Failed" value={deliveries.failed || 0} detail="Needs review" /><Stat label="Scheduled" value={summary.scheduled || 0} detail="Upcoming delivery" /><Stat label="Unread inbox" value={unread} detail="Personal notifications" /></section>
        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"><div className={`${CARD} overflow-hidden`}><div className="flex items-center border-b border-[#243444] px-5 py-4"><div className="mr-auto"><h2 className="font-serif text-xl">Recent communications</h2><p className="mt-1 text-xs text-[#7890a2]">Maximum five latest records in this workspace.</p></div><button onClick={() => setTab('sent')} className="text-xs text-[#83d6e8]">View all →</button></div>{(overview?.recent || []).map((item) => <div key={item.id} className="flex items-center gap-4 border-b border-[#172a3b] px-5 py-4"><div className="mr-auto"><p className="text-sm font-semibold">{item.subject}</p><p className="mt-1 text-xs text-[#7890a2]">{item.category} · {item.recipient_count || 0} recipients · {dateLabel(item.sent_at || item.created_at)}</p></div><span className="rounded-full border border-[#2e5c69] px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#9fe9f4]">{item.status}</span></div>)}{!(overview?.recent || []).length && <p className="px-5 py-12 text-center text-sm text-[#7890a2]">No communications yet.</p>}</div><div className={`${CARD} p-5`}><div className="flex items-center"><div className="mr-auto"><h2 className="font-serif text-xl">Quick communication</h2><p className="mt-1 text-xs text-[#7890a2]">Send to an authorised audience.</p></div><button onClick={() => setTab('compose')} className="rounded-lg bg-[#83d6e8] px-3 py-2 text-xs font-semibold text-[#07111b]">Compose</button></div><div className="mt-5 space-y-3 text-sm text-[#9eb1c1]"><p>✓ In-app delivery is enabled.</p><p>✓ Recipients are deduplicated server-side.</p><p>✓ Scope is revalidated before sending.</p><p className="text-[#e6c66c]">Email, SMS and push will appear only after their providers are configured.</p></div></div></section>
      </>}

      {tab === 'compose' && <section className={`${CARD} p-5 lg:p-7`}><div className="mb-6"><p className="text-[10px] uppercase tracking-[0.24em] text-[#83d6e8]">New communication</p><h2 className="mt-2 font-serif text-2xl">Compose a message</h2><p className="mt-1 text-sm text-[#7890a2]">The server will resolve and deduplicate the selected audience before delivery.</p></div><form onSubmit={(event) => submit(event, 'send')} className="space-y-6"><div className="grid gap-5 lg:grid-cols-2"><label className="text-xs text-[#b6c8d6]">Subject<input className={`${INPUT} mt-2`} value={form.subject} onChange={(event) => update('subject', event.target.value)} required placeholder="Service reminder" /></label><label className="text-xs text-[#b6c8d6]">Category<select className={`${INPUT} mt-2`} value={form.category} onChange={(event) => update('category', event.target.value)}><option value="general">General announcement</option><option value="event">Event reminder</option><option value="ministry">Ministry meeting</option><option value="leadership">Leadership meeting</option><option value="emergency">Emergency announcement</option></select></label></div><label className="text-xs text-[#b6c8d6]">Message<textarea className={`${INPUT} mt-2 min-h-40`} value={form.body} onChange={(event) => update('body', event.target.value)} required placeholder="Write your message…" /></label><div className="grid gap-5 lg:grid-cols-3"><label className="text-xs text-[#b6c8d6]">Audience<select className={`${INPUT} mt-2`} value={form.mode} onChange={(event) => { update('mode', event.target.value); update('targetIds', []); }}><option value="workspace_all">Everyone in this workspace</option><option value="church">Selected churches</option><option value="branch">Selected branches</option><option value="ministry">Selected ministries</option><option value="department">Selected departments</option><option value="group">Selected groups</option><option value="team">Selected teams</option><option value="individual">Specific people</option></select></label><label className="text-xs text-[#b6c8d6]">Priority<select className={`${INPUT} mt-2`} value={form.priority} onChange={(event) => update('priority', event.target.value)}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label className="text-xs text-[#b6c8d6]">Delivery channel<select className={`${INPUT} mt-2`} value={form.channel} onChange={(event) => update('channel', event.target.value)}><option value="in_app">Web in-app notification</option></select></label></div>{form.mode !== 'workspace_all' && <div className="rounded-xl border border-[#30465a] bg-[#102133] p-4"><p className="mb-3 text-xs text-[#b6c8d6]">Choose {form.mode === 'individual' ? 'recipients' : form.mode === 'church' ? 'churches' : form.mode === 'branch' ? 'branches' : form.mode === 'ministry' ? 'ministries' : form.mode === 'department' ? 'departments' : form.mode === 'team' ? 'teams' : 'groups'} · estimated unique recipients: <span className="font-semibold text-[#83d6e8]">{estimate}</span></p><div className="grid max-h-56 gap-2 overflow-auto sm:grid-cols-2">{targetOptionsList.map((item) => <label key={item.id} className="flex items-center gap-2 rounded-lg border border-[#243444] px-3 py-2 text-xs text-[#c9d5de]"><input type="checkbox" checked={selectedTargetIds.has(item.id)} onChange={() => toggleTarget(item.id)} />{item.full_name || item.name || item.email}{item.church_name ? <span className="text-[#718397]">· {item.church_name}</span> : null}{item.member_count ? <span className="ml-auto text-[#83d6e8]">{item.member_count}</span> : null}</label>)}{!targetOptionsList.length && <p className="text-xs text-[#7890a2]">No eligible options found in this workspace.</p>}</div></div>}<div className="flex flex-wrap items-center gap-3 border-t border-[#243444] pt-5"><span className="mr-auto text-xs text-[#7890a2]">{form.mode === 'workspace_all' ? recipients.length : estimate} estimated unique recipient{(form.mode === 'workspace_all' ? recipients.length : estimate) === 1 ? '' : 's'}</span><button type="button" disabled={sending} onClick={(event) => submit(event, 'draft')} className="rounded-lg border border-[#3b556b] px-4 py-2.5 text-sm text-[#b9c9d5]">Save draft</button><button type="submit" disabled={sending || !estimate} className="rounded-lg bg-[#83d6e8] px-5 py-2.5 text-sm font-semibold text-[#07111b] disabled:cursor-not-allowed disabled:opacity-50">{sending ? 'Sending…' : 'Review and send'}</button></div></form></section>}

      {['sent', 'scheduled', 'drafts'].includes(tab) && <section className={`${CARD} overflow-hidden`}><div className="border-b border-[#243444] px-5 py-4"><h2 className="font-serif text-xl">{TABS.find(([id]) => id === tab)?.[1]}</h2><p className="mt-1 text-xs text-[#7890a2]">Communication records for the active workspace.</p></div>{communications.filter((item) => tab === 'sent' ? item.status === 'sent' : tab === 'scheduled' ? item.status === 'scheduled' : item.status === 'draft').map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 border-b border-[#172a3b] px-5 py-4"><div className="mr-auto"><p className="text-sm font-semibold">{item.subject}</p><p className="mt-1 text-xs text-[#7890a2]">{item.category} · {item.recipient_count || 0} recipients · created {dateLabel(item.created_at)}</p></div><span className="text-xs text-[#9fe9f4]">{item.status}</span></div>)}{!communications.filter((item) => tab === 'sent' ? item.status === 'sent' : tab === 'scheduled' ? item.status === 'scheduled' : item.status === 'draft').length && <p className="px-5 py-14 text-center text-sm text-[#7890a2]">Nothing here yet.</p>}</section>}

      {tab === 'inbox' && <section className={`${CARD} overflow-hidden`}><div className="border-b border-[#243444] px-5 py-4"><h2 className="font-serif text-xl">Personal inbox</h2><p className="mt-1 text-xs text-[#7890a2]">Your personal notifications are separate from administrative broadcasts.</p></div>{inbox.slice((page - 1) * 25, page * 25).map((item) => <article key={item.id} className="border-b border-[#172a3b] px-5 py-4"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs text-[#7890a2]">{dateLabel(item.created_at)} · {item.read_at ? 'Read' : 'Unread'}</p><p className="mt-3 whitespace-pre-wrap text-sm text-[#bdccd7]">{item.body}</p></article>)}{!inbox.length && <p className="px-5 py-14 text-center text-sm text-[#7890a2]">Your inbox is clear.</p>}{inbox.length > 25 && <Pagination page={page} pageSize={25} total={inbox.length} onPage={setPage} label="notifications" />}</section>}
      {tab === 'templates' && <section className={`${CARD} overflow-hidden`}><div className="border-b border-[#243444] px-5 py-4"><h2 className="font-serif text-xl">Communication templates</h2><p className="mt-1 text-xs text-[#7890a2]">Reusable messages available within this workspace.</p></div>{templates.map((item) => <div key={item.id} className="flex items-center gap-4 border-b border-[#172a3b] px-5 py-4"><div className="mr-auto"><p className="text-sm font-semibold">{item.name}</p><p className="mt-1 text-xs text-[#7890a2]">{item.category} · {item.subject}</p></div><button onClick={() => { setForm((current) => ({ ...current, subject: item.subject, body: item.body, category: item.category })); setTab('compose'); }} className="rounded-lg border border-[#3b556b] px-3 py-2 text-xs text-[#b9dfe8]">Use template</button></div>)}{!templates.length && <p className="px-5 py-14 text-center text-sm text-[#7890a2]">No templates have been created for this workspace yet.</p>}</section>}
      {tab === 'logs' && <section className={`${CARD} overflow-hidden`}><div className="border-b border-[#243444] px-5 py-4"><h2 className="font-serif text-xl">Delivery logs</h2><p className="mt-1 text-xs text-[#7890a2]">Individual in-app delivery records, scoped to this workspace.</p></div>{deliveryLogs.slice(0, 200).map((item) => <div key={item.id} className="flex flex-wrap items-center gap-4 border-b border-[#172a3b] px-5 py-4"><div className="mr-auto"><p className="text-sm font-semibold">{item.subject}</p><p className="mt-1 text-xs text-[#7890a2]">{item.full_name || item.email} · {item.channel} · {dateLabel(item.created_at)}</p></div><span className="rounded-full border border-[#2e5c69] px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#9fe9f4]">{item.status}</span></div>)}{!deliveryLogs.length && <p className="px-5 py-14 text-center text-sm text-[#7890a2]">No delivery records yet.</p>}</section>}
      {tab === 'settings' && <section className={`${CARD} p-6`}><h2 className="font-serif text-2xl">Communication settings</h2><p className="mt-2 max-w-2xl text-sm text-[#7890a2]">Channels are shown only when their provider is configured. This workspace currently has one operational channel.</p><div className="mt-6 grid gap-4 md:grid-cols-2"><div className="rounded-xl border border-[#2e6b78] bg-[#0c3441] p-4"><p className="text-sm font-semibold text-[#b9f1fa]">Web in-app notifications</p><p className="mt-1 text-xs text-[#a8c4ce]">Available now · recipient inbox and delivery audit are active.</p></div><div className="rounded-xl border border-[#30465a] bg-[#102133] p-4"><p className="text-sm font-semibold text-[#c3d1db]">Email, SMS and push</p><p className="mt-1 text-xs text-[#7890a2]">Provider configuration is required before these channels can be enabled.</p></div></div></section>}
    </main>
  </div>;
}
