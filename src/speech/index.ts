// Speech to text with no pi imports, so other front ends can reuse it.
import type { Recorder } from "@handy-computer/recorder";
import { Transcriber } from "./transcriber.ts";

export { DOWNLOAD_BYTES, downloadModels, modelsReady } from "./models.ts";

async function openMicrophone(): Promise<Recorder> {
  // Imported on first use: it loads a native binary.
  const { Recorder, SPEECH } = await import("@handy-computer/recorder");
  const recorder = await Recorder.open(SPEECH);
  try {
    recorder.start();
  } catch (error) {
    await recorder.close();
    throw error;
  }
  return recorder;
}

export class Speech {
  private transcriber = new Transcriber();
  private recording?: Promise<Recorder>;

  /** Resolves once the microphone is capturing. */
  async start(): Promise<void> {
    if (this.recording) throw new Error("Already recording");
    const recording = openMicrophone();
    this.recording = recording;
    this.transcriber.warmUp();
    try {
      await recording;
    } catch (error) {
      if (this.recording === recording) this.recording = undefined;
      throw error;
    }
  }

  /** Stops recording and returns the text. Fine to call before start() resolves. */
  async stop(): Promise<string> {
    const recorder = await this.takeRecorder();
    if (!recorder) return "";
    try {
      const { samples } = await recorder.stop();
      return samples.length ? await this.transcriber.transcribe(samples) : "";
    } finally {
      await recorder.close();
    }
  }

  /** Stops recording and discards the audio. */
  async cancel(): Promise<void> {
    const recorder = await this.takeRecorder().catch(() => undefined);
    await recorder?.close();
  }

  async close(): Promise<void> {
    await Promise.all([this.cancel(), this.transcriber.close()]);
  }

  private async takeRecorder(): Promise<Recorder | undefined> {
    const recording = this.recording;
    this.recording = undefined;
    return recording;
  }
}
