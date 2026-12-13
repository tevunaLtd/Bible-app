import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

const INPUT = 'w-full bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

export default function StripeSettingsPage() {
  const { signOut } = useAuth();
  const [form, setForm] = useState({ enabled: false, mode: 'test', publishable_key: '', secret_key: '', webhook_secret: '', transcription_enabled: false, transcription_model: 'gpt-transcribe', transcription_key: '', platform_encryption_key: '' });
  const [encryptionConfigured, setEncryptionConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    supabase.admin.getStripeSettings().then(result => {
      if (result.error) setError(result.error.message);
      else { setEncryptionConfigured(Boolean(result.data.encryption_configured)); setForm(current => ({ ...current, enabled: result.data.enabled, mode: result.data.mode, publishable_key: result.data.publishable_key || '', transcription_enabled: Boolean(result.data.transcription_enabled), transcription_model: result.data.transcription_model || 'gpt-transcribe' })); }
      setLoading(false);
    });
  }, []);

  function set(key, value) { setForm(current => ({ ...current, [key]: value })); }

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    const result = await supabase.admin.updateStripeSettings(form);
    if (result.error) setError(result.error.message);
    else { setNotice('Platform settings saved. Secret fields remain encrypted and are never returned to the browser.'); setEncryptionConfigured(Boolean(result.data?.encryption_configured) || encryptionConfigured || Boolean(form.platform_encryption_key)); setForm(current => ({ ...current, secret_key: '', webhook_secret: '', transcription_key: '', platform_encryption_key: '' })); }
    setSaving(false);
  }

  async function generatePlatformKey() {
    setError(''); setNotice('');
    const result = await supabase.admin.generatePlatformEncryptionKey();
    if (result.error) setError(result.error.message);
    else set('platform_encryption_key', result.data.key);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex items-center justify-center"><ShemaBrand size="md" /></div>;

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-lg">Platform integrations</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Payments and sermon transcription</p></div><div className="ml-auto flex items-center gap-4"><Link to="/superadmin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Superadmin</Link><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>
      <main className="max-w-4xl mx-auto p-5 lg:p-8 space-y-6">
        {(error || notice) && <div className={`${CARD} px-4 py-3 font-sans text-sm ${error ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{error || notice}</div>}
        <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Superadmin settings</p><h1 className="font-serif text-4xl mt-2">Platform integrations</h1><p className="text-[#718397] font-sans text-sm mt-2">Configure payment checkout and optional server-side sermon transcription from one controlled location.</p></div>
        <form onSubmit={submit} className={`${CARD} p-6 space-y-8`}>
          <section className="space-y-5"><div className="flex items-center justify-between"><div><h2 className="font-serif text-2xl">Stripe payments</h2><p className="text-[#718397] font-sans text-xs mt-1">Only the server uses secret and webhook keys.</p></div><label className="inline-flex items-center gap-2 text-[#c8b89a] font-sans text-sm"><input type="checkbox" checked={form.enabled} onChange={event => set('enabled', event.target.checked)} /> Enable Stripe</label></div><div className="grid gap-4 md:grid-cols-2"><label className="block text-[#c8b89a] font-sans text-xs">Mode<select className={`${INPUT} mt-1`} value={form.mode} onChange={event => set('mode', event.target.value)}><option value="test">Test</option><option value="live">Live</option></select></label><label className="block text-[#c8b89a] font-sans text-xs">Publishable key<input className={`${INPUT} mt-1`} value={form.publishable_key} onChange={event => set('publishable_key', event.target.value)} placeholder="pk_test_…" /></label></div><label className="block text-[#c8b89a] font-sans text-xs">Secret key<input type="password" className={`${INPUT} mt-1`} value={form.secret_key} onChange={event => set('secret_key', event.target.value)} placeholder="Enter to replace the stored encrypted key" /></label><label className="block text-[#c8b89a] font-sans text-xs">Webhook signing secret<input type="password" className={`${INPUT} mt-1`} value={form.webhook_secret} onChange={event => set('webhook_secret', event.target.value)} placeholder="whsec_… · enter to replace the stored encrypted secret" /></label><div className="border border-amber-900 bg-amber-950/30 rounded-xl p-4 text-amber-200 font-sans text-sm">Set your Stripe webhook endpoint to <code className="text-amber-100">/api/stripe/webhook</code>. Shema waits for Stripe’s signed webhook before changing subscription state.</div></section>
          <section className="border-t border-[#1e3050] pt-7 space-y-4"><div className="flex items-center justify-between gap-4"><div><h2 className="font-serif text-2xl">Platform encryption key</h2><p className="text-[#718397] font-sans text-xs mt-1">{encryptionConfigured ? 'Configured. Leave this field unchanged; replacing it would require a controlled key rotation.' : 'Generate a key once, then save it. The server will write it to the project .env file.'}</p></div><span className={`rounded-full border px-2 py-1 text-[9px] uppercase ${encryptionConfigured ? 'text-green-300 border-green-900 bg-green-950/40' : 'text-amber-300 border-amber-900 bg-amber-950/40'}`}>{encryptionConfigured ? 'Configured' : 'Not configured'}</span></div><div className="flex flex-col md:flex-row gap-3"><input type="password" className={`${INPUT} flex-1`} value={form.platform_encryption_key} onChange={event => set('platform_encryption_key', event.target.value)} placeholder={encryptionConfigured ? 'Already configured — leave blank' : 'Generated key will appear here'} disabled={encryptionConfigured} /><button type="button" onClick={generatePlatformKey} disabled={encryptionConfigured} className="border border-[#243444] text-[#c8b89a] rounded-lg px-4 py-2.5 font-sans text-sm disabled:opacity-40">Generate key</button></div><p className="text-[#718397] font-sans text-xs">This is not your OpenAI key. It is the server’s encryption key for protecting provider secrets.</p></section>
          <section className="border-t border-[#1e3050] pt-7 space-y-5"><div className="flex items-center justify-between"><div><h2 className="font-serif text-2xl">Automatic sermon transcription</h2><p className="text-[#718397] font-sans text-xs mt-1">The key is encrypted before storage and is never sent to the browser.</p></div><label className="inline-flex items-center gap-2 text-[#c8b89a] font-sans text-sm"><input type="checkbox" checked={form.transcription_enabled} onChange={event => set('transcription_enabled', event.target.checked)} /> Enable transcription</label></div><div className="grid gap-4 md:grid-cols-2"><label className="block text-[#c8b89a] font-sans text-xs">Transcription model<select className={`${INPUT} mt-1`} value={form.transcription_model} onChange={event => set('transcription_model', event.target.value)}><option value="gpt-transcribe">gpt-transcribe</option><option value="gpt-4o-transcribe">gpt-4o-transcribe</option><option value="gpt-4o-mini-transcribe">gpt-4o-mini-transcribe</option></select></label><label className="block text-[#c8b89a] font-sans text-xs">OpenAI transcription key<input type="password" className={`${INPUT} mt-1`} value={form.transcription_key} onChange={event => set('transcription_key', event.target.value)} placeholder="Enter to add or replace the encrypted key" /></label></div><div className="border border-[#243444] rounded-xl p-4 text-[#9aabbc] font-sans text-sm">Automatic transcription is only used when a staff member explicitly requests it from Sermon Studio. Every returned transcript remains a draft until a reviewer approves it.</div></section>
          <button disabled={saving} className="bg-[#d4af37] disabled:opacity-50 text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm">{saving ? 'Saving…' : 'Save platform settings'}</button>
        </form>
      </main>
    </div>
  );
}
