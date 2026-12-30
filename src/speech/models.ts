import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const REVISION = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239";
const BASE_URL = `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${REVISION}/models/`;

const FILES = [
  { name: "en-ru-uk.tzf.gz", size: 33_400_935, sha256: "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53" },
  { name: "silero_vad.onnx.gz", size: 1_936_861, sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13" },
];

export const DOWNLOAD_BYTES = FILES.reduce((sum, file) => sum + file.size, 0);

// Outside the package, so updates and reinstalls keep the models.
const cacheDir = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "pi-agent-voice", REVISION.slice(0, 12));

export const modelPaths = {
  asr: join(cacheDir, FILES[0].name),
  vad: join(cacheDir, FILES[1].name),
};

export const modelsReady = () => FILES.every((file) => existsSync(join(cacheDir, file.name)));

/** Downloads missing models. A file only gets its final name once its hash matches. */
export async function downloadModels(onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void> {
  await mkdir(cacheDir, { recursive: true });
  let done = 0;
  for (const file of FILES) {
    const target = join(cacheDir, file.name);
    if (existsSync(target)) {
      done += file.size;
      continue;
    }
    const temp = `${target}.${randomUUID()}.tmp`;
    try {
      const response = await fetch(BASE_URL + file.name, { signal });
      if (!response.ok || !response.body) throw new Error(`Model download failed (HTTP ${response.status})`);
      const hash = createHash("sha256");
      const out = await open(temp, "wx");
      try {
        for await (const chunk of response.body) {
          hash.update(chunk);
          await out.writeFile(chunk);
          done += chunk.length;
          onProgress(Math.min(1, done / DOWNLOAD_BYTES));
        }
      } finally {
        await out.close();
      }
      if (hash.digest("hex") !== file.sha256) throw new Error(`${file.name} did not match its expected checksum`);
      await rename(temp, target);
    } finally {
      await rm(temp, { force: true });
    }
  }
}
