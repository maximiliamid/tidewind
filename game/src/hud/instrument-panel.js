// The lit instrument panel at the bottom of the HUD: airspeed, attitude, altimeter and heading gauges with
// dark faces, chalk markings and warm-glowing needles, plus throttle, flaps, fuel and damage readouts.

import { DEG, MS_TO_KNOTS, M_TO_FEET, clamp } from '../core/math-utils.js';
import { COLOURS, FONT, roundedRect } from './hud-style.js';

function face(g, x, y, r) {
  const gradient = g.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
  gradient.addColorStop(0, '#1d2f3d');
  gradient.addColorStop(1, '#0c151c');
  g.fillStyle = gradient;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = Math.max(2, r * 0.07);
  g.strokeStyle = '#2d3a45';
  g.stroke();
}

function needle(g, x, y, angle, length, width, colour = COLOURS.chalk) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.shadowColor = 'rgba(255, 214, 160, 0.75)';
  g.shadowBlur = width * 3;
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(-width, 0);
  g.lineTo(0, -length);
  g.lineTo(width, 0);
  g.lineTo(0, width * 2.2);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#2d3a45';
  g.beginPath();
  g.arc(x, y, width * 1.4, 0, Math.PI * 2);
  g.fill();
}

function caption(g, text, x, y, size) {
  g.fillStyle = COLOURS.haze;
  g.font = FONT.label(size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

/**
 * Airspeed indicator over 300 degrees with flap, normal and caution arcs and the never-exceed line. `gauge` is
 * the aircraft's range: { min, max, step, flap: [a, b], normal, caution, never } in knots.
 */
function drawAirspeed(g, x, y, r, knots, s, gauge) {
  face(g, x, y, r);
  const span = gauge.max - gauge.min;
  const angleFor = (kt) => (-150 + ((clamp(kt, gauge.min, gauge.max + span / 30) - gauge.min) / span) * 300) * DEG;
  const arc = (from, to, colour, inset, width) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, r - inset, angleFor(from) - Math.PI / 2, angleFor(to) - Math.PI / 2);
    g.stroke();
  };
  arc(gauge.flap[0], gauge.flap[1], COLOURS.chalk, r * 0.2, r * 0.05);
  arc(gauge.normal[0], gauge.normal[1], '#5fbf7a', r * 0.12, r * 0.07);
  arc(gauge.caution[0], gauge.caution[1], '#e8c15a', r * 0.12, r * 0.07);
  g.strokeStyle = COLOURS.red;
  g.lineWidth = r * 0.04;
  const red = angleFor(gauge.never) - Math.PI / 2;
  g.beginPath();
  g.moveTo(x + Math.cos(red) * r * 0.7, y + Math.sin(red) * r * 0.7);
  g.lineTo(x + Math.cos(red) * r * 0.95, y + Math.sin(red) * r * 0.95);
  g.stroke();
  g.fillStyle = COLOURS.chalk;
  g.font = FONT.value(r * 0.17);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let kt = Math.ceil(gauge.min / gauge.step) * gauge.step; kt <= gauge.max; kt += gauge.step) {
    const a = angleFor(kt) - Math.PI / 2;
    g.fillText(String(kt), x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58);
  }
  caption(g, 'KNOTS', x, y + r * 0.42, r * 0.13);
  needle(g, x, y, angleFor(knots), r * 0.86, r * 0.055);
}

/** Attitude indicator: sky and ground that tilt and slide with bank and pitch, a pitch ladder and bank scale. */
function drawAttitude(g, x, y, r, pitchDeg, bankDeg) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.clip();
  g.translate(x, y);
  g.rotate(-bankDeg * DEG);
  const pxPerDeg = r / 32;
  const shift = clamp(pitchDeg, -40, 40) * pxPerDeg;
  g.fillStyle = '#3f6f97';
  g.fillRect(-r * 2, -r * 2 + shift, r * 4, r * 2);
  g.fillStyle = '#7b5434';
  g.fillRect(-r * 2, shift, r * 4, r * 2);
  g.strokeStyle = COLOURS.chalk;
  g.lineWidth = Math.max(1.5, r * 0.025);
  g.beginPath();
  g.moveTo(-r * 2, shift);
  g.lineTo(r * 2, shift);
  for (const step of [-20, -10, 10, 20]) {
    const w = Math.abs(step) === 10 ? r * 0.28 : r * 0.42;
    g.moveTo(-w / 2, shift - step * pxPerDeg);
    g.lineTo(w / 2, shift - step * pxPerDeg);
  }
  g.stroke();
  g.restore();
  g.lineWidth = Math.max(2, r * 0.07);
  g.strokeStyle = '#2d3a45';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  // Bank scale and pointer.
  g.strokeStyle = COLOURS.chalk;
  g.lineWidth = Math.max(1.2, r * 0.02);
  for (const mark of [-60, -30, -20, -10, 10, 20, 30, 60]) {
    const a = (mark - 90) * DEG;
    const inner = Math.abs(mark) % 30 === 0 ? 0.8 : 0.86;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * inner, y + Math.sin(a) * r * inner);
    g.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
    g.stroke();
  }
  g.save();
  g.translate(x, y);
  g.rotate(-bankDeg * DEG);
  g.fillStyle = COLOURS.chalk;
  g.beginPath();
  g.moveTo(0, -r * 0.94);
  g.lineTo(-r * 0.06, -r * 0.8);
  g.lineTo(r * 0.06, -r * 0.8);
  g.closePath();
  g.fill();
  g.restore();
  // The fixed miniature aircraft.
  g.save();
  g.shadowColor = 'rgba(255, 214, 160, 0.7)';
  g.shadowBlur = r * 0.12;
  g.strokeStyle = COLOURS.chalk;
  g.lineWidth = Math.max(2.5, r * 0.06);
  g.beginPath();
  g.moveTo(x - r * 0.5, y);
  g.lineTo(x - r * 0.16, y);
  g.lineTo(x - r * 0.08, y + r * 0.08);
  g.moveTo(x + r * 0.5, y);
  g.lineTo(x + r * 0.16, y);
  g.lineTo(x + r * 0.08, y + r * 0.08);
  g.stroke();
  g.fillStyle = COLOURS.chalk;
  g.beginPath();
  g.arc(x, y, r * 0.045, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Altimeter: hundreds needle (long) and thousands needle (short) over a 0-9 dial. */
function drawAltimeter(g, x, y, r, feet) {
  face(g, x, y, r);
  g.fillStyle = COLOURS.chalk;
  g.font = FONT.value(r * 0.2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let n = 0; n < 10; n += 1) {
    const a = (n / 10) * Math.PI * 2 - Math.PI / 2;
    g.fillText(String(n), x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68);
  }
  g.strokeStyle = COLOURS.chalk;
  for (let n = 0; n < 50; n += 1) {
    const a = (n / 50) * Math.PI * 2 - Math.PI / 2;
    const inner = n % 5 === 0 ? 0.82 : 0.88;
    g.lineWidth = n % 5 === 0 ? r * 0.035 : r * 0.018;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * inner, y + Math.sin(a) * r * inner);
    g.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
    g.stroke();
  }
  caption(g, 'ALT FT', x, y + r * 0.36, r * 0.13);
  const ft = Math.max(0, feet);
  needle(g, x, y, ((ft % 10000) / 10000) * Math.PI * 2, r * 0.5, r * 0.075);
  needle(g, x, y, ((ft % 1000) / 1000) * Math.PI * 2, r * 0.86, r * 0.05);
}

/** Heading indicator: a compass card that turns under a fixed lubber line, with the next gate's bearing bug. */
function drawHeading(g, x, y, r, headingDeg, bugDeg) {
  face(g, x, y, r);
  g.save();
  g.translate(x, y);
  g.rotate(-headingDeg * DEG);
  g.strokeStyle = COLOURS.chalk;
  g.fillStyle = COLOURS.chalk;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 10) {
    g.save();
    g.rotate(d * DEG);
    g.lineWidth = d % 30 === 0 ? r * 0.035 : r * 0.018;
    g.beginPath();
    g.moveTo(0, -r * 0.94);
    g.lineTo(0, d % 30 === 0 ? -r * 0.8 : -r * 0.87);
    g.stroke();
    if (d % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10);
      g.font = label.length === 1 && isNaN(Number(label)) ? FONT.value(r * 0.2) : FONT.value(r * 0.15);
      g.fillText(label, 0, -r * 0.64);
    }
    g.restore();
  }
  if (bugDeg !== null) {
    g.save();
    g.rotate(bugDeg * DEG);
    g.fillStyle = COLOURS.orange;
    g.beginPath();
    g.moveTo(-r * 0.09, -r * 0.96);
    g.lineTo(r * 0.09, -r * 0.96);
    g.lineTo(0, -r * 0.8);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.restore();
  g.save();
  g.shadowColor = 'rgba(255, 214, 160, 0.7)';
  g.shadowBlur = r * 0.1;
  g.fillStyle = COLOURS.chalk;
  g.beginPath();
  g.moveTo(x, y - r * 0.5);
  g.lineTo(x - r * 0.12, y + r * 0.2);
  g.lineTo(x, y + r * 0.1);
  g.lineTo(x + r * 0.12, y + r * 0.2);
  g.closePath();
  g.fill();
  g.restore();
}

/** A labelled vertical bar (throttle, fuel, damage). */
function meter(g, x, y, w, h, fraction, label, value, colour, s) {
  roundedRect(g, x, y, w, h, 3 * s);
  g.fillStyle = '#0c151c';
  g.fill();
  const fill = clamp(fraction, 0, 1) * (h - 4 * s);
  g.fillStyle = colour;
  g.fillRect(x + 2 * s, y + h - 2 * s - fill, w - 4 * s, fill);
  g.fillStyle = COLOURS.haze;
  g.font = FONT.label(10.5 * s);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(label, x + w / 2, y - 6 * s);
  g.fillStyle = COLOURS.chalk;
  g.font = FONT.value(12.5 * s);
  g.textBaseline = 'top';
  g.fillText(value, x + w / 2, y + h + 5 * s);
}

/** Draws the whole panel centred at the bottom of the screen; returns its top edge (y). */
export function drawInstrumentPanel(g, view, width, height, s) {
  const { body, systems, controls, spec } = view;
  const r = 46 * s;
  const gap = 14 * s;
  const column = 168 * s;
  const panelWidth = r * 8 + gap * 5 + column;
  const panelHeight = r * 2 + 40 * s;
  const left = (width - panelWidth) / 2;
  const top = height - panelHeight - 12 * s;
  roundedRect(g, left, top, panelWidth, panelHeight, 6 * s);
  g.fillStyle = COLOURS.panel;
  g.fill();
  const cy = top + 14 * s + r;
  let cx = left + gap + r;
  drawAirspeed(g, cx, cy, r, body.airspeed * MS_TO_KNOTS, s, view.gauge);
  cx += r * 2 + gap;
  drawAttitude(g, cx, cy, r, body.pitchDeg, body.bankDeg);
  cx += r * 2 + gap;
  drawAltimeter(g, cx, cy, r, body.position.y * M_TO_FEET);
  cx += r * 2 + gap;
  drawHeading(g, cx, cy, r, body.headingDeg, view.gateBearingDeg);
  const mx = cx + r + gap * 1.2;
  const mh = r * 1.5;
  const my = cy - mh / 2 + 4 * s;
  const mw = 26 * s;
  const fuel = systems.fuelLitres / spec.fuelCapacityLitres;
  const damage = Math.max(systems.airframeDamage, systems.engineDamage, systems.gearDamage);
  // While the afterburner is lit the throttle meter turns signal orange and reads AB instead of a percentage.
  const reheat = (systems.reheat ?? 0) > 0.3;
  meter(g, mx, my, mw, mh, controls.throttle, 'THR', reheat ? 'AB' : `${Math.round(controls.throttle * 100)}`, reheat ? COLOURS.orange : COLOURS.chalk, s);
  meter(g, mx + mw + 14 * s, my, mw, mh, fuel, 'FUEL', `${Math.round(fuel * 100)}%`, fuel < 0.12 ? COLOURS.red : COLOURS.seaGlass, s);
  meter(g, mx + (mw + 14 * s) * 2, my, mw, mh, damage, 'DMG', `${Math.round(damage * 100)}%`, damage > 0.5 ? COLOURS.red : COLOURS.haze, s);
  const flapsLabel = ['UP', 'HALF', 'FULL'][controls.flapNotch];
  meter(g, mx + (mw + 14 * s) * 3, my, mw, mh, controls.flaps, 'FLAP', flapsLabel, COLOURS.chalk, s);
  return top;
}
