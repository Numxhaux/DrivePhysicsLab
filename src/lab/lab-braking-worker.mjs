import { PhysicsVehicle, RAPIER, createWorld, initPhysics } from '../shared/physics.mjs';
import { LabVehicleDynamics } from './lab-vehicle-dynamics.mjs';
import { LAB_ROADS } from './lab-tires.mjs';

function brakingDistance(geometry, tuning) {
  const dt = 1 / 120, startSpeed = 80 / 3.6, endSpeed = 5 / 3.6;
  const world = createWorld();
  let car;
  try {
    const ground = world.createCollider(RAPIER.ColliderDesc.cuboid(2000, .2, 2000).setTranslation(0, -.2, 0));
    ground.userData = { surface: 'paved' };
    world.step();
    const dynamics = new LabVehicleDynamics(geometry);
    car = new PhysicsVehicle(world, { x: 0, y: 0, z: 0 }, { dynamics, tuning });
    for (let i = 0; i < 420; i++) car.step(dt);
    if (car.grounded !== 4) return null;
    car.setVelocity({ x: 0, y: 0, z: -startSpeed });
    for (const [i, wheel] of geometry.wheels.entries()) {
      dynamics.wheels[i].omega = startSpeed / (wheel.radius ?? geometry.radius);
    }
    const startDistance = car.distance;
    let speed = startSpeed;
    for (let i = 0; i < 120 / dt; i++) {
      const previousSpeed = speed, previousDistance = car.distance;
      car.step(dt, { brake: true });
      speed = Math.hypot(car.velocity.x, car.velocity.z);
      if (!Number.isFinite(speed) || car.upY <= 0) return null;
      if (speed <= endSpeed) {
        const fraction = (previousSpeed - endSpeed) / (previousSpeed - speed);
        return previousDistance - startDistance + fraction * (car.distance - previousDistance);
      }
    }
    return null;
  } finally {
    car?.dispose();
    world.free();
  }
}

self.onmessage = async ({ data: { geometry, tuning } }) => {
  try {
    await initPhysics();
    const distances = {};
    for (const roadCondition of Object.keys(LAB_ROADS)) {
      distances[roadCondition] = brakingDistance(geometry, { ...tuning, roadCondition });
    }
    self.postMessage({ distances });
  } catch {
    self.postMessage({ error: true });
  }
};
