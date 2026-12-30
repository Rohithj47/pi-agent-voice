# pi-agent-voice

Voice input for [pi](https://github.com/earendil-works/pi). Hold a shortcut, speak, release, and the text lands in pi's prompt. It never sends the prompt for you.

- **Local:** speech recognition runs on your machine. No API key, and audio is never uploaded or saved.
- **Small:** a one-time 35 MB model download, then it works offline.

> **Status: early development.** Developed on an Apple Silicon Mac; other platforms are untested.
> Planned next: recognizing the function, type and file names in your repo.

## Install

Needs pi and Node 22.19 or newer.

```sh
pi install npm:pi-agent-voice
```

pi asks before downloading the model on first use.

| Action | How |
|---|---|
| Talk | Hold `Ctrl+Alt+R` or `Ctrl+Shift+R`, then release |
| Talk, in terminals that don't report key release | Press to start, press again to stop |
| Talk without a shortcut | `/dictate` to start, `/dictate` again to stop |
| Cancel | `Esc` |

English only for now. Recordings stop after 5 minutes.

## Privacy

The only network request is the model download from Hugging Face, pinned to one revision and checked against a SHA-256 hash. There is no telemetry. Models are cached in `~/.cache/pi-agent-voice`, or under `$XDG_CACHE_HOME` if you set it.

Like every pi extension, this runs with your full user permissions.

## Credits

- [TinyASR](https://github.com/dkaraush/tinyasr) speech recognition (Apache-2.0). Its WebAssembly builds are bundled in [`vendor/tinyasr`](vendor/tinyasr/SOURCE.md).
- [Silero VAD](https://github.com/snakers4/silero-vad) voice detection (MIT), downloaded with the model.
- [handy-recorder](https://github.com/handy-computer/handy-recorder) microphone capture (MIT).

## License

[MIT](LICENSE). Bundled TinyASR files are [Apache-2.0](vendor/tinyasr/LICENSE).

Unofficial, not affiliated with pi.
