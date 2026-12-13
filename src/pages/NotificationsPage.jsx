import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const LABEL = 'block text-[#c8b89a] font-sans text-xs';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';
const TYPES = ['general', 'announcement', 'event', 'sermon', 'request', 'finance', 'pastoral'];

function displayDate(value) { const date = new Date(String(value || '').replace(' ', 'T')); return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function recipientName(item) { return item.full_name?.trim() || item.email; }

export default function NotificationsPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState({ recipient_user_id: '', notification_type: 'general', title: '', body: '', link_url: '' });
  const [sending, setSending] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const isOrganisation = activeWorkspace?.type === 'organisation';
  const pagedNotifications = notifications.slice((page - 1) * pageSize, page * pageSize);

  async function load() {
    setLoading(true);
    const [inboxResult, recipientResult] = await Promise.all([supabase.notifications.inbox(), supabase.notifications.recipients()]);
    if (inboxResult.error) setNotice({ type: 'error', message: inboxResult.error.message });
    else {
      setNotifications(inboxResult.data?.notifications || []);
      setUnread(inboxResult.data?.unread_count || 0);
      setPage(1);
    }
    if (!recipientResult.error) {
      const nextRecipients = recipientResult.data || [];
      setRecipients(nextRecipients);
      setForm(current => current.recipient_user_id || !nextRecipients[0] ? current : { ...current, recipient_user_id: nextRecipients[0].id });
    }
    setLoading(false);
  }

  useEffect(() => { if (profile) load(); }, [profile?.id, activeWorkspace?.id]);
  function setField(key, value) { setForm(current => ({ ...current, [key]: value })); }

  async function markRead(id) {
    const result = await supabase.notifications.markRead(id);
    if (!result.error) {
      setNotifications(current => current.map(item => item.id === id ? { ...item, read_at: item.read_at || new Date().toISOString() } : item));
      setUnread(current => Math.max(0, current - 1));
    }
  }

  async function send(event) {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    const result = await supabase.notifications.send(form);
    if (result.error) setNotice({ type: 'error', message: result.error.message });
    else { setNotice({ type: 'success', message: 'Notification sent to the selected user.' }); setForm(current => ({ ...current, title: '', body: '', link_url: '' })); }
    setSending(false);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-sans text-xl animate-pulse">Loading notifications…</span></div>;

  return <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
    <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-lg">Notifications</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">In-app church communication</p></div><div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/requests" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Requests</Link><Link to="/events" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Events</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>
    <main className="max-w-[1400px] mx-auto p-5 lg:p-8 space-y-6">
      {notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}
      <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">{isOrganisation ? 'Organisation management' : 'Communication centre'}</p><h1 className="font-serif text-4xl mt-2">{isOrganisation ? 'Notifications across your organisation' : 'Keep the church connected'}</h1><p className="text-[#718397] font-sans text-sm mt-2">{isOrganisation ? 'Read your inbox and send targeted messages to authorised people within the active organisation.' : 'Read personal notifications and send targeted messages to people in your church workspace.'}</p></div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <section className={`${CARD} overflow-hidden`}><div className="px-5 py-4 border-b border-[#1e3050] flex items-center gap-3"><div className="mr-auto"><h2 className="font-serif text-xl">Your inbox</h2><p className="text-[#718397] font-sans text-xs mt-1">{unread} unread · {notifications.length} recent notification{notifications.length === 1 ? '' : 's'}</p></div>{unread > 0 && <span className="rounded-full bg-[#d4af37] text-[#07111b] px-2.5 py-1 text-xs font-sans font-semibold">{unread}</span>}</div>{pagedNotifications.map(item => <article key={item.id} className={`px-5 py-5 border-b border-[#15283a] ${item.read_at ? '' : 'bg-[#102133]'}`}><div className="flex items-start gap-3"><div className="mr-auto"><div className="flex flex-wrap items-center gap-2"><h3 className="text-[#f5ead6] font-sans font-semibold text-sm">{item.title}</h3><span className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">{item.notification_type}</span>{!item.read_at && <span className="rounded-full bg-[#d4af37] text-[#07111b] px-2 py-0.5 text-[9px] uppercase tracking-wider font-sans">New</span>}</div><p className="text-[#8191a2] font-sans text-xs mt-2">{displayDate(item.created_at)}</p><p className="text-[#c8b89a] font-sans text-sm mt-3 whitespace-pre-wrap">{item.body}</p>{item.link_url && <Link to={item.link_url} className="inline-block text-[#d4af37] hover:text-[#f5ead6] font-sans text-xs mt-3">Open related page →</Link>}</div>{!item.read_at && <button onClick={() => markRead(item.id)} className="border border-[#243444] text-[#c8b89a] hover:text-[#f5ead6] rounded-lg px-3 py-2 font-sans text-xs shrink-0">Mark read</button>}</div></article>)}{!notifications.length && <p className="px-5 py-14 text-center text-[#718397] font-sans text-sm">Your inbox is clear.</p>}{notifications.length > 0 && <Pagination page={page} pageSize={pageSize} total={notifications.length} onPage={setPage} label="notifications" />}</section>
        <section className={`${CARD} p-5`}><div className="mb-5"><h2 className="font-serif text-xl">Send a notification</h2><p className="text-[#718397] font-sans text-xs mt-1">{isOrganisation ? 'Recipients are limited by the active organisation workspace.' : 'Available to church and organisation administrators with communication permission.'}</p></div>{recipients.length ? <form onSubmit={send} className="space-y-4"><label className={LABEL}>Recipient<select className={`${INPUT} mt-1`} value={form.recipient_user_id} onChange={event => setField('recipient_user_id', event.target.value)} required>{recipients.map(item => <option key={item.id} value={item.id}>{recipientName(item)} · {item.role}</option>)}</select></label><label className={LABEL}>Type<select className={`${INPUT} mt-1`} value={form.notification_type} onChange={event => setField('notification_type', event.target.value)}>{TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></label><label className={LABEL}>Title<input className={`${INPUT} mt-1`} value={form.title} onChange={event => setField('title', event.target.value)} required placeholder="Service reminder" /></label><label className={LABEL}>Message<textarea className={`${INPUT} mt-1 min-h-32`} value={form.body} onChange={event => setField('body', event.target.value)} required placeholder="Write the message…" /></label><label className={LABEL}>Related page <span className="text-[#718397]">(optional)</span><input className={`${INPUT} mt-1`} value={form.link_url} onChange={event => setField('link_url', event.target.value)} placeholder="/events" /></label><button type="submit" disabled={sending} className="w-full bg-[#d4af37] disabled:opacity-50 text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm">{sending ? 'Sending…' : 'Send notification'}</button></form> : <div className="border border-[#243444] rounded-xl p-4 text-[#718397] font-sans text-sm">You can read your inbox. Sending is available to administrators with the notifications.manage permission.</div>}</section>
      </div>
    </main>
  </div>;
}
