// The game's states and what moves between them: the mission list, flying, paused, crashed and landed.
// Each frame it steps the simulation at a fixed rate, runs the mission and tutorial, turns events into
// feedback (toasts, particles, camera shake) and builds the HUD's view.

import * as THREE from 'three';
import { MS_TO_KNOTS, clamp, compassHeading, formatClock } from '../core/math-utils.js';
import { copyQuat, copyVec } from '../core/vector-math.js';
import { aircraftById } from '../flight/aircraft-profiles.js';
import { checkAirframeContacts, createContactReport } from '../flight/airframe-contacts.js';
import { addDamage, createAircraftSystems, overallDamage, stepSystems } from '../flight/aircraft-systems.js';
import { createFlightBody, placeOnGround, stepFlight } from '../flight/flight-dynamics.js';
import { createGateCourse, disposeObject } from '../mission/gate-course.js';
import { MISSIONS, RUNWAY_09_START, missionById, missionForLayout } from '../mission/mission-catalog.js';
import { createMissionRun, recordDrop, scoreRun, updateMissionRun } from '../mission/mission-run.js';
import { createSupplyDrops, rateDrop } from '../mission/supply-drops.js';
import { describeCrash } from '../mission/touchdown-judge.js';
import { createTutorialCoach, currentPrompt, updateTutorialCoach } from '../mission/tutorial-coach.js';
import { loadBestResults, recordResult, saveSettings } from './settings.js';

const STEP = 1 / 120;
const projected = new THREE.Vector3();
const scratch = new THREE.Vector3();

export function createGameSession(parts) {
  const { sceneRenderer, world, airfield, obstacles, fleet, chase, effects, hud, screens, input, settings, sun, followWithShadow } = parts;
  /** The aircraft flown this run: its profile, spec and model. Chosen from the settings at each mission start. */
  let profile = aircraftById(parts.pickAircraft());
  let spec = profile.spec;
  let aircraft = fleet[profile.id];
  function selectAircraft() {
    profile = aircraftById(parts.pickAircraft());
    spec = profile.spec;
    for (const [id, model] of Object.entries(fleet)) if (model) model.root.visible = id === profile.id;
    aircraft = fleet[profile.id];
  }
  const scene = sceneRenderer.scene;
  const camera = sceneRenderer.camera;
  const report = createContactReport();
  const ground = {};
  const previous = { x: 0, y: 0, z: 0 };

  const game = {
    state: 'title',
    menuReturn: null,
    mission: MISSIONS[0],
    body: createFlightBody(spec),
    systems: createAircraftSystems(60),
    run: null,
    course: null,
    coach: null,
    checkpoint: null,
    toasts: [],
    accumulator: 0,
    crashTimer: 0,
    crashInfo: null,
    farCamera: false,
    lastScrapeToast: -10,
    fps: 60,
  };

  placeOnGround(game.body, RUNWAY_09_START.x, RUNWAY_09_START.z, RUNWAY_09_START.headingDeg, world);
  const groundAt = (x, z) => Math.max(0, world.groundAt(x, z, ground).height);

  function toast(text, tone = 'info', life = 2.6) {
    game.toasts.push({ text, tone, age: 0, life });
    if (game.toasts.length > 3) game.toasts.shift();
    const status = document.getElementById('status-line');
    if (status) status.textContent = text;
  }

  function clearCourse() {
    if (game.drops) game.drops.dispose();
    else if (game.course) {
      scene.remove(game.course.group);
      disposeObject(game.course.group);
    }
    game.course = null;
    game.drops = null;
  }

  function setCourse(mission) {
    clearCourse();
    if (mission.kind === 'drops') {
      game.drops = createSupplyDrops(mission, world.field, scene);
      game.course = { group: game.drops.group, frames: game.drops.frames, show() {} };
    } else {
      game.course = createGateCourse(mission);
      scene.add(game.course.group);
    }
  }

  const windAt = (position, out) => world.windAt(position, world.time, out);
  /** Best results are kept per aircraft; the Skerry keeps the plain mission id its earlier saves used. */
  const resultKey = (mission) => (profile.id === 'skerry-tw7' ? mission.id : `${mission.id}@${profile.id}`);

  function dropCrate() {
    const run = game.run;
    if (game.mission.kind !== 'drops' || run.nextGate >= game.course.frames.length) return;
    if (game.body.gear.wheelsOnGround > 0) return toast('Get airborne before you drop a crate', 'warn');
    if (game.drops.crateFalling) return toast('Wait for the first crate to land', 'warn');
    game.drops.release(game.body, run.nextGate);
    parts.sound.cue('drop');
    toast('Crate away', 'info', 1.6);
  }

  function showTitle(notice) {
    selectAircraft();
    game.body = createFlightBody(spec);
    game.state = 'title';
    input.setEnabled(false);
    hud.clear();
    clearCourse();
    effects.clear();
    placeOnGround(game.body, RUNWAY_09_START.x, RUNWAY_09_START.z, RUNWAY_09_START.headingDeg, world);
    game.systems = createAircraftSystems(60);
    input.reset();
    chase.setMode('orbit', new THREE.Vector3(game.body.position.x + 6, game.body.position.y + 1, game.body.position.z));
    chase.state.orbitRadius = 30;
    chase.state.orbitHeight = 7;
    chase.state.orbitShift = 11;
    screens.showTitle(MISSIONS.map((m) => missionForLayout(m, profile.layout)), loadBestResults(), notice, profile, resultKey);
  }

  function startMission(id) {
    selectAircraft();
    const mission = missionForLayout(missionById(id), profile.layout);
    game.mission = mission;
    game.body = createFlightBody(spec);
    placeOnGround(game.body, RUNWAY_09_START.x, RUNWAY_09_START.z, RUNWAY_09_START.headingDeg, world);
    game.systems = createAircraftSystems(mission.fuelLitres);
    setCourse(mission);
    game.run = createMissionRun(mission, game.course.frames, profile.touchdownSink);
    game.coach = mission.kind === 'tutorial' ? createTutorialCoach(profile.tutorial) : null;
    game.checkpoint = null;
    game.toasts = [];
    game.crashInfo = null;
    game.accumulator = 0;
    effects.clear();
    input.reset(0);
    input.setEnabled(true);
    chase.snapBehind(game.body, groundAt(game.body.position.x, game.body.position.z), profile.camera);
    screens.hideAll();
    game.state = 'flying';
    toast(mission.kind === 'tutorial' ? 'First flight: follow the instructions at the top' : 'Ready on runway 09. Open the throttle to start the clock');
  }

  function snapshot() {
    const b = game.body;
    return {
      body: { position: copyVec({}, b.position), velocity: copyVec({}, b.velocity), orientation: copyQuat({}, b.orientation), pitchRate: b.pitchRate, yawRate: b.yawRate, rollRate: b.rollRate, time: b.time, chute: b.chute },
      systems: { ...game.systems },
      run: { nextGate: game.run.nextGate, elapsed: game.run.elapsed, phase: game.run.phase },
      throttle: input.controls.throttle,
      flapNotch: input.controls.flapNotch,
      coachStep: game.coach ? game.coach.step : null,
      label: game.course.frames[game.run.nextGate - 1].label,
    };
  }

  function retryCheckpoint() {
    const cp = game.checkpoint;
    if (!cp) return startMission(game.mission.id);
    const b = game.body;
    copyVec(b.position, cp.body.position);
    copyVec(b.velocity, cp.body.velocity);
    copyQuat(b.orientation, cp.body.orientation);
    Object.assign(b, { pitchRate: cp.body.pitchRate, yawRate: cp.body.yawRate, rollRate: cp.body.rollRate, time: cp.body.time, chute: cp.body.chute ?? 'stowed' });
    // The wheels' contact state is from the crash site, not the checkpoint: clear it so nothing reads it as rolling.
    Object.assign(b.gear, { wheelsOnGround: 0, mainOnGround: 0, maxSinkRate: 0, wheelInWater: false });
    game.systems = { ...cp.systems };
    Object.assign(game.run, { nextGate: cp.run.nextGate, elapsed: cp.run.elapsed + 5, phase: cp.run.phase, touchdown: null, airborneFor: 2 });
    input.reset(cp.throttle);
    input.controls.flapNotch = cp.flapNotch;
    input.controls.flaps = cp.flapNotch / 2;
    if (game.coach && cp.coachStep !== null) game.coach.step = cp.coachStep;
    effects.clear();
    chase.snapBehind(b, groundAt(b.position.x, b.position.z), profile.camera);
    screens.hideAll();
    input.setEnabled(true);
    game.state = 'flying';
    toast(`Back at ${cp.label}: 5 second penalty`, 'warn');
  }

  function crash(cause) {
    if (game.state !== 'flying') return;
    game.state = 'crashed';
    input.setEnabled(false);
    const b = game.body;
    const surface = report.surfaceName;
    const water = surface === 'the sea' || cause.startsWith('Ditched');
    effects.emit(water ? 'spray' : 'fire', b.position.x, b.position.y, b.position.z, water ? 120 : 90, 2.2, b.velocity.x * 0.2, 2, b.velocity.z * 0.2);
    effects.emit('debris', b.position.x, b.position.y + 1, b.position.z, 60, 1.6, b.velocity.x * 0.35, 4, b.velocity.z * 0.35);
    if (!water) effects.emit('smoke', b.position.x, b.position.y + 1, b.position.z, 60, 2.5);
    chase.addShake(1);
    parts.sound.cue('crash');
    chase.state.orbitShift = 0;
    chase.setMode('crash', new THREE.Vector3(b.position.x, b.position.y, b.position.z));
    const gateText = game.run.nextGate < game.course.frames.length ? `gate ${game.run.nextGate + 1} of ${game.course.frames.length}` : 'the landing';
    game.crashInfo = {
      cause,
      details: `Airspeed ${Math.round(b.airspeed * MS_TO_KNOTS)} kt, bank ${Math.round(Math.abs(b.bankDeg))} degrees, on the way to ${gateText}. Run time ${formatClock(game.run.elapsed)}.`,
      checkpointLabel: game.checkpoint ? game.checkpoint.label : null,
    };
    game.crashTimer = 1.6;
    toast(cause, 'warn', 3);
  }

  function complete() {
    game.state = 'complete';
    input.setEnabled(false);
    const fuelLeft = game.systems.fuelLitres / spec.fuelCapacityLitres;
    const damage = overallDamage(game.systems);
    const result = scoreRun(game.run, fuelLeft, damage);
    const td = game.run.touchdown;
    const { improved, best } = recordResult(resultKey(game.mission), { score: result.score, time: result.elapsed, grade: result.grade, medal: result.medal, date: new Date().toISOString().slice(0, 10) });
    const rows = [
      ['Run time', formatClock(result.elapsed)],
      game.mission.kind === 'drops'
        ? ['Drops', game.run.drops.map((d) => `${Math.round(d.distance)} m (${d.verdict})`).join(', ')]
        : ['Gates', `${game.run.nextGate} of ${game.course.frames.length}`],
      ['Touchdown', td ? `${td.verdict.grade}, ${td.verdict.fpm} fpm ${td.facts.onRunway ? 'on' : 'on the grass beside'} runway ${td.facts.runway}` : 'None'],
      ['Landing notes', td ? td.verdict.notes.slice(1).map((n, i) => (i === 0 ? n : n[0].toLowerCase() + n.slice(1))).join(', ') : ''],
      ['Fuel left', `${Math.round(fuelLeft * 100)} %`],
      ['Damage', `${Math.round(damage * 100)} %`],
      ['Score', `${result.score} (base 1000, time ${result.timeBonus}, landing ${result.landingPoints}, fuel ${result.fuelPoints}${result.dropPoints ? `, drops ${result.dropPoints}` : ''}, damage ${result.damagePenalty ? `-${result.damagePenalty}` : '0'})`],
      ['Best', `${best.score} points`],
    ];
    const next = game.mission.kind === 'tutorial' ? MISSIONS.find((m) => m.kind !== 'tutorial') : null;
    chase.setMode('orbit', new THREE.Vector3(game.body.position.x, game.body.position.y + 0.5, game.body.position.z));
    chase.state.orbitRadius = 22;
    chase.state.orbitHeight = 6;
    chase.state.orbitShift = 8;
    screens.showResults({ title: game.mission.kind === 'tutorial' ? 'Circuit flown' : 'Landed at Calder Field', medal: result.medal === 'Completed' ? 'Tutorial complete' : `${result.medal} medal`, rows, improved, nextMission: next });
  }

  function pause() {
    if (game.state !== 'flying') return;
    game.state = 'paused';
    input.setEnabled(false);
    screens.showPause();
  }

  function resume() {
    if (game.state !== 'paused') return;
    game.state = 'flying';
    screens.hideAll();
    input.setEnabled(true);
  }

  const actions = {
    startMission,
    resume,
    restart: () => startMission(game.mission.id),
    retryCheckpoint,
    quitToTitle: () => showTitle(),
    openSettings(from) {
      game.menuReturn = from;
      screens.showSettings(
        settings,
        (change) => {
          Object.assign(settings, change);
          saveSettings(settings);
          if (change.graphics) parts.applyGraphics(settings.graphics);
        },
        () => (from === 'pause' ? screens.showPause() : showTitle()),
        parts.aircraftChoices(),
      );
    },
    openControls(from) {
      const afterburner = parts.aircraftChoices().some((a) => aircraftById(a.id).spec.engine === 'jet');
      screens.showControls(() => (from === 'pause' ? screens.showPause() : showTitle()), { afterburner });
    },
    openCredits(from) {
      screens.showCredits(() => (from === 'pause' ? screens.showPause() : showTitle()));
    },
  };

  /** Keyboard actions from the input layer. Returns true when the key was used. */
  function onAction(action) {
    if (action === 'pause') {
      if (game.state === 'flying') pause();
      else if (game.state === 'paused' && screens.current === 'pause') resume();
      else if (game.state === 'paused') screens.showPause();
      else if (game.state === 'title' && screens.current !== 'title') showTitle();
      return true;
    }
    if (action === 'restart' && (game.state === 'flying' || game.state === 'paused' || game.state === 'crashed' || game.state === 'complete')) {
      startMission(game.mission.id);
      return true;
    }
    if (action === 'confirm' && game.state === 'crashed' && game.crashTimer <= 0) {
      retryCheckpoint();
      return true;
    }
    if (action === 'drop' && game.state === 'flying') {
      dropCrate();
      return true;
    }
    if (action === 'camera' && game.state === 'flying') {
      game.farCamera = !game.farCamera;
      toast(game.farCamera ? 'Far chase camera' : 'Near chase camera');
      return true;
    }
    return false;
  }

  function handleEvents(events) {
    for (const event of events) {
      if (event.kind === 'gate') {
        const frame = game.course.frames[event.index];
        effects.gateBurst(frame.centre, frame.normal, frame.radius);
        parts.sound.cue('gate');
        game.checkpoint = snapshot();
        toast(`${event.label}  ${formatClock(event.time)}`, 'done');
      } else if (event.kind === 'missed') {
        toast(`Missed ${event.label}. Turn back and fly through it`, 'warn');
        parts.sound.cue('warn');
      } else if (event.kind === 'land-now') {
        toast('All gates flown. Land on runway 09 or 27 at Calder Field', 'done', 4);
      } else if (event.kind === 'go-around') {
        toast('Airborne again: come round and land', 'info');
      } else if (event.kind === 'touchdown') {
        const v = event.verdict;
        const b = game.body;
        effects.emit('dust', b.position.x, b.position.y - 1.4, b.position.z, 24, 1.2);
        parts.sound.cue('touchdown');
        if (v.collapsed) {
          crash(`The gear collapsed on a ${v.fpm} fpm touchdown.`);
          return;
        }
        if (v.grade === 'Hard') {
          addDamage(game.systems, 'gear', 0.45, `Hard landing at ${v.fpm} fpm`);
          chase.addShake(0.6);
        }
        toast(`${v.grade} touchdown, ${v.fpm} fpm`, v.grade === 'Hard' ? 'warn' : 'done');
      } else if (event.kind === 'drop') {
        const rating = rateDrop(event.distance);
        effects.emit(event.water ? 'spray' : 'dust', event.x, event.y, event.z, 26, 1.2);
        const label = game.course.frames[event.index].label;
        recordDrop(game.run, event.distance, rating, events);
        toast(`Crate down ${Math.round(event.distance)} m from ${label}: ${rating.verdict}`, rating.points > 120 ? 'done' : 'warn', 3.2);
      } else if (event.kind === 'complete') {
        complete();
        return;
      }
    }
  }

  function stepSimulation() {
    const b = game.body;
    if (game.run.phase === 'ready' && input.controls.throttle < 0.15) input.controls.brake = 1;
    copyVec(previous, b.position);
    const gearWas = game.systems.gearTarget;
    stepSystems(game.systems, input.controls, b, spec, STEP);
    // The jet's gear moves on its own: say so when it starts.
    if (spec.retractsGear && game.systems.gearTarget !== gearWas) toast(game.systems.gearTarget ? 'Gear up' : 'Gear down', 'info', 1.6);
    stepFlight(b, input.controls, game.systems, world, spec, STEP);
    world.time = b.time;
    const contact = checkAirframeContacts(b, game.systems, world, spec, report);
    if (contact.kind === 'crash') return crash(describeCrash(contact));
    if (contact.kind === 'scrape') {
      effects.emit('spark', contact.x, contact.y, contact.z, 14, 0.6);
      chase.addShake(0.35);
      if (b.time - game.lastScrapeToast > 1) {
        game.lastScrapeToast = b.time;
        toast(`${contact.pointLabel} scraped ${contact.surfaceName}. Damage ${Math.round(overallDamage(game.systems) * 100)} %`, 'warn');
      }
    }
    if (b.gear.wheelInWater && b.groundSpeed > 4) return crash(`Ditched: the wheels caught the sea at ${Math.round(b.airspeed * MS_TO_KNOTS)} kt.`);
    if (game.systems.airframeDamage >= 1) return crash(`The airframe failed: ${game.systems.lastDamageCause.toLowerCase()}.`);
    const events = [];
    updateMissionRun(game.run, b, previous, STEP, events);
    handleEvents(events);
  }

  function warnings() {
    const b = game.body;
    const list = [];
    const airborne = b.gear.wheelsOnGround === 0;
    const timeToGround = b.verticalSpeed < -1 ? b.heightAboveGround / -b.verticalSpeed : Infinity;
    const landing = game.run && (game.run.phase === 'landing' || game.run.phase === 'rolling') && input.controls.flapNotch > 0;
    if (airborne && timeToGround < 5 && b.heightAboveGround < 90 && !landing) list.push('PULL UP');
    if (airborne && b.stall > 0.55 && b.airspeed > 5) list.push('STALL');
    if (!game.systems.engineRunning) list.push('ENGINE OUT');
    else if (game.systems.fuelLitres < Math.min(0.1 * spec.fuelCapacityLitres, 0.25 * game.systems.fuelStartLitres)) list.push('LOW FUEL');
    if (b.airspeed > spec.vneMs * 0.95) list.push('OVERSPEED');
    return list.slice(0, 2);
  }

  /** Screen position of a world point: {x, y, onScreen, behind}. */
  function toScreen(x, y, z, width, height) {
    projected.set(x, y, z).project(camera);
    const behind = projected.z > 1;
    const sx = (projected.x * 0.5 + 0.5) * width;
    const sy = (-projected.y * 0.5 + 0.5) * height;
    return { x: sx, y: sy, behind, onScreen: !behind && projected.x > -0.95 && projected.x < 0.95 && projected.y > -0.95 && projected.y < 0.95 };
  }

  const cueHit = {};
  function hudView(width, height) {
    const b = game.body;
    const run = game.run;
    const frames = game.course.frames;
    const next = run.nextGate < frames.length ? frames[run.nextGate] : null;
    let gate = null;
    let gateBearingDeg = null;
    const field = { x: parts.fieldCentre.x, y: parts.fieldCentre.y, z: parts.fieldCentre.z };
    const target = next ? next.centre : field;
    gateBearingDeg = compassHeading(target.x - b.position.x, target.z - b.position.z);
    const distance = Math.hypot(target.x - b.position.x, target.y - b.position.y, target.z - b.position.z);
    const screen = toScreen(target.x, target.y, target.z, width, height);
    const edge = toScreen(target.x + camera.matrixWorld.elements[0] * (next ? next.radius : 30), target.y + camera.matrixWorld.elements[1] * (next ? next.radius : 30), target.z + camera.matrixWorld.elements[2] * (next ? next.radius : 30), width, height);
    let angle = Math.atan2(screen.y - height / 2, screen.x - width / 2);
    if (screen.behind) angle += Math.PI;
    gate = {
      onScreen: screen.onScreen,
      x: screen.x,
      y: screen.y,
      radiusPx: Math.hypot(edge.x - screen.x, edge.y - screen.y),
      angle,
      label: next ? `${game.mission.kind === 'drops' ? 'Drop' : 'Gate'} ${run.nextGate + 1}` : 'Calder Field',
      distanceText: distance > 1500 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance / 10) * 10} m`,
    };
    // The jet's release sight: where a crate let go now would land in still air, whether that is on the mark, and
    // (under the drop label, which stays in view) how many seconds until it gets there along the track.
    let dropCue = null;
    if (profile.dropSight && game.drops && next && game.state === 'flying' && !game.drops.crateFalling && b.gear.wheelsOnGround === 0) {
      const hit = game.drops.predictStillAir(b, cueHit);
      const at = toScreen(hit.x, hit.y, hit.z, width, height);
      const ground = Math.hypot(b.velocity.x, b.velocity.z) || 1;
      const dx = next.centre.x - hit.x, dz = next.centre.z - hit.z;
      const along = (dx * b.velocity.x + dz * b.velocity.z) / ground;
      const onMark = Math.hypot(dx, dz) <= next.radius;
      dropCue = { x: at.x, y: at.y, onScreen: at.onScreen, onMark };
      if (onMark) gate.cueText = 'RELEASE';
      else if (along > 0 && along / ground < 12) gate.cueText = `release in ${Math.ceil(along / ground)} s`;
    }
    const speed = Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z);
    const fpv = speed > 10 ? toScreen(b.position.x + b.velocity.x * 3, b.position.y + b.velocity.y * 3, b.position.z + b.velocity.z * 3, width, height) : null;
    let status = 'Open the throttle to start the clock';
    const noun = game.mission.kind === 'drops' ? 'Drop' : 'Gate';
    if (run.phase === 'flying' || run.phase === 'ready') status = next ? `${noun} ${run.nextGate + 1} of ${frames.length}: ${next.label}` : status;
    if (run.phase === 'landing') status = 'Land at Calder Field, runway 09 or 27';
    if (run.phase === 'rolling') status = 'Brake to a stop on the runway';
    if (game.state === 'crashed') status = 'Crashed';
    const coachPrompt = game.coach ? currentPrompt(game.coach) : null;
    return {
      body: b,
      systems: game.systems,
      controls: input.controls,
      spec,
      profile,
      gauge: profile.gauge,
      mission: { title: game.mission.title, status, gateIndex: run.nextGate, gateCount: frames.length, elapsed: run.elapsed, par: game.mission.par ? game.mission.par.gold : null },
      gate: game.state === 'flying' ? gate : null,
      gateBearingDeg,
      flightPath: fpv && fpv.onScreen ? { visible: true, x: fpv.x, y: fpv.y } : null,
      dropCue,
      warnings: game.state === 'flying' ? warnings() : [],
      coach: game.state === 'flying' ? coachPrompt : null,
      toasts: game.toasts,
      wind: { fromDeg: b.windFromDeg, knots: b.windSpeed * MS_TO_KNOTS },
      fps: settings.showFps ? game.fps : null,
      showAgl: b.heightAboveGround * 3.28084 < 1000,
      stallKnots: input.controls.flaps > 0.4 ? profile.stallKnots.flaps : profile.stallKnots.clean,
    };
  }

  return {
    game,
    actions,
    onAction,
    showTitle,
    /** One rendered frame: simulation steps, effects, camera, HUD. */
    frame(dt, width, height) {
      game.fps = game.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
      input.update(dt);
      if (game.state === 'flying') {
        const timeScale = parts.timeScale ?? 1;
        game.accumulator = Math.min(game.accumulator + dt * timeScale, 0.25 * timeScale);
        while (game.accumulator >= STEP && game.state === 'flying') {
          stepSimulation();
          game.accumulator -= STEP;
        }
        if (game.drops) {
          const dropEvents = [];
          game.drops.update(dt, game.run.nextGate, windAt, effects, dropEvents);
          handleEvents(dropEvents);
        }
        if (game.coach) {
          const situation = { body: game.body, controls: input.controls, run: game.run };
          updateTutorialCoach(game.coach, situation);
          if (game.coach.justAdvanced) toast('Done', 'done', 1.2);
        }
        if (game.systems.engineDamage > 0.3 || game.systems.airframeDamage > 0.55) {
          scratch.set(0, 0, -3).applyQuaternion(aircraft.root.quaternion).add(aircraft.root.position);
          if (Math.random() < dt * 30) effects.emit('trail', scratch.x, scratch.y, scratch.z, 1, 0.3);
        }
      } else if (game.state === 'crashed') {
        game.crashTimer -= dt;
        if (game.crashTimer <= 0 && screens.current !== 'crash') screens.showCrash(game.crashInfo);
        if (Math.random() < dt * 20) effects.emit('smoke', game.body.position.x, game.body.position.y, game.body.position.z, 1, 1.5);
      }
      for (const t of game.toasts) t.age += dt;
      game.toasts = game.toasts.filter((t) => t.age < t.life);
      world.time = game.body.time;
      effects.update(dt);
      obstacles.update(world.time);
      airfield.update(game.body.position, game.body.windFromDeg, game.body.windSpeed);
      if (game.state !== 'crashed') aircraft.update(game.body, input.controls, game.systems, game.state === 'paused' ? 0 : dt);
      aircraft.root.visible = game.state !== 'crashed';
      const approach = game.run && (game.run.phase === 'landing' || game.run.phase === 'rolling') ? clamp(1 - game.body.heightAboveGround / 150, 0, 1) : 0;
      chase.state.distanceScale = game.farCamera ? 1.8 : 1;
      if (game.state !== 'paused') chase.update(dt, game.body, { approach, groundAt, reduceMotion: settings.reduceMotion, distanceScale: game.farCamera ? 1.8 : 1, framing: profile.camera, lift: game.body.chute === 'open' ? 1 : 0 });
      chase.setLook(input.mouse.lookYaw, input.mouse.lookPitch);
      if (game.course && game.run) game.course.show(game.run.nextGate, new THREE.Vector3(game.body.position.x, game.body.position.y, game.body.position.z), dt, settings.reduceMotion);
      followWithShadow(sun, game.body.position);
      parts.ambience(dt, game.body);
      parts.sound.update({
        voice: profile.voice,
        reheat: game.systems.reheat ?? 0,
        rpm: game.systems.rpm,
        airspeed: game.body.airspeed,
        stall: game.body.gear.wheelsOnGround === 0 ? game.body.stall : 0,
        running: game.state === 'flying' && game.systems.engineRunning,
        audible: game.state === 'flying' || game.state === 'crashed',
        volume: settings.volume,
      });
      if (game.state === 'flying' || game.state === 'paused' || game.state === 'crashed') hud.draw(hudView(width, height));
      else hud.clear();
    },
  };
}
