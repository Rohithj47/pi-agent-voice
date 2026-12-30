import { Worker } from "node:worker_threads";
import { modelPaths } from "./models.ts";

type Job = { resolve: (text: string) => void; reject: (error: Error) => void };

/** Owns the worker thread. The model stays loaded until close(). */
export class Transcriber {
  private worker?: Worker;
  private jobs = new Map<number, Job>();
  private nextId = 0;

  /** Starts loading the model. Safe to call repeatedly. */
  warmUp(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: modelPaths });
    this.worker = worker;
    worker.unref();
    worker.on("message", ({ id, text, error }) => {
      const job = this.jobs.get(id);
      this.jobs.delete(id);
      if (error) job?.reject(new Error(error));
      else job?.resolve(text);
    });
    const fail = (error: Error) => {
      if (this.worker !== worker) return;
      this.worker = undefined;
      for (const job of this.jobs.values()) job.reject(error);
      this.jobs.clear();
    };
    worker.on("error", (error) => fail(error instanceof Error ? error : new Error(String(error))));
    worker.on("exit", () => fail(new Error("Speech recognition stopped unexpectedly")));
    return worker;
  }

  transcribe(pcm: Float32Array): Promise<string> {
    const worker = this.warmUp();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      worker.postMessage({ id, pcm });
    });
  }

  async close(): Promise<void> {
    await this.worker?.terminate();
  }
}
