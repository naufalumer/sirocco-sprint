// Sirocco Sprint — audio.js
// Synthesised sound only: no audio files, no network. A WebAudio engine
// hum pitched by speed, a filtered-noise skid, a chime per checkpoint and
// a short fanfare per lap. Everything is guarded — in a headless screenshot
// run there is no AudioContext and every call is a no-op. Even the noise
// buffer is seeded, so nothing in the game ever calls Math.random.

import { mulberry32 } from './random.js';

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    noise: null,
    noiseGain: null,
    muted: false,
    started: false,
  };
}

function ensure(audio) {
  if (audio.ctx) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);

    // Engine: two detuned saws through a lowpass, gain by throttle.
    audio.engineOsc1 = audio.ctx.createOscillator();
    audio.engineOsc1.type = 'sawtooth';
    audio.engineOsc2 = audio.ctx.createOscillator();
    audio.engineOsc2.type = 'square';
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc1.connect(filter);
    audio.engineOsc2.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc1.start();
    audio.engineOsc2.start();

    // Skid: looped noise through a bandpass (seeded, not Math.random).
    const len = audio.ctx.sampleRate;
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    const noiseRng = mulberry32(4242);
    for (let i = 0; i < len; i++) data[i] = noiseRng() * 2 - 1;
    audio.noise = audio.ctx.createBufferSource();
    audio.noise.buffer = buf;
    audio.noise.loop = true;
    const band = audio.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 800;
    audio.noiseGain = audio.ctx.createGain();
    audio.noiseGain.gain.value = 0;
    audio.noise.connect(band);
    band.connect(audio.noiseGain);
    audio.noiseGain.connect(audio.master);
    audio.noise.start();
    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

export function unlockAudio(audio) {
  if (ensure(audio) && audio.ctx.state === 'suspended') audio.ctx.resume();
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
  }
}

// Called every frame with the live speed ratio (0..1) and skid amount.
export function updateEngine(audio, speedRatio, skid) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const freq = 55 + speedRatio * 175;
  audio.engineOsc1.frequency.setTargetAtTime(freq, t, 0.08);
  audio.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.08);
  audio.engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.075, t, 0.1);
  audio.noiseGain.gain.setTargetAtTime(Math.min(0.12, skid * 0.12), t, 0.08);
}

function blip(audio, freq, dur, type, vol, when = 0) {
  if (!ensure(audio) || audio.muted) return;
  const t = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export function playCheckpoint(audio) {
  blip(audio, 880, 0.18, 'sine', 0.22);
  blip(audio, 1318, 0.22, 'sine', 0.14, 0.07);
}

export function playLap(audio) {
  [523, 659, 784, 1046].forEach((f, i) => blip(audio, f, 0.3, 'triangle', 0.2, i * 0.09));
}

export function playCountdown(audio, go) {
  blip(audio, go ? 1046 : 440, go ? 0.4 : 0.18, 'square', 0.16);
}

export function playFinish(audio) {
  [523, 659, 784, 1046, 1318].forEach((f, i) => blip(audio, f, 0.4, 'triangle', 0.2, i * 0.12));
}

export function playWrongWay(audio) {
  blip(audio, 196, 0.3, 'sawtooth', 0.14);
  blip(audio, 185, 0.3, 'sawtooth', 0.14, 0.16);
}
