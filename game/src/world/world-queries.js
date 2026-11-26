// The physical world the flight model asks questions of: ground height and surface, wind, air density and
// obstacles. Built once from the height field and the obstacle colliders; no rendering here.

import { DEG, clamp } from '../core/math-utils.js';
import { fractalNoise } from '../core/seeded-noise.js';
import { PREVAILING_WIND } from './island-layout.js';
import { sampleGround } from './island-terrain.js';
import { obstacleContact } from './obstacle-colliders.js';

/** The world interface for the simulation. `wind` may be overridden per mission. */
export function createWorldQueries(field, colliders) {
  const world = {
    field,
    colliders,
    time: 0,
    wind: { fromDeg: PREVAILING_WIND.fromDeg, speed: PREVAILING_WIND.speed, gust: PREVAILING_WIND.gust },
    groundAt(x, z, out) {
      return sampleGround(field, x, z, out);
    },
    airDensity(altitude) {
      return 1.225 * Math.exp(-Math.max(0, altitude) / 8500);
    },
    /** Wind velocity (the direction the air moves) at a position and time, weaker near the ground. */
    windAt(position, t, out) {
      const from = world.wind.fromDeg * DEG;
      const gust = world.wind.gust * fractalNoise(t * 0.21 + position.x * 0.002, position.z * 0.002, 404, 3);
      const height = Math.max(0.5, position.y - Math.max(0, sampleGround(field, position.x, position.z, scratch).height));
      const profile = clamp(Math.log(height / 0.3) / Math.log(60 / 0.3), 0.25, 1.15);
      const speed = Math.max(0, (world.wind.speed + gust) * profile);
      out.x = -Math.sin(from) * speed;
      out.y = 0;
      out.z = Math.cos(from) * speed;
      return out;
    },
    obstacleAt(x, y, z, hit) {
      return obstacleContact(colliders, x, y, z, world.time, hit);
    },
  };
  return world;
}

const scratch = {};
