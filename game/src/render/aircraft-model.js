// The Skerry TW-7 as a low-poly model built in code, to the same dimensions as flight/aircraft-spec.js:
// a lofted fuselage with cowling, cabin glazing and a livery stripe, a strut-braced high wing with real
// airfoil sections, moving ailerons, flaps, elevator and rudder, a spinning propeller and lit nav lights.

import * as THREE from 'three';

const PAINT = { chalk: '#f2efe6', orange: '#f26a2a', navy: '#23324a', glass: '#1b2833', metal: '#3a3f46', tyre: '#24262a' };
const paint = Object.fromEntries(Object.entries(PAINT).map(([k, v]) => [k, new THREE.Color(v)]));
const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.08, side: THREE.DoubleSide });
const metalMaterial = new THREE.MeshStandardMaterial({ color: PAINT.metal, flatShading: true, roughness: 0.45, metalness: 0.5 });
const tyreMaterial = new THREE.MeshStandardMaterial({ color: PAINT.tyre, flatShading: true, roughness: 0.9 });
const orangeMaterial = new THREE.MeshStandardMaterial({ color: PAINT.orange, flatShading: true, roughness: 0.5 });
const chalkMaterial = new THREE.MeshStandardMaterial({ color: PAINT.chalk, flatShading: true, roughness: 0.5 });

/** Collects triangles with one colour per triangle (flat colours on a flat-shaded mesh). */
class TriangleSoup {
  constructor() {
    this.positions = [];
    this.colours = [];
  }
  triangle(a, b, c, colour) {
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i += 1) this.colours.push(colour.r, colour.g, colour.b);
  }
  quad(a, b, c, d, colour) {
    this.triangle(a, b, c, colour);
    this.triangle(a, c, d, colour);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** The fuselage: rounded-rectangle sections lofted from spinner to tail, painted by region. */
function buildFuselage() {
  // z, half width, half height, centre height
  const stations = [
    [-3.3, 0.2, 0.2, -0.06],
    [-3.05, 0.42, 0.42, -0.08],
    [-2.25, 0.56, 0.58, -0.05],
    [-1.45, 0.6, 0.7, 0.05],
    [-0.4, 0.6, 0.8, 0.12],
    [0.85, 0.56, 0.72, 0.1],
    [2.0, 0.38, 0.5, 0.16],
    [3.35, 0.2, 0.32, 0.3],
    [4.35, 0.07, 0.15, 0.42],
  ];
  const sides = 12;
  const ring = (station, i) => {
    const [z, hw, hh, cy] = station;
    const a = (i / sides) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.pow(Math.abs(c), 0.7) * hw, cy + Math.sign(s) * Math.pow(Math.abs(s), 0.7) * hh, z];
  };
  const soup = new TriangleSoup();
  for (let k = 0; k < stations.length - 1; k += 1) {
    for (let i = 0; i < sides; i += 1) {
      const a = ring(stations[k], i);
      const b = ring(stations[k], i + 1);
      const c = ring(stations[k + 1], i + 1);
      const d = ring(stations[k + 1], i);
      const midZ = (stations[k][0] + stations[k + 1][0]) / 2;
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      const up = Math.sin(angle);
      let colour = paint.chalk;
      if (midZ < -2.25) colour = paint.orange;
      else if (midZ > -1.5 && midZ < 0.9 && up > 0.3) colour = paint.glass;
      else if (midZ > -2.25 && up > -0.55 && up < -0.2) colour = paint.orange;
      else if (midZ > 0.9 && up > -0.5 && up < -0.32) colour = paint.navy;
      soup.quad(a, b, c, d, colour);
    }
  }
  const nose = stations[0];
  const tail = stations[stations.length - 1];
  for (let i = 0; i < sides; i += 1) {
    soup.triangle([0, nose[3], nose[0] - 0.02], ring(nose, i + 1), ring(nose, i), paint.orange);
    soup.triangle([0, tail[3], tail[0] + 0.02], ring(tail, i), ring(tail, i + 1), paint.chalk);
  }
  return new THREE.Mesh(soup.geometry(), bodyMaterial);
}

/** Upper and lower airfoil surface points as (chord fraction, thickness fraction), leading edge first. */
const AIRFOIL_TOP = [[0, 0], [0.03, 0.045], [0.15, 0.085], [0.4, 0.09], [0.78, 0.045]];
const AIRFOIL_BOTTOM = [[0, 0], [0.03, -0.022], [0.15, -0.035], [0.4, -0.034], [0.78, -0.012]];

/** A wing panel from `inner` to `outer` span stations: {x, chord, leZ, y}. Rear edge stops at 78 % chord. */
function buildWingPanel(inner, outer, side, tipColourFrom) {
  const soup = new TriangleSoup();
  const point = (station, [c, t]) => [side * station.x, station.y + t * station.chord * 1.15, station.leZ + c * station.chord];
  const colourAt = (x) => (Math.abs(x) > tipColourFrom ? paint.orange : paint.chalk);
  for (const surface of [AIRFOIL_TOP, AIRFOIL_BOTTOM]) {
    for (let i = 0; i < surface.length - 1; i += 1) {
      const a = point(inner, surface[i]);
      const b = point(inner, surface[i + 1]);
      const c = point(outer, surface[i + 1]);
      const d = point(outer, surface[i]);
      const colour = colourAt((inner.x + outer.x) / 2);
      if ((surface === AIRFOIL_TOP) === side > 0) soup.quad(a, b, c, d, colour);
      else soup.quad(a, d, c, b, colour);
    }
  }
  // Rear spar face and the tip cap.
  const rearIn = [point(inner, AIRFOIL_TOP.at(-1)), point(inner, AIRFOIL_BOTTOM.at(-1))];
  const rearOut = [point(outer, AIRFOIL_TOP.at(-1)), point(outer, AIRFOIL_BOTTOM.at(-1))];
  if (side > 0) soup.quad(rearIn[0], rearOut[0], rearOut[1], rearIn[1], paint.chalk);
  else soup.quad(rearIn[0], rearIn[1], rearOut[1], rearOut[0], paint.chalk);
  const tip = [...AIRFOIL_TOP, ...AIRFOIL_BOTTOM.slice(1).reverse()].map((p) => point(outer, p));
  for (let i = 1; i < tip.length - 1; i += 1) {
    if (side > 0) soup.triangle(tip[0], tip[i + 1], tip[i], colourAt(outer.x));
    else soup.triangle(tip[0], tip[i], tip[i + 1], colourAt(outer.x));
  }
  return new THREE.Mesh(soup.geometry(), bodyMaterial);
}

/** A hinged control surface: geometry starts at its hinge line, so rotating the mesh deflects it. */
function hingedSurface(span, chord, thickness, material) {
  const geometry = new THREE.BoxGeometry(span, thickness, chord).translate(0, 0, chord / 2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i += 1) if (p.getZ(i) > chord * 0.9) p.setY(i, p.getY(i) * 0.25);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** A slim beam between two points (struts, gear legs). */
function beam(from, to, width, depth, material) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, depth, a.distanceTo(b)), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.lookAt(mesh.position.clone().add(b.clone().sub(a)));
  return mesh;
}

function wheel(radius, width, centre) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12).rotateZ(Math.PI / 2), tyreMaterial);
  mesh.position.set(...centre);
  return mesh;
}

function wheelPant(centre, length) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), orangeMaterial);
  mesh.scale.set(0.34, 0.5, length);
  mesh.position.set(centre[0], centre[1] + 0.06, centre[2] - 0.05);
  return mesh;
}

/** A canvas-painted registration decal. */
function registrationDecal(text, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.fillStyle = PAINT.navy;
  g.font = '800 76px "Big Shoulders Stencil Display", B612, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 52);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

/** Builds the aircraft. Returns the root object and an `update` that poses it from the simulation. */
export function createAircraftModel() {
  const root = new THREE.Group();
  root.name = 'Skerry TW-7';
  const airframe = new THREE.Group();
  root.add(airframe);
  airframe.add(buildFuselage());

  const dihedral = Math.tan((1.6 * Math.PI) / 180);
  const station = (x, chord, leZ) => ({ x, chord, leZ, y: 0.92 + x * dihedral });
  const root_ = station(0.5, 1.55, -0.95);
  const mid = station(3.05, 1.42, -0.9);
  const tip = station(5.4, 1.22, -0.82);
  const surfaces = { leftAileron: null, rightAileron: null, leftFlap: null, rightFlap: null, elevator: null, rudder: null };
  for (const side of [-1, 1]) {
    airframe.add(buildWingPanel(root_, mid, side, 4.9));
    airframe.add(buildWingPanel(mid, tip, side, 4.9));
    const flap = hingedSurface(2.5, 0.33, 0.05, chalkMaterial);
    flap.position.set(side * 1.8, 0.93 + 1.8 * dihedral, -0.95 + 0.78 * 1.5);
    const aileron = hingedSurface(2.2, 0.3, 0.05, chalkMaterial);
    aileron.position.set(side * 4.2, 0.92 + 4.2 * dihedral, -0.86 + 0.78 * 1.3);
    airframe.add(flap, aileron);
    surfaces[side < 0 ? 'leftFlap' : 'rightFlap'] = flap;
    surfaces[side < 0 ? 'leftAileron' : 'rightAileron'] = aileron;
    airframe.add(beam([side * 0.55, -0.35, -0.25], [side * 2.75, 0.9 + 2.75 * dihedral, -0.35], 0.07, 0.03, metalMaterial));
    airframe.add(beam([side * 0.55, -0.35, -0.25], [side * 2.75, 0.9 + 2.75 * dihedral, 0.15], 0.06, 0.03, metalMaterial));
  }

  // Tailplane, elevator, fin and rudder.
  const stabiliser = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.62), chalkMaterial);
  stabiliser.position.set(0, 0.36, 3.98);
  const elevator = hingedSurface(3.4, 0.34, 0.06, orangeMaterial);
  elevator.position.set(0, 0.36, 4.29);
  const finShape = new THREE.Shape([new THREE.Vector2(3.25, 0.42), new THREE.Vector2(4.36, 0.42), new THREE.Vector2(4.36, 1.86), new THREE.Vector2(4.02, 1.86)]);
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.05, 0, 0), orangeMaterial);
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.42, 0.34).translate(0, 0.71, 0.17), orangeMaterial);
  rudder.position.set(0, 0.42, 4.36);
  airframe.add(stabiliser, elevator, fin, rudder);
  surfaces.elevator = elevator;
  surfaces.rudder = rudder;
  for (const side of [-1, 1]) {
    const decal = registrationDecal('TW-7', 0.95, 0.36);
    decal.position.set(side * 0.062, 1.05, 3.95);
    decal.rotation.y = side * (Math.PI / 2);
    airframe.add(decal);
  }

  // Landing gear at the spec's wheel offsets.
  airframe.add(wheel(0.27, 0.14, [0, -1.25, -1.85]), wheelPant([0, -1.25, -1.85], 0.9));
  airframe.add(beam([0, -0.5, -2.05], [0, -1.15, -1.85], 0.08, 0.08, metalMaterial));
  for (const side of [-1, 1]) {
    airframe.add(wheel(0.3, 0.16, [side * 1.25, -1.25, 0.32]), wheelPant([side * 1.25, -1.25, 0.32], 1.0));
    airframe.add(beam([side * 0.42, -0.62, 0.3], [side * 1.2, -1.12, 0.32], 0.16, 0.05, metalMaterial));
  }

  // Propeller: spinner, two blades and a translucent disc that takes over at speed.
  const propeller = new THREE.Group();
  propeller.position.set(0, -0.06, -3.33);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.19), orangeMaterial);
  const blades = new THREE.Group();
  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.9, 0.035).translate(0, side * 0.5, -0.05), metalMaterial);
    blade.rotation.y = side * 0.28;
    blades.add(blade);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshBasicMaterial({ color: '#d9d4c8', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  disc.position.z = -0.06;
  propeller.add(spinner, blades, disc);
  airframe.add(propeller);

  // Nav lights (red left, green right, white tail) and the fin-top beacon.
  const light = (colour, position) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: colour }));
    mesh.position.set(...position);
    airframe.add(mesh);
    return mesh;
  };
  light('#ff3b30', [-5.42, 0.92 + 5.42 * dihedral, -0.6]);
  light('#3dff8a', [5.42, 0.92 + 5.42 * dihedral, -0.6]);
  light('#ffffff', [0, 0.42, 4.4]);
  const beacon = light('#ff3b30', [0, 1.9, 4.2]);
  beacon.scale.setScalar(1.3);
  const antenna = beam([0, 0.92, 0.2], [0, 1.35, 0.6], 0.025, 0.025, metalMaterial);
  airframe.add(antenna);

  airframe.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  disc.castShadow = false;

  let propAngle = 0;
  return {
    root,
    /** Poses the model from the simulation: position, attitude, control surfaces, propeller, beacon. */
    update(body, controls, systems, dt) {
      root.position.set(body.position.x, body.position.y, body.position.z);
      root.quaternion.set(body.orientation.x, body.orientation.y, body.orientation.z, body.orientation.w);
      surfaces.leftAileron.rotation.x = controls.roll * 0.35;
      surfaces.rightAileron.rotation.x = -controls.roll * 0.35;
      surfaces.leftFlap.rotation.x = surfaces.rightFlap.rotation.x = controls.flaps * 0.6;
      surfaces.elevator.rotation.x = -controls.pitch * 0.42;
      surfaces.rudder.rotation.y = controls.yaw * 0.45;
      propAngle += systems.rpm * dt * Math.PI * 2 * 32;
      propeller.rotation.z = propAngle;
      const blur = THREE.MathUtils.smoothstep(systems.rpm, 0.3, 0.6);
      disc.material.opacity = 0.28 * blur;
      blades.visible = blur < 0.98;
      beacon.visible = body.time % 1.3 < 0.12;
    },
  };
}
