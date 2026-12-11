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
          <span className="run-state" id="run-state"><i></i><span>Yuklanmoqda</span></span>
          <Button size="sm" variant="outline" className="toolbar-pause" type="button" id="pause" disabled>
            <PauseIcon aria-hidden="true" id="pause-icon" />
            <PlayIcon aria-hidden="true" id="play-icon" hidden />
            <span id="pause-label">Pauza</span>
          </Button>
          <Button size="sm" variant="secondary" type="button" id="respawn" disabled>Qayta boshlash <Kbd>R</Kbd></Button>
        </div>
      </header>

      <main className="workspace">
        <section className="work-area" aria-label="Mashina sinovi">
          <div className="view-bar">
            <div className="view-caption">
              <h1 id="track-title">Sinov poligoni</h1>
              <p id="station-caption">{"Mercedes-Benz 300 SL Gullwing "}<span>·</span>{" To‘g‘ri yo‘l"}</p>
            </div>
            <div className="view-tools">
              <div className="camera-modes" role="group" aria-label="Kamera rejimi">
                <Button size="sm" variant="outline" type="button" data-mode="chase" aria-pressed="true">Orqadan</Button>
                <Button size="sm" variant="outline" type="button" data-mode="cabin" aria-pressed="false">Salon</Button>
                <Button size="sm" variant="outline" type="button" data-mode="orbit" aria-pressed="false">Erkin</Button>
                <Button size="sm" variant="outline" type="button" data-mode="top" aria-pressed="false">Tepadan</Button>
                <Button size="sm" variant="outline" type="button" data-mode="side" aria-pressed="false">Yondan</Button>
              </div>
              <Button size="sm" variant="outline" className="skeleton-toggle" type="button" id="skeleton" aria-pressed="true" aria-controls="skeleton-panel" title="Osma, massa markazi va shinalar diagnostikasi" disabled>Skelet</Button>
            </div>
          </div>
          <div className="viewport" id="viewport">
            <WheelOverlay />
            <div className="viewport-label" id="view-label">Perspektiva</div>
            <canvas id="skeleton-axes" width={108} height={108} aria-label="Kuzov koordinata o‘qlari"></canvas>
            <div id="mass-height" hidden></div>
            <div id="ortho-scale" hidden>1 m</div>
            <div className="map-panel">
              <div className="map-title"><span>Poligon xaritasi</span><strong aria-label="Shimol">N ↑</strong></div>
              <canvas id="minimap" width={336} height={230} aria-label="Poligonda avtomobil joylashuvi"></canvas>
            </div>
            <div className="touch-drive" aria-label="Sensorli boshqaruv">
              <div><Button size="icon-lg" type="button" data-drive="KeyA" aria-label="Chapga burilish">←</Button><Button size="icon-lg" type="button" data-drive="KeyD" aria-label="O‘ngga burilish">→</Button></div>
              <div><Button size="icon-lg" type="button" data-drive="Space" aria-label="Qo‘l tormozi">P</Button><Button size="icon-lg" type="button" data-drive="KeyS" aria-label="Tormoz va orqaga">↓</Button><Button size="icon-lg" type="button" data-drive="KeyW" aria-label="Gaz">↑</Button></div>
            </div>
            <div id="loading" className="loading" role="status">Poligon yuklanmoqda…</div>
          </div>

          <div>
            <section id="skeleton-panel" aria-label="Skelet diagnostikasi" hidden>
              <div className="wheel-probe">
                <NativeSelect size="sm" id="probe-wheel" aria-label="Ko‘rsatiladigan g‘ildirak">
                  {wheelNames.map((name, i) =>
                    <NativeSelectOption key={name} value={i}>{name}</NativeSelectOption>)}
                </NativeSelect>
                <dl className="probe-values">
                  <div><dt>Yuk</dt><dd id="probe-load">–</dd></div>
                  <div><dt title="G‘ildirak markazining yo‘l tekisligidagi harakat burchagi">Sirpanish</dt><dd id="probe-angle">–</dd></div>
                  <div><dt>Aylanish</dt><dd id="probe-rpm">–</dd></div>
                </dl>
              </div>
              <div className="force-tools">
                <label><Input type="checkbox" id="show-forces" defaultChecked /> Shina kuchlari</label>
                <span id="force-legend"><span>Fₓ bo‘ylama</span><span>Fᵧ yonlama</span><small>1 m = 4 kN</small></span>
                <label><Input type="checkbox" id="show-airflow" aria-controls="air-readings" defaultChecked /> Havo oqimi</label>
                <label><Input type="checkbox" id="show-loads" /> G‘ildirak yuklari</label>
                <label><Input type="checkbox" id="show-grip" aria-controls="grip-plot" /> Ilashish ellipsi</label>
              </div>
              <div id="slip-key" hidden><span>Shina yo‘nalishi</span><span>Markaz harakati</span></div>
              <output id="air-readings" title="Kuzov proyeksiyalari atrofidagi taxminiy 2D potensial oqim"></output>
              <GripPlot />
            </section>
            <div className="track-picker">
              <span>Sinov yo‘lagi</span>
              <div id="stations" role="group" aria-label="Sinov yo‘lagi"></div>
              <a id="track-switch" href="?track=open-pad">Keng asfalt poligon</a>
            </div>
          </div>

          <div className="telemetry" aria-label="Telemetriya">
            <div className="metric metric-speed" title="Uzatma chiqishidagi aylanish va shina o‘lchami bo‘yicha tezlik."><span>Spidometr</span><div><output id="speed">0</output><small>km/soat</small></div></div>
            <div className="metric" title="Kuzovning yerga nisbatan gorizontal tezligi."><span>Yerga nisbatan</span><div><output id="ground-speed">0</output><small>km/soat</small></div></div>
            <div className="metric"><span>Uzatma</span><div><output id="gear">N</output></div></div>
            <div className="metric"><span>Tezlanish</span><div><output id="acceleration">0.00</output><small>g</small></div></div>
            <div className="metric"><span>Rul burchagi</span><div><output id="steering-angle">0.0</output><small>°</small></div></div>
            <div className="metric"><span>Yon og‘ish</span><div><output id="roll-angle">0.0</output><small>°</small></div></div>
            <div className="metric" title="Kuzov yo‘nalishi bilan oldinga harakat yo‘nalishi orasidagi burchak. Musbat qiymat o‘ng tomonga sirpanishni bildiradi."><span>Sirpanish burchagi</span><div><output id="drift-angle">–</output><small>°</small></div></div>
            <div className="metric"><span>G‘ildirak kontakti</span><div><output id="contacts">–</output><small>/ 4</small></div></div>
          </div>
        </section>

        <aside className="inspector" aria-label="Sozlamalar">
          <div className="inspector-title"><h2>Sozlamalar</h2><span id="vehicle-name">Mercedes-Benz 300 SL Gullwing</span></div>
          <Tabs className="inspector-tabs" defaultValue="physics">
            <TabsList className="tabs" aria-label="Sozlamalar bo‘limlari">
              <TabsTrigger id="physics-tab" aria-controls="physics-panel" value="physics">Fizika</TabsTrigger>
              <TabsTrigger id="camera-tab" aria-controls="camera-panel" value="camera">Kamera</TabsTrigger>
            </TabsList>
            <div className="inspector-scroll">
              <TabsContent forceMount id="physics-panel" aria-labelledby="physics-tab" value="physics">
                <details className="setting-group" open>
                  <summary>Avtomobil</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="vehicle-model">Mashina modeli</label>
                      <NativeSelect size="sm" id="vehicle-model" disabled />
                    </div>
                    <div className="import-actions">
                      <Button size="sm" variant="outline" type="button" id="import-car" disabled>GLB qo‘shish</Button>
                      <Input type="file" accept=".glb" id="car-file" hidden />
                      <Button size="sm" variant="outline" type="button" id="import-physics">Fizika JSON yuklash</Button>
                      <Input type="file" accept=".json" id="physics-file" hidden />
                    </div>
                  </div>
                </details>
                <details className="setting-group" open>
                  <summary>Haydash va tortish</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="driving-mode">Haydash rejimi</label>
                      <NativeSelect size="sm" id="driving-mode" aria-describedby="driving-mode-detail">
                        <NativeSelectOption value="normal">Odatiy</NativeSelectOption>
                        <NativeSelectOption value="drift">Drift</NativeSelectOption>
                      </NativeSelect>
                      <p className="setting-detail" id="driving-mode-detail">Odatiy rejimga qaytganda avvalgi haydash sozlamalari tiklanadi.</p>
                    </div>
                    <div className="setting">
                      <label htmlFor="drivetrain">Tortish turi</label>
                      <NativeSelect size="sm" id="drivetrain">
                        <NativeSelectOption value="fwd">Old (FWD)</NativeSelectOption>
                        <NativeSelectOption value="rwd">Orqa (RWD)</NativeSelectOption>
                        <NativeSelectOption value="awd">To‘liq (AWD 50:50)</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <div className="setting">
                      <label htmlFor="traction-control">Tortish nazorati (TCS)</label>
                      <Input type="checkbox" id="traction-control" aria-controls="traction-settings" />
                    </div>
                    <div id="traction-settings" hidden></div>
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Dvigatel</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="engine-mode">Sozlash usuli</label>
                      <NativeSelect size="sm" id="engine-mode">
                        <NativeSelectOption value="displacement">Hajm va kuch (%)</NativeSelectOption>
                        <NativeSelectOption value="rated">N·m va ot kuchi</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <div id="engine-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Rul, tormoz va ilashish</summary>
                  <div className="group-body" id="handling-controls" />
                </details>
                <details className="setting-group">
                  <summary>Orqa shina va differensial</summary>
                  <div className="group-body" id="drift-controls" />
                </details>
                <details className="setting-group">
                  <summary>Massa va barqarorlik</summary>
                  <div className="group-body">
                    <div id="mass-controls" />
                    <div id="stability-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Osma</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="damper-profile">Amortizator turi</label>
                      <NativeSelect size="sm" id="damper-profile" aria-describedby="damper-detail" />
                      <p className="setting-detail" id="damper-detail"></p>
                    </div>
                    <div id="suspension-controls" />
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Aerodinamika va shamol</summary>
                  <div className="group-body">
                    <p className="setting-detail" id="aero-area"></p>
                    <div id="aero-controls" />
                    <p className="setting-detail">Cd 0.312 — DrivAer sedanidan olingan tayanch qiymat. Cl musbat bo‘lsa o‘q yengillashadi, manfiy bo‘lsa yo‘lga bosiladi. Skeletda ikki tekislikdagi soddalashtirilgan oqim ko‘rsatiladi.</p>
                  </div>
                </details>
                <details className="setting-group">
                  <summary>Yo‘l va tormoz sinovi</summary>
                  <div className="group-body">
                    <div className="setting">
                      <label htmlFor="road-condition">Yo‘l qoplamasi</label>
                      <NativeSelect size="sm" id="road-condition" />
                    </div>
                    <Button size="sm" variant="outline" type="button" id="brake-trial" disabled>80 → 5 km/soat tormoz sinovi</Button>
                    <output id="brake-distances" aria-live="polite" className="setting-detail"></output>
                  </div>
                </details>
              </TabsContent>
              <TabsContent forceMount id="camera-panel" aria-labelledby="camera-tab" value="camera">
                <h3 id="camera-group-title"></h3>
                <div className="group-body" id="camera-controls" />
              </TabsContent>
              <details className="setting-group wheel-section">
                <summary id="wheel-heading">Osma telemetriyasi</summary>
                <Table className="wheel-readings" aria-labelledby="wheel-heading">
                  <TableHeader><TableRow><TableHead scope="col">O‘lchov</TableHead><TableHead scope="col">Old chap</TableHead><TableHead scope="col">Old o‘ng</TableHead><TableHead scope="col">Orqa chap</TableHead><TableHead scope="col">Orqa o‘ng</TableHead></TableRow></TableHeader>
                  <TableBody id="wheels">
                    <TableRow id="wheel-compression"><TableHead scope="row">Siqilish <small>mm</small></TableHead></TableRow>
                    <TableRow id="wheel-load"><TableHead scope="row">G‘ildirak yuki <small>kN</small></TableHead></TableRow>
                    <TableRow id="wheel-damper"><TableHead scope="row" title="Musbat qiymat siqilishni, manfiy qiymat qaytishni bildiradi.">Amortizator <small>kN</small></TableHead></TableRow>
                    <TableRow id="wheel-slip"><TableHead scope="row" title="Oldinga harakatda 0% erkin dumalashni, −100% g‘ildirak bloklanganini bildiradi.">Bo‘ylama sirpanish <small>%</small></TableHead></TableRow>
                    <TableRow id="wheel-angle"><TableHead scope="row" title="Harakatning g‘ildirak tekisligidan og‘ishi. Musbat qiymat o‘ng tomonni bildiradi.">Yonlama sirpanish <small>°</small></TableHead></TableRow>
                    <TableRow id="wheel-rpm"><TableHead scope="row" title="Manfiy qiymat orqaga aylanishni bildiradi.">Aylanish <small>RPM</small></TableHead></TableRow>
                  </TableBody>
                </Table>
              </details>
            </div>
          </Tabs>
          <div className="inspector-footer">
            <p id="settings-status" role="status"></p>
            <div className="inspector-actions">
              <Button size="sm" variant="outline" type="button" id="reset-settings">Standartga qaytish</Button>
              <Button size="sm" type="button" id="export-settings">JSON olish <DownloadIcon aria-hidden="true" /></Button>
            </div>
          </div>
        </aside>
      </main>
      <dialog id="wheel-dialog" aria-labelledby="import-title">
        <form id="wheel-form">
          <h2 id="import-title">G‘ildiraklarni tanlash</h2>
          <p id="import-description"></p>
          <div id="wheel-choices">
            {["Old chap", "Old o‘ng", "Orqa chap", "Orqa o‘ng"].map((label, index) => {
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
            <Button size="sm" variant="outline" type="button" id="cancel-import">Bekor qilish</Button>
            <Button size="sm" type="submit" id="drive-import">Poligonda sinash</Button>
          </div>
        </form>
      </dialog>

      <footer className="app-footer">
        <div className="shortcuts"><span><Kbd>W A S D</Kbd> Haydash</span><span><Kbd>Space</Kbd> Qo‘l tormozi</span><span><Kbd>C</Kbd> Kamera</span><span><Kbd>P</Kbd> Pauza</span></div>
        <a className="model-credit" href="./CREDITS.md">Mercedes GLB · Nic Cheung · CC BY 4.0</a>
        <span className="engine"><i></i> Rapier <span>·</span> 120 Hz</span>
      </footer>
    </>
  )
}

const root = createRoot(document.getElementById("lab-root")!)
flushSync(() => root.render(<LabUI />))

export { buttonVariants, inputStyles }
