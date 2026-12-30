import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isKeyRelease, isKeyRepeat, isKittyProtocolActive, matchesKey } from "@earendil-works/pi-tui";
import { DOWNLOAD_BYTES, downloadModels, modelsReady, Speech } from "./src/speech/index.ts";

const SHORTCUTS = ["ctrl+alt+r", "ctrl+shift+r"] as const;
const SHORTCUT_LABEL = "Ctrl+Alt+R";
// The R key going up, whatever modifiers are still down: people often let go of Ctrl first.
const R_KEY = /^\x1b\[(?:114|\d+:\d*:114)[:;u]/;
const MIN_HOLD_MS = 300;
// Stops a recording whose key release never arrived, e.g. after switching windows.
const MAX_RECORDING_MS = 5 * 60_000;

type Phase = "idle" | "downloading" | "recording" | "transcribing";

export default function (pi: ExtensionAPI) {
  const speech = new Speech();
  let phase: Phase = "idle";
  // Changes whenever a dictation ends or is cancelled, so late async results are dropped.
  let run = 0;
  let heldSince: number | undefined;
  let limit: NodeJS.Timeout | undefined;
  let download: AbortController | undefined;
  let stopListening: (() => void) | undefined;

  const status = (ctx: ExtensionContext, text?: string) => ctx.ui.setStatus("pi-agent-voice", text);
  const message = (error: unknown) => {
    if ((error as { code?: string })?.code === "PermissionDenied")
      return "Microphone access is off for this terminal. Allow it in your system's privacy settings, then restart the terminal.";
    return error instanceof Error ? error.message : String(error);
  };

  function reset(ctx: ExtensionContext) {
    run++;
    phase = "idle";
    heldSince = undefined;
    clearTimeout(limit);
    status(ctx);
  }

  async function getModels(ctx: ExtensionContext) {
    phase = "downloading";
    const current = run;
    try {
      const megabytes = Math.round(DOWNLOAD_BYTES / 1e6);
      const ok = await ctx.ui.confirm(
        "Download speech model?",
        `Voice input needs a one-time ${megabytes} MB download from Hugging Face. After that it works offline, and audio never leaves your machine.`,
      );
      if (!ok || current !== run) return;
      download = new AbortController();
      status(ctx, "Downloading speech model 0% (Esc cancels)");
      await downloadModels((fraction) => {
        if (current === run) status(ctx, `Downloading speech model ${Math.floor(fraction * 100)}% (Esc cancels)`);
      }, download.signal);
      if (current === run) ctx.ui.notify(`Voice input is ready. Hold ${SHORTCUT_LABEL} and speak, or use /dictate.`, "info");
    } catch (error) {
      if (current === run) ctx.ui.notify(`Voice input: ${message(error)}`, "error");
    } finally {
      download = undefined;
      if (current === run) reset(ctx);
    }
  }

  async function start(ctx: ExtensionContext, held: boolean) {
    if (!modelsReady()) return getModels(ctx);
    const current = ++run;
    phase = "recording";
    heldSince = held ? Date.now() : undefined;
    status(ctx, "Opening microphone…");
    try {
      await speech.start();
      if (current !== run || phase !== "recording") return;
      status(ctx, held ? "● Listening, release to finish (Esc cancels)" : "● Listening, press again to finish (Esc cancels)");
      limit = setTimeout(() => void finish(ctx), MAX_RECORDING_MS);
    } catch (error) {
      // If finish() is already waiting on this recording, it reports the error.
      if (current !== run || phase !== "recording") return;
      reset(ctx);
      ctx.ui.notify(`Voice input: ${message(error)}`, "error");
    }
  }

  async function finish(ctx: ExtensionContext) {
    const current = run;
    phase = "transcribing";
    heldSince = undefined;
    clearTimeout(limit);
    status(ctx, "Transcribing… (Esc cancels)");
    try {
      const text = await speech.stop();
      if (current !== run) return;
      if (text) {
        const before = ctx.ui.getEditorText();
        ctx.ui.pasteToEditor(before && !/\s$/.test(before) ? ` ${text}` : text);
      } else ctx.ui.notify("Voice input: no speech heard", "warning");
    } catch (error) {
      if (current === run) ctx.ui.notify(`Voice input: ${message(error)}`, "error");
    } finally {
      if (current === run) reset(ctx);
    }
  }

  async function cancel(ctx: ExtensionContext) {
    download?.abort();
    reset(ctx);
    await speech.cancel();
  }

  async function toggle(ctx: ExtensionContext, held: boolean) {
    if (ctx.mode !== "tui") return;
    if (phase === "idle") await start(ctx, held);
    else if (phase === "recording") await finish(ctx);
  }

  for (const shortcut of SHORTCUTS) {
    pi.registerShortcut(shortcut, {
      description: "Voice input: hold to talk",
      handler: (ctx) => toggle(ctx, isKittyProtocolActive()),
    });
  }

  pi.registerCommand("dictate", {
    description: "Start or stop voice input",
    handler: async (_args, ctx) => toggle(ctx, false),
  });

  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    stopListening?.();
    stopListening = ctx.ui.onTerminalInput((data) => {
      if (isKeyRelease(data)) {
        if (heldSince === undefined || phase !== "recording" || !R_KEY.test(data)) return;
        if (Date.now() - heldSince >= MIN_HOLD_MS) void finish(ctx);
        else {
          void cancel(ctx);
          ctx.ui.notify(`Voice input: hold ${SHORTCUT_LABEL} while you speak`, "info");
        }
        return { consume: true };
      }
      if (isKeyRepeat(data) && SHORTCUTS.some((shortcut) => matchesKey(data, shortcut))) return { consume: true };
      const cancellable = phase === "recording" || phase === "transcribing" || download !== undefined;
      if (cancellable && matchesKey(data, "escape")) {
        void cancel(ctx);
        return { consume: true };
      }
    });
  });

  pi.on("session_shutdown", async () => {
    run++;
    phase = "idle";
    clearTimeout(limit);
    stopListening?.();
    download?.abort();
    await speech.close();
  });
}
