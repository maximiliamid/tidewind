// Calder Field: the painted runway, its edge lights, a PAPI that tells the pilot high or low on the approach,
// a windsock that shows the real wind, a hangar and a fuel hut.

import * as THREE from 'three';
import { CALDER_FIELD } from './island-layout.js';

const PAPI_ANGLES_DEG = [3.5, 3.17, 2.83, 2.5];

/** Paints the runway surface: asphalt, edge lines, threshold bars, designators, aiming points, centre line. */
function paintRunwayTexture(maxAnisotropy) {
  const f = CALDER_FIELD;
  const pxPerM = 4;
  const canvas = document.createElement('canvas');
  canvas.width = f.length * pxPerM;
  canvas.height = f.width * pxPerM;
  const g = canvas.getContext('2d');
  g.fillStyle = '#3a3d40';
  g.fillRect(0, 0, canvas.width, canvas.height);
  // Patchy asphalt so the surface reads at grazing angles.
  for (let i = 0; i < 900; i += 1) {
    const x = (i * 97.13) % canvas.width;
    const y = (i * 31.7) % canvas.height;
    g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    g.fillRect(x, y, 30 + (i % 7) * 9, 3 + (i % 5) * 3);
  }
  const m = (metres) => metres * pxPerM;
  g.fillStyle = '#e9e6dc';
  g.fillRect(0, m(1), canvas.width, m(0.9));
  g.fillRect(0, canvas.height - m(1.9), canvas.width, m(0.9));
  for (const end of [0, 1]) {
    const from = (x) => (end === 0 ? m(x) : canvas.width - m(x));
    for (let s = 0; s < 8; s += 1) {
      const y = m(3 + s * 3.2);
      const x0 = end === 0 ? from(6) : from(36);
      g.fillRect(x0, y, m(30), m(1.8));
    }
    // Aiming point bars at 300 m, touchdown-zone bars at 150 m.
    g.fillRect(end === 0 ? from(300) : from(345), m(4), m(45), m(5));
    g.fillRect(end === 0 ? from(300) : from(345), canvas.height - m(9), m(45), m(5));
    g.fillRect(end === 0 ? from(150) : from(172), m(6), m(22), m(2.4));
    g.fillRect(end === 0 ? from(150) : from(172), canvas.height - m(8.4), m(22), m(2.4));
    g.save();
    g.translate(end === 0 ? from(60) : from(60), canvas.height / 2);
    g.rotate(end === 0 ? Math.PI / 2 : -Math.PI / 2);
    g.font = `700 ${m(9)}px B612, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(f.designators[end], 0, 0);
    g.restore();
  }
  for (let x = m(110); x < canvas.width - m(110); x += m(50)) g.fillRect(x, canvas.height / 2 - m(0.45), m(30), m(0.9));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

/** Builds the airfield group. Call `update` every frame with the aircraft position and the wind. */
export function createAirfield(world, maxAnisotropy) {
  const f = CALDER_FIELD;
  const group = new THREE.Group();
  group.name = 'Calder Field';
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(f.length, f.width).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, map: paintRunwayTexture(maxAnisotropy) }),
  );
  runway.position.set(f.centerX, f.elevation + 0.05, f.centerZ);
  runway.receiveShadow = true;
  group.add(runway);

  // Apron and taxiway on the north side, where the hangar stands.
  const apronMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#5d6063' });
  const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(14, 70).rotateX(-Math.PI / 2), apronMaterial);
  taxiway.position.set(f.centerX - 140, f.elevation + 0.04, f.centerZ - 50);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(90, 50).rotateX(-Math.PI / 2), apronMaterial);
  apron.position.set(f.centerX - 140, f.elevation + 0.04, f.centerZ - 105);
  taxiway.receiveShadow = apron.receiveShadow = true;
  group.add(taxiway, apron);

  const hangar = new THREE.Group();
  const shed = new THREE.Mesh(new THREE.BoxGeometry(34, 9, 22), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#c7c2b6', flatShading: true }));
  shed.position.y = 4.5;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 34, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#7d4a3a', flatShading: true }));
  roof.position.y = 9;
  roof.scale.set(1, 0.42, 1);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(22, 7.5), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#3b4148' }));
  door.position.set(0, 3.8, 11.05);
  hangar.add(shed, roof, door);
  hangar.position.set(f.centerX - 140, f.elevation, f.centerZ - 145);
  hangar.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  group.add(hangar);

  // Edge lights every 60 m and the threshold lights.
  const lightGeometry = new THREE.BoxGeometry(0.5, 0.35, 0.5);
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: '#fff2cf' });
  const thresholdMaterial = new THREE.MeshBasicMaterial({ color: '#7de08f' });
  for (let x = -f.length / 2; x <= f.length / 2; x += 60) {
    for (const side of [-1, 1]) {
      const light = new THREE.Mesh(lightGeometry, Math.abs(x) >= f.length / 2 - 1 ? thresholdMaterial : edgeMaterial);
      light.position.set(f.centerX + x, f.elevation + 0.2, f.centerZ + side * (f.width / 2 + 1.5));
      group.add(light);
    }
  }

  // A PAPI for each runway: four lights on the pilot's left beside the aiming point, nearest the runway first.
  const papiSets = [
    { x: f.centerX - f.length / 2 + 300, side: -1, approachSign: -1, units: [] },
    { x: f.centerX + f.length / 2 - 300, side: 1, approachSign: 1, units: [] },
  ];
  for (const set of papiSets) {
    for (let i = 0; i < 4; i += 1) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.9), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      unit.position.set(set.x, f.elevation + 0.45, f.centerZ + set.side * (f.width / 2 + 12 + i * 9));
      set.units.push(unit);
      group.add(unit);
    }
  }

  // Windsock: a pole and an orange cone that swings to the wind and droops when it is light.
  const sock = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 6), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#d9d6ce' }));
  pole.position.y = 3;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 3.6, 10, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#ff7a2e', side: THREE.DoubleSide }));
  cone.position.set(0, 0, 1.8);
  const swivel = new THREE.Group();
  swivel.rotation.order = 'YXZ';
  swivel.position.y = 5.8;
  swivel.add(cone);
  sock.add(pole, swivel);
  sock.position.set(f.centerX + 380, f.elevation, f.centerZ - f.width / 2 - 26);
  group.add(sock);

  const white = new THREE.Color('#ffffff');
  const red = new THREE.Color('#ff3b30');
  return {
    group,
    papiPosition: new THREE.Vector3(f.centerX - f.length / 2 + 300, f.elevation + 0.45, f.centerZ),
    /** Turns each PAPI light red or white for the aircraft's angle above the aiming point, and sets the sock. */
    update(aircraftPosition, windFromDeg, windSpeed) {
      for (const set of papiSets) {
        const out = (aircraftPosition.x - set.x) * set.approachSign;
        const angle = out > 0 ? (Math.atan2(aircraftPosition.y - f.elevation, Math.hypot(out, aircraftPosition.z - f.centerZ)) * 180) / Math.PI : 99;
        for (let i = 0; i < 4; i += 1) set.units[i].material.color.copy(angle > PAPI_ANGLES_DEG[i] ? white : red);
      }
      const toward = ((windFromDeg + 180) * Math.PI) / 180;
      swivel.rotation.y = Math.PI - toward;
      swivel.rotation.x = 0.9 * (1 - Math.min(windSpeed / 7, 1));
    },
  };
}
