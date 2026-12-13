export const MODEL_SAMPLE_RATE = 16_000;

export function resampleAudio(input, inputRate, outputRate = MODEL_SAMPLE_RATE) {
  if (inputRate === outputRate) return input;
  const ratio = inputRate / outputRate;
  const length = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const index = i * ratio; const left = Math.floor(index); const right = Math.min(input.length - 1, left + 1); const weight = index - left;
    output[i] = input[left] * (1 - weight) + input[right] * weight;
  }
  return output;
}

export function calculateRms(samples) {
  let total = 0;
  for (const sample of samples) total += sample * sample;
  return Math.sqrt(total / Math.max(1, samples.length));
}

export function createAdaptiveSpeechSegmenter({ sampleRate = MODEL_SAMPLE_RATE, maxSegmentMs = 6000, silenceMs = 800, preRollMs = 320, thresholdMultiplier = 2.6, minimumThreshold = 0.006, maximumThreshold = 0.04 } = {}) {
  const maxSamples = Math.round(sampleRate * maxSegmentMs / 1000); const silenceSamples = Math.round(sampleRate * silenceMs / 1000); const preRollSamples = Math.round(sampleRate * preRollMs / 1000);
  let noiseFloor = 0.004; let active = false; let silence = 0; let total = 0; let parts = []; let preRoll = [];
  const flatten = (items) => { const size = items.reduce((sum, item) => sum + item.length, 0); const output = new Float32Array(size); let offset = 0; for (const item of items) { output.set(item, offset); offset += item.length; } return output; };
  const reset = () => { active = false; silence = 0; total = 0; parts = []; preRoll = []; };
  const flush = () => { if (!parts.length) return null; const output = flatten(parts); reset(); return output; };
  function push(samples) {
    const level = calculateRms(samples); if (!active) noiseFloor = Math.min(0.03, noiseFloor * 0.92 + level * 0.08);
    const threshold = Math.min(maximumThreshold, Math.max(minimumThreshold, noiseFloor * thresholdMultiplier)); const segments = [];
    if (level > threshold) { if (!active) { active = true; parts = preRoll.length ? [...preRoll] : []; total = parts.reduce((sum, part) => sum + part.length, 0); } silence = 0; } else if (active) silence += samples.length;
    if (active) { parts.push(samples.slice()); total += samples.length; if (silence >= silenceSamples || total >= maxSamples) { const next = flush(); if (next) segments.push(next); } }
    if (!active) { preRoll.push(samples.slice()); const size = preRoll.reduce((sum, part) => sum + part.length, 0); while (size > preRollSamples && preRoll.length > 1) preRoll.shift(); }
    return { segments, level, threshold, noiseFloor, speechActive: active };
  }
  return { push, flush, reset, options: { sampleRate, maxSegmentMs, silenceMs, preRollMs, thresholdMultiplier } };
}
