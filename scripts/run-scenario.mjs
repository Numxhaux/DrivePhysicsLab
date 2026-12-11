import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { TRACE_TOLERANCES, firstDivergentTick, runScenario, telemetryCsv, timestepConvergence, validateScenario } from '../experiments.mjs';
import { runScenarioWithTelemetrySink } from '../src/experiments/runner.mjs';
import { createTelemetryRecorder, telemetryCsvRows } from '../src/experiments/telemetry.mjs';

async function streamTelemetry(source, directory) {
  // Match the collecting path: validation failure must not create output.
  validateScenario(source);
  await mkdir(directory);
  const spool = await mkdtemp(join(tmpdir(), 'drivephysicslab-telemetry-'));
  const handles = [];
  async function output(path, flags = 'wx') {
    const handle = await open(path, flags);
    handles.push(handle);
    return handle;
  }
  let failed = false;
  try {
    const telemetry = await output(join(directory, 'telemetry.json'));
    const vehicles = await output(join(directory, 'vehicles.csv'));
    const wheels = await output(join(directory, 'wheels.csv'));
    // The collecting JSON puts all vehicle rows before the wheel array. Spool
    // wheels to disk to preserve that layout without keeping the rows in RAM.
    const wheelJson = await output(join(spool, 'wheels.json'), 'wx+');
    const initial = createTelemetryRecorder().result;
    await telemetry.writeFile(JSON.stringify({ schemaVersion: initial.schemaVersion, units: initial.units }).slice(0, -1) + ',"vehicles":[');
    await vehicles.writeFile(telemetryCsv(initial, 'vehicles'));
    await wheels.writeFile(telemetryCsv(initial, 'wheels'));
    let delimiter = '';
    const result = await runScenarioWithTelemetrySink(source, async sample => {
      await telemetry.writeFile(delimiter + sample.vehicles.map(row => JSON.stringify(row)).join(','));
      await wheelJson.writeFile(delimiter + sample.wheels.map(row => JSON.stringify(row)).join(','));
      await vehicles.writeFile(telemetryCsvRows(sample, 'vehicles'));
      await wheels.writeFile(telemetryCsvRows(sample, 'wheels'));
      delimiter = ',';
    });
    await telemetry.writeFile('],"wheels":[');
    for await (const chunk of wheelJson.createReadStream({ start: 0, autoClose: false })) {
      await telemetry.writeFile(chunk);
    }
    await telemetry.writeFile(']}\n');
    return result;
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const closed = await Promise.allSettled(handles.map(handle => handle.close()));
    try {
      await rm(join(spool, 'wheels.json'), { force: true });
      await rmdir(spool);
    } catch (error) {
      if (!failed) throw error;
    }
    const closeError = closed.find(result => result.status === 'rejected');
    if (closeError && !failed) throw closeError.reason;
  }
}

async function readJson(path, limit) {
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const status = await file.stat();
    const { size } = status;
    if (!status.isFile() || size > limit) throw new RangeError(`${path} must be a regular file up to ${limit} bytes.`);
    const buffer = Buffer.alloc(size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== size) throw new Error(`${path} changed size while being read.`);
    const text = buffer.toString('utf8', 0, length);
    try {
      return JSON.parse(text);
    } catch (cause) {
      throw new SyntaxError(`Invalid JSON in "${path}": ${cause.message}`, { cause });
    }
  } finally {
    await file.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'stream-telemetry': { type: 'boolean' }, out: { type: 'string' }, compare: { type: 'string' }, numeric: { type: 'boolean' }, convergence: { type: 'boolean' },
  } });
  const streaming = values['stream-telemetry'];
  if (positionals.length !== 1 || values.convergence && values.compare || values.numeric && !values.compare ||
      streaming && (!values.out || values.convergence)) {
    throw new Error('Usage: node scripts/run-scenario.mjs <scenario.json> [--out <new-directory> [--stream-telemetry]] [--convergence | --compare <trace.json> [--numeric]]');
  }
  const source = await readJson(positionals[0], 2 * 1024 ** 2);
  if (values.convergence) {
    const report = await timestepConvergence(source);
    const text = JSON.stringify(report, null, 2) + '\n';
    if (values.out) {
      await mkdir(values.out);
      await writeFile(join(values.out, 'convergence.json'), text, { flag: 'wx' });
    }
    console.log(text.trimEnd());
    return;
  }

  const reference = values.compare ? await readJson(values.compare, 128 * 1024 ** 2) : null;
  if (values.compare && !Array.isArray(reference)) throw new TypeError('--compare requires a trace array.');
  const result = streaming ? await streamTelemetry(source, values.out) :
    await runScenario(source, { recordTelemetry: Boolean(values.out) });
  const difference = reference && firstDivergentTick(reference, result.trace, values.numeric ? TRACE_TOLERANCES : {});
  if (values.out) {
    if (!streaming) await mkdir(values.out);
    const files = {
      'manifest.json': JSON.stringify(result.manifest, null, 2) + '\n',
      'trace.json': JSON.stringify(result.trace) + '\n',
      ...(!streaming ? {
        'telemetry.json': JSON.stringify(result.telemetry) + '\n',
        'vehicles.csv': telemetryCsv(result.telemetry, 'vehicles'),
        'wheels.csv': telemetryCsv(result.telemetry, 'wheels'),
      } : {}),
    };
    for (const [file, contents] of Object.entries(files)) await writeFile(join(values.out, file), contents, { flag: 'wx' });
  }
  console.log(JSON.stringify({ ...result.manifest, ...(reference ? { firstDivergentTick: difference } : {}) }, null, 2));
  if (difference) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
