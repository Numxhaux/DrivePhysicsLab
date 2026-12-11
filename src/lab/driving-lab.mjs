import * as THREE from 'three';
import { buttonVariants, inputStyles } from './driving-lab-ui.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CabinMotion, gearLabel } from '../shared/cabin-motion.mjs';
import { HIGH_SPEED_STEERING_KPH, PhysicsVehicle, RAPIER, createWorld, initPhysics } from '../shared/physics.mjs';
import { DEFAULT_VEHICLE, LAB_VEHICLE_MODELS } from './lab-vehicle-models.mjs';
import { prepareLabVehicle, prepareMappedVehicle, syncVehicleModel } from './vehicle-rig.mjs';
import { disposeModelGraphics, readCarFile, savedModels, saveModel, suggestWheels } from './lab-model-import.mjs';
import { LIMITS, OPEN_PAD_LIMITS, OPEN_PAD_STATIONS, STATIONS, buildTrack } from './lab-track.mjs';
import { LabAirflow } from './lab-airflow.mjs';
import { aeroDefaults } from './lab-aerodynamics.mjs';
import { VehicleSkeleton } from './lab-skeleton.mjs';
import { WheelDiagnostics, hubSlipAngle } from './wheel-diagnostics.mjs';
import { VehicleInterpolation } from './vehicle-interpolation.mjs';
import { LAB_DRIFT_SETUP, LAB_DRIVETRAINS, LAB_MASS_KG, LAB_VEHICLE_DEFAULTS, MAX_SPEED_LIMIT_KPH, LabVehicleDynamics, bodySideslip } from './lab-vehicle-dynamics.mjs';
import { LAB_DAMPERS } from './lab-dampers.mjs';
import { LAB_ROADS } from './lab-tires.mjs';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const openPad = new URLSearchParams(location.search).get('track') === 'open-pad';
const stations = openPad ? OPEN_PAD_STATIONS : STATIONS;
const limits = openPad ? OPEN_PAD_LIMITS : LIMITS;
const resetBoundary = openPad ? OPEN_PAD_LIMITS.right : 200;
const trackSwitch = byId('track-switch');
if (openPad) {
  byId('track-title').textContent = 'Keng asfalt poligon';
  trackSwitch.href = location.pathname;
  trackSwitch.textContent = 'Asosiy poligonga qaytish';
}
let updateTrackLighting;
const loading = byId('loading');
const pauseButton = byId('pause');
const skeletonButton = byId('skeleton');
const skeletonPanel = byId('skeleton-panel');
const probeWheel = byId('probe-wheel');
const showForces = byId('show-forces');
const showAirflow = byId('show-airflow');
const airReadings = byId('air-readings');
const aeroArea = byId('aero-area');
const showLoads = byId('show-loads');
const showGrip = byId('show-grip');
const slipKey = byId('slip-key');
const diagnostics = new WheelDiagnostics();
const forceLegend = byId('force-legend');
const probeLoad = byId('probe-load'), probeAngle = byId('probe-angle'), probeRpm = byId('probe-rpm');
const axesCanvas = byId('skeleton-axes');
const axesContext = axesCanvas.getContext('2d');
const massHeight = byId('mass-height');
const scaleBar = byId('ortho-scale');
const vehicleSelect = byId('vehicle-model');
const models = { ...LAB_VEHICLE_MODELS };
const importButton = byId('import-car');
const drivingModeSelect = byId('driving-mode');
const drivetrainSelect = byId('drivetrain');
const tractionToggle = byId('traction-control');
const tractionPanel = byId('traction-settings');
const engineSelect = byId('engine-mode');
const roadSelect = byId('road-condition');
const brakeTrial = byId('brake-trial');
const brakeDistances = byId('brake-distances');
let brakeWorker;
for (const [value, { label }] of Object.entries(LAB_ROADS)) roadSelect.add(new Option(label, value));
const damperSelect = byId('damper-profile');
const damperDetail = byId('damper-detail');
for (const [value, { label }] of Object.entries(LAB_DAMPERS)) damperSelect.add(new Option(label, value));
for (const [id, { name }] of Object.entries(LAB_VEHICLE_MODELS)) vehicleSelect.add(new Option(name, id));
const runState = byId('run-state');
const status = byId('settings-status');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const metric = Object.fromEntries(['speed', 'ground-speed', 'gear', 'acceleration', 'steering-angle', 'contacts', 'roll-angle', 'drift-angle']
  .map(id => [id, byId(id)]));
const { clamp, degToRad, radToDeg } = THREE.MathUtils;
const storageKey = 'drive-physics-lab.settings.v1';
const physicsModel = 'calibrated-v6';
const stepTime = 1 / 120;

const percent = value => Math.round(value * 100) + '%';
const fixed = (digits, unit = '') => value => value.toFixed(digits) + unit;
const degrees = fixed(0, '°');
const meters = fixed(2, ' m');
const tractionControls = [
  ['targetSlip', 'Gazdagi sirpanish maqsadi', .02, .60, .01, percent, 'range',
    'Foizni kamaytirsang, motor momenti ertaroq pasayadi. Yonlab sirpanishda TCS g‘ildirakning yo‘lga nisbatan yonlama tezligini ham hisobga oladi.'],
];
const displacementControls = [
  ['engineLiters', 'Motor hajmi', 1, 6, .1, fixed(1, ' L')],
  ['drive', 'Dvigatel kuchi', .55, 1.65, .05, percent],
];
const speedLimitControl = ['speedLimitKph', 'Tezlik chegarasi (km/soat)', 1, MAX_SPEED_LIMIT_KPH, 1, fixed(0), 'number'];
const ratedEngineControls = [
  ['peakTorqueNm', 'Maksimal aylanish momenti (N·m)', 1, 5000, 1, fixed(0), 'number'],
  ['peakPowerPs', 'Maksimal quvvat (ot kuchi, PS)', 1, 3000, 1, fixed(0), 'number'],
];
const driftControls = [
  ['rearPeakSlipDeg', 'Orqa shina eng katta yon kuchga yetadigan burchak (°)', 4, 20, 1, degrees, 'number'],
  ['rearSlideGripPct', 'To‘liq sirpanishda qoladigan orqa yon ilashish (%)', 30, 100, 1, fixed(0), 'number'],
  ['rearDiffLockPct', 'Gazda orqa differensial bloklanishi (%)', 0, 100, 1, fixed(0), 'number'],
];
const steeringSpeedControl = ['steeringSpeedReduction', 'Tezlikda rul qisqarishi', 0, 2, .05,
  value => value === LAB_VEHICLE_DEFAULTS.steeringSpeedReduction ? '100% · Avtomatik' : percent(value)];
const aeroControls = [
  ['windSpeed', 'Shamol tezligi', 0, 30, .5, fixed(1, ' m/s')],
  ['windBearing', 'Shamol yo‘nalishi', 0, 360, 5, degrees, 'range', 'Havo 0° da shimolga, 90° da sharqqa harakat qiladi.'],
  ['dragCoefficient', 'Qarshilik koeffitsiyenti Cd', .1, 1.5, .001, fixed(3)],
  ['frontLiftCoefficient', 'Old o‘q Cl', -1.5, 1, .001, fixed(3)],
  ['rearLiftCoefficient', 'Orqa o‘q Cl', -2.5, 1, .001, fixed(3)],
];
const physicsGroups = [
  ['aero-controls', aeroControls],
  ['stability-controls', [
    ['rollAssist', 'Ag‘darilishga qarshi yordam', 0, 1, .05, percent],
  ]],
  ['mass-controls', [
    ['mass', 'Mashina massasi (kg)', LAB_MASS_KG.min, LAB_MASS_KG.max, 1, fixed(0, ' kg'), 'text'],
    ['frontWeight', 'Og‘irlik markazining bo‘ylama joylashuvi', .35, .65, .01, percent],
    ['centerHeight', 'Og‘irlik markazi balandligi', .44, .82, .01, meters],
  ]],
  ['handling-controls', [
    ['brake', 'Tormoz kuchi', .55, 1.55, .05, percent],
    ['steering', 'Rul burchagi', .6, 1.35, .05, percent],
    steeringSpeedControl,
    ['highSpeedSteering', 'Yuqori tezlikda rul burchagi', .5, 2, .05, percent, 'range',
      `Ta’siri ${HIGH_SPEED_STEERING_KPH.start} km/soatdan boshlanadi, ${HIGH_SPEED_STEERING_KPH.full} km/soatdan to‘liq ishlaydi.`],
    ['grip', 'Shina ilashish koeffitsiyenti (μ)', .45, 1.35, .01, fixed(2)],
  ]],
  ['suspension-controls', [
    ['frontSpring', 'Old prujina', 28, 65, 1, fixed(0, ' N/mm')],
    ['rearSpring', 'Orqa prujina', 25, 60, 1, fixed(0, ' N/mm')],
    ['compression', 'Siqilishdagi qarshilik', 600, 4500, 100, fixed(0, ' N·s/m')],
    ['rebound', 'Qaytishdagi qarshilik', 800, 5500, 100, fixed(0, ' N·s/m')],
    ['frontAntiRoll', 'Old stabilizator', 0, 20, 1, fixed(0, ' N/mm')],
    ['rearAntiRoll', 'Orqa stabilizator', 0, 20, 1, fixed(0, ' N/mm')],
  ]],
];

const defaultCameras = {
  chase: { fov: 53, distance: 7.4, height: 3.2, yaw: -23, response: 7.5, shake: .55 },
  cabin: { fov: 75, distance: 0, height: 0, yaw: 0, pitch: -3, response: 18, shake: .7 },
  orbit: { fov: 52 },
  top: { zoom: 1 },
  side: { zoom: 1 },
};

const drawingZoom = ['zoom', 'Chizma masshtabi', .6, 1.5, .05, percent];
const cameraModes = {
  chase: {
    name: 'Orqadan kuzatuv',
    controls: [
      ['distance', 'Masofa', 3.5, 13, .1, meters],
      ['height', 'Balandlik', 1.25, 8, .05, meters],
      ['yaw', 'Yon burchak', -55, 55, 1, degrees],
      ['response', 'Kuzatuv tezligi', 1.5, 15, .5, fixed(1, ' / s')],
      ['shake', 'Tebranish', 0, 1.5, .05, percent],
    ],
  },
  cabin: {
    name: 'Haydovchi ko‘rinishi',
    controls: [
      ['distance', 'O‘rindiq surilishi', -.2, .25, .01, meters],
      ['height', 'O‘rindiq balandligi', -.17, .14, .01, meters],
      ['yaw', 'Yon burchak', -65, 65, 1, degrees],
      ['pitch', 'Qiyalik', -28, 12, 1, degrees],
      ['response', 'Kuzatuv tezligi', 5, 35, 1, fixed(0, ' / s')],
      ['shake', 'Tebranish', 0, 1.5, .05, percent],
    ],
  },
  orbit: { name: 'Erkin ko‘rinish', controls: [] },
  top: { name: 'Tepadan · ortografik', controls: [drawingZoom], orthographic: true },
  side: { name: 'Yondan · ortografik', controls: [drawingZoom], orthographic: true },
};

const lens = ['fov', 'Ko‘rish maydoni', 35, 105, 1, degrees];
function cameraControls(name) {
  const { orthographic, controls } = cameraModes[name];
  return orthographic ? controls : [lens, ...controls];
}
const demoTuning = { ...LAB_VEHICLE_DEFAULTS, drivetrain: 'rwd' };
const physics = { ...demoTuning };
let drivingMode = 'normal';
let inactiveDrivingSetup = { ...LAB_DRIFT_SETUP };
const cameras = Object.fromEntries(Object.entries(defaultCameras).map(([name, values]) => [name, { ...values }]));
const loader = new GLTFLoader();
const loadedVehicles = new Map();
let mode = 'chase';
let stationIndex = 0;
let vehicleId = DEFAULT_VEHICLE;
let vehicle;
let world;
let visual;
let renderer;
let controls;
let paused = false;
let simulationTime = 0;
let accumulator = 0;
let lastFrame = 0;
let filteredAcceleration = 0;
let lastTelemetry = -Infinity;

const scene = new THREE.Scene();
const perspectiveCamera = new THREE.PerspectiveCamera(53, 1, .035, 900);
const drawingCamera = new THREE.OrthographicCamera(-4, 4, 4, -4, .035, 900);
let camera = perspectiveCamera;
const drawingBackground = new THREE.Color('#252a2e');
const drawingGrid = new THREE.GridHelper(32, 64, '#50585d', '#353c41');
drawingGrid.layers.set(1);
drawingGrid.material.fog = false;
drawingGrid.material.toneMapped = false;
scene.add(drawingGrid);
let viewportWidth = 1, viewportHeight = 1;
const axisBasis = new THREE.Quaternion();
const axisVector = new THREE.Vector3();
const cabinMotion = new CabinMotion();
const interpolation = new VehicleInterpolation();
const keys = new Set();
const skeletonVisible = { cabin: false, exterior: true };
const cabinPosition = new THREE.Vector3();
const cabinRotation = new THREE.Quaternion();
const cameraGoal = new THREE.Vector3();
const lookGoal = new THREE.Vector3();
const followLook = new THREE.Vector3();
const cameraDirection = new THREE.Vector3();
const localRotation = new THREE.Quaternion();
const localAngles = new THREE.Euler(0, 0, 0, 'YXZ');

function restoreValues(target, values, definitions) {
  for (const [key, , min, max, increment] of definitions) {
    const value = values?.[key];
    if (!Number.isFinite(value)) continue;
    target[key] = Number(clamp(min + Math.round((value - min) / increment) * increment, min, max).toFixed(4));
  }
}

function issueStatus(message) {
  status.textContent = message;
}

function drivingSetup(values) {
  return Object.fromEntries(Object.keys(LAB_DRIFT_SETUP).map(key => [key, values[key]]));
}

function restoreDrivingMode(saved) {
  // The old one-way preset saved its values without recording the previous setup.
  const legacyDrift = !saved.driving && Object.entries(LAB_DRIFT_SETUP)
    .every(([key, value]) => saved.physics?.[key] === value);
  drivingMode = saved.driving?.mode === 'drift' || legacyDrift ? 'drift' : 'normal';
  const inDrift = drivingMode === 'drift';
  inactiveDrivingSetup = drivingSetup(inDrift ? demoTuning : LAB_DRIFT_SETUP);
  const inactive = inDrift ? saved.driving?.normal : saved.driving?.drift;
  if (Object.hasOwn(LAB_DRIVETRAINS, inactive?.drivetrain)) inactiveDrivingSetup.drivetrain = inactive.drivetrain;
  if (typeof inactive?.tractionControl === 'boolean') inactiveDrivingSetup.tractionControl = inactive.tractionControl;
  restoreValues(inactiveDrivingSetup, inactive, [steeringSpeedControl, ...driftControls]);
}

function restorePhysics(saved) {
  let savedPhysics = saved.physics;
  if (saved.physicsModel === 'calibrated-v1' && savedPhysics) {
    const previousDefaults = { frontSpring: 35, rearSpring: 30, compression: 1800, rebound: 2600 };
    savedPhysics = { ...savedPhysics };
    for (const [key, previous] of Object.entries(previousDefaults)) {
      if (savedPhysics[key] === previous) savedPhysics[key] = LAB_VEHICLE_DEFAULTS[key];
    }
  } else if (!saved.physicsModel && savedPhysics) {
    const { grip, spring, damping } = savedPhysics;
    savedPhysics = {
      ...savedPhysics,
      grip: LAB_VEHICLE_DEFAULTS.grip * grip,
      frontSpring: LAB_VEHICLE_DEFAULTS.frontSpring * spring / 28,
      rearSpring: LAB_VEHICLE_DEFAULTS.rearSpring * spring / 28,
      compression: LAB_VEHICLE_DEFAULTS.compression * damping,
      rebound: LAB_VEHICLE_DEFAULTS.rebound * damping,
    };
  }
  Object.assign(physics, aeroDefaults);
  restoreValues(physics, savedPhysics, physicsGroups.flatMap(([, definitions]) => definitions));
  restoreValues(physics, { ...LAB_VEHICLE_DEFAULTS, ...savedPhysics }, driftControls);
  physics.tractionControl = savedPhysics?.tractionControl === true;
  physics.targetSlip = LAB_VEHICLE_DEFAULTS.targetSlip;
  restoreValues(physics, savedPhysics, tractionControls);
  physics.engineMode = savedPhysics?.engineMode === 'rated' ? 'rated' : 'displacement';
  restoreValues(physics, savedPhysics, displacementControls);
  physics.speedLimitKph = LAB_VEHICLE_DEFAULTS.speedLimitKph;
  restoreValues(physics, savedPhysics, [speedLimitControl]);
  // An older preset can be imported over an already customised rated engine.
  restoreValues(physics, { ...LAB_VEHICLE_DEFAULTS, ...savedPhysics }, ratedEngineControls);
  if (Object.hasOwn(LAB_DRIVETRAINS, savedPhysics?.drivetrain)) physics.drivetrain = savedPhysics.drivetrain;
  if (Object.hasOwn(LAB_DAMPERS, savedPhysics?.damperProfile)) physics.damperProfile = savedPhysics.damperProfile;
  physics.roadCondition = Object.hasOwn(LAB_ROADS, savedPhysics?.roadCondition)
    ? savedPhysics.roadCondition : LAB_VEHICLE_DEFAULTS.roadCondition;
  restoreDrivingMode(saved);
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    if (Object.hasOwn(models, saved.vehicle)) vehicleId = saved.vehicle;
    restorePhysics(saved);
    for (const name of Object.keys(cameraModes)) {
      restoreValues(cameras[name], saved.cameras?.[name], cameraControls(name));
    }
    if (!saved.cabinViewVersion && saved.cameras?.cabin?.pitch === -10) {
      cameras.cabin.pitch = defaultCameras.cabin.pitch;
    }
    if (Object.hasOwn(cameraModes, saved.mode)) mode = saved.mode;
  } catch {
    issueStatus('Sozlamalarni yuklab bo‘lmadi.');
  }
}

function configuration() {
  const inactiveMode = drivingMode === 'drift' ? 'normal' : 'drift';
  return { vehicle: vehicleId, physicsModel, physics: { ...physics },
    driving: { mode: drivingMode, [inactiveMode]: { ...inactiveDrivingSetup } },
    cameras: structuredClone(cameras), cabinViewVersion: 2, mode };
}

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(configuration()));
    issueStatus('Sozlamalar saqlandi.');
  } catch {
    issueStatus('Sozlamalarni saqlab bo‘lmadi.');
  }
}

function renderAxleShares(row, label, slider, onInput) {
  const fields = document.createElement('div');
  fields.className = 'axle-share-fields';
  const minFront = Math.round(Number(slider.min) * 100);
  const maxFront = Math.round(Number(slider.max) * 100);

  function addField(caption, isRear) {
    const fieldLabel = document.createElement('label');
    fieldLabel.textContent = caption;
    const field = document.createElement('input');
    Object.assign(field, {
      type: 'number', inputMode: 'numeric', step: 1, className: inputStyles,
      min: isRear ? 100 - maxFront : minFront, max: isRear ? 100 - minFront : maxFront,
    });
    field.dataset.slot = 'input';
    fieldLabel.append(field);
    fields.append(fieldLabel);

    function commit() {
      const entered = field.valueAsNumber;
      if (Number.isFinite(entered)) {
        const share = clamp(Math.round(entered), Number(field.min), Number(field.max));
        const frontWeight = (isRear ? 100 - share : share) / 100;
        if (frontWeight !== slider.valueAsNumber) {
          slider.value = frontWeight;
          onInput(frontWeight);
          saveSettings();
        }
      }
      sync();
    }
    // Let a driver finish typing a two-digit percentage before enforcing its limits.
    field.addEventListener('input', () => {
      if (field.validity.valid && field.value !== '') commit();
    });
    field.addEventListener('change', commit);
    return field;
  }

  const front = addField('Old o‘q (%)', false);
  const rear = addField('Orqa o‘q (%)', true);
  function sync() {
    const frontPct = Math.round(slider.valueAsNumber * 100);
    front.value = frontPct;
    rear.value = 100 - frontPct;
    slider.setAttribute('aria-valuetext', `Old o‘q ${front.value}%, orqa o‘q ${rear.value}%`);
    slider.style.setProperty('--fill', (frontPct - minFront) / (maxFront - minFront) * 100 + '%');
  }
  slider.addEventListener('input', () => {
    sync();
    onInput(slider.valueAsNumber);
  });
  slider.addEventListener('change', saveSettings);
  row.append(label, fields, slider);
  sync();
}

function renderControls(panel, definitions, values, onChange, idPrefix = panel.id) {
  panel.replaceChildren();
  for (const [key, title, min, max, step, format, type = 'range', description] of definitions) {
    const row = document.createElement('div');
    row.className = 'setting';
    const id = idPrefix + '-' + key;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = title;
    const input = document.createElement('input');
    Object.assign(input, { type, id, min, max, step, value: values[key] });
    if (key === 'frontWeight') {
      renderAxleShares(row, label, input, frontWeight => {
        values[key] = frontWeight;
        onChange?.();
      });
      panel.append(row);
      continue;
    }
    if (type === 'number' || type === 'text') {
      input.dataset.slot = 'input';
      input.className = inputStyles;
      if (type === 'text') {
        input.inputMode = 'numeric';
        input.enterKeyHint = 'done';
        input.title = `${format(min)} – ${format(max)}`;
        input.addEventListener('keydown', event => {
          event.stopPropagation();
          if (event.key === 'Enter' && !event.isComposing) input.blur();
        });
      }
      input.addEventListener('change', () => {
        const raw = input.value.trim();
        const entered = type === 'text' && /^[+-]?\d+(?:[.,]\d+)?$/.test(raw)
          ? Number(raw.replace(',', '.')) : input.valueAsNumber;
        values[key] = Number.isFinite(entered) ? clamp(Math.round(entered), min, max) : values[key];
        input.value = values[key];
        onChange?.();
        saveSettings();
      });
      row.append(label, input);
      panel.append(row);
      continue;
    }
    const output = document.createElement('output');
    output.htmlFor.add(id);
    function update() {
      output.value = format(input.valueAsNumber);
      input.setAttribute('aria-valuetext', output.value);
      input.style.setProperty('--fill', (input.valueAsNumber - min) / (max - min) * 100 + '%');
    }
    function apply() {
      values[key] = input.valueAsNumber;
      update();
      onChange?.();
    }
    input.addEventListener('input', apply);
    input.addEventListener('change', saveSettings);
    update();
    row.append(label, output, input);
    if (description) {
      const detail = document.createElement('p');
      detail.id = id + '-detail';
      detail.className = 'setting-detail';
      detail.textContent = description;
      input.setAttribute('aria-describedby', detail.id);
      row.append(detail);
    }
    if (key === 'steeringSpeedReduction') {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.dataset.slot = 'button';
      reset.className = buttonVariants({ variant: 'outline', size: 'sm', className: 'setting-reset' });
      reset.textContent = 'Avtomatikka qaytarish';
      reset.addEventListener('click', () => {
        input.value = LAB_VEHICLE_DEFAULTS.steeringSpeedReduction;
        apply();
        saveSettings();
      });
      row.append(reset);
    }
    panel.append(row);
  }
}

function renderPhysicsPanel() {
  clearBrakeTrial();
  drivingModeSelect.value = drivingMode;
  drivetrainSelect.value = physics.drivetrain;
  tractionToggle.checked = physics.tractionControl;
  tractionPanel.hidden = !physics.tractionControl;
  const applyTuning = () => vehicle?.setTuning(physics);
  renderControls(tractionPanel, tractionControls, physics, applyTuning);
  renderControls(byId('drift-controls'), driftControls, physics, applyTuning);
  engineSelect.value = physics.engineMode;
  roadSelect.value = physics.roadCondition;
  damperSelect.value = physics.damperProfile;
  damperDetail.textContent = LAB_DAMPERS[physics.damperProfile].description;
  const engineControls = physics.engineMode === 'rated' ? ratedEngineControls : displacementControls;
  renderControls(byId('engine-controls'), [speedLimitControl, ...engineControls], physics, applyTuning, 'physics-controls');
  for (const [panelId, definitions] of physicsGroups) {
    renderControls(byId(panelId), definitions, physics, applyTuning, 'physics-controls');
  }
}

function renderCameraPanel() {
  byId('camera-group-title').textContent = cameraModes[mode].name;
  renderControls(byId('camera-controls'), cameraControls(mode), cameras[mode], undefined, 'camera-panel');
}

function updateSkeleton() {
  const visible = skeletonVisible[mode === 'cabin' ? 'cabin' : 'exterior'];
  skeletonButton.setAttribute('aria-pressed', String(visible));
  const drawing = camera.isOrthographicCamera && visible;
  camera.layers.set(drawing ? 1 : 0);
  viewport.toggleAttribute('data-orthographic', camera.isOrthographicCamera);
  axesCanvas.hidden = skeletonPanel.hidden = !visible;
  massHeight.hidden = !visible;
  scaleBar.hidden = !camera.isOrthographicCamera;
  airReadings.hidden = !showAirflow.checked;
  forceLegend.hidden = !showForces.checked;
  slipKey.hidden = mode !== 'top';
  diagnostics.overlay.style.display = visible ? '' : 'none';
  diagnostics.plot.hidden = !showGrip.checked;
  visual?.skeleton.setVisible(visible, visible && mode !== 'cabin');
  if (visual) updateTelemetry();
}

function selectMode(next, remember = true) {
  mode = next;
  camera = cameraModes[mode].orthographic ? drawingCamera : perspectiveCamera;
  updateSkeleton();
  modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  byId('view-label').textContent = mode === 'chase' ? 'Perspektiva' : cameraModes[mode].name;
  renderCameraPanel();
  if (controls && visual) {
    controls.enabled = mode === 'orbit';
    frameCamera(0, true);
  }
  if (remember) saveSettings();
}

function respawn(index = stationIndex) {
  if (!vehicle) return;
  stationIndex = index;
  const station = stations[index];
  vehicle.reset(station);
  cabinMotion.reset(vehicle);
  filteredAcceleration = 0;
  accumulator = 0;
  interpolation.reset(vehicle, cabinMotion.camera, simulationTime);
  syncModel();
  frameCamera(0, true);
  stationButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === stationIndex)));
  byId('station-caption').lastChild.textContent = ' ' + station.name;
  updateTelemetry();
}

function setPaused(next) {
  if (!vehicle) return;
  paused = next;
  if (paused) syncModel();
  keys.clear();
  lastFrame = 0;
  runState.toggleAttribute('data-paused', paused);
  runState.lastElementChild.textContent = paused ? 'Pauzada' : 'Simulyatsiya';
  byId('pause-icon').toggleAttribute('hidden', paused);
  byId('play-icon').toggleAttribute('hidden', !paused);
  byId('pause-label').textContent = paused ? 'Davom etish' : 'Pauza';
  pauseButton.setAttribute('aria-pressed', String(paused));
}

function registerModel(record) {
  if (!Object.hasOwn(models, record.id)) vehicleSelect.add(new Option(record.name, record.id));
  models[record.id] = record;
}

function bindModelImport() {
  const fileInput = byId('car-file');
  const dialog = byId('wheel-dialog');
  const submit = byId('drive-import');
  const cancel = byId('cancel-import');
  const errorText = byId('import-error');
  const selectors = [...byId('wheel-choices').querySelectorAll('select')];
  let pending;
  importButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    if (!file) return;
    vehicleSelect.disabled = importButton.disabled = true;
    issueStatus('GLB o‘qilmoqda…');
    try {
      const parsed = await readCarFile(file, true);
      try {
        if (parsed.choices.length < 4) throw new Error('GLB ichida to‘rtta alohida g‘ildirak tuguni kerak.');
        const guesses = models[parsed.id]?.wheels ?? suggestWheels(parsed);
        selectors.forEach((select, index) => {
          select.replaceChildren(new Option('Tanlang…', ''));
          for (const item of parsed.choices) select.add(new Option(item.name + ' (#' + item.index + ')', String(item.index)));
          select.value = guesses[index] >= 0 ? String(guesses[index]) : '';
        });
        pending = { id: parsed.id, name: file.name.replace(/\.glb$/i, ''), file };
      } finally {
        disposeModelGraphics(parsed.scene);
      }
      keys.clear();
      byId('import-description').textContent = pending.name + ' uchun har bir g‘ildirakning to‘liq tugunini tanlang.';
      errorText.textContent = '';
      issueStatus('');
      dialog.showModal();
    } catch (error) {
      issueStatus('GLB ochilmadi. ' + error.message);
      vehicleSelect.disabled = importButton.disabled = false;
    }
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    pending = null;
    vehicleSelect.disabled = importButton.disabled = false;
  });
  byId('wheel-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!pending || submit.disabled) return;
    const record = { ...pending, wheels: selectors.map(select => Number(select.value)) };
    submit.disabled = cancel.disabled = true;
    errorText.textContent = 'Model tayyorlanmoqda…';
    try {
      await useVehicle(record.id, record);
      registerModel(record);
      vehicleSelect.value = record.id;
      saveSettings();
      try {
        await saveModel(record);
      } catch {
        issueStatus('Model shu seansda ishlaydi. Brauzerga saqlash uchun joy yoki ruxsat yetishmadi.');
      }
      dialog.close();
    } catch (error) {
      errorText.textContent = error.message;
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  });
}

function clearBrakeTrial() {
  brakeWorker?.terminate();
  brakeWorker = null;
  brakeTrial.disabled = !vehicle;
  brakeDistances.value = '';
}

function compareBraking() {
  if (!vehicle || brakeWorker) return;
  brakeTrial.disabled = true;
  brakeDistances.value = 'To‘rtta qoplamada tormoz masofasi o‘lchanmoqda…';
  const failure = 'Sinovni bajarib bo‘lmadi.';
  try {
    const worker = new Worker(new URL('./lab-braking-worker.mjs', import.meta.url), { type: 'module' });
    brakeWorker = worker;
    const finish = message => {
      if (worker !== brakeWorker) return;
      clearBrakeTrial();
      brakeDistances.value = message;
    };
    worker.onmessage = ({ data }) => finish(data.error ? failure : Object.entries(data.distances)
      .map(([key, meters]) => LAB_ROADS[key].label + ' · ' + (meters === null ? 'O‘lchanmadi' : meters.toFixed(1) + ' m'))
      .join('\n'));
    worker.onerror = () => finish(failure);
    worker.postMessage({ geometry: vehicle.geometry, tuning: vehicle.tuning });
  } catch {
    clearBrakeTrial();
    brakeDistances.value = failure;
  }
}

function bindEvents() {
  brakeTrial.addEventListener('click', compareBraking);
  byId('physics-panel').addEventListener('input', clearBrakeTrial);
  byId('physics-panel').addEventListener('change', clearBrakeTrial);
  for (const button of modeButtons) button.addEventListener('click', () => selectMode(button.dataset.mode));
  vehicleSelect.addEventListener('change', async () => {
    const next = vehicleSelect.value;
    if (next === vehicleId) return;
    vehicleSelect.disabled = importButton.disabled = true;
    issueStatus(models[next].name + ' yuklanmoqda…');
    try {
      await useVehicle(next);
      saveSettings();
    } catch (error) {
      vehicleSelect.value = vehicleId;
      issueStatus('Modelni yuklab bo‘lmadi.');
      console.error(error);
    } finally {
      vehicleSelect.disabled = importButton.disabled = false;
    }
  });
  drivetrainSelect.addEventListener('change', () => {
    physics.drivetrain = drivetrainSelect.value;
    vehicle?.setTuning({ drivetrain: physics.drivetrain });
    saveSettings();
  });
  tractionToggle.addEventListener('change', () => {
    physics.tractionControl = tractionToggle.checked;
    vehicle?.setTuning({ tractionControl: physics.tractionControl });
    tractionPanel.hidden = !physics.tractionControl;
    saveSettings();
  });
  drivingModeSelect.addEventListener('change', () => {
    if (drivingModeSelect.value === drivingMode) return;
    const previous = drivingSetup(physics);
    Object.assign(physics, inactiveDrivingSetup);
    inactiveDrivingSetup = previous;
    drivingMode = drivingModeSelect.value;
    vehicle?.setTuning(physics);
    renderPhysicsPanel();
    saveSettings();
  });
  engineSelect.addEventListener('change', () => {
    physics.engineMode = engineSelect.value;
    vehicle?.setTuning(physics);
    renderPhysicsPanel();
    saveSettings();
  });
  damperSelect.addEventListener('change', () => {
    physics.damperProfile = damperSelect.value;
    damperDetail.textContent = LAB_DAMPERS[physics.damperProfile].description;
    vehicle?.setTuning({ damperProfile: physics.damperProfile });
    saveSettings();
  });
  roadSelect.addEventListener('change', () => {
    physics.roadCondition = roadSelect.value;
    vehicle?.setTuning({ roadCondition: physics.roadCondition });
    saveSettings();
  });
  pauseButton.addEventListener('click', () => setPaused(!paused));
  probeWheel.addEventListener('change', updateTelemetry);
  showForces.addEventListener('change', updateSkeleton);
  showGrip.addEventListener('change', updateSkeleton);
  showAirflow.addEventListener('change', updateSkeleton);
  skeletonButton.addEventListener('click', () => {
    const view = mode === 'cabin' ? 'cabin' : 'exterior';
    skeletonVisible[view] = !skeletonVisible[view];
    updateSkeleton();
  });
  byId('respawn').addEventListener('click', () => respawn());
  byId('reset-settings').addEventListener('click', () => {
    if (byId('physics-panel').dataset.state === 'active') {
      Object.assign(physics, demoTuning);
      drivingMode = 'normal';
      inactiveDrivingSetup = { ...LAB_DRIFT_SETUP };
      vehicle?.setTuning(physics);
      renderPhysicsPanel();
    } else {
      Object.assign(cameras[mode], defaultCameras[mode]);
      renderCameraPanel();
    }
    saveSettings();
  });
  const presetFile = byId('physics-file');
  byId('import-physics').addEventListener('click', () => presetFile.click());
  presetFile.addEventListener('change', async () => {
    const [file] = presetFile.files;
    presetFile.value = '';
    if (!file) return;
    try {
      const preset = JSON.parse(await file.text());
      if (!Number.isFinite(preset?.physics?.mass)) throw new Error();
      restorePhysics(preset);
      vehicle?.setTuning(physics);
      renderPhysicsPanel();
      saveSettings();
    } catch {
      issueStatus('DrivePhysicsLab fizika JSON faylini tanlang.');
    }
  });
  byId('export-settings').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(configuration(), null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'drive-physics-lab-' + vehicleId + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const driveKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']);
  addEventListener('keydown', event => {
    if (!vehicle || byId('wheel-dialog').open || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const code = event.code;
    if (driveKeys.has(code)) {
      if (event.target.matches?.('input, select') && (code.startsWith('Arrow') || code === 'Space')) return;
      if (code === 'Space' && event.target.matches?.('button:focus-visible, a:focus-visible, summary, [role=tab]')) return;
      event.preventDefault();
      if (!paused) keys.add(code);
    }
    if (event.repeat) return;
    if (code === 'KeyR') respawn();
    if (code === 'KeyP') setPaused(!paused);
    if (code === 'KeyC') {
      const modes = Object.keys(cameraModes);
      selectMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
    }
  });
  addEventListener('keyup', event => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => {
    keys.clear();
    lastFrame = 0;
  });
  for (const button of document.querySelectorAll('[data-drive]')) {
    button.addEventListener('pointerdown', event => {
      if (!vehicle || paused) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(button.dataset.drive);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(event, () => keys.delete(button.dataset.drive));
    }
  }
}

const stationButtons = stations.map((station, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.slot = 'button';
  button.className = buttonVariants({ variant: 'outline', size: 'xs' });
  button.textContent = station.name;
  button.setAttribute('aria-pressed', String(i === 0));
  button.disabled = true;
  button.addEventListener('click', () => respawn(i));
  byId('stations').append(button);
  return button;
});

const wheelRows = Array.from(byId('wheels').rows);
const wheelIndicators = Array.from({ length: 4 }, () =>
  Object.fromEntries(wheelRows.map(row => {
    const cell = row.insertCell();
    cell.dataset.slot = 'table-cell';
    cell.textContent = '–';
    return [row.id.slice('wheel-'.length), cell];
  }))
);

async function useVehicle(id, profile = models[id]) {
  let next = loadedVehicles.get(id);
  if (!next) {
    if (profile.file) {
      const parsed = await readCarFile(profile.file);
      try {
        next = prepareMappedVehicle(parsed.scene, profile.wheels.map(index => parsed.nodes[index]), profile.name);
      } catch (error) {
        disposeModelGraphics(parsed.scene);
        throw error;
      }
    } else {
      const { scene: model } = await loader.loadAsync(profile.asset);
      next = prepareLabVehicle(model, profile);
    }
    next.skeleton = new VehicleSkeleton(next.root, next.geometry);
    next.airflow = new LabAirflow(next.root, next.airflowShape);
    if (!profile.file) loadedVehicles.set(id, next);
  }

  vehicle?.chassis.setEnabled(false);
  const dynamics = new LabVehicleDynamics(next.geometry);
  let nextVehicle;
  try {
    nextVehicle = new PhysicsVehicle(world, stations[stationIndex], { dynamics, tuning: physics });
  } catch (error) {
    vehicle?.chassis.setEnabled(true);
    throw error;
  }
  vehicle?.dispose();
  visual?.root.removeFromParent();
  visual?.skeleton.contacts.removeFromParent();
  if (visual && models[vehicleId]?.file) {
    visual.skeleton.setVisible(false);
    visual.skeleton.shell.dispose();
    disposeModelGraphics(visual.root, visual.skeleton.contacts);
  }
  vehicle = nextVehicle;
  clearBrakeTrial();
  visual = next;
  vehicleId = id;
  scene.add(visual.root, visual.skeleton.contacts);
  keys.clear();

  aeroArea.textContent = 'GLB proyeksiyasi · old ' + dynamics.aero.frontArea.toFixed(2) + ' m² · yon ' + dynamics.aero.sideArea.toFixed(2) + ' m²';
  vehicleSelect.value = id;
  byId('vehicle-name').textContent = profile.name;
  byId('station-caption').firstChild.textContent = profile.name + ' ';
  minimap.setAttribute('aria-label', 'Poligonda ' + profile.name + ' joylashuvi');
  renderer.domElement.setAttribute('aria-label', profile.name + ' bilan uch o‘lchamli sinov poligoni');
  respawn();
  updateSkeleton();
}

function syncModel(frameSeconds = 0) {
  const pose = interpolation.sample(accumulator / stepTime);
  syncVehicleModel(visual, pose, frameSeconds);
}

function frameCamera(dt, snap = false) {
  const pose = interpolation.pose;
  const settings = cameras[mode];
  if (camera.isOrthographicCamera) {
    const { size } = visual.skeleton;
    const aspect = viewportWidth / viewportHeight;
    const top = mode === 'top';
    const span = Math.max(top ? size.z + 2.2 : size.y + 2, ((top ? size.x : size.z) + 2.2) / aspect) / settings.zoom;
    if (camera.top !== span / 2 || camera.right !== span * aspect / 2) {
      camera.top = span / 2;
      camera.bottom = -camera.top;
      camera.right = span * aspect / 2;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    }
    scaleBar.style.width = (viewportHeight / span).toFixed(1) + 'px';
    lookGoal.set(pose.x, pose.y, pose.z);
    const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
    camera.position.copy(lookGoal);
    if (top) {
      camera.position.y += 12;
      camera.up.set(-sin, 0, -cos);
    } else {
      camera.position.x -= 12 * cos;
      camera.position.z += 12 * sin;
      camera.up.set(0, 1, 0);
    }
    camera.lookAt(lookGoal);
    camera.getWorldDirection(cameraDirection);
    drawingGrid.position.copy(lookGoal).addScaledVector(cameraDirection, 8);
    drawingGrid.quaternion.copy(camera.quaternion);
    drawingGrid.rotateX(Math.PI / 2);
    return;
  }
  if (camera.fov !== settings.fov) {
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
  }
  if (mode === 'orbit') {
    if (snap) {
      controls.target.set(pose.x, .75, pose.z - 2.5);
      camera.position.set(pose.x - 11, 8.8, pose.z + 13);
    }
    controls.update(dt);
    return;
  }
  const blend = snap ? 1 : 1 - Math.exp(-settings.response * dt);
  const shake = pose.shake * settings.shake;
  if (mode === 'cabin') {
    const motion = pose.cabin;
    const strength = settings.shake;
    const car = visual.root;
    if (visual.cabinEye) cameraGoal.copy(visual.cabinEye);
    else cameraGoal.set(-.365, 1.22, .06).add(visual.cabinOffset);
    cameraGoal.x += motion.x * strength;
    cameraGoal.y += motion.y * strength + settings.height + Math.sin(pose.time * 37) * shake * .014;
    cameraGoal.z += motion.z * strength + settings.distance;
    localAngles.set(
      degToRad(settings.pitch) + motion.pitch * strength + Math.sin(pose.time * 29) * shake * .014,
      degToRad(settings.yaw) + motion.yaw * strength,
      motion.roll * strength,
    );
    // Smooth the driver's head relative to the seat. The chassis moves in the same frame as the dashboard.
    cabinPosition.lerp(cameraGoal, blend);
    cabinRotation.slerp(localRotation.setFromEuler(localAngles), blend);
    camera.position.copy(cabinPosition).applyQuaternion(car.quaternion).add(car.position);
    camera.quaternion.copy(car.quaternion).multiply(cabinRotation);
    return;
  }

  const yaw = pose.yaw + degToRad(settings.yaw);
  lookGoal.set(pose.x - Math.sin(pose.yaw) * 1.75, pose.y + .56, pose.z - Math.cos(pose.yaw) * 1.75);
  cameraGoal.set(
    pose.x + Math.sin(yaw) * settings.distance,
    pose.y + settings.height + Math.sin(pose.time * 33) * shake * .11,
    pose.z + Math.cos(yaw) * settings.distance,
  );
  camera.position.lerp(cameraGoal, blend);
  followLook.lerp(lookGoal, blend);
  cameraDirection.subVectors(camera.position, followLook);
  const distance = cameraDirection.length();
  if (distance > .25) {
    cameraDirection.divideScalar(distance);
    const obstacle = vehicle.world.castRay(new RAPIER.Ray(followLook, cameraDirection),
      distance, true, undefined, undefined, undefined, vehicle.chassis);
    if (obstacle) camera.position.copy(followLook).addScaledVector(cameraDirection, Math.max(.25, obstacle.timeOfImpact - .18));
  }
  camera.lookAt(followLook);
}

const minimap = byId('minimap');
const map = minimap.getContext('2d');
const mapScale = openPad ? (minimap.height - 34) / (limits.near - limits.far) : 1.07;
const mapX = x => minimap.width / 2 + x * mapScale;
const mapY = z => 17 + (z - limits.far) * mapScale;

function drawMap() {
  map.clearRect(0, 0, minimap.width, minimap.height);
  map.strokeStyle = '#434547';
  map.lineWidth = 1;
  for (let x = 12; x < minimap.width; x += 16) {
    map.beginPath(); map.moveTo(x, 12); map.lineTo(x, minimap.height - 13); map.stroke();
  }
  for (let y = 12; y < minimap.height; y += 16) {
    map.beginPath(); map.moveTo(12, y); map.lineTo(minimap.width - 12, y); map.stroke();
  }
  const w = (limits.right - limits.left) * mapScale;
  const h = (limits.near - limits.far) * mapScale;
  map.fillStyle = '#393b3d';
  map.fillRect(mapX(limits.left), mapY(limits.far), w, h);
  map.strokeStyle = '#787a7d';
  map.strokeRect(mapX(limits.left), mapY(limits.far), w, h);
  const start = stations[stationIndex];
  if (openPad) {
    map.strokeStyle = '#626467';
    map.lineWidth = 1;
    map.beginPath(); map.moveTo(mapX(0), mapY(limits.far)); map.lineTo(mapX(0), mapY(limits.near)); map.stroke();
    map.fillStyle = '#b0b2b4';
    map.fillRect(mapX(start.x) - 5, mapY(start.z) - 1, 10, 2);
  } else {
    map.lineWidth = 8;
    map.strokeStyle = '#626467';
    for (const station of stations) {
      map.beginPath(); map.moveTo(mapX(station.x), mapY(station.z + 10)); map.lineTo(mapX(station.x), mapY(-76)); map.stroke();
    }
    map.strokeStyle = '#b0b2b4';
    map.lineWidth = 2.5;
    map.beginPath(); map.moveTo(mapX(start.x), mapY(start.z + 10)); map.lineTo(mapX(start.x), mapY(-76)); map.stroke();
  }
  map.save();
  map.translate(clamp(mapX(vehicle.x), 13, minimap.width - 13), clamp(mapY(vehicle.z), 13, minimap.height - 13));
  map.rotate(-vehicle.yaw);
  map.fillStyle = '#ffffff';
  map.strokeStyle = '#252629';
  map.lineWidth = 2;
  map.beginPath();
  map.moveTo(0, -11); map.lineTo(7.5, 8); map.lineTo(0, 5); map.lineTo(-7.5, 8); map.closePath();
  map.stroke();
  map.fill();
  map.restore();
}

function updateTelemetry() {
  const { dynamics, geometry } = vehicle;
  metric.speed.value = String(Math.round(dynamics.speedometerKph()));
  metric['ground-speed'].value = String(Math.round(Math.hypot(vehicle.velocity.x, vehicle.velocity.z) * 3.6));
  metric.gear.value = gearLabel(cabinMotion.shift.gear);
  metric.acceleration.value = (Math.round(filteredAcceleration / 9.81 * 100) / 100).toFixed(2);
  metric['steering-angle'].value = (Math.round(radToDeg(vehicle.steer) * 10) / 10).toFixed(1);
  metric['roll-angle'].value = Math.abs(radToDeg(vehicle.roll)).toFixed(1);
  const sideslip = bodySideslip(vehicle);
  metric['drift-angle'].value = sideslip === null ? '–' : radToDeg(sideslip).toFixed(1);
  metric['roll-angle'].toggleAttribute('data-sideways', vehicle.upY < .2);
  metric['roll-angle'].toggleAttribute('data-assist', Math.abs(dynamics.rollAssistTorque) > 25);
  metric.contacts.value = String(vehicle.grounded);
  for (const [i, indicator] of wheelIndicators.entries()) {
    const wheel = vehicle.wheelState[i];
    const compression = geometry.restLength - wheel.length;
    indicator.compression.textContent = wheel.contact ? String(Math.round(compression * 1000)) : '–';
    indicator.compression.style.setProperty('--compression', clamp(compression / .23, 0, 1) * 100 + '%');
    indicator.load.textContent = (dynamics.wheels[i].load / 1000).toFixed(2);
    indicator.damper.textContent = (Math.round(dynamics.wheels[i].damperForce / 10) / 100).toFixed(2);
    indicator.slip.textContent = dynamics.wheels[i].load > 0 ? String(Math.round(dynamics.wheels[i].slipRatio * 100)) : '–';
    const angle = dynamics.wheels[i].slipAngle;
    indicator.angle.textContent = angle === null ? '–' : radToDeg(angle).toFixed(1);
    indicator.rpm.textContent = String(Math.round(dynamics.wheels[i].omega * 30 / Math.PI));
  }
  if (!skeletonPanel.hidden) {
    const indicator = wheelIndicators[probeWheel.selectedIndex];
    probeLoad.textContent = indicator.load.textContent + ' kN';
    const hubAngle = hubSlipAngle(interpolation.pose.wheelState[probeWheel.selectedIndex], interpolation.pose.rotation);
    probeAngle.textContent = hubAngle === null ? '–' : radToDeg(hubAngle).toFixed(1) + '°';
    probeRpm.textContent = indicator.rpm.textContent + ' RPM';
    if (showAirflow.checked) {
      const { speed, drag, frontLift, rearLift } = dynamics.aero;
      airReadings.textContent = speed < .2 ? 'Havo tinch · gaz bering yoki shamolni sozlang.'
        : 'Nisbiy havo ' + speed.toFixed(1) + ' m/s · Qarshilik ' + drag.toFixed(0) + ' N · Old / orqa ko‘tarish '
          + frontLift.toFixed(0) + ' / ' + rearLift.toFixed(0) + ' N';
    }
    const height = visual.skeleton.centerHeight;
    massHeight.textContent = 'Massa markazi  ' + (height == null ? '–' : height.toFixed(2) + ' m');
    diagnostics.updateGrip(dynamics.wheels[probeWheel.selectedIndex], vehicle.chassis.mass(),
      Math.abs(vehicle.world.gravity.y), probeWheel.selectedOptions[0].text);
  }
  drawMap();
}

function drawSkeletonAxes() {
  const ctx = axesContext;
  ctx.clearRect(0, 0, 108, 108);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#c4cdd2';
  ctx.fillStyle = '#f1f3f4';
  ctx.font = '500 19px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  axisBasis.copy(camera.quaternion).invert().multiply(interpolation.pose.rotation);
  for (const [index, name] of ['X', 'Y', 'Z'].entries()) {
    axisVector.set(0, 0, 0).setComponent(index, 1).applyQuaternion(axisBasis);
    if (Math.hypot(axisVector.x, axisVector.y) < .22) continue;
    ctx.beginPath();
    ctx.moveTo(54, 54);
    ctx.lineTo(54 + 27 * axisVector.x, 54 - 27 * axisVector.y);
    ctx.stroke();
    ctx.fillText(name, 54 + 41 * axisVector.x, 54 - 41 * axisVector.y);
  }
}

function resize() {
  const { width, height } = viewport.getBoundingClientRect();
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2e6 / (width * height))));
  renderer.setSize(width, height, false);
  viewportWidth = width;
  viewportHeight = height;
  perspectiveCamera.aspect = width / height;
  perspectiveCamera.updateProjectionMatrix();
}

function animate(now) {
  const dt = lastFrame ? clamp((now - lastFrame) / 1000, 0, .10) : 0;
  lastFrame = now;
  if (document.hidden) return;
  if (!paused) {
    accumulator += dt;
    const input = {
      gas: keys.has('KeyW') || keys.has('ArrowUp'),
      brake: keys.has('KeyS') || keys.has('ArrowDown'),
      turn: Number(keys.has('KeyA') || keys.has('ArrowLeft')) - Number(keys.has('KeyD') || keys.has('ArrowRight')),
      handbrake: keys.has('Space'),
    };
    while (accumulator >= stepTime) {
      input.driveScale = cabinMotion.shift.driveScale;
      input.gear = cabinMotion.shift.gear;
      const event = vehicle.step(stepTime, input);
      cabinMotion.step(stepTime, vehicle, input, event);
      filteredAcceleration += (event.acceleration - filteredAcceleration) * .075;
      simulationTime += stepTime;
      interpolation.push(vehicle, cabinMotion.camera, simulationTime, stepTime);
      accumulator -= stepTime;
    }
    if (vehicle.y < -6 || Math.abs(vehicle.x) > resetBoundary || Math.abs(vehicle.z) > resetBoundary) respawn();
    syncModel(dt);
  }
  frameCamera(dt);
  visual.airflow.update(vehicle.dynamics.aero.air, mode, paused ? 0 : dt, !skeletonPanel.hidden && showAirflow.checked);
  if (!skeletonPanel.hidden) {
    visual.skeleton.sync(vehicle, interpolation.pose, camera, probeWheel.selectedIndex, showForces.checked, paused ? 0 : dt, showAirflow.checked);
    diagnostics.draw(interpolation.pose, camera, mode === 'top', probeWheel.selectedIndex, showLoads.checked, viewportWidth, viewportHeight);
    drawSkeletonAxes();
  }
  if (now - lastTelemetry >= 90) {
    updateTelemetry();
    lastTelemetry = now;
  }
  updateTrackLighting?.(vehicle);
  const background = scene.background;
  if (camera.isOrthographicCamera && !skeletonPanel.hidden) scene.background = drawingBackground;
  renderer.render(scene, camera);
  scene.background = background;
}

async function start() {
  try {
    for (const record of await savedModels()) registerModel(record);
  } catch (error) {
    console.warn('Mahalliy GLB kutubxonasini ochib bo‘lmadi.', error);
  }
  loadSettings();
  renderPhysicsPanel();
  selectMode(mode, false);
  bindEvents();
  bindModelImport();

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = 'scene';
  viewport.prepend(renderer.domElement);
  new ResizeObserver(resize).observe(viewport);
  resize();

  await initPhysics();
  world = createWorld();
  updateTrackLighting = buildTrack(scene, world, renderer, { openPad });
  controls = new OrbitControls(perspectiveCamera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 3;
  controls.maxDistance = 150;

  try {
    await useVehicle(vehicleId);
  } catch (error) {
    if (!models[vehicleId]?.file) throw error;
    await useVehicle(DEFAULT_VEHICLE);
    issueStatus('Saqlangan GLB ochilmadi. Boshqa modelni tanlang.');
  }
  selectMode(mode, false);
  setPaused(false);
  [...stationButtons, pauseButton, skeletonButton, vehicleSelect, importButton, byId('respawn')].forEach(button => { button.disabled = false; });
  loading.hidden = true;
  renderer.setAnimationLoop(animate);

  window.drivePhysicsLab = {
    get state() {
      const { dynamics, geometry } = vehicle;
      const sideslip = bodySideslip(vehicle);
      return {
        ...configuration(), paused, station: stationIndex, time: simulationTime,
        position: { x: vehicle.x, y: vehicle.y, z: vehicle.z }, speed: vehicle.speed,
        yaw: vehicle.yaw, contacts: vehicle.grounded, wheels: visual.wheels.length,
        rollDegrees: radToDeg(vehicle.roll), chassisUp: vehicle.upY,
        rollAssistTorque: dynamics.rollAssistTorque,
        chassisMass: vehicle.chassis.mass(),
        wheelLoads: dynamics.wheels.map(wheel => wheel.load),
        wheelRpm: dynamics.wheels.map(wheel => wheel.omega * 30 / Math.PI),
        wheelSlipRatios: dynamics.wheels.map(wheel => wheel.slipRatio),
        sideslipDegrees: sideslip === null ? null : radToDeg(sideslip),
        wheelSlipAnglesDegrees: dynamics.wheels.map(wheel => wheel.slipAngle === null ? null : radToDeg(wheel.slipAngle)),
        damperForces: dynamics.wheels.map(wheel => wheel.damperForce),
        suspensionCompression: vehicle.wheelState.map(wheel => geometry.restLength - wheel.length),
        camera: { projection: camera.isOrthographicCamera ? 'orthographic' : 'perspective', fov: camera.fov, position: camera.position.toArray(), rotation: camera.quaternion.toArray() },
      };
    },
  };
}

start().catch(error => {
  console.error(error);
  loading.dataset.error = '';
  loading.textContent = 'Poligonni yuklab bo‘lmadi.';
  runState.dataset.error = '';
  runState.lastElementChild.textContent = 'Yuklashda xato';
});
