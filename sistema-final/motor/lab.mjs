// Laboratório: chamada direta ao Omni Flash com vídeo(s) de referência + instrução livre do usuário.
// Sem roteiro, sem foto inicial e (por padrão) sem as camadas automáticas: serve para testar instruções.
//   modo "imagem"     -> image-to-video: 1 imagem + prompt -> vídeo novo
//   modo "referencia" -> reference-to-video: até 3 vídeos (≤15s) + até 10 imagens + instrução -> vídeo novo
//   modo "continuar"  -> extend: 1 vídeo + instrução -> continuação de 3 a 10s
//   modo "editar"     -> edit: 1 vídeo (até 15s) + instrução -> o mesmo vídeo editado (ex.: trocar o fundo)
import fs from "node:fs/promises";
import path from "node:path";
import { VIDEO, setMock, enviarArquivo, gerarVideo, acabamento, infoVideo, cortarVideo, erroMsg } from "./core.mjs";

// Duração efetiva do vídeo a editar: o vídeo inteiro ou só os primeiros `corte` segundos.
const durEdicao = lab => {
  const original = Number(lab.duracoes?.[0]) || 0, corte = Number(lab.corte) || 0;
  return corte > 0 && (!original || corte < original) ? corte : original;
};
import { debitar } from "./carteira.mjs";
import { registrar } from "./historico.mjs";
import { pastaProjeto, lerProjeto } from "./projeto.mjs";

export const LAB_LIMITES = { maxVideos: 3, maxImagens: 10, maxRefSeg: 15, maxEditSeg: 15, imagem: [3, 15], referencia: [3, 15], continuar: [3, 10] };

// Camada opcional de realismo (curta, para não abafar a instrução do usuário).
export const LAB_REALISMO = "Style: a real, unplanned smartphone recording, handheld (not a gimbal), natural light, lifelike skin with no beauty filter, deep focus with no cinematic bokeh, natural ambient sound recorded by the phone microphone, no music. If anyone speaks, it is natural Brazilian Portuguese with a native accent and lips matching every syllable.";

export function montarPromptLab(lab) {
  const instr = String(lab.instrucao || "").trim();
  return lab.realismo ? `${instr}\n\n${LAB_REALISMO}` : instr;
}

export function estimarLab(lab) {
  const q = VIDEO.qualidades[lab.qualidade] ? lab.qualidade : VIDEO.padrao;
  let dur;
  if (lab.modo === "editar") dur = Math.ceil(durEdicao(lab)) || LAB_LIMITES.maxEditSeg; // o vídeo editado tem a duração do vídeo enviado
  else {
    const [min, max] = LAB_LIMITES[lab.modo === "continuar" ? "continuar" : "referencia"];
    dur = Math.min(max, Math.max(min, Math.round(Number(lab.duracao) || 8)));
  }
  const total = +(dur * VIDEO.qualidades[q].usdPorSeg).toFixed(2);
  return { qualidade: q, duracao: dur, porSeg: VIDEO.qualidades[q].usdPorSeg, total, maximo: +(total * 1.1).toFixed(2), cenas: [{ tipo: "lab", duracao: dur, total }] };
}

export function validarLab(lab) {
  const erros = [];
  const vids = lab.videos || [], imgs = lab.imagens || [];
  if (!String(lab.instrucao || "").trim()) erros.push("Escreva a instrução.");
  if (lab.modo === "imagem") {
    if (imgs.length !== 1 || vids.length) erros.push("No modo 'Imagem para vídeo', envie exatamente uma imagem e nenhum vídeo.");
    if (!Number.isInteger(Number(lab.duracao)) || Number(lab.duracao) < LAB_LIMITES.imagem[0] || Number(lab.duracao) > LAB_LIMITES.imagem[1]) erros.push("A duração deve ficar entre 3 e 15 segundos.");
    if (!VIDEO.qualidades[lab.qualidade]) erros.push("Qualidade de vídeo inválida.");
    if (!["9:16", "16:9"].includes(lab.formato)) erros.push("Formato de vídeo inválido.");
  } else if (lab.modo === "continuar") {
    if (vids.length !== 1) erros.push("No modo 'Continuar', envie exatamente 1 vídeo.");
  } else if (lab.modo === "editar") {
    if (vids.length !== 1) erros.push("No modo 'Editar', envie exatamente 1 vídeo.");
    if (durEdicao(lab) > LAB_LIMITES.maxEditSeg) erros.push(`O vídeo para editar deve ter até ${LAB_LIMITES.maxEditSeg}s (use "Usar do vídeo" para cortar).`);
  } else {
    if (!vids.length && !imgs.length) erros.push("Envie pelo menos um vídeo (ou imagem) de referência.");
    if (vids.length > LAB_LIMITES.maxVideos) erros.push(`No máximo ${LAB_LIMITES.maxVideos} vídeos de referência.`);
    if (imgs.length > LAB_LIMITES.maxImagens) erros.push(`No máximo ${LAB_LIMITES.maxImagens} imagens de referência.`);
    if ((lab.duracoes || []).some(d => d > LAB_LIMITES.maxRefSeg)) erros.push(`Cada vídeo de referência deve ter até ${LAB_LIMITES.maxRefSeg}s.`);
  }
  return erros;
}

export async function gerarLab({ id, lab, mock = false, motivo = "gerar" }) {
  setMock(mock);
  const dir = pastaProjeto(id);
  await fs.mkdir(dir, { recursive: true });
  const arq = path.join(dir, "projeto.json");
  const anterior = await lerProjeto(id);
  const est = estimarLab(lab), prompt = montarPromptLab(lab);
  let st = { ...(anterior || {}), id, tipo: "lab", lab, form: null, criadoEm: anterior?.criadoEm || new Date().toISOString(),
    plano: { titulo: String(lab.titulo || "").trim() || "Teste do laboratório", qualidade: est.qualidade, scenes: [{ source: "lab" }] },
    estimativa: est, status: "gerando", erro: null, final: null, etapa: "videos", cenas: [{ n: 1, videoPrompt: prompt }] };
  let fila = Promise.resolve();
  const salvar = () => (fila = fila.then(async () => { const t = arq + ".tmp"; await fs.writeFile(t, JSON.stringify(st, null, 2)); await fs.rename(t, arq); }));
  const log = async msg => { st.log = [...(st.log || []).slice(-60), { quando: new Date().toISOString(), etapa: st.etapa, msg }]; await salvar(); };
  let custo = 0;
  try {
    await log(lab.modo === "imagem" ? "Enviando a imagem inicial..." : lab.modo === "continuar" ? "Enviando o vídeo para continuar..." : lab.modo === "editar" ? "Enviando o vídeo para editar..." : "Enviando as referências...");
    let fontes = lab.videos || [];
    // Editar com corte: envia só os primeiros N segundos (o resultado e o custo seguem essa duração).
    if (lab.modo === "editar" && fontes[0] && durEdicao(lab) < (Number(lab.duracoes?.[0]) || Infinity)) {
      await log(`Cortando o vídeo para ${durEdicao(lab)}s...`);
      fontes = [await cortarVideo(fontes[0], path.join(dir, "entrada-cortada.mp4"), durEdicao(lab))];
    }
    const vids = await Promise.all(fontes.map(enviarArquivo));
    const imgs = await Promise.all((lab.imagens || []).map(enviarArquivo));
    const file = path.join(dir, "cena-1.mp4");
    let endpoint, input;
    if (lab.modo === "continuar") {
      endpoint = VIDEO.extend;
      input = { prompt, video_url: vids[0], duration: est.duracao, resolution: est.qualidade };
    } else if (lab.modo === "editar") {
      endpoint = VIDEO.edit;
      input = { prompt, video_url: vids[0], resolution: est.qualidade };
    } else if (lab.modo === "imagem") {
      endpoint = VIDEO.i2v;
      input = { prompt, image_url: imgs[0], aspect_ratio: lab.formato, resolution: est.qualidade, duration: est.duracao };
    } else {
      endpoint = VIDEO.r2v;
      input = { prompt, ...(imgs.length ? { image_urls: imgs } : {}), ...(vids.length ? { reference_video_urls: vids } : {}),
        aspect_ratio: lab.formato === "16:9" ? "16:9" : "9:16", resolution: est.qualidade, duration: est.duracao };
    }
    st.cenas[0].endpoint = endpoint;
    st.cenas[0].entrada = { ...input, prompt: undefined };
    await log(`Gerando (${est.qualidade}, ${est.duracao}s)...`);
    const estado = { requestId: null, salvar: async () => { st.cenas[0].requestId = estado.requestId; await salvar(); } };
    await gerarVideo({ endpoint, input, file, estado });
    if (!mock) {
      // Edição: cobra a duração real do vídeo devolvido (medida no arquivo).
      const dur = lab.modo === "editar" ? (await infoVideo(file).catch(() => null))?.duracao || est.duracao : est.duracao;
      custo = dur * est.porSeg;
    }
    const fin = lab.acabamento && lab.acabamento !== "off" ? await acabamento(file, lab.acabamento).catch(() => null) : null;
    st.cenas[0].final = path.basename(fin ?? file);
    await fs.copyFile(fin ?? file, path.join(dir, "video-final.mp4"));
    st.final = "video-final.mp4"; st.status = "pronto"; st.etapa = "pronto";
    await log("Vídeo pronto!");
  } catch (e) {
    st.status = "erro"; st.erro = erroMsg(e); st.cenas[0].erro = st.erro;
    await log(st.erro);
  } finally {
    if (custo > 0) await debitar(custo, `${st.plano.titulo} (${id})`);
    st.custoGerado = +((st.custoGerado || 0) + custo).toFixed(4);
    const evento = { motivo, cenas: null, custo: +custo.toFixed(4), status: st.status, teste: mock, erro: st.erro || null, lab: true };
    st.historico = [...(st.historico || []), { quando: new Date().toISOString(), ...evento }];
    await registrar({ tipo: "video", id, titulo: st.plano.titulo, ...evento });
    await salvar();
  }
  return st;
}
