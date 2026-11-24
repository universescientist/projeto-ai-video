// Gravei — servidor web local (sem dependências além do motor).
// Uso: npm start  ->  http://localhost:3000
import "dotenv/config";
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, DADOS, VIDEO, IMAGEM, comModo } from "./motor/core.mjs";
import { VOZES, LIMITES, estimar, verificarRiscos } from "./motor/plano.mjs";
import { DINAMICAS } from "./motor/dinamicas.mjs";
import { gerarProjeto, lerProjeto, listarProjetos, pastaProjeto } from "./motor/projeto.mjs";
import { saldo, definirSaldo, lerCarteira } from "./motor/carteira.mjs";
import { lerHistorico, registrar } from "./motor/historico.mjs";
import { gerarLab, validarLab, estimarLab, LAB_LIMITES, LAB_REALISMO } from "./motor/lab.mjs";
import { listarBibliotecas, estadoBiblioteca, lerCatalogo, catalogar, catalogacaoAtual, BIBLIOTECAS } from "./motor/biblioteca.mjs";
import { planejar, executar, lerPipeline, listarPipelines, emExecucao, GERADORES, PIPELINES } from "./motor/pipeline.mjs";
import { registrarHookUGC, configurarProdutoUGC, iniciarEtapa2UGC, ugcExecutando } from "./motor/ugc.mjs";
import { debitar } from "./motor/carteira.mjs";

const PORTA = Number(process.env.PORTA || 3000);
const PUBLIC = path.join(ROOT, "public");
const UPLOADS = path.join(DADOS, "uploads");
await fsp.mkdir(UPLOADS, { recursive: true });
const rodando = new Map(); // id -> Promise
const recentes = new Map(); // impressão digital do formulário -> { id, quando } (evita gerar 2x sem querer)

const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };
async function corpo(req, limite = 80 * 1024 * 1024) {
  const partes = []; let n = 0;
  for await (const p of req) { n += p.length; if (n > limite) throw Object.assign(new Error("arquivo grande demais"), { code: 413 }); partes.push(p); }
  return partes.length ? JSON.parse(Buffer.concat(partes).toString("utf8")) : {};
}

// Envia arquivo com suporte a Range (necessário para o player de vídeo avançar/voltar).
async function enviarArquivo(req, res, file) {
  let st; try { st = await fsp.stat(file); } catch { return json(res, 404, { erro: "não encontrado" }); }
  if (!st.isFile()) return json(res, 404, { erro: "não encontrado" });
  const tipo = TIPOS[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const ini = range[1] ? Number(range[1]) : 0, fim = range[2] ? Number(range[2]) : st.size - 1;
    res.writeHead(206, { "Content-Type": tipo, "Content-Range": `bytes ${ini}-${fim}/${st.size}`, "Accept-Ranges": "bytes", "Content-Length": fim - ini + 1 });
    return fs.createReadStream(file, { start: ini, end: fim }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": tipo, "Content-Length": st.size, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}
const dentro = (base, rel) => { const f = path.resolve(base, rel); return f.startsWith(base + path.sep) ? f : null; };

// Os uploads chegam como nome de arquivo; o motor recebe o caminho completo.
const resolverUpload = n => n ? path.join(UPLOADS, path.basename(n)) : null;
function resolverForm(form) {
  const f = structuredClone(form);
  if (f.pessoa) f.pessoa.foto = resolverUpload(f.pessoa.foto);
  f.produtos = (f.produtos || []).map(resolverUpload);
  f.videoRef = resolverUpload(f.videoRef);
  f.cenas = (f.cenas || []).map(c => ({ ...c, fotoInicial: resolverUpload(c.fotoInicial), videoRef: resolverUpload(c.videoRef), meuVideo: resolverUpload(c.meuVideo) }));
  return f;
}
const slug = t => (t || "video").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "video";

function iniciar(id, form, refazer = [], mock = false, motivo = "gerar") {
  if (rodando.has(id)) throw Object.assign(new Error("este vídeo já está sendo gerado"), { code: 409 });
  const p = comModo(mock, () => gerarProjeto({ id, form: resolverForm(form), refazer, mock, motivo }))
    .catch(e => console.error(`[${id}]`, e.message))
    .finally(() => rodando.delete(id));
  rodando.set(id, p);
}

// Laboratório: vídeo(s) de referência + instrução livre.
const resolverLab = lab => ({ ...lab, videos: (lab.videos || []).map(resolverUpload), imagens: (lab.imagens || []).map(resolverUpload) });
function iniciarLab(id, lab, mock = false, motivo = "gerar") {
  if (rodando.has(id)) throw Object.assign(new Error("este vídeo já está sendo gerado"), { code: 409 });
  const p = comModo(mock, () => gerarLab({ id, lab: resolverLab(lab), mock, motivo }))
    .catch(e => console.error(`[${id}]`, e.message))
    .finally(() => rodando.delete(id));
  rodando.set(id, p);
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = decodeURIComponent(url.pathname);

    // ---------- API ----------
    if (p === "/api/config") return json(res, 200, {
      modelo: VIDEO.nome, qualidades: VIDEO.qualidades, padrao: VIDEO.padrao, imagem: { usdPessoa: IMAGEM.usdPessoa, usdQuadro: IMAGEM.usdQuadro },
      vozes: Object.keys(VOZES), dinamicas: Object.fromEntries(Object.entries(DINAMICAS).map(([k, v]) => [k, v.descricao])), limites: LIMITES,
      lab: { limites: LAB_LIMITES, realismo: LAB_REALISMO },
      pipeline: { geradores: Object.fromEntries(Object.entries(GERADORES).map(([k, g]) => [k, { nome: g.nome, minSeg: g.minSeg, maxSeg: g.maxSeg, qualidades: Object.keys(g.precos) }])) } });

    // ---------- Biblioteca de referências ----------
    if (p === "/api/bibliotecas") {
      const nomes = await listarBibliotecas();
      return json(res, 200, { bibliotecas: await Promise.all(nomes.map(estadoBiblioteca)), tarefa: catalogacaoAtual() });
    }
    let mb = p.match(/^\/api\/bibliotecas\/([\w-]+)\/(catalogo|catalogar)$/);
    if (mb && mb[2] === "catalogo") return json(res, 200, await lerCatalogo(mb[1]));
    if (mb && mb[2] === "catalogar" && req.method === "POST") {
      const { forcar, mock } = await corpo(req);
      const est = await estadoBiblioteca(mb[1]), s = await saldo();
      if (!mock && s.valor != null && est.custoEstimado > s.valor) return json(res, 402, { erro: "Saldo insuficiente para catalogar." });
      comModo(!!mock, () => catalogar(mb[1], { forcar: !!forcar, mock: !!mock }))
        .then(t => t.custo > 0 && !mock ? debitar(t.custo, `Catálogo da biblioteca ${mb[1]}`).then(() => registrar({ tipo: "video", id: "biblioteca-" + mb[1], titulo: `Catálogo: ${mb[1]}`, motivo: "catalogar", custo: +t.custo.toFixed(4), status: t.falhas.length ? "parcial" : "pronto", teste: false, pipeline: true })) : null)
        .catch(e => console.error("[catalogo]", e.message));
      return json(res, 200, { ok: true });
    }

    // ---------- Pipeline UGC: Hook aprovado + demonstração dinâmica ----------
    if (p === "/api/ugc/hook" && req.method === "POST") {
      return json(res, 200, await registrarHookUGC());
    }
    let mu = p.match(/^\/api\/ugc\/([\w-]+)\/(produto|cena2)$/);
    if (mu && req.method === "POST") {
      const st = await lerPipeline(mu[1]);
      if (!st || st.tipo !== "ugc") return json(res, 404, { erro: "pipeline UGC não encontrado" });
      if (mu[2] === "produto") {
        return json(res, 200, await configurarProdutoUGC(mu[1], await corpo(req)));
      }
      const { mock = false } = await corpo(req);
      if (ugcExecutando.has(mu[1]) || st.status === "gerando") return json(res, 409, { erro: "a etapa 2 já está gerando" });
      if (st.cenas?.[1]?.status === "pronta") return json(res, 409, { erro: "a etapa 2 já está pronta; não será cobrada novamente" });
      const custo = st.estimativa?.demonstracao || 0;
      const s = await saldo();
      if (!mock && s.valor != null && custo > s.valor)
        return json(res, 402, { erro: "saldo insuficiente para esta demonstração" });
      iniciarEtapa2UGC(mu[1], { mock: !!mock });
      return json(res, 200, { id: mu[1], status: "gerando", mock: !!mock, custoBasePrevisto: custo });
    }

    // ---------- Pipeline universal ----------
    if (p === "/api/pipelines" && req.method === "GET") {
      const lista = await listarPipelines();
      return json(res, 200, lista.map(x => ({ ...x, rodando: emExecucao.has(x.id) || ugcExecutando.has(x.id) })));
    }
    if (p === "/api/pipelines/planejar" && req.method === "POST") {
      const b = await corpo(req);
      if (!String(b.brief || "").trim()) return json(res, 400, { erro: "Escreva o pedido." });
      const id = `pipe-${slug(b.brief).slice(0, 24)}-${Date.now().toString(36)}${b.mock ? "-teste" : ""}`;
      const st = await comModo(!!b.mock, () => planejar({ id, brief: String(b.brief).trim(), biblioteca: b.biblioteca, numCenas: Number(b.numCenas) || 7,
        qualidade: b.qualidade, gerador: b.gerador || "omni-ref", validarIA: b.validarIA !== false, audio: b.audio || "gerado", mock: !!b.mock, correcao: b.correcao || null }));
      return json(res, 200, st);
    }
    let mp = p.match(/^\/api\/pipelines\/([\w-]+)$/);
    if (mp && req.method === "GET") {
      const st = await lerPipeline(mp[1]);
      return st ? json(res, 200, { ...st, rodando: emExecucao.has(mp[1]) || ugcExecutando.has(mp[1]) }) : json(res, 404, { erro: "não encontrado" });
    }
    if (mp && req.method === "DELETE") {
      if (emExecucao.has(mp[1]) || ugcExecutando.has(mp[1])) return json(res, 409, { erro: "espere terminar" });
      await fsp.rm(path.join(PIPELINES, path.basename(mp[1])), { recursive: true, force: true });
      await registrar({ tipo: "apagado", id: mp[1], titulo: "Pipeline" });
      return json(res, 200, { ok: true });
    }
    mp = p.match(/^\/api\/pipelines\/([\w-]+)\/executar$/);
    if (mp && req.method === "POST") {
      const st = await lerPipeline(mp[1]);
      if (!st) return json(res, 404, { erro: "não encontrado" });
      if (st.tipo === "ugc") return json(res, 400, { erro: "para UGC, use a geração da etapa 2" });
      if (!["planejado", "erro", "parcial", "pronto"].includes(st.status)) return json(res, 409, { erro: `pipeline está "${st.status}"` });
      const s = await saldo();
      if (!st.teste && s.valor != null && st.estimativa.total > s.valor) return json(res, 402, { erro: `Saldo insuficiente: custa ${st.estimativa.total} e o saldo é ${s.valor.toFixed(2)}.` });
      executar(mp[1], { mock: !!st.teste });
      return json(res, 200, { ok: true });
    }

    if (p === "/api/lab" && req.method === "POST") {
      const { lab, mock, forcar } = await corpo(req);
      const erros = validarLab(lab);
      if (erros.length) return json(res, 400, { erro: erros.join(" ") });
      const digital = crypto.createHash("sha1").update("lab" + JSON.stringify(lab) + !!mock).digest("hex");
      const rec = recentes.get(digital);
      if (!forcar && rec && Date.now() - rec.quando < 10 * 60 * 1000)
        return json(res, 409, { erro: "Você gerou este mesmo teste há poucos minutos.", duplicado: true, id: rec.id });
      const est = estimarLab(lab), s = await saldo();
      if (!mock && s.valor != null && est.total > s.valor) return json(res, 402, { erro: `Saldo insuficiente: custa ${est.total.toFixed(2)} e o saldo é ${s.valor.toFixed(2)}.` });
      const id = `lab-${slug(lab.titulo || "teste")}-${Date.now().toString(36)}${mock ? "-teste" : ""}`;
      iniciarLab(id, lab, !!mock);
      recentes.set(digital, { id, quando: Date.now() });
      return json(res, 200, { id, estimativa: est });
    }

    if (p === "/api/saldo" && req.method === "GET") return json(res, 200, await saldo());
    if (p === "/api/saldo" && req.method === "POST") {
      const { valor } = await corpo(req);
      if (!(Number(valor) >= 0)) return json(res, 400, { erro: "valor inválido" });
      await definirSaldo(valor); return json(res, 200, await saldo());
    }

    if (p === "/api/upload" && req.method === "POST") {
      const { nome, dados } = await corpo(req);
      const m = String(dados || "").match(/^data:([^;]+);base64,(.+)$/);
      if (!m) return json(res, 400, { erro: "arquivo inválido" });
      const ext = (path.extname(nome || "").toLowerCase() || "." + (m[1].split("/")[1] || "bin")).replace(".jpeg", ".jpg");
      if (![".jpg", ".png", ".webp", ".mp4", ".mov", ".webm"].includes(ext)) return json(res, 400, { erro: "use JPG, PNG, WEBP, MP4, MOV ou WEBM" });
      const arquivo = crypto.randomBytes(8).toString("hex") + ext;
      await fsp.writeFile(path.join(UPLOADS, arquivo), Buffer.from(m[2], "base64"));
      return json(res, 200, { arquivo, url: "/uploads/" + arquivo });
    }

    if (p === "/api/estimar" && req.method === "POST") {
      const { form } = await corpo(req);
      return json(res, 200, { estimativa: estimar(form), riscos: verificarRiscos(form), saldo: await saldo() });
    }

    if (p === "/api/projetos" && req.method === "GET") {
      const lista = await listarProjetos();
      return json(res, 200, lista.map(x => ({ ...x, rodando: rodando.has(x.id) })));
    }
    if (p === "/api/projetos" && req.method === "POST") {
      const { form, mock, forcar } = await corpo(req);
      const digital = crypto.createHash("sha1").update(JSON.stringify(form) + !!mock).digest("hex");
      const rec = recentes.get(digital);
      if (!forcar && rec && Date.now() - rec.quando < 10 * 60 * 1000)
        return json(res, 409, { erro: "Você gerou este mesmo vídeo há poucos minutos.", duplicado: true, id: rec.id });
      const erros = verificarRiscos(form).filter(r => r.nivel === "erro");
      if (erros.length) return json(res, 400, { erro: erros.map(e => e.msg).join(" ") });
      const est = estimar(form), s = await saldo();
      if (!mock && s.valor != null && est.total > s.valor) return json(res, 402, { erro: `Saldo insuficiente: o vídeo custa ${est.total.toFixed(2)} e o saldo é ${s.valor.toFixed(2)}.` });
      const id = `${slug(form.titulo)}-${Date.now().toString(36)}${mock ? "-teste" : ""}`;
      iniciar(id, form, [], !!mock);
      recentes.set(digital, { id, quando: Date.now() });
      return json(res, 200, { id });
    }
    let m = p.match(/^\/api\/projetos\/([\w-]+)$/);
    if (m && req.method === "GET") {
      const pr = await lerProjeto(m[1]);
      return pr ? json(res, 200, { ...pr, rodando: rodando.has(m[1]) }) : json(res, 404, { erro: "não encontrado" });
    }
    if (m && req.method === "DELETE") {
      if (rodando.has(m[1])) return json(res, 409, { erro: "espere terminar de gerar para apagar" });
      const pr = await lerProjeto(m[1]);
      // Garante que o gasto do vídeo fique no histórico antes de apagar (vídeos antigos não tinham registro).
      const hist = await lerHistorico();
      if (pr && !hist.some(e => e.id === m[1]) && pr.custoGerado)
        await registrar({ tipo: "video", id: m[1], titulo: pr.plano?.titulo, motivo: "gerar", custo: pr.custoGerado, status: pr.status, teste: m[1].endsWith("-teste"), quando: pr.criadoEm });
      await registrar({ tipo: "apagado", id: m[1], titulo: pr?.plano?.titulo });
      await fsp.rm(pastaProjeto(m[1]), { recursive: true, force: true });
      return json(res, 200, { ok: true });
    }
    if (p === "/api/historico") {
      // Histórico permanente (não some ao apagar vídeos) + projetos antigos que ainda não estavam nele.
      const eventos = await lerHistorico();
      const registrados = new Set(eventos.map(e => e.id));
      for (const pr of await listarProjetos()) {
        if (registrados.has(pr.id)) continue;
        const full = await lerProjeto(pr.id);
        const hs = full?.historico?.length ? full.historico
          : full?.custoGerado ? [{ quando: full.criadoEm, motivo: "gerar", custo: full.custoGerado, status: full.status, teste: pr.id.endsWith("-teste") }] : [];
        for (const h of hs) eventos.push({ ...h, id: pr.id, titulo: pr.titulo, tipo: "video" });
      }
      for (const h of (await lerCarteira()).historico || []) if (h.tipo === "definido") eventos.push({ quando: h.quando, tipo: "saldo", valor: h.valor });
      eventos.sort((a, b) => b.quando.localeCompare(a.quando));
      const reais = eventos.filter(e => e.tipo === "video" && !e.teste);
      const mes = new Date().toISOString().slice(0, 7);
      return json(res, 200, { eventos, totais: {
        gasto: +reais.reduce((s, e) => s + (e.custo || 0), 0).toFixed(2),
        gastoMes: +reais.filter(e => e.quando.startsWith(mes)).reduce((s, e) => s + (e.custo || 0), 0).toFixed(2),
        videos: new Set(reais.filter(e => e.status === "pronto").map(e => e.id)).size } });
    }
    m = p.match(/^\/api\/projetos\/([\w-]+)\/(refazer|retomar)$/);
    if (m && req.method === "POST") {
      const pr = await lerProjeto(m[1]);
      if (!pr) return json(res, 404, { erro: "não encontrado" });
      const { cenas = [] } = await corpo(req);
      if (pr.tipo === "lab") iniciarLab(m[1], pr.lab, m[1].endsWith("-teste"), m[2]);
      else iniciar(m[1], pr.form, m[2] === "refazer" ? cenas.map(Number) : [], m[1].endsWith("-teste"), m[2]);
      return json(res, 200, { id: m[1] });
    }

    // ---------- Arquivos ----------
    if (p.startsWith("/arquivos/")) {
      const f = dentro(path.join(DADOS, "projetos"), p.slice("/arquivos/".length));
      return f ? enviarArquivo(req, res, f) : json(res, 403, { erro: "proibido" });
    }
    if (p.startsWith("/uploads/")) {
      const f = dentro(UPLOADS, p.slice("/uploads/".length));
      return f ? enviarArquivo(req, res, f) : json(res, 403, { erro: "proibido" });
    }
    if (p.startsWith("/pipelines/")) {
      const f = dentro(PIPELINES, p.slice("/pipelines/".length));
      return f ? enviarArquivo(req, res, f) : json(res, 403, { erro: "proibido" });
    }
    if (p.startsWith("/biblioteca/")) {
      const f = dentro(BIBLIOTECAS, p.slice("/biblioteca/".length));
      return f && /\.(mp4|mov|m4v|webm)$/i.test(f) ? enviarArquivo(req, res, f) : json(res, 403, { erro: "proibido" });
    }
    const f = dentro(PUBLIC, p === "/" ? "index.html" : p.slice(1));
    return f ? enviarArquivo(req, res, f) : json(res, 403, { erro: "proibido" });
  } catch (e) {
    json(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { erro: e.message });
  }
});

servidor.listen(PORTA, () => console.log(`\n  Gravei rodando em http://localhost:${PORTA}\n`));
