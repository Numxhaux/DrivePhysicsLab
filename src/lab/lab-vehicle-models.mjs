export const DEFAULT_VEHICLE = 'mercedes300sl';
export const LAB_VEHICLE_MODELS = {
  [DEFAULT_VEHICLE]: {
    name: 'Mercedes-Benz 300 SL Gullwing',
    asset: new URL('../../assets/mercedes-300sl.glb', import.meta.url).href,
    archPaint: '300sl_paintjob',
    wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
    steering: { nodes: ['steering_wheel'], tilt: -.184 },
    // Calibrated to the sightline between the steering rim and the Gullwing's low roof.
    cabinEye: [-.318, 1.054, .344],
  },
};
