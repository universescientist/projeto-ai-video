// Biblioteca de referências: vídeos originais (somente leitura) + catálogo estruturado gerado UMA vez.
//   biblioteca/<nome>/videos/*.mp4     -> originais (nunca são alterados)
//   biblioteca/<nome>/catalogo.json    -> cenas, papéis narrativos, enquadramento, câmera, contexto, falas
// O catálogo usa a IA com visão só para o que código não resolve; duração/resolução vêm de ferramentas locais.
// Cada vídeo tem uma impressão digital (tamanho + data): se não mudou, não é reanalisado.
import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, isMock, setMock, enviarArquivo, infoVideo, proxyVideo, llmJson, erroMsg } from "./core.mjs";

const LIMITE_ANALISE = 12 * 1024 * 1024; // vídeos maiores que isso vão como cópia leve para a IA (limite do provedor: ~20 MB)

export const BIBLIOTECAS = path.join(ROOT, "biblioteca");
export const PAPEIS = ["gancho", "objeto", "pessoa", "celular", "demonstracao", "resultado", "encerramento", "outro"];
const EXT = new Set([".mp4", ".mov", ".m4v", ".webm"]);
// Estimativa de custo de catalogar (Gemini Flash vendo vídeo): ~US$ 0,0004 por segundo de vídeo, com folga.
const USD_POR_SEG_ANALISE = 0.0004;

const pastaBib = nome => path.join(BIBLIOTECAS, path.basename(nome));
// O modo teste usa um catálogo separado, para nunca misturar dados simulados com a análise real.
const arqCatalogo = (nome, teste = false) => path.join(pastaBib(nome), teste ? "catalogo-teste.json" : "catalogo.json");

export async function listarBibliotecas() {
  await fs.mkdir(BIBLIOTECAS, { recursive: true });
  const nomes = [];
  for (const d of await fs.readdir(BIBLIOTECAS, { withFileTypes: true }))
    if (d.isDirectory()) nomes.push(d.name);
  return nomes;
}

export async function lerCatalogo(nome, { teste = false } = {}) {
  try { return JSON.parse(await fs.readFile(arqCatalogo(nome, teste), "utf8")); }
  catch { return { biblioteca: nome, versao: 1, videos: {} }; }
}
async function gravarCatalogo(nome, cat, teste = false) {
  const f = arqCatalogo(nome, teste), tmp = f + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(cat, null, 2)); await fs.rename(tmp, f);
}

// Lista os arquivos da biblioteca com o estado de catalogação de cada um.
export async function estadoBiblioteca(nome, { teste = false } = {}) {
  const dir = path.join(pastaBib(nome), "videos");
  const cat = await lerCatalogo(nome, { teste });
  const videos = [];
  for (const f of (await fs.readdir(dir).catch(() => [])).sort()) {
    if (!EXT.has(path.extname(f).toLowerCase())) continue;
    const st = await fs.stat(path.join(dir, f));
    const digital = `${st.size}-${Math.round(st.mtimeMs)}`;
    const c = cat.videos[f];
    videos.push({ arquivo: f, tamanho: st.size, digital, catalogado: !!c && c.digital === digital && !c.erro,
      duracao: c?.duracao ?? null, cenas: c?.cenas?.length ?? 0, estrutura: c?.estrutura ?? null, erro: c?.erro ?? null });
  }
  const pendentes = videos.filter(v => !v.catalogado);
  return { nome, videos, total: videos.length, catalogados: videos.length - pendentes.length,
    custoEstimado: +(pendentes.length * 40 * USD_POR_SEG_ANALISE + pendentes.length * 0.002).toFixed(3) };
}

const SISTEMA_CATALOGO = `You are a meticulous video analyst building a reusable catalog of reference ad creatives.
Watch the whole video and split it into its real shots/scenes (cut or clear change of action). Return ONLY one JSON object:
{
  "resumo": "1-2 sentences in Portuguese: what the creative is and its narrative arc",
  "estrutura": "short label of the narrative structure, e.g. 'objeto → pessoa → celular → demonstração → resultado → encerramento'",
  "idioma_fala": "language of any speech or narration, or null",
  "cenas": [
    {
      "inicio": seconds (number, from the start of the video),
      "fim": seconds (number),
      "papel": one of ${JSON.stringify(PAPEIS)},
      "descricao": "Portuguese: what is seen and what happens",
      "pessoa": { "presente": true|false, "descricao": "appearance, clothes, age range (Portuguese) or null" },
      "objetos": ["main objects visible"],
      "enquadramento": "close | medio | aberto | detalhe | pov | tela",
      "camera": "selfie | traseira na mao | fixa | movimento",
      "movimento": "camera and subject movement (Portuguese)",
      "ambiente": "location / setting (Portuguese)",
      "luz": "lighting (Portuguese)",
      "tem_tela_de_celular": true|false,
      "texto_na_tela": "visible captions/overlay text or null",
      "fala": "transcript of speech/narration in this scene or null"
    }
  ]
}
Rules: scenes must be in order, non-overlapping, cover the video, timestamps accurate to ~0.5s. Be factual; do not invent.`;

let tarefa = null; // catalogação em andamento (uma por vez)
export const catalogacaoAtual = () => tarefa && { ...tarefa };

// Cataloga os vídeos pendentes (ou todos, se forcar). Roda em segundo plano; acompanhe com catalogacaoAtual().
export async function catalogar(nome, { forcar = false, mock = false } = {}) {
  if (tarefa?.rodando) throw Object.assign(new Error("já existe uma catalogação em andamento"), { code: 409 });
  setMock(mock);
  const est = await estadoBiblioteca(nome, { teste: mock });
  const alvo = est.videos.filter(v => forcar || !v.catalogado);
  tarefa = { biblioteca: nome, rodando: true, teste: mock, total: alvo.length, feitos: 0, falhas: [], custo: 0, atual: null, inicio: new Date().toISOString() };
  const cat = await lerCatalogo(nome, { teste: mock });
  try {
    for (const v of alvo) {
      tarefa.atual = v.arquivo;
      const arquivo = path.join(pastaBib(nome), "videos", v.arquivo);
      try {
        const info = await infoVideo(arquivo);
        let dados;
        if (isMock()) {
          // Modo teste: catálogo sintético (divide em cenas de ~5s), sem IA e sem custo.
          const n = Math.max(1, Math.round(info.duracao / 5));
          dados = { resumo: "(teste) " + v.arquivo, estrutura: "teste", idioma_fala: null,
            cenas: Array.from({ length: n }, (_, i) => ({ inicio: i * info.duracao / n, fim: (i + 1) * info.duracao / n, papel: PAPEIS[i % 7],
              descricao: `cena ${i + 1}`, pessoa: { presente: i % 2 === 1, descricao: null }, objetos: [], enquadramento: "medio", camera: "traseira na mao",
              movimento: "", ambiente: "", luz: "", tem_tela_de_celular: false, texto_na_tela: null, fala: null })) };
        } else {
          // O modelo de análise aceita no máximo ~20 MB por chamada: vídeos grandes vão como cópia leve
          // (biblioteca/<nome>/proxy/), sem alterar o original.
          let paraAnalise = arquivo;
          if (v.tamanho > LIMITE_ANALISE) {
            await fs.mkdir(path.join(pastaBib(nome), "proxy"), { recursive: true });
            paraAnalise = path.join(pastaBib(nome), "proxy", path.basename(v.arquivo, path.extname(v.arquivo)) + ".mp4");
            await proxyVideo(arquivo, paraAnalise);
          }
          const url = await enviarArquivo(paraAnalise);
          const r = await llmJson({ tipo: "video", sistema: SISTEMA_CATALOGO, videos: [url],
            prompt: `Catalog this reference video (file "${v.arquivo}", ${info.duracao.toFixed(1)}s, ${info.largura}x${info.altura}).` });
          tarefa.custo += r.custo; dados = r.json;
        }
        // Validação determinística: limita tempos à duração real, ordena e remove cenas inválidas.
        const cenas = (dados.cenas || []).map(c => ({ ...c,
          inicio: Math.max(0, Math.min(info.duracao, Number(c.inicio) || 0)),
          fim: Math.max(0, Math.min(info.duracao, Number(c.fim) || 0)),
          papel: PAPEIS.includes(c.papel) ? c.papel : "outro" }))
          .filter(c => c.fim - c.inicio >= 0.5).sort((a, b) => a.inicio - b.inicio)
          .map((c, i) => ({ id: i + 1, ...c, duracao: +(c.fim - c.inicio).toFixed(2) }));
        cat.videos[v.arquivo] = { arquivo: v.arquivo, digital: v.digital, duracao: +info.duracao.toFixed(2), largura: info.largura, altura: info.altura,
          resumo: dados.resumo, estrutura: dados.estrutura, idioma_fala: dados.idioma_fala, cenas, catalogadoEm: new Date().toISOString(), teste: isMock() || undefined };
      } catch (e) {
        tarefa.falhas.push(`${v.arquivo}: ${erroMsg(e)}`);
        tarefa.custo += Number(e.custo) || 0;
        cat.videos[v.arquivo] = { ...(cat.videos[v.arquivo] || {}), arquivo: v.arquivo, digital: v.digital, erro: erroMsg(e) };
      }
      tarefa.feitos++;
      await gravarCatalogo(nome, cat, mock);
    }
  } finally {
    tarefa.rodando = false; tarefa.atual = null; tarefa.fim = new Date().toISOString();
  }
  return tarefa;
}

// Versão compacta do catálogo para o planejador (só o necessário, sem repetir a análise).
export function resumoParaPlanejador(cat) {
  return Object.values(cat.videos).filter(v => v.cenas?.length && !v.erro).map(v => ({
    video: v.arquivo, duracao: v.duracao, estrutura: v.estrutura, resumo: v.resumo,
    cenas: v.cenas.map(c => ({ ref: `${v.arquivo}#${c.id}`, t: [+c.inicio.toFixed(1), +c.fim.toFixed(1)], papel: c.papel,
      desc: c.descricao, pessoa: c.pessoa?.presente ? (c.pessoa.descricao || "sim") : "não", enq: c.enquadramento, cam: c.camera,
      amb: c.ambiente, tela_celular: !!c.tem_tela_de_celular, fala: c.fala || undefined }))
  }));
}
export const caminhoVideo = (nome, arquivo) => path.join(pastaBib(nome), "videos", path.basename(arquivo));
