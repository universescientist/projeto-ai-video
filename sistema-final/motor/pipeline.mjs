// Pipeline universal: um objetivo em texto -> sequência de cenas -> vídeo final.
//   brief -> PLANEJADOR (IA) -> ELENCO (fotos-âncora) -> recuperação dos trechos (código) -> GERADOR -> VALIDAÇÃO -> MONTAGEM
// Regras: IA só onde código não resolve; nada de prompts fixos por produto; biblioteca nunca é alterada;
// estado persistido em dados/pipelines/<id>/estado.json (retomável sem pagar de novo); retries limitados.
//
// Continuidade: cada cena vem de um criativo diferente da biblioteca. Para manter a MESMA pessoa e o MESMO
// produto, o pipeline cria fotos-âncora uma vez e usa o gerador "referência" (trecho = movimento/enquadramento,
// fotos = identidade). O EDIT puro continua disponível como gerador alternativo.
import fs from "node:fs/promises";
import path from "node:path";
import { DADOS, ROOT, VIDEO, IMAGEM, setMock, isMock, comModo, enviarArquivo, gerarVideo, gerarImagem, cortarVideo, infoVideo, montar, mp4Valido, llmJson, erroMsg } from "./core.mjs";
import { lerCatalogo, resumoParaPlanejador, caminhoVideo, catalogar, PAPEIS } from "./biblioteca.mjs";
import { debitar } from "./carteira.mjs";
import { registrar } from "./historico.mjs";

export const PIPELINES = path.join(DADOS, "pipelines");
const pasta = id => path.join(PIPELINES, path.basename(id));

// ---------- Geradores (troque/adicione aqui sem mexer no motor) ----------
export const GERADORES = {
  "omni-ref": {
    nome: "Gemini Omni Flash 1.2 · Referência (trecho + fotos-âncora)", endpoint: VIDEO.r2v,
    minSeg: 3, maxSeg: 15, usaAncoras: true,         // vídeo de referência até 15s; saída de 3 a 15s
    precos: VIDEO.qualidades,
    entrada: ({ prompt, videoUrl, imagens, resolucao, duracao }) => ({ prompt, reference_video_urls: [videoUrl],
      ...(imagens?.length ? { image_urls: imagens } : {}), aspect_ratio: "9:16", resolution: resolucao,
      duration: Math.max(3, Math.min(15, Math.round(duracao))) })
  },
  "omni-edit": {
    nome: "Gemini Omni Flash 1.2 · EDIT (transforma o trecho)", endpoint: VIDEO.edit,
    minSeg: 2, maxSeg: 15, usaAncoras: false,        // vídeo de entrada de até 15s; mantém o áudio original
    precos: VIDEO.qualidades,
    entrada: ({ prompt, videoUrl, resolucao }) => ({ prompt, video_url: videoUrl, resolution: resolucao })
  }
};
const USD_VALIDACAO_POR_CENA = 0.004;  // estimativa (Gemini Flash vendo ~5-10s de vídeo)
const USD_PLANEJAMENTO = 0.03;         // estimativa (Gemini Pro com o catálogo resumido)
const MAX_TENTATIVAS = 2;              // por cena (1 geração + 1 correção)

// ---------- Estado ----------
export async function lerPipeline(id) {
  try { return JSON.parse(await fs.readFile(path.join(pasta(id), "estado.json"), "utf8")); } catch { return null; }
}
export async function listarPipelines() {
  await fs.mkdir(PIPELINES, { recursive: true });
  const out = [];
  for (const id of await fs.readdir(PIPELINES)) {
    const p = await lerPipeline(id);
    if (p) out.push({ id: p.id, tipo: p.tipo || "universal", brief: p.brief, status: p.status, criadoEm: p.criadoEm, final: p.final, custo: p.custos?.total, estimativa: p.estimativa?.total, cenas: p.cenas?.length, teste: p.teste });
  }
  return out.sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
}
function persistencia(st) {
  let fila = Promise.resolve();
  const arq = path.join(pasta(st.id), "estado.json");
  const salvar = () => (fila = fila.then(async () => { const t = arq + ".tmp"; await fs.writeFile(t, JSON.stringify(st, null, 2)); await fs.rename(t, arq); }));
  const log = async msg => { st.log = [...(st.log || []).slice(-100), { quando: new Date().toISOString(), msg }]; await salvar(); };
  return { salvar, log };
}

// ---------- Planejador ----------
const SISTEMA_PLANEJADOR = (n, min, max) => `You are the creative director and copywriter of an automated engine that makes short vertical social-media video ads.
You receive (1) a brief and (2) a catalog of reference clips from a library of previous ad creatives. Each catalog scene has a "ref" id, a time range "t" in seconds, a narrative role and a description.
For each shot you plan, a reference segment is given to the video model ONLY as guidance for camera framing, camera motion, pacing and type of action. The people, product, setting and screens of the new ad come from your descriptions and from two anchor images created from your descriptions (one of the main person, one of the product). Never copy the people, brand, app or text from the references.

Return ONLY one JSON object:
{
  "titulo": "short title (Portuguese)",
  "produto": { "nome": "...", "marca": "... or null", "descricao_visual": "exact English visual description of the product or offer as it must appear on camera (shape, material, colors, label, packaging). If the brief is about a business (a store, a service), describe the hero item that represents it in the shots (e.g. a branded shopping bag, a storefront) — invent a plausible generic brand name, never a real third-party brand." },
  "personagem": "English description of ONE main person (age range, look, hair, skin tone, clothes) appearing in the person shots",
  "cenario": "English description of the main setting(s) of the ad",
  "estilo": "English: visual style, light, color, camera feel (authentic UGC smartphone look unless the brief says otherwise)",
  "idioma": "language for spoken lines (Brazilian Portuguese if the brief is in Portuguese)",
  "voz": "English description of the main person's voice (gender, age, tone, accent), identical in every shot",
  "estrutura": "Portuguese: the narrative structure chosen and why, one sentence",
  "cenas": [
    {
      "ref": "<an exact ref id from the catalog>",
      "inicio": seconds, "fim": seconds,
      "papel": one of ${JSON.stringify(PAPEIS)},
      "objetivo": "Portuguese: what this shot must achieve in the ad",
      "descricao_cena": "English, concrete: what the NEW shot shows and what happens in it (subject, action, place, product placement), one or two sentences",
      "mostra_pessoa": true|false,
      "mostra_produto": true|false,
      "fala": "the ad copy spoken in this shot, in the target language, short and natural (max ~2.5 words per second of the shot), or null"
    }
  ]
}
Rules:
- Exactly ${n} scenes, in final viewing order, forming a complete UGC ad: hook in the first seconds, context/problem or desire, product/offer shown, benefit/demonstration, result/proof, call to action at the end.
- The spoken copy across the scenes must read as ONE coherent script with a clear call to action.
- Segment length (fim - inicio) between ${min} and ${max} seconds, within the referenced video. Choose segments whose framing and motion match the shot you want (selfie talking, hand showing an object, walking, close-up detail...).
- Only use ref ids that exist in the catalog. No on-screen text or captions.`;

// Plano determinístico para o modo teste (sem IA, sem custo).
function planoTeste(resumo, n, brief) {
  const todas = resumo.flatMap(v => v.cenas.map(c => ({ ...c, video: v.video })));
  const cenas = Array.from({ length: n }, (_, i) => {
    const papel = ["gancho", "pessoa", "objeto", "celular", "demonstracao", "resultado", "encerramento"][i % 7];
    const c = todas.find(x => x.papel === papel && !x.usada) || todas.find(x => !x.usada) || todas[i % todas.length];
    c.usada = true;
    return { ref: c.ref, inicio: c.t[0], fim: c.t[1], papel, objetivo: `(teste) ${papel}`, descricao_cena: `(teste) ${brief}`, mostra_pessoa: i % 2 === 0, mostra_produto: true, fala: i % 2 ? null : "fala de teste" };
  });
  return { titulo: "(teste) " + brief.slice(0, 40), produto: { nome: "produto", marca: null, descricao_visual: "the product" },
    personagem: "a person", cenario: "a setting", estilo: "natural", idioma: "Brazilian Portuguese", voz: "natural voice", estrutura: "teste", cenas };
}

// Valida e corrige o plano com código: refs existentes, tempos dentro do vídeo, duração dentro do limite do gerador.
function normalizarPlano(plano, cat, ger, n) {
  const erros = [];
  const cenas = (plano.cenas || []).slice(0, n).map((c, i) => {
    const [arquivo, idCena] = String(c.ref || "").split("#");
    const v = cat.videos[arquivo];
    if (!v?.cenas?.length) { erros.push(`cena ${i + 1}: referência inexistente "${c.ref}"`); return null; }
    const base = v.cenas.find(x => String(x.id) === String(idCena));
    let ini = Number.isFinite(+c.inicio) ? +c.inicio : base?.inicio ?? 0;
    let fim = Number.isFinite(+c.fim) ? +c.fim : base?.fim ?? ini + ger.minSeg;
    ini = Math.max(0, Math.min(ini, v.duracao - ger.minSeg));
    fim = Math.min(v.duracao, Math.max(fim, ini + ger.minSeg));
    if (fim - ini > ger.maxSeg) fim = ini + ger.maxSeg;
    const desc = String(c.descricao_cena || c.prompt_edicao || "").trim();
    return { n: i + 1, ref: c.ref, video: arquivo, refCena: base ? { id: base.id, descricao: base.descricao, papel: base.papel } : null,
      inicio: +ini.toFixed(2), fim: +fim.toFixed(2), duracao: +(fim - ini).toFixed(2),
      papel: PAPEIS.includes(c.papel) ? c.papel : "outro", objetivo: c.objetivo || "", descricao: desc,
      mostraPessoa: c.mostra_pessoa !== false, mostraProduto: !!c.mostra_produto, fala: c.fala || null };
  }).filter(Boolean);
  if (cenas.length < n) erros.push(`o plano tem ${cenas.length} cenas válidas (esperado ${n})`);
  if (cenas.some(c => !c.descricao)) erros.push("há cena sem descrição");
  return { cenas, erros };
}

// Monta o prompt de cada cena (código): mesmo bloco de continuidade em todas as cenas.
export function promptFinal(c, plano, ger) {
  const fala = c.fala
    ? `The person speaks to the camera in ${plano.idioma || "Brazilian Portuguese"}, natural, casual and lip-synced, saying exactly: "${c.fala}". Voice: ${plano.voz || "natural"}, the same voice in every shot.`
    : "No speech in this shot, only natural ambient sound.";
  if (ger.usaAncoras) {
    const refs = [];
    let imageIndex = 0;
    if (c.mostraPessoa) refs.push(`The person in <IMAGE_REF_${imageIndex++}> is the main character: preserve exactly the same face, hair, skin tone and clothes.`);
    if (c.mostraProduto) refs.push(`The product in <IMAGE_REF_${imageIndex++}> must retain exactly the same shape, packaging, colors and label.`);
    return [
      `Create a NEW realistic vertical smartphone video shot for a UGC ad. Use <VIDEO_REF_0> only as a reference for camera framing, camera motion, pacing and type of action; do NOT copy its people, brand, app screens or text.${refs.length ? " " + refs.join(" ") : ""}`,
      `Shot: ${c.descricao}`,
      `Setting: ${plano.cenario}. Style: ${plano.estilo}.`,
      c.mostraPessoa ? `Main person: ${plano.personagem}.` : null,
      c.mostraProduto ? `Product: ${plano.produto?.descricao_visual || plano.produto?.nome}.` : null,
      fala,
      "Handheld phone camera, natural light, lifelike skin, no captions, no on-screen text, no logos other than the product's own label."
    ].filter(Boolean).join("\n");
  }
  return [
    c.descricao,
    `Continuity for every shot of this ad (keep identical): Product: ${plano.produto?.descricao_visual || plano.produto?.nome}. Main person: ${plano.personagem}. Setting: ${plano.cenario}. Style: ${plano.estilo}.`,
    fala,
    "Keep the original camera motion, framing, timing and body movement of this clip. Replace the original people, brand, app screens and text. No captions, no on-screen text."
  ].join("\n");
}

export function estimar(st) {
  const ger = GERADORES[st.gerador], porSeg = ger.precos[st.qualidade].usdPorSeg;
  const durSaida = c => ger.usaAncoras ? Math.max(3, Math.min(15, Math.round(c.duracao))) : c.duracao;
  const geracao = st.cenas.reduce((s, c) => s + durSaida(c) * porSeg, 0);
  const validacao = st.validarIA ? st.cenas.length * USD_VALIDACAO_POR_CENA : 0;
  const total = geracao + validacao;
  const maximo = total + (st.validarIA ? geracao : 0); // pior caso: toda cena precisa de 1 correção
  return { geracao: +geracao.toFixed(3), validacao: +validacao.toFixed(3), total: +total.toFixed(2), maximo: +maximo.toFixed(2),
    duracao: +st.cenas.reduce((s, c) => s + durSaida(c), 0).toFixed(1), porSeg, planejamentoEstimado: USD_PLANEJAMENTO };
}

// Fotos-âncora (uma vez por pipeline): a pessoa e o produto que aparecem em todas as cenas.
async function criarAncoras(st, plano, dir, log) {
  st.ancoras = st.ancoras || {};
  const fotos = [
    ["pessoa", `A candid, unretouched smartphone photo of ${plano.personagem}, standing relaxed and looking at the camera, waist up, plain neutral background, soft natural daylight, lifelike skin texture with no beauty filter, natural colors.`],
    ["produto", `A realistic product photo of ${plano.produto?.descricao_visual || plano.produto?.nome}, centered and fully visible, upright, on a plain light neutral background, soft natural light, sharp and clean label, no other objects, no text besides the product's own label.`]
  ];
  let custo = 0;
  for (const [tipo, prompt] of fotos) {
    const f = path.join(dir, `ancora-${tipo}.jpg`);
    if (await fs.access(f).then(() => true, () => false)) { st.ancoras[tipo] = path.basename(f); continue; }
    await log(`Criando a foto-âncora: ${tipo}...`);
    if (isMock()) await fs.copyFile(path.join(ROOT, "public", "mock.jpg"), f);
    else { await gerarImagem(IMAGEM.t2i, { prompt }, f); custo += IMAGEM.usdPessoa; }
    st.ancoras[tipo] = path.basename(f);
  }
  return custo;
}

/** Etapa 1 (barata): planeja, cria as fotos-âncora e estima o custo. Nada de geração de vídeo aqui. */
export async function planejar({ id, brief, biblioteca, numCenas = 7, qualidade = "720p", gerador = "omni-ref", validarIA = true, audio = "gerado", mock = false, correcao = null }) {
  setMock(mock);
  const ger = GERADORES[gerador];
  if (!ger) throw new Error(`gerador desconhecido: ${gerador}`);
  if (!ger.precos[qualidade]) throw new Error(`qualidade inválida: ${qualidade}`);
  const n = Math.max(1, Math.min(20, Math.round(numCenas)));
  let cat = await lerCatalogo(biblioteca);
  if (mock && !resumoParaPlanejador(cat).length) {
    // Modo teste sem catálogo real: usa (ou cria) o catálogo simulado, sem IA e sem custo.
    cat = await lerCatalogo(biblioteca, { teste: true });
    if (!resumoParaPlanejador(cat).length) { await catalogar(biblioteca, { mock: true }); cat = await lerCatalogo(biblioteca, { teste: true }); }
  }
  const resumo = resumoParaPlanejador(cat);
  if (!resumo.length) throw new Error("A biblioteca ainda não foi catalogada. Clique em 'Catalogar biblioteca' primeiro.");
  const dir = pasta(id);
  await fs.mkdir(dir, { recursive: true });
  const st = { id, brief, biblioteca, gerador, qualidade, numCenas: n, validarIA, audio, teste: mock, status: "planejando", correcao,
    criadoEm: new Date().toISOString(), custos: { planejamento: 0, ancoras: 0, geracao: 0, validacao: 0, total: 0 } };
  const { salvar, log } = persistencia(st);
  await log("Planejando as cenas e a copy com a IA...");
  let plano, erros = [];
  for (let t = 1; t <= 2; t++) {
    if (mock) plano = planoTeste(resumo, n, brief);
    else {
      const prompt = `BRIEF:\n${brief}\n\nNUMBER OF SCENES: ${n}\n` + (correcao ? `\nLESSONS FROM A PREVIOUS ATTEMPT (apply them):\n${correcao}\n` : "") +
        `\nCATALOG (compact JSON):\n${JSON.stringify(resumo)}` + (erros.length ? `\n\nYour previous plan had problems, fix them: ${erros.join("; ")}` : "");
      const r = await llmJson({ tipo: "texto", sistema: SISTEMA_PLANEJADOR(n, ger.minSeg, ger.maxSeg), prompt, maxTokens: 12000 });
      st.custos.planejamento += r.custo; plano = r.json;
    }
    const norm = normalizarPlano(plano, cat, ger, n);
    erros = norm.erros;
    st.cenas = norm.cenas.map(c => ({ ...c, prompt: promptFinal(c, plano, ger), status: "pendente", tentativas: 0 }));
    if (!erros.length) break;
    await log(`Plano com problemas (${erros.join("; ")}), pedindo correção...`);
  }
  st.plano = { titulo: plano.titulo, produto: plano.produto, personagem: plano.personagem, cenario: plano.cenario, estilo: plano.estilo,
    idioma: plano.idioma, voz: plano.voz, estrutura: plano.estrutura, copy: st.cenas.map(c => c.fala).filter(Boolean) };
  st.avisosPlano = erros;
  if (st.cenas.length && ger.usaAncoras) {
    try { st.custos.ancoras = await criarAncoras(st, plano, dir, log); }
    catch (e) { erros.push("fotos-âncora: " + erroMsg(e)); }
  }
  st.estimativa = estimar(st);
  st.custos.total = +(st.custos.planejamento + st.custos.ancoras).toFixed(4);
  st.status = st.cenas.length ? "planejado" : "erro";
  if (!st.cenas.length) st.erro = "O planejador não produziu cenas válidas: " + erros.join("; ");
  await log(st.cenas.length ? `Plano pronto: ${st.cenas.length} cenas, ${st.estimativa.duracao}s, geração estimada em US$ ${st.estimativa.total}.` : st.erro);
  if (st.custos.total > 0) await debitar(st.custos.total, `Pipeline: planejamento + âncoras (${id})`);
  await registrar({ tipo: "video", id, titulo: "Pipeline: " + (st.plano.titulo || brief.slice(0, 40)), motivo: "planejar", custo: +st.custos.total.toFixed(4), status: st.status, teste: mock, pipeline: true });
  await salvar();
  return st;
}

// ---------- Validação ----------
const SISTEMA_VALIDACAO = `You are a strict QA reviewer for generated ad shots. Watch the clip and compare it with the shot instruction.
Return ONLY JSON: { "ok": true|false, "nota": 0-10, "produto_visivel": true|false|null, "segue_instrucao": true|false, "fala_correta": true|false|null, "problemas": ["short Portuguese descriptions"], "correcao": "short English instruction to fix the problems, or null" }
"ok" is false only for real problems: required product missing or wrong, leftover brand/app/text from another ad, broken anatomy or faces, the spoken line clearly different from the instruction, or the instruction clearly not followed.`;

async function validar(st, c, file) {
  const info = await infoVideo(file);
  const det = { duracao: +info.duracao.toFixed(2), resolucao: `${info.largura}x${info.altura}` };
  const problemas = [];
  const esperado = GERADORES[st.gerador].usaAncoras ? Math.max(3, Math.min(15, Math.round(c.duracao))) : c.duracao;
  if (!isMock() && Math.abs(info.duracao - esperado) > 1.5) problemas.push(`duração ${det.duracao}s diferente do esperado (${esperado}s)`);
  if (!st.validarIA || isMock()) return { ...det, ok: !problemas.length, problemas, nota: null, custo: 0 };
  try {
    const r = await llmJson({ tipo: "video", sistema: SISTEMA_VALIDACAO, videos: [await enviarArquivo(file)],
      prompt: `SHOT INSTRUCTION:\n${c.prompt}\n\nSHOT PURPOSE: ${c.objetivo}` });
    const j = r.json;
    return { ...det, ok: !!j.ok && !problemas.length, nota: j.nota ?? null, produtoVisivel: j.produto_visivel ?? null, falaCorreta: j.fala_correta ?? null,
      problemas: [...problemas, ...(j.problemas || [])], correcao: j.correcao || null, custo: r.custo };
  } catch (e) { return { ...det, ok: !problemas.length, problemas: [...problemas, "validação por IA indisponível: " + erroMsg(e)], nota: null, custo: Number(e.custo) || 0 }; }
}

// ---------- Execução (fila: um pipeline por vez; cenas em paralelo) ----------
let filaExec = Promise.resolve();
export const emExecucao = new Set();

export function executar(id, { mock = false } = {}) {
  if (emExecucao.has(id)) throw Object.assign(new Error("este pipeline já está na fila ou rodando"), { code: 409 });
  emExecucao.add(id);
  filaExec = filaExec.then(() => comModo(mock, () => rodar(id, mock))).catch(e => console.error(`[pipeline ${id}]`, e.message)).finally(() => emExecucao.delete(id));
  return filaExec;
}

async function rodar(id, mock) {
  setMock(mock);
  const st = await lerPipeline(id);
  if (!st) throw new Error("pipeline não encontrado");
  const { salvar, log } = persistencia(st);
  const ger = GERADORES[st.gerador], porSeg = ger.precos[st.qualidade].usdPorSeg, dir = pasta(id);
  let gastoRodada = 0;
  const gastar = (tipo, v) => { if (mock || !v) return; gastoRodada += v; st.custos[tipo] = +((st.custos[tipo] || 0) + v).toFixed(4); st.custos.total = +((st.custos.total || 0) + v).toFixed(4); };
  st.status = "gerando"; st.erro = null; st.falhas = [];
  await log("Iniciando a geração das cenas...");
  try {
    // Fotos-âncora: enviadas uma vez, usadas em todas as cenas.
    const ancoraUrl = {};
    if (ger.usaAncoras) for (const [tipo, arq] of Object.entries(st.ancoras || {})) ancoraUrl[tipo] = await enviarArquivo(path.join(dir, arq));
    let prox = 0;
    await Promise.all(Array.from({ length: Math.min(3, st.cenas.length) }, async () => {
      while (prox < st.cenas.length) {
        const c = st.cenas[prox++];
        if (c.status === "pronta" && await mp4Valido(path.join(dir, c.arquivo || "x"))) continue;
        // Retomada: se havia uma geração em andamento (requestId), repete a mesma tentativa sem pagar de novo.
        c.tentativas = c.requestId ? Math.max(0, (c.tentativas || 1) - 1) : 0;
        try {
          // Recuperação: corta o trecho da referência (a biblioteca original não é alterada).
          const ref = path.join(dir, `cena-${c.n}-ref.mp4`);
          if (!(await mp4Valido(ref))) await cortarVideo(caminhoVideo(st.biblioteca, c.video), ref, c.duracao, c.inicio);
          const refInfo = await infoVideo(ref);
          if (refInfo.duracao > ger.maxSeg + 0.1) throw new Error(`trecho de ${refInfo.duracao.toFixed(1)}s excede o limite do gerador (${ger.maxSeg}s)`);
          const refUrl = await enviarArquivo(ref);
          const imagens = [c.mostraPessoa && ancoraUrl.pessoa, c.mostraProduto && ancoraUrl.produto].filter(Boolean);
          let prompt = c.prompt;
          while (c.tentativas < MAX_TENTATIVAS) {
            c.tentativas++; c.status = "gerando";
            await log(`Cena ${c.n}: gerando (tentativa ${c.tentativas})...`);
            const file = path.join(dir, `cena-${c.n}-v${c.tentativas}.mp4`);
            const estado = { requestId: c.requestId, salvar: async () => { c.requestId = estado.requestId; await salvar(); } };
            await gerarVideo({ endpoint: ger.endpoint, file, estado, input: ger.entrada({ prompt, videoUrl: refUrl, imagens, resolucao: st.qualidade, duracao: c.duracao }) });
            c.requestId = null;
            const durOut = (await infoVideo(file)).duracao || c.duracao;
            gastar("geracao", durOut * porSeg);
            c.status = "validando"; await salvar();
            const v = await validar(st, c, file);
            gastar("validacao", v.custo);
            c.validacao = { ...v, custo: undefined }; c.arquivo = path.basename(file); c.promptUsado = prompt;
            if (v.ok || c.tentativas >= MAX_TENTATIVAS) break;
            await log(`Cena ${c.n}: validação apontou problemas (${v.problemas.join("; ")}). Corrigindo...`);
            prompt = c.prompt + (v.correcao ? `\nFix: ${v.correcao}` : `\nFix these problems: ${v.problemas.join("; ")}`);
          }
          if (!c.arquivo) throw new Error("a cena não gerou arquivo");
          c.status = "pronta"; delete c.erro;
          await log(`Cena ${c.n}: pronta${c.validacao?.ok === false ? " (com avisos)" : ""}.`);
        } catch (e) {
          c.status = "erro"; c.erro = erroMsg(e); st.falhas.push(`Cena ${c.n}: ${c.erro}`);
          await log(`Cena ${c.n}: erro: ${c.erro}`);
        }
        await salvar();
      }
    }));
    const prontas = st.cenas.filter(c => c.status === "pronta");
    if (!prontas.length) throw new Error("nenhuma cena foi gerada");
    await log(`Montando ${prontas.length} cena(s)...`);
    const out = path.join(dir, "video-final.mp4");
    await montar(prontas.map(c => path.join(dir, c.arquivo)), out, { mudo: st.audio === "mudo" });
    st.final = "video-final.mp4";
    const fin = await infoVideo(out);
    const notas = prontas.map(c => c.validacao?.nota).filter(x => x != null);
    st.relatorio = {
      cenasPlanejadas: st.cenas.length, cenasGeradas: prontas.length, duracaoFinal: +fin.duracao.toFixed(2), resolucao: `${fin.largura}x${fin.altura}`,
      custos: st.custos, estimativa: st.estimativa.total,
      continuidade: { notaMedia: notas.length ? +(notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1) : null,
        cenasComAvisos: prontas.filter(c => c.validacao && !c.validacao.ok).map(c => ({ cena: c.n, problemas: c.validacao.problemas })) },
      correcoes: st.cenas.filter(c => c.tentativas > 1).map(c => c.n),
      falhas: st.falhas
    };
    st.status = st.falhas.length ? "parcial" : "pronto";
    await log(st.status === "pronto" ? "Pipeline concluído!" : `Pipeline concluído com ${st.falhas.length} falha(s).`);
  } catch (e) {
    st.status = "erro"; st.erro = erroMsg(e); await log("Erro: " + st.erro);
  } finally {
    if (gastoRodada > 0) await debitar(gastoRodada, `Pipeline (${id})`);
    await registrar({ tipo: "video", id, titulo: "Pipeline: " + (st.plano?.titulo || st.brief.slice(0, 40)), motivo: "gerar", custo: +gastoRodada.toFixed(4), status: st.status, teste: mock, pipeline: true, erro: st.erro || null });
    await salvar();
  }
}
