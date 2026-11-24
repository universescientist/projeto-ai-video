// Compara modelos de vídeo usando a MESMA foto inicial e o MESMO prompt de uma cena de projeto já gerada.
//   node comparar.mjs --projeto=cliente-cafe-nublado [--cena=1] --modelos=kling-4,seedance-2.5 [--run]
// Saída: results/comparacao/<projeto>-cena<N>/<modelo>.mp4 (+ -final.mp4 com acabamento)
import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, I2V_MODELS, toUrl, generateVideo, acabamento, exists, usd, errMsg } from "./lib/core.mjs";

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, "").split("="); return [k, v.length ? v.join("=") : true]; }));
const proj = args.projeto, n = Number(args.cena ?? 1);
const modelos = String(args.modelos ?? "").split(",").map(s => s.trim()).filter(Boolean);
if (!proj || !modelos.length) { console.error("Uso: node comparar.mjs --projeto=<id> --modelos=kling-4,seedance-2.5 [--cena=1] [--run]"); process.exit(1); }
for (const m of modelos) if (!I2V_MODELS[m]) { console.error(`modelo "${m}" inválido (use: ${Object.keys(I2V_MODELS).join(", ")})`); process.exit(1); }

const pdir = path.join(ROOT, "results", "projetos", proj);
const st = JSON.parse(await fs.readFile(path.join(pdir, "projeto.json"), "utf8"));
const cena = st.cenas[n - 1], plano = st.plano.scenes[n - 1];
const frame = path.join(pdir, cena.frame);
const outDir = path.join(ROOT, "results", "comparacao", `${proj}-cena${n}`);
await fs.mkdir(outDir, { recursive: true });

const itens = modelos.map(m => {
  const M = I2V_MODELS[m], res = args.resolution && M.usdPerSecond[args.resolution] ? args.resolution : M.defaultResolution;
  return { m, M, res, custo: M.usdPerSecond[res] * plano.duration };
});
console.log(`Foto inicial: ${frame}\nDuração: ${plano.duration}s | mesmo prompt da cena ${n} do projeto ${proj}\n`);
for (const i of itens) console.log(`- ${i.M.nome} ${i.res}: ${usd(i.custo)}${i.M.audio ? "" : "  ⚠ sem áudio (sai mudo)"}`);
const total = itens.reduce((s, i) => s + i.custo, 0);
console.log(`Total: ${usd(total)}`);
if (!args.run) { console.log("\nNada enviado. Para gerar: --run"); process.exit(0); }
if (total > Number(args["max-cost"] ?? 10)) { console.error("Passa do teto (--max-cost)."); process.exit(1); }

const imageUrl = await toUrl(frame);
const estado = path.join(outDir, "estado.json");
let est = {}; try { est = JSON.parse(await fs.readFile(estado, "utf8")); } catch {}
const save = () => fs.writeFile(estado, JSON.stringify(est, null, 2));

await Promise.all(itens.map(async ({ m, M, res }) => {
  const file = path.join(outDir, `${m}.mp4`);
  if (await exists(file)) { console.log(`${M.nome}: já existe`); return; }
  est[m] = est[m] || {};
  const state = { requestId: est[m].requestId, save: async () => { est[m].requestId = state.requestId; await save(); } };
  try {
    console.log(`${M.nome}: gerando...`);
    const t0 = Date.now();
    await generateVideo({ endpoint: M.endpoint, file, state,
      input: M.buildInput({ prompt: cena.videoPrompt, imageUrl, duration: plano.duration, resolution: res }) });
    est[m].segundos = Math.round((Date.now() - t0) / 1000); await save();
    const fin = await acabamento(file).catch(() => null);
    console.log(`${M.nome}: ✓ ${path.basename(fin ?? file)} (${est[m].segundos}s)`);
  } catch (e) { console.error(`${M.nome}: ✗ ${errMsg(e)}`); process.exitCode = 1; }
}));
console.log(`\nPasta: ${outDir}`);
