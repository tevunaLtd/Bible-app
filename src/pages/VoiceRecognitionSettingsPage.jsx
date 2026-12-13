import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import { createSpeechProvider, getLocalVoiceSettings, saveLocalVoiceSettings, clearLocalModelCache, clearVoskModelCache, LOCAL_VOICE_MODELS, VOSK_LOCAL_MODELS } from '../lib/voiceEngine';

const CARD = 'rounded-xl border border-[#303B4B] bg-[#1A2029]';
const INPUT = 'rounded-lg border border-[#354253] bg-[#202630] px-3 py-2.5 text-sm text-[#DCE6EF] outline-none focus:border-[#83D3E7]';
const NAV_ITEMS = [
  ['/voice', 'Voice dashboard', '⌂'], ['/operator', 'Live presentation', '✦'], ['/service-planner', 'Service planner', '≡'],
  ['/songs', 'Song library', '♫'], ['/operator', 'Scriptures', '▤'], ['/sermon-studio', 'Sermons', '◉'],
  ['/media', 'Media library', '▣'], ['/themes', 'Themes', '◈'], ['/announcements', 'Announcements', '◌'], ['/voice/settings', 'Voice settings', '⚙'],
];

function stageLabel(stage) {
  return ({ starting: 'Starting installation', loading_transformers: 'Loading Transformers.js', initializing_onnx: 'Initializing ONNX Runtime', loading_vosk: 'Loading Vosk', downloading_model: 'Downloading model', webgpu_failed_using_wasm: 'GPU unavailable — switching to CPU', initializing_wasm_cpu: 'Initializing WebAssembly CPU', initializing_wasm: 'Initializing WebAssembly', listening: 'Listening', ready: 'Ready', error: 'Installation failed', cancelled: 'Cancelled' })[stage] || String(stage || 'Working');
}

export default function VoiceRecognitionSettingsPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const [settings, setSettings] = useState(() => getLocalVoiceSettings());
  const [message, setMessage] = useState('');
  const [installation, setInstallation] = useState(null);
  const [devices, setDevices] = useState([]);
  const [testStatus, setTestStatus] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [diagnostics, setDiagnostics] = useState({});
  const installRef = useRef(null);
  const installRunRef = useRef(0);
  const testProviderRef = useRef(null);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.().then((items) => setDevices(items.filter((item) => item.kind === 'audioinput'))).catch(() => {});
    return () => { installRef.current?.dispose?.(); testProviderRef.current?.dispose?.(); };
  }, []);

  function update(patch) { const next = saveLocalVoiceSettings(patch); setSettings(next); }

  async function install(modelKey) {
    if (installRef.current) return;
    const model = LOCAL_VOICE_MODELS[modelKey];
    const run = ++installRunRef.current;
    let installationFinished = false;
    setMessage('');
    setInstallation({ modelKey, stage: 'starting', percent: 0, error: '' });
    const provider = createSpeechProvider({
      provider: 'whisper', model: modelKey, device: settings.hardware || 'auto', allowDownload: true,
      onStatus: (status, details = {}) => {
        if (installationFinished || installRunRef.current !== run) return;
        const rawPercent = details.progress ?? 0;
        setInstallation((value) => ({ ...(value || {}), modelKey, stage: details.stage || status, percent: Number(rawPercent) || 0, detail: details.message || '' }));
      },
      onError: (error, details = {}) => {
        if (installationFinished || installRunRef.current !== run) return;
        setInstallation((value) => ({ ...(value || {}), modelKey, stage: 'error', percent: 0, error: error || 'Whisper worker failed', detail: details.stage || '' }));
      },
    });
    installRef.current = provider;
    try {
      const ready = await provider.initialize();
      if (installRunRef.current !== run) return;
      if (provider.getStatus?.() !== 'ready') throw new Error('Whisper did not reach the ready state.');
      installationFinished = true;
      update({ installedModels: { ...getLocalVoiceSettings().installedModels, [model.id]: { installedAt: new Date().toISOString(), device: ready?.device || provider.getDevice?.() || 'wasm' } } });
      setInstallation({ modelKey, stage: 'ready', percent: 100, error: '' });
      setMessage(`${model.label} is installed and cached on this browser.`);
    } catch (error) {
      installationFinished = true;
      if (installRunRef.current === run) {
        setInstallation((value) => ({ ...(value || {}), modelKey, stage: String(error?.message || '').includes('cancelled') ? 'cancelled' : 'error', percent: 0, error: error?.message || 'Whisper installation failed.' }));
        setMessage(`Installation failed: ${error?.message || 'Whisper installation failed.'}`);
      }
    } finally {
      if (installRunRef.current === run) installRef.current = null;
      provider.dispose?.();
    }
  }

  async function installVosk(modelKey = 'smallEnglish') {
    if (installRef.current) return;
    const model = VOSK_LOCAL_MODELS[modelKey];
    const run = ++installRunRef.current;
    let installationFinished = false;
    setMessage('');
    setInstallation({ modelKey: `vosk:${modelKey}`, stage: 'starting', percent: 0, error: '' });
    const provider = createSpeechProvider({
      provider: 'vosk', model: modelKey, allowDownload: true, profile: settings.voskProfile || 'natural',
      onStatus: (status, details = {}) => {
        if (installationFinished || installRunRef.current !== run) return;
        const rawPercent = details.progress ?? 0;
        setInstallation((value) => ({ ...(value || {}), modelKey: `vosk:${modelKey}`, stage: details.stage || status, percent: Number(rawPercent) || 0, detail: details.message || '' }));
      },
      onError: (error, details = {}) => {
        if (installationFinished || installRunRef.current !== run) return;
        setInstallation((value) => ({ ...(value || {}), modelKey: `vosk:${modelKey}`, stage: 'error', percent: 0, error: error || 'Vosk worker failed', detail: details.stage || '' }));
      },
    });
    installRef.current = provider;
    try {
      await provider.initialize();
      if (installRunRef.current !== run) return;
      if (provider.getStatus?.() !== 'ready') throw new Error('Vosk did not reach the ready state.');
      installationFinished = true;
      update({ voskModel: modelKey, installedModels: { ...getLocalVoiceSettings().installedModels, [model.id]: { installedAt: new Date().toISOString(), provider: 'vosk-local', modelUrl: model.url } } });
      setInstallation({ modelKey: `vosk:${modelKey}`, stage: 'ready', percent: 100, error: '' });
      setMessage(`${model.label} is installed and cached on this browser.`);
    } catch (error) {
      installationFinished = true;
      if (installRunRef.current === run) {
        setInstallation((value) => ({ ...(value || {}), modelKey: `vosk:${modelKey}`, stage: String(error?.message || '').includes('cancelled') ? 'cancelled' : 'error', percent: 0, error: error?.message || 'Vosk installation failed.' }));
        setMessage(`Installation failed: ${error?.message || 'Vosk installation failed.'}`);
      }
    } finally {
      if (installRunRef.current === run) installRef.current = null;
      provider.dispose?.();
    }
  }

  function cancelInstallation() {
    if (!installRef.current) return;
    installRunRef.current += 1;
    installRef.current.dispose?.();
    installRef.current = null;
    setInstallation((value) => ({ ...(value || {}), stage: 'cancelled', error: 'Installation cancelled. The model remains Not installed.' }));
    setMessage('Installation cancelled. Nothing was marked as installed.');
  }

  async function remove(modelKey) {
    const model = LOCAL_VOICE_MODELS[modelKey];
    await clearLocalModelCache(model.id);
    setSettings(getLocalVoiceSettings());
    setMessage(`${model.label} was removed from local model storage.`);
  }

  async function removeVosk(modelKey = 'smallEnglish') {
    const model = VOSK_LOCAL_MODELS[modelKey];
    await clearVoskModelCache(model);
    setSettings(getLocalVoiceSettings());
    setMessage(`${model.label} was removed from local model storage.`);
  }

  async function testRecognition() {
    if (['listening', 'processing', 'preparing'].includes(testStatus)) { testProviderRef.current?.stop?.(); testProviderRef.current?.dispose?.(); testProviderRef.current = null; setTestStatus('idle'); return; }
    setTranscript(''); setTestStatus('preparing'); setMessage('');
    const selectedProvider = settings.provider === 'automatic' ? 'automatic' : settings.provider;
    const provider = createSpeechProvider({
      provider: selectedProvider, model: selectedProvider === 'vosk' ? settings.voskModel : settings.model, profile: settings.voskProfile || 'natural', device: settings.hardware || 'auto', microphoneId: settings.microphoneId || 'default',
      onStatus: (status, details = {}) => { setDiagnostics((value) => ({ ...value, status, provider: details.provider || value.provider, model: details.modelLabel || value.model, backend: details.device || details.backend || value.backend || 'pending', local: details.local ?? value.local, stage: details.stage || value.stage, level: details.level ?? value.level, queueLength: details.queueLength ?? value.queueLength, droppedSegments: details.droppedSegments ?? value.droppedSegments, latencyMs: details.latencyMs ?? value.latencyMs })); if (status === 'listening') setTestStatus('listening'); if (status === 'processing') setTestStatus('processing'); },
      onFinal: (value) => setTranscript((current) => `${current} ${value}`.trim()),
      onError: (value) => { setMessage(value); setTestStatus('error'); },
    });
    testProviderRef.current = provider;
    try { await provider.initialize(); await provider.start(); } catch (error) { setMessage(error.message); setTestStatus('error'); }
  }

  return (
    <div className="min-h-screen bg-[#10151D] font-sans text-[#F3F5F8]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[278px] flex-col border-r border-[#303B4B] bg-[#171C25] lg:flex">
        <div className="flex h-[76px] shrink-0 items-center border-b border-[#303B4B] px-6"><img src="/branding/shema-logo.png" alt="Shema" className="h-9 w-auto max-w-[150px] object-contain object-left" /></div>
        <div className="p-4"><div className="rounded-xl border border-[#354253] bg-[#1D232D] p-3"><p className="mb-2 text-[10px] uppercase tracking-[.2em] text-[#8391A1]">Workspace</p><WorkspaceSwitcher /></div></div>
        <nav className="shema-sidebar-scroll flex-1 overflow-y-auto px-3 pb-4"><button onClick={() => { window.location.href = '/service-planner'; }} className="mb-5 flex w-full items-center gap-3 rounded-lg bg-[#315A75] px-4 py-3 text-left text-sm font-semibold text-white"><span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#83D3E7] text-lg leading-none text-[#83D3E7]">+</span>New Service</button><p className="mb-2 px-3 text-[10px] uppercase tracking-[.22em] text-[#738397]">Shema Voice</p><div className="space-y-1">{NAV_ITEMS.map(([href, label, icon]) => <Link key={label} to={href} className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition ${label === 'Voice settings' ? 'bg-[#83D3E7] font-semibold text-[#14202A]' : 'text-[#A5B0BF] hover:bg-[#252D38] hover:text-white'}`}><span className="w-5 text-center" aria-hidden="true">{icon}</span>{label}</Link>)}</div></nav>
        <div className="border-t border-[#303B4B] p-4"><button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[#A5B0BF] hover:text-white">↪ Sign out</button></div>
      </aside>
      <main className="min-h-screen lg:pl-[278px]">
        <header className="flex h-[76px] items-center border-b border-[#303B4B] bg-[#171C25] px-5 sm:px-8"><div className="min-w-0"><h1 className="truncate text-2xl font-semibold text-[#F4F7FA]">Voice settings</h1><p className="mt-0.5 text-xs text-[#8E9BAB]">{activeWorkspace?.name || 'My Shema Voice'}</p></div><nav className="ml-auto hidden items-center gap-8 text-sm text-[#AAB5C3] md:flex"><Link to="/voice" className="hover:text-white">Dashboard</Link><Link to="/operator" className="hover:text-white">Present</Link><Link to="/songs" className="hover:text-white">Library</Link><span>Help</span><span className="text-[#C1CBD6]">{profile?.full_name || 'My account'}</span></nav></header>
        <div className="border-b border-[#303B4B] bg-[#101A25] px-5 py-4 sm:px-8"><p className="text-[10px] uppercase tracking-[.2em] text-[#83D3E7]">Shema Voice / Settings</p><p className="mt-1 text-sm text-[#C8D1DB]">Configure local speech recognition without an Anthropic key.</p></div>
        <div className="space-y-5 p-5 sm:p-8">
          {message && <div className={`rounded-lg border px-4 py-3 text-sm ${installation?.stage === 'error' ? 'border-red-700 bg-red-950/40 text-red-200' : 'border-[#2D6577] bg-[#123444] text-[#BCECF6]'}`}>{message}</div>}
          <section className={`${CARD} p-5`}><h2 className="text-lg font-semibold text-white">Recognition provider</h2><p className="mt-1 text-sm text-[#8EA2B5]">Explicit Whisper and Vosk selections never start browser SpeechRecognition. Automatic mode may choose an installed local model, otherwise it uses the browser provider.</p><div className="mt-4 grid gap-4 md:grid-cols-4"><label className="text-sm text-[#C7D6E2]">Provider<select className={`${INPUT} mt-2 w-full`} value={settings.provider} onChange={(event) => update({ provider: event.target.value })}><option value="automatic">Automatic</option><option value="browser">Browser recognition</option><option value="whisper">Shema Local Voice — Whisper</option><option value="vosk">Shema Local Voice — Vosk</option></select></label><label className="text-sm text-[#C7D6E2]">Hardware<select className={`${INPUT} mt-2 w-full`} value={settings.hardware || 'auto'} onChange={(event) => update({ hardware: event.target.value })}><option value="auto">Automatic GPU / CPU fallback</option><option value="wasm">CPU compatibility mode</option><option value="webgpu">GPU acceleration</option></select></label><label className="text-sm text-[#C7D6E2]">Microphone<select className={`${INPUT} mt-2 w-full`} value={settings.microphoneId || 'default'} onChange={(event) => update({ microphoneId: event.target.value })}><option value="default">Default microphone</option>{devices.filter((item) => item.deviceId !== 'default').map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Microphone ${index + 1}`}</option>)}</select></label><label className="text-sm text-[#C7D6E2]">Vosk profile<select className={`${INPUT} mt-2 w-full`} value={settings.voskProfile || 'natural'} onChange={(event) => update({ voskProfile: event.target.value })}><option value="natural">Natural preaching</option><option value="scripture">Scripture reference mode</option></select></label></div></section>
          <section className="grid gap-4 lg:grid-cols-3">{Object.entries(LOCAL_VOICE_MODELS).map(([key, model]) => { const installed = Boolean(settings.installedModels?.[model.id]); const active = installation?.modelKey === key; const percent = Math.min(100, Math.max(0, Number(installation?.percent || 0))); return <article key={key} className={`${CARD} p-5`}><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-white">{model.label}</h2><p className="mt-1 text-xs text-[#8EA2B5]">{model.size} download · {key === 'base' ? 'recommended balance' : key === 'tiny' ? 'lower-powered devices' : 'higher accuracy, heavier resources'}</p></div><span className={`rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider ${installed ? 'border-emerald-500/50 text-emerald-300' : 'border-[#405166] text-[#8EA2B5]'}`}>{installed ? 'Ready' : 'Not installed'}</span></div>{active && <div className="mt-4 rounded-lg border border-[#2B4358] bg-[#101F2D] p-3"><div className="flex items-center justify-between gap-3 text-xs text-[#B8C8D5]"><span>{stageLabel(installation.stage)}</span><span>{percent ? `${Math.round(percent)}%` : '—'}</span></div><div className="mt-2 h-2 overflow-hidden rounded bg-[#20384B]"><div className="h-full bg-[#83D3E7] transition-[width]" style={{ width: `${percent}%` }} /></div>{installation.error && <p className="mt-2 text-xs text-red-200">{installation.error}</p>}</div>}<div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={Boolean(installRef.current) && !active} onClick={() => { update({ model: key }); install(key); }} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A] disabled:cursor-not-allowed disabled:opacity-40">{active && installation.stage !== 'ready' ? 'Installing…' : installed ? 'Reinstall' : 'Install model'}</button>{active && installation.stage !== 'ready' && <button type="button" onClick={cancelInstallation} className="rounded-lg border border-red-400/50 px-3 py-2 text-xs text-red-200">Cancel</button>}{installed && !active && <button type="button" onClick={() => remove(key)} className="rounded-lg border border-[#405166] px-3 py-2 text-xs text-[#C7D6E2]">Remove</button>}</div></article>; })}</section>
          <section className={`${CARD} p-5`}><div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h2 className="text-lg font-semibold text-white">Vosk local model</h2><p className="mt-1 text-sm text-[#8EA2B5]">{VOSK_LOCAL_MODELS.smallEnglish.label} · {VOSK_LOCAL_MODELS.smallEnglish.size} · Apache-2.0 · cached locally for offline recognition.</p></div><span className={`rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider ${settings.installedModels?.[VOSK_LOCAL_MODELS.smallEnglish.id] ? 'border-emerald-500/50 text-emerald-300' : 'border-[#405166] text-[#8EA2B5]'}`}>{settings.installedModels?.[VOSK_LOCAL_MODELS.smallEnglish.id] ? 'Ready' : 'Not installed'}</span></div>{installation?.modelKey === 'vosk:smallEnglish' && <div className="mt-4 rounded-lg border border-[#2B4358] bg-[#101F2D] p-3"><div className="flex items-center justify-between gap-3 text-xs text-[#B8C8D5]"><span>{stageLabel(installation.stage)}</span><span>{installation.percent ? `${Math.round(installation.percent)}%` : '—'}</span></div><div className="mt-2 h-2 overflow-hidden rounded bg-[#20384B]"><div className="h-full bg-[#83D3E7] transition-[width]" style={{ width: `${Math.min(100, Math.max(0, Number(installation.percent || 0)))}%` }} /></div>{installation.error && <p className="mt-2 text-xs text-red-200">{installation.error}</p>}</div>}<div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={Boolean(installRef.current) && installation?.modelKey !== 'vosk:smallEnglish'} onClick={() => { update({ provider: 'vosk', voskModel: 'smallEnglish' }); installVosk('smallEnglish'); }} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A] disabled:cursor-not-allowed disabled:opacity-40">{installation?.modelKey === 'vosk:smallEnglish' && installation.stage !== 'ready' ? 'Installing…' : settings.installedModels?.[VOSK_LOCAL_MODELS.smallEnglish.id] ? 'Reinstall' : 'Install Vosk model'}</button>{installation?.modelKey === 'vosk:smallEnglish' && installation.stage !== 'ready' && <button type="button" onClick={cancelInstallation} className="rounded-lg border border-red-400/50 px-3 py-2 text-xs text-red-200">Cancel</button>}{settings.installedModels?.[VOSK_LOCAL_MODELS.smallEnglish.id] && <button type="button" onClick={() => removeVosk('smallEnglish')} className="rounded-lg border border-[#405166] px-3 py-2 text-xs text-[#C7D6E2]">Remove</button>}</div></section>
          <section className={`${CARD} p-5`}><div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h2 className="text-lg font-semibold text-white">Test local recognition</h2><p className="mt-1 text-sm text-[#8EA2B5]">This test does not send anything to the audience screen. Say “John chapter three verse sixteen”.</p></div><button type="button" onClick={testRecognition} disabled={!settings.installedModels?.[(settings.provider === 'vosk' ? VOSK_LOCAL_MODELS[settings.voskModel || 'smallEnglish'] : LOCAL_VOICE_MODELS[settings.model])?.id]} className="rounded-lg bg-[#83D3E7] px-4 py-2.5 text-sm font-semibold text-[#07131D] disabled:opacity-40">{['listening', 'processing', 'preparing'].includes(testStatus) ? 'Stop test' : 'Test recognition'}</button></div><p className="mt-4 min-h-6 rounded-lg border border-[#2B4358] bg-[#101F2D] p-3 text-sm text-[#D7E3EC]">{transcript || (testStatus === 'preparing' ? 'Preparing local model…' : testStatus === 'processing' ? 'Processing speech locally…' : 'No transcript yet.')}</p><div className="mt-4 grid gap-3 text-xs text-[#AFC0CF] sm:grid-cols-5"><span>Selected: {settings.provider}</span><span>Active: {diagnostics.provider || '—'}</span><span>Model: {diagnostics.model || '—'}</span><span>Backend: {diagnostics.backend || '—'}</span><span>Status: {stageLabel(diagnostics.stage || diagnostics.status)}</span></div><p className="mt-3 text-xs text-[#8EA2B5]">Local providers keep microphone audio on this computer. Browser recognition is never started when Whisper or Vosk is explicitly selected.</p></section>
        </div>
      </main>
    </div>
  );
}
