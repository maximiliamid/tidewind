// Grades a touchdown from what the aircraft was doing when its main wheels met the ground, and words crash
// causes so the debrief says exactly what happened.

import { MS_TO_FPM } from '../core/math-utils.js';

export const GRADES = Object.freeze([
  { name: 'Greased', maxSink: 0.9, points: 400 },
  { name: 'Smooth', maxSink: 1.6, points: 300 },
  { name: 'Firm', maxSink: 2.6, points: 150 },
  { name: 'Hard', maxSink: 4.2, points: 0 },
]);

/**
 * `facts`: sinkRate (m/s), bankDeg, crabDeg (nose versus runway axis), centrelineOffset (m, + right of the
 * centre line looking along the landing direction), distanceFromThreshold (m), onRunway, speedKnots.
 * Returns { grade, points, fpm, collapsed, notes }.
 */
export function judgeTouchdown(facts, sinkLimits) {
  const fpm = Math.round(facts.sinkRate * MS_TO_FPM);
  // Heavier aircraft are built for firmer arrivals: a profile may give its own four sink-rate limits (m/s).
  const grades = sinkLimits ? GRADES.map((g, i) => ({ ...g, maxSink: sinkLimits[i] ?? g.maxSink })) : GRADES;
  if (facts.sinkRate > grades[grades.length - 1].maxSink) {
    return { grade: 'Collapsed', points: 0, fpm, collapsed: true, notes: [`Sink rate ${fpm} fpm: the gear collapsed`] };
  }
  let index = grades.findIndex((g) => facts.sinkRate <= g.maxSink);
  const notes = [`Sink rate ${fpm} fpm`];
  const bank = Math.abs(facts.bankDeg);
  notes.push(bank < 3 ? 'Wings level' : `Banked ${bank.toFixed(0)} degrees`);
  const crab = Math.abs(facts.crabDeg);
  if (crab > 6) notes.push(`Nose ${crab.toFixed(0)} degrees off the runway line`);
  if (facts.onRunway) {
    const offset = Math.abs(facts.centrelineOffset);
    notes.push(offset < 2 ? 'On the centre line' : `${offset.toFixed(1)} m ${facts.centrelineOffset > 0 ? 'right' : 'left'} of the centre line`);
    notes.push(`${Math.round(facts.distanceFromThreshold)} m past the threshold`);
  } else {
    notes.push('Off the runway');
  }
  if (facts.noseFirst) notes.push('Nose wheel first');
  if (bank > 6 || crab > 8 || !facts.onRunway || facts.noseFirst) index = Math.min(index + 1, grades.length - 1);
  const grade = grades[index];
  return { grade: grade.name, points: grade.points, fpm, collapsed: false, notes };
}

/** One sentence for a crash, from the airframe contact report or a named failure. */
export function describeCrash(report) {
  if (report.cause) return report.cause;
  const surface = report.surfaceName === 'the grass' ? 'the ground' : report.surfaceName;
  if (surface === 'the sea') return `Ditched: ${report.pointLabel.toLowerCase()} hit the sea at ${Math.round(report.speedKnots)} kt.`;
  return `${report.pointLabel} hit ${surface} at ${Math.round(report.speedKnots)} kt.`;
}
