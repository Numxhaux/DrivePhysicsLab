import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { DownloadIcon, PauseIcon, PlayIcon } from "lucide-react"
import { Button, buttonVariants } from "./components/button"
import { Input, inputStyles } from "./components/input"
import { Kbd } from "./components/kbd"
import { GripPlot, WheelOverlay, wheelNames } from "./wheel-diagnostics"
import { NativeSelect, NativeSelectOption } from "./components/native-select"
import { Table, TableBody, TableHead, TableHeader, TableRow } from "./components/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/tabs"

function LabUI() {
  return (
    <>
      <header className="app-bar">
        <a className="brand" href="./" aria-label="DrivePhysicsLab">
          <span className="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>DrivePhysics<span className="brand-accent">Lab</span></span>
        </a>
        <div className="app-actions">
          <span className="run-state" id="run-state"><i></i><span>Loading</span></span>
          <Button size="sm" variant="outline" className="toolbar-pause" type="button" id="pause" disabled>
            <PauseIcon aria-hidden="true" id="pause-icon" />
            <PlayIcon aria-hidden="true" id="play-icon" hidden />
            <span id="pause-label">Pause</span>
          </Button>
          <Button size="sm" variant="secondary" type="button" id="respawn" disabled>Reset <Kbd>R</Kbd></Button>
        </div>
      </header>

      <main className="workspace">
        <section className="work-area" aria-label="Vehicle test">
          <div className="view-bar">
            <div className="view-caption">
              <h1 id="track-title">Test Track</h1>
              <p id="station-caption">{"Mercedes-Benz 300 SL Gullwing "}<span>·</span>{" Straight"}</p>
            </div>
            <div className="view-tools">
              <div className="camera-modes" role="group" aria-label="Camera mode">
                <Button size="sm" variant="outline" type="button" data-mode="chase" aria-pressed="true">Chase</Button>
                <Button size="sm" variant="outline" type="button" data-mode="cabin" aria-pressed="false">Cabin</Button>
                <Button size="sm" variant="outline" type="button" data-mode="orbit" aria-pressed="false">Orbit</Button>
                <Button size="sm" variant="outline" type="button" data-mode="top" aria-pressed="false">Top</Button>
                <Button size="sm" variant="outline" type="button" data-mode="side" aria-pressed="false">Side</Button>
              </div>
              <Button size="sm" variant="outline" className="skeleton-toggle" type="button" id="skeleton" aria-pressed="true" aria-controls="skeleton-panel" title="Show suspension, center of mass, and tire diagnostics" disabled>Skeleton</Button>
            </div>
          </div>
          <div className="viewport" id="viewport">
            <WheelOverlay />
            <div className="viewport-label" id="view-label">Perspective</div>
            <canvas id="skeleton-axes" width={108} height={108} aria-label="Vehicle coordinate axes"></canvas>
            <div id="mass-height" hidden></div>
            <div id="ortho-scale" hidden>1 m</div>
            <div className="map-panel">
              <div className="map-title"><span>Track map</span><strong aria-label="North">N ↑</strong></div>
              <canvas id="minimap" width={336} height={230} aria-label="Vehicle position on the track"></canvas>
            </div>
            <div className="touch-drive" aria-label="Touch driving controls">
              <div><Button size="icon-lg" type="button" data-drive="KeyA" aria-label="Steer left">←</Button><Button size="icon-lg" type="button" data-drive="KeyD" aria-label="Steer right">→</Button></div>
              <div><Button size="icon-lg" type="button" data-drive="Space" aria-label="Handbrake">P</Button><Button size="icon-lg" type="button" data-drive="KeyS" aria-label="Brake and reverse">↓</Button><Button size="icon-lg" type="button" data-drive="KeyW" aria-label="Accelerate">↑</Button></div>
            </div>
            <div id="loading" className="loading" role="status">Loading test track…</div>
          </div>

          <div>
            <section id="skeleton-panel" aria-label="Skeleton diagnostics" hidden>
              <div className="wheel-probe">
                <NativeSelect size="sm" id="probe-wheel" aria-label="Wheel to inspect">
                  {wheelNames.map((name, i) =>
                    <NativeSelectOption key={name} value={i}>{name}</NativeSelectOption>)}
                </NativeSelect>
                <dl className="probe-values">
                  <div><dt>Load</dt><dd id="probe-load">–</dd></div>
                  <div><dt title="Direction of wheel-center travel relative to the wheel on the road plane">Slip angle</dt><dd id="probe-angle">–</dd></div>
                  <div><dt>Rotation</dt><dd id="probe-rpm">–</dd></div>
                </dl>
              </div>
              <div className="force-tools">
                <label><Input type="checkbox" id="show-forces" defaultChecked /> Tire forces</label>
                <span id="force-legend"><span>Fₓ longitudinal</span><span>Fᵧ lateral</span><small>1 m = 4 kN</small></span>
                <label><Input type="checkbox" id="show-airflow" aria-controls="air-readings" defaultChecked /> Airflow</label>
                <label><Input type="checkbox" id="show-loads" /> Wheel loads</label>
                <label><Input type="checkbox" id="show-grip" aria-controls="grip-plot" /> Friction ellipse</label>
              </div>
              <div id="slip-key" hidden><span>Wheel heading</span><span>Wheel-center travel</span></div>
              <output id="air-readings" title="Approximate 2D potential flow around the vehicle silhouette"></output>
              <GripPlot />
            </section>
            <div className="track-picker">
              <span>Test station</span>
              <div id="stations" role="group" aria-label="Test station"></div>
              <a id="track-switch" href="?track=open-pad">Open Asphalt Pad</a>
            </div>
          </div>

          <div className="telemetry" aria-label="Telemetry">
            <div className="metric metric-speed" title="Speed calculated from transmission output speed and tire size."><span>Speedometer</span><div><output id="speed">0</output><small>km/h</small></div></div>
            <div className="metric" title="Horizontal vehicle speed relative to the ground."><span>Ground speed</span><div><output id="ground-speed">0</output><small>km/h</small></div></div>
            <div className="metric"><span>Gear</span><div><output id="gear">N</output></div></div>
            <div className="metric"><span>Acceleration</span><div><output id="acceleration">0.00</output><small>g</small></div></div>
            <div className="metric"><span>Steering angle</span><div><output id="steering-angle">0.0</output><small>°</small></div></div>
            <div className="metric"><span>Body roll</span><div><output id="roll-angle">0.0</output><small>°</small></div></div>
            <div className="metric" title="Angle between the vehicle heading and its forward direction of travel. Positive values indicate a slide to the right."><span>Body sideslip</span><div><output id="drift-angle">–</output><small>°</small></div></div>
            <div className="metric"><span>Wheel contacts</span><div><output id="contacts">–</output><small>/ 4</small></div></div>
          </div>
        </section>

        <aside className="inspector" aria-label="Settings">
          <div className="inspector-title"><h2>Settings</h2><span id="vehicle-name">Mercedes-Benz 300 SL Gullwing</span></div>
          <Tabs className="inspector-tabs" defaultValue="physics">
            <TabsList className="tabs" aria-label="Settings tabs">
              <TabsTrigger id="physics-tab" aria-controls="physics-panel" value="physics">Physics</TabsTrigger>
              <TabsTrigger id="camera-tab" aria-controls="camera-panel" value="camera">Camera</TabsTrigger>
            </TabsList>
            <div className="inspector-scroll">
              <TabsContent forceMount id="physics-panel" aria-labelledby="physics-tab" value="physics">
                <details className="setting-group" open>
                  <summary>Vehicle</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="vehicle-model">Vehicle model</label>
                      <NativeSelect size="sm" id="vehicle-model" disabled />
                    </div>
                    <div className="import-actions">
                      <Button size="sm" variant="outline" type="button" id="import-car" disabled>Import GLB</Button>
                      <Input type="file" accept=".glb" id="car-file" hidden />
                      <Button size="sm" variant="outline" type="button" id="import-physics">Import tuning JSON</Button>
                      <Input type="file" accept=".json" id="physics-file" hidden />
                    </div>
                  </div>
                </details>
                <details className="setting-group" open>
                  <summary>Driving and traction</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="driving-mode">Driving mode</label>
                      <NativeSelect size="sm" id="driving-mode" aria-describedby="driving-mode-detail">
                        <NativeSelectOption value="normal">Normal</NativeSelectOption>
                        <NativeSelectOption value="drift">Drift</NativeSelectOption>
                      </NativeSelect>
                      <p className="setting-detail" id="driving-mode-detail">Switching back to Normal restores your previous driving settings.</p>
                    </div>
                    <div className="setting">
                      <label htmlFor="drivetrain">Drivetrain</label>
                      <NativeSelect size="sm" id="drivetrain">
                        <NativeSelectOption value="fwd">Front-wheel drive (FWD)</NativeSelectOption>
                        <NativeSelectOption value="rwd">Rear-wheel drive (RWD)</NativeSelectOption>
                        <NativeSelectOption value="awd">All-wheel drive (AWD 50:50)</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <div className="setting">
                      <label htmlFor="traction-control">Traction control (TCS)</label>
                      <Input type="checkbox" id="traction-control" aria-controls="traction-settings" />
                    </div>
                    <div id="traction-settings" hidden></div>
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Engine</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="engine-mode">Engine tuning</label>
                      <NativeSelect size="sm" id="engine-mode">
                        <NativeSelectOption value="displacement">Displacement and output scale</NativeSelectOption>
                        <NativeSelectOption value="rated">Torque and power ratings</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <div id="engine-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Steering, brakes, and grip</summary>
                  <div className="group-body" id="handling-controls" />
                </details>
                <details className="setting-group">
                  <summary>Rear tires and differential</summary>
                  <div className="group-body" id="drift-controls" />
                </details>
                <details className="setting-group">
                  <summary>Mass and stability</summary>
                  <div className="group-body">
                    <div id="mass-controls" />
                    <div id="stability-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Suspension</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="damper-profile">Damper profile</label>
                      <NativeSelect size="sm" id="damper-profile" aria-describedby="damper-detail" />
                      <p className="setting-detail" id="damper-detail"></p>
                    </div>
                    <div id="suspension-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Aerodynamics and wind</summary>
                  <div className="group-body">
                    <p className="setting-detail" id="aero-area"></p>
                    <div id="aero-controls" />
                    <p className="setting-detail">The default Cd of 0.312 comes from the DrivAer sedan. Positive Cl reduces axle load. Negative Cl adds downforce. Skeleton view shows simplified airflow in two planes.</p>
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Road and brake test</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="road-condition">Road surface</label>
                      <NativeSelect size="sm" id="road-condition" />
                    </div>
                    <Button size="sm" variant="outline" type="button" id="brake-trial" disabled>Run 80 → 5 km/h brake test</Button>
                    <output id="brake-distances" aria-live="polite" className="setting-detail"></output>
                  </div>
                </details>
              </TabsContent>
              <TabsContent forceMount id="camera-panel" aria-labelledby="camera-tab" value="camera">
                <h3 id="camera-group-title"></h3>
                <div className="group-body" id="camera-controls" />
              </TabsContent>
              <details className="setting-group wheel-section">
                <summary id="wheel-heading">Suspension telemetry</summary>
                <Table className="wheel-readings" aria-labelledby="wheel-heading">
                  <TableHeader><TableRow><TableHead scope="col">Measurement</TableHead>{wheelNames.map(name => <TableHead key={name} scope="col">{name}</TableHead>)}</TableRow></TableHeader>
                  <TableBody id="wheels">
                    <TableRow id="wheel-compression"><TableHead scope="row">Compression <small>mm</small></TableHead></TableRow>
                    <TableRow id="wheel-load"><TableHead scope="row">Wheel load <small>kN</small></TableHead></TableRow>
                    <TableRow id="wheel-damper"><TableHead scope="row" title="Positive values indicate compression. Negative values indicate rebound.">Damper force <small>kN</small></TableHead></TableRow>
                    <TableRow id="wheel-slip"><TableHead scope="row" title="While driving forward, 0% means free rolling and −100% means the wheel is locked.">Longitudinal slip <small>%</small></TableHead></TableRow>
                    <TableRow id="wheel-angle"><TableHead scope="row" title="Angle between the wheel plane and the direction of travel. Positive values indicate motion to the right.">Lateral slip angle <small>°</small></TableHead></TableRow>
                    <TableRow id="wheel-rpm"><TableHead scope="row" title="Negative values indicate reverse rotation.">Wheel speed <small>RPM</small></TableHead></TableRow>
                  </TableBody>
                </Table>
              </details>
            </div>
          </Tabs>
          <div className="inspector-footer">
            <p id="settings-status" role="status"></p>
            <div className="inspector-actions">
              <Button size="sm" variant="outline" type="button" id="reset-settings">Reset defaults</Button>
              <Button size="sm" type="button" id="export-settings">Export JSON <DownloadIcon aria-hidden="true" /></Button>
            </div>
          </div>
        </aside>
      </main>
      <dialog id="wheel-dialog" aria-labelledby="import-title">
        <form id="wheel-form">
          <h2 id="import-title">Map the wheels</h2>
          <p id="import-description"></p>
          <div id="wheel-choices">
            {wheelNames.map((label, index) => {
              const id = "import-wheel-" + index
              return (
                <div className="setting" key={id}>
                  <label htmlFor={id}>{label}</label>
                  <NativeSelect id={id} size="sm" required />
                </div>
              )
            })}
          </div>
          <p id="import-error" role="status"></p>
          <div className="inspector-actions">
            <Button size="sm" variant="outline" type="button" id="cancel-import">Cancel</Button>
            <Button size="sm" type="submit" id="drive-import">Test drive</Button>
          </div>
        </form>
      </dialog>

      <footer className="app-footer">
        <div className="shortcuts"><span><Kbd>W A S D</Kbd> Drive</span><span><Kbd>Space</Kbd> Handbrake</span><span><Kbd>C</Kbd> Camera</span><span><Kbd>P</Kbd> Pause</span></div>
        <a className="model-credit" href="./CREDITS.md">Mercedes GLB · Nic Cheung · CC BY 4.0</a>
        <span className="engine"><i></i> Rapier <span>·</span> 120 Hz</span>
      </footer>
    </>
  )
}

const root = createRoot(document.getElementById("lab-root")!)
flushSync(() => root.render(<LabUI />))

export { buttonVariants, inputStyles }
