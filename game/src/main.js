// Sirocco Sprint — main.js
// Boot, state machine and the fixed-step loop. The game runs in five
// modes: menu -> countdown -> race -> finished, with paused hanging off
// race. R restarts from anywhere, P pauses, M mutes.
//
// The loop is decoupled: physics always advances in 1/120 s slices from
// an accumulator, rendering follows the display. Simulation never reads
// the wall clock, so a race is identical on every machine — the same
// property the screenshot scenes and the determinism check rely on.

import { CONFIG } from './config.js';
import { mulberry32 } from './random.js';
import { buildTrack } from './track.js';
import { attachClick, attachInput, createInput } from './input.js';
import { createCar, stepCar } from './physics.js';
import { collideWithPlayer, createRivals, playerPosition, stepRivals } from './rivals.js';
import { render } from './render.js';
import {
  createAudio,
  playCheckpoint,
  playCountdown,
  playFinish,
  playLap,
  playWrongWay,
  setMuted,
  unlockAudio,
  updateEngine,
} from './audio.js';
import { applyShot } from './shots.js';

export function createGameState(track, seed) {
  const rng = mulberry32(seed);
  return {
    track,
    seed,
    rng,
    car: createCar(track, 3),
    rivals: createRivals(track, mulberry32(seed + 5)),
    mode: 'menu',
    raceTime: 0,
    menuTime: 0,
    countdownT: CONFIG.countdownSeconds,
    countdownShown: CONFIG.countdownSeconds + 1,
    particles: [],
    message: null,
    messageUntil: 0,
    messageTone: 'good',
    position: 4,
    muted: false,
  };
}

function resetRace(state) {
  state.car = createCar(state.track, 3);
  state.rivals = createRivals(state.track, mulberry32(state.seed + 5));
  state.raceTime = 0;
  state.menuTime = 0;
  state.countdownT = CONFIG.countdownSeconds;
  state.countdownShown = CONFIG.countdownSeconds + 1;
  state.particles = [];
  state.message = null;
  state.messageUntil = 0;
  state.mode = 'countdown';
}

function spawnDust(state, car, amount) {
  const rng = state.rng;
  for (let i = 0; i < amount; i++) {
    if (state.particles.length > 220) return;
    const back = 14;
    const bx = car.x - Math.cos(car.heading) * back + (rng() - 0.5) * 14;
    const by = car.y - Math.sin(car.heading) * back + (rng() - 0.5) * 14;
    state.particles.push({
      x: bx,
      y: by,
      vx: -car.vx * 0.15 + (rng() - 0.5) * 12,
      vy: -car.vy * 0.15 + (rng() - 0.5) * 12,
      life: 0.7 + rng() * 0.5,
      maxLife: 1.2,
      size: 3 + rng() * 5,
    });
  }
}

function updateParticles(state, dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

function handleEvents(state, events, audio) {
  for (const e of events) {
    if (e.type === 'gate') playCheckpoint(audio);
    else if (e.type === 'lap') {
      playLap(audio);
      state.message = state.car.lap > CONFIG.laps ? 'FINISH' : `LAP ${state.car.lap}`;
      state.messageTone = 'good';
      state.messageUntil = state.raceTime + 2;
    } else if (e.type === 'lap-missed') {
      playWrongWay(audio);
      state.message = 'LAP NOT COUNTED — MISSED CHECKPOINT';
      state.messageTone = 'bad';
      state.messageUntil = state.raceTime + 2.5;
    } else if (e.type === 'wrong-way-line') {
      playWrongWay(audio);
      state.message = 'WRONG WAY — LAP VOID';
      state.messageTone = 'bad';
      state.messageUntil = state.raceTime + 2.5;
    } else if (e.type === 'sector') {
      state.message = `SECTOR ${e.sector}  ${formatSector(e.time)}`;
      state.messageTone = 'good';
      state.messageUntil = state.raceTime + 1.6;
    } else if (e.type === 'finish') {
      playFinish(audio);
      state.mode = 'finished';
      state.menuTime = 0;
    }
  }
}

function formatSector(t) {
  return `${t.toFixed(2)}s`;
}

export function stepGame(state, input, audio, dt) {
  // One-shot keys, consumed here whatever the mode.
  if (input.mutePressed) {
    input.mutePressed = false;
    state.muted = !state.muted;
    setMuted(audio, state.muted);
  }
  if (input.restartPressed) {
    input.restartPressed = false;
    if (state.mode !== 'menu') resetRace(state);
    return;
  }
  if (input.pausePressed) {
    input.pausePressed = false;
    if (state.mode === 'race') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'race';
    return;
  }

  if (state.mode === 'menu') {
    state.menuTime += dt;
    if (input.confirmPressed) {
      input.confirmPressed = false;
      unlockAudio(audio);
      resetRace(state);
    }
    return;
  }
  if (state.mode === 'countdown') {
    state.countdownT -= dt;
    const shown = Math.ceil(state.countdownT);
    if (shown !== state.countdownShown && shown > 0) {
      state.countdownShown = shown;
      state.message = String(shown);
      state.messageTone = 'good';
      state.messageUntil = state.raceTime + 0.9;
      playCountdown(audio, false);
    }
    if (state.countdownT <= 0) {
      state.mode = 'race';
      state.raceTime = 0;
      state.car.lapStartTime = 0;
      state.car.sectorStartTime = 0;
      state.message = 'GO!';
      state.messageTone = 'good';
      state.messageUntil = 1;
      playCountdown(audio, true);
    }
    return;
  }
  if (state.mode === 'paused') {
    if (input.confirmPressed) {
      input.confirmPressed = false;
      state.mode = 'race';
    }
    return;
  }
  if (state.mode === 'finished') {
    state.menuTime += dt;
    return;
  }

  // Race.
  state.raceTime += dt;
  const events = [];
  stepCar(state.car, input, dt, state.track, state.raceTime, events);
  stepRivals(state.rivals, state.track, dt, state.raceTime);
  collideWithPlayer(state.car, state.rivals);
  state.position = playerPosition(state.car, state.rivals);
  handleEvents(state, events, audio);

  const speed = Math.hypot(state.car.vx, state.car.vy);
  const sliding = Math.abs(state.car.vx * -Math.sin(state.car.heading) + state.car.vy * Math.cos(state.car.heading));
  if ((state.car.offTrack && speed > 10) || (input.handbrake && sliding > 6)) {
    spawnDust(state, state.car, state.car.offTrack ? 2 : 1);
  }
  updateParticles(state, dt);
  updateEngine(audio, speed / CONFIG.topSpeed, state.car.offTrack ? 0.8 : sliding > 8 ? 0.7 : 0);
}

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = Number(params.get('seed') || CONFIG.seed);
  const track = buildTrack();
  const state = createGameState(track, seed);
  const input = createInput();
  const audio = createAudio();
  attachInput(input, window);
  attachClick(input, canvas, () => state.mode === 'menu');

  if (shot) {
    // Screenshot scene: render one deterministic frame, no loop, no clock.
    applyShot(state, shot, seed);
    state.position = playerPosition(state.car, state.rivals);
    render(ctx, state);
    document.title = `Sirocco Sprint — ${shot}`;
    return;
  }

  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += elapsed;
    let steps = 0;
    while (acc >= CONFIG.fixedDt && steps < CONFIG.maxFrameSteps) {
      stepGame(state, input, audio, CONFIG.fixedDt);
      acc -= CONFIG.fixedDt;
      steps++;
    }
    if (steps === CONFIG.maxFrameSteps) acc = 0;
    render(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
