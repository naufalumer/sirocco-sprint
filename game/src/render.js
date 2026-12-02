// Sirocco Sprint — render.js
// Everything the eye sees: a desert-dusk circuit drawn entirely in canvas
// (no image assets, no web fonts — system fonts only), the cars, the dust,
// and the HUD the brief demands all at once: lap counter, speed, lap times,
// sector splits, mini-map, finish-line state.
//
// The palette is dusk on purpose: sun-baked sand, dark asphalt, floodlit
// start straight. The whole track fits in one 1280x720 frame, so the first
// screenshot reads as a racing game at a glance.

import { CONFIG } from './config.js';
import { mulberry32 } from './random.js';
import { pointAt } from './track.js';

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// Sand speckles, fixed at load from a constant seed so every frame — and
// every screenshot — draws the same desert.
const SAND = (() => {
  const rng = mulberry32(77);
  const dots = [];
  for (let i = 0; i < 420; i++) {
    dots.push({ x: rng() * CONFIG.width, y: rng() * CONFIG.height, r: 0.6 + rng() * 1.8, a: 0.05 + rng() * 0.12 });
  }
  return dots;
})();

// The three tightest corners, for corner numbers on the track.
function cornerSpots(track) {
  const spots = [];
  const used = [];
  for (let rank = 0; rank < 3; rank++) {
    let best = -1;
    let bestC = 0;
    for (let i = 0; i < track.samples; i++) {
      if (used.some((u) => Math.abs(u - i) < 60 || Math.abs(u - i) > track.samples - 60)) continue;
      const c = Math.abs(track.curvature[i]);
      if (c > bestC) {
        bestC = c;
        best = i;
      }
    }
    if (best >= 0) {
      used.push(best);
      spots.push(best);
    }
  }
  return spots.sort((a, b) => a - b);
}

function edgePath(track, side) {
  // Points offset to one side of the centreline, for kerbs and edge lines.
  const pts = [];
  const n = track.samples;
  for (let i = 0; i <= n; i++) {
    const p = track.points[i % n];
    const q = track.points[(i + 1) % n];
    const tx = q.x - p.x;
    const ty = q.y - p.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = (-ty / len) * side;
    const ny = (tx / len) * side;
    pts.push({ x: p.x + nx * (CONFIG.trackHalfWidth - 2), y: p.y + ny * (CONFIG.trackHalfWidth - 2) });
  }
  return pts;
}

function strokePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.stroke();
}

function drawBackground(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, CONFIG.height);
  g.addColorStop(0, '#2b1a2e');
  g.addColorStop(0.45, '#7a3b2e');
  g.addColorStop(0.75, '#c97a3d');
  g.addColorStop(1, '#e0a458');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

  // Low sun, setting behind the top straight.
  const sun = ctx.createRadialGradient(960, 120, 4, 960, 120, 190);
  sun.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
  sun.addColorStop(0.35, 'rgba(255, 170, 80, 0.55)');
  sun.addColorStop(1, 'rgba(255, 170, 80, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(740, -60, 440, 380);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.arc(960, 120, 26, 0, Math.PI * 2);
  ctx.fill();

  // Distant dunes.
  ctx.fillStyle = 'rgba(90, 48, 40, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.quadraticCurveTo(320, 150, 640, 205);
  ctx.quadraticCurveTo(960, 250, 1280, 185);
  ctx.lineTo(1280, 260);
  ctx.lineTo(0, 260);
  ctx.closePath();
  ctx.fill();

  // Sand speckles.
  for (const d of SAND) {
    ctx.fillStyle = `rgba(60, 30, 20, ${d.a})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrack(ctx, track, corners) {
  const pts = track.points;
  // Asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#33333d';
  ctx.lineWidth = CONFIG.trackHalfWidth * 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= track.samples; i++) ctx.lineTo(pts[i % track.samples].x, pts[i % track.samples].y);
  ctx.closePath();
  ctx.stroke();

  // Inner asphalt tint, so the road reads as a surface, not a stroke.
  ctx.strokeStyle = '#3a3a45';
  ctx.lineWidth = CONFIG.trackHalfWidth * 2 - 14;
  ctx.stroke();

  // Kerbs: red/white dashes on both edges.
  for (const side of [-1, 1]) {
    const edge = edgePath(track, side);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#d84040';
    ctx.setLineDash([18, 18]);
    ctx.lineDashOffset = 0;
    strokePath(ctx, edge);
    ctx.strokeStyle = '#f2ede2';
    ctx.lineDashOffset = 18;
    strokePath(ctx, edge);
    ctx.setLineDash([]);
  }

  // Centre dashed line.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 20]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= track.samples; i++) ctx.lineTo(pts[i % track.samples].x, pts[i % track.samples].y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish chequer.
  const s = track.points[track.startIndex];
  const s2 = track.points[(track.startIndex + 1) % track.samples];
  const ang = Math.atan2(s2.y - s.y, s2.x - s.x);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(ang);
  const w = 12;
  const h = CONFIG.trackHalfWidth * 2;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f2ede2' : '#14141a';
      ctx.fillRect(-w / 2 + row * (w / 2), -h / 2 + col * (h / 8), w / 2, h / 8);
    }
  }
  ctx.restore();

  // Corner numbers at the tightest turns.
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  corners.forEach((idx, k) => {
    const p = track.points[idx];
    const q = track.points[(idx + 1) % track.samples];
    const tx = q.x - p.x;
    const ty = q.y - p.y;
    const len = Math.hypot(tx, ty) || 1;
    const cx = p.x + (-ty / len) * (CONFIG.trackHalfWidth + 22);
    const cy = p.y + (tx / len) * (CONFIG.trackHalfWidth + 22);
    ctx.fillStyle = 'rgba(20, 20, 26, 0.75)';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(String(k + 1), cx, cy + 1);
  });

  // Grandstands + floodlights along the start straight (outside, below
  // it). The straight is at the bottom of the loop, at the start line —
  // use the line's own point, not s=0 (sample 0 is on the east side).
  const start = track.points[track.startIndex];
  const baseY = start.y + CONFIG.trackHalfWidth + 26;
  for (let g = 0; g < 3; g++) {
    const gx = 430 + g * 150;
    ctx.fillStyle = '#241d33';
    ctx.fillRect(gx, baseY, 130, 34);
    ctx.fillStyle = '#3a2f52';
    ctx.fillRect(gx, baseY, 130, 8);
    const rng = mulberry32(100 + g);
    for (let d = 0; d < 46; d++) {
      ctx.fillStyle = ['#e8b13c', '#3fa7e8', '#e86a5a', '#f2ede2'][Math.floor(rng() * 4)];
      ctx.fillRect(gx + 6 + rng() * 118, baseY + 12 + rng() * 18, 3, 3);
    }
  }
  // Floodlight masts in the infield, shining down onto the straight.
  for (const fx of [300, 980]) {
    const mastBase = start.y - CONFIG.trackHalfWidth - 14;
    ctx.strokeStyle = '#1c1c22';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(fx, mastBase);
    ctx.lineTo(fx, mastBase - 72);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(fx - 16, mastBase - 80, 32, 8);
    const cone = ctx.createLinearGradient(fx, mastBase - 72, fx, start.y + 30);
    cone.addColorStop(0, 'rgba(255, 233, 168, 0.30)');
    cone.addColorStop(1, 'rgba(255, 233, 168, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(fx - 16, mastBase - 72);
    ctx.lineTo(fx + 16, mastBase - 72);
    ctx.lineTo(fx + 70, start.y + 30);
    ctx.lineTo(fx - 70, start.y + 30);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCar(ctx, x, y, heading, color, number, isPlayer, speedRatio) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Headlight cone at dusk (player only, forward = +x).
  if (isPlayer) {
    const cone = ctx.createLinearGradient(14, 0, 90, 0);
    cone.addColorStop(0, 'rgba(255, 240, 180, 0.30)');
    cone.addColorStop(1, 'rgba(255, 240, 180, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(14, -4);
    ctx.lineTo(95, -26);
    ctx.lineTo(95, 26);
    ctx.lineTo(14, 4);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#101014';
  for (const [wx, wy] of [[-10, -10], [8, -10], [-10, 10], [8, 10]]) {
    ctx.fillRect(wx - 4, wy - 3, 9, 6);
  }
  // Body: nose, cockpit, wing.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(10, -6);
  ctx.lineTo(-12, -7);
  ctx.lineTo(-15, -4);
  ctx.lineTo(-15, 4);
  ctx.lineTo(-12, 7);
  ctx.lineTo(10, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(-2, -5, 10, 10);
  ctx.fillStyle = '#14141a';
  ctx.beginPath();
  ctx.ellipse(-3, 0, 5, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-17, -8, 4, 16);
  ctx.fillStyle = '#f2ede2';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(number, -6, 0.5);
  ctx.restore();
  void speedRatio;
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife) * 0.4;
    ctx.fillStyle = `rgba(214, 178, 128, ${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.maxLife), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMinimap(ctx, track, car, rivals, x, y, w, h) {
  ctx.fillStyle = 'rgba(12, 12, 18, 0.72)';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
  const pad = 12;
  const minX = CONFIG.trackCenterX - CONFIG.trackRadiusX - 30;
  const maxX = CONFIG.trackCenterX + CONFIG.trackRadiusX + 30;
  const minY = CONFIG.trackCenterY - CONFIG.trackRadiusY - 30;
  const maxY = CONFIG.trackCenterY + CONFIG.trackRadiusY + 30;
  const sx = (w - pad * 2) / (maxX - minX);
  const sy = (h - pad * 2) / (maxY - minY);
  const scale = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - (maxX - minX) * scale) / 2;
  const oy = y + pad + ((h - pad * 2) - (maxY - minY) * scale) / 2;
  const mapX = (px) => ox + (px - minX) * scale;
  const mapY = (py) => oy + (py - minY) * scale;
  ctx.strokeStyle = '#8a8a96';
  ctx.lineWidth = 3;
  ctx.beginPath();
  track.points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(mapX(p.x), mapY(p.y));
    else ctx.lineTo(mapX(p.x), mapY(p.y));
  });
  ctx.closePath();
  ctx.stroke();
  for (const r of rivals) {
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(mapX(r.x), mapY(r.y), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ff5a4e';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mapX(car.x), mapY(car.y), 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(12, 12, 18, 0.72)';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
}

function drawHUD(ctx, state) {
  const { car, track, rivals, mode } = state;
  const speedKmh = Math.round(Math.hypot(car.vx, car.vy) * 3.6);
  const lapLabel = car.finished ? CONFIG.laps : Math.min(car.lap, CONFIG.laps);

  // Top-left: lap times.
  panel(ctx, 16, 14, 218, 96);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('LAP TIMES', 30, 36);
  ctx.fillStyle = '#f2ede2';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`CURRENT  ${formatTime(state.raceTime - car.lapStartTime)}`, 30, 58);
  ctx.fillText(`LAST        ${formatTime(car.lastLap)}`, 30, 78);
  ctx.fillText(`BEST       ${formatTime(car.bestLap)}`, 30, 98);

  // Top-centre: LAP n/3.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(12, 12, 18, 0.72)';
  roundRect(ctx, CONFIG.width / 2 - 90, 14, 180, 56, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('LAP', CONFIG.width / 2, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${lapLabel}/${CONFIG.laps}`, CONFIG.width / 2, 62);

  // Top-right: mini-map + position.
  drawMinimap(ctx, track, car, rivals, CONFIG.width - 246, 14, 230, 132);
  panel(ctx, CONFIG.width - 246, 154, 230, 30);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`POSITION  P${state.position}/4`, CONFIG.width - 131, 175);

  // Bottom-right: speed + rev bar.
  panel(ctx, CONFIG.width - 246, CONFIG.height - 96, 230, 82);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(speedKmh), CONFIG.width - 76, CONFIG.height - 36);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('km/h', CONFIG.width - 30, CONFIG.height - 36);
  const ratio = Math.min(1, Math.hypot(car.vx, car.vy) / CONFIG.topSpeed);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(CONFIG.width - 230, CONFIG.height - 26, 198, 8);
  ctx.fillStyle = ratio > 0.85 ? '#ff5a4e' : '#e8b13c';
  ctx.fillRect(CONFIG.width - 230, CONFIG.height - 26, 198 * ratio, 8);

  // Bottom-left: sector splits + race clock.
  panel(ctx, 16, CONFIG.height - 96, 250, 82);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('SECTORS', 30, CONFIG.height - 72);
  ctx.fillStyle = '#f2ede2';
  ctx.font = '15px system-ui, sans-serif';
  const sectors = car.sectorTimes.slice(-3);
  ctx.fillText(`S1 ${formatTime(sectors[0])}   S2 ${formatTime(sectors[1])}   S3 ${formatTime(sectors[2])}`, 30, CONFIG.height - 50);
  ctx.fillText(`RACE  ${formatTime(state.raceTime)}`, 30, CONFIG.height - 28);

  // Centre flashes: countdown, lap calls, warnings. Never over the
  // finish screen — the finish overlay carries the message there.
  if (state.message && state.raceTime < state.messageUntil && state.mode !== 'finished') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(state.message, CONFIG.width / 2 + 3, 303);
    ctx.fillStyle = state.messageTone === 'bad' ? '#ff5a4e' : '#ffffff';
    ctx.fillText(state.message, CONFIG.width / 2, 300);
  }
  if (car.wrongWay && mode === 'race') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillStyle = '#ff5a4e';
    ctx.fillText('WRONG WAY', CONFIG.width / 2, 350);
  }
  if (car.offTrack && mode === 'race') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 217, 138, 0.9)';
    ctx.fillText('OFF TRACK — SAND', CONFIG.width / 2, CONFIG.height - 116);
  }
}

function drawMenu(ctx, state) {
  ctx.fillStyle = 'rgba(10, 8, 16, 0.55)';
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('THE SIROCCO RING  ·  DESERT DUSK  ·  3 LAPS', CONFIG.width / 2, 218);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('SIROCCO SPRINT', CONFIG.width / 2, 300);
  ctx.fillStyle = '#f2ede2';
  ctx.font = '21px system-ui, sans-serif';
  ctx.fillText('Three laps of the desert ring. Every checkpoint counts — cut a corner and the lap is void.', CONFIG.width / 2, 340);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('ARROWS / WASD drive  ·  SPACE handbrake  ·  R restart  ·  P pause  ·  M mute', CONFIG.width / 2, 392);
  const pulse = 0.65 + 0.35 * Math.sin(state.menuTime * 3);
  ctx.fillStyle = `rgba(255, 255, 255, ${pulse})`;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO RACE', CONFIG.width / 2, 452);
  ctx.fillStyle = 'rgba(242, 237, 226, 0.75)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('You start last, P4/4 — three rivals ahead of you on the grid.', CONFIG.width / 2, 492);
}

function drawFinish(ctx, state) {
  const { car } = state;
  ctx.fillStyle = 'rgba(10, 8, 16, 0.62)';
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('CHEQUERED FLAG', CONFIG.width / 2, 168);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('FINISH', CONFIG.width / 2, 236);
  ctx.fillStyle = '#f2ede2';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`TOTAL TIME   ${formatTime(car.finishTime)}`, CONFIG.width / 2, 300);
  ctx.font = '21px system-ui, sans-serif';
  ctx.fillText(`BEST LAP   ${formatTime(car.bestLap)}      LAST LAP   ${formatTime(car.lastLap)}`, CONFIG.width / 2, 342);
  ctx.fillText(`TOP SPEED   ${Math.round(car.topSpeed * 3.6)} km/h      OFF TRACK   ${car.offTrackTime.toFixed(1)} s`, CONFIG.width / 2, 376);
  ctx.fillText(`POSITION   P${state.position}/4`, CONFIG.width / 2, 410);
  const pulse = 0.65 + 0.35 * Math.sin(state.menuTime * 3);
  ctx.fillStyle = `rgba(255, 255, 255, ${pulse})`;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('PRESS R TO RACE AGAIN', CONFIG.width / 2, 470);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(10, 8, 16, 0.6)';
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText('PAUSED', CONFIG.width / 2, 350);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('P to resume  ·  R to restart  ·  M to mute', CONFIG.width / 2, 396);
}

export function render(ctx, state) {
  const { track, car, rivals } = state;
  if (!state.corners) state.corners = cornerSpots(track);
  drawBackground(ctx);
  drawTrack(ctx, track, state.corners);
  drawParticles(ctx, state.particles);
  // Rivals first, player on top.
  for (const r of rivals) {
    drawCar(ctx, r.x, r.y, r.heading, r.color, r.name.charAt(0), false, 0);
  }
  drawCar(ctx, car.x, car.y, car.heading, '#ff5a4e', '7', true, Math.hypot(car.vx, car.vy) / CONFIG.topSpeed);
  drawHUD(ctx, state);
  if (state.mode === 'menu') drawMenu(ctx, state);
  else if (state.mode === 'finished') drawFinish(ctx, state);
  else if (state.mode === 'paused') drawPaused(ctx);
}
