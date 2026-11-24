// Motor de projetos multi-cena: prompt (+ imagens opcionais) -> vídeo final com várias cenas consistentes.
// É uma função pura de orquestração, pronta para ser chamada por um back-end/front-end:
//   const r = await criarProjeto({ id, prompt, pessoa, produtos, gerar: true, onProgress })
//
// Etapas (cada uma salva em results/projetos/<id>/ e é retomável sem pagar de novo):
//   1. roteiro   -> plano.json (cenas por marcador "Cena N:", pessoa, roupa e voz padrão) — sem IA, grátis
//   2. elenco    -> pessoa.jpg (foto do cliente ou gerada uma vez)
//   3. quadros   -> cena-N-frame.jpg, em sequência: pessoa + produto + cena anterior como referência
//   4. vídeos    -> cena-N.mp4 (em paralelo) + cena-N-final.mp4 (acabamento)
//   5. montagem  -> video-final.mp4
import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, VIDEO, IMAGE, setMock, exists, isUrl, toUrl, generateImage, generateVideo,
  acabamento, montar, isValidMp4, usd, errMsg } from "./core.mjs";
import { planejar, validarPlano } from "./roteiro.mjs";
import { buildFramePrompt, buildVideoPrompt, buildCharacterPrompt, buildRearFramePrompt, buildRearVideoPrompt, DEFAULT_LOCALE } from "../prompts.mjs";

const RES_DIR = path.join(ROOT, "results", "projetos");

export function estimarCusto(plano, { temFotoPessoa, resolution = VIDEO.defaultResolution }) {
  const porSeg = VIDEO.usdPerSecond[resolution];
  const cenas = plano.scenes.map(c => (c.first_frame ? 0 : IMAGE.usdFrame) + c.duration * porSeg);
  const elenco = temFotoPessoa || plano.scenes.every(c => c.camera === "rear") ? 0 : IMAGE.usdCharacter;
  return { total: elenco + cenas.reduce((a, b) => a + b, 0), elenco, cenas,
    duracao: plano.scenes.reduce((s, c) => s + c.duration, 0) };
}

function cenaJob(plano, c, i, extras) {
  return {
    mode: "project", pronoun: plano.pronoun, dynamic: c.dynamic, duration: c.duration,
    scene: c.scene, dialogue: c.dialogue || null, dialogueInScene: !!c.dialogueInScene,
    freeHand: c.free_hand || null, ending: c.ending || null, locale: DEFAULT_LOCALE,
    outfit: plano.outfit && !/reference photo/i.test(plano.outfit) ? plano.outfit : null,
    voice: plano.voice || null, camera: c.camera || "front", ...extras
  };
}

/**
 * @param {object} o
 * @param {string} [o.prompt]          pedido do cliente (português), pode ter "Cena 1: ... Cena 2: ..."
 * @param {object} [o.plano]           plano pronto: { pronoun, person, outfit, voice, scenes:[{scene, dialogue, dynamic, duration, free_hand, ending, same_place_as_previous}] }
 * @param {string} [o.id]              nome do projeto (pasta). Mesmo id = retoma de onde parou.
 * @param {string} [o.pessoa]          caminho/URL da foto da pessoa (opcional)
 * @param {string[]} [o.produtos]      caminhos/URLs de fotos do produto (opcional)
 * @param {boolean} [o.gerar]          false = só planeja e estima custo
 * @param {boolean} [o.mock]           simula tudo sem API e sem custo
 * @param {number} [o.maxCost]         teto em US$ para a geração
 * @param {string} [o.resolution]      360p | 720p | 1080p | 4k
 * @param {string} [o.acabamento]      off | leve | medio
 * @param {number} [o.concorrencia]    vídeos gerados ao mesmo tempo
 * @param {(ev:object)=>void} [o.onProgress]
 */
export async function criarProjeto(o) {
  const {
    prompt, pessoa = null, produtos = [], gerar = false, mock = false, maxCost = 10,
    resolution = VIDEO.defaultResolution, acabamento: nivel = "leve", concorrencia = 3, onProgress = () => {}
  } = o;
  setMock(mock);
  const id = o.id || `proj-${new Date().toISOString().slice(0, 16).replace(/[-T:]/g, "")}`;
  const dir = path.join(RES_DIR, mock ? id + "-mock" : id);
  await fs.mkdir(dir, { recursive: true });
  const statePath = path.join(dir, "projeto.json");
  let st = {};
  try { st = JSON.parse(await fs.readFile(statePath, "utf8")); } catch {}
  // Salvamentos em fila: cenas em paralelo não podem gravar o arquivo ao mesmo tempo.
  let fila = Promise.resolve();
  const save = () => (fila = fila.then(async () => {
    const tmp = statePath + ".tmp"; await fs.writeFile(tmp, JSON.stringify(st, null, 2)); await fs.rename(tmp, statePath);
  }));
  const log = (etapa, msg, extra = {}) => onProgress({ projeto: id, etapa, msg, ...extra });

  for (const f of [pessoa, ...produtos].filter(f => f && !isUrl(f)))
    if (!(await exists(f))) throw new Error(`imagem não encontrada: ${f}`);

  // 1. Roteiro
  const chave = o.plano ? JSON.stringify(o.plano) : prompt;
  if ((!st.plano || st.chave !== chave) && !gerar) {
    // Só visualização: calcula o plano novo sem tocar em nada salvo.
    const plano = o.plano ? validarPlano(structuredClone(o.plano)) : planejar({ prompt }).plano;
    const est = estimarCusto(plano, { temFotoPessoa: !!pessoa, resolution });
    log("roteiro", `${plano.scenes.length} cena(s), ${est.duracao}s no total, custo estimado ${usd(est.total)} (plano novo; nada foi alterado)`, { plano, estimativa: est });
    return { id, dir, plano, estimativa: est, gerado: false };
  }
  if (!st.plano || st.chave !== chave) {
    log("roteiro", "dividindo o pedido em cenas...");
    // Plano pronto (front-end/operador) ou divisão automática do prompt por "Cena N:".
    const plano = o.plano ? validarPlano(structuredClone(o.plano)) : planejar({ prompt }).plano;
    // Plano alterado: mantém as cenas idênticas às anteriores e apaga só os arquivos das que mudaram.
    const antigas = st.plano?.scenes || [], cenasAntigas = st.cenas || [];
    const cenas = [];
    for (const [i, c] of plano.scenes.entries()) {
      if (antigas[i] && JSON.stringify(antigas[i]) === JSON.stringify(c) && cenasAntigas[i]) { cenas.push(cenasAntigas[i]); continue; }
      for (const f of await fs.readdir(dir)) if (f.startsWith(`cena-${i + 1}-`) || f === `cena-${i + 1}.mp4`) await fs.rm(path.join(dir, f));
      cenas.push({ n: i + 1 });
    }
    st = { id, chave, prompt, pessoa, produtos, resolution, plano, cenas };
    await save();
  }
  // Refazer cenas escolhidas (ex.: [2, 4]): apaga os arquivos delas e gera de novo.
  for (const n of gerar ? (o.refazer || []) : []) {
    if (!st.cenas?.[n - 1]) continue;
    for (const f of await fs.readdir(dir)) if (f.startsWith(`cena-${n}-`) || f === `cena-${n}.mp4`) await fs.rm(path.join(dir, f));
    st.cenas[n - 1] = { n };
  }
  if (gerar && o.refazer?.length) await save();
  const plano = st.plano;
  const est = estimarCusto(plano, { temFotoPessoa: !!pessoa, resolution });
  // Custo do que ainda falta (cenas já prontas não são cobradas de novo; refazer = cenas pedidas).
  const refazer = new Set(o.refazer || []);
  est.falta = +plano.scenes.reduce((t, c, i) => t + (st.cenas?.[i]?.final && !refazer.has(i + 1) ? 0 : est.cenas[i]), 0).toFixed(2);
  log("roteiro", `${plano.scenes.length} cena(s), ${est.duracao}s no total, custo total ${usd(est.total)}, a gerar agora ${usd(est.falta)}`, { plano, estimativa: est });
  if (!gerar) return { id, dir, plano, estimativa: est, gerado: false };
  if (!mock && est.falta > maxCost) throw new Error(`Custo a gerar ${usd(est.falta)} passa do teto ${usd(maxCost)}.`);

  // 2. Elenco
  const pessoaFile = path.join(dir, "pessoa.jpg");
  let pessoaSrc = pessoa;
  if (!pessoaSrc) {
    if (!(await exists(pessoaFile))) {
      log("elenco", "gerando a foto de referência da pessoa...");
      await generateImage(IMAGE.t2i, { prompt: buildCharacterPrompt({ description: plano.person, outfit: plano.outfit, pronoun: plano.pronoun }), thinking_level: "high" }, pessoaFile);
    }
    pessoaSrc = pessoaFile;
  }
  const pessoaUrl = await toUrl(pessoaSrc);
  const produtoUrls = await Promise.all(produtos.map(toUrl));

  // 3. Quadros iniciais, em sequência (cada um usa o anterior para manter lugar e luz)
  st.cenas = plano.scenes.map((c, i) => st.cenas?.[i] ?? { n: i + 1 });
  let prevUrl = null;
  for (const [i, c] of plano.scenes.entries()) {
    const s = st.cenas[i];
    const frameFile = path.join(dir, `cena-${i + 1}-frame${c.first_frame ? path.extname(c.first_frame).toLowerCase() : ".jpg"}`);
    const usePrev = c.same_place_as_previous && prevUrl;
    const rear = c.camera === "rear";
    const job = cenaJob(plano, c, i, { productRefs: rear ? 0 : produtoUrls.length, hasPrev: !!usePrev });
    if (!(await exists(frameFile))) {
      if (c.first_frame) {
        // Quadro inicial fornecido pelo cliente: usado exatamente como está.
        log("quadros", `cena ${i + 1}/${plano.scenes.length}: usando a foto enviada como quadro inicial`);
        await fs.copyFile(c.first_frame, frameFile);
      } else if (rear) {
        // Câmera traseira: sem a pessoa; a cena anterior (se houver) mantém luz, clima e hora.
        log("quadros", `cena ${i + 1}/${plano.scenes.length}: gerando o quadro da câmera traseira...`);
        s.framePrompt = c.frame_prompt || buildRearFramePrompt(job);
        if (usePrev) await generateImage(IMAGE.edit, { prompt: s.framePrompt, image_urls: [prevUrl], thinking_level: "high" }, frameFile);
        else await generateImage(IMAGE.t2i, { prompt: s.framePrompt, thinking_level: "high" }, frameFile);
      } else {
        log("quadros", `cena ${i + 1}/${plano.scenes.length}: gerando o quadro inicial...`);
        const image_urls = [pessoaUrl, ...produtoUrls, ...(usePrev ? [prevUrl] : [])];
        s.framePrompt = c.frame_prompt || buildFramePrompt(job);
        await generateImage(IMAGE.edit, { prompt: s.framePrompt, image_urls, thinking_level: "high" }, frameFile);
      }
      s.frame = path.basename(frameFile); await save();
    }
    // Prompt de vídeo escrito à mão no plano tem prioridade sobre o gerado automaticamente.
    s.videoPrompt = c.video_prompt || (rear ? buildRearVideoPrompt(job) : buildVideoPrompt(job));
    prevUrl = await toUrl(frameFile);
    s.frameUrl = prevUrl;
  }
  await save();

  // 4. Vídeos em paralelo
  let next = 0;
  const falhas = [];
  await Promise.all(Array.from({ length: Math.min(concorrencia, plano.scenes.length) }, async () => {
    while (next < plano.scenes.length) {
      const i = next++, c = plano.scenes[i], s = st.cenas[i];
      const file = path.join(dir, `cena-${i + 1}.mp4`);
      try {
        if (!(await exists(file)) || !(await isValidMp4(file))) {
          log("videos", `cena ${i + 1}/${plano.scenes.length}: gerando vídeo ${resolution} ${c.duration}s...`);
          const state = { requestId: s.requestId, save: async () => { s.requestId = state.requestId; await save(); } };
          await generateVideo({ endpoint: VIDEO.i2v, file, state,
            input: { prompt: s.videoPrompt, image_url: s.frameUrl, duration: c.duration, resolution, aspect_ratio: "9:16" } });
          s.video = path.basename(file); await save();
        }
        const fin = await acabamento(file, nivel).catch(e => { log("videos", `cena ${i + 1}: acabamento falhou (${errMsg(e)}), usando original`); return null; });
        s.final = path.basename(fin ?? file); delete s.erro; await save();
        log("videos", `cena ${i + 1}/${plano.scenes.length}: pronta`);
      } catch (e) { falhas.push(`cena ${i + 1}: ${errMsg(e)}`); s.erro = errMsg(e); await save(); }
    }
  }));
  if (falhas.length) throw new Error("Falharam:\n- " + falhas.join("\n- ") + "\nRode de novo com o mesmo id para retomar só o que falta.");

  // 5. Montagem
  const finalFile = path.join(dir, "video-final.mp4");
  log("montagem", "juntando as cenas...");
  await montar(st.cenas.map(s => path.join(dir, s.final)), finalFile);
  st.final = path.basename(finalFile);
  st.custoEstimado = +est.total.toFixed(3);
  await save();
  log("pronto", `vídeo final: ${finalFile}`);
  return { id, dir, plano, estimativa: est, gerado: true, arquivo: finalFile, custoEstimado: st.custoEstimado };
}
