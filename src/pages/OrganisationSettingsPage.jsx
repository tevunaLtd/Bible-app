import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a]';
const INPUT = 'w-full rounded-lg border border-[#29445A] bg-[#0a1622] px-3 py-2.5 text-sm text-[#F3F5F8] outline-none focus:border-[#13D9EA]';

export default function OrganisationSettingsPage() {
  const { activeWorkspace } = useAuth();
  const [form, setForm] = useState({ name: '', description: '', country: '', region: '', city: '', address: '', postal_code: '', timezone: 'Africa/Lagos', contact_email: '', phone: '', website_url: '', billing_currency: 'NGN' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    let alive = true;
    async function load() {
      if (activeWorkspace?.type !== 'organisation') return;
      const result = await supabase.from('organizations').select('*').eq('id', activeWorkspace.organisation_id).maybeSingle();
      if (!alive) return;
      if (result.error) setError(result.error.message);
      else if (result.data) setForm(current => ({ ...current, ...result.data }));
      setLoading(false);
    }
    load();
    return () => { alive = false; };
  }, [activeWorkspace?.id]);

  async function submit(event) {
    event.preventDefault(); setSaving(true); setNotice(''); setError('');
    const payload = { name: form.name, description: form.description, country: form.country, region: form.region, city: form.city, address: form.address, postal_code: form.postal_code, timezone: form.timezone, contact_email: form.contact_email, phone: form.phone, website_url: form.website_url, billing_currency: form.billing_currency };
    const result = await supabase.from('organizations').update(payload).eq('id', activeWorkspace.organisation_id);
    if (result.error) setError(result.error.message); else setNotice('Organisation settings saved.');
    setSaving(false);
  }

  if (loading) return <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center text-[#8BD6E8]">Loading organisation settings…</div>;
  return <div className="mx-auto max-w-[1200px] space-y-7 p-6 lg:p-8"><div><p className="text-[10px] uppercase tracking-[0.24em] text-[#13D9EA]">Organisation management</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F8]">Organisation settings</h1><p className="mt-1 text-sm text-[#7F91A3]">Keep your organisation identity, contact details and billing preference current.</p></div><form onSubmit={submit} className={`${CARD} p-6 lg:p-8`}><div className="grid gap-5 md:grid-cols-2"><label className="text-xs text-[#AFC2D0] md:col-span-2">Organisation name *<input required className={`${INPUT} mt-1`} value={form.name || ''} onChange={event => set('name', event.target.value)} /></label><label className="text-xs text-[#AFC2D0] md:col-span-2">Description<textarea className={`${INPUT} mt-1 min-h-24`} value={form.description || ''} onChange={event => set('description', event.target.value)} placeholder="What this organisation represents" /></label><label className="text-xs text-[#AFC2D0]">Country<input className={`${INPUT} mt-1`} value={form.country || ''} onChange={event => set('country', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">Region / state<input className={`${INPUT} mt-1`} value={form.region || ''} onChange={event => set('region', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">City<input className={`${INPUT} mt-1`} value={form.city || ''} onChange={event => set('city', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">Postal code<input className={`${INPUT} mt-1`} value={form.postal_code || ''} onChange={event => set('postal_code', event.target.value)} /></label><label className="text-xs text-[#AFC2D0] md:col-span-2">Address<input className={`${INPUT} mt-1`} value={form.address || ''} onChange={event => set('address', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">Contact email<input type="email" className={`${INPUT} mt-1`} value={form.contact_email || ''} onChange={event => set('contact_email', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">Phone<input className={`${INPUT} mt-1`} value={form.phone || ''} onChange={event => set('phone', event.target.value)} /></label><label className="text-xs text-[#AFC2D0]">Website<input className={`${INPUT} mt-1`} value={form.website_url || ''} onChange={event => set('website_url', event.target.value)} placeholder="https://" /></label><label className="text-xs text-[#AFC2D0]">Timezone<input className={`${INPUT} mt-1`} value={form.timezone || ''} onChange={event => set('timezone', event.target.value)} placeholder="Africa/Lagos" /></label><label className="text-xs text-[#AFC2D0]">Billing currency<select className={`${INPUT} mt-1`} value={form.billing_currency || 'NGN'} onChange={event => set('billing_currency', event.target.value)}><option value="NGN">Naira (NGN)</option><option value="GBP">Pounds (GBP)</option><option value="USD">Dollars (USD)</option></select></label></div>{notice && <div className="mt-5 rounded-lg border border-green-900 bg-green-950/40 px-3 py-2 text-sm text-green-200">{notice}</div>}{error && <div className="mt-5 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-100">{error}</div>}<div className="mt-7 flex justify-end"><button disabled={saving} className="rounded-lg bg-[#13D9EA] px-5 py-2.5 text-sm font-semibold text-[#06202A] disabled:opacity-50">{saving ? 'Saving…' : 'Save settings'}</button></div></form></div>;
}
