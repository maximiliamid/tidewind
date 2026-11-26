// Particle feedback for what just happened: tyre smoke on touchdown, sparks on a scrape, spray when the sea
// is hit, fire, smoke and debris on a crash, a smoke trail from a damaged engine, and a ring of light when a
// gate is flown. One pooled point cloud with a soft round sprite drawn in the shader.

import * as THREE from 'three';

const MAX = 1400;

const KINDS = {
  dust: { colour: '#d8d2c4', size: 3.2, life: 1.6, speed: 2.5, rise: 0.6, drag: 1.6, alpha: 0.55 },
  spark: { colour: '#ffcf7a', size: 0.7, life: 0.55, speed: 14, rise: -4, drag: 0.6, alpha: 1 },
  spray: { colour: '#e9f4f4', size: 3.5, life: 1.8, speed: 9, rise: -6, drag: 0.8, alpha: 0.75 },
  fire: { colour: '#ff8a3a', size: 4.5, life: 1.2, speed: 4, rise: 3, drag: 1.2, alpha: 0.9 },
  smoke: { colour: '#4a4c50', size: 7, life: 5, speed: 2, rise: 3.2, drag: 0.7, alpha: 0.55 },
  debris: { colour: '#e8e2d4', size: 1.1, life: 2.4, speed: 16, rise: -9.8, drag: 0.3, alpha: 1 },
  trail: { colour: '#5c5f63', size: 2.6, life: 2.4, speed: 0.6, rise: 0.8, drag: 0.5, alpha: 0.4 },
  gate: { colour: '#ff9a5a', size: 1.6, life: 0.9, speed: 18, rise: 0, drag: 2.2, alpha: 0.9 },
  flare: { colour: '#f39a5c', size: 6, life: 6.5, speed: 0.8, rise: 2.4, drag: 0.12, alpha: 0.5 },
};

for (const kind of Object.values(KINDS)) kind.rgb = new THREE.Color(kind.colour);

export function createFlightEffects(scene) {
  const positions = new Float32Array(MAX * 3);
  const colours = new Float32Array(MAX * 3);
  const sizes = new Float32Array(MAX);
  const alphas = new Float32Array(MAX);
  const particles = Array.from({ length: MAX }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, kind: KINDS.dust }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('colour', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 colour;
      attribute float size;
      attribute float alpha;
      varying vec3 vColour;
      varying float vAlpha;
      void main() {
        vColour = colour;
        vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * 900.0 / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColour;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        gl_FragColor = vec4(vColour, vAlpha * (1.0 - d * d));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  scene.add(points);
  let cursor = 0;

  function emit(kindName, x, y, z, count, spread = 1, vx = 0, vy = 0, vz = 0) {
    const kind = KINDS[kindName];
    for (let i = 0; i < count; i += 1) {
      const p = particles[cursor];
      cursor = (cursor + 1) % MAX;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = kind.speed * (0.4 + Math.random() * 0.6) * spread;
      Object.assign(p, {
        alive: true,
        kind,
        age: 0,
        life: kind.life * (0.7 + Math.random() * 0.6),
        x: x + (Math.random() - 0.5) * spread,
        y,
        z: z + (Math.random() - 0.5) * spread,
        vx: vx + Math.sin(phi) * Math.cos(theta) * speed,
        vy: vy + Math.abs(Math.cos(phi)) * speed * 0.6,
        vz: vz + Math.sin(phi) * Math.sin(theta) * speed,
      });
    }
  }

  return {
    emit,
    /** A ring burst in the plane of a gate. */
    gateBurst(centre, normal, radius) {
      const side = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(side, normal).normalize();
      for (let i = 0; i < 48; i += 1) {
        const a = (i / 48) * Math.PI * 2;
        const dx = side.x * Math.cos(a) + up.x * Math.sin(a);
        const dy = side.y * Math.cos(a) + up.y * Math.sin(a);
        const dz = side.z * Math.cos(a) + up.z * Math.sin(a);
        emit('gate', centre.x + dx * radius, centre.y + dy * radius, centre.z + dz * radius, 1, 0.3, dx * 10, dy * 10, dz * 10);
      }
    },
    clear() {
      for (const p of particles) p.alive = false;
    },
    update(dt) {
      for (let i = 0; i < MAX; i += 1) {
        const p = particles[i];
        if (p.alive) {
          p.age += dt;
          if (p.age >= p.life) p.alive = false;
          const k = p.kind;
          const drag = Math.exp(-k.drag * dt);
          p.vx *= drag;
          p.vz *= drag;
          p.vy = p.vy * drag + k.rise * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
        }
        const t = p.alive ? p.age / p.life : 1;
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;
        const rgb = p.kind.rgb;
        colours[i * 3] = rgb.r;
        colours[i * 3 + 1] = rgb.g;
        colours[i * 3 + 2] = rgb.b;
        sizes[i] = p.alive ? p.kind.size * (0.6 + t * 1.4) : 0;
        alphas[i] = p.alive ? p.kind.alpha * (1 - t) : 0;
      }
      for (const name of ['position', 'colour', 'size', 'alpha']) geometry.attributes[name].needsUpdate = true;
    },
  };
}
