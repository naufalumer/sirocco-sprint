// Sirocco Sprint — track.js
// The Sirocco Ring: one hand-tuned closed loop, generated from a modulated
// ellipse so it is smooth, never self-intersects, and has real character —
// a tight hairpin where the modulation pinches the radius, a long sweeper
// where it opens out, and a floodlit start straight along the bottom.
//
// The centreline is sampled into a dense polyline (720 points). Everything
// else — off-track tests, checkpoints, lap counting, the racing line, the
// mini-map — reads off that polyline, so there is exactly one source of
// truth for where the track is.

import { CONFIG } from './config.js';

function modRadius(theta) {
  // Two low harmonics: the 3-lobed term makes the corners vary in
  // tightness, the 2-lobed term stretches the straights. Amplitude is kept
  // small (<= 0.16) so the loop can never fold back on itself.
  return 1 + 0.1 * Math.sin(3 * theta + 0.6) + 0.06 * Math.sin(2 * theta + 2.1);
}

export function buildTrack() {
  const n = CONFIG.trackSamples;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const theta = (i / n) * Math.PI * 2;
    const m = modRadius(theta);
    pts.push({
      x: CONFIG.trackCenterX + CONFIG.trackRadiusX * Math.cos(theta) * m,
      y: CONFIG.trackCenterY + CONFIG.trackRadiusY * Math.sin(theta) * m,
      theta,
    });
  }
  // Cumulative arc length, so a distance along the track maps to a point.
  const cum = [0];
  for (let i = 1; i <= n; i++) {
    const a = pts[i - 1];
    const b = pts[i % n];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[n];

  // Start/finish line: the bottom of the loop (theta = PI/2), where the
  // straight is longest. The grid sits just behind the line.
  const startIndex = Math.round((Math.PI / 2 / (Math.PI * 2)) * n);
  // Absolute distance of the line along the track. lapProgress everywhere
  // is RELATIVE to the line (0 = the line, negative = on the grid behind
  // it); pointAt takes ABSOLUTE distance. Convert with + startS, never
  // mix the frames — aiming at the wrong frame steers the car backwards
  // around the loop.
  const startS = cum[startIndex];

  // Checkpoint gates: 8 evenly spaced gates around the lap, at sample
  // indices. A lap only counts when every gate is crossed in order.
  const gates = [];
  for (let g = 0; g < CONFIG.checkpoints; g++) {
    gates.push(Math.round((g / CONFIG.checkpoints) * n) % n);
  }

  // Sector boundaries: thirds of the lap, for live sector splits.
  const sectorMarks = [];
  for (let s = 1; s < CONFIG.sectors; s++) {
    sectorMarks.push(Math.round((s / CONFIG.sectors) * n) % n);
  }

  // Curvature at each sample, for the autopilot and the corner numbers.
  const curvature = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 2 + n) % n];
    const b = pts[i];
    const c = pts[(i + 2) % n];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const cross = v1x * v2y - v1y * v2x;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    // Discrete curvature: sin of the turn angle divided by the chord
    // length. (Without the /length term this reads ~13x too big, and the
    // autopilot brakes for corners that are not there.)
    curvature[i] = cross / (len1 * len2 * ((len1 + len2) / 2));
  }

  return { points: pts, cum, length, startIndex, startS, gates, sectorMarks, curvature, samples: n };
}

// The point `s` metres along the centreline (wraps), with its tangent.
export function pointAt(track, s) {
  const n = track.samples;
  let d = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  const i0 = Math.max(0, lo - 1);
  const i1 = i0 + 1;
  const segLen = track.cum[i1] - track.cum[i0] || 1;
  const t = (d - track.cum[i0]) / segLen;
  const a = track.points[i0 % n];
  const b = track.points[i1 % n];
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const tx = (b.x - a.x) / segLen;
  const ty = (b.y - a.y) / segLen;
  return { x, y, tx, ty, index: i0 % n, angle: Math.atan2(ty, tx) };
}

// Nearest centreline sample to (x, y). `hint` is the last known index: the
// search walks a window around it, which is both fast and stable — a car
// cannot teleport across the infield between two 1/120 s steps.
export function nearestIndex(track, x, y, hint) {
  const n = track.samples;
  const pts = track.points;
  let best = hint;
  let bestD = Infinity;
  const window = 48;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the hint was stale (reset, shot setup), fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < n; i++) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the centreline at sample `index`: positive is
// to the left of the direction of travel.
export function lateralOffset(track, index, x, y) {
  const p = track.points[index];
  const q = track.points[(index + 1) % track.samples];
  const tx = q.x - p.x;
  const ty = q.y - p.y;
  const len = Math.hypot(tx, ty) || 1;
  return ((x - p.x) * -ty + (y - p.y) * tx) / len;
}
