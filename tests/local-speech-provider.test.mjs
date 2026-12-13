import assert from 'node:assert/strict';
import { createSpeechProvider } from '../src/engine/voice/providers/providerFactory.js';
import { createWhisperLocalSpeechProvider } from '../src/engine/voice/providers/whisperLocalSpeechProvider.js';
import { createVoskLocalSpeechProvider } from '../src/engine/voice/providers/voskLocalSpeechProvider.js';
import { createAdaptiveSpeechSegmenter } from '../src/engine/voice/providers/audioSegmentation.js';
import { claimSpeechSession, createSpeechSessionId, isSpeechSessionCurrent, releaseSpeechSession } from '../src/engine/voice/providers/speechSessionRegistry.js';

const browser = createSpeechProvider({ provider: 'browser' });
assert.equal(browser.capabilities().provider, 'browser');
assert.equal(typeof browser.start, 'function');

const whisper = createWhisperLocalSpeechProvider();
assert.equal(whisper.capabilities().provider, 'whisper-local');
assert.equal(whisper.capabilities().local, true);
assert.equal(whisper.supported, false, 'Node test environment must not claim browser microphone support');

const vosk = createVoskLocalSpeechProvider();
assert.equal(vosk.capabilities().supported, false);
assert.equal(vosk.capabilities().provider, 'vosk-local');
assert.equal(vosk.capabilities().local, true);
await assert.rejects(() => vosk.initialize(), /Vosk local recognition requires browser Worker/);
const strictVosk = createSpeechProvider({ provider: 'vosk' });
assert.equal(strictVosk.capabilities().provider, 'vosk-local', 'explicit Vosk selection must not fall through to browser recognition');

const segmenter = createAdaptiveSpeechSegmenter({ sampleRate: 1000, maxSegmentMs: 1000, silenceMs: 200, preRollMs: 100 });
segmenter.push(new Float32Array(100).fill(0.001));
segmenter.push(new Float32Array(100).fill(0.06));
const segmented = segmenter.push(new Float32Array(250).fill(0));
assert.equal(segmented.segments.length, 1, 'silence should close a speech segment');
assert.ok(segmented.segments[0].length >= 350, 'speech pre-roll should preserve the beginning of a reference');

const firstId = createSpeechSessionId('test'); const secondId = createSpeechSessionId('test'); let firstStopped = false; let firstDisposed = false;
const first = { stop: () => { firstStopped = true; }, dispose: () => { firstDisposed = true; } }; const second = { stop() {}, dispose() {} };
claimSpeechSession(firstId, first); claimSpeechSession(secondId, second);
assert.equal(firstStopped, true); assert.equal(firstDisposed, true); assert.equal(isSpeechSessionCurrent(firstId), false); assert.equal(isSpeechSessionCurrent(secondId), true); releaseSpeechSession(secondId, second);

console.log('local speech provider contract tests passed');
