// Tidewind boot: builds the island, the aircraft and the interface, then runs the frame loop.

import * as THREE from 'three';
import { createGameSession } from './app/game-session.js';
import { createCockpitSound } from './audio/cockpit-sound.js';
import { loadSettings } from './app/settings.js';
import { createAircraftModel } from './render/aircraft-model.js';
import { createChaseCamera } from './render/chase-camera.js';
import { createFlightEffects } from './render/flight-effects.js';
import { GRAPHICS_PRESETS, createSceneRenderer } from './render/scene-renderer.js';
import { createHud } from './hud/hud-overlay.js';
import { createFlightControls } from './input/flight-controls.js';
import { createScreens } from './ui/screens.js';
import { createAirfield } from './world/airfield.js';
import { createClouds } from './world/clouds.js';
import { CALDER_FIELD } from './world/island-layout.js';
import { buildHeightField } from './world/island-terrain.js';
import { buildObstacleColliders } from './world/obstacle-colliders.js';
import { createObstacleMeshes } from './world/obstacle-meshes.js';
import { createOcean, createSkyDome, createSunAndFog, followWithShadow } from './world/sea-and-sky.js';
import { createTerrainMesh } from './world/terrain-mesh.js';
import { createVegetation } from './world/vegetation.js';
import { createWorldQueries } from './world/world-queries.js';

const worldCanvas = document.getElementById('world-view');
const hudCanvas = document.getElementById('hud-layer');
const screenRoot = document.getElementById('screen-root');

/** A faster clock for automated play-tests: only with ?debug&timescale=N (1 to 4). */
function debugTimeScale() {
  const query = new URLSearchParams(window.location.search);
  if (!query.has('debug')) return 1;
  const value = Number(query.get('timescale') ?? 1);
  return Number.isFinite(value) ? Math.min(4, Math.max(1, value)) : 1;
}

/** Waits for the interface fonts, but never longer than `ms`. */
function fontsReady(ms) {
  const wanted = ['700 16px B612', '400 16px B612', '800 32px "Big Shoulders Stencil Display"'].map((font) => document.fonts.load(font));
  return Promise.race([Promise.all(wanted), new Promise((resolve) => setTimeout(resolve, ms))]);
}

async function boot() {
  const settings = loadSettings();
  let session = null;
  const screens = createScreens(screenRoot, {
    startMission: (id) => session?.actions.startMission(id),
    resume: () => session?.actions.resume(),
    restart: () => session?.actions.restart(),
    retryCheckpoint: () => session?.actions.retryCheckpoint(),
    quitToTitle: () => session?.actions.quitToTitle(),
    openSettings: (from) => session?.actions.openSettings(from),
    openControls: (from) => session?.actions.openControls(from),
  });
  screens.showLoading('Building Calder Isle');

  let sceneRenderer;
  try {
    sceneRenderer = createSceneRenderer(worldCanvas);
  } catch (error) {
    screens.showError(`${error.message} Tidewind draws the island with WebGL.`);
    return;
  }
  await fontsReady(1500);

  const { scene } = sceneRenderer;
  const field = buildHeightField();
  const colliders = buildObstacleColliders(field);
  const world = createWorldQueries(field, colliders);
  const ocean = createOcean();
  const clouds = createClouds();
  scene.add(createSkyDome(), ocean, createTerrainMesh(field), clouds.group);
  let trees = null;
  const plantTrees = (presetName) => {
    if (trees) scene.remove(trees);
    trees = createVegetation(field, GRAPHICS_PRESETS[presetName]?.vegetation ?? 1);
    scene.add(trees);
  };
  const { sun } = createSunAndFog(scene);
  const airfield = createAirfield(world, sceneRenderer.maxAnisotropy);
  const obstacles = createObstacleMeshes(colliders);
  const aircraft = createAircraftModel();
  scene.add(airfield.group, obstacles.group, aircraft.root);
  const effects = createFlightEffects(scene);
  const chase = createChaseCamera(sceneRenderer.camera);
  const hud = createHud(hudCanvas);
  const sound = createCockpitSound();
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, () => sound.unlock());
  const input = createFlightControls(worldCanvas, settings, (action) => session?.onAction(action) ?? false);

  session = createGameSession({
    sceneRenderer,
    world,
    airfield,
    obstacles,
    aircraft,
    chase,
    effects,
    hud,
    screens,
    input,
    settings,
    sun,
    followWithShadow,
    sound,
    fieldCentre: new THREE.Vector3(CALDER_FIELD.centerX, CALDER_FIELD.elevation + 2, CALDER_FIELD.centerZ),
    applyGraphics: (name) => {
      plantTrees(name);
      sceneRenderer.applyPreset(name, sun);
    },
    ambience: (dt, body) => {
      ocean.userData.drift(dt);
      const from = (body.windFromDeg * Math.PI) / 180;
      clouds.update(dt, -Math.sin(from) * 5, Math.cos(from) * 5);
    },
    timeScale: debugTimeScale(),
  });
  plantTrees(settings.graphics);
  sceneRenderer.applyPreset(settings.graphics, sun);

  const resize = () => {
    sceneRenderer.resize();
    hud.resize();
  };
  window.addEventListener('resize', resize);
  resize();

  const smallScreen = window.matchMedia('(max-width: 760px), (pointer: coarse) and (hover: none)').matches;
  session.showTitle(smallScreen ? 'Tidewind is flown with a keyboard and mouse. On this device you can look around the menus; open it on a desktop browser to fly.' : undefined);

  if (new URLSearchParams(window.location.search).has('debug')) window.tidewind = { session, world, sceneRenderer };

  let last = performance.now();
  let lastErrorLog = -Infinity;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    try {
      session.frame(dt, hudCanvas.clientWidth || window.innerWidth, hudCanvas.clientHeight || window.innerHeight);
      sceneRenderer.render();
    } catch (error) {
      // Keep the loop alive so one bad frame cannot freeze the game; report it at most every few seconds.
      if (now - lastErrorLog > 5000) {
        lastErrorLog = now;
        console.error('Tidewind frame error', error);
      }
    }
  }
  requestAnimationFrame(frame);
}

boot().catch((error) => {
  console.error(error);
  const root = document.getElementById('screen-root');
  root.replaceChildren();
  const message = document.createElement('p');
  message.className = 'loading panel';
  message.setAttribute('role', 'alert');
  message.textContent = `Tidewind stopped while starting: ${error.message}. Reload the page to try again.`;
  const wrap = document.createElement('div');
  wrap.className = 'screen screen--centre';
  wrap.append(message);
  root.append(wrap);
});
