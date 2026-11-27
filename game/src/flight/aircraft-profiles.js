// The aircraft the player can fly, and everything around the flight model that differs between them: the
// chase camera's framing, the airspeed gauge's range, the tutorial's numbers, how hard a touchdown may be, the
// engine's voice, and which gate layout a mission uses. The Skerry is the original island hopper; the MiG-23 is
// a jet, so its missions are laid out with wider gates and longer legs (mission-catalog.js, layout 'jet').

import { MIG23_MLD, SKERRY_TW7 } from './aircraft-spec.js';

export const AIRCRAFT = Object.freeze({
  'skerry-tw7': Object.freeze({
    id: 'skerry-tw7',
    label: 'Skerry TW-7',
    blurb: 'Two-seat high-wing island hopper: slow, forgiving, short runway.',
    spec: SKERRY_TW7,
    layout: 'prop',
    voice: 'prop',
    camera: Object.freeze({ distance: 16, speedFrom: 30, speedSpan: 40, distancePerMs: 0.08, height: 5, lean: 5, ahead: 28, aheadPerMs: 0.25, aheadMax: 80, approachDistance: 3, approachAhead: 45, fovFrom: 45, fovTo: 80 }),
    gauge: Object.freeze({ min: 30, max: 180, step: 20, flap: [40, 85], normal: [50, 130], caution: [130, 160], never: 160 }),
    stallKnots: { clean: 50, flaps: 44 },
    tutorial: Object.freeze({ rotateKnots: 55, climbKnots: 60, cruisePercent: 60, approachKnots: 65 }),
    touchdownSink: [0.9, 1.6, 2.6, 4.2],
  }),
  'mig-23mld': Object.freeze({
    id: 'mig-23mld',
    label: 'MiG-23 MLD',
    blurb: 'Swing-wing jet flown with its wings forward: fast, heavy, needs the whole runway.',
    spec: MIG23_MLD,
    layout: 'jet',
    voice: 'jet',
    // Further back and higher for a 16.7 m airframe, looking further ahead at jet speeds; the field of view widens
    // between 90 and 220 m/s (175 to 430 kt) to carry the sense of speed without moving the camera.
    /** A release sight for Supply Drop crates (still-air impact point): at jet speed a crate flies on 200 m. */
    dropSight: true,
    camera: Object.freeze({ distance: 21, speedFrom: 70, speedSpan: 140, distancePerMs: 0.04, height: 6, lean: 7, ahead: 60, aheadPerMs: 0.35, aheadMax: 200, approachDistance: 5, approachAhead: 70, fovFrom: 90, fovTo: 220 }),
    gauge: Object.freeze({ min: 100, max: 700, step: 100, flap: [110, 230], normal: [140, 520], caution: [520, 650], never: 650 }),
    stallKnots: { clean: 128, flaps: 112 },
    tutorial: Object.freeze({ rotateKnots: 145, climbKnots: 200, cruisePercent: 55, approachKnots: 155 }),
    touchdownSink: [1.3, 2.1, 3.1, 4.8],
  }),
});

export const DEFAULT_AIRCRAFT = 'skerry-tw7';

/** The profile for an id, falling back to the Skerry. */
export const aircraftById = (id) => AIRCRAFT[id] ?? AIRCRAFT[DEFAULT_AIRCRAFT];
