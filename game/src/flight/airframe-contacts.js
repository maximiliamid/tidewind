// What happens when the airframe (not the wheels) meets the world. A firm hit, or any hit on the propeller,
// nose or cabin, is a crash with a cause the debrief can name ("The right wingtip hit North Saltstack at
// 92 kt"). A glancing touch is a scrape: the aircraft is pushed clear and takes damage. Touching the sea at
// speed is a ditching.

import { MS_TO_KNOTS } from '../core/math-utils.js';
import { addScaled, cross, dot, rotateVec, setVec, vec3 } from '../core/vector-math.js';
import { addDamage } from './aircraft-systems.js';
import { worldAngularVelocity } from './flight-dynamics.js';

const offset = vec3();
const point = vec3();
const spin = vec3();
const rates = vec3();
const pointVelocity = vec3();
const normal = vec3();
const ground = {};
const hit = { name: '', nx: 0, ny: 1, nz: 0, depth: 0 };

/** The contact verdict for this step, reused between calls. */
export function createContactReport() {
  return { kind: '', pointLabel: '', surfaceName: '', speedKnots: 0, impactSpeed: 0, x: 0, y: 0, z: 0 };
}

/**
 * Checks every hull point against the sea, the ground and the obstacles. Returns the report with kind
 * 'crash', 'scrape' or '' (clear). A scrape has already moved the body clear and added damage.
 */
export function checkAirframeContacts(body, systems, world, spec, report) {
  report.kind = '';
  worldAngularVelocity(body, rates);
  for (let i = 0; i < spec.hull.length; i += 1) {
    const hullPoint = spec.hull[i];
    const o = hullPoint.offset;
    const s = hullPoint.swept ?? o;
    const k = hullPoint.swept ? systems.wingSweep ?? 0 : 0;
    rotateVec(offset, body.orientation, setVec(offset, o[0] + (s[0] - o[0]) * k, o[1] + (s[1] - o[1]) * k, o[2] + (s[2] - o[2]) * k));
    setVec(point, body.position.x + offset.x, body.position.y + offset.y, body.position.z + offset.z);
    world.groundAt(point.x, point.z, ground);
    let surfaceName = '';
    let depth = 0;
    if (point.y < 0 && ground.height < 0) {
      surfaceName = 'the sea';
      depth = -point.y;
      setVec(normal, 0, 1, 0);
    } else if (point.y < ground.height) {
      surfaceName = ground.surface.label;
      depth = ground.height - point.y;
      setVec(normal, ground.nx, ground.ny, ground.nz);
    } else if (world.obstacleAt(point.x, point.y, point.z, hit)) {
      surfaceName = hit.name;
      depth = hit.depth;
      setVec(normal, hit.nx, hit.ny, hit.nz);
    } else {
      continue;
    }
    cross(spin, rates, offset);
    setVec(pointVelocity, body.velocity.x + spin.x, body.velocity.y + spin.y, body.velocity.z + spin.z);
    const speed = Math.hypot(pointVelocity.x, pointVelocity.y, pointVelocity.z);
    const intoSurface = -dot(pointVelocity, normal);
    report.pointLabel = hullPoint.label;
    report.surfaceName = surfaceName;
    report.speedKnots = speed * MS_TO_KNOTS;
    report.impactSpeed = Math.max(0, intoSurface);
    report.x = point.x;
    report.y = point.y;
    report.z = point.z;

    const water = surfaceName === 'the sea';
    const firm = intoSurface > 7 || (hullPoint.fatal && (intoSurface > 2.5 || speed > 12)) || (water && speed > 4);
    if (firm) {
      report.kind = 'crash';
      return report;
    }
    // A glancing touch: push the airframe clear, kill the speed into the surface, take damage.
    addScaled(body.position, normal, depth + 0.05);
    if (intoSurface > 0) addScaled(body.velocity, normal, intoSurface * 1.25);
    body.velocity.x *= 0.985;
    body.velocity.z *= 0.985;
    addDamage(systems, 'airframe', 0.06 + intoSurface * 0.05 + speed * 0.0015, `${hullPoint.label} scraped ${surfaceName}`);
    report.kind = 'scrape';
  }
  return report;
}
