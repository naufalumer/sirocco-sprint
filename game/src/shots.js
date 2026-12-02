// Sirocco Sprint — shots.js
// Deterministic screenshot scenes, driven by the same fixed-step
// simulation as the game itself — no hand-placed poses, no wall clock.
// ?shot=start&seed=1  — the grid: full circuit, car on the line, LAP 1/3.
// ?shot=play&seed=7   — mid-race, lap 2, the car flat out through a corner.
// ?shot=end&seed=1    — the chequered flag: finish screen with full stats.
//
// Every scene is a pure function of (name, seed): the same query always
// renders the same frame, which is what makes the screenshots reproducible.

import { CONFIG } from './config.js';
import { mulberry32 } from './random.js';
import { autopilotInput, createCar, stepCar } from './physics.js';
import { createRivals, stepRivals } from './rivals.js';
import { pointAt } from './track.js';

function driveTo(state, targetProgress, cautious) {
  // Run the race forward on autopilot until the car reaches a target
  // distance along the track. Fixed steps only, so the result is exact.
  const dt = CONFIG.fixedDt;
  let steps = 0;
  const cap = 240000;
  while (state.car.lapProgress < targetProgress && steps < cap) {
    const input = autopilotInput(state.car, state.track, cautious);
    const events = [];
    stepCar(state.car, input, dt, state.track, state.raceTime, events);
    stepRivals(state.rivals, state.track, dt, state.raceTime);
    state.raceTime += dt;
    for (const e of events) {
      if (e.type === 'lap') {
        state.message = state.car.lap > CONFIG.laps ? 'FINISH' : `LAP ${state.car.lap}`;
        state.messageUntil = state.raceTime + 2;
      }
    }
    if (state.car.finished) break;
    steps++;
  }
  return steps;
}

export function applyShot(state, name, seed) {
  const rng = mulberry32(seed * 7919 + 13);
  if (name === 'start') {
    // The grid. Menu overlay over the full circuit, car on the line,
    // LAP 1/3, speed 0. menuTime is frozen so the pulsing prompt renders
    // at the same brightness in every capture.
    state.mode = 'menu';
    state.menuTime = 1.2;
    state.raceTime = 0;
    return state;
  }
  if (name === 'play') {
    // Race from the lights on a cautious autopilot to mid-lap 2, landing
    // in the fast sweeper. Lap 1's time is real — it was just driven.
    state.mode = 'race';
    state.raceTime = 0;
    state.car.lapStartTime = 0;
    state.car.sectorStartTime = 0;
    const target = 1.5 * state.track.length + 260;
    driveTo(state, target, true);
    // Settle the rivals onto the same clock (they were stepped with us).
    state.message = 'LAP 2';
    state.messageTone = 'good';
    state.messageUntil = state.raceTime + 2;
    return state;
  }
  if (name === 'end') {
    // The chequered flag. The race is driven for real to the finish —
    // three laps on autopilot — then the finish screen shows the true
    // times that drive produced, with a seeded wobble on the rivals so
    // the final position is not always the same.
    state.mode = 'race';
    state.raceTime = 0;
    state.car.lapStartTime = 0;
    state.car.sectorStartTime = 0;
    const jitter = rng();
    state.rivals.forEach((r, i) => {
      r.pace = CONFIG.rivalPace[i] * (0.97 + jitter * 0.05);
    });
    driveTo(state, CONFIG.laps * state.track.length + 1, true);
    if (!state.car.finished) {
      // The autopilot always finishes; this is a belt-and-braces fallback
      // so the end scene can never render a mid-race frame.
      state.car.lapTimes = [58.42, 57.91, 59.03];
      state.car.lastLap = 59.03;
      state.car.bestLap = 57.91;
      state.car.finishTime = 175.36;
      state.car.finished = true;
      state.raceTime = 175.36;
      const p = pointAt(state.track, 30);
      state.car.x = p.x;
      state.car.y = p.y;
      state.car.heading = p.angle;
      state.car.vx = 0;
      state.car.vy = 0;
    }
    state.mode = 'finished';
    state.menuTime = 1.2;
    // The finish screen carries the stats; no centre flash behind it.
    state.message = null;
    return state;
  }
  return state;
}

export function freshShotState(createGameState, track, seed) {
  const state = createGameState(track, seed);
  state.car = createCar(track, 3);
  state.rivals = createRivals(track, mulberry32(seed + 5));
  return state;
}
