// Máquina de conteúdo: geração de vídeos realistas em massa via fal.ai.
// Sem --run (ou --mock) nada é enviado e nenhum crédito é consumido.
//
// Pipeline por vídeo (linha C):
//   1. Quadro inicial: foto realista da cena, a partir de
//        - personagem da biblioteca (personagens.json), ou
//        - imagem(ns) de referência sua (pessoa e/ou produto), ou
//        - só o texto
//      ou use direto uma imagem sua como quadro inicial (first_frame).
//   2. Vídeo: o Omni Flash anima o quadro inicial com as camadas de realismo (prompts.mjs + dinamicas.mjs).
//   3. Acabamento: suavização leve "de celular" (tools/acabamento), mantendo o original.
import "dotenv/config";
import { fal } from "@fal-ai/client";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildVideoPrompt, buildFramePrompt, buildCharacterPrompt, guessPronoun, extractDialogue, guessFreeHand, DEFAULT_LOCALE } from "./prompts.mjs";
import { DINAMICAS, linhaDoTempo } from "./dinamicas.mjs";
const run = promisify(execFile);

// ---------- Modelos de vídeo ----------
const MODELS = {
  // Google Gemini Omni Flash 1.2: duração inteira 3–15s, áudio nativo sempre incluído.
  "omni-flash": {
    endpoint: "google/gemini-omni-flash/v1.2/text-to-video",
    i2vEndpoint: "google/gemini-omni-flash/v1.2/image-to-video",
    defaultResolution: "1080p",
    usdPerSecond: { "360p": 0.0273, "720p": 0.0819, "1080p": 0.1229, "4k": 0.2457 },
    buildInput: j => ({ prompt: j.prompt, duration: Number(j.duration), resolution: j.resolution,
      aspect_ratio: j.aspect_ratio, ...(j.image_url ? { image_url: j.image_url } : {}) })
  },
  kling: {
    endpoint: "fal-ai/kling-video/v3/pro/text-to-video",
    defaultResolution: "720p",
    usdPerSecond: { "720p": 0.168 }, // com áudio
    buildInput: j => ({ prompt: j.prompt, duration: String(j.duration),
      aspect_ratio: j.aspect_ratio, generate_audio: j.audio })
  },
  // Seedance 2.0: cobrança por tokens = (alt × larg × seg × 24 / 1024); a 720p equivale ao valor por segundo.
  seedance: {
    endpoint: "bytedance/seedance-2.0/fast/text-to-video",
    defaultResolution: "720p",
    usdPerSecond: { "480p": 0.1, "720p": 0.2419 },
    buildInput: j => ({ prompt: j.prompt, duration: String(j.duration), resolution: j.resolution,
      aspect_ratio: j.aspect_ratio, generate_audio: j.audio })
  },
  "seedance-std": {
    endpoint: "bytedance/seedance-2.0/text-to-video",
    defaultResolution: "720p",
    usdPerSecond: { "480p": 0.13, "720p": 0.3034 },
    buildInput: j => ({ prompt: j.prompt, duration: String(j.duration), resolution: j.resolution,
      aspect_ratio: j.aspect_ratio, generate_audio: j.audio })
  }
};

// ---------- Modelo de imagem (personagem e quadro inicial) ----------
const IMAGE = {
  t2i: "google/nano-banana-2.1",
  edit: "google/nano-banana-2.1/edit",
  resolution: "2K",
  usdCharacter: 0.059, // 2K texto->imagem
  usdFrame: 0.07       // 2K, com raciocínio alto
};

// ---------- Acabamento ----------
const ACABAMENTO = { off: null, leve: { sigma: 0.6, grain: 0 }, medio: { sigma: 0.9, grain: 0 } };
const ACAB_BIN = path.resolve("tools/acabamento");

// ---------- Argumentos ----------
const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, ...v] = a.replace(/^--/, "").split("=");
  return [k, v.length ? v.join("=") : true];
}));
const single = !!(args.prompt || args.scene);
const opt = {
  run: !!args.run,
  mock: !!args.mock,
  file: args.file ?? "prompts.csv",
  characters: args.characters ?? "personagens.json",
  model: args.model ?? "omni-flash",
  duration: Number(args.duration ?? 8),
  aspect: args.aspect ?? "9:16",
  resolution: args.resolution,
  audio: args.audio !== "false",
  concurrency: Number(args.concurrency ?? 3),
  retries: Number(args.retries ?? 2),
  maxCost: Number(args["max-cost"] ?? 10),
  limit: args.limit ? Number(args.limit) : Infinity,
  mockFailRate: Number(args["mock-fail-rate"] ?? 0),
  acabamento: args.acabamento ?? "leve",
};
if (!(opt.acabamento in ACABAMENTO)) { console.error(`--acabamento deve ser: ${Object.keys(ACABAMENTO).join(", ")}`); process.exit(1); }
const batchName = args.batch ?? (single ? "avulsos" : path.basename(opt.file, path.extname(opt.file)));
const outDir = path.resolve("results", opt.mock ? batchName + "-mock" : batchName);
const charDir = path.resolve("results", opt.mock ? "_personagens-mock" : "_personagens");
const manifestPath = path.join(outDir, "manifest.json");

// ---------- Leitura de arquivos ----------
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  const [header, ...body] = rows;
  const keys = header.map(h => h.trim().toLowerCase());
  return body.map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

async function loadCharacters() {
  try { return JSON.parse(await fs.readFile(opt.characters, "utf8")); }
  catch (e) { if (e.code === "ENOENT") return {}; throw e; }
}

const slug = t => (t || "video").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/["“”].*?["“”]/g, "").replace(/[^a-z0-9]+/g, "-").split("-").filter(Boolean).slice(0, 4).join("-");
const isUrl = s => /^https?:\/\//i.test(s);
const list = v => (Array.isArray(v) ? v : String(v || "").split("|")).map(s => String(s).trim()).filter(Boolean);
const exists = f => fs.access(f).then(() => true, () => false);

async function readRows() {
  if (single) {
    const stamp = new Date().toISOString().slice(5, 16).replace(/[-T:]/g, "");
    return [{ id: args.id || `${slug(args.prompt || args.scene)}-${stamp}`, prompt: args.prompt, scene: args.scene,
      dialogue: args.dialogue, ending: args.ending, free_hand: args["free-hand"], locale: args.locale, character: args.character, reference_image: args.ref,
      first_frame: args["first-frame"], dynamic: args.dynamic, subject: args.subject, pronoun: args.pronoun,
      raw: args.raw, direct: args.direto }];
  }
  const raw = await fs.readFile(opt.file, "utf8");
  return opt.file.endsWith(".json") ? JSON.parse(raw) : parseCsv(raw);
}

async function loadJobs(characters) {
  const rows = await readRows();
  const errors = [], seen = new Set(), jobs = [];
  for (const [i, r] of rows.entries()) {
    const line = single ? "pedido" : `item ${i + 1}`;
    const id = String(r.id ?? "").trim();
    const model = (r.model || opt.model).toLowerCase();
    const m = MODELS[model];
    const charName = (r.character || "").trim();
    const character = charName ? characters[charName] : null;
    const refs = list(r.reference_image);
    const firstFrame = String(r.first_frame || "").trim();
    const raw = r.raw === true || r.raw === "true";
    const direct = r.direct === true || r.direct === "true" || (m && !m.i2vEndpoint);
    const freePrompt = r.prompt?.trim();

    if (!id) errors.push(`${line}: id vazio`);
    else if (!/^[\w-]+$/.test(id)) errors.push(`${line}: id "${id}" só pode ter letras, números, - e _`);
    if (!freePrompt && !r.scene?.trim()) errors.push(`${line}: precisa de "prompt" ou de "scene"`);
    if (!m) errors.push(`${line}: modelo "${model}" inválido (use: ${Object.keys(MODELS).join(", ")})`);
    if (charName && !character) errors.push(`${line}: personagem "${charName}" não existe em ${opt.characters}`);
    if ([charName, refs.length, firstFrame].filter(Boolean).length > 1) errors.push(`${line}: use só um entre character, reference_image e first_frame`);
    if ((charName || refs.length || firstFrame) && direct) errors.push(`${line}: imagem/personagem exige modelo com imagem->vídeo (omni-flash) e sem "direct"`);
    for (const f of [...refs, firstFrame].filter(f => f && !isUrl(f))) if (!(await exists(f))) errors.push(`${line}: imagem não encontrada: ${f}`);
    const resolution = (r.resolution || opt.resolution || m?.defaultResolution || "").toLowerCase();
    if (m && !m.usdPerSecond[resolution]) errors.push(`${line}: resolução "${resolution}" inválida para ${model} (${Object.keys(m.usdPerSecond).join(", ")})`);
    const key = `${id}__${model}`;
    if (seen.has(key)) errors.push(`${line}: id "${id}" repetido para o modelo ${model}`);
    seen.add(key);

    const mode = charName ? "character" : refs.length ? "reference" : firstFrame ? "first_frame" : direct ? "direct" : "text";
    let dialogue = r.dialogue?.trim() || null, dialogueInScene = false;
    if (!dialogue && freePrompt) { dialogue = extractDialogue(freePrompt); dialogueInScene = !!dialogue; }
    const job = { key, id, model, mode, charName, character, refs, firstFrame, resolution, raw,
      duration: Number(r.duration || opt.duration), aspect_ratio: r.aspect_ratio || opt.aspect, audio: opt.audio,
      scene: freePrompt || r.scene?.trim(), dialogue, dialogueInScene, ending: r.ending, subject: r.subject, freeHand: r.free_hand?.trim() || guessFreeHand(freePrompt || r.scene),
      locale: r.locale === "none" ? null : (r.locale?.trim() || DEFAULT_LOCALE),
      pronoun: r.pronoun || character?.pronoun || guessPronoun(`${r.subject || ""} ${freePrompt || r.scene || ""}`),
      dynamic: (r.dynamic || "andando").toLowerCase() };
    if (!DINAMICAS[job.dynamic]) { errors.push(`${line}: dinâmica "${job.dynamic}" inválida (use: ${Object.keys(DINAMICAS).join(", ")})`); continue; }
    if (!raw) { const aviso = linhaDoTempo(job.duration, job.dialogue).aviso; if (aviso) errors.push(`${line}: ${aviso}`); }
    if (!m) continue;
    job.prompt = raw ? freePrompt : buildVideoPrompt(job);
    job.framePrompt = ["character", "reference", "text"].includes(mode) ? (r.frame_prompt?.trim() || buildFramePrompt(job)) : null;
    jobs.push(job);
  }
  if (errors.length) { console.error("Erros no pedido:\n- " + errors.join("\n- ")); process.exit(1); }
  return jobs;
}

// ---------- Manifesto (permite retomar sem pagar de novo) ----------
let manifest = {};
let writing = Promise.resolve();
const saveManifest = () => (writing = writing.then(async () => {
  const tmp = manifestPath + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(manifest, null, 2));
  await fs.rename(tmp, manifestPath);
}));
const update = (key, patch) => { manifest[key] = { ...manifest[key], ...patch, updatedAt: new Date().toISOString() }; return saveManifest(); };

// ---------- Utilidades ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const videoCost = j => MODELS[j.model].usdPerSecond[j.resolution] * j.duration;
const usd = n => "US$ " + n.toFixed(2);
async function isValidMp4(file) {
  const fh = await fs.open(file, "r");
  try {
    const { size } = await fh.stat();
    const buf = Buffer.alloc(12); await fh.read(buf, 0, 12, 0);
    return size > 1000 && buf.toString("ascii", 4, 8) === "ftyp";
  } finally { await fh.close(); }
}
async function download(url) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("download HTTP " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (a >= 4) throw e; await sleep(2000 * a); }
  }
}
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
async function toUrl(src) {
  if (isUrl(src)) return src;
  if (opt.mock) return "mock://" + path.basename(src);
  const buf = await fs.readFile(src);
  return fal.storage.upload(new Blob([buf], { type: MIME[path.extname(src).toLowerCase()] || "image/jpeg" }));
}
async function runQueue(endpoint, input) {
  const { request_id } = await fal.queue.submit(endpoint, { input });
  await fal.queue.subscribeToStatus(endpoint, { requestId: request_id, mode: "polling", pollInterval: 3000 });
  return (await fal.queue.result(endpoint, { requestId: request_id })).data;
}
async function generateImage(endpoint, input, file) {
  if (opt.mock) { await sleep(200); await fs.writeFile(file, Buffer.from("mock image")); return; }
  const data = await runQueue(endpoint, { ...input, aspect_ratio: "9:16", resolution: IMAGE.resolution,
    output_format: "jpeg", num_images: 1 });
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error("resposta sem URL de imagem");
  await fs.writeFile(file, await download(url));
}
async function ensureAcabamentoBin() {
  if (await exists(ACAB_BIN)) return true;
  try { await run("swiftc", ["-O", ACAB_BIN + ".swift", "-o", ACAB_BIN]); return true; }
  catch { console.warn("Aviso: não consegui compilar tools/acabamento (precisa do Xcode Command Line Tools). Seguindo sem acabamento."); return false; }
}

// ---------- Personagens (uma vez só) ----------
async function ensureCharacters(names, characters) {
  await fs.mkdir(charDir, { recursive: true });
  const urls = {};
  for (const name of names) {
    const file = path.join(charDir, name + ".jpg");
    if (!(await exists(file))) {
      console.log(`[personagem ${name}] gerando foto de referência...`);
      await generateImage(IMAGE.t2i, { prompt: buildCharacterPrompt(characters[name]) }, file);
      console.log(`[personagem ${name}] ✓ ${file}`);
    }
    urls[name] = await toUrl(file);
  }
  return urls;
}

// ---------- Quadro inicial ----------
async function prepareFrame(job, tag, charUrls) {
  if (job.mode === "direct") return null;
  if (job.mode === "first_frame") return toUrl(job.firstFrame);
  const frameFile = path.join(outDir, `${job.id}-frame.jpg`);
  if (!(await exists(frameFile))) {
    console.log(`${tag} gerando quadro inicial (${job.mode === "character" ? "personagem " + job.charName : job.mode === "reference" ? "com sua referência" : "só texto"})...`);
    if (job.mode === "text") await generateImage(IMAGE.t2i, { prompt: job.framePrompt, thinking_level: "high" }, frameFile);
    else {
      const image_urls = job.mode === "character" ? [charUrls[job.charName]] : await Promise.all(job.refs.map(toUrl));
      await generateImage(IMAGE.edit, { prompt: job.framePrompt, image_urls, thinking_level: "high" }, frameFile);
    }
    await update(job.key, { frameFile: path.basename(frameFile) });
  }
  return toUrl(frameFile);
}

// ---------- Vídeo ----------
async function generateVideo(job) {
  const m = MODELS[job.model];
  const endpoint = job.image_url ? m.i2vEndpoint : m.endpoint;
  if (opt.mock) {
    await sleep(300 + Math.random() * 1200);
    if (Math.random() < opt.mockFailRate) throw new Error("falha simulada (mock)");
    const id = "mock-" + Math.random().toString(36).slice(2, 10);
    await update(job.key, { status: "submitted", requestId: id });
    const fake = Buffer.alloc(4096); fake.writeUInt32BE(32, 0); fake.write("ftypisom", 4, "ascii");
    return { requestId: id, bytes: fake, videoUrl: "mock://" + id };
  }
  let requestId = manifest[job.key]?.requestId;
  if (!requestId) {
    const sub = await fal.queue.submit(endpoint, { input: m.buildInput(job) });
    requestId = sub.request_id;
    await update(job.key, { status: "submitted", requestId, endpoint });
  } else console.log(`[${job.key}] retomando requisição já enviada ${requestId} (sem nova cobrança)`);
  await fal.queue.subscribeToStatus(endpoint, { requestId, mode: "polling", pollInterval: 5000 });
  const res = await fal.queue.result(endpoint, { requestId });
  const videoUrl = res.data?.video?.url;
  if (!videoUrl) throw new Error("resposta sem URL de vídeo");
  return { requestId, videoUrl, bytes: await download(videoUrl) };
}

async function finish(file, tag) {
  const cfg = ACABAMENTO[opt.acabamento];
  if (!cfg || opt.mock || !acabamentoOk) return null;
  const out = file.replace(/\.mp4$/, "-final.mp4");
  try {
    await run(ACAB_BIN, [file, out, String(cfg.sigma), String(cfg.grain)]);
    if (!(await isValidMp4(out))) throw new Error("saída inválida");
    return path.basename(out);
  } catch (e) { console.warn(`${tag} aviso: acabamento falhou (${e.message}); o vídeo original está salvo.`); return null; }
}

async function runJob(job, idx, total, charUrls) {
  const tag = `[${idx}/${total}] ${job.key}`;
  const started = Date.now();
  for (let attempt = 1; attempt <= opt.retries + 1; attempt++) {
    try {
      await update(job.key, { status: manifest[job.key]?.requestId ? "submitted" : "pending", attempts: attempt });
      job.image_url = await prepareFrame(job, tag, charUrls);
      console.log(`${tag} gerando vídeo ${job.resolution} ${job.duration}s (tentativa ${attempt})...`);
      const { requestId, videoUrl, bytes } = await generateVideo(job);
      const file = path.join(outDir, `${job.id}-${job.model}.mp4`);
      await fs.writeFile(file, bytes);
      if (!(await isValidMp4(file))) throw new Error("arquivo baixado não é um MP4 válido");
      const finalFile = await finish(file, tag);
      const frameCost = ["character", "reference", "text"].includes(job.mode) ? IMAGE.usdFrame : 0;
      await update(job.key, { status: "completed", requestId, videoUrl, file: path.basename(file), finalFile,
        sizeBytes: bytes.length, elapsedSeconds: Math.round((Date.now() - started) / 1000),
        estimatedCostUsd: +(videoCost(job) + frameCost).toFixed(3), error: null });
      console.log(`${tag} ✓ salvo ${finalFile ?? path.basename(file)}`);
      return;
    } catch (e) {
      const msg = e?.body?.detail ? JSON.stringify(e.body.detail) : e.message;
      console.warn(`${tag} ✗ ${msg}`);
      // Falha no servidor: libera o requestId para reenviar. Falha de rede: mantém para retomar sem pagar de novo.
      const failedOnServer = /resposta sem URL|não é um MP4|422|400|FAILED/i.test(msg);
      await update(job.key, { status: "failed", error: msg, ...(failedOnServer ? { requestId: null } : {}) });
      if (attempt <= opt.retries) await sleep(3000 * 2 ** (attempt - 1));
    }
  }
}

async function pool(items, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i], i + 1, items.length); }
  }));
}

// ---------- Relatório ----------
async function writeReport() {
  const rows = Object.entries(manifest).map(([k, v]) => [v.id, v.model, v.mode ?? "", v.character ?? "", v.resolution ?? "",
    v.status, v.finalFile ?? v.file ?? "", v.elapsedSeconds ?? "", v.estimatedCostUsd ?? "", v.requestId ?? "", (v.error ?? "").replace(/"/g, "'")]);
  const csv = ["id,model,mode,character,resolution,status,file,elapsed_s,est_cost_usd,request_id,error",
    ...rows.map(r => r.map(x => `"${x}"`).join(","))].join("\n");
  await fs.writeFile(path.join(outDir, "report.csv"), csv);
  const done = Object.values(manifest).filter(v => v.status === "completed");
  const failed = Object.values(manifest).filter(v => v.status !== "completed");
  console.log(`\nResumo: ${done.length} concluídos, ${failed.length} pendentes/falhos.`);
  console.log(`Custo estimado concluído: ${usd(done.reduce((s, v) => s + (v.estimatedCostUsd ?? 0), 0))}`);
  if (failed.length) { console.log("Rode o mesmo comando de novo para retomar só os que faltam."); process.exitCode = 1; }
  console.log("Relatório:", path.join(outDir, "report.csv"));
}

// ---------- Main ----------
const characters = await loadCharacters();
const allJobs = (await loadJobs(characters)).slice(0, opt.limit);
await fs.mkdir(outDir, { recursive: true });
try { manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")); } catch {}

const todo = [];
for (const j of allJobs) {
  const prev = manifest[j.key];
  const file = prev?.file && path.join(outDir, prev.file);
  if (prev?.status === "completed" && file && await isValidMp4(file).catch(() => false)) continue;
  todo.push(j);
}
const charNames = [...new Set(todo.filter(j => j.charName).map(j => j.charName))];
const newChars = [];
for (const n of charNames) if (!(await exists(path.join(charDir, n + ".jpg")))) newChars.push(n);
const framesNeeded = [];
for (const j of todo) if (j.framePrompt && !(await exists(path.join(outDir, `${j.id}-frame.jpg`)))) framesNeeded.push(j);
const estimate = todo.reduce((s, j) => s + videoCost(j), 0)
  + newChars.length * IMAGE.usdCharacter + framesNeeded.length * IMAGE.usdFrame;
const byMode = ["character", "reference", "first_frame", "text", "direct"].map(m => [m, todo.filter(j => j.mode === m).length]).filter(([, n]) => n);

console.log(`Lote: ${batchName} | ${single ? "pedido avulso" : "arquivo: " + opt.file} | saída: ${outDir}`);
console.log(`Total: ${allJobs.length} | já concluídos: ${allJobs.length - todo.length} | a gerar: ${todo.length}`);
console.log(`Entrada: ${byMode.map(([m, n]) => `${m}=${n}`).join(", ") || "-"} | personagens novos: ${newChars.length} | quadros a gerar: ${framesNeeded.length}`);
console.log(`Acabamento: ${opt.acabamento} | simultâneos: ${opt.concurrency} | tentativas extras: ${opt.retries} | teto: ${usd(opt.maxCost)}`);
console.log(`Custo estimado: ${usd(estimate)}`);

if (args["show-prompts"]) for (const j of todo) {
  if (j.framePrompt) console.log(`\n--- ${j.key} | quadro inicial ---\n${j.framePrompt}`);
  console.log(`--- ${j.key} | vídeo ---\n${j.prompt}`);
}
if (!opt.run && !opt.mock) {
  console.log("\nModo seguro: nada enviado, nenhum crédito consumido.");
  console.log("Ver prompts: --show-prompts | Teste sem custo: --mock | Gerar de verdade: --run");
  process.exit(0);
}
if (!todo.length) { await writeReport(); process.exit(0); }
if (opt.run && !opt.mock) {
  if (estimate > opt.maxCost) {
    console.error(`\nCusto estimado ${usd(estimate)} passa do teto ${usd(opt.maxCost)}. Use --max-cost=VALOR ou --limit=N.`);
    process.exit(1);
  }
  if (!process.env.FAL_KEY) { console.error("FAL_KEY ausente no .env."); process.exit(1); }
  fal.config({ credentials: process.env.FAL_KEY });
}
const acabamentoOk = opt.acabamento !== "off" && !opt.mock ? await ensureAcabamentoBin() : false;
for (const j of todo) manifest[j.key] = { ...manifest[j.key], id: j.id, model: j.model, mode: j.mode, character: j.charName || null,
  resolution: j.resolution, prompt: j.prompt, framePrompt: j.framePrompt, duration: j.duration, aspect_ratio: j.aspect_ratio };
await saveManifest();

console.log(opt.mock ? "\nMODO MOCK: simulação local, sem API e sem custo.\n" : "\nEnviando gerações (consome créditos)...\n");
let charUrls = {};
try { charUrls = await ensureCharacters(charNames, characters); }
catch (e) { console.error("Falha ao gerar personagem:", e?.body?.detail ? JSON.stringify(e.body.detail) : e.message); process.exit(1); }
await pool(todo, opt.concurrency, (j, i, n) => runJob(j, i, n, charUrls));
await saveManifest();
await writeReport();
