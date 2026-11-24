// Motor de projetos do Gravei: formulário -> cenas consistentes -> vídeo final.
// Cada etapa é salva em dados/projetos/<id>/ e pode ser retomada sem pagar de novo.
//   1. elenco  -> pessoa.jpg (foto enviada ou gerada uma vez)
//   2. quadros -> cena-N-frame.*, em sequência (pessoa + produto + cena anterior como referência)
//   3. vídeos  -> cena-N.mp4 em paralelo (+ cena-N-final.mp4 com acabamento)
//   4. montagem -> video-final.mp4
import fs from "node:fs/promises";
import path from "node:path";
import { DADOS, VIDEO, IMAGEM, setMock, existe, enviarArquivo, gerarImagem, gerarVideo, acabamento, montar, mp4Valido, infoVideo, erroMsg } from "./core.mjs";
import { montarPlano, estimar, verificarRiscos } from "./plano.mjs";
import { buildFramePrompt, buildVideoPrompt, buildCharacterPrompt, buildRearFramePrompt, buildRearVideoPrompt, buildExtendPrompt, DEFAULT_LOCALE, words } from "./prompts.mjs";
import { debitar } from "./carteira.mjs";
import { registrar } from "./historico.mjs";

export const PROJETOS = path.join(DADOS, "projetos");
export const pastaProjeto = id => path.join(PROJETOS, id);

export async function lerProjeto(id) {
  try { return JSON.parse(await fs.readFile(path.join(pastaProjeto(id), "projeto.json"), "utf8")); } catch { return null; }
}

export async function listarProjetos() {
  await fs.mkdir(PROJETOS, { recursive: true });
  const ids = await fs.readdir(PROJETOS);
  const lista = [];
  for (const id of ids) { const p = await lerProjeto(id); if (p) lista.push(resumo(p)); }
  return lista.sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
}
const resumo = p => ({ id: p.id, titulo: p.plano?.titulo, status: p.status, etapa: p.etapa, criadoEm: p.criadoEm,
  final: p.final, custoGerado: p.custoGerado, estimativa: p.estimativa?.total, cenas: p.cenas?.length });

function jobDaCena(plano, c, extras) {
  return {
    mode: "project", pronoun: plano.pronoun, dynamic: c.dynamic, duration: c.duration,
    scene: c.scene, action: c.action, dialogue: c.dialogue, dialogueInScene: false,
    freeHand: c.free_hand, ending: c.ending, locale: DEFAULT_LOCALE,
    outfit: /reference photo/i.test(plano.outfit) ? null : plano.outfit,
    voice: plano.voice, camera: c.camera, ...extras
  };
}

/**
 * Gera (ou retoma) um projeto.
 * @param {{ id:string, form:object, refazer?:number[], mock?:boolean, onProgress?:(p:object)=>void }} o
 */
export async function gerarProjeto(o) {
  const { id, form, refazer = [], mock = false, motivo = "gerar", onProgress = () => {} } = o;
  setMock(mock);
  const dir = pastaProjeto(id);
  await fs.mkdir(dir, { recursive: true });
  const arq = path.join(dir, "projeto.json");
  let st = (await lerProjeto(id)) || {};

  // Salvamentos em fila (cenas em paralelo não podem gravar ao mesmo tempo).
  let filaSave = Promise.resolve();
  const salvar = () => (filaSave = filaSave.then(async () => {
    const tmp = arq + ".tmp"; await fs.writeFile(tmp, JSON.stringify(st, null, 2)); await fs.rename(tmp, arq);
  }));
  const log = async (etapa, msg) => {
    st.etapa = etapa; st.log = [...(st.log || []).slice(-60), { quando: new Date().toISOString(), etapa, msg }];
    await salvar(); onProgress({ id, etapa, msg });
  };
  let custoRodada = 0;
  // Modo teste não gasta nada: não soma custo nem desconta da carteira.
  const gasto = v => { if (mock) return; custoRodada += v; st.custoGerado = +((st.custoGerado || 0) + v).toFixed(4); };

  // Plano: se o formulário mudou, mantém só as cenas idênticas (as outras são refeitas).
  const plano = montarPlano(form);
  const riscos = verificarRiscos(form);
  if (riscos.some(r => r.nivel === "erro")) throw new Error("O pedido tem erros: " + riscos.filter(r => r.nivel === "erro").map(r => r.msg).join(" "));
  const antigas = st.plano?.scenes || [], cenasAntigas = st.cenas || [];
  const mesmaBase = st.plano && st.plano.pessoaFoto === plano.pessoaFoto && st.plano.person === plano.person && st.plano.outfit === plano.outfit;
  const cenas = [];
  for (const [i, c] of plano.scenes.entries()) {
    const igual = mesmaBase && antigas[i] && JSON.stringify(antigas[i]) === JSON.stringify(c) && plano.qualidade === st.plano.qualidade && !refazer.includes(i + 1);
    if (igual && cenasAntigas[i]) { cenas.push(cenasAntigas[i]); continue; }
    for (const f of await fs.readdir(dir)) if (f.startsWith(`cena-${i + 1}-`) || f === `cena-${i + 1}.mp4`) await fs.rm(path.join(dir, f));
    cenas.push({ n: i + 1 });
  }
  if (!mesmaBase) await fs.rm(path.join(dir, "pessoa.jpg"), { force: true });
  st = { ...st, id, form, plano, riscos, estimativa: estimar(form), cenas, status: "gerando", erro: null,
    criadoEm: st.criadoEm || new Date().toISOString(), final: null };
  await salvar();

  try {
    // 1. Elenco
    const precisaPessoa = plano.scenes.some(c => c.source === "ai" && c.camera === "front" && !c.first_frame);
    let pessoaUrl = null;
    if (plano.pessoaFoto) pessoaUrl = await enviarArquivo(plano.pessoaFoto);
    else if (precisaPessoa) {
      const f = path.join(dir, "pessoa.jpg");
      if (!(await existe(f))) {
        await log("elenco", "Criando a foto de referência da pessoa...");
        await gerarImagem(IMAGEM.t2i, { prompt: buildCharacterPrompt({ description: plano.person, outfit: plano.outfit, pronoun: plano.pronoun }) }, f);
        gasto(IMAGEM.usdPessoa);
      }
      pessoaUrl = await enviarArquivo(f);
    }
    const produtoUrls = await Promise.all(plano.produtos.map(enviarArquivo));

    // 2. Quadros iniciais, em sequência
    let prevUrl = null;
    for (const [i, c] of plano.scenes.entries()) {
      const s = st.cenas[i];
      if (c.source !== "ai") {
        // Vídeo do usuário: não há foto inicial; a cena seguinte não usa "mesmo lugar".
        prevUrl = null;
        if (c.source === "extend") s.videoPrompt = buildExtendPrompt(jobDaCena(plano, c, { productRefs: 0, hasPrev: false }));
        continue;
      }
      const ext = c.first_frame ? path.extname(c.first_frame).toLowerCase() : ".jpg";
      const frameFile = path.join(dir, `cena-${i + 1}-frame${ext}`);
      const rear = c.camera === "rear";
      const usePrev = c.same_place_as_previous && prevUrl;
      const job = jobDaCena(plano, c, { productRefs: rear ? 0 : produtoUrls.length, hasPrev: !!usePrev });
      if (!(await existe(frameFile))) {
        if (c.first_frame) {
          await log("quadros", `Cena ${i + 1}: usando a sua foto como início.`);
          await fs.copyFile(c.first_frame, frameFile);
        } else if (rear) {
          await log("quadros", `Cena ${i + 1}: criando a imagem da câmera traseira...`);
          s.framePrompt = buildRearFramePrompt(job);
          if (usePrev) await gerarImagem(IMAGEM.edit, { prompt: s.framePrompt, image_urls: [prevUrl] }, frameFile);
          else await gerarImagem(IMAGEM.t2i, { prompt: s.framePrompt }, frameFile);
          gasto(IMAGEM.usdQuadro);
        } else {
          await log("quadros", `Cena ${i + 1}: criando a foto inicial...`);
          s.framePrompt = buildFramePrompt(job);
          await gerarImagem(IMAGEM.edit, { prompt: s.framePrompt, image_urls: [pessoaUrl, ...produtoUrls, ...(usePrev ? [prevUrl] : [])].filter(Boolean) }, frameFile);
          gasto(IMAGEM.usdQuadro);
        }
        s.frame = path.basename(frameFile); await salvar();
      }
      prevUrl = await enviarArquivo(frameFile);
      s.frameUrl = prevUrl;
      s.videoPrompt = rear ? buildRearVideoPrompt(job) : buildVideoPrompt(job);
    }
    await salvar();

    // 3. Vídeos em paralelo (até 3 ao mesmo tempo)
    const porSeg = VIDEO.qualidades[plano.qualidade].usdPorSeg;
    let prox = 0;
    const falhas = [];
    await Promise.all(Array.from({ length: Math.min(3, plano.scenes.length) }, async () => {
      while (prox < plano.scenes.length) {
        const i = prox++, c = plano.scenes[i], s = st.cenas[i];
        const file = path.join(dir, `cena-${i + 1}.mp4`);
        try {
          if (c.source === "own") {
            // Vídeo do usuário, usado como está (sem custo).
            const dest = path.join(dir, `cena-${i + 1}-meu${path.extname(c.own_video).toLowerCase()}`);
            if (!(await existe(dest))) await fs.copyFile(c.own_video, dest);
            s.final = path.basename(dest); s.arquivos = [s.final]; delete s.erro; await salvar();
            await log("videos", `Cena ${i + 1}: usando o seu vídeo.`);
            continue;
          }
          if (c.source === "extend") {
            const orig = path.join(dir, `cena-${i + 1}-meu${path.extname(c.own_video).toLowerCase()}`);
            if (!(await existe(orig))) await fs.copyFile(c.own_video, orig);
            if (!(await mp4Valido(file))) {
              await log("videos", `Cena ${i + 1}: a IA está continuando o seu vídeo (+${c.duration}s)...`);
              const estado = { requestId: s.requestId, salvar: async () => { s.requestId = estado.requestId; await salvar(); } };
              await gerarVideo({ endpoint: VIDEO.extend, file, estado,
                input: { prompt: s.videoPrompt, video_url: await enviarArquivo(orig), duration: Math.round(c.duration), resolution: plano.qualidade } });
              gasto(c.duration * porSeg);
            }
            // A API pode devolver só o trecho novo ou o vídeo inteiro: decide pela duração.
            const [a, b] = [await infoVideo(orig), await infoVideo(file)];
            const fin = await acabamento(file, plano.acabamento).catch(() => null);
            const cont = path.basename(fin ?? file);
            s.arquivos = b.duracao >= a.duracao + c.duration * 0.6 ? [cont] : [path.basename(orig), cont];
            s.final = cont; delete s.erro; await salvar();
            await log("videos", `Cena ${i + 1}: pronta.`);
            continue;
          }
          if (!(await mp4Valido(file))) {
            const ref = c.camera === "front" ? (c.video_ref || plano.videoRef) : null;
            await log("videos", `Cena ${i + 1}: gerando o vídeo (${plano.qualidade}, ${c.duration}s)${ref ? " com vídeo de referência" : ""}...`);
            const estado = { requestId: s.requestId, salvar: async () => { s.requestId = estado.requestId; await salvar(); } };
            let endpoint = VIDEO.i2v, input = { prompt: s.videoPrompt, image_url: s.frameUrl, duration: c.duration, resolution: plano.qualidade, aspect_ratio: "9:16" };
            if (ref) {
              // Experimental: vídeo de referência para manter rosto, voz e jeito de falar.
              const w = words(plano.pronoun);
              endpoint = VIDEO.r2v;
              input = { prompt: `Reference image 1 is the exact first frame of this video: start from it. The reference video shows the same person: match ${w.p} face, voice, accent and way of speaking.\n` + s.videoPrompt,
                image_urls: [s.frameUrl, pessoaUrl].filter(Boolean), reference_video_urls: [await enviarArquivo(ref)],
                duration: c.duration, resolution: plano.qualidade, aspect_ratio: "9:16" };
            }
            await gerarVideo({ endpoint, input, file, estado });
            gasto(c.duration * porSeg);
          }
          const fin = await acabamento(file, plano.acabamento).catch(() => null);
          s.final = path.basename(fin ?? file); s.arquivos = [s.final]; delete s.erro; await salvar();
          await log("videos", `Cena ${i + 1}: pronta.`);
        } catch (e) { s.erro = erroMsg(e); falhas.push(`Cena ${i + 1}: ${s.erro}`); await salvar(); }
      }
    }));
    if (falhas.length) throw new Error(falhas.join(" | "));

    // 4. Montagem
    await log("montagem", "Juntando as cenas...");
    const out = path.join(dir, "video-final.mp4");
    await montar(st.cenas.flatMap(s => s.arquivos || [s.final]).map(f => path.join(dir, f)), out);
    st.final = "video-final.mp4"; st.status = "pronto";
    await log("pronto", "Vídeo pronto!");
  } catch (e) {
    st.status = "erro"; st.erro = erroMsg(e);
    await log("erro", st.erro);
  } finally {
    if (custoRodada > 0) await debitar(custoRodada, `${plano.titulo} (${id})`);
    st.ultimaRodada = +custoRodada.toFixed(4);
    const evento = { motivo, cenas: refazer.length ? refazer : null, custo: st.ultimaRodada, status: st.status, teste: mock, erro: st.erro || null };
    st.historico = [...(st.historico || []), { quando: new Date().toISOString(), ...evento }];
    await registrar({ tipo: "video", id, titulo: plano.titulo, ...evento });
    await salvar();
  }
  return st;
}
