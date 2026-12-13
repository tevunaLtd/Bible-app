import { assertSpeechProvider } from './speechProviderInterface.js';

const RETRY_DELAYS = [250, 500, 1000];
const SUPPORTED_LANGUAGES = new Set(['en-us', 'en-gb', 'en-ng', 'en-au', 'en-ca', 'en-in']);

export function createBrowserSpeechProvider({ language = 'en-US', onStatus = () => {}, onInterim = () => {}, onFinal = () => {}, onAlternative = () => {}, onError = () => {} } = {}) {
  const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Recognition) return assertSpeechProvider({ supported: false, capabilities: () => ({ supported: false, provider: 'browser', reason: 'SpeechRecognition is unavailable in this browser.' }), start() { onError('unsupported', { fatal: true }); }, stop() {}, reset() {} });
  const recognition = new Recognition();
  let stopped = true; let fatalError = false; let retryCount = 0; let restartTimer = null; let generation = 0; let heardSound = false; let lastFinalKey = ''; let lastFinalAt = 0;
  const requestedLanguage = String(language || '').toLowerCase(); recognition.continuous = true; recognition.interimResults = true; recognition.maxAlternatives = 3; recognition.lang = SUPPORTED_LANGUAGES.has(requestedLanguage) ? language : 'en-US';
  const isCurrent = (token) => token === generation && !stopped;
  recognition.onstart = () => { retryCount = 0; heardSound = false; onStatus('listening'); };
  recognition.onaudiostart = () => onStatus('audio');
  recognition.onsoundstart = () => { heardSound = true; onStatus('sound'); };
  recognition.onspeechstart = () => onStatus('speech');
  recognition.onspeechend = () => onStatus('speech_end');
  recognition.onresult = (event) => {
    const token = generation; let interim = '';
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index]; const alternatives = Array.from(result).map((item) => ({ transcript: String(item.transcript || '').trim(), confidence: Number(item.confidence || 0) })).filter((item) => item.transcript);
      if (!alternatives.length || !isCurrent(token)) continue;
      if (result.isFinal) {
        const key = alternatives.map((item) => item.transcript.toLowerCase()).join('|'); const now = Date.now();
        if (key === lastFinalKey && now - lastFinalAt < 1200) continue;
        lastFinalKey = key; lastFinalAt = now; onFinal(alternatives[0].transcript, alternatives[0].confidence); onAlternative(alternatives, true);
      } else { interim = `${interim} ${alternatives[0].transcript}`.trim(); onAlternative(alternatives, false); }
    }
    if (interim && isCurrent(token)) onInterim(interim);
  };
  recognition.onerror = (event) => {
    const error = event.error || 'speech_error'; const fatal = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(error); if (fatal) fatalError = true;
    onError(error, { fatal, temporary: !fatal, heardSound, retryCount });
  };
  recognition.onnomatch = () => onError('no-match', { fatal: false, temporary: true, heardSound });
  recognition.onend = () => {
    onStatus('ended'); if (stopped || fatalError) return;
    if (retryCount >= RETRY_DELAYS.length) { onStatus('retry_exhausted', { retries: retryCount }); return; }
    const delay = RETRY_DELAYS[retryCount]; retryCount += 1; clearTimeout(restartTimer); restartTimer = setTimeout(() => { if (stopped || fatalError) return; try { recognition.start(); } catch (error) { onError(error.message || 'restart_failed', { fatal: false, temporary: true, retryCount }); } }, delay);
  };
  return assertSpeechProvider({
    supported: true,
    capabilities: () => ({ supported: true, provider: 'browser', language: recognition.lang, alternatives: true, interim: true, continuous: true, boundedRestart: true }),
    start() { stopped = false; fatalError = false; generation += 1; retryCount = 0; lastFinalKey = ''; onStatus('starting'); try { recognition.start(); } catch (error) { onError(error.message || 'start_failed', { fatal: false, temporary: true }); } },
    stop() { stopped = true; generation += 1; clearTimeout(restartTimer); try { recognition.stop(); } catch {} onStatus('stopped'); },
    reset() { stopped = true; generation += 1; fatalError = false; retryCount = 0; clearTimeout(restartTimer); try { recognition.abort(); } catch {} onStatus('reset'); },
  });
}
