// Sirocco Sprint — physics.js
// The car, and the rules that make the finish line mean something.
//
// Model: a velocity vector with grip. The engine pushes along the nose,
// lateral slide is damped by grip, and the steering rate is capped by a
// speed-dependent turn radius — at full speed the car cannot turn tighter
// than ~150 units, so the hairpin genuinely demands braking. Sand (off
// track) cuts the engine, adds drag, drops grip and caps speed.
//
// Lap counting is checkpoint-gated: 8 gates around the lap must be crossed
// in order before the start line counts. Cut a corner, miss a gate, and the
// lap does not count. Drive backwards across the line and nothing counts.
// All of this is pure arithmetic on the track polyline — no DOM, no clock —
// so the same code runs the game, the screenshot scenes and the Node
// autopilot simulation.

import { CONFIG } from './config.js';
import { nearestIndex, pointAt } from './track.js';

export function createCar(track, slot) {
  const start = track.points[track.startIndex];
  const next = track.points[(track.startIndex + 1) % track.samples];
  const angle = Math.atan2(next.y - start.y, next.x - start.x);
  // Grid slots sit behind the line, staggered, so the car starts ON the
  // straight and the chequered line is ahead of it.
  const back = 46 + slot * 30;
  const lateral = slot % 2 === 0 ? -18 : 18;
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return {
    x: start.x - Math.cos(angle) * back + nx * lateral,
    y: start.y - Math.sin(angle) * back + ny * lateral,
    heading: angle,
    vx: 0,
    vy: 0,
    indexHint: track.startIndex,
    lapProgress: -back,
    lap: 1,
    // 8 checkpoints per lap: 7 intermediate gates + the start/finish
    // line itself as checkpoint 8. gatesPassed counts the intermediate
    // gates only; the line crossing completes the lap.
    gatesPassed: 0,
    gatesMissed: 0,
    nextGate: 1,
    started: false,
    lapStartTime: 0,
    sectorStartTime: 0,
    sectorIndex: 0,
    lapTimes: [],
    sectorTimes: [],
    lastLap: null,
    bestLap: null,
    topSpeed: 0,
    offTrackTime: 0,
    offTrack: false,
    wrongWay: false,
    wrongWaySteps: 0,
    finished: false,
    finishTime: null,
    distanceOffTrack: 0,
  };
}

function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function stepCar(car, input, dt, track, raceTime, events) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Right vector (screen space, y down): (-sin, cos).
  const rx = -Math.sin(car.heading);
  const ry = Math.cos(car.heading);
  let fwd = car.vx * fx + car.vy * fy;
  let lat = car.vx * rx + car.vy * ry;

  const near = nearestIndex(track, car.x, car.y, car.indexHint);
  car.indexHint = near.index;
  const halfW = CONFIG.trackHalfWidth - 8;
  const offTrack = near.dist > halfW;
  car.offTrack = offTrack;
  if (offTrack) car.offTrackTime += dt;

  // --- longitudinal forces ---
  const top = offTrack ? CONFIG.offTrackTopSpeed : CONFIG.topSpeed;
  let accel = 0;
  if (input.up) {
    const taper = 1 - 0.45 * Math.max(0, fwd) / CONFIG.topSpeed;
    accel = CONFIG.engineAccel * Math.max(0, taper);
    if (offTrack) accel *= CONFIG.offTrackAccelFactor;
    if (fwd >= top) accel = 0;
  } else if (input.down) {
    if (fwd > 0.5) accel = -CONFIG.brakeDecel;
    else accel = -CONFIG.engineAccel * 0.55;
    if (fwd <= -CONFIG.reverseTopSpeed) accel = 0;
  }
  fwd += accel * dt;

  // Drag: linear + quadratic, heavier in the sand.
  let drag = CONFIG.dragLin + CONFIG.dragQuad * Math.abs(fwd);
  if (offTrack) drag += CONFIG.offTrackDrag;
  fwd -= fwd * drag * dt;
  if (fwd > top && !input.up) fwd -= (fwd - top) * Math.min(1, 2.5 * dt);
  if (fwd < -CONFIG.reverseTopSpeed) fwd = -CONFIG.reverseTopSpeed;

  // --- steering: turn radius grows with speed, and the grip limit caps
  // the turn rate outright (rate <= latLimit / speed). Enter a corner too
  // fast and the nose physically cannot turn enough: the car runs wide
  // into the sand. That is the whole braking game. ---
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const radius = CONFIG.turnRadiusBase + CONFIG.turnRadiusPerSpeed * Math.abs(fwd);
  let rate = (fwd / radius) * steer;
  if (input.handbrake) rate *= 1.45;
  const gripRateCap = CONFIG.latLimit / Math.max(Math.abs(fwd), 6);
  if (rate > gripRateCap) rate = gripRateCap;
  if (rate < -gripRateCap) rate = -gripRateCap;
  car.heading += rate * dt;

  // --- grip: lateral velocity bleeds off; handbrake and sand let it slide ---
  let grip = offTrack ? CONFIG.offTrackGrip : CONFIG.grip;
  if (input.handbrake) grip = Math.min(grip, CONFIG.handbrakeGrip);
  const slide = Math.exp(-grip * dt);
  lat *= slide;
  if (input.handbrake && Math.abs(fwd) > 12) {
    // A handbrake turn scrubs speed.
    fwd -= fwd * 0.35 * dt;
  }

  // Recompose velocity from the (possibly new) heading.
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  const nrx = -Math.sin(car.heading);
  const nry = Math.cos(car.heading);
  car.vx = nfx * fwd + nrx * lat;
  car.vy = nfy * fwd + nry * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  const speed = Math.hypot(car.vx, car.vy);
  if (speed > car.topSpeed) car.topSpeed = speed;

  // --- progress along the track, unwrapped ---
  const after = nearestIndex(track, car.x, car.y, car.indexHint);
  car.indexHint = after.index;
  let ds = track.cum[after.index] - track.cum[near.index];
  const halfLen = track.length / 2;
  if (ds > halfLen) ds -= track.length;
  if (ds < -halfLen) ds += track.length;
  // A single 1/120 s step cannot move the car more than ~1 unit along the
  // track; a bigger jump is a nearest-point glitch (cut infield), ignore it.
  if (Math.abs(ds) > 6) ds = 0;
  const prevProgress = car.lapProgress;
  car.lapProgress += ds;
  const L = track.length;
  const prevInLap = ((prevProgress % L) + L) % L;
  const inLap = ((car.lapProgress % L) + L) % L;

  // Wrong-way: moving forward while progress falls, lap after lap.
  if (ds < -0.2 && fwd > 8) {
    car.wrongWaySteps++;
    if (car.wrongWaySteps > 30) car.wrongWay = true;
  } else {
    car.wrongWaySteps = 0;
    car.wrongWay = false;
  }

  // --- checkpoints, sectors, laps (forward crossings only) ---
  // Intermediate gates sit at 1/8 .. 7/8 of the lap; the start/finish line
  // is checkpoint 8. A gate only counts if the car is actually ON the
  // track when it crosses it — cutting the infield sails past the gate
  // point wide, and the gate is missed for this lap.
  const GATE_COUNT = CONFIG.checkpoints - 1;
  if (ds > 0) {
    const gateSpacing = L / CONFIG.checkpoints;
    while (car.nextGate <= GATE_COUNT) {
      const gateAt = car.nextGate * gateSpacing;
      if (prevInLap < gateAt && inLap >= gateAt) {
        if (after.dist <= CONFIG.trackHalfWidth + 10) {
          car.gatesPassed = car.nextGate;
          events.push({ type: 'gate', gate: car.nextGate });
        } else {
          car.gatesMissed++;
          events.push({ type: 'gate-missed', gate: car.nextGate });
        }
        car.nextGate++;
      } else break;
    }
    // Sector splits at 1/3 and 2/3 of the lap.
    for (let s = 1; s < CONFIG.sectors; s++) {
      const mark = (s / CONFIG.sectors) * L;
      if (prevInLap < mark && inLap >= mark) {
        const sectorTime = raceTime - car.sectorStartTime;
        car.sectorTimes.push(sectorTime);
        car.sectorStartTime = raceTime;
        events.push({ type: 'sector', sector: s, time: sectorTime });
      }
    }
    // Start-line crossing, forward.
    if (prevInLap > inLap) {
      if (!car.started) {
        // The first crossing is the race start, not a lap: lap 1's clock
        // starts here, and no lap is counted or missed.
        car.started = true;
        car.lapStartTime = raceTime;
        car.sectorStartTime = raceTime;
        car.gatesPassed = 0;
        car.gatesMissed = 0;
        car.nextGate = 1;
        events.push({ type: 'race-start' });
        return { speed, offTrack, events };
      }
      const lapTime = raceTime - car.lapStartTime;
      if (car.gatesPassed >= GATE_COUNT && car.gatesMissed === 0) {
        car.lapTimes.push(lapTime);
        car.lastLap = lapTime;
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lap++;
        events.push({ type: 'lap', lap: car.lap - 1, time: lapTime });
        if (car.lap > CONFIG.laps) {
          car.finished = true;
          car.finishTime = raceTime;
          events.push({ type: 'finish', time: raceTime });
        }
      } else {
        events.push({ type: 'lap-missed', gates: car.gatesPassed, missed: car.gatesMissed });
      }
      car.gatesPassed = 0;
      car.gatesMissed = 0;
      car.nextGate = 1;
      car.lapStartTime = raceTime;
      car.sectorStartTime = raceTime;
    }
  } else if (ds < 0 && prevInLap < inLap) {
    // Crossed the line backwards: the lap's gates are void.
    car.gatesPassed = 0;
    car.gatesMissed = 0;
    car.nextGate = 1;
    events.push({ type: 'wrong-way-line' });
  }
  return { speed, offTrack, events };
}

// A cautious autopilot for simulations and screenshot scenes: pure pursuit
// on a lookahead point, braking for corners by their curvature. `cautious`
// false means flat-out everywhere — the reckless pilot the balance check
// compares against.
export function autopilotInput(car, track, cautious) {
  const L = track.length;
  // Absolute distance along the track: lapProgress is relative to the
  // start line, pointAt is absolute from sample 0.
  const absS = ((car.lapProgress + track.startS) % L + L) % L;
  // Off track: forget the racing line, aim at a point just ahead of the
  // nearest asphalt and slow down — the same recovery a player makes
  // after running wide.
  if (car.offTrack) {
    const p = pointAt(track, absS + 25);
    const dx = p.x - car.x;
    const dy = p.y - car.y;
    const want = Math.atan2(dy, dx);
    let diff = want - car.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const speed = Math.abs(forwardSpeed(car));
    return {
      up: speed < 20,
      down: speed > 24,
      left: diff < -0.06,
      right: diff > 0.06,
      handbrake: false,
    };
  }
  const lookAhead = 26 + Math.abs(forwardSpeed(car)) * 0.9;
  const target = pointAt(track, absS + lookAhead);
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // Corner speed from the curvature a little ahead of the car.
  let cornerSpeed = CONFIG.topSpeed;
  if (cautious) {
    let worst = 0;
    for (let d = 10; d <= 120; d += 15) {
      const p = pointAt(track, absS + d);
      worst = Math.max(worst, Math.abs(track.curvature[p.index]));
    }
    if (worst > 0.0004) {
      const r = 1 / worst;
      // Racing line uses the track's width: the effective radius is
      // bigger than the centreline radius by roughly half the width.
      // Two limits bind: the turn-radius model, and the grip limit
      // (v^2/r must stay under latLimit) — take the slower of the two.
      const rEff = r + 25;
      const byRadius = (rEff - CONFIG.turnRadiusBase) / CONFIG.turnRadiusPerSpeed;
      const byGrip = Math.sqrt(CONFIG.latLimit * rEff);
      cornerSpeed = Math.max(12, Math.min(CONFIG.topSpeed, byRadius, byGrip));
    }
  }
  const speed = Math.abs(forwardSpeed(car));
  return {
    up: speed < cornerSpeed,
    down: cautious && speed > cornerSpeed + 3,
    left: diff < -0.06,
    right: diff > 0.06,
    handbrake: false,
  };
}
