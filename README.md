# DrivePhysicsLab

DrivePhysicsLab is a browser playground for tuning four-wheel vehicle dynamics and reusing them in Three.js games. Drive the Mercedes-Benz 300 SL Gullwing, try your own GLB, and move a tested setup into another project as JSON.

**[Drive the Mercedes 300 SL in the live demo](https://wikkiwk.github.io/DrivePhysicsLab/)**

## Run locally

From the repository root, start a static server with Python 3.

```sh
python3 -m http.server 8769 --bind 127.0.0.1
```

Open [the playground](http://127.0.0.1:8769/) in a browser with WebGL 2. The prebuilt interface and its runtime dependencies are in the repository. The interface is in Uzbek.

| Controls | Action |
| --- | --- |
| W / S | Accelerate / brake and reverse |
| A / D | Steer |
| Space | Handbrake |
| R / P | Reset / pause |
| C | Cycle cameras |

Choose a test station or the open asphalt pad. Adjust tyre grip, change road surfaces, tune suspension and steering, and compare the braking distances. The skeleton view displays wheel loads, tyre forces and airflow.

## Use the physics in a Three.js game

[Open the minimal Three.js example](https://wikkiwk.github.io/DrivePhysicsLab/examples/three.html) and see its [source](examples/three.mjs). The [public module](index.mjs) exposes the dynamics, Rapier world helpers and GLB rigging functions.

- Call `initPhysics()` and create a world with `createWorld()`. Add colliders for the road or track.
- Rig the car with `prepareLabVehicle()` for a named wheel profile, or `prepareMappedVehicle()` with four selected wheel nodes. Use metres, with +Y up and the nose pointing along −Z. Supply the wheels in front-left, front-right, rear-left, rear-right order.
- Create `PhysicsVehicle` with `new LabVehicleDynamics(rig.geometry)`. Pass the exported preset’s `physics` object as `tuning`. Advance the vehicle at 120 Hz and apply its pose to the Three.js rig with `syncVehicleModel()`. The full playground also uses `VehicleInterpolation` for rendering between physics steps.

The demo tuning is an adjustable simulation preset. Aerodynamic forces use configurable coefficients and projected GLB areas, and the airflow drawing is a two-dimensional potential-flow approximation.

## Test and build

Run the physics, airflow and interpolation checks with Node.js 22 or later.

```sh
npm test
```

After editing the interface source, regenerate the checked-in JavaScript and CSS.

```sh
npm --prefix src/lab/ui ci
npm run build:ui
```

## License

DrivePhysicsLab source code is [MIT-licensed](LICENSE). The bundled Mercedes model by Nic Cheung is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [credits and third-party licenses](CREDITS.md).
