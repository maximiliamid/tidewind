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

/** Turns CREDITS.txt into nodes: "== Group" lines become headings, unindented lines entries, indented lines details. */
function creditNodes(text) {
  const nodes = [];
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  nodes.push(el('p', { class: 'note' }, lines[1] ?? ''));
  let detail = null;
  for (const line of lines.slice(2)) {
    const text = line.trim();
    if (!text) {
      detail = null;
      continue;
    }
    if (line.startsWith('== ')) {
      nodes.push(el('h3', { class: 'credits-group' }, line.slice(3)));
      detail = null;
    } else if (!/^\s/.test(line)) {
      nodes.push(el('p', { class: 'credits-entry' }, text));
      detail = null;
    } else if (detail && !/^[A-Z][A-Za-z ]+:/.test(text)) {
      // A wrapped continuation of the detail above it.
      detail.textContent += ` ${text}`;
    } else {
      detail = el('p', { class: 'credits-line' }, text);
      nodes.push(detail);
    }
  }
  return nodes;
}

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
    /**
     * The mission list over the live island, for the selected aircraft. `best` maps a result key (from
     * `resultKey(mission)`) to the stored best result; `aircraft` is { label, spec } of the aircraft flown.
     */
    showTitle(missions, best, notice, aircraft, resultKey) {
      const list = el(
        'ul',
        { class: 'mission-list' },
        missions.map((mission) => {
          const record = best[resultKey(mission)];
          const bestLine = record
            ? el('p', { class: 'mission-best' }, `Best: ${formatClock(record.time)}, ${record.medal}, ${record.grade.toLowerCase()} landing, ${record.score} points`)
            : el('p', { class: 'mission-best mission-best--empty' }, 'No landing logged yet. Your best run will show here.');
          const fuel = `Fuel loaded: ${Math.round((mission.fuelLitres / aircraft.spec.fuelCapacityLitres) * 100)} % of the tank.`;
          const detail = mission.kind === 'tutorial' ? 'Ten steps, from opening the throttle to braking on the runway.' : mission.kind === 'drops' ? `Two crates, dropped with B. Gold par ${formatClock(mission.par.gold)}. ${fuel}` : `Gold par ${formatClock(mission.par.gold)}. ${fuel}`;
          return el('li', { class: 'mission' }, el('h2', {}, mission.title), button('Take off', () => actions.startMission(mission.id), { primary: mission.kind !== 'tutorial' }), el('p', {}, mission.summary), el('p', { class: 'note' }, detail), bestLine);
        }),
      );
      const column = el(
        'div',
        { class: 'title-column panel' },
        el('header', {}, el('p', { class: 'wordmark', 'aria-hidden': 'true' }, 'TIDEWIND'), el('p', { class: 'wordmark-sub' }, `Fly the ${aircraft.label} around Calder Isle. Thread the gates, watch your fuel and damage, and land it gently at Calder Field.`)),
        el('nav', { 'aria-label': 'Missions' }, list, el('div', { class: 'button-row' }, button('Settings', () => actions.openSettings('title')), button('Controls', () => actions.openControls('title')), button('Credits', () => actions.openCredits('title')))),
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
    /** `aircraft` lists the flyable aircraft: [{ id, label, blurb }]; the choice applies from the next take-off. */
    showSettings(settings, onChange, onClose, aircraft = []) {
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
          aircraft.length > 1
            ? el(
                'fieldset',
                {},
                el('legend', {}, 'Aircraft'),
                el('div', { class: 'choice-column' }, aircraft.map((a) => el('label', {}, el('input', { type: 'radio', name: 'aircraft', value: a.id, checked: settings.aircraft === a.id, onchange: () => onChange({ aircraft: a.id }) }), el('span', {}, a.label, el('small', {}, a.blurb))))),
                el('p', { class: 'note' }, 'Applies from the next take-off. Each aircraft keeps its own best results.'),
              )
            : null,
          el('fieldset', {}, el('legend', {}, 'Graphics quality'), presetChoices, el('p', { class: 'note' }, 'Lower settings reduce shadows, reflections, draw distance and resolution for a steadier frame rate.')),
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
    /** The asset and code credits, read from assets/CREDITS.txt (the same list as the README's). */
    showCredits(onClose) {
      const body = el('div', { class: 'credits', tabindex: '0', role: 'region', 'aria-label': 'Credits and licences' }, el('p', { class: 'note', role: 'status' }, 'Loading the credits'));
      dialog('credits', 'Credits and licences', body, el('div', { class: 'button-row' }, button('Done', onClose, { primary: true })));
      fetch('./assets/CREDITS.txt')
        .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
        .then((text) => {
          if (current === 'credits') body.replaceChildren(...creditNodes(text));
        })
        .catch(() => {
          if (current === 'credits') body.replaceChildren(el('p', { class: 'note', role: 'alert' }, 'The credits file could not be loaded. The same list is in the README and in game/assets/CREDITS.txt.'));
        });
    },
    /** `afterburner`: a jet is flyable, so the throttle line also says how its afterburner lights. */
    showControls(onClose, { afterburner = false } = {}) {
      const rows = KEY_LIST.map(([keys, what]) => (afterburner && keys === 'R or Shift / F' ? [keys, `${what} (MiG-23: past 93 % the afterburner lights)`] : [keys, what]));
      dialog('controls', 'Controls', el('dl', { class: 'keys' }, rows.flatMap(([keys, what]) => [el('dt', {}, keys), el('dd', {}, what)])), el('div', { class: 'button-row' }, button('Done', onClose, { primary: true })));
    },
  };
}
