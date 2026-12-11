import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  DEFAULT_VEHICLE, LAB_VEHICLE_MODELS, LabVehicleDynamics, PhysicsVehicle, RAPIER,
  createWorld, initPhysics, prepareLabVehicle, syncVehicleModel,
} from '../index.mjs';

const status = document.getElementById('status');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#b9d3e5');
const camera = new THREE.PerspectiveCamera(50, 1, .05, 250);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
document.body.append(renderer.domElement);

function resize() {
  const height = Math.max(1, window.innerHeight - document.querySelector('header').offsetHeight);
  renderer.setSize(window.innerWidth, height);
  camera.aspect = window.innerWidth / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const sun = new THREE.DirectionalLight('#fff4e5', 2);
sun.position.set(-8, 14, 5);
scene.add(sun, new THREE.HemisphereLight('#edf5ff', '#474757', 2));
const grid = new THREE.GridHelper(160, 160, '#6e828f', '#889ba7');
scene.add(grid);

try {
  await initPhysics();
  const world = createWorld();
  const ground = world.createCollider(RAPIER.ColliderDesc.cuboid(80, .1, 80).setTranslation(0, -.1, 0));
  ground.userData = { surface: 'paved' };
  world.step();

  const profile = LAB_VEHICLE_MODELS[DEFAULT_VEHICLE];
  const { scene: model } = await new GLTFLoader().loadAsync(profile.asset);
  const visual = prepareLabVehicle(model, profile);
  scene.add(visual.root);

  const spawn = { x: 0, y: 0, z: 0 };
  const car = new PhysicsVehicle(world, spawn, {
    dynamics: new LabVehicleDynamics(visual.geometry),
    tuning: { drivetrain: 'rwd' },
  });
  const keys = new Set();
  window.addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) car.reset(spawn);
    if (event.code === 'Space') event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  const step = 1 / 120;
  const cameraOffset = new THREE.Vector3();
  const target = new THREE.Vector3();
  let lastTime, accumulator = 0;
  renderer.setAnimationLoop(now => {
    const dt = lastTime === undefined ? 0 : Math.min(.1, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += dt;
    while (accumulator >= step) {
      car.step(step, {
        gas: keys.has('KeyW'),
        brake: keys.has('KeyS'),
        turn: Number(keys.has('KeyA')) - Number(keys.has('KeyD')),
        handbrake: keys.has('Space'),
      });
      accumulator -= step;
    }
    syncVehicleModel(visual, car, dt);
    target.set(car.x, car.y, car.z);
    cameraOffset.set(-4, 3, 7).applyAxisAngle(THREE.Object3D.DEFAULT_UP, car.yaw);
    camera.position.copy(target).add(cameraOffset);
    camera.lookAt(target);
    status.value = Math.round(Math.abs(car.speed) * 3.6) + ' km/h';
    renderer.render(scene, camera);
  });
} catch (error) {
  status.value = 'The Three.js example could not start.';
  console.error(error);
}
