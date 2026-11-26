// One sortie of a mission: the clock, gate progress, the touchdown and the full stop that completes it, and
// the score. It reports what happened as events for the HUD (gate flown, gate missed, touchdown, go-around).

import { CALDER_FIELD } from '../world/island-layout.js';
import { isOnRunway } from '../world/island-terrain.js';
import { gateCrossing } from './gate-course.js';
import { judgeTouchdown } from './touchdown-judge.js';

export function createMissionRun(mission, frames) {
  return {
    mission,
    frames,
    phase: 'ready',
    nextGate: 0,
    elapsed: 0,
    started: false,
    airborneFor: 0,
    touchdown: null,
    lastTouchdown: null,
    drops: [],
    result: null,
  };
}

/** Gates still to fly, and whether the run is now about landing. */
export const isLandingPhase = (run) => run.phase === 'landing' || run.phase === 'rolling';

/** The facts of a touchdown on Calder Field, for either runway direction. */
function touchdownFacts(body) {
  const f = CALDER_FIELD;
  const landingEast = Math.abs(((body.headingDeg - 90 + 540) % 360) - 180) <= 90;
  const runwayHeading = landingEast ? 90 : 270;
  const crab = ((body.headingDeg - runwayHeading + 540) % 360) - 180;
  const offset = (body.position.z - f.centerZ) * (landingEast ? 1 : -1);
  const threshold = landingEast ? f.centerX - f.length / 2 : f.centerX + f.length / 2;
  return {
    sinkRate: Math.max(body.gear.maxSinkRate, -body.verticalSpeed),
    bankDeg: body.bankDeg,
    crabDeg: crab,
    centrelineOffset: offset,
    distanceFromThreshold: Math.abs(body.position.x - threshold),
    onRunway: isOnRunway(body.position.x, body.position.z),
    speedKnots: body.airspeed * 1.943844,
    runway: landingEast ? '09' : '27',
  };
}

/** Whether a point is on Calder Field: the runway plus its grass margins. */
export function isOnAirfield(x, z) {
  const f = CALDER_FIELD;
  return Math.abs(x - f.centerX) <= f.length / 2 + 60 && Math.abs(z - f.centerZ) <= f.width / 2 + 60;
}

/** Advances the run by one physics step. `from` is the position before the step. */
export function updateMissionRun(run, body, from, dt, events) {
  if (run.phase === 'complete' || run.phase === 'failed') return;
  if (!run.started && body.groundSpeed > 1.5) {
    run.started = true;
    if (run.phase === 'ready') run.phase = 'flying';
  }
  if (run.started) run.elapsed += dt;

  if (run.mission.kind !== 'drops' && run.nextGate < run.frames.length) {
    const frame = run.frames[run.nextGate];
    const verdict = gateCrossing(frame, from, body.position);
    if (verdict === 'passed') {
      events.push({ kind: 'gate', index: run.nextGate, label: frame.label, time: run.elapsed });
      run.nextGate += 1;
      if (run.nextGate === run.frames.length) {
        run.phase = 'landing';
        events.push({ kind: 'land-now' });
      }
    } else if (verdict === 'missed') {
      events.push({ kind: 'missed', index: run.nextGate, label: frame.label });
    }
  }

  const airborne = body.gear.wheelsOnGround === 0;
  if (airborne && run.phase === 'rolling' && body.heightAboveGround > 4) {
    run.phase = 'landing';
    run.touchdown = null;
    events.push({ kind: 'go-around' });
  }
  // Touchdowns are judged when the main wheels meet the ground, so a nose-wheel-first arrival still counts.
  if (body.gear.mainOnGround === 0) {
    run.airborneFor += dt;
    if (body.gear.wheelsOnGround > 0 && run.airborneFor > 1.5) run.noseFirst = true;
  } else {
    if (run.airborneFor > 1.5) {
      const facts = touchdownFacts(body);
      facts.noseFirst = run.noseFirst === true;
      const verdict = judgeTouchdown(facts);
      run.lastTouchdown = { facts, verdict };
      events.push({ kind: 'touchdown', facts, verdict });
      if (run.phase === 'landing' && isOnAirfield(body.position.x, body.position.z)) {
        run.touchdown = run.lastTouchdown;
        run.phase = 'rolling';
      }
    }
    run.airborneFor = 0;
    run.noseFirst = false;
  }

  if (run.phase === 'rolling' && body.groundSpeed < 1.2 && isOnAirfield(body.position.x, body.position.z)) {
    run.phase = 'complete';
    events.push({ kind: 'complete' });
  }
}

/** Records a landed crate for the current drop and moves on; all crates down means it is time to land. */
export function recordDrop(run, distance, rating, events) {
  const frame = run.frames[run.nextGate];
  run.drops.push({ label: frame.label, distance, points: rating.points, verdict: rating.verdict });
  run.nextGate += 1;
  if (run.nextGate === run.frames.length) {
    run.phase = 'landing';
    events.push({ kind: 'land-now' });
  }
}

/** The score for a completed run: real, measured parts only. */
export function scoreRun(run, fuelLeftFraction, damage) {
  const par = run.mission.par;
  const grade = run.touchdown ? run.touchdown.verdict.grade : 'None';
  const timeBonus = par ? Math.max(0, Math.round((par.bronze - run.elapsed) * 6)) : 0;
  const landingPoints = run.touchdown ? run.touchdown.verdict.points : 0;
  const fuelPoints = Math.round(fuelLeftFraction * 200);
  const damagePenalty = Math.round(damage * 400);
  const dropPoints = run.drops.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, 1000 + timeBonus + landingPoints + fuelPoints + dropPoints - damagePenalty);
  let medal = 'Completed';
  if (par) {
    const softLanding = grade === 'Greased' || grade === 'Smooth';
    const worstDrop = run.drops.reduce((worst, d) => Math.max(worst, d.distance), 0);
    const dropsForGold = run.mission.kind !== 'drops' || worstDrop < 30;
    const dropsForSilver = run.mission.kind !== 'drops' || worstDrop < 80;
    if (run.elapsed <= par.gold && softLanding && damage < 0.15 && dropsForGold) medal = 'Gold';
    else if (run.elapsed <= par.silver && grade !== 'Hard' && damage < 0.4 && dropsForSilver) medal = 'Silver';
    else medal = 'Bronze';
  }
  return { score, timeBonus, landingPoints, fuelPoints, dropPoints, damagePenalty, medal, grade, elapsed: run.elapsed, fuelLeftFraction, damage };
}
