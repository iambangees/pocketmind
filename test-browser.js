/* PocketMind — headless browser checks (app shell only; NO model downloads).
   Serves site/ locally, blocks all external requests (the shell must render
   with zero network — Transformers.js/Kokoro are lazy-loaded only after an
   explicit download tap), then drives: capability card → tier cards with
   real sizes → quick actions → send-without-model guard → documents UI →
   settings drawer + family footer.
   Run: node test-browser.js */
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require("/home/hatch/workspace/demo-video/node_modules/puppeteer");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, extra) {
  results.push([name, ok]);
  console.log((ok ? "PASS" : "FAIL") + " — " + name + (extra ? " :: " + extra : ""));
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".css": "text/css" };
const siteDir = path.join(__dirname, "site");
const siteServer = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  fs.readFile(path.join(siteDir, p), (err, data) => {
    if (err) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(data);
  });
});

(async function () {
  await new Promise((r) => siteServer.listen(0, r));
  const url = "http://127.0.0.1:" + siteServer.address().port + "/";

  const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  const errors = [];
  const externalRequests = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.accept(); });
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (req.url().startsWith("http://127.0.0.1")) req.continue();
    else {
      externalRequests.push(req.url());
      req.respond({ status: 200, contentType: "text/javascript", body: "" });
    }
  });

  await page.goto(url, { waitUntil: "networkidle0" });
  await sleep(700);
  const homeText = await page.evaluate(() => document.body.innerText);
  log("home renders title + honest banner",
    /PocketMind/.test(homeText) && /small on-device model, not big/.test(homeText) &&
    /everything stays on your phone/.test(homeText));
  log("no external requests on load (nothing auto-downloads)",
    externalRequests.length === 0, externalRequests.join(" | ").slice(0, 160));

  const caps = await page.evaluate(() => ({
    webgpu: document.getElementById("capWebgpu").textContent,
    memory: document.getElementById("capMemory").textContent,
    storage: document.getElementById("capStorage").textContent,
    net: document.getElementById("netText").textContent
  }));
  log("capability card resolves (webgpu/memory/storage/net)",
    caps.webgpu !== "Checking…" && caps.memory !== "Checking…" &&
    caps.storage !== "Checking…" && /Online|Offline/.test(caps.net),
    JSON.stringify(caps));

  const tiers = await page.evaluate(() =>
    [...document.querySelectorAll(".tier")].map((c) => c.innerText));
  log("three tier cards render (mini/lite/standard)", tiers.length === 3);
  log("mini card shows real size (135.7 MB WASM q8)",
    /Mini/.test(tiers[0]) && /SmolLM2 135M/.test(tiers[0]) &&
    /135\.7 MB/.test(tiers[0]), tiers[0].replace(/\n/g, " ").slice(0, 140));
  log("lite card shows real size (363.1 MB WASM q8)",
    /Lite/.test(tiers[1]) && /SmolLM2 360M/.test(tiers[1]) &&
    /363\.1 MB/.test(tiers[1]), tiers[1].replace(/\n/g, " ").slice(0, 140));
  log("standard card shows real size (569.8 WebGPU or 617.7 WASM)",
    /Standard/.test(tiers[2]) && /Qwen3 0\.6B/.test(tiers[2]) &&
    /(569\.8|617\.7) MB/.test(tiers[2]), tiers[2].replace(/\n/g, " ").slice(0, 140));
  log("tier cards note + small config/tokenizer files",
    tiers.every((t) => /small config\/tokenizer files/.test(t)));
  log("download buttons present, none auto-started",
    await page.evaluate(() =>
      [...document.querySelectorAll("[data-tier-btn]")]
        .every((b) => /Download/.test(b.textContent))));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-home.png") });

  /* tier selection */
  await page.click("#tier-standard");
  await sleep(200);
  log("tapping standard selects it",
    await page.evaluate(() =>
      document.getElementById("tier-standard").classList.contains("selected") &&
      document.getElementById("setTier").value === "standard"));
  await page.click("#tier-lite");
  await sleep(200);

  /* chat empty state + quick actions */
  await page.evaluate(() =>
    document.getElementById("chatCard").scrollIntoView());
  await sleep(300);
  log("chat empty state shows",
    await page.evaluate(() => !!document.getElementById("chatEmpty")));
  const chipLabels = await page.evaluate(() =>
    [...document.querySelectorAll("#quickChips .chip")].map((c) => c.textContent));
  log("5 quick action chips", chipLabels.length === 5 &&
    chipLabels.includes("Translate to Pidgin"), chipLabels.join(", "));
  await page.click("[data-quick='explain']");
  await sleep(150);
  let inputVal = await page.evaluate(() => document.getElementById("chatInput").value);
  log("quick action inserts template",
    inputVal === "Explain this simply, like I'm new to it: ", inputVal);
  await page.evaluate(() => {
    const i = document.getElementById("chatInput");
    i.value = "Good morning, how is work?";
  });
  await page.click("[data-quick='pidgin']");
  await sleep(150);
  inputVal = await page.evaluate(() => document.getElementById("chatInput").value);
  log("quick action wraps existing text",
    inputVal === "Translate this to Nigerian Pidgin:\n\nGood morning, how is work?",
    inputVal.replace(/\n/g, " "));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-chat.png") });

  /* send without a model: honest guard, no download triggered */
  await page.click("#sendBtn");
  await sleep(400);
  const guard = await page.evaluate(() =>
    document.getElementById("chatStatus").textContent);
  log("send without model explains download step (no auto-download)",
    /No brain loaded yet/.test(guard) && externalRequests.length === 0, guard);

  /* mic + documents UI present, sizes stated up front */
  const docText = await page.evaluate(() =>
    document.getElementById("docCard").innerText);
  log("documents card states ~23 MB search model up front",
    /~23 MB/.test(docText) && /Ask your documents/.test(docText));
  log("mic button + doc toggle hidden until docs exist",
    await page.evaluate(() =>
      !!document.getElementById("micBtn") &&
      document.getElementById("docToggleRow").classList.contains("hidden")));
  await page.evaluate(() => {
    document.getElementById("docText").value = "Rent is due on the first of every month.";
  });
  await page.click("#docAddBtn");
  await sleep(500);
  log("adding docs asks before downloading embedder (modal)",
    await page.evaluate(() =>
      document.getElementById("modalShade").classList.contains("open") &&
      /23 MB/.test(document.getElementById("modalBody").textContent)));
  await page.click("#modalNo");
  await sleep(300);
  log("declining download adds nothing",
    await page.evaluate(() =>
      /not loaded/.test(document.getElementById("docStatus").textContent)) &&
    externalRequests.length === 0);

  /* settings drawer */
  await page.click("#menuBtn");
  await sleep(450);
  const drawer = await page.evaluate(() => ({
    open: document.getElementById("drawer").classList.contains("open"),
    voices: [...document.getElementById("setVoice").options].map((o) => o.value),
    models: document.getElementById("modelList").innerText,
    storage: document.getElementById("storageDetail").textContent,
    footer: document.getElementById("familyNavPanel").innerText
  }));
  log("settings drawer opens", drawer.open);
  log("voice picker has 4 Kokoro voices",
    drawer.voices.join(",") === "af_heart,af_bella,am_michael,bf_emma",
    drawer.voices.join(","));
  log("settings lists all 6 models with download state",
    /Mini chat/.test(drawer.models) && /Lite chat/.test(drawer.models) &&
    /Standard chat/.test(drawer.models) &&
    /Whisper/.test(drawer.models) && /MiniLM/.test(drawer.models) &&
    /Kokoro/.test(drawer.models) && /not downloaded/.test(drawer.models));
  log("storage detail renders", drawer.storage.length > 10, drawer.storage);
  log("family footer in settings is single hub link",
    /More projects by Bangees/.test(drawer.footer));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-settings.png") });
  await page.click("#drawerClose");
  await sleep(350);

  const footerLinks = await page.evaluate(() =>
    [...document.querySelectorAll("#familyNav a")].map((a) => a.href));
  log("page family footer is single hub link",
    footerLinks.length === 1 &&
    footerLinks[0] === "https://iambangees.github.io/bangees-hub/",
    footerLinks.length + " links");


  /* ---- v6 icons + appearance ---- */
  const iconStats = await page.evaluate(() => ({
    svgs: document.querySelectorAll("svg.ic").length,
    tierIcons: document.querySelectorAll(".tierIcon svg.ic").length,
    chipIcons: document.querySelectorAll("#quickChips .chip svg.ic").length,
    micIcon: !!document.querySelector("#micBtn svg.ic"),
    sendIcon: !!document.querySelector("#sendBtn svg.ic")
  }));
  log("custom SVG icons render across UI (40+)",
    iconStats.svgs >= 40 && iconStats.tierIcons === 3 &&
    iconStats.chipIcons === 5 && iconStats.micIcon && iconStats.sendIcon,
    JSON.stringify(iconStats));
  log("zero emoji in rendered DOM (text + placeholders + aria-labels)",
    await page.evaluate(() => {
      const re = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
      const texts = [document.body.innerText];
      document.querySelectorAll("[placeholder],[aria-label],[title]").forEach((el) => {
        texts.push(el.getAttribute("placeholder") || "");
        texts.push(el.getAttribute("aria-label") || "");
        texts.push(el.getAttribute("title") || "");
      });
      return !re.test(texts.join(" "));
    }));
  await page.click("#menuBtn");
  await sleep(400);
  await page.click("[data-theme-pick='ocean']");
  await page.click("[data-font-pick='large']");
  await sleep(200);
  const appearance = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute("data-theme"),
    font: document.documentElement.getAttribute("data-fontsize"),
    saved: JSON.parse(localStorage.getItem("pocketmind-v1") || "{}"),
    chatFont: getComputedStyle(document.documentElement)
      .getPropertyValue("--chatFont").trim()
  }));
  log("theme + font size apply and persist",
    appearance.theme === "ocean" && appearance.font === "large" &&
    appearance.saved.theme === "ocean" && appearance.saved.fontSize === "large" &&
    appearance.chatFont === "17px", JSON.stringify(appearance));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-ocean.png") });
  await page.click("[data-theme-pick='violet']");
  await page.click("[data-font-pick='medium']");
  await page.click("#drawerClose");
  await sleep(350);
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-desktop.png") });
  log("no horizontal overflow at 360px", await page.evaluate(async () => {
    return document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1;
  }));
  await page.setViewport({ width: 360, height: 740, isMobile: true });
  await sleep(300);
  log("no horizontal overflow at 360px (mobile)", await page.evaluate(() =>
    document.documentElement.scrollWidth <=
    document.documentElement.clientWidth + 1));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-mobile.png") });

  log("zero console errors", errors.length === 0, errors.join(" | ").slice(0, 300));

  await browser.close();
  siteServer.close();
  const passed = results.filter((r) => r[1]).length;
  console.log("\n" + passed + "/" + results.length + " browser checks passed");
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
