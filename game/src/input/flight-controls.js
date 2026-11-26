// Keyboard and mouse to control positions. Keys ramp the stick in smoothly (so a tap is a nudge and a hold
// is a firm input) and let it spring back faster; holding the left mouse button turns the mouse into a
// stick; the wheel and R/F set the throttle; X/Z step the flaps; Space brakes. Menu keys raise actions.

import { clamp } from '../core/math-utils.js';

const ACTION_KEYS = {
  KeyP: 'pause',
  Escape: 'pause',
  Backspace: 'restart',
  Enter: 'confirm',
  KeyC: 'camera',
  KeyH: 'help',
  KeyB: 'drop',
};

/** Moves `current` toward `target`: quickly when returning toward centre, more gently when deflecting. */
function slew(current, target, deflectRate, returnRate, dt) {
  const rate = Math.abs(target) < Math.abs(current) || Math.sign(target) !== Math.sign(current) ? returnRate : deflectRate;
  const step = rate * dt;
  return current + clamp(target - current, -step, step);
}

export function createFlightControls(surface, settings, onAction) {
  const held = new Set();
  const controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, flapNotch: 0, brake: 0, assist: true };
  const mouse = { stick: false, look: false, x: 0, y: 0, lookYaw: 0, lookPitch: 0 };
  let enabled = false;

  window.addEventListener('keydown', (event) => {
    const action = ACTION_KEYS[event.code];
    if (action && !event.repeat) {
      if (action === 'confirm' && document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      if (onAction(action, event)) event.preventDefault();
      return;
    }
    if (!enabled) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    if (!event.repeat && event.code === 'KeyX') controls.flapNotch = Math.min(2, controls.flapNotch + 1);
    if (!event.repeat && event.code === 'KeyZ') controls.flapNotch = Math.max(0, controls.flapNotch - 1);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  surface.addEventListener('contextmenu', (event) => event.preventDefault());
  surface.addEventListener('pointerdown', (event) => {
    if (!enabled) return;
    if (event.button === 0) mouse.stick = true;
    if (event.button === 2) mouse.look = true;
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointerup', (event) => {
    if (event.button === 0) mouse.stick = false;
    if (event.button === 2) mouse.look = false;
  });
  surface.addEventListener('pointermove', (event) => {
    const sensitivity = 0.0045 * settings.mouseSensitivity;
    if (mouse.stick) {
      mouse.x = clamp(mouse.x + event.movementX * sensitivity, -1, 1);
      mouse.y = clamp(mouse.y + event.movementY * sensitivity, -1, 1);
    }
    if (mouse.look) {
      mouse.lookYaw = clamp(mouse.lookYaw - event.movementX * 0.006, -Math.PI, Math.PI);
      mouse.lookPitch = clamp(mouse.lookPitch + event.movementY * 0.004, -0.6, 0.9);
    }
  });
  surface.addEventListener(
    'wheel',
    (event) => {
      if (!enabled) return;
      event.preventDefault();
      controls.throttle = clamp(controls.throttle - Math.sign(event.deltaY) * 0.05, 0, 1);
    },
    { passive: false },
  );

  const down = (...codes) => codes.some((code) => held.has(code));

  return {
    controls,
    mouse,
    setEnabled(value) {
      enabled = value;
      if (!value) {
        held.clear();
        mouse.stick = mouse.look = false;
      }
    },
    /** Resets the stick, throttle and flaps for a new sortie. */
    reset(throttle = 0) {
      Object.assign(controls, { pitch: 0, roll: 0, yaw: 0, throttle, flaps: 0, flapNotch: 0, brake: 0 });
      mouse.x = mouse.y = mouse.lookYaw = mouse.lookPitch = 0;
    },
    /** Advances the smoothed control positions by `dt` seconds. */
    update(dt) {
      controls.assist = settings.assist;
      const invert = settings.invertPitch ? -1 : 1;
      let pitchTarget = ((down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0)) * invert;
      let rollTarget = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
      const yawTarget = (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0);
      if (mouse.stick) {
        pitchTarget = clamp(pitchTarget + mouse.y * invert, -1, 1);
        rollTarget = clamp(rollTarget + mouse.x, -1, 1);
      } else {
        mouse.x -= mouse.x * Math.min(1, dt * 5);
        mouse.y -= mouse.y * Math.min(1, dt * 5);
      }
      if (!mouse.look) {
        mouse.lookYaw -= mouse.lookYaw * Math.min(1, dt * 3);
        mouse.lookPitch -= mouse.lookPitch * Math.min(1, dt * 3);
      }
      controls.pitch = slew(controls.pitch, pitchTarget, 2.6, 5, dt);
      controls.roll = slew(controls.roll, rollTarget, 3.4, 6, dt);
      controls.yaw = slew(controls.yaw, yawTarget, 3, 5, dt);
      if (enabled && down('KeyR', 'ShiftLeft', 'ShiftRight')) controls.throttle = clamp(controls.throttle + dt * 0.6, 0, 1);
      if (enabled && down('KeyF')) controls.throttle = clamp(controls.throttle - dt * 0.6, 0, 1);
      controls.brake = slew(controls.brake, enabled && down('Space') ? 1 : 0, 4, 6, dt);
      const flapTarget = controls.flapNotch / 2;
      controls.flaps += clamp(flapTarget - controls.flaps, -dt * 0.45, dt * 0.45);
    },
  };
}
