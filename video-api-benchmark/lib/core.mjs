// Núcleo compartilhado da máquina de conteúdo: chamadas à fal.ai, arquivos e acabamento.
// Usado pelo CLI de lotes (batch.mjs) e pelo motor de projetos multi-cena (lib/projeto.mjs).
import "dotenv/config";
import { fal } from "@fal-ai/client";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const run = promisify(execFile);

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------- Modelos ----------
export const VIDEO = {
  t2v: "google/gemini-omni-flash/v1.2/text-to-video",
  i2v: "google/gemini-omni-flash/v1.2/image-to-video",
  usdPerSecond: { "360p": 0.0273, "720p": 0.0819, "1080p": 0.1229, "4k": 0.2457 },
  defaultResolution: "1080p"
};
// Modelos de imagem->vídeo disponíveis para a linha C (foto inicial -> vídeo).
// audio=false: o modelo não gera som (o vídeo sai mudo).
export const I2V_MODELS = {
  "omni-flash": {
    nome: "Gemini Omni Flash 1.2", endpoint: "google/gemini-omni-flash/v1.2/image-to-video", audio: true,
    usdPerSecond: { "360p": 0.0273, "720p": 0.0819, "1080p": 0.1229, "4k": 0.2457 }, defaultResolution: "1080p",
    buildInput: ({ prompt, imageUrl, duration, resolution }) => ({ prompt, image_url: imageUrl, duration: Number(duration), resolution, aspect_ratio: "9:16" })
  },
  "kling-4": {
    nome: "Kling 4.0", endpoint: "kling/v4/image-to-video", audio: false,
    usdPerSecond: { "720p": 0.157, "1080p": 0.235 }, defaultResolution: "1080p",
    // Formato segue a imagem de entrada (9:16).
    buildInput: ({ prompt, imageUrl, duration, resolution }) => ({ prompt, start_image_url: imageUrl, duration: Number(duration), resolution })
  },
  "seedance-2.5": {
    nome: "Seedance 2.5", endpoint: "bytedance/seedance-2.5/image-to-video", audio: true,
    usdPerSecond: { "480p": 0.2205, "720p": 0.473 }, defaultResolution: "720p",
    // Formato sempre "auto" (segue a imagem). Duração é string.
    buildInput: ({ prompt, imageUrl, duration, resolution }) => ({ prompt, image_url: imageUrl, duration: String(duration), resolution, generate_audio: true })
  }
};

export const IMAGE = {
  t2i: "google/nano-banana-2.1",
  edit: "google/nano-banana-2.1/edit",
  resolution: "2K",
  usdCharacter: 0.059,
  usdFrame: 0.07
};

// ---------- Estado ----------
let mock = false;
let configured = false;
export function setMock(v) { mock = !!v; }
export function isMock() { return mock; }
export function configureFal() {
  if (mock || configured) return;
  if (!process.env.FAL_KEY) throw new Error("FAL_KEY ausente no .env.");
  fal.config({ credentials: process.env.FAL_KEY });
  configured = true;
}

// ---------- Utilidades ----------
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const usd = n => "US$ " + n.toFixed(2);
export const exists = f => fs.access(f).then(() => true, () => false);
export const isUrl = s => /^https?:\/\//i.test(s);
export const errMsg = e => e?.body?.detail ? JSON.stringify(e.body.detail) : (e?.message ?? String(e));

export async function isValidMp4(file) {
  const fh = await fs.open(file, "r");
  try {
    const { size } = await fh.stat();
    const buf = Buffer.alloc(12); await fh.read(buf, 0, 12, 0);
    return size > 1000 && buf.toString("ascii", 4, 8) === "ftyp";
  } finally { await fh.close(); }
}

export async function download(url) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("download HTTP " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (a >= 4) throw e; await sleep(2000 * a); }
  }
}

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
export async function toUrl(src) {
  if (isUrl(src)) return src;
  if (mock) return "mock://" + path.basename(src);
  configureFal();
  const buf = await fs.readFile(src);
  return fal.storage.upload(new Blob([buf], { type: MIME[path.extname(src).toLowerCase()] || "image/jpeg" }));
}

export async function runQueue(endpoint, input) {
  configureFal();
  const { request_id } = await fal.queue.submit(endpoint, { input });
  await fal.queue.subscribeToStatus(endpoint, { requestId: request_id, mode: "polling", pollInterval: 3000 });
  return (await fal.queue.result(endpoint, { requestId: request_id })).data;
}

// Gera uma imagem 9:16 e salva em `file`.
export async function generateImage(endpoint, input, file) {
  if (mock) { await sleep(150); await fs.writeFile(file, Buffer.from("mock image")); return; }
  const data = await runQueue(endpoint, { ...input, aspect_ratio: "9:16", resolution: IMAGE.resolution,
    output_format: "jpeg", num_images: 1 });
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error("resposta sem URL de imagem");
  await fs.writeFile(file, await download(url));
}

// Gera um vídeo; `state` guarda o requestId para retomar sem pagar de novo (state.save() persiste).
export async function generateVideo({ endpoint, input, file, state }) {
  if (mock) {
    await sleep(200 + Math.random() * 600);
    const fake = Buffer.alloc(4096); fake.writeUInt32BE(32, 0); fake.write("ftypisom", 4, "ascii");
    await fs.writeFile(file, fake);
    return { requestId: "mock" };
  }
  configureFal();
  let requestId = state?.requestId;
  if (!requestId) {
    requestId = (await fal.queue.submit(endpoint, { input })).request_id;
    if (state) { state.requestId = requestId; await state.save?.(); }
  }
  let res;
  try {
    await fal.queue.subscribeToStatus(endpoint, { requestId, mode: "polling", pollInterval: 5000 });
    res = await fal.queue.result(endpoint, { requestId });
  } catch (e) {
    // Recusa do servidor (validação, moderação): o pedido não vai mudar, libera para reenviar com outra entrada.
    if (e?.status === 422 || e?.status === 400 || /content_policy|validation/i.test(errMsg(e))) {
      if (state) { state.requestId = null; await state.save?.(); }
    }
    throw e;
  }
  const url = res.data?.video?.url;
  if (!url) { if (state) { state.requestId = null; await state.save?.(); } throw new Error("resposta sem URL de vídeo"); }
  await fs.writeFile(file, await download(url));
  if (!(await isValidMp4(file))) throw new Error("arquivo baixado não é um MP4 válido");
  return { requestId, videoUrl: url };
}


// ---------- Ferramentas nativas do macOS (acabamento e montagem) ----------
async function ensureBin(name) {
  const bin = path.join(ROOT, "tools", name);
  if (await exists(bin)) return bin;
  await run("swiftc", ["-O", bin + ".swift", "-o", bin]);
  return bin;
}
export const ACABAMENTO = { off: null, leve: { sigma: 0.6, grain: 0 }, medio: { sigma: 0.9, grain: 0 } };
export async function acabamento(file, nivel = "leve") {
  const cfg = ACABAMENTO[nivel];
  if (!cfg || mock) return null;
  const out = file.replace(/\.mp4$/, "-final.mp4");
  await run(await ensureBin("acabamento"), [file, out, String(cfg.sigma), String(cfg.grain)]);
  if (!(await isValidMp4(out))) throw new Error("acabamento gerou arquivo inválido");
  return out;
}
export async function montar(files, out) {
  if (mock) { await fs.writeFile(out, await fs.readFile(files[0])); return out; }
  await run(await ensureBin("montagem"), [out, ...files], { maxBuffer: 1 << 20 });
  if (!(await isValidMp4(out))) throw new Error("montagem gerou arquivo inválido");
  return out;
}
