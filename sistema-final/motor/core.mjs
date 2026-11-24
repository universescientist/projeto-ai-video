// Núcleo do Gravei: chamadas à fal.ai (Gemini Omni Flash 1.2 + Nano Banana 2.1), custos e ferramentas locais.
import "dotenv/config";
import { fal } from "@fal-ai/client";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";
const run = promisify(execFile);

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DADOS = path.join(ROOT, "dados");

// ---------- Modelos e preços (fal.ai, conferidos em 16/11/2026) ----------
export const VIDEO = {
  nome: "Gemini Omni Flash 1.2",
  i2v: "google/gemini-omni-flash/v1.2/image-to-video",       // foto inicial -> vídeo
  r2v: "google/gemini-omni-flash/v1.2/reference-to-video",   // imagens + vídeo de referência -> vídeo
  extend: "google/gemini-omni-flash/v1.2/extend",             // continua um vídeo (3–10s novos; cobra só o trecho novo)
  edit: "google/gemini-omni-flash/v1.2/edit",                 // edita um vídeo de até 15s por instrução (cobra a duração do vídeo editado)
  qualidades: {
    "360p": { usdPorSeg: 0.0273, rotulo: "360p (rascunho, bem barato)" },
    "720p": { usdPorSeg: 0.0819, rotulo: "720p (rápido e barato)" },
    "1080p": { usdPorSeg: 0.1229, rotulo: "1080p (recomendado)" },
    "4k": { usdPorSeg: 0.2457, rotulo: "4K (máximo detalhe)" }
  },
  padrao: "1080p"
};
export const IMAGEM = {
  t2i: "google/nano-banana-2.1",
  edit: "google/nano-banana-2.1/edit",
  resolucao: "2K",
  usdPessoa: 0.06,   // foto de referência gerada (uma vez por projeto, se não enviar foto)
  usdQuadro: 0.07    // foto inicial de cada cena (2K, raciocínio alto)
};

// ---------- Estado ----------
// Modo teste POR TAREFA (não global): cada geração roda no seu próprio contexto assíncrono,
// então um teste e uma geração real ao mesmo tempo nunca se misturam.
const contexto = new AsyncLocalStorage();
let configurado = false;
export const setMock = v => { contexto.enterWith({ mock: !!v }); };
export const isMock = () => contexto.getStore()?.mock ?? false;
// Roda uma tarefa num contexto isolado (use em todo ponto de entrada: servidor, fila, CLI).
export const comModo = (mock, fn) => contexto.run({ mock: !!mock }, fn);
function configurar() {
  if (isMock() || configurado) return;
  if (!process.env.FAL_KEY) throw new Error("FAL_KEY ausente no arquivo .env");
  fal.config({ credentials: process.env.FAL_KEY });
  configurado = true;
}

// ---------- Utilidades ----------
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const usd = n => "US$ " + Number(n).toFixed(2);
export const existe = f => fs.access(f).then(() => true, () => false);
export const isUrl = s => /^https?:\/\//i.test(s || "");
export const erroMsg = e => e?.body?.detail ? JSON.stringify(e.body.detail) : (e?.message ?? String(e));

export async function mp4Valido(file) {
  try {
    const fh = await fs.open(file, "r");
    try {
      const { size } = await fh.stat();
      const buf = Buffer.alloc(12); await fh.read(buf, 0, 12, 0);
      return size > 1000 && buf.toString("ascii", 4, 8) === "ftyp";
    } finally { await fh.close(); }
  } catch { return false; }
}

export async function baixar(url) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("download HTTP " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (t >= 4) throw e; await sleep(2000 * t); }
  }
}

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };
// Envia um arquivo local para o armazenamento da fal.ai e devolve a URL.
export async function enviarArquivo(src) {
  if (isUrl(src)) return src;
  if (isMock()) return "mock://" + path.basename(src);
  configurar();
  const buf = await fs.readFile(src);
  return fal.storage.upload(new Blob([buf], { type: MIME[path.extname(src).toLowerCase()] || "application/octet-stream" }));
}

async function fila(endpoint, input) {
  configurar();
  const { request_id } = await fal.queue.submit(endpoint, { input });
  await fal.queue.subscribeToStatus(endpoint, { requestId: request_id, mode: "polling", pollInterval: 3000 });
  return (await fal.queue.result(endpoint, { requestId: request_id })).data;
}

// ---------- Modelos de linguagem ----------
// Planejador e catálogo: Groq (GPT-OSS 120B, reasoning high, grátis).
// Validação por vídeo: fal.ai OpenRouter (precisa ver o vídeo).
export const LLM = {
  texto: "groq",                       // planejador (Groq)
  video: "openrouter/router/video",    // assiste vídeos (catálogo e validação)
  modeloPlanejador: process.env.MODELO_PLANEJADOR || "openai/gpt-oss-120b",
  modeloVideo: process.env.MODELO_VIDEO || "google/gemini-2.5-flash"
};

// Chama o Groq (OpenAI-compatible) e devolve { output, usage }.
async function groqChat({ model, system, prompt, maxTokens = 8000 }) {
  const key = process.env.GROQ_KEY;
  if (!key) throw new Error("GROQ_KEY ausente no arquivo .env");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user",   content: prompt }
      ],
      max_completion_tokens: maxTokens,
      temperature: 0.3,
      reasoning_effort: "high"
    })
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error("Groq HTTP " + res.status + ": " + err);
  }
  const data = await res.json();
  if (data.error) throw new Error("Groq: " + (data.error.message || JSON.stringify(data.error)));
  const output = data.choices?.[0]?.message?.content || "";
  const usage  = data.usage || {};
  // custo estimado: GPT-OSS 120B no Groq é gratuito (uso limitado), retornamos 0
  return { output, usage, custo: 0 };
}

// Extrai o primeiro objeto JSON de uma resposta (aceita blocos ```json).
export function extrairJson(texto) {
  const t = String(texto || "").replace(/```(?:json)?/gi, "").trim();
  const ini = t.indexOf("{"), fim = t.lastIndexOf("}");
  if (ini < 0 || fim <= ini) throw new Error("a IA não devolveu JSON");
  return JSON.parse(t.slice(ini, fim + 1));
}
// Chama o modelo e devolve { json, texto, custo }. Tenta de novo (até 2x) se a resposta não for JSON válido.
export async function llmJson({ tipo = "texto", modelo, sistema, prompt, videos = [], maxTokens = 8000 }) {
  if (isMock()) throw new Error("llmJson não roda em modo teste");
  let ultimoErro, custo = 0;
  for (let t = 1; t <= 3; t++) {
    const p = t === 1 ? prompt : prompt + "\n\nIMPORTANT: answer with ONE valid JSON object only, no markdown.";
    if (tipo !== "video") {
      // Texto: usa Groq (GPT-OSS 120B, reasoning high)
      const r = await groqChat({ model: modelo || LLM.modeloPlanejador, system: sistema, prompt: p, maxTokens });
      custo += r.custo;
      if (!r.output) { ultimoErro = new Error("Groq sem resposta"); continue; }
      try { return { json: extrairJson(r.output), texto: r.output, custo }; } catch (e) { ultimoErro = e; }
    } else {
      // Vídeo: mantém fal.ai (precisa ver frames do vídeo)
      const data = await fila(LLM.video, {
        model: modelo || LLM.modeloVideo,
        system_prompt: sistema, prompt: p,
        max_tokens: maxTokens, temperature: 0.3, reasoning: true,
        ...(videos.length ? { video_urls: videos } : {})
      });
      custo += Number(data?.usage?.cost) || 0;
      if (data?.error) { ultimoErro = new Error("IA: " + data.error); continue; }
      try { return { json: extrairJson(data?.output), texto: data?.output, custo }; } catch (e) { ultimoErro = e; }
    }
  }
  throw Object.assign(ultimoErro || new Error("IA sem resposta"), { custo });
}

// Gera uma imagem vertical 9:16 e salva em `file`.
export async function gerarImagem(endpoint, input, file) {
  if (isMock()) { await sleep(150); await fs.copyFile(path.join(ROOT, "public", "mock.jpg"), file).catch(() => fs.writeFile(file, "mock")); return; }
  const data = await fila(endpoint, { ...input, aspect_ratio: "9:16", resolution: IMAGEM.resolucao, output_format: "jpeg", num_images: 1, thinking_level: "high" });
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error("a geração de imagem não devolveu arquivo");
  await fs.writeFile(file, await baixar(url));
}

// Gera um vídeo. `estado.requestId` permite retomar sem pagar de novo (estado.salvar() persiste).
export async function gerarVideo({ endpoint, input, file, estado }) {
  if (isMock()) {
    await sleep(400 + Math.random() * 800);
    const fake = Buffer.alloc(4096); fake.writeUInt32BE(32, 0); fake.write("ftypisom", 4, "ascii");
    await fs.writeFile(file, fake);
    return { requestId: "mock" };
  }
  configurar();
  let requestId = estado?.requestId;
  if (!requestId) {
    requestId = (await fal.queue.submit(endpoint, { input })).request_id;
    if (estado) { estado.requestId = requestId; await estado.salvar?.(); }
  }
  let res;
  try {
    await fal.queue.subscribeToStatus(endpoint, { requestId, mode: "polling", pollInterval: 4000 });
    res = await fal.queue.result(endpoint, { requestId });
  } catch (e) {
    // Recusa (validação/moderação): libera para reenviar com outra entrada.
    if (e?.status === 422 || e?.status === 400 || /content_policy|validation/i.test(erroMsg(e))) {
      if (estado) { estado.requestId = null; await estado.salvar?.(); }
    }
    throw e;
  }
  const url = res.data?.video?.url;
  if (!url) { if (estado) { estado.requestId = null; await estado.salvar?.(); } throw new Error("a geração de vídeo não devolveu arquivo"); }
  await fs.writeFile(file, await baixar(url));
  if (!(await mp4Valido(file))) throw new Error("o arquivo baixado não é um MP4 válido");
  return { requestId, url };
}

// ---------- Ferramentas nativas do macOS (acabamento e montagem) ----------
async function ferramenta(nome) {
  const bin = path.join(ROOT, "tools", nome);
  if (await existe(bin)) return bin;
  await run("swiftc", ["-O", bin + ".swift", "-o", bin]);
  return bin;
}
export const ACABAMENTOS = { off: null, leve: { sigma: 0.6 }, medio: { sigma: 0.9 } };
export async function acabamento(file, nivel = "leve") {
  const cfg = ACABAMENTOS[nivel];
  if (!cfg || isMock()) return null;
  const out = file.replace(/\.mp4$/, "-final.mp4");
  await run(await ferramenta("acabamento"), [file, out, String(cfg.sigma), "0"]);
  if (!(await mp4Valido(out))) throw new Error("acabamento gerou arquivo inválido");
  return out;
}
// Duração (s), largura e altura de um vídeo local.
export async function infoVideo(file) {
  if (isMock()) return { duracao: 5, largura: 1080, altura: 1920 };
  const { stdout } = await run(await ferramenta("duracao"), [file]);
  const [d, w, h] = stdout.trim().split(/\s+/).map(Number);
  return { duracao: d, largura: w, altura: h };
}

// Cópia leve (resolução/bitrate menores) para enviar a modelos de análise com limite de tamanho.
export async function proxyVideo(src, out) {
  if (isMock()) { await fs.copyFile(src, out); return out; }
  await run(await ferramenta("proxy"), [src, out]);
  if (!(await mp4Valido(out))) throw new Error("a cópia leve gerou arquivo inválido");
  return out;
}

// Mantém só os primeiros `segundos` de um vídeo (com áudio).
export async function cortarVideo(src, out, segundos, inicio = 0) {
  if (isMock()) { await fs.copyFile(src, out); return out; }
  await run(await ferramenta("cortar"), [src, out, String(segundos), String(inicio)]);
  if (!(await mp4Valido(out))) throw new Error("o corte gerou arquivo inválido");
  return out;
}

export async function montar(arquivos, out, { mudo = false } = {}) {
  if (isMock()) { await fs.copyFile(arquivos[0], out); return out; }
  await run(await ferramenta("montagem"), [...(mudo ? ["--mudo"] : []), out, ...arquivos], { maxBuffer: 1 << 20 });
  if (!(await mp4Valido(out))) throw new Error("montagem gerou arquivo inválido");
  return out;
}
