// The First flight tutorial: one instruction at a time, each cleared by actually doing it, from opening the
// throttle to braking to a stop. The speeds come from the aircraft profile, so the same lesson teaches the
// Skerry's 55 knot rotation and the MiG's 145.

/** The ten steps for an aircraft's numbers: { rotateKnots, climbKnots, cruisePercent, approachKnots }. */
function stepsFor(n) {
  return [
    { title: 'Open the throttle', hint: 'Hold R (or scroll the wheel up) to full power', done: (s) => s.controls.throttle > 0.85 },
    { title: `Lift off at ${n.rotateKnots} knots`, hint: `When SPD reads ${n.rotateKnots}, hold S or drag the mouse down to raise the nose`, done: (s) => s.body.heightAboveGround > 8 },
    { title: 'Climb to 300 feet', hint: `Keep the speed above ${n.climbKnots} knots: W lowers the nose, S raises it`, done: (s) => s.body.heightAboveGround > 90 },
    { title: 'Fly through the orange gate', hint: 'Steer with A and D; the orange bracket marks the gate', done: (s) => s.run.nextGate >= 1 },
    { title: 'Bank left for the next gate', hint: 'Hold A to bank, then pull S gently so the turn does not sink', done: (s) => s.run.nextGate >= 2 },
    { title: 'Ease back to save fuel', hint: `Press F to bring the throttle near ${n.cruisePercent} % and follow the gates`, done: (s) => s.run.nextGate >= 3 && s.controls.throttle < n.cruisePercent / 100 + 0.15 },
    { title: 'Turn right and line up with runway 27', hint: 'Come round over the sea and fly through the final gate toward the field', done: (s) => s.run.nextGate >= 4 },
    { title: 'Lower the flaps and descend', hint: `Press X twice for full flaps and hold about ${n.approachKnots} knots; two white and two red PAPI lights mean on slope`, done: (s) => s.controls.flapNotch >= 1 && s.body.heightAboveGround < 40 },
    { title: 'Touch down gently', hint: 'Throttle to idle over the runway, and just before the wheels touch raise the nose a little with S', done: (s) => s.run.touchdown !== null },
    { title: 'Brake to a stop', hint: 'Hold Space until the aircraft stops', done: (s) => s.run.phase === 'complete' },
  ];
}

const DEFAULT_NUMBERS = Object.freeze({ rotateKnots: 55, climbKnots: 60, cruisePercent: 60, approachKnots: 65 });

export function createTutorialCoach(numbers = DEFAULT_NUMBERS) {
  const steps = stepsFor(numbers);
  return { step: 0, total: steps.length, justAdvanced: false, steps };
}

/** Advances past every step whose condition now holds; returns the current prompt or null when finished. */
export function updateTutorialCoach(coach, situation) {
  coach.justAdvanced = false;
  while (coach.step < coach.steps.length && coach.steps[coach.step].done(situation)) {
    coach.step += 1;
    coach.justAdvanced = true;
  }
  return currentPrompt(coach);
}

export function currentPrompt(coach) {
  if (coach.step >= coach.steps.length) return null;
  const step = coach.steps[coach.step];
  return { title: step.title, hint: step.hint, number: coach.step + 1, total: coach.steps.length };
}
