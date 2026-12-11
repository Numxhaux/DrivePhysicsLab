// Constant-coefficient longitudinal Magic Formula, with typical road presets:
// https://www.mathworks.com/help/sdl/ref/tireroadinteractionmagicformula.html
// Shape is normalised to unit peak. The caller scales by D, load and tyre grip.
const samples = 256;
function road(label, B, C, peak, E) {
  const curve = Float64Array.from({ length: samples + 1 }, (_, i) => {
    const x = B * i / samples;
    return Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
  });
  return { label, peak, curve };
}

export const LAB_ROADS = Object.freeze({
  dry: road('Dry asphalt', 10, 1.9, 1, .97),
  wet: road('Wet asphalt', 12, 2.3, .82, 1),
  snow: road('Snow', 5, 2, .30, 1),
  ice: road('Ice', 4, 2, .10, 1),
});

function forceFraction(curve, absoluteSlip) {
  // Use the fully sliding value beyond 100% wheelspin.
  const index = Math.max(0, Math.min(absoluteSlip, 1)) * samples;
  const lower = Math.min(Math.floor(index), samples - 1);
  return curve[lower] + (index - lower) * (curve[lower + 1] - curve[lower]);
}

// A compact lateral tyre characteristic: quadratic rise to a smooth peak,
// followed by a gradual transition to the fully sliding friction level.
function lateralFraction(slipOverPeak, slidingFraction) {
  return slipOverPeak <= 1 ? slipOverPeak * (2 - slipOverPeak)
    : slidingFraction + (1 - slidingFraction) / (1 + (slipOverPeak - 1) ** 2);
}

export function lateralTireImpulse(across, speedScale, peakSlope, slidingFraction, peakImpulse, inverseMass) {
  if (!across) return 0;
  const speed = Math.abs(across);
  const peakSpeed = speedScale * peakSlope;
  let low = 0, high = Math.min(peakImpulse, speed / inverseMass);
  // Solve at the slip velocity after the impulse, including the near-zero
  // speed case where an explicit force could reverse the patch velocity.
  for (let i = 0; i < 14; i++) {
    const impulse = (low + high) * .5;
    const x = (speed - impulse * inverseMass) / peakSpeed;
    const fraction = lateralFraction(x, slidingFraction);
    if (impulse < fraction * peakImpulse) low = impulse;
    else high = impulse;
  }
  return -Math.sign(across) * (low + high) * .5;
}
// Backward Euler on one contact axis. The post-impulse slip stays between the
// free slip and the slip after using the whole friction budget. Illinois'
// bracketed secant also handles the falling branch of a pure-slip curve.
function solveSlip(freeSlip, response, forceAt) {
  if (!freeSlip || !response) return freeSlip;
  let low = Math.max(0, freeSlip - response), high = freeSlip;
  let below = low - freeSlip + response * forceAt(low);
  let above = response * forceAt(high);
  if (below >= 0) return low;
  if (above <= 0) return high;
  const tolerance = 1e-8 * Math.min(freeSlip, response);
  let lastSide = 0;
  for (let i = 0; i < 24; i++) {
    const slip = low + (high - low) * (-below / (above - below));
    const error = slip - freeSlip + response * forceAt(slip);
    if (Math.abs(error) <= tolerance || high - low <= tolerance) return slip;
    if (error < 0) {
      low = slip;
      below = error;
      if (lastSide < 0) above *= .5;
      lastSide = -1;
    } else {
      high = slip;
      above = error;
      if (lastSide > 0) below *= .5;
      lastSide = 1;
    }
  }
  return (low + high) * .5;
}

// Steady-state brush approximation with a parabolic contact pressure profile.
// The adhering tread deforms with independent longitudinal and lateral stiffness.
// The sliding remainder opposes patch motion. The two existing pure-slip curves
// specify the total force at equivalent brush deflection on each axis.
// Adhesion integral: Svendenius & Gäfvert, https://doi.org/10.1080/00423110412331282896
export function pavedTireImpulse(slipSpeed, across, speedScale, alongInvMass, sideInvMass,
  limit, lateralGrip, peakSlope, slidingFraction, curve, lockedWheel = false) {
  const force = { longitudinal: 0, lateral: 0 };
  if (!limit || (!slipSpeed && !across)) return force;
  const freeX = Math.abs(slipSpeed) / speedScale, freeY = Math.abs(across) / speedScale;
  const stiffnessX = samples * curve[1], stiffnessY = 2 / peakSlope;
  const responseX = limit * alongInvMass / speedScale, responseY = limit * sideInvMass / speedScale;

  function patchForce(longSlip, sideSlip) {
    if (!longSlip || !sideSlip) {
      force.longitudinal = forceFraction(curve, longSlip);
      force.lateral = lateralGrip * lateralFraction(sideSlip / peakSlope, slidingFraction);
      return;
    }
    // Demand is measured in units of each axis's peak friction force.
    const elasticX = stiffnessX * longSlip, elasticY = stiffnessY * sideSlip;
    const demand = Math.hypot(elasticX, elasticY);
    const capacityX = forceFraction(curve, demand / stiffnessX);
    const capacityY = lateralFraction(demand / 2, slidingFraction);
    // A locked wheel dragged along the road has no rolling tread entering the patch,
    // even when the low-speed regularisation makes its numerical slip ratio small.
    const stickingLength = lockedWheel ? 0 : Math.max(0, 1 - demand / 3);
    const adhesion = Math.min(demand * stickingLength * stickingLength, capacityX, capacityY);
    const slideX = capacityX - adhesion, slideY = lateralGrip * (capacityY - adhesion);
    // Intersect the slip direction with the remaining sliding-friction ellipse.
    const denominator = Math.hypot(longSlip * slideY, sideSlip * slideX);
    const slideGain = denominator > 0 ? slideX * slideY / denominator : 0;
    force.longitudinal = adhesion * (elasticX / demand) + slideGain * longSlip;
    force.lateral = lateralGrip * adhesion * (elasticY / demand) + slideGain * sideSlip;
  }

  function solveAtLateralSlip(sideSlip) {
    const longSlip = solveSlip(freeX, responseX, x => {
      patchForce(x, sideSlip);
      return force.longitudinal;
    });
    patchForce(longSlip, sideSlip);
    return force.lateral;
  }
  const sideSlip = solveSlip(freeY, responseY, solveAtLateralSlip);
  solveAtLateralSlip(sideSlip);
  force.longitudinal *= Math.sign(slipSpeed) * limit;
  force.lateral *= -Math.sign(across) * limit;
  return force;
}
