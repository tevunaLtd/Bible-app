export const SPEECH_PROVIDER_EVENTS = Object.freeze(['status', 'interim', 'final', 'alternative', 'error', 'progress']);
export function assertSpeechProvider(provider) { for (const method of ['capabilities', 'start', 'stop', 'reset']) if (!provider || typeof provider[method] !== 'function') throw new TypeError(`Speech provider must implement ${method}()`); return provider; }
