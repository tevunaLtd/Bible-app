import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createShemaVoiceEngine } from '../engine/voice/ShemaVoiceEngine.js';

function ResultBlock({ title, value }) {
  return <div className="rounded-xl border border-[#354253] bg-[#16212D] p-4"><p className="mb-2 text-xs uppercase tracking-[.18em] text-[#83D3E7]">{title}</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-[#D7E3EC]">{JSON.stringify(value, null, 2)}</pre></div>;
}

export default function VoiceEngineDiagnosticsPage() {
  const engineRef = useRef(null); if (!engineRef.current) engineRef.current = createShemaVoiceEngine();
  const [input, setInput] = useState('John chapter 3 verse 16');
  const [alternativesText, setAlternativesText] = useState('John 3:16\nJohn 3:18');
  const [result, setResult] = useState(null);
  const [alternatives, setAlternatives] = useState(null);
  const [message, setMessage] = useState('');
  const engine = engineRef.current;
  const runInput = () => { const next = engine.detect(input); setResult(next); setMessage(next.automaticPresentationEligible ? 'Validated reference: safe for automatic presentation.' : next.valid ? 'Validated, but confirmation is required before presentation.' : 'No automatic presentation will occur.'); };
  const runAlternatives = () => { const next = engine.detectAlternatives(alternativesText.split(/\n+/).filter(Boolean).map((transcript) => ({ transcript, confidence: 0.8 }))); setAlternatives(next); setMessage(next.requiresConfirmation ? 'Alternatives disagree; confirmation is required.' : 'Alternatives agree.'); };
  const confirm = () => { if (!result?.reference) return; engine.confirm(result.reference); setMessage(`Confirmed ${result.canonicalReference}.`); setResult({ ...result, confirmed: true }); };
  return <main className="min-h-screen bg-[#0D1722] px-6 py-8 text-[#E8EFF5] lg:px-12">
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[.25em] text-[#83D3E7]">Shema Voice</p><h1 className="mt-2 font-serif text-3xl text-white">Scripture engine diagnostics</h1><p className="mt-2 max-w-2xl text-sm text-[#AAB9C8]">Test parsing, confidence, recognition alternatives and context without sending anything to the live audience screen.</p></div><Link to="/voice" className="rounded-lg border border-[#405166] px-4 py-2 text-sm text-[#B8DDEA] hover:bg-[#1B2A38]">Back to Voice</Link></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#354253] bg-[#202833] p-5"><label className="text-sm text-[#CBD4DF]" htmlFor="diagnostic-input">Transcript or command</label><textarea id="diagnostic-input" value={input} onChange={(event) => setInput(event.target.value)} className="mt-3 min-h-28 w-full rounded-lg border border-[#405166] bg-[#101A25] p-3 text-sm text-white outline-none focus:border-[#83D3E7]" /><div className="mt-3 flex flex-wrap gap-2"><button onClick={runInput} className="rounded-lg bg-[#83D3E7] px-4 py-2 text-sm font-semibold text-[#14202A]">Analyse transcript</button><button onClick={confirm} disabled={!result?.reference} className="rounded-lg border border-[#536375] px-4 py-2 text-sm text-[#D7DEE6] disabled:opacity-40">Confirm reference</button><button onClick={() => { engine.resetContext(); setMessage('Context reset.'); }} className="rounded-lg border border-[#536375] px-4 py-2 text-sm text-[#D7DEE6]">Reset context</button></div></section>
        <section className="rounded-xl border border-[#354253] bg-[#202833] p-5"><label className="text-sm text-[#CBD4DF]" htmlFor="diagnostic-alternatives">Recognition alternatives (one per line)</label><textarea id="diagnostic-alternatives" value={alternativesText} onChange={(event) => setAlternativesText(event.target.value)} className="mt-3 min-h-28 w-full rounded-lg border border-[#405166] bg-[#101A25] p-3 text-sm text-white outline-none focus:border-[#83D3E7]" /><button onClick={runAlternatives} className="mt-3 rounded-lg bg-[#83D3E7] px-4 py-2 text-sm font-semibold text-[#14202A]">Compare alternatives</button></section>
      </div>
      {message && <p className="my-5 rounded-lg border border-[#2D6577] bg-[#123444] px-4 py-3 text-sm text-[#BCECF6]">{message}</p>}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">{result && <ResultBlock title="Selected result" value={result} />}{alternatives && <ResultBlock title="Alternative ranking" value={alternatives} />}</div>
      <div className="mt-5"><ResultBlock title="Current context" value={engine.context.get()} /></div>
    </div>
  </main>;
}
