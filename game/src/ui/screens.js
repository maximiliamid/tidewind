// Menus and overlays in the DOM: loading and error states, the mission list, pause, crash and results, plus
// settings and controls. Native buttons and inputs, labelled, keyboard operable, focus kept inside the open
// panel. All text is set with textContent.

import { formatClock } from '../core/math-utils.js';
import { GRAPHICS_PRESETS } from '../render/scene-renderer.js';

/** Small element builder: el('p', { class: 'note' }, 'text', childNode). */
function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function button(label, onClick, { primary = false, key = '' } = {}) {
  return el('button', { type: 'button', class: primary ? 'button button--primary' : 'button', onclick: onClick }, label, key ? el('kbd', {}, key) : null);
}

const KEY_LIST = [
  ['W / S or Up / Down', 'Nose down / nose up'],
  ['A / D or Left / Right', 'Bank left / right'],
  ['Q / E', 'Rudder left / right (steers on the ground)'],
  ['R or Shift / F', 'Throttle up / down'],
  ['Mouse wheel', 'Throttle in steps'],
  ['Hold left mouse button', 'Fly with the mouse as a stick'],
  ['Hold right mouse button', 'Look around'],
  ['X / Z', 'Flaps down / up one notch'],
  ['Space', 'Wheel brakes'],
  ['B', 'Drop a crate (Supply Drop)'],
  ['C', 'Near or far chase camera'],
  ['P or Esc', 'Pause'],
  ['Backspace', 'Restart the run'],
  ['Enter', 'Retry from the last gate after a crash'],
];

export function createScreens(root, actions) {
  let release = null;
  let current = null;

  /** Keeps Tab inside `panel` and focuses its first control (the accessible modal pattern). */
  function tabStops(panel) {
    return [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((node) => {
      if (node.type !== 'radio' || node.checked) return true;
      return !panel.querySelector(`input[type="radio"][name="${node.name}"]:checked`);
    });
  }

  function trapFocus(panel) {
    const initial = tabStops(panel);
    if (initial.length === 0) return () => {};
    const onKeydown = (event) => {
      if (event.key !== 'Tab') return;
      const stops = tabStops(panel);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    panel.addEventListener('keydown', onKeydown);
    initial[0].focus({ preventScroll: true });
    return () => panel.removeEventListener('keydown', onKeydown);
  }

  function show(name, screen, panel) {
    if (release) release();
    root.replaceChildren(screen);
    current = name;
    release = panel ? trapFocus(panel) : null;
  }

  function dialog(name, titleText, ...content) {
    const heading = el('h2', { class: 'screen-title', id: `${name}-title` }, titleText);
    const panel = el('section', { class: 'panel panel--dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${name}-title` }, heading, ...content);
    const layout = name === 'results' || name === 'crash' ? 'screen screen--side' : 'screen screen--centre';
    show(name, el('div', { class: layout }, panel), panel);
  }

  return {
    get current() {
      return current;
    },
    hideAll() {
      if (release) release();
      release = null;
      current = null;
      root.replaceChildren();
    },
    showLoading(text) {
      show('loading', el('div', { class: 'screen screen--centre' }, el('p', { class: 'loading panel', role: 'status' }, text)), null);
    },
    showError(message) {
      dialog('error', 'Tidewind could not start', el('p', { class: 'lede' }, message), el('p', { class: 'note' }, 'Turn on hardware acceleration in your browser settings, then reload the page.'));
    },
    /** The mission list over the live island. `best` maps mission id to the stored best result. */
    showTitle(missions, best, notice) {
      const list = el(
        'ul',
        { class: 'mission-list' },
        missions.map((mission) => {
          const record = best[mission.id];
          const bestLine = record
            ? el('p', { class: 'mission-best' }, `Best: ${formatClock(record.time)}, ${record.medal}, ${record.grade.toLowerCase()} landing, ${record.score} points`)
            : el('p', { class: 'mission-best mission-best--empty' }, 'No landing logged yet. Your best run will show here.');
          const fuel = `Fuel loaded: ${Math.round((mission.fuelLitres / 120) * 100)} % of the tank.`;
          const detail = mission.kind === 'tutorial' ? 'Ten steps, from opening the throttle to braking on the runway.' : mission.kind === 'drops' ? `Two crates, dropped with B. Gold par ${formatClock(mission.par.gold)}. ${fuel}` : `Gold par ${formatClock(mission.par.gold)}. ${fuel}`;
          return el('li', { class: 'mission' }, el('h2', {}, mission.title), button('Take off', () => actions.startMission(mission.id), { primary: mission.kind !== 'tutorial' }), el('p', {}, mission.summary), el('p', { class: 'note' }, detail), bestLine);
        }),
      );
      const column = el(
        'div',
        { class: 'title-column panel' },
        el('header', {}, el('p', { class: 'wordmark', 'aria-hidden': 'true' }, 'TIDEWIND'), el('p', { class: 'wordmark-sub' }, 'Fly the Skerry TW-7 around Calder Isle. Thread the gates, watch your fuel and damage, and land it gently on runway 09.')),
        el('nav', { 'aria-label': 'Missions' }, list, el('div', { class: 'button-row' }, button('Settings', () => actions.openSettings('title')), button('Controls', () => actions.openControls('title')))),
        el('footer', {}, el('p', { class: 'note' }, notice ?? 'Keyboard and mouse. Best runs are saved in this browser only.')),
      );
      show('title', el('div', { class: 'screen screen--title' }, column), column);
    },
    showPause() {
      dialog(
        'pause',
        'Paused',
        el('div', { class: 'button-row' }, button('Resume flight', actions.resume, { primary: true, key: 'Esc' }), button('Restart the run', actions.restart), button('Settings', () => actions.openSettings('pause')), button('Controls', () => actions.openControls('pause')), button('Leave the run', actions.quitToTitle)),
      );
    },
    /** info: { cause, details, checkpointLabel } */
    showCrash(info) {
      dialog(
        'crash',
        'Crashed',
        el('p', { class: 'cause' }, info.cause),
        el('p', { class: 'note' }, info.details),
        el(
          'div',
          { class: 'button-row' },
          info.checkpointLabel ? button(`Retry from ${info.checkpointLabel}`, actions.retryCheckpoint, { primary: true, key: 'Enter' }) : null,
          button('Restart the run', actions.restart, { primary: !info.checkpointLabel, key: 'Backspace' }),
          button('Back to the mission list', actions.quitToTitle),
        ),
      );
    },
    /** info: { title, medal, rows: [[label, value]], improved, nextMission } */
    showResults(info) {
      dialog(
        'results',
        info.title,
        el('p', { class: 'medal' }, info.medal),
        el('dl', { class: 'logbook' }, info.rows.flatMap(([label, value]) => [el('dt', {}, label), el('dd', {}, value)])),
        el('p', { class: 'note' }, info.improved ? 'New best for this mission, saved in this browser.' : 'Your saved best is still the higher score.'),
        el(
          'div',
          { class: 'button-row' },
          info.nextMission ? button(`Next: ${info.nextMission.title}`, () => actions.startMission(info.nextMission.id), { primary: true }) : null,
          button('Fly it again', actions.restart, { primary: !info.nextMission }),
          button('Back to the mission list', actions.quitToTitle),
        ),
      );
    },
    showSettings(settings, onChange, onClose) {
      const presetChoices = el(
        'div',
        { class: 'choice-row' },
        Object.entries(GRAPHICS_PRESETS).map(([key, preset]) =>
          el('label', {}, el('input', { type: 'radio', name: 'graphics', value: key, checked: settings.graphics === key, onchange: () => onChange({ graphics: key }) }), preset.label),
        ),
      );
      const toggle = (key, label, help) =>
        el('label', { class: 'toggle' }, el('input', { type: 'checkbox', checked: settings[key], onchange: (event) => onChange({ [key]: event.target.checked }) }), el('span', {}, label, help ? el('small', {}, help) : null));
      const sensitivity = el('input', { type: 'range', id: 'mouse-sensitivity', min: '0.5', max: '2', step: '0.1', value: String(settings.mouseSensitivity), oninput: (event) => onChange({ mouseSensitivity: Number(event.target.value) }) });
      dialog(
        'settings',
        'Settings',
        el(
          'form',
          { class: 'settings-form', onsubmit: (event) => event.preventDefault() },
          el('fieldset', {}, el('legend', {}, 'Graphics quality'), presetChoices, el('p', { class: 'note' }, 'Lower settings reduce shadows, draw distance and resolution for a steadier frame rate.')),
          toggle('assist', 'Flight assist', 'Holds your flight path when the stick is centred and softens stalls.'),
          toggle('invertPitch', 'Invert pitch', 'Swaps W and S, and mouse up and down.'),
          toggle('reduceMotion', 'Reduce motion', 'Stops camera shake and the slow camera drift on menus.'),
          toggle('showFps', 'Show frame rate'),
          el('div', {}, el('label', { for: 'mouse-sensitivity' }, 'Mouse stick sensitivity'), sensitivity),
          el('div', {}, el('label', { for: 'sound-volume' }, 'Sound volume'), el('input', { type: 'range', id: 'sound-volume', min: '0', max: '1', step: '0.05', value: String(settings.volume), oninput: (event) => onChange({ volume: Number(event.target.value) }) })),
        ),
        el('div', { class: 'button-row' }, button('Done', onClose, { primary: true })),
      );
    },
    showControls(onClose) {
      dialog('controls', 'Controls', el('dl', { class: 'keys' }, KEY_LIST.flatMap(([keys, what]) => [el('dt', {}, keys), el('dd', {}, what)])), el('div', { class: 'button-row' }, button('Done', onClose, { primary: true })));
    },
  };
}
