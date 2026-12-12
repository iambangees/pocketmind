/* PocketMind helpers — pure logic, shared by the app and Node tests (UMD).
   No DOM, no network, no model code lives here. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.PocketHelpers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- model catalogue (sizes verified against the Hugging Face
     API on 2026-12-12; each download also pulls small config/tokenizer
     files on top of the .onnx weight file quoted here) ---------- */
  var TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
  var KOKORO_CDN = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";

  /* dtype note: q4f16 produced symbol-gibberish on a real Android phone
     (fp16 GPU bug, 2026-12-12), so Mini/Lite use q4 on WebGPU even though
     the download is bigger. WASM uses q8. Standard keeps q4f16 (q4 would
     be 919MB) — strong phones only anyway. */
  var TIERS = {
    mini: {
      key: "mini",
      name: "Mini",
      modelId: "onnx-community/SmolLM2-135M-Instruct-ONNX",
      modelLabel: "SmolLM2 135M",
      webgpu: { dtype: "q4", sizeMB: 180.6 },
      wasm: { dtype: "q8", sizeMB: 135.7 },
      blurb: "Smallest and safest — runs on almost any phone without " +
        "crashing the tab. Simple answers, drafting, Pidgin help.",
      speed: "Start here if unsure. Upgrade later if your phone handles it."
    },
    lite: {
      key: "lite",
      name: "Lite",
      modelId: "onnx-community/SmolLM2-360M-Instruct-ONNX",
      modelLabel: "SmolLM2 360M",
      webgpu: { dtype: "q4", sizeMB: 386.5 },
      wasm: { dtype: "q8", sizeMB: 363.1 },
      blurb: "Fastest answers, smallest download. Best for explaining, " +
        "summarising, drafting short messages and Pidgin help.",
      speed: "Quickest on most phones. Works even without WebGPU (slower)."
    },
    standard: {
      key: "standard",
      name: "Standard",
      modelId: "onnx-community/Qwen3-0.6B-ONNX",
      modelLabel: "Qwen3 0.6B",
      webgpu: { dtype: "q4f16", sizeMB: 569.8 },
      wasm: { dtype: "q8", sizeMB: 617.7 },
      blurb: "Smarter, better English and reasoning. STRONG PHONES ONLY " +
        "(8GB+ RAM): on smaller phones loading it can crash the browser " +
        "tab (\"Aw, Snap!\"). Lite is the safe pick for most phones.",
      speed: "Needs WebGPU + lots of free RAM. If it crashes, use Lite."
    }
  };

  var OPTIONAL_MODELS = {
    whisper: {
      key: "whisper", name: "Voice typing (Whisper tiny.en)",
      modelId: "onnx-community/whisper-tiny.en", dtype: "q8", sizeMB: 41,
      sizeLabel: "~41 MB"
    },
    embeddings: {
      key: "embeddings", name: "Document search (MiniLM)",
      modelId: "Xenova/all-MiniLM-L6-v2", dtype: "q8", sizeMB: 23.0,
      sizeLabel: "~23 MB"
    },
    kokoro: {
      key: "kokoro", name: "Read aloud (Kokoro)",
      modelId: "onnx-community/Kokoro-82M-v1.0-ONNX", dtype: "q8",
      sizeMB: 92.4, sizeLabel: "~86–92 MB"
    }
  };

  var VOICES = [
    { id: "af_heart", label: "Heart — warm female (US)" },
    { id: "af_bella", label: "Bella — bright female (US)" },
    { id: "am_michael", label: "Michael — male (US)" },
    { id: "bf_emma", label: "Emma — female (UK)" }
  ];

  var SYSTEM_PROMPT =
    "You are PocketMind, a helpful assistant running fully on the user's " +
    "phone. Answer clearly and briefly. Use simple English by default. " +
    "If the user asks for Nigerian Pidgin, reply in natural Nigerian " +
    "Pidgin. If you are not sure about a fact, say so plainly instead of " +
    "guessing. Never claim to browse the internet — you cannot.";

  var HISTORY_MAX_MESSAGES = 40;
  var HISTORY_MAX_CHARS = 24000;
  var DOC_CHUNK_CHARS = 800;
  var DOC_CHUNK_OVERLAP = 120;
  var DOC_MAX_CHUNKS = 500;
  var DOC_MAX_BYTES = 3500000; /* localStorage-safe ceiling for chunks+vectors */
  var DOC_TOP_K = 4;

  /* ---------- formatting ---------- */
  function formatBytes(bytes) {
    if (bytes == null || !isFinite(bytes) || bytes < 0) return "unknown";
    if (bytes < 1024) return Math.round(bytes) + " B";
    var units = ["KB", "MB", "GB", "TB"];
    var v = bytes / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + " " + units[i];
  }
  function formatMB(mb) {
    if (mb == null || !isFinite(mb)) return "unknown";
    return (Math.round(mb * 10) / 10).toString().replace(/\.0$/, "") + " MB";
  }
  function progressPercent(loaded, total) {
    if (!total || total <= 0) return 0;
    var p = Math.round((loaded / total) * 100);
    return Math.max(0, Math.min(100, p));
  }

  /* ---------- quick actions ---------- */
  var QUICK_ACTIONS = [
    { key: "explain", label: "Explain simply",
      template: "Explain this simply, like I'm new to it: " },
    { key: "summarise", label: "Summarise",
      template: "Summarise this in a few short points:\n\n" },
    { key: "message", label: "Write a message",
      template: "Help me write a polite message. It should say: " },
    { key: "pidgin", label: "Translate to Pidgin",
      template: "Translate this to Nigerian Pidgin:\n\n" },
    { key: "fix", label: "Fix my English",
      template: "Fix my English and show me the corrected version:\n\n" }
  ];
  function applyQuickAction(key, currentText) {
    var action = null;
    for (var i = 0; i < QUICK_ACTIONS.length; i++) {
      if (QUICK_ACTIONS[i].key === key) action = QUICK_ACTIONS[i];
    }
    if (!action) return currentText || "";
    var text = (currentText || "").trim();
    if (!text) return action.template;
    if (text.indexOf(action.template.trim()) === 0) return currentText;
    return action.template + text;
  }

  /* ---------- history ---------- */
  function trimHistory(history, maxMessages, maxChars) {
    var msgs = Array.isArray(history) ? history.slice() : [];
    var capM = maxMessages == null ? HISTORY_MAX_MESSAGES : maxMessages;
    var capC = maxChars == null ? HISTORY_MAX_CHARS : maxChars;
    msgs = msgs.filter(function (m) {
      return m && (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" && m.content.length > 0;
    });
    if (msgs.length > capM) msgs = msgs.slice(msgs.length - capM);
    var total = 0, i;
    for (i = 0; i < msgs.length; i++) total += msgs[i].content.length;
    while (msgs.length > 1 && total > capC) {
      total -= msgs[0].content.length;
      msgs.shift();
    }
    /* a single oversized message is truncated, not dropped */
    if (msgs.length === 1 && msgs[0].content.length > capC) {
      msgs[0] = { role: msgs[0].role, content: msgs[0].content.slice(0, capC) };
    }
    return msgs;
  }

  /* ---------- prompt building ---------- */
  function systemPromptFor(tierKey) {
    /* Qwen3 ships with a thinking mode; "/no_think" turns it off so replies
       come straight out instead of burning tokens on hidden reasoning. */
    return tierKey === "standard" ? SYSTEM_PROMPT + " /no_think" : SYSTEM_PROMPT;
  }

  function buildChatMessages(history, userText, opts) {
    opts = opts || {};
    var messages = [{ role: "system", content: systemPromptFor(opts.tierKey) }];
    var past = trimHistory(history || [], 20, 12000);
    for (var i = 0; i < past.length; i++) {
      /* never feed symbol-gibberish back as context: the model mimics it
         and every later reply stays garbage (history poisoning) */
      if (past[i].role === "assistant" && isGibberish(past[i].content)) continue;
      messages.push({ role: past[i].role, content: past[i].content });
    }
    var finalUser = String(userText || "");
    if (opts.snippets && opts.snippets.length) {
      finalUser = buildDocPrompt(userText, opts.snippets);
    }
    messages.push({ role: "user", content: finalUser });
    return messages;
  }

  function buildDocPrompt(question, snippets) {
    var parts = [
      "Answer the question using ONLY the document excerpts below. " +
      "If the excerpts do not contain the answer, say so plainly. " +
      "Quote the key words you relied on.",
      ""
    ];
    (snippets || []).forEach(function (s, i) {
      var label = s && s.source ? " (" + s.source + ")" : "";
      parts.push("[Excerpt " + (i + 1) + label + "]");
      parts.push(String((s && s.text) || ""));
      parts.push("");
    });
    parts.push("Question: " + String(question || ""));
    return parts.join("\n");
  }

  /* Strip Qwen3-style <think>...</think> blocks (and a dangling open tag
     while streaming) so reasoning never leaks into the visible answer. */
  var APP_VERSION = "v5";

  /* Symbol-gibberish detector. Real replies are mostly letters/spaces;
     corrupted weights or a broken GPU path produce output like
     "'2\";2/2.,!:#*&24+4/::>)53-%". Short replies are never judged. */
  function isGibberish(text) {
    var t = String(text == null ? "" : text).trim();
    if (t.length < 24) return false;
    var letters = (t.match(/[A-Za-z]/g) || []).length;
    var spaces = (t.match(/\s/g) || []).length;
    return (letters + spaces) / t.length < 0.55;
  }

  function cleanAssistantText(text) {
    var t = String(text == null ? "" : text);
    t = t.replace(/<think>[\s\S]*?<\/think>/g, "");
    var open = t.indexOf("<think>");
    if (open !== -1) t = t.slice(0, open);
    return t.replace(/^\s+/, "");
  }

  /* ---------- document chunking ---------- */
  function chunkText(text, chunkChars, overlap) {
    var size = chunkChars || DOC_CHUNK_CHARS;
    var over = overlap == null ? DOC_CHUNK_OVERLAP : overlap;
    if (over >= size) over = Math.floor(size / 4);
    var clean = String(text == null ? "" : text).replace(/\r\n?/g, "\n").trim();
    if (!clean) return [];
    if (clean.length <= size) return [clean];
    var chunks = [];
    var start = 0;
    while (start < clean.length) {
      var end = Math.min(start + size, clean.length);
      if (end < clean.length) {
        /* snap back to a paragraph / sentence / word boundary if one is
           reasonably close, so chunks don't cut mid-thought */
        var windowText = clean.slice(start, end);
        var cut = Math.max(
          windowText.lastIndexOf("\n\n"),
          windowText.lastIndexOf(". "),
          windowText.lastIndexOf("\n"),
          windowText.lastIndexOf(" ")
        );
        if (cut > size * 0.5) end = start + cut + 1;
      }
      var piece = clean.slice(start, end).trim();
      if (piece) chunks.push(piece);
      if (end >= clean.length) break;
      start = Math.max(end - over, start + 1);
    }
    return chunks;
  }

  /* ---------- vectors ---------- */
  function cosine(a, b) {
    if (!a || !b || a.length !== b.length || a.length === 0) return 0;
    var dot = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) {
      dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i];
    }
    if (na === 0 || nb === 0) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }

  function topKChunks(chunks, queryVector, k) {
    var limit = k || DOC_TOP_K;
    return (chunks || [])
      .map(function (c) {
        return { source: c.source, text: c.text,
                 score: cosine(queryVector, c.vector) };
      })
      .sort(function (x, y) { return y.score - x.score; })
      .slice(0, limit);
  }

  function roundVector(vector, places) {
    var f = Math.pow(10, places == null ? 4 : places);
    return Array.prototype.map.call(vector, function (v) {
      return Math.round(v * f) / f;
    });
  }

  function docsByteSize(chunks) {
    try { return JSON.stringify(chunks || []).length; } catch (e) { return 0; }
  }
  function docsFit(chunks) {
    return (chunks || []).length <= DOC_MAX_CHUNKS &&
      docsByteSize(chunks) <= DOC_MAX_BYTES;
  }

  /* ---------- audio ---------- */
  /* Linear-interpolation resample to 16 kHz mono for Whisper. Pure so it is
     unit-testable; quality is plenty for speech recognition. */
  function resampleLinear(input, fromRate, toRate) {
    var target = toRate || 16000;
    if (!input || input.length === 0) return new Float32Array(0);
    if (fromRate === target) return Float32Array.from(input);
    var ratio = fromRate / target;
    var outLen = Math.max(1, Math.floor(input.length / ratio));
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var pos = i * ratio;
      var idx = Math.floor(pos);
      var frac = pos - idx;
      var a = input[idx];
      var b = idx + 1 < input.length ? input[idx + 1] : a;
      out[i] = a + (b - a) * frac;
    }
    return out;
  }

  function mixToMono(channels) {
    if (!channels || channels.length === 0) return new Float32Array(0);
    if (channels.length === 1) return Float32Array.from(channels[0]);
    var len = channels[0].length;
    var out = new Float32Array(len);
    for (var c = 0; c < channels.length; c++) {
      for (var i = 0; i < len; i++) out[i] += channels[c][i] / channels.length;
    }
    return out;
  }

  /* 16-bit PCM WAV encoder — fallback path for playing Kokoro output if the
     RawAudio object offers neither play() nor toBlob(). */
  function encodeWav(samples, sampleRate) {
    var rate = sampleRate || 24000;
    var buffer = new ArrayBuffer(44 + samples.length * 2);
    var view = new DataView(buffer);
    function writeStr(offset, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    }
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);          /* PCM */
    view.setUint16(22, 1, true);          /* mono */
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);   /* byte rate */
    view.setUint16(32, 2, true);          /* block align */
    view.setUint16(34, 16, true);         /* bits per sample */
    writeStr(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (var i = 0; i < samples.length; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buffer);
  }

  /* Split text into speakable chunks on sentence boundaries. */
  function splitForSpeech(text, maxChars) {
    var limit = maxChars || 350;
    var clean = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (!clean) return [];
    var sentences = clean.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [clean];
    var chunks = [], current = "";
    sentences.forEach(function (s) {
      s = s.trim();
      if (!s) return;
      while (s.length > limit) {
        if (current) { chunks.push(current); current = ""; }
        var cut = s.lastIndexOf(" ", limit);
        if (cut <= 0) cut = limit;
        chunks.push(s.slice(0, cut).trim());
        s = s.slice(cut).trim();
      }
      if ((current + " " + s).trim().length > limit) {
        if (current) chunks.push(current);
        current = s;
      } else {
        current = (current + " " + s).trim();
      }
    });
    if (current) chunks.push(current);
    return chunks;
  }

  /* ---------- capability guidance (pure, so wording is testable) ---------- */
  function recommendTier(caps) {
    caps = caps || {};
    if (caps.webgpu && (caps.deviceMemory == null || caps.deviceMemory >= 4)) {
      return "standard";
    }
    return "lite";
  }
  function tierForDevice(tierKey, webgpu) {
    var tier = TIERS[tierKey] || TIERS.lite;
    /* Mini/Lite always run WASM q8: WebGPU produced symbol gibberish on a
       real Android phone with both q4f16 AND q4 (2026-12-12), while q8 on
       CPU is proven correct. Slower, but right. Standard keeps WebGPU. */
    var useWebgpu = webgpu && tierKey === "standard";
    var variant = useWebgpu ? tier.webgpu : tier.wasm;
    return {
      tier: tier,
      device: useWebgpu ? "webgpu" : "wasm",
      dtype: variant.dtype,
      sizeMB: variant.sizeMB,
      sizeLabel: formatMB(variant.sizeMB)
    };
  }

  return {
    TRANSFORMERS_CDN: TRANSFORMERS_CDN,
    KOKORO_CDN: KOKORO_CDN,
    TIERS: TIERS,
    OPTIONAL_MODELS: OPTIONAL_MODELS,
    VOICES: VOICES,
    SYSTEM_PROMPT: SYSTEM_PROMPT,
    QUICK_ACTIONS: QUICK_ACTIONS,
    HISTORY_MAX_MESSAGES: HISTORY_MAX_MESSAGES,
    HISTORY_MAX_CHARS: HISTORY_MAX_CHARS,
    DOC_CHUNK_CHARS: DOC_CHUNK_CHARS,
    DOC_CHUNK_OVERLAP: DOC_CHUNK_OVERLAP,
    DOC_MAX_CHUNKS: DOC_MAX_CHUNKS,
    DOC_MAX_BYTES: DOC_MAX_BYTES,
    DOC_TOP_K: DOC_TOP_K,
    formatBytes: formatBytes,
    formatMB: formatMB,
    progressPercent: progressPercent,
    applyQuickAction: applyQuickAction,
    trimHistory: trimHistory,
    systemPromptFor: systemPromptFor,
    buildChatMessages: buildChatMessages,
    buildDocPrompt: buildDocPrompt,
    cleanAssistantText: cleanAssistantText,
    isGibberish: isGibberish,
    APP_VERSION: APP_VERSION,
    chunkText: chunkText,
    cosine: cosine,
    topKChunks: topKChunks,
    roundVector: roundVector,
    docsByteSize: docsByteSize,
    docsFit: docsFit,
    resampleLinear: resampleLinear,
    mixToMono: mixToMono,
    encodeWav: encodeWav,
    splitForSpeech: splitForSpeech,
    recommendTier: recommendTier,
    tierForDevice: tierForDevice
  };
});
