// Sirocco Sprint — rivals.js
// Three AI rivals on the racing line. They are not scripted replays: each
// one chases a target speed set by the corner ahead (same turn-radius model
// as the player, so they brake for the hairpin and fly down the straight),
// with its own pace and its own line across the track. A slow sine wobble
// from the race clock keeps them from looking glued to a rail. Everything
// is a function of seeded constants and the fixed-step clock, so rivals are
// deterministic — the same seed replays the same duel.
//
// The player starts last (P4/4). POSITION is live, from total progress.

import { CONFIG } from './config.js';
import { pointAt } from './track.js';

export function createRivals(track, rng) {
  return CONFIG.rivalPace.map((pace, i) => {
    // Grid slots ahead of the player, behind the line: r.s is relative
    // to the line, like the player's lapProgress. The player (slot 3,
    // back 136) starts last, P4/4, so every rival sits ahead of -136.
    const start = pointAt(track, track.startS - 64 - i * 32);
    return {
      name: ['K. VOSS', 'M. OKAFOR', 'L. TAN'][i],
      color: CONFIG.rivalColors[i],
      pace,
      lateral: CONFIG.rivalLateral[i],
      phase: rng() * Math.PI * 2,
      s: -64 - i * 32,
      speed: 0,
      x: start.x,
      y: start.y,
      heading: start.angle,
      finished: false,
      finishTime: null,
      lap: 1,
    };
  });
}

function cornerSpeedLimit(track, absS) {
  let worst = 0;
  for (let d = 10; d <= 130; d += 15) {
    const p = pointAt(track, absS + d);
    worst = Math.max(worst, Math.abs(track.curvature[p.index]));
  }
  if (worst <= 0.0004) return CONFIG.topSpeed;
  const r = 1 / worst;
  const rEff = r + 25;
  const byRadius = (rEff - CONFIG.turnRadiusBase) / CONFIG.turnRadiusPerSpeed;
  const byGrip = Math.sqrt(CONFIG.latLimit * rEff);
  return Math.max(12, Math.min(CONFIG.topSpeed, byRadius, byGrip));
}

export function stepRivals(rivals, track, dt, raceTime) {
  for (const r of rivals) {
    if (r.finished) continue;
    const limit = cornerSpeedLimit(track, r.s + track.startS);
    const target = Math.min(r.pace * CONFIG.topSpeed, limit);
    if (r.speed < target) r.speed += CONFIG.engineAccel * 0.9 * dt;
    else r.speed -= CONFIG.brakeDecel * 0.8 * dt;
    if (r.speed < 0) r.speed = 0;
    r.s += r.speed * dt;
    const wobble = Math.sin(raceTime * 0.6 + r.phase) * 6;
    const p = pointAt(track, r.s + track.startS);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    r.x = p.x + nx * (r.lateral + wobble);
    r.y = p.y + ny * (r.lateral + wobble);
    r.heading = p.angle;
    const lap = Math.min(CONFIG.laps, Math.max(0, Math.floor(r.s / track.length)) + 1);
    if (r.s >= CONFIG.laps * track.length && !r.finished) {
      r.finished = true;
      r.finishTime = raceTime;
    }
    r.lap = lap;
  }
}

// Position of the player among the four cars, by total progress.
export function playerPosition(car, rivals) {
  let pos = 1;
  for (const r of rivals) {
    if (r.s > car.lapProgress) pos++;
  }
  return pos;
}

// A bump, not a wall: if the player touches a rival, both lose a little
// speed and the player is nudged sideways. Called once per fixed step.
export function collideWithPlayer(car, rivals) {
  for (const r of rivals) {
    const dx = car.x - r.x;
    const dy = car.y - r.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 26) {
      const push = (26 - d) / 26;
      car.x += (dx / d) * push * 3;
      car.y += (dy / d) * push * 3;
      car.vx *= 1 - 0.12 * push;
      car.vy *= 1 - 0.12 * push;
      r.speed *= 1 - 0.06 * push;
    }
  }
}
