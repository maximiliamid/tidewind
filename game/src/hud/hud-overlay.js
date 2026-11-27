// The head-up display drawn on a 2D canvas over the 3D view. Edges hold the information (run card, heading
// tape, speed and altitude tapes, the instrument panel); the centre stays clear except for the flight-path
// marker and the bracket around the next gate.

import { MS_TO_FPM, MS_TO_KNOTS, M_TO_FEET, clamp, formatClock, headingDelta } from '../core/math-utils.js';
import { drawInstrumentPanel } from './instrument-panel.js';
import { COLOURS, FONT, outlinedText, roundedRect } from './hud-style.js';

const COMPASS_LABELS = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

export function createHud(canvas) {
  const g = canvas.getContext('2d');
  let width = 1;
  let height = 1;
  let scale = 1;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = clamp(Math.min(width / 1280, height / 800), 0.72, 1.7);
  }

  function panel(x, y, w, h, fill = COLOURS.panel) {
    roundedRect(g, x, y, w, h, 6 * scale);
    g.fillStyle = fill;
    g.fill();
  }

  /** Mission title, gate progress, clock and par: the top-left run card. */
  function drawRunCard(view) {
    const s = scale;
    const x = 20 * s;
    const y = 18 * s;
    const w = 310 * s;
    const h = 104 * s;
    panel(x, y, w, h);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.title(26 * s);
    g.fillText(view.mission.title.toUpperCase(), x + 14 * s, y + 32 * s);
    g.font = FONT.body(14 * s);
    g.fillText(view.mission.status, x + 14 * s, y + 54 * s);
    const count = view.mission.gateCount;
    const barY = y + 66 * s;
    const barW = w - 28 * s;
    const segment = count > 0 ? barW / count : barW;
    for (let i = 0; i < count; i += 1) {
      g.fillStyle = i < view.mission.gateIndex ? COLOURS.seaGlass : i === view.mission.gateIndex ? COLOURS.orange : 'rgba(169, 182, 191, 0.35)';
      g.fillRect(x + 14 * s + i * segment, barY, segment - 3 * s, 6 * s);
    }
    g.font = FONT.value(20 * s);
    g.fillStyle = COLOURS.chalk;
    g.fillText(formatClock(view.mission.elapsed), x + 14 * s, y + h - 10 * s);
    if (view.mission.par) {
      g.textAlign = 'right';
      g.font = FONT.label(12 * s);
      g.fillStyle = COLOURS.haze;
      g.fillText(`GOLD PAR ${formatClock(view.mission.par)}`, x + w - 14 * s, y + h - 12 * s);
    }
  }

  /** The heading tape across the top, with the next gate's bearing bug in orange. */
  function drawHeadingTape(view) {
    const s = scale;
    const cx = width / 2;
    const y = 16 * s;
    const w = 420 * s;
    const h = 40 * s;
    panel(cx - w / 2, y, w, h);
    const pxPerDeg = 4 * s;
    const heading = view.body.headingDeg;
    g.save();
    g.beginPath();
    g.rect(cx - w / 2 + 2 * s, y, w - 4 * s, h);
    g.clip();
    g.strokeStyle = COLOURS.chalk;
    g.fillStyle = COLOURS.chalk;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const first = Math.ceil((heading - 55) / 5) * 5;
    for (let d = first; d <= heading + 55; d += 5) {
      const x = cx + (d - heading) * pxPerDeg;
      const deg = ((d % 360) + 360) % 360;
      const major = deg % 30 === 0;
      g.lineWidth = major ? 2 * s : 1.2 * s;
      g.beginPath();
      g.moveTo(x, y + h);
      g.lineTo(x, y + h - (major ? 12 : 7) * s);
      g.stroke();
      if (major) {
        g.font = FONT.value(14 * s);
        g.fillText(COMPASS_LABELS[deg] ?? String(deg / 10), x, y + 19 * s);
      }
    }
    if (view.gateBearingDeg !== null) {
      const delta = headingDelta(heading, view.gateBearingDeg);
      const bx = cx + clamp(delta, -50, 50) * pxPerDeg;
      g.fillStyle = COLOURS.orange;
      g.beginPath();
      g.moveTo(bx - 7 * s, y + h);
      g.lineTo(bx + 7 * s, y + h);
      g.lineTo(bx, y + h - 11 * s);
      g.closePath();
      g.fill();
    }
    g.restore();
    // Value box.
    const boxW = 64 * s;
    panel(cx - boxW / 2, y + h - 2 * s, boxW, 28 * s, COLOURS.solid);
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.value(18 * s);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, y + h + 12 * s);
    g.font = FONT.label(11 * s);
    g.fillStyle = COLOURS.haze;
    g.textAlign = 'right';
    g.fillText('HDG', cx - boxW / 2 - 8 * s, y + h + 12 * s);
  }

  /** A vertical tape (speed or altitude) with a bold value box at its middle. */
  function drawTape(cx, cy, value, options) {
    const s = scale;
    const w = 74 * s;
    const h = 220 * s;
    panel(cx - w / 2, cy - h / 2, w, h);
    g.save();
    g.beginPath();
    g.rect(cx - w / 2, cy - h / 2 + 3 * s, w, h - 6 * s);
    g.clip();
    for (const band of options.bands ?? []) {
      const top = cy - (band.to - value) * options.pxPerUnit;
      const bottom = cy - (band.from - value) * options.pxPerUnit;
      g.fillStyle = band.colour;
      const bx = options.side === 'left' ? cx + w / 2 - 6 * s : cx - w / 2;
      g.fillRect(bx, Math.max(top, cy - h), 6 * s, Math.min(bottom, cy + h) - Math.max(top, cy - h));
    }
    g.strokeStyle = COLOURS.chalk;
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.value(13 * s);
    g.textBaseline = 'middle';
    const range = h / 2 / options.pxPerUnit;
    const first = Math.ceil((value - range) / options.tick) * options.tick;
    for (let v = first; v <= value + range; v += options.tick) {
      if (v < options.min) continue;
      const y = cy - (v - value) * options.pxPerUnit;
      const major = Math.round(v) % options.label === 0;
      const tickX = options.side === 'left' ? cx + w / 2 - 8 * s : cx - w / 2 + 8 * s;
      g.lineWidth = major ? 1.8 * s : 1 * s;
      g.beginPath();
      g.moveTo(tickX, y);
      g.lineTo(tickX + (options.side === 'left' ? -1 : 1) * (major ? 10 : 6) * s, y);
      g.stroke();
      if (major) {
        g.textAlign = options.side === 'left' ? 'right' : 'left';
        g.fillText(options.format(v), options.side === 'left' ? tickX - 14 * s : tickX + 14 * s, y);
      }
    }
    g.restore();
    const boxW = 92 * s;
    const boxH = 38 * s;
    const bx = cx - boxW / 2 + (options.side === 'left' ? -6 * s : 6 * s);
    panel(bx, cy - boxH / 2, boxW, boxH, COLOURS.solid);
    roundedRect(g, bx, cy - boxH / 2, boxW, boxH, 6 * s);
    g.strokeStyle = options.alert ? COLOURS.red : 'rgba(242, 239, 230, 0.55)';
    g.lineWidth = 1.5 * s;
    g.stroke();
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.value(24 * s);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(options.format(Math.round(value)), bx + boxW / 2 - 8 * s, cy + 1 * s);
    g.font = FONT.label(10 * s);
    g.fillStyle = COLOURS.haze;
    g.fillText(options.unit, bx + boxW - 12 * s, cy + 10 * s);
    g.font = FONT.label(12 * s);
    outlinedText(g, options.title, cx, cy - h / 2 - 10 * s, COLOURS.chalk, 3.5 * s);
  }

  function drawFlightPathMarker(view) {
    const m = view.flightPath;
    if (!m || !m.visible) return;
    const s = scale;
    g.save();
    g.lineCap = 'round';
    for (const [stroke, lineWidth] of [[COLOURS.outline, 4.5 * s], [COLOURS.chalk, 2 * s]]) {
      g.strokeStyle = stroke;
      g.lineWidth = lineWidth;
      g.beginPath();
      g.arc(m.x, m.y, 8 * s, 0, Math.PI * 2);
      g.moveTo(m.x - 8 * s, m.y);
      g.lineTo(m.x - 20 * s, m.y);
      g.moveTo(m.x + 8 * s, m.y);
      g.lineTo(m.x + 20 * s, m.y);
      g.moveTo(m.x, m.y - 8 * s);
      g.lineTo(m.x, m.y - 15 * s);
      g.stroke();
    }
    g.restore();
  }

  /**
   * The jet's release sight on a Supply Drop: a fall line from the flight-path marker to a pipper where a crate
   * released now would land in still air, and RELEASE once that point is inside the mark's ring.
   */
  function drawDropCue(view) {
    const cue = view.dropCue;
    if (!cue || !cue.onScreen) return;
    const s = scale;
    g.save();
    g.lineCap = 'round';
    for (const [stroke, lineWidth] of [[COLOURS.outline, 4 * s], [cue.onMark ? COLOURS.orange : COLOURS.chalk, 1.6 * s]]) {
      g.strokeStyle = stroke;
      g.lineWidth = lineWidth;
      g.beginPath();
      if (view.flightPath) {
        g.moveTo(view.flightPath.x, view.flightPath.y + 10 * s);
        g.lineTo(cue.x, cue.y - 7 * s);
      }
      g.moveTo(cue.x + 7 * s, cue.y);
      g.arc(cue.x, cue.y, 7 * s, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = cue.onMark ? COLOURS.orange : COLOURS.chalk;
    g.beginPath();
    g.arc(cue.x, cue.y, 1.8 * s, 0, Math.PI * 2);
    g.fill();
    if (cue.onMark) {
      g.font = FONT.value(15 * s);
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      outlinedText(g, 'RELEASE', cue.x, cue.y - 12 * s, COLOURS.orange, 3.5 * s);
    }
    g.restore();
  }

  /** Orange corner brackets around the next gate, or an edge chevron pointing to it when off screen. */
  function drawGateMarker(view) {
    const gate = view.gate;
    if (!gate) return;
    const s = scale;
    g.save();
    g.strokeStyle = COLOURS.orange;
    g.fillStyle = COLOURS.orange;
    g.lineWidth = 3 * s;
    g.lineCap = 'round';
    if (gate.onScreen) {
      const half = clamp(gate.radiusPx, 14 * s, 140 * s);
      const arm = Math.min(14 * s, half * 0.6);
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const cx = gate.x + dx * half;
        const cy = gate.y + dy * half;
        g.beginPath();
        g.moveTo(cx - dx * arm, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy - dy * arm);
        g.stroke();
      }
      g.font = FONT.value(13 * s);
      g.textAlign = 'center';
      g.textBaseline = 'top';
      outlinedText(g, `${gate.label}  ${gate.distanceText}`, gate.x, gate.y + half + 6 * s, COLOURS.chalk, 3.5 * s);
      if (gate.cueText) outlinedText(g, gate.cueText, gate.x, gate.y + half + 24 * s, COLOURS.orange, 3.5 * s);
    } else {
      const margin = 46 * s;
      const ex = clamp(width / 2 + Math.cos(gate.angle) * width, margin, width - margin);
      const ey = clamp(height / 2 + Math.sin(gate.angle) * height, margin + 60 * s, height - margin - 170 * s);
      g.translate(ex, ey);
      g.rotate(gate.angle);
      g.beginPath();
      g.moveTo(16 * s, 0);
      g.lineTo(-8 * s, -13 * s);
      g.lineTo(-2 * s, 0);
      g.lineTo(-8 * s, 13 * s);
      g.closePath();
      g.fill();
      g.rotate(-gate.angle);
      g.font = FONT.value(13 * s);
      g.textAlign = 'center';
      g.textBaseline = 'top';
      outlinedText(g, gate.distanceText, 0, 20 * s, COLOURS.chalk, 3.5 * s);
    }
    g.restore();
  }

  /** Warning chips under the heading tape: slate text on beacon red, words always present. */
  function drawWarnings(view) {
    if (view.warnings.length === 0) return;
    const s = scale;
    g.font = FONT.value(18 * s);
    const widths = view.warnings.map((w) => g.measureText(w).width + 28 * s);
    let x = width / 2 - (widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * 10 * s) / 2;
    const y = 92 * s;
    view.warnings.forEach((text, i) => {
      panel(x, y, widths[i], 32 * s, COLOURS.red);
      g.fillStyle = COLOURS.solid;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x + widths[i] / 2, y + 17 * s);
      x += widths[i] + 10 * s;
    });
  }

  /** The tutorial's current instruction, top centre, below any warning. */
  function drawCoachCard(view) {
    const prompt = view.coach;
    if (!prompt) return;
    const s = scale;
    g.font = FONT.value(19 * s);
    const titleWidth = g.measureText(prompt.title).width;
    g.font = FONT.body(14 * s);
    const hintWidth = g.measureText(prompt.hint).width;
    const w = Math.max(titleWidth, hintWidth) + 40 * s;
    const x = width / 2 - w / 2;
    const y = (view.warnings.length ? 134 : 96) * s;
    panel(x, y, w, 66 * s, 'rgba(19, 33, 44, 0.88)');
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.value(19 * s);
    g.fillText(prompt.title, x + 20 * s, y + 28 * s);
    g.font = FONT.body(14 * s);
    g.fillStyle = COLOURS.haze;
    g.fillText(prompt.hint, x + 20 * s, y + 52 * s);
    g.textAlign = 'right';
    g.font = FONT.label(11 * s);
    g.fillText(`STEP ${prompt.number} OF ${prompt.total}`, x + w - 12 * s, y + 16 * s);
  }

  /** Short messages (gate flown, gate missed, scrape) that fade out. */
  function drawToasts(view) {
    const s = scale;
    let y = height * 0.27;
    for (const toast of view.toasts) {
      const alpha = clamp(Math.min(toast.age / 0.2, (toast.life - toast.age) / 0.6), 0, 1);
      if (alpha <= 0) continue;
      g.globalAlpha = alpha;
      g.font = FONT.value(17 * s);
      const w = g.measureText(toast.text).width + 34 * s;
      panel(width / 2 - w / 2, y, w, 34 * s, COLOURS.solid);
      g.fillStyle = toast.tone === 'done' ? COLOURS.seaGlass : toast.tone === 'warn' ? COLOURS.red : COLOURS.chalk;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(toast.text, width / 2, y + 18 * s);
      g.globalAlpha = 1;
      y += 42 * s;
    }
  }

  function drawWindAndFps(view) {
    const s = scale;
    const w = 150 * s;
    const x = width - w - 20 * s;
    const y = 18 * s;
    panel(x, y, w, 40 * s);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = COLOURS.haze;
    g.font = FONT.label(11 * s);
    g.fillText('WIND', x + 12 * s, y + 20 * s);
    g.fillStyle = COLOURS.chalk;
    g.font = FONT.value(15 * s);
    g.fillText(`${String(Math.round(view.wind.fromDeg)).padStart(3, '0')}° ${Math.round(view.wind.knots)} KT`, x + 52 * s, y + 21 * s);
    // Arrow: where the wind blows, relative to the nose (up = from behind you).
    const rel = ((view.wind.fromDeg + 180 - view.body.headingDeg) * Math.PI) / 180;
    g.save();
    g.translate(x + w - 6 * s, y + 52 * s);
    g.rotate(rel);
    g.strokeStyle = COLOURS.chalk;
    g.lineWidth = 2 * s;
    g.beginPath();
    g.moveTo(0, 7 * s);
    g.lineTo(0, -7 * s);
    g.lineTo(-4 * s, -2 * s);
    g.moveTo(0, -7 * s);
    g.lineTo(4 * s, -2 * s);
    g.stroke();
    g.restore();
    if (view.fps !== null) {
      g.textAlign = 'right';
      g.font = FONT.label(11 * s);
      g.fillStyle = COLOURS.haze;
      g.fillText(`${Math.round(view.fps)} FPS`, x + w - 18 * s, y + 52 * s);
    }
  }

  function drawKeyHint() {
    const s = scale;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = FONT.label(11 * s);
    outlinedText(g, 'P PAUSE   C CAMERA   BACKSPACE RESTART', 20 * s, height - 16 * s, COLOURS.haze, 3 * s);
  }

  return {
    resize,
    clear() {
      g.clearRect(0, 0, width, height);
    },
    /** Draws one frame of the HUD from a plain view object built by the session. */
    draw(view) {
      g.clearRect(0, 0, width, height);
      const body = view.body;
      drawGateMarker(view);
      drawDropCue(view);
      drawFlightPathMarker(view);
      drawRunCard(view);
      drawHeadingTape(view);
      drawWindAndFps(view);
      const knots = body.airspeed * MS_TO_KNOTS;
      const stallKnots = view.stallKnots;
      // The jet's tape spans about twice the knots per pixel, so its faster changes stay readable.
      const fast = view.gauge.max > 300;
      drawTape(width * 0.17, height * 0.44, knots, {
        title: 'SPD',
        unit: 'KT',
        side: 'left',
        tick: fast ? 10 : 5,
        label: fast ? 20 : 10,
        min: 0,
        pxPerUnit: (fast ? 1.75 : 3.3) * scale,
        format: (v) => String(v),
        alert: view.warnings.includes('STALL') || view.warnings.includes('OVERSPEED'),
        bands: [
          { from: 0, to: stallKnots, colour: COLOURS.red },
          { from: view.gauge.never, to: view.gauge.never + 400, colour: COLOURS.red },
        ],
      });
      const feet = body.position.y * M_TO_FEET;
      drawTape(width * 0.83, height * 0.44, feet, {
        title: 'ALT',
        unit: 'FT',
        side: 'right',
        tick: 20,
        label: 100,
        min: -100,
        pxPerUnit: 0.36 * scale,
        format: (v) => Math.round(v).toLocaleString('en-US'),
        alert: view.warnings.includes('PULL UP'),
      });
      const s = scale;
      const vs = Math.round((body.verticalSpeed * MS_TO_FPM) / 10) * 10;
      g.font = FONT.value(14 * s);
      g.textAlign = 'center';
      g.textBaseline = 'top';
      const below = height * 0.44 + 118 * s;
      panel(width * 0.83 - 60 * s, below, 120 * s, view.showAgl ? 46 * s : 26 * s);
      g.fillStyle = COLOURS.chalk;
      g.fillText(`${vs > 0 ? '+' : ''}${vs} FPM`, width * 0.83, below + 6 * s);
      if (view.showAgl) {
        g.fillStyle = COLOURS.haze;
        g.fillText(`AGL ${Math.max(0, Math.round(body.heightAboveGround * M_TO_FEET))} FT`, width * 0.83, below + 26 * s);
      }
      drawInstrumentPanel(g, view, width, height, s);
      drawWarnings(view);
      drawCoachCard(view);
      drawToasts(view);
      drawKeyHint();
    },
  };
}
