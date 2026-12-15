/* PocketMind — unit tests for helpers.js pure logic.
   Run: node test-unit.js */
const H = require("./site/helpers.js");
const I = require("./site/icons.js");
const fs = require("fs");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) pass++;
  else { fail++; console.log("FAIL: " + name + (extra ? " :: " + extra : "")); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-9); }

/* ---- tier / model catalogue sanity (verified HF sizes, 2026-12-12) ---- */
ok("lite model id", H.TIERS.lite.modelId === "onnx-community/SmolLM2-360M-Instruct-ONNX");
ok("standard model id", H.TIERS.standard.modelId === "onnx-community/Qwen3-0.6B-ONNX");
ok("lite webgpu q4 386.5MB",
  H.TIERS.lite.webgpu.dtype === "q4" && H.TIERS.lite.webgpu.sizeMB === 386.5);
ok("lite wasm q8 363.1MB",
  H.TIERS.lite.wasm.dtype === "q8" && H.TIERS.lite.wasm.sizeMB === 363.1);
ok("standard webgpu q4f16 569.8MB",
  H.TIERS.standard.webgpu.dtype === "q4f16" && H.TIERS.standard.webgpu.sizeMB === 569.8);
ok("standard wasm q8 617.7MB",
  H.TIERS.standard.wasm.dtype === "q8" && H.TIERS.standard.wasm.sizeMB === 617.7);
ok("whisper ~41MB q8",
  H.OPTIONAL_MODELS.whisper.modelId === "onnx-community/whisper-tiny.en" &&
  H.OPTIONAL_MODELS.whisper.sizeMB === 41 && H.OPTIONAL_MODELS.whisper.dtype === "q8");
ok("embeddings 23MB q8",
  H.OPTIONAL_MODELS.embeddings.modelId === "Xenova/all-MiniLM-L6-v2" &&
  H.OPTIONAL_MODELS.embeddings.sizeMB === 23.0);
ok("kokoro 86-92MB",
  H.OPTIONAL_MODELS.kokoro.modelId === "onnx-community/Kokoro-82M-v1.0-ONNX" &&
  /86/.test(H.OPTIONAL_MODELS.kokoro.sizeLabel));
ok("transformers CDN pinned 4.3.2", /transformers@4\.3\.2$/.test(H.TRANSFORMERS_CDN));
ok("kokoro CDN pinned 1.2.1", /kokoro-js@1\.2\.1/.test(H.KOKORO_CDN));
ok("4 voices incl af_heart",
  H.VOICES.length === 4 && H.VOICES.some((v) => v.id === "af_heart") &&
  H.VOICES.some((v) => v.id === "bf_emma"));
ok("tierForDevice lite forces wasm q8 (WebGPU gibberish bug)", (() => {
  const i = H.tierForDevice("lite", true);
  return i.device === "wasm" && i.dtype === "q8" && i.sizeLabel === "363.1 MB";
})());
ok("tierForDevice standard keeps webgpu", (() => {
  const i = H.tierForDevice("standard", true);
  return i.device === "webgpu" && i.dtype === "q4f16";
})());
ok("tierForDevice wasm", (() => {
  const i = H.tierForDevice("standard", false);
  return i.device === "wasm" && i.dtype === "q8" && i.sizeLabel === "617.7 MB";
})());
ok("tierForDevice bad key falls back to lite",
  H.tierForDevice("nope", true).tier.key === "lite");
ok("recommend standard with webgpu+RAM",
  H.recommendTier({ webgpu: true, deviceMemory: 8 }) === "standard");
ok("recommend lite without webgpu",
  H.recommendTier({ webgpu: false, deviceMemory: 8 }) === "lite");
ok("recommend lite with low RAM",
  H.recommendTier({ webgpu: true, deviceMemory: 2 }) === "lite");
ok("recommend standard webgpu unknown RAM",
  H.recommendTier({ webgpu: true, deviceMemory: null }) === "standard");

/* ---- formatting ---- */
ok("formatBytes B", H.formatBytes(512) === "512 B");
ok("formatBytes KB", H.formatBytes(2048) === "2 KB");
ok("formatBytes MB", H.formatBytes(272.4 * 1024 * 1024) === "272 MB");
ok("formatBytes GB", H.formatBytes(2.5 * 1024 ** 3) === "2.5 GB");
ok("formatBytes unknown", H.formatBytes(null) === "unknown" && H.formatBytes(-1) === "unknown");
ok("formatMB trims .0", H.formatMB(41) === "41 MB" && H.formatMB(23.0) === "23 MB");
ok("formatMB keeps decimal", H.formatMB(569.8) === "569.8 MB");
ok("progressPercent", H.progressPercent(50, 200) === 25 &&
  H.progressPercent(300, 200) === 100 && H.progressPercent(10, 0) === 0);

/* ---- quick actions ---- */
ok("5 quick actions", H.QUICK_ACTIONS.length === 5);
ok("quick labels", ["Explain simply", "Summarise", "Write a message",
  "Translate to Pidgin", "Fix my English"]
  .every((l) => H.QUICK_ACTIONS.some((a) => a.label === l)));
ok("quick inserts template into empty input",
  H.applyQuickAction("explain", "") === "Explain this simply, like I'm new to it: ");
ok("quick wraps existing text",
  H.applyQuickAction("pidgin", "Good morning") ===
    "Translate this to Nigerian Pidgin:\n\nGood morning");
ok("quick does not double-apply",
  H.applyQuickAction("fix", "Fix my English and show me the corrected version:\n\nI go school") ===
    "Fix my English and show me the corrected version:\n\nI go school");
ok("quick unknown key leaves text", H.applyQuickAction("nope", "hi") === "hi");

/* ---- history trim ---- */
ok("trim keeps short history",
  H.trimHistory([{ role: "user", content: "hi" }]).length === 1);
ok("trim caps message count", (() => {
  const many = Array.from({ length: 60 }, (_, i) => ({ role: "user", content: "m" + i }));
  const t = H.trimHistory(many);
  return t.length === H.HISTORY_MAX_MESSAGES && t[t.length - 1].content === "m59";
})());
ok("trim caps chars keeping newest", (() => {
  const msgs = [
    { role: "user", content: "a".repeat(9000) },
    { role: "assistant", content: "b".repeat(9000) },
    { role: "user", content: "newest" }
  ];
  const t = H.trimHistory(msgs, 40, 10000);
  return t[t.length - 1].content === "newest" &&
    t.reduce((s, m) => s + m.content.length, 0) <= 10000;
})());
ok("trim truncates single huge message", (() => {
  const t = H.trimHistory([{ role: "user", content: "x".repeat(5000) }], 40, 1000);
  return t.length === 1 && t[0].content.length === 1000;
})());
ok("trim drops junk entries",
  H.trimHistory([{ role: "system", content: "s" }, null, { role: "user", content: "" },
    { role: "user", content: "ok" }]).length === 1);
ok("trim handles non-array", H.trimHistory(null).length === 0);

/* ---- prompt building ---- */
ok("system prompt mentions Pidgin + no browsing",
  /Pidgin/.test(H.SYSTEM_PROMPT) && /cannot/.test(H.SYSTEM_PROMPT));
ok("standard system prompt disables thinking",
  /\/no_think/.test(H.systemPromptFor("standard")));
ok("lite system prompt has no /no_think",
  !/\/no_think/.test(H.systemPromptFor("lite")));
ok("buildChatMessages shape", (() => {
  const m = H.buildChatMessages(
    [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }],
    "explain rain", { tierKey: "lite" });
  return m[0].role === "system" && m.length === 4 &&
    m[3].role === "user" && m[3].content === "explain rain";
})());
ok("buildChatMessages grounds in docs", (() => {
  const m = H.buildChatMessages([], "when is rent due?", {
    tierKey: "standard",
    snippets: [{ source: "Lease", text: "Rent is due on the 1st." }]
  });
  const last = m[m.length - 1].content;
  return /ONLY the document excerpts/.test(last) &&
    /Rent is due on the 1st/.test(last) && /Lease/.test(last) &&
    /when is rent due/.test(last);
})());
ok("buildDocPrompt says admit missing answer",
  /do not contain the answer, say so/.test(
    H.buildDocPrompt("q", [{ source: "s", text: "t" }])));
ok("cleanAssistantText strips think block",
  H.cleanAssistantText("<think>secret reasoning</think>Answer here") === "Answer here");
ok("cleanAssistantText strips dangling think while streaming",
  H.cleanAssistantText("Partial <think>still thinking") === "Partial ");
ok("cleanAssistantText plain text untouched",
  H.cleanAssistantText("  Hello there") === "Hello there");

/* ---- chunking ---- */
ok("chunk empty", H.chunkText("").length === 0 && H.chunkText("   ").length === 0);
ok("chunk short text single", H.chunkText("hello world").length === 1);
ok("chunk long text splits with overlap", (() => {
  const text = ("Sentence number one is here. ").repeat(120); // ~3600 chars
  const chunks = H.chunkText(text);
  return chunks.length >= 4 && chunks.every((c) => c.length <= 820);
})());
ok("chunk covers start and end", (() => {
  const text = "START " + "word ".repeat(600) + "END";
  const chunks = H.chunkText(text);
  return chunks[0].startsWith("START") && chunks[chunks.length - 1].endsWith("END");
})());
ok("chunk overlap shares text", (() => {
  const text = Array.from({ length: 400 }, (_, i) => "w" + i).join(" ");
  const chunks = H.chunkText(text, 800, 120);
  if (chunks.length < 2) return false;
  const tailWords = chunks[0].split(" ").slice(-5);
  return tailWords.some((w) => chunks[1].split(" ").includes(w));
})());
ok("chunk respects custom size",
  H.chunkText("a ".repeat(1000), 200, 40).every((c) => c.length <= 210));

/* ---- cosine / topK ---- */
ok("cosine identical = 1", near(H.cosine([1, 0], [1, 0]), 1));
ok("cosine orthogonal = 0", near(H.cosine([1, 0], [0, 1]), 0));
ok("cosine opposite = -1", near(H.cosine([1, 0], [-1, 0]), -1));
ok("cosine zero vector safe", H.cosine([0, 0], [1, 1]) === 0);
ok("cosine mismatched lengths safe", H.cosine([1], [1, 2]) === 0);
ok("topKChunks ranks best first, caps k", (() => {
  const chunks = [
    { source: "a", text: "far", vector: [0, 1] },
    { source: "b", text: "near", vector: [1, 0] },
    { source: "c", text: "mid", vector: [0.7, 0.7] }
  ];
  const top = H.topKChunks(chunks, [1, 0], 2);
  return top.length === 2 && top[0].text === "near" && top[1].text === "mid" &&
    top[0].score > top[1].score;
})());
ok("roundVector", JSON.stringify(H.roundVector([0.123456, -0.5], 4)) ===
  JSON.stringify([0.1235, -0.5]));
ok("docsFit small ok", H.docsFit([{ source: "s", text: "t", vector: [0.1] }]));
ok("docsFit rejects too many chunks",
  !H.docsFit(Array.from({ length: H.DOC_MAX_CHUNKS + 1 },
    () => ({ source: "s", text: "t", vector: [0.1] }))));

/* ---- audio helpers ---- */
ok("resample 48k->16k length", (() => {
  const out = H.resampleLinear(new Float32Array(48000).fill(0.5), 48000, 16000);
  return out.length === 16000 && near(out[100], 0.5, 1e-6);
})());
ok("resample same rate copies", (() => {
  const input = new Float32Array([0.1, 0.2]);
  const out = H.resampleLinear(input, 16000, 16000);
  return out.length === 2 && out !== input;
})());
ok("resample empty safe", H.resampleLinear(new Float32Array(0), 48000).length === 0);
ok("mixToMono averages", (() => {
  const out = H.mixToMono([new Float32Array([1, 0]), new Float32Array([0, 1])]);
  return near(out[0], 0.5) && near(out[1], 0.5);
})());
ok("encodeWav header + size", (() => {
  const wav = H.encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 24000);
  const head = String.fromCharCode(...wav.slice(0, 4));
  return head === "RIFF" && wav.length === 44 + 8 &&
    String.fromCharCode(...wav.slice(8, 12)) === "WAVE";
})());
ok("splitForSpeech sentences", (() => {
  const parts = H.splitForSpeech("Hello there. How are you today? I am fine!", 20);
  return parts.length >= 2 && parts.every((p) => p.length <= 20);
})());
ok("splitForSpeech long sentence hard-splits", (() => {
  const parts = H.splitForSpeech("word ".repeat(200).trim(), 100);
  return parts.length > 3 && parts.every((p) => p.length <= 100);
})());
ok("splitForSpeech empty", H.splitForSpeech("").length === 0);
ok("isGibberish catches phone symbol output",
  H.isGibberish("'2\";2/2.,!:#*&24+4/::>)53-%") === true);
ok("isGibberish passes normal English",
  H.isGibberish("Hello! I am PocketMind, a small assistant on your phone.") === false);
ok("isGibberish never judges short replies", H.isGibberish("ok :)") === false);
ok("buildChatMessages drops gibberish assistant history", (() => {
  const m = H.buildChatMessages(
    [{ role: "user", content: "hi" },
     { role: "assistant", content: "'2\";2/2.,!:#*&24+4/::>)53-%" }],
    "who are you?", { tierKey: "mini" });
  return m.length === 3 && m[1].content === "hi" && m[2].content === "who are you?";
})());


/* ---- icon registry (v6: zero emoji UI) ---- */
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
ok("icon registry has 30+ icons", Object.keys(I.ICONS).length >= 30,
  Object.keys(I.ICONS).length + " icons");
ok("icon() renders svg in system style", (() => {
  const svg = I.icon("brain", 22);
  return svg.startsWith("<svg") && svg.includes('viewBox="0 0 24 24"') &&
    svg.includes('stroke-width="1.8"') && svg.includes('width="22"');
})());
ok("icon() falls back to info for unknown names",
  I.icon("nope-not-real") === I.icon("info"));
ok("no emoji in icon registry markup",
  !EMOJI_RE.test(Object.values(I.ICONS).join("")));
ok("no emoji in index.html / app.js UI source", (() => {
  const html = fs.readFileSync(__dirname + "/site/index.html", "utf8");
  const app = fs.readFileSync(__dirname + "/site/app.js", "utf8");
  return !EMOJI_RE.test(html) && !EMOJI_RE.test(app);
})());
ok("every data-icon placeholder + icon() call is registered", (() => {
  const html = fs.readFileSync(__dirname + "/site/index.html", "utf8");
  const app = fs.readFileSync(__dirname + "/site/app.js", "utf8");
  const names = new Set();
  for (const m of html.matchAll(/data-icon="([a-zA-Z]+)"/g)) names.add(m[1]);
  for (const m of app.matchAll(/icon\("([a-zA-Z]+)"/g)) names.add(m[1]);
  const missing = [...names].filter((n) => !I.ICONS[n]);
  return missing.length === 0;
})());
ok("sw caches icons.js shell", (() => {
  const sw = fs.readFileSync(__dirname + "/site/sw.js", "utf8");
  return sw.includes('"./icons.js"') && /pocketmind-v\d+/.test(sw);
})());

console.log("\n" + pass + "/" + (pass + fail) + " unit tests passed");
process.exit(fail === 0 ? 0 : 1);
