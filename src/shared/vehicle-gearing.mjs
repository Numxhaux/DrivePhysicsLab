const gearRatios = [0, 3.545, 2.158, 1.478, 1.129, .886, .74];
export const forwardGears = gearRatios.length - 1;

export function overallGearRatio(gear) {
  return 3.94 * (gear < 0 ? 3.333 : gearRatios[gear] || 0);
}
