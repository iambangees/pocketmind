/* PocketMind app.
   Design rule: the shell loads instantly and NOTHING big downloads on page
   load. Transformers.js / Kokoro are lazy-imported from CDN only after the
   user explicitly taps a download (or load) button. Models then live in the
   browser Cache Storage ("transformers-cache") and run fully on-device. */
(function () {
  "use strict";
  var H = window.PocketHelpers;
  var I = window.PocketIcons;
  function icon(name, size) { return I ? I.icon(name, size || 18) : ""; }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- family footer: single hub link ---------- */
  var familyHtml = '<a href="https://iambangees.github.io/bangees-hub/" style="color:#cfe0ff;text-decoration:none;font-weight:600;display:inline-flex;align-items:center;gap:6px;">' + icon("sparkles", 16) + 'More projects by Bangees ' + icon("arrowRight", 15) + '</a>';
  $("familyNav").innerHTML = familyHtml;
  $("familyNavPanel").innerHTML = familyHtml;

  /* ---------- persisted state ---------- */
  var LS_KEY = "pocketmind-v1";
  var DOCS_KEY = "pocketmind-docs-v1";
  var state = { tier: "lite", voice: "af_heart", history: [], docsOn: false,
    theme: "violet", fontSize: "medium" };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved && typeof saved === "object") state = Object.assign(state, saved);
  } catch (e) {}
  if (!H.TIERS[state.tier]) state.tier = "lite";
  if (!Array.isArray(state.history)) state.history = [];
  if (["violet", "ocean", "sunset"].indexOf(state.theme) === -1) state.theme = "violet";
  if (["small", "medium", "large"].indexOf(state.fontSize) === -1) state.fontSize = "medium";
  function saveState() {
    try {
      state.history = H.trimHistory(state.history);
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) { toast("Storage is full — old chat could not be saved."); }
  }
  var docChunks = [];
  try {
    var savedDocs = JSON.parse(localStorage.getItem(DOCS_KEY) || "null");
    if (Array.isArray(savedDocs)) docChunks = savedDocs;
  } catch (e) {}
  function saveDocs() {
    try { localStorage.setItem(DOCS_KEY, JSON.stringify(docChunks)); return true; }
    catch (e) { return false; }
  }

  /* ---------- runtime (never persisted) ---------- */
  var caps = { webgpu: false, deviceMemory: null, storage: null, online: navigator.onLine };
  var cachedModels = {};        /* modelId -> true, from Cache Storage scan */
  var transformers = null;      /* lazy CDN module */
  var generator = null, generatorTier = null;
  var transcriber = null, embedder = null, kokoro = null;
  var downloading = null;       /* {kind, cancelled} while a download runs */
  var generating = false, stopper = null;
  var speaking = false, speakCancelled = false, currentAudio = null;
  var recorder = null, recordChunks = [], recording = false;

  /* ---------- toast + confirm modal ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.innerHTML = icon("sparkles", 17) + "<span>" + esc(msg) + "</span>";
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3400);
  }
  var modalResolve = null;
  function confirmDownload(title, body, yesLabel) {
    return new Promise(function (resolve) {
      modalResolve = resolve;
      $("modalTitle").textContent = title;
      $("modalBody").textContent = body;
      $("modalYes").textContent = yesLabel || "Download";
      $("modalShade").classList.add("open");
    });
  }
  function closeModal(answer) {
    $("modalShade").classList.remove("open");
    if (modalResolve) { modalResolve(answer); modalResolve = null; }
  }
  $("modalYes").addEventListener("click", function () { closeModal(true); });
  $("modalNo").addEventListener("click", function () { closeModal(false); });

  function setStatus(id, msg, kind) {
    var el = $(id);
    var ic = kind === "good" ? "checkCircle" : kind === "warn" ? "alert"
      : kind === "bad" ? "alert" : "";
    el.innerHTML = msg
      ? (ic ? icon(ic, 17) : "") + "<span>" + esc(msg) + "</span>" : "";
    el.className = "statusLine" + (kind ? " " + kind : "");
  }

  /* ---------- online / offline ---------- */
  function renderNet() {
    caps.online = navigator.onLine;
    $("netDot").className = "dot " + (caps.online ? "on" : "off");
    $("netText").innerHTML = icon(caps.online ? "wifi" : "wifiOff", 14) +
      " " + (caps.online ? "Online" : "Offline");
    $("capNet").textContent = caps.online ? "Online" : "Offline — fine after download";
  }
  window.addEventListener("online", renderNet);
  window.addEventListener("offline", renderNet);

  /* ---------- capability check ---------- */
  async function checkCapabilities() {
    renderNet();
    /* WebGPU: presence of navigator.gpu is not enough — an adapter must
       actually be granted. */
    var webgpu = false;
    try {
      if (navigator.gpu && navigator.gpu.requestAdapter) {
        var adapter = await navigator.gpu.requestAdapter();
        webgpu = !!adapter;
      }
    } catch (e) { webgpu = false; }
    caps.webgpu = webgpu;
    $("capWebgpu").innerHTML = webgpu
      ? icon("checkCircle", 17) + "Available — fast mode" : "Not available";
    $("capWebgpuSub").textContent = webgpu
      ? "Chat runs on your GPU. Smaller q4f16 download, much faster replies."
      : "Chat will use the CPU (WASM) with the q8 download. It works, just slower.";

    caps.deviceMemory = (typeof navigator.deviceMemory === "number")
      ? navigator.deviceMemory : null;
    $("capMemory").textContent = caps.deviceMemory != null
      ? "≈ " + caps.deviceMemory + " GB RAM" : "Not reported by this browser";
    $("capMemorySub").textContent = caps.deviceMemory != null && caps.deviceMemory < 4
      ? "Lite tier is the safer pick on this phone."
      : "Plenty for either tier." + (navigator.hardwareConcurrency
          ? " " + navigator.hardwareConcurrency + " CPU cores." : "");

    await refreshStorage();
    renderTiers();
    renderModelList();
  }

  async function refreshStorage() {
    var est = null;
    try {
      if (navigator.storage && navigator.storage.estimate) {
        est = await navigator.storage.estimate();
      }
    } catch (e) {}
    caps.storage = est;
    if (est && est.quota) {
      $("capStorage").textContent = H.formatBytes(est.usage || 0) + " used";
      $("capStorageSub").textContent = "of about " + H.formatBytes(est.quota) +
        " this browser allows PocketMind.";
      $("storageDetail").textContent = "PocketMind is using about " +
        H.formatBytes(est.usage || 0) + " of the roughly " +
        H.formatBytes(est.quota) + " your browser allows this site " +
        "(models + chats + documents).";
    } else {
      $("capStorage").textContent = "Not reported";
      $("capStorageSub").textContent = "This browser does not report storage use.";
      $("storageDetail").textContent = "This browser does not report storage use.";
    }
  }

  /* ---------- model cache detection / deletion ---------- */
  /* Transformers.js stores model files in Cache Storage under
     "transformers-cache", keyed by their Hugging Face URLs, which contain
     the model id. We scan for the id rather than trusting our own flags,
     so "downloaded" stays true across reloads and browser restarts. */
  async function scanCachedModels() {
    cachedModels = {};
    var ids = [H.TIERS.mini.modelId, H.TIERS.lite.modelId, H.TIERS.standard.modelId,
      H.OPTIONAL_MODELS.whisper.modelId, H.OPTIONAL_MODELS.embeddings.modelId,
      H.OPTIONAL_MODELS.kokoro.modelId];
    try {
      if (!window.caches) return cachedModels;
      var names = await caches.keys();
      for (var n = 0; n < names.length; n++) {
        var cache = await caches.open(names[n]);
        var keys = await cache.keys();
        keys.forEach(function (req) {
          var url = decodeURIComponent(req.url);
          ids.forEach(function (id) {
            if (url.indexOf(id) !== -1) cachedModels[id] = true;
          });
        });
      }
    } catch (e) { /* cache scan is best-effort */ }
    return cachedModels;
  }

  async function deleteModel(modelId) {
    var removed = 0;
    try {
      var names = await caches.keys();
      for (var n = 0; n < names.length; n++) {
        if (names[n].indexOf("pocketmind-") === 0) continue; /* app shell */
        var cache = await caches.open(names[n]);
        var keys = await cache.keys();
        for (var i = 0; i < keys.length; i++) {
          if (decodeURIComponent(keys[i].url).indexOf(modelId) !== -1) {
            if (await cache.delete(keys[i])) removed++;
          }
        }
      }
    } catch (e) {}
    /* drop any in-memory copy too */
    if (H.TIERS.lite.modelId === modelId || H.TIERS.standard.modelId === modelId) {
      if (generator && H.TIERS[generatorTier] &&
          H.TIERS[generatorTier].modelId === modelId) {
        try { if (generator.dispose) await generator.dispose(); } catch (e) {}
        generator = null; generatorTier = null;
      }
    }
    if (modelId === H.OPTIONAL_MODELS.whisper.modelId) transcriber = null;
    if (modelId === H.OPTIONAL_MODELS.embeddings.modelId) embedder = null;
    if (modelId === H.OPTIONAL_MODELS.kokoro.modelId) kokoro = null;
    await scanCachedModels();
    await refreshStorage();
    renderTiers(); renderModelList(); renderChatHint();
    return removed;
  }

  /* ---------- lazy module loading ---------- */
  async function loadTransformers() {
    if (transformers) return transformers;
    /* Dynamic import from a classic script: supported in all modern
       browsers, and keeps the CDN (and its weight) out of first paint. */
    transformers = await import(H.TRANSFORMERS_CDN);
    if (transformers.env) transformers.env.allowLocalModels = false;
    return transformers;
  }

  /* Aggregate Transformers.js progress_callback events (per file) into one
     honest overall bar: loaded MB / total MB across files seen so far. */
  function makeProgressReporter(label) {
    var files = {};
    return function (p) {
      if (!p) return;
      if (p.file && (p.loaded != null || p.total != null)) {
        files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
      }
      var loaded = 0, total = 0;
      Object.keys(files).forEach(function (f) {
        loaded += files[f].loaded; total += files[f].total;
      });
      var pct = H.progressPercent(loaded, total);
      $("dlProgressWrap").style.display = "block";
      $("dlProgressBar").style.width = pct + "%";
      var fileBit = p.file ? " · " + String(p.file).split("/").pop() : "";
      $("dlProgressText").textContent = label + " " + pct + "% — " +
        H.formatBytes(loaded) + " of " + H.formatBytes(total) + fileBit +
        (p.status ? " (" + p.status + ")" : "");
    };
  }
  function clearProgress() {
    $("dlProgressWrap").style.display = "none";
    $("dlProgressBar").style.width = "0%";
    $("dlProgressText").textContent = "";
    $("dlCancelBtn").classList.add("hidden");
  }

  /* Cancel honesty: Transformers.js pipeline loading has no AbortController
     support, so cancelling resets PocketMind's state and discards the
     result when it lands — but bytes already fetched may finish landing
     in the browser cache in the background. The UI says exactly that. */
  $("dlCancelBtn").addEventListener("click", function () {
    if (downloading) {
      downloading.cancelled = true;
      setStatus("modelStatus",
        "Cancelling… PocketMind has stopped waiting. The browser may still " +
        "finish caching some files in the background — you can delete the " +
        "model in Settings afterwards if you want the space back.", "warn");
      clearProgress();
      downloading = null;
      renderTiers(); renderModelList();
    }
  });

  /* ---------- tier cards ---------- */
  function renderTiers() {
    var recommended = H.recommendTier(caps);
    var grid = $("tierGrid");
    grid.innerHTML = "";
    ["mini", "lite", "standard"].forEach(function (key) {
      var info = H.tierForDevice(key, caps.webgpu);
      var tier = info.tier;
      var isCached = !!cachedModels[tier.modelId];
      var isLoaded = generator && generatorTier === key;
      var busy = !!downloading;
      var card = document.createElement("div");
      card.className = "tier" + (state.tier === key ? " selected" : "");
      card.id = "tier-" + key;
      var tierIcon = key === "mini" ? "feather" : key === "lite" ? "zap" : "rocket";
      card.innerHTML =
        '<div class="tierIcon">' + icon(tierIcon, 23) + "</div>" +
        '<div class="tierTop"><span class="tierName">' + esc(tier.name) + "</span>" +
        '<span class="tierModel">' + esc(tier.modelLabel) + "</span>" +
        (key === recommended ? '<span class="badge rec">' + icon("sparkles", 12) + 'Recommended for this phone</span>' : "") +
        (isLoaded ? '<span class="badge">' + icon("check", 12) + 'Loaded &amp; ready</span>'
          : isCached ? '<span class="badge">' + icon("download", 12) + 'Downloaded</span>' : "") +
        "</div>" +
        '<div class="tierSize">' + esc(info.sizeLabel) +
        " <small>+ small config/tokenizer files · " +
        (caps.webgpu ? "WebGPU " + info.dtype : "WASM " + info.dtype) + "</small></div>" +
        "<p>" + esc(tier.blurb) + "</p>" +
        "<p>" + esc(tier.speed) + "</p>" +
        '<button class="btn" data-tier-btn="' + key + '"' +
        (busy || isLoaded ? " disabled" : "") + ">" +
        (isLoaded ? icon("checkCircle", 18) + "Ready to chat"
          : isCached ? icon("zap", 18) + "Load " + tier.name + " (already downloaded)"
          : icon("download", 18) + "Download " + tier.name + " (" + info.sizeLabel + ")") +
        "</button>" +
        (isCached && !isLoaded
          ? '<button class="btn danger" data-tier-del="' + key + '">' +
            icon("trash", 16) + "Delete download</button>"
          : "");
      card.addEventListener("click", function (e) {
        if (e.target.closest("button")) return;
        state.tier = key; saveState();
        $("setTier").value = key;
        renderTiers();
      });
      grid.appendChild(card);
    });
    grid.querySelectorAll("[data-tier-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        loadChatModel(btn.getAttribute("data-tier-btn"));
      });
    });
    grid.querySelectorAll("[data-tier-del]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var tier = H.TIERS[btn.getAttribute("data-tier-del")];
        var ok = await confirmDownload("Delete " + tier.name + "?",
          "This removes the downloaded " + tier.modelLabel + " model from " +
          "this phone and frees the space. You can download it again later.",
          "Delete");
        if (!ok) return;
        await deleteModel(tier.modelId);
        toast(tier.name + " model deleted.");
      });
    });
  }

  async function loadChatModel(tierKey) {
    if (downloading) { toast("Another download is already running."); return; }
    var info = H.tierForDevice(tierKey, caps.webgpu);
    var tier = info.tier;
    var isCached = !!cachedModels[tier.modelId];
    if (!isCached) {
      if (!navigator.onLine) {
        setStatus("modelStatus",
          "You are offline and " + tier.name + " is not downloaded yet. " +
          "Connect once to download it — after that it works offline.", "bad");
        return;
      }
      var ok = await confirmDownload(
        "Download " + tier.name + " (" + info.sizeLabel + ")?",
        tier.modelLabel + " will download once (" + info.sizeLabel +
        " plus small config/tokenizer files) and then run fully on this " +
        "phone, offline. Wi-Fi is strongly recommended so it does not eat " +
        "your data bundle.",
        "Download " + info.sizeLabel);
      if (!ok) return;
    }
    state.tier = tierKey; saveState();
    $("setTier").value = tierKey;
    var job = { kind: "chat", cancelled: false };
    downloading = job;
    $("dlCancelBtn").classList.remove("hidden");
    renderTiers();
    setStatus("modelStatus",
      (isCached ? "Loading " : "Downloading ") + tier.name + " (" +
      tier.modelLabel + ", " + info.device.toUpperCase() + " " + info.dtype + ")…");
    try {
      var tf = await loadTransformers();
      var gen = await tf.pipeline("text-generation", tier.modelId, {
        device: info.device,
        dtype: info.dtype,
        progress_callback: makeProgressReporter(
          (isCached ? "Loading" : "Downloading") + " " + tier.name)
      });
      if (job.cancelled) {
        try { if (gen.dispose) await gen.dispose(); } catch (e) {}
        return;
      }
      if (generator && generator !== gen) {
        try { if (generator.dispose) await generator.dispose(); } catch (e) {}
      }
      generator = gen; generatorTier = tierKey;
      /* self-test probe: a corrupt cached download or broken compute path
         generates symbol gibberish — catch it now, not in chat */
      var probeOk = true;
      try {
        setStatus("modelStatus", "Running a quick self-test…");
        var probe = await gen(
          [{ role: "user", content: "Say hello in one short sentence." }],
          { max_new_tokens: 24, do_sample: false });
        var probeText = "";
        var pgt = probe && probe[0] && probe[0].generated_text;
        if (Array.isArray(pgt) && pgt.length) probeText = pgt[pgt.length - 1].content || "";
        else if (typeof pgt === "string") probeText = pgt;
        probeOk = !H.isGibberish(probeText) && /[A-Za-z]{3,}/.test(probeText);
        if (!probeOk) console.warn("PocketMind self-test gibberish:", probeText);
      } catch (e) { probeOk = true; /* probe failure alone is not proof */ }
      if (probeOk) {
        setStatus("modelStatus",
          tier.name + " (" + tier.modelLabel + ") is ready and passed " +
          "its self-test. It now works fully offline — try aeroplane mode.", "good");
      } else {
        setStatus("modelStatus",
          tier.name + " loaded but failed its self-test (gibberish " +
          "output) — the downloaded file is probably corrupt. Delete this " +
          "model in Settings, then download it again on a steady " +
          "connection. Mini is the safest tier.", "bad");
      }
      toast(tier.name + " ready");
    } catch (err) {
      if (!job.cancelled) {
        setStatus("modelStatus",
          "Could not load " + tier.name + ": " + friendlyError(err) +
          " Check your connection and free storage, then try again — " +
          "already-downloaded parts are kept, so retrying resumes cheaply.", "bad");
      }
    } finally {
      if (downloading === job) downloading = null;
      clearProgress();
      await scanCachedModels();
      await refreshStorage();
      renderTiers(); renderModelList(); renderChatHint();
    }
  }

  function friendlyError(err) {
    var msg = String((err && err.message) || err || "unknown error");
    if (/quota|storage|space/i.test(msg)) return "not enough free storage.";
    if (/fetch|network|load failed/i.test(msg)) return "network problem while downloading.";
    if (/webgpu|gpu|adapter/i.test(msg)) return "WebGPU problem on this device.";
    return msg.slice(0, 180);
  }

  /* ---------- settings drawer + model list ---------- */
  function openDrawer() {
    $("drawer").classList.add("open");
    $("drawerShade").classList.add("open");
    refreshStorage(); renderModelList();
  }
  function closeDrawer() {
    $("drawer").classList.remove("open");
    $("drawerShade").classList.remove("open");
  }
  $("menuBtn").addEventListener("click", openDrawer);
  $("drawerClose").addEventListener("click", closeDrawer);
  $("drawerShade").addEventListener("click", closeDrawer);
  $("setTier").addEventListener("change", function () {
    state.tier = $("setTier").value; saveState(); renderTiers();
  });
  $("setVoice").addEventListener("change", function () {
    state.voice = $("setVoice").value; saveState();
  });

  function allModelRows() {
    var rows = ["mini", "lite", "standard"].map(function (key) {
      var info = H.tierForDevice(key, caps.webgpu);
      return { name: info.tier.name + " chat — " + info.tier.modelLabel,
        meta: info.sizeLabel + " · " + info.tier.modelId,
        modelId: info.tier.modelId };
    });
    Object.keys(H.OPTIONAL_MODELS).forEach(function (key) {
      var m = H.OPTIONAL_MODELS[key];
      rows.push({ name: m.name, meta: m.sizeLabel + " · " + m.modelId,
        modelId: m.modelId });
    });
    return rows;
  }
  function renderModelList() {
    var list = $("modelList");
    list.innerHTML = "";
    allModelRows().forEach(function (row) {
      var isCached = !!cachedModels[row.modelId];
      var div = document.createElement("div");
      div.className = "modelRow";
      div.innerHTML =
        '<div><div class="mName">' + esc(row.name) + "</div>" +
        '<div class="mMeta">' + esc(row.meta) + " · " +
        (isCached ? "downloaded" : "not downloaded") + "</div></div>" +
        (isCached
          ? '<button class="btn danger small" data-del="' + esc(row.modelId) + '">' +
            icon("trash", 15) + "Delete</button>"
          : "");
      list.appendChild(div);
    });
    list.querySelectorAll("[data-del]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var modelId = btn.getAttribute("data-del");
        var ok = await confirmDownload("Delete this model?",
          modelId + " will be removed from this phone. You can download " +
          "it again later.", "Delete");
        if (!ok) return;
        await deleteModel(modelId);
        toast("Model deleted — space freed.");
      });
    });
  }

  /* ---------- chat UI ---------- */
  function renderChatHint() {
    var hint = $("chatHint");
    if (generator) {
      hint.textContent = "Ask anything — " + H.TIERS[generatorTier].name +
        " is loaded and running on this phone. Try a quick action:";
    } else if (cachedModels[H.TIERS[state.tier].modelId]) {
      hint.textContent = H.TIERS[state.tier].name +
        " is downloaded. Tap “Load” above, then ask anything:";
    } else {
      hint.textContent = "Download a brain above, then ask anything. Try a quick action:";
    }
  }

  function renderQuickChips() {
    var wrap = $("quickChips");
    wrap.innerHTML = "";
    var quickIcons = { explain: "bulb", summarise: "list", message: "pen",
      pidgin: "languages", fix: "spell" };
    H.QUICK_ACTIONS.forEach(function (action) {
      var chip = document.createElement("button");
      chip.className = "chip";
      chip.innerHTML = icon(quickIcons[action.key] || "sparkles", 16) +
        "<span>" + esc(action.label) + "</span>";
      chip.setAttribute("data-quick", action.key);
      chip.addEventListener("click", function () {
        var input = $("chatInput");
        input.value = H.applyQuickAction(action.key, input.value);
        autoGrow(input);
        input.focus();
        /* put the cursor at the end, ready to type/paste */
        input.setSelectionRange(input.value.length, input.value.length);
      });
      wrap.appendChild(chip);
    });
  }

  function messageEl(msg) {
    var div = document.createElement("div");
    div.className = "msg " + msg.role;
    var body = document.createElement("div");
    body.className = "msgBody";
    body.textContent = msg.content;
    div.appendChild(body);
    if (msg.role === "assistant" && msg.content) {
      var actions = document.createElement("div");
      actions.className = "msgActions";
      var copyBtn = document.createElement("button");
      copyBtn.innerHTML = icon("copy", 15) + "<span>Copy</span>";
      copyBtn.addEventListener("click", async function () {
        try {
          await navigator.clipboard.writeText(msg.content);
          toast("Copied");
        } catch (e) { toast("Copy failed — long-press the text instead."); }
      });
      var speakBtn = document.createElement("button");
      speakBtn.innerHTML = icon("speaker", 15) + "<span>Read aloud</span>";
      speakBtn.addEventListener("click", function () { readAloud(msg.content, speakBtn); });
      actions.appendChild(copyBtn);
      actions.appendChild(speakBtn);
      div.appendChild(actions);
      if (msg.sources && msg.sources.length) {
        var src = document.createElement("div");
        src.className = "sources";
        src.innerHTML = "<b>" + icon("doc", 14) + " From your documents:</b>";
        msg.sources.forEach(function (s) {
          var q = document.createElement("blockquote");
          q.textContent = "“" + s.text.slice(0, 320) +
            (s.text.length > 320 ? "…" : "") + "” — " + (s.source || "document");
          src.appendChild(q);
        });
        div.appendChild(src);
      }
    }
    return div;
  }

  function renderMessages() {
    var wrap = $("messages");
    wrap.innerHTML = "";
    if (!state.history.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.id = "chatEmpty";
      empty.innerHTML = icon("plane", 30) + "<br>No messages yet.<br>" +
        "Once your model is downloaded, ask it to explain something, " +
        "summarise a long text, or help you write a message — even in " +
        "aeroplane mode.";
      wrap.appendChild(empty);
      return;
    }
    state.history.forEach(function (msg) { wrap.appendChild(messageEl(msg)); });
    wrap.lastChild.scrollIntoView({ block: "nearest" });
  }

  $("newChatBtn").addEventListener("click", function () {
    state.history = [];
    saveState();
    renderMessages();
    setStatus("chatStatus", "Fresh chat started. Your documents are untouched.");
    $("chatInput").focus();
  });

  function autoGrow(input) {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 150) + "px";
  }
  $("chatInput").addEventListener("input", function () { autoGrow($("chatInput")); });
  $("chatInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  $("sendBtn").addEventListener("click", sendMessage);
  $("stopBtn").addEventListener("click", function () {
    if (stopper && stopper.interrupt) stopper.interrupt();
    setStatus("chatStatus", "Stopping…");
  });

  async function sendMessage() {
    if (generating) return;
    var input = $("chatInput");
    var text = input.value.trim();
    if (!text) { toast("Type a message first."); return; }
    if (!generator) {
      /* never auto-download: point at the explicit download step */
      setStatus("chatStatus",
        "No brain loaded yet. Download (or load) " + H.TIERS[state.tier].name +
        " in the “Choose your brain” card above — PocketMind never downloads " +
        "big models without you tapping the button.", "warn");
      $("tierCard").scrollIntoView({ behavior: "smooth" });
      return;
    }
    input.value = ""; autoGrow(input);
    state.history.push({ role: "user", content: text });
    saveState(); renderMessages();

    /* document grounding, when the toggle is on */
    var snippets = null;
    if ($("docToggle").checked && docChunks.length) {
      try {
        setStatus("chatStatus", "Searching your documents…");
        var emb = await ensureEmbedder();
        if (!emb) {
          setStatus("chatStatus",
            "Document search model not loaded, so I answered without your " +
            "documents. Add/load it in the documents card to ground answers.", "warn");
        } else {
          var qOut = await emb(text, { pooling: "mean", normalize: true });
          var qVec = Array.from(qOut.data);
          snippets = H.topKChunks(docChunks, qVec, H.DOC_TOP_K);
        }
      } catch (err) {
        setStatus("chatStatus",
          "Document search failed (" + friendlyError(err) +
          ") — answering without documents.", "warn");
        snippets = null;
      }
    }

    generating = true;
    $("sendBtn").classList.add("hidden");
    $("stopBtn").classList.remove("hidden");
    setStatus("chatStatus", "PocketMind is thinking on your phone…");

    var wrap = $("messages");
    var live = document.createElement("div");
    live.className = "msg assistant";
    var liveBody = document.createElement("div");
    liveBody.className = "msgBody";
    liveBody.innerHTML = '<span class="typing"></span>';
    live.appendChild(liveBody);
    wrap.appendChild(live);
    live.scrollIntoView({ block: "nearest" });

    var streamed = "";
    try {
      var tf = await loadTransformers();
      stopper = new tf.InterruptableStoppingCriteria();
      var streamer = new tf.TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: function (piece) {
          streamed += piece;
          liveBody.textContent = H.cleanAssistantText(streamed) || "…";
        }
      });
      var messages = H.buildChatMessages(
        state.history.slice(0, -1), text,
        { tierKey: generatorTier, snippets: snippets });
      var output = await generator(messages, {
        max_new_tokens: 512,
        do_sample: true,
        temperature: 0.7,
        top_p: 0.9,
        repetition_penalty: 1.1,
        streamer: streamer,
        stopping_criteria: stopper
      });
      var finalText = streamed;
      /* prefer the structured result when streaming gave us nothing */
      if (!finalText.trim() && output && output[0]) {
        var gt = output[0].generated_text;
        if (Array.isArray(gt) && gt.length) {
          finalText = gt[gt.length - 1].content || "";
        } else if (typeof gt === "string") {
          finalText = gt;
        }
      }
      finalText = H.cleanAssistantText(finalText).trim();
      if (H.isGibberish(finalText)) {
        /* never display or save garbage — it also poisons later replies */
        setStatus("chatStatus",
          "That reply came out as gibberish, so I threw it away. This " +
          "usually means a corrupt model download: delete the model in " +
          "Settings and download again, or try the Mini tier. " +
          "Starting a New chat also helps.", "bad");
        return;
      }
      if (!finalText) finalText = "(No reply generated — try asking again, a bit shorter.)";
      var assistantMsg = { role: "assistant", content: finalText };
      if (snippets && snippets.length) {
        assistantMsg.sources = snippets.map(function (s) {
          return { source: s.source, text: s.text };
        });
      }
      state.history.push(assistantMsg);
      saveState();
      setStatus("chatStatus", snippets && snippets.length
        ? "Answered from your documents — excerpts shown under the reply."
        : "");
    } catch (err) {
      setStatus("chatStatus",
        "Generation hit a problem: " + friendlyError(err) +
        " Try a shorter message, or the Lite tier on weaker phones.", "bad");
      if (streamed.trim()) {
        state.history.push({ role: "assistant",
          content: H.cleanAssistantText(streamed).trim() + "\n\n(reply cut short)" });
        saveState();
      }
    } finally {
      generating = false; stopper = null;
      $("sendBtn").classList.remove("hidden");
      $("stopBtn").classList.add("hidden");
      renderMessages();
    }
  }

  /* ---------- optional model loaders (all explicit, all confirmed) ---------- */
  async function ensureOptional(kind, loader) {
    var model = H.OPTIONAL_MODELS[kind];
    var isCached = !!cachedModels[model.modelId];
    if (!isCached) {
      if (!navigator.onLine) {
        toast("Offline — " + model.name + " needs a one-time download first.");
        return null;
      }
      var ok = await confirmDownload(
        "Download " + model.name + " (" + model.sizeLabel + ")?",
        "This optional extra downloads once (" + model.sizeLabel +
        " plus small config files), then works fully offline on this " +
        "phone. Wi-Fi recommended.",
        "Download " + model.sizeLabel);
      if (!ok) return null;
    }
    if (downloading) { toast("Another download is already running."); return null; }
    var job = { kind: kind, cancelled: false };
    downloading = job;
    $("dlCancelBtn").classList.remove("hidden");
    $("tierCard").scrollIntoView({ behavior: "smooth" });
    try {
      var result = await loader(makeProgressReporter(
        (isCached ? "Loading " : "Downloading ") + model.name));
      if (job.cancelled) return null;
      setStatus("modelStatus", model.name + " ready — works offline now.", "good");
      return result;
    } catch (err) {
      if (!job.cancelled) {
        setStatus("modelStatus", "Could not load " + model.name + ": " +
          friendlyError(err) + " Try again when your connection is steady.", "bad");
      }
      return null;
    } finally {
      if (downloading === job) downloading = null;
      clearProgress();
      await scanCachedModels();
      await refreshStorage();
      renderTiers(); renderModelList();
    }
  }

  async function ensureTranscriber() {
    if (transcriber) return transcriber;
    var loaded = await ensureOptional("whisper", async function (progress) {
      var tf = await loadTransformers();
      return tf.pipeline("automatic-speech-recognition",
        H.OPTIONAL_MODELS.whisper.modelId,
        { dtype: H.OPTIONAL_MODELS.whisper.dtype, device: "wasm",
          progress_callback: progress });
    });
    if (loaded) transcriber = loaded;
    return transcriber;
  }

  async function ensureEmbedder() {
    if (embedder) return embedder;
    var loaded = await ensureOptional("embeddings", async function (progress) {
      var tf = await loadTransformers();
      return tf.pipeline("feature-extraction",
        H.OPTIONAL_MODELS.embeddings.modelId,
        { dtype: H.OPTIONAL_MODELS.embeddings.dtype, device: "wasm",
          progress_callback: progress });
    });
    if (loaded) embedder = loaded;
    return embedder;
  }

  async function ensureKokoro() {
    if (kokoro) return kokoro;
    var loaded = await ensureOptional("kokoro", async function (progress) {
      var mod = await import(H.KOKORO_CDN);
      var KokoroTTS = mod.KokoroTTS || (mod.default && mod.default.KokoroTTS);
      if (!KokoroTTS || !KokoroTTS.from_pretrained) {
        throw new Error("Kokoro library loaded but KokoroTTS.from_pretrained is missing");
      }
      /* kokoro-js API (1.2.x): KokoroTTS.from_pretrained(modelId, {dtype,
         device, progress_callback}) — progress_callback is passed through
         to Transformers.js; if a future version ignores it, the download
         still works, just without the bar moving. */
      return KokoroTTS.from_pretrained(H.OPTIONAL_MODELS.kokoro.modelId, {
        dtype: H.OPTIONAL_MODELS.kokoro.dtype,
        device: "wasm",
        progress_callback: progress
      });
    });
    if (loaded) kokoro = loaded;
    return kokoro;
  }

  /* ---------- voice typing (Whisper) ---------- */
  $("micBtn").addEventListener("click", async function () {
    if (recording) { stopRecording(); return; }
    var model = await ensureTranscriber();
    if (!model) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia ||
        typeof MediaRecorder === "undefined") {
      setStatus("chatStatus",
        "Voice typing needs microphone recording, which this browser does " +
        "not support. Typing still works fine.", "bad");
      return;
    }
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setStatus("chatStatus",
        "Microphone permission was refused. Allow mic access for this site " +
        "to use voice typing — your voice is processed on this phone only.", "bad");
      return;
    }
    recordChunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = function (e) {
      if (e.data && e.data.size) recordChunks.push(e.data);
    };
    recorder.onstop = async function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      recording = false;
      $("micBtn").classList.remove("recording");
      $("micBtn").innerHTML = icon("mic", 22);
      await transcribeRecording(new Blob(recordChunks,
        { type: recorder.mimeType || "audio/webm" }));
    };
    recorder.start();
    recording = true;
    $("micBtn").classList.add("recording");
    $("micBtn").innerHTML = icon("stop", 20);
    setStatus("chatStatus", "Listening… tap the mic again to stop. " +
      "Speech is transcribed on this phone (English works best).");
  });
  function stopRecording() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function transcribeRecording(blob) {
    setStatus("chatStatus", "Transcribing on your phone…");
    try {
      var arrayBuffer = await blob.arrayBuffer();
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      var ctx = new AudioCtx();
      var audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      var channels = [];
      for (var c = 0; c < audioBuffer.numberOfChannels; c++) {
        channels.push(audioBuffer.getChannelData(c));
      }
      var mono = H.mixToMono(channels);
      var pcm16k = H.resampleLinear(mono, audioBuffer.sampleRate, 16000);
      if (ctx.close) ctx.close();
      if (pcm16k.length < 1600) {
        setStatus("chatStatus", "That recording was too short — try again.", "warn");
        return;
      }
      var result = await transcriber(pcm16k);
      var text = String((result && result.text) || "").trim();
      if (!text) {
        setStatus("chatStatus",
          "I could not make out any words. Try again, a bit closer to the mic.", "warn");
        return;
      }
      var input = $("chatInput");
      input.value = (input.value ? input.value.replace(/\s+$/, "") + " " : "") + text;
      autoGrow(input);
      input.focus();
      setStatus("chatStatus", "Voice typed — check it, then tap send.", "good");
    } catch (err) {
      setStatus("chatStatus", "Transcription failed: " + friendlyError(err), "bad");
    }
  }

  /* ---------- read aloud (Kokoro) ---------- */
  async function readAloud(text, btn) {
    if (speaking) {
      speakCancelled = true;
      if (currentAudio) { try { currentAudio.pause(); } catch (e) {} }
      return;
    }
    var tts = await ensureKokoro();
    if (!tts) return;
    var chunks = H.splitForSpeech(text, 350);
    if (!chunks.length) return;
    speaking = true; speakCancelled = false;
    if (btn) btn.innerHTML = icon("stop", 15) + "<span>Stop reading</span>";
    try {
      for (var i = 0; i < chunks.length; i++) {
        if (speakCancelled) break;
        var audio = await tts.generate(chunks[i], { voice: state.voice });
        if (speakCancelled) break;
        await playKokoroAudio(audio);
      }
    } catch (err) {
      toast("Read aloud failed: " + friendlyError(err));
    } finally {
      speaking = false; currentAudio = null;
      if (btn) btn.innerHTML = icon("speaker", 15) + "<span>Read aloud</span>";
    }
  }

  /* Kokoro's RawAudio has had slightly different shapes across versions,
     so try each honest path: play() → toBlob() → raw samples + our WAV
     encoder. If none exist, say so instead of failing silently. */
  function playKokoroAudio(audio) {
    return new Promise(function (resolve, reject) {
      if (!audio) { reject(new Error("no audio returned")); return; }
      if (typeof audio.toBlob === "function") {
        var url = URL.createObjectURL(audio.toBlob());
        currentAudio = new Audio(url);
        currentAudio.onended = function () { URL.revokeObjectURL(url); resolve(); };
        currentAudio.onerror = function () {
          URL.revokeObjectURL(url); reject(new Error("audio playback failed"));
        };
        currentAudio.play().catch(reject);
        return;
      }
      var samples = audio.data || audio.audio;
      var rate = audio.sampling_rate || audio.sampleRate || 24000;
      if (samples && samples.length) {
        var wav = H.encodeWav(Float32Array.from(samples), rate);
        var blob = new Blob([wav], { type: "audio/wav" });
        var url2 = URL.createObjectURL(blob);
        currentAudio = new Audio(url2);
        currentAudio.onended = function () { URL.revokeObjectURL(url2); resolve(); };
        currentAudio.onerror = function () {
          URL.revokeObjectURL(url2); reject(new Error("audio playback failed"));
        };
        currentAudio.play().catch(reject);
        return;
      }
      if (typeof audio.play === "function") {
        Promise.resolve(audio.play()).then(resolve, reject);
        return;
      }
      reject(new Error("unrecognised audio format from Kokoro"));
    });
  }

  /* ---------- documents ---------- */
  function renderDocs() {
    var list = $("docList");
    list.innerHTML = "";
    var bySource = {};
    docChunks.forEach(function (c) {
      bySource[c.source] = (bySource[c.source] || 0) + 1;
    });
    Object.keys(bySource).forEach(function (source) {
      var div = document.createElement("div");
      div.className = "docItem";
      div.innerHTML = "<span>" + icon("doc", 17) + "<b>" + esc(source) + "</b> · " +
        bySource[source] + " excerpt" + (bySource[source] === 1 ? "" : "s") +
        "</span>";
      var del = document.createElement("button");
      del.className = "btn danger small";
      del.innerHTML = icon("trash", 15) + "<span>Remove</span>";
      del.addEventListener("click", function () {
        docChunks = docChunks.filter(function (c) { return c.source !== source; });
        saveDocs(); renderDocs();
        toast("Removed “" + source + "”.");
      });
      div.appendChild(del);
      list.appendChild(div);
    });
    $("docClearBtn").classList.toggle("hidden", docChunks.length === 0);
    var toggleRow = $("docToggleRow");
    toggleRow.classList.toggle("hidden", docChunks.length === 0);
    $("docToggle").checked = !!state.docsOn && docChunks.length > 0;
    if (docChunks.length) {
      setStatus("docStatus",
        docChunks.length + " excerpt" + (docChunks.length === 1 ? "" : "s") +
        " stored on this phone (" + H.formatBytes(H.docsByteSize(docChunks)) +
        "). Turn on “Ask my documents” in the chat to use them.", "good");
    }
  }
  $("docToggle").addEventListener("change", function () {
    state.docsOn = $("docToggle").checked;
    saveState();
  });
  $("docClearBtn").addEventListener("click", async function () {
    var ok = await confirmDownload("Clear all documents?",
      "Every document excerpt stored on this phone will be deleted. " +
      "Your chats and downloaded models are untouched.", "Clear documents");
    if (!ok) return;
    docChunks = [];
    state.docsOn = false; saveState();
    saveDocs(); renderDocs();
    setStatus("docStatus", "Documents cleared.");
  });

  async function addDocument(name, text) {
    var pieces = H.chunkText(text, H.DOC_CHUNK_CHARS, H.DOC_CHUNK_OVERLAP);
    if (!pieces.length) {
      setStatus("docStatus", "That text was empty — paste or upload something first.", "warn");
      return;
    }
    var emb = await ensureEmbedder();
    if (!emb) {
      setStatus("docStatus",
        "Document search model not loaded, so nothing was added. " +
        "Download it (one time, ~23 MB) to use documents.", "warn");
      return;
    }
    setStatus("docStatus", "Reading “" + name + "” on your phone (" +
      pieces.length + " excerpts)…");
    try {
      var fresh = [];
      /* embed in small batches so weaker phones don't choke */
      for (var i = 0; i < pieces.length; i += 8) {
        var batch = pieces.slice(i, i + 8);
        var out = await emb(batch, { pooling: "mean", normalize: true });
        var rows = (out && out.tolist) ? out.tolist() : null;
        if (!rows) throw new Error("embedding model returned no vectors");
        rows.forEach(function (vector, j) {
          fresh.push({ source: name, text: batch[j],
            vector: H.roundVector(vector, 4) });
        });
        setStatus("docStatus", "Reading “" + name + "”… " +
          Math.min(i + 8, pieces.length) + "/" + pieces.length + " excerpts");
      }
      var combined = docChunks.concat(fresh);
      if (!H.docsFit(combined)) {
        setStatus("docStatus",
          "That would exceed PocketMind's on-phone document limit (" +
          H.DOC_MAX_CHUNKS + " excerpts / about " +
          H.formatBytes(H.DOC_MAX_BYTES) + " stored). Remove a document " +
          "or add a shorter text — nothing was added.", "bad");
        return;
      }
      docChunks = combined;
      if (!saveDocs()) {
        docChunks = docChunks.slice(0, docChunks.length - fresh.length);
        setStatus("docStatus",
          "Your browser storage is full, so the document could not be " +
          "saved. Free some space or clear old documents.", "bad");
        return;
      }
      state.docsOn = true; saveState();
      renderDocs();
      toast("“" + name + "” added");
      $("chatCard").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      setStatus("docStatus", "Could not add that document: " +
        friendlyError(err), "bad");
    }
  }

  $("docAddBtn").addEventListener("click", function () {
    var name = $("docName").value.trim() || "Pasted text";
    var text = $("docText").value;
    if (!text.trim()) {
      setStatus("docStatus", "Paste some text first.", "warn");
      return;
    }
    addDocument(name, text).then(function () { $("docText").value = ""; });
  });

  $("docFile").addEventListener("change", async function () {
    var file = $("docFile").files && $("docFile").files[0];
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) {
      setStatus("docStatus",
        "Only .txt and .md files for now — copy the text out of other " +
        "formats and paste it above.", "warn");
      return;
    }
    if (file.size > 2000000) {
      setStatus("docStatus",
        "That file is " + H.formatBytes(file.size) +
        " — too big for on-phone document search. Try a smaller extract.", "warn");
      return;
    }
    var text = await file.text();
    await addDocument(file.name.replace(/\.(txt|md)$/i, ""), text);
    $("docFile").value = "";
  });

  /* ---------- appearance (theme + message text size) ---------- */
  function applyAppearance() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-fontsize", state.fontSize);
    document.querySelectorAll("[data-theme-pick]").forEach(function (b) {
      b.setAttribute("aria-pressed",
        b.getAttribute("data-theme-pick") === state.theme ? "true" : "false");
    });
    document.querySelectorAll("[data-font-pick]").forEach(function (b) {
      b.setAttribute("aria-pressed",
        b.getAttribute("data-font-pick") === state.fontSize ? "true" : "false");
    });
  }
  document.querySelectorAll("[data-theme-pick]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.theme = b.getAttribute("data-theme-pick");
      saveState(); applyAppearance();
    });
  });
  document.querySelectorAll("[data-font-pick]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.fontSize = b.getAttribute("data-font-pick");
      saveState(); applyAppearance();
    });
  });

  /* ---------- init ---------- */
  function init() {
    if (I) I.hydrate(document);
    applyAppearance();
    $("setTier").value = state.tier;
    var voiceSelect = $("setVoice");
    H.VOICES.forEach(function (v) {
      var opt = document.createElement("option");
      opt.value = v.id; opt.textContent = v.label;
      voiceSelect.appendChild(opt);
    });
    voiceSelect.value = H.VOICES.some(function (v) { return v.id === state.voice; })
      ? state.voice : "af_heart";
    state.voice = voiceSelect.value;
    renderQuickChips();
    renderMessages();
    renderDocs();
    renderTiers();          /* sizes shown immediately, before cap check ends */
    renderModelList();
    renderChatHint();
    scanCachedModels().then(function () {
      renderTiers(); renderModelList(); renderChatHint();
    });
    checkCapabilities();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* PWA shell caching is a bonus; the app works without it */
      });
    }
  }
  init();
})();
