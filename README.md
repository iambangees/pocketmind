# PocketMind 🧠

**AI that lives on your phone.** A static, installable web app (PWA) that
downloads a small open AI model once, then runs it **fully on-device** —
chat, voice typing, read-aloud and document Q&A with zero network, no
account and no server. Nothing you type, say or paste ever leaves the phone.

Built for places where data is expensive and network is unreliable:
pay the download once (Wi-Fi recommended), then it is free forever.

## What it does

- **Chat** with streaming replies, stop button, copy, saved history
  (localStorage, capped), new-chat reset, and quick actions:
  *Explain simply · Summarise · Write a message · Translate to Pidgin ·
  Fix my English*.
- **Two model tiers** (pick one; sizes verified against the Hugging Face
  API on 2026-12-12, plus small config/tokenizer files):
  - **Lite** — SmolLM2 360M (`onnx-community/SmolLM2-360M-Instruct-ONNX`):
    272.4 MB on WebGPU (q4f16) / 363.1 MB on WASM (q8).
  - **Standard** — Qwen3 0.6B (`onnx-community/Qwen3-0.6B-ONNX`):
    569.8 MB on WebGPU (q4f16) / 617.7 MB on WASM (q8).
- **Capability check** up front: WebGPU adapter, reported RAM, storage
  used/allowed, online/offline — and a tier recommendation for the phone.
- **Voice typing** — Whisper tiny.en (`onnx-community/whisper-tiny.en`,
  ~41 MB, optional one-time download). Mic audio is decoded, mixed to
  mono, resampled to 16 kHz and transcribed on-device into the input box.
- **Read aloud** — Kokoro (`onnx-community/Kokoro-82M-v1.0-ONNX`,
  ~86–92 MB, optional). Four voices (af_heart, af_bella, am_michael,
  bf_emma), sentence-chunked playback with stop.
- **Ask your documents** — paste text or upload `.txt`/`.md`; MiniLM
  embeddings (`Xenova/all-MiniLM-L6-v2`, ~23 MB, optional) index ~800-char
  chunks locally, answers are grounded in the top 4 excerpts, and the
  excerpts are quoted under the reply. Capped at 500 excerpts / ~3.5 MB
  stored; clear-all button included.
- **Storage management** — downloaded models are detected from Cache
  Storage (not self-reported flags), listed in Settings (☰) with real
  sizes, and deletable one by one.

**Nothing downloads automatically.** The app shell loads instantly with
zero external requests; Transformers.js / Kokoro are lazy-imported from
CDN only after an explicit download tap, and every optional model shows
its size and asks first. Sending a message with no model loaded explains
the download step instead of starting one.

## Honest limits

- This is a **small on-device model, not big cloud AI**. Great for
  explaining, summarising, drafting, fixing English and Pidgin help.
  It can be wrong on hard facts and maths, and replies are slower than
  ChatGPT — especially on WASM-only (no WebGPU) phones, where Standard
  tier will feel slow. Lite is the safer pick there.
- First download is heavy (272–618 MB depending on tier/device). Use Wi-Fi.
- Voice typing is English-first (Whisper tiny.en); Pidgin speech will be
  rough. Read-aloud voices are English voices.
- Document answers only use the excerpts shown; if they don't contain
  the answer, the model is instructed to say so (small models don't
  always obey — check the quotes).
- Models live in the browser cache: clearing browser/site data deletes
  models, chats and documents. Some browsers evict cache under storage
  pressure, which means re-downloading.
- Cancel during download: Transformers.js has no AbortController for
  pipeline loading, so Cancel resets PocketMind and discards the result,
  but bytes already fetched may finish landing in the browser cache in
  the background. The UI says this plainly; delete the model in Settings
  to reclaim space.

## API notes / uncertainties (flagged, not hidden)

- **dtype mapping:** `dtype: "q4f16"` → `model_q4f16.onnx`;
  `dtype: "q8"` → the 8-bit quantized file (`model_quantized.onnx` in
  these repos). WebGPU uses q4f16; WASM falls back to q8 because q4f16
  needs fp16 support WASM doesn't reliably have. If a future
  Transformers.js renames the q8 file, the WASM path is the one to check.
- **Qwen3 thinking mode:** disabled via `/no_think` in the system prompt
  (plus `<think>…</think>` stripping on output) rather than relying on
  `enable_thinking` chat-template options, which the pipeline API may
  not forward.
- **Kokoro:** `KokoroTTS.from_pretrained(id, {dtype:"q8", device:"wasm",
  progress_callback})` from `kokoro-js@1.2.1/+esm`. Playback tries
  `audio.toBlob()` → raw samples + built-in WAV encoder → `audio.play()`,
  since RawAudio's shape has varied across versions. If
  `progress_callback` is ignored by the library, the download still
  works, just without a moving bar.
- **Streaming/stop:** `TextStreamer` + `InterruptableStoppingCriteria`
  from `@huggingface/transformers@4.3.2` (jsDelivr ESM), `env.allowLocalModels = false`.
- The service worker (`pocketmind-v1`) caches only the app shell and
  deliberately never deletes other caches — wiping
  `transformers-cache` would force a 272 MB+ re-download.

None of the model paths were exercised end-to-end in the build sandbox
(by design — tests never download big models); first real proof is a
phone download + chat. The shell, capability checks, guards and all
pure logic are test-covered.

## Develop / test

Static site, no build step: serve `site/` with anything.

```sh
node test-unit.js     # 71 checks: helpers (chunking, cosine, prompts, audio…)
node test-browser.js  # 25 headless checks: shell, tiers, guards, settings
python3 scripts/make-icons.py  # regenerate icons + banner (PIL)
```

Layout: `site/index.html` (UI + styles), `site/app.js` (app logic,
lazy model loading), `site/helpers.js` (UMD pure logic shared with
tests), `site/sw.js`, `site/manifest.webmanifest`.
