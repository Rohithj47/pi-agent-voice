// Runs TinyASR off the main thread. Plain JavaScript because Node refuses to
// strip TypeScript types from files inside node_modules.
import { readFileSync, rmSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { gunzipSync } from "node:zlib";

const wasmFile = (/** @type {string} */ name) => readFileSync(new URL(`../../vendor/tinyasr/${name}`, import.meta.url));

/** @param {string} path */
function readModel(path) {
  const compressed = readFileSync(path);
  try {
    return gunzipSync(compressed);
  } catch {
    rmSync(path, { force: true });
    throw new Error("The speech model file was damaged and has been removed. Try again to download it.");
  }
}

let wasm = wasmFile("tinyasr-relaxed.wasm");
if (!WebAssembly.validate(wasm)) wasm = wasmFile("tinyasr.wasm");
const x = /** @type {any} */ (
  new WebAssembly.Instance(new WebAssembly.Module(wasm), { env: { now: () => performance.now() / 1000 } }).exports
);

// WASM memory can grow during any call, which detaches old views. Always make a new one.
const memory = () => new Uint8Array(x.memory.buffer);

/** Copies bytes into WASM memory for the duration of `use`. @template T @param {Uint8Array} bytes @param {(pointer: number) => T} use */
function withBytes(bytes, use) {
  const pointer = x.tinyasr_alloc(bytes.length);
  memory().set(bytes, pointer);
  try {
    return use(pointer);
  } finally {
    x.tinyasr_dealloc(pointer, bytes.length);
  }
}

/** @param {number} pointer */
function readString(pointer) {
  const bytes = memory();
  return Buffer.from(bytes.subarray(pointer, bytes.indexOf(0, pointer))).toString();
}

/** Runs a constructor that returns 0 and fills an error buffer on failure. @param {(error: number, length: number) => number} create */
function create(create) {
  return withBytes(new Uint8Array(512), (error) => {
    const handle = create(error, 512);
    if (!handle) throw new Error(`TinyASR: ${readString(error)}`);
    return handle;
  });
}

const asr = readModel(workerData.asr);
const vad = readModel(workerData.vad);
const models = withBytes(asr, (a) =>
  withBytes(vad, (v) => create((error, length) => x.tinyasr_load(a, asr.length, v, vad.length, error, length))),
);

/** @param {Float32Array} pcm 16 kHz mono */
function transcribe(pcm) {
  const file = withBytes(Buffer.from("en\0"), (language) =>
    create((error, length) => x.tinyasr_file_new(models, language, 0, error, length)),
  );
  try {
    withBytes(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), (samples) =>
      x.tinyasr_file_push(file, samples, pcm.length),
    );
    x.tinyasr_file_finish(file);
    const words = [];
    for (let json; (json = x.tinyasr_file_next(file)); ) {
      for (const word of JSON.parse(readString(json))) words.push(word.text);
    }
    return words.join(" ").replace(/\s+/g, " ").trim();
  } finally {
    x.tinyasr_file_free(file);
  }
}

parentPort?.on("message", ({ id, pcm }) => {
  try {
    parentPort?.postMessage({ id, text: transcribe(pcm) });
  } catch (error) {
    parentPort?.postMessage({ id, error: String(error) });
  }
});
