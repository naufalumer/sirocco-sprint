// Sirocco Sprint — input.js
// Keyboard state, kept as a plain object the physics reads every fixed
// step. Keys are tracked by code (not key) so WASD and arrows are the same
// thing. Edge-triggered actions (restart, pause, mute, menu confirm) are
// exposed as one-shot flags the main loop consumes.

export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    handbrake: false,
    restartPressed: false,
    pausePressed: false,
    mutePressed: false,
    confirmPressed: false,
  };
}

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
};

export function attachInput(input, target) {
  const down = (event) => {
    if (event.repeat) {
      if (KEYMAP[event.code] || event.code === 'Space') event.preventDefault();
      return;
    }
    const field = KEYMAP[event.code];
    if (field) {
      input[field] = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyR') input.restartPressed = true;
    if (event.code === 'KeyP') input.pausePressed = true;
    if (event.code === 'KeyM') input.mutePressed = true;
    if (event.code === 'Enter') input.confirmPressed = true;
    if (event.code === 'Space') event.preventDefault();
  };
  const up = (event) => {
    const field = KEYMAP[event.code];
    if (field) input[field] = false;
  };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = input.handbrake = false;
  });
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
  };
}

// The menu buttons are clickable with the mouse; this wires a canvas click
// to the same confirm flag the keyboard uses.
export function attachClick(input, canvas, hitTest) {
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    if (hitTest(x, y)) input.confirmPressed = true;
  });
}
