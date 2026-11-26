// Tidewind boot: builds the island, the aircraft and the interface, then runs the frame loop.

import * as THREE from 'three';
import { createGameSession } from './app/game-session.js';
import { createCockpitSound } from './audio/cockpit-sound.js';
import { loadSettings } from './app/settings.js';
import { createAircraftModel } from './render/aircraft-model.js';
import { AIRCRAFT } from './flight/aircraft-profiles.js';
import { loadJetModel, wrapJetModel } from './render/jet-model.js';
import { createChaseCamera } from './render/chase-camera.js';
import { createFlightEffects } from './render/flight-effects.js';
import { GRAPHICS_PRESETS, createSceneRenderer } from './render/scene-renderer.js';
import { createHud } from './hud/hud-overlay.js';
import { createFlightControls } from './input/flight-controls.js';
import { createScreens } from './ui/screens.js';
import { createAirfield } from './world/airfield.js';
import { createClouds } from './world/clouds.js';
import { missionLegs } from './mission/mission-catalog.js';
import { CALDER_FIELD } from './world/island-layout.js';
import { buildHeightField } from './world/island-terrain.js';
import { buildObstacleColliders } from './world/obstacle-colliders.js';
import { createObstacleMeshes } from './world/obstacle-meshes.js';
import { createOceanSurface } from './world/ocean-surface.js';
import { SKY, createSkyDome, createSunAndFog, followWithShadow, sunDirection } from './world/sea-and-sky.js';
import { SKY_LEVELS, applySkyEnvironment } from './world/sky-environment.js';
import { createTerrainMaterial, loadTerrainTextures } from './world/terrain-material.js';
import { createTerrainMesh } from './world/terrain-mesh.js';
import { createVegetation, disposeVegetation } from './world/vegetation.js';
import { loadNatureKinds } from './world/nature-models.js';
import { createWorldQueries } from './world/world-queries.js';
import { installHorizonFog, restorePlainFog } from './render/horizon-fog.js';
import { swellNormalMap } from './world/swell-normals.js';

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
    openCredits: (from) => session?.actions.openCredits(from),
  });
  screens.showLoading('Building Calder Isle');

  let sceneRenderer;
  try {
    sceneRenderer = createSceneRenderer(worldCanvas);
  } catch (error) {
    screens.showError(`${error.message} Tidewind draws the island with WebGL.`);
    return;
  }
  const sunDir = sunDirection();
  installHorizonFog(sunDir, SKY_LEVELS.background);
  await fontsReady(1500);

  const { scene, renderer } = sceneRenderer;
  const field = buildHeightField();
  const colliders = buildObstacleColliders(field);
  const world = createWorldQueries(field, colliders);

  // Local assets: the HDR sky, six terrain textures and the water normals, each with a fallback.
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => screens.showLoading(`Building Calder Isle: ${loaded} of ${total} files`);
  const [skyReady, terrainTextures, waterNormals] = await Promise.all([
    applySkyEnvironment(renderer, scene, sunDir, manager),
    loadTerrainTextures(manager, sceneRenderer.maxAnisotropy),
    new THREE.TextureLoader(manager).loadAsync('./assets/water/waternormals.jpg').catch(() => swellNormalMap()),
  ]);
  const { sun, hemisphere } = createSunAndFog(scene);
  if (!skyReady) {
    scene.add(createSkyDome());
    hemisphere.visible = true;
    restorePlainFog(scene.fog, SKY.horizon);
  }
  const ground = createTerrainMaterial(terrainTextures);
  const clouds = createClouds();
  let trees = null;
  const ocean = createOceanSurface({ field, sunDir, sunColour: SKY.sunColour, normals: waterNormals, hideInReflection: () => [trees] });
  scene.add(ocean.group, createTerrainMesh(field, ground.material));
  // The HDR carries its own clouds; the low-poly puffs only fill the fallback sky.
  if (!skyReady) scene.add(clouds.group);
  // Detailed trees near the camera (loaded once, shared by every planting); low-poly stand-ins beyond.
  const natureKinds = await loadNatureKinds(manager);
  const plantTrees = (presetName) => {
    if (trees) {
      scene.remove(trees);
      disposeVegetation(trees);
    }
    const preset = GRAPHICS_PRESETS[presetName] ?? GRAPHICS_PRESETS.high;
    trees = createVegetation(field, preset.vegetation, { legs: missionLegs(), drawDistance: preset.treeDistance, detail: natureKinds, detailRadius: preset.treeDetail ?? 0 });
    scene.add(trees);
  };
  const airfield = createAirfield(world, sceneRenderer.maxAnisotropy);
  const obstacles = createObstacleMeshes(colliders);
  // The fleet: the Skerry is built in code; the MiG-23 comes from its glTF model, and is offered only if it loads.
  // With ?debug&aircraft=mig-23mld a scaled Skerry stands in for the jet so its flight model can be tested alone.
  const query = new URLSearchParams(window.location.search);
  const fleet = { 'skerry-tw7': createAircraftModel(), 'mig-23mld': await loadJetModel(manager, sceneRenderer.maxAnisotropy) };
  if (!fleet['mig-23mld'] && query.has('debug') && query.get('aircraft') === 'mig-23mld') {
    const standIn = createAircraftModel().root;
    standIn.scale.setScalar(1.7);
    standIn.name = 'jet stand-in (debug)';
    fleet['mig-23mld'] = wrapJetModel(standIn, sceneRenderer.maxAnisotropy);
  }
  for (const model of Object.values(fleet)) if (model) scene.add(model.root);
  if (query.has('debug') && query.get('aircraft')) settings.aircraft = query.get('aircraft');
  const pickAircraft = () => (fleet[settings.aircraft] ? settings.aircraft : 'skerry-tw7');
  const aircraftChoices = () => Object.values(AIRCRAFT).filter((a) => fleet[a.id]).map(({ id, label, blurb }) => ({ id, label, blurb }));
  scene.add(airfield.group, obstacles.group);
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
    fleet,
    pickAircraft,
    aircraftChoices,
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
    applyGraphics: (name) => applyGraphics(name),
    ambience: (dt, body) => {
      ocean.update(dt);
      const from = (body.windFromDeg * Math.PI) / 180;
      clouds.update(dt, -Math.sin(from) * 5, Math.cos(from) * 5);
    },
    timeScale: debugTimeScale(),
  });
  function applyGraphics(name) {
    plantTrees(name);
    ocean.setQuality(name);
    ground.setDetail(name === 'low' ? 0 : 1);
    sceneRenderer.applyPreset(name, sun);
  }
  applyGraphics(settings.graphics);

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
      trees?.userData.update(sceneRenderer.camera);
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
