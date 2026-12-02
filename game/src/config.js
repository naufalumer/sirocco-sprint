// Sirocco Sprint — config.js
// Every tunable number for the game lives here, in one place, so balance
// changes never touch the simulation or the renderer.

export const CONFIG = {
  // Canvas / world. The whole circuit is visible at once: the world IS the
  // screen, there is no camera. 1 world unit = 1 metre, so speeds in units/s
  // read as m/s and display as km/h with a x3.6 factor.
  width: 1280,
  height: 720,
  trackCenterX: 640,
  trackCenterY: 368,
  trackRadiusX: 492,
  trackRadiusY: 238,
  trackHalfWidth: 46,
  trackSamples: 720,

  // Race rules.
  laps: 3,
  checkpoints: 8,
  sectors: 3,

  // Car physics (units: px, s). Top speed ~58 u/s = ~209 km/h.
  engineAccel: 11,
  topSpeed: 58,
  brakeDecel: 26,
  reverseTopSpeed: 12,
  dragQuad: 0.0012,
  dragLin: 0.03,
  grip: 7.5,
  handbrakeGrip: 1.6,
  // Steering is a turn radius that grows with speed: at full speed the
  // car cannot turn tighter than ~158 units, so the hairpin (radius ~72
  // on the centreline, ~110 on the racing line) demands braking to
  // ~34 u/s. Flat out everywhere runs wide into the sand.
  turnRadiusBase: 42,
  turnRadiusPerSpeed: 2.0,
  offTrackAccelFactor: 0.35,
  offTrackDrag: 0.16,
  offTrackGrip: 2.6,
  offTrackTopSpeed: 24,
  // Lateral-acceleration grip limit (u/s^2). It caps the turn rate
  // directly: max rate = latLimit / speed. At 58 u/s the nose cannot turn
  // faster than 0.21 rad/s, so the path radius is 280 — every corner
  // tighter than that demands braking, or the car runs wide into the
  // sand. At low speed the turn-radius model below binds instead.
  latLimit: 12,

  // Rivals: three AI cars on the racing line, each a fixed pace behind the
  // player's top speed so POSITION 2/4 means something.
  rivalPace: [0.93, 0.89, 0.85],
  rivalLateral: [-16, 14, -4],
  rivalColors: ['#e8b13c', '#3fa7e8', '#c65a8a'],

  // Fixed timestep: physics always advances in 1/120 s slices, never in
  // wall-clock chunks, so a run is identical on every machine.
  fixedDt: 1 / 120,
  maxFrameSteps: 8,

  // Presentation.
  seed: 20261202,
  countdownSeconds: 3,
};
