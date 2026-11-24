// Gravei — interface. Sem frameworks: estado em `form`, rascunho salvo no navegador.
const $ = s => document.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const usd = n => "US$ " + Number(n || 0).toFixed(2).replace(".", ",");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataHora = iso => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || `Erro ${r.status}`), { status: r.status, dados: j });
  return j;
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3500); }

let config = null;
const TIPO_NOME = { selfie: "Selfie falando", traseira: "Mostrando algo", "meu-video": "Meu vídeo", continuar: "Continuar meu vídeo", lab: "Laboratório" };
const cenaVazia = (tipo = "selfie") => ({ tipo, dinamica: tipo === "traseira" ? "parado" : "andando", lugar: "", acao: "", fala: "", mao: "", final: "",
  duracao: "auto", mesmoLugar: false, fotoInicial: null, videoRef: null, meuVideo: null, meuVideoDuracao: null, fechada: false });
const formVazio = () => ({ titulo: "", qualidade: "1080p", acabamento: "leve", genero: "she", voz: "fem-sp", pessoaModo: "foto",
  pessoa: { foto: null, descricao: "", roupa: "" }, produtos: [], videoRef: null, cenas: [cenaVazia()] });

// ---------------- Rascunho ----------------
const RASCUNHO = "gravei-rascunho-v2";
function carregarRascunho() {
  try {
    const f = JSON.parse(localStorage.getItem(RASCUNHO) || localStorage.getItem("gravei-rascunho"));
    if (!f) return formVazio();
    f.pessoaModo ??= f.pessoa?.foto ? "foto" : "descricao";
    f.cenas = (f.cenas || []).map(c => ({ ...cenaVazia(), ...c, tipo: c.tipo || (c.camera === "traseira" ? "traseira" : "selfie") }));
    return f.cenas.length ? f : formVazio();
  } catch { return formVazio(); }
}
let form = carregarRascunho();
const salvarRascunho = () => { try { localStorage.setItem(RASCUNHO, JSON.stringify(form)); } catch {} };
// O que vai para o servidor: no modo "descrever", a foto (se houver) é ignorada, e vice-versa.
function formParaEnvio() {
  const f = structuredClone(form);
  if (f.pessoaModo === "descricao") f.pessoa.foto = null;
  else f.pessoa.descricao = "";
  f.cenas.forEach(c => delete c.fechada);
  return f;
}

const EXEMPLO = {
  titulo: "Do café à primeira chuva", qualidade: "1080p", acabamento: "leve", genero: "she", voz: "fem-sp", pessoaModo: "descricao",
  pessoa: { foto: null, descricao: "mulher brasileira de 28 anos, cabelo castanho escuro ondulado na altura dos ombros, olhos castanhos, pele natural sem maquiagem", roupa: "camiseta cinza-chumbo de algodão, gola redonda" },
  produtos: [], videoRef: null,
  cenas: [
    { ...cenaVazia(), lugar: "calçada em frente a um café de bairro, tarde nublada, ela andando devagar", acao: "continua andando devagar pela calçada", fala: "Gente, eu saí só pra pegar um café e olha esse tempo... há cinco minutos tava sol.", final: "olha para o céu nublado e dá meio sorriso" },
    { ...cenaVazia(), lugar: "sala de um apartamento comum, paredes claras, sofá simples; a porta de vidro da varanda já está aberta e lá fora cai uma chuva fina", acao: "caminha devagar até a porta aberta da varanda e olha para fora", final: "volta o olhar para a lente com leve surpresa" },
    { ...cenaVazia("traseira"), lugar: "vista da varanda do mesmo apartamento através da rede de proteção: prédios residenciais, telhados, árvores e uma rua, céu cinza escuro; já está chovendo, gotas pingando da rede e o parapeito molhado", acao: "a chuva fica um pouco mais forte", fala: "Olha isso, gente.", mesmoLugar: true },
    { ...cenaVazia(), dinamica: "parado", lugar: "na mesma varanda, com a rede de proteção e a vizinhança atrás dela, chovendo, parapeito molhado", fala: "Fazia muito tempo que não caía uma chuva assim...", final: "olha a chuva por cima do ombro e volta a sorrir para a lente", mesmoLugar: true }
  ]
};

// ---------------- Abas ----------------
const ABAS = ["novo", "meus", "lab", "pipeline", "historico"];
$$(".aba").forEach(b => b.onclick = () => abrirAba(b.dataset.aba));
function abrirAba(nome) {
  if (!ABAS.includes(nome)) nome = "novo";
  $$(".aba").forEach(b => b.classList.toggle("ativa", b.dataset.aba === nome));
  for (const a of ABAS) $(`#aba-${a}`).hidden = a !== nome;
  if (location.hash !== "#" + nome) history.replaceState(null, "", "#" + nome);
  if (nome === "meus") carregarLista().catch(e => toast("Erro ao carregar vídeos: " + e.message));
  if (nome === "historico") carregarHistorico().catch(e => toast("Erro ao carregar histórico: " + e.message));
  if (nome === "lab" && config) desenharLab();
  if (nome === "pipeline" && config) desenharPipeline().catch(e => toast("Erro: " + e.message));
  scrollTo({ top: 0 });
}
window.addEventListener("hashchange", () => abrirAba(location.hash.slice(1)));

// ---------------- Saldo e gasto ----------------
let saldoAtual = null;
async function carregarSaldo() {
  try { saldoAtual = await api("/api/saldo"); } catch { saldoAtual = { fonte: "nenhum", valor: null }; }
  const b = $("#saldo");
  b.classList.remove("baixo", "definir");
  if (saldoAtual.valor == null) { b.textContent = "Definir saldo"; b.classList.add("definir"); b.title = "Informe quanto você tem de crédito na fal.ai para o sistema controlar os gastos"; }
  else {
    b.textContent = `Saldo ${usd(saldoAtual.valor)}`;
    b.title = saldoAtual.fonte === "fal" ? "Saldo real da sua conta fal.ai" : "Saldo controlado pelo Gravei (clique para ajustar)";
    if (saldoAtual.valor < 2) b.classList.add("baixo");
  }
  try { const h = await api("/api/historico"); $("#gastoMes").textContent = `Gasto no mês: ${usd(h.totais.gastoMes)}`; } catch {}
}
async function ajustarSaldo() {
  if (saldoAtual?.fonte === "fal") return alerta("Saldo real", "Este é o saldo real da sua conta na fal.ai. Para colocar créditos, acesse fal.ai → Billing.");
  const v = await perguntar("Quanto você tem de crédito?", "Veja em fal.ai → Billing e digite o valor em dólares. A cada vídeo, o Gravei desconta o custo e mostra quanto sobra.", saldoAtual?.valor ?? "", "Ex.: 25");
  if (v == null || v === "") return false;
  const n = Number(String(v).replace(",", "."));
  if (!(n >= 0)) { await alerta("Valor inválido", "Digite um número, por exemplo 25 ou 12,50."); return false; }
  await api("/api/saldo", { method: "POST", body: { valor: n } });
  await carregarSaldo(); atualizarEstimativa(); toast("Saldo atualizado");
  return true;
}
$("#saldo").onclick = ajustarSaldo;
$("#modoTeste").onchange = () => { $("#faixaTeste").hidden = !$("#modoTeste").checked; atualizarEstimativa(); if (config) labAtualizar(); };

// ---------------- Modal ----------------
function modal(html, botoes) {
  const d = $("#modal");
  $("#modalConteudo").innerHTML = html + `<div class="linha-botoes">${botoes.map((b, i) => `<button value="${i}" class="${b.pri ? "botao-pri" : "botao-sec"}">${esc(b.t)}</button>`).join("")}</div>`;
  d.showModal();
  return new Promise(res => { d.onclose = () => res(d.returnValue); });
}
const alerta = (t, m) => modal(`<h3>${esc(t)}</h3><p>${esc(m)}</p>`, [{ t: "Ok", pri: true }]);
const confirmar = async (t, m, ok = "Confirmar") => (await modal(`<h3>${esc(t)}</h3><p>${m}</p>`, [{ t: "Cancelar" }, { t: ok, pri: true }])) === "1";
async function perguntar(t, m, padrao, ph = "") {
  const r = await modal(`<h3>${esc(t)}</h3><p>${esc(m)}</p><input id="pergunta" inputmode="decimal" value="${esc(padrao)}" placeholder="${esc(ph)}">`, [{ t: "Cancelar" }, { t: "Salvar", pri: true }]);
  return r === "1" ? $("#pergunta").value : null;
}

// ---------------- Uploads ----------------
const lerArquivo = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
async function enviar(file) {
  if (file.size > 60 * 1024 * 1024) throw new Error("Arquivo acima de 60 MB.");
  return api("/api/upload", { method: "POST", body: { nome: file.name, dados: await lerArquivo(file) } });
}
const medirVideo = url => new Promise(res => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => res({ duracao: v.duration, w: v.videoWidth, h: v.videoHeight }); v.onerror = () => res(null); v.src = url; });
const medirImagem = url => new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res(null); i.src = url; });

function desenharUpload(el, arquivo, tipo, aoMudar) {
  const input = el.querySelector("input");
  if (el.dataset.vazio == null) el.dataset.vazio = el.querySelector(".upload-vazio")?.outerHTML || "";
  if (arquivo) {
    const src = "/uploads/" + arquivo;
    el.innerHTML = (tipo === "video" ? `<video src="${src}" muted loop autoplay playsinline></video>` : `<img src="${src}" alt="">`) + `<button class="tirar" title="Remover">✕</button>`;
    el.prepend(input);
    el.querySelector(".tirar").onclick = ev => { ev.stopPropagation(); aoMudar(null); };
  } else { el.innerHTML = el.dataset.vazio; el.prepend(input); }
  el.onclick = () => input.click();
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    el.classList.add("carregando");
    try { const r = await enviar(f); await aoMudar(r.arquivo); toast("Arquivo enviado"); }
    catch (e) { alerta("Não foi possível enviar", e.message); }
    finally { el.classList.remove("carregando"); input.value = ""; }
  };
}

// ---------------- Formulário: pessoa e ajustes ----------------
function ligarSeg(seg, valor, aoMudar) {
  $$("button", seg).forEach(b => {
    b.classList.toggle("on", b.dataset.v === valor);
    b.onclick = ev => { ev.preventDefault(); aoMudar(b.dataset.v); };
  });
}
async function checarFoto() {
  const a = $("#alertaFoto");
  if (!form.pessoa.foto) { a.hidden = true; return; }
  const m = await medirImagem("/uploads/" + form.pessoa.foto);
  a.hidden = !(m && Math.min(m.w, m.h) < 600);
  if (!a.hidden) a.textContent = `⚠ Foto pequena (${m.w}×${m.h}). Use uma foto maior e nítida para o rosto sair fiel.`;
}
function desenharPessoa() {
  const card = $("#pessoaDesc").closest(".cartao");
  card.dataset.pessoa = form.pessoaModo;
  ligarSeg($('[data-campo="pessoaModo"]'), form.pessoaModo, v => { form.pessoaModo = v; desenharPessoa(); mudou(); });
  ligarSeg($('[data-campo="genero"]'), form.genero, v => {
    form.genero = v;
    if (form.voz.startsWith(v === "he" ? "fem" : "masc")) form.voz = (v === "he" ? "masc" : "fem") + form.voz.slice(form.voz.indexOf("-"));
    desenharPessoa(); mudou();
  });
  $("#pessoaDesc").value = form.pessoa.descricao; $("#pessoaDesc").oninput = e => { form.pessoa.descricao = e.target.value; mudou(); };
  $("#pessoaRoupa").value = form.pessoa.roupa; $("#pessoaRoupa").oninput = e => { form.pessoa.roupa = e.target.value; mudou(); };
  $("#voz").value = form.voz; $("#voz").onchange = e => { form.voz = e.target.value; mudou(); };
  desenharUpload($('[data-alvo="pessoaFoto"]'), form.pessoa.foto, "image", a => { form.pessoa.foto = a; desenharPessoa(); mudou(); });
  checarFoto();
  const st = $("#statusPessoa");
  if (form.pessoaModo === "foto") {
    st.className = "status-pessoa" + (form.pessoa.foto ? " ok" : "");
    st.textContent = form.pessoa.foto ? "✓ O vídeo vai usar a pessoa da sua foto." : "Envie a foto. Sem ela, o vídeo não pode ser gerado neste modo.";
  } else {
    st.className = "status-pessoa" + (form.pessoa.descricao.trim() ? " ok" : "");
    st.textContent = form.pessoa.descricao.trim() ? "✓ O sistema vai criar essa pessoa uma vez (≈ US$ 0,06) e usar a mesma em todas as cenas." : "Descreva a aparência da pessoa.";
  }
}
function desenharAjustes() {
  $("#titulo").value = form.titulo; $("#titulo").oninput = e => { form.titulo = e.target.value; mudou(); };
  $("#qualidades").innerHTML = Object.entries(config.qualidades).map(([k, q]) =>
    `<button class="opcao ${form.qualidade === k ? "on" : ""}" data-q="${k}"><b>${k.toUpperCase()}</b><small>${usd(q.usdPorSeg * 8)} a cada 8s</small></button>`).join("");
  $$("#qualidades .opcao").forEach(b => b.onclick = ev => { ev.preventDefault(); form.qualidade = b.dataset.q; desenharAjustes(); mudou(); });
  ligarSeg($('[data-campo="acabamento"]'), form.acabamento, v => { form.acabamento = v; desenharAjustes(); mudou(); });
  desenharUpload($('[data-alvo="videoRef"]'), form.videoRef, "video", a => { form.videoRef = a; desenharAjustes(); mudou(); });
  $("#produtos").innerHTML = form.produtos.map((a, i) => `<div class="upload" data-i="${i}"><img src="/uploads/${a}" alt=""><button class="tirar">✕</button></div>`).join("");
  $$("#produtos .tirar").forEach(b => b.onclick = () => { form.produtos.splice(Number(b.parentElement.dataset.i), 1); desenharAjustes(); mudou(); });
  if (form.produtos.length || form.videoRef) $("#produtos").closest("details").open = true;
}
$("#addProduto").onclick = () => $("#inputProduto").click();
$("#inputProduto").onchange = async e => {
  for (const f of e.target.files) { try { form.produtos.push((await enviar(f)).arquivo); } catch (er) { alerta("Erro", er.message); } }
  e.target.value = ""; desenharAjustes(); mudou();
};

// ---------------- Cenas ----------------
function resumoCena(c) {
  if (c.tipo === "meu-video") return c.meuVideo ? `seu vídeo · ${(c.meuVideoDuracao || 0).toFixed(1)}s` : "envie o vídeo";
  return [TIPO_NOME[c.tipo], c.lugar && c.tipo !== "continuar" ? c.lugar : c.acao, c.fala && `"${c.fala}"`].filter(Boolean).join(" · ");
}
function desenharCenas() {
  const box = $("#cenas"); box.innerHTML = "";
  form.cenas.forEach((c, i) => {
    const el = $("#tpl-cena").content.firstElementChild.cloneNode(true);
    el.dataset.tipo = c.tipo; el.dataset.i = i;
    el.classList.toggle("fechada", !!c.fechada);
    el.querySelector(".cena-titulo").textContent = `Cena ${i + 1}`;
    el.querySelector(".cena-resumo").textContent = resumoCena(c);
    const durSel = el.querySelector('[data-c="duracao"]');
    const [min, max] = c.tipo === "continuar" ? [config.limites.minExt, config.limites.maxExt] : [config.limites.minDur, config.limites.maxDur];
    for (let s = min; s <= max; s++) durSel.insertAdjacentHTML("beforeend", `<option value="${s}">${s}s</option>`);
    $$("[data-c]", el).forEach(inp => {
      const k = inp.dataset.c;
      if (inp.classList.contains("seg") || inp.classList.contains("tipos")) return ligarSeg(inp, c[k], v => {
        c[k] = v;
        if (k === "tipo") { if (v === "traseira") c.dinamica = "parado"; if (v === "continuar" && c.duracao !== "auto" && Number(c.duracao) > config.limites.maxExt) c.duracao = "auto"; }
        desenharCenas(); mudou();
      });
      if (inp.type === "checkbox") { inp.checked = !!c[k]; inp.onchange = () => { c[k] = inp.checked; mudou(); }; if (i === 0) inp.closest("label").style.display = "none"; return; }
      inp.value = c[k] ?? ""; inp.oninput = inp.onchange = () => { c[k] = inp.value; if (k === "fala") contarFala(el, c); el.querySelector(".cena-resumo").textContent = resumoCena(c); mudou(); };
    });
    $$("[data-c-upload]", el).forEach(up => desenharUpload(up, c[up.dataset.cUpload], up.dataset.tipo, async a => {
      c[up.dataset.cUpload] = a;
      if (up.dataset.cUpload === "meuVideo") { const m = a ? await medirVideo("/uploads/" + a) : null; c.meuVideoDuracao = m ? +m.duracao.toFixed(2) : null; }
      desenharCenas(); mudou();
    }));
    const info = el.querySelector("[data-info-video]");
    if (info) info.textContent = c.meuVideo && c.meuVideoDuracao ? `Duração: ${c.meuVideoDuracao.toFixed(1)}s` : "";
    el.querySelector('[data-acao="abrir"]').onclick = () => { c.fechada = !c.fechada; el.classList.toggle("fechada", c.fechada); salvarRascunho(); };
    el.querySelector('[data-acao="remover"]').onclick = async () => {
      if (form.cenas.length === 1) return toast("O vídeo precisa de pelo menos uma cena");
      if ((c.lugar || c.fala || c.meuVideo) && !(await confirmar(`Remover a cena ${i + 1}?`, "O que foi escrito nela será perdido.", "Remover"))) return;
      form.cenas.splice(i, 1); desenharCenas(); mudou();
    };
    el.querySelector('[data-acao="duplicar"]').onclick = () => { form.cenas.splice(i + 1, 0, { ...structuredClone(c), fechada: false }); desenharCenas(); mudou(); };
    el.querySelector('[data-acao="subir"]').onclick = () => { if (i > 0) { [form.cenas[i - 1], form.cenas[i]] = [form.cenas[i], form.cenas[i - 1]]; desenharCenas(); mudou(); } };
    el.querySelector('[data-acao="descer"]').onclick = () => { if (i < form.cenas.length - 1) { [form.cenas[i + 1], form.cenas[i]] = [form.cenas[i], form.cenas[i + 1]]; desenharCenas(); mudou(); } };
    if (c.fotoInicial || c.videoRef) el.querySelector(".avancado").open = true;
    contarFala(el, c);
    box.appendChild(el);
  });
}
function contarFala(el, c) {
  const n = c.fala.trim() ? c.fala.trim().split(/\s+/).length : 0;
  const cont = el.querySelector("[data-cont]");
  cont.textContent = n ? `${n} palavras · ~${(n / 3).toFixed(1)}s` : "";
  cont.classList.toggle("ruim", n > config.limites.maxPalavras);
}
$("#addCena").onclick = () => {
  const ultima = form.cenas.at(-1);
  form.cenas.forEach(c => c.fechada = true);
  form.cenas.push({ ...cenaVazia(), dinamica: ultima?.dinamica || "andando" });
  desenharCenas(); mudou();
  $("#cenas").lastElementChild?.scrollIntoView({ behavior: "smooth", block: "center" });
};
$("#exemplo").onclick = async () => {
  if (form.cenas.some(c => c.lugar || c.fala || c.meuVideo) && !(await confirmar("Carregar o exemplo?", "O formulário atual será substituído.", "Carregar"))) return;
  form = structuredClone(EXEMPLO); desenharTudo(); mudou(); toast("Exemplo carregado: veja como cada cena foi escrita");
};
$("#limpar").onclick = async () => {
  if (!(await confirmar("Começar do zero?", "O formulário será apagado.", "Apagar"))) return;
  form = formVazio(); desenharTudo(); mudou();
};

// ---------------- Resumo, custo e riscos ----------------
let tEstimar = null, ultimo = null;
function mudou() { salvarRascunho(); clearTimeout(tEstimar); tEstimar = setTimeout(atualizarEstimativa, 250); }
async function atualizarEstimativa() {
  let r;
  try { r = await api("/api/estimar", { method: "POST", body: { form: formParaEnvio() } }); }
  catch (e) { $("#estimativa").innerHTML = `<p class="ajuda">${esc(e.message)}</p>`; return; }
  ultimo = r;
  const { estimativa: est, riscos, saldo } = r;
  const teste = $("#modoTeste").checked;
  $$(".cena").forEach(el => {
    const c = est.cenas[Number(el.dataset.i)];
    if (c) el.querySelector(".cena-custo").textContent = c.tipo === "meu-video" ? "grátis" : `${c.duracao}s · ${usd(c.total)}`;
    el.classList.toggle("com-erro", riscos.some(x => x.nivel === "erro" && x.cena === Number(el.dataset.i) + 1));
  });
  $("#resumoPessoa").innerHTML = est.pessoaFonte === "foto" ? "👤 Pessoa: <b>da sua foto</b>" : est.pessoaFonte === "descricao" ? "👤 Pessoa: <b>criada pela descrição</b>" : "👤 Sem pessoa (só vídeos seus / câmera traseira)";
  const depois = saldo.valor != null ? saldo.valor - est.total : null;
  $("#estimativa").innerHTML = `<table>
    ${est.pessoa ? `<tr><td>Criar a pessoa (uma vez)</td><td>${usd(est.pessoa)}</td></tr>` : ""}
    ${est.cenas.map((c, i) => `<tr><td>Cena ${i + 1} · ${esc(TIPO_NOME[c.tipo])} · ${c.duracao}s</td><td>${c.total ? usd(c.total) : "grátis"}</td></tr>`).join("")}
    <tr class="total"><td>Total · ${est.duracao}s · ${est.qualidade.toUpperCase()}</td><td>${teste ? "grátis" : usd(est.total)}</td></tr>
    ${teste ? `<tr class="sub"><td colspan="2">Modo teste: simulação sem custo.</td></tr>` : `<tr class="sub"><td>Pode variar até ~10% (taxas de texto/imagem)</td><td>até ${usd(est.maximo)}</td></tr>`}
    ${!teste && depois != null ? `<tr class="sub"><td>Saldo depois</td><td>${usd(depois)}</td></tr>` : ""}
  </table>`;
  const erros = riscos.filter(x => x.nivel === "erro"), avisos = riscos.filter(x => x.nivel === "aviso");
  $("#riscos").innerHTML = [...erros, ...avisos].map(x => `<div class="risco ${x.nivel}">${x.nivel === "erro" ? "⛔" : "⚠"} ${x.cena ? `<b>Cena ${x.cena}:</b> ` : ""}${esc(x.msg)}${x.dica ? `<span class="dica">${esc(x.dica)}</span>` : ""}</div>`).join("")
    || `<div class="ok-msg">✓ Roteiro sem riscos conhecidos.</div>`;
  const semSaldo = !teste && depois != null && depois < 0;
  const g = $("#gerar");
  g.disabled = enviando || erros.length > 0 || semSaldo;
  g.textContent = enviando ? "Enviando…" : teste ? "▶ Simular (grátis)" : `▶ Gerar vídeo · ${usd(est.total)}`;
  $("#avisoGerar").textContent = erros.length ? "Corrija os itens marcados com ⛔ para gerar." : semSaldo ? "Saldo insuficiente. Ajuste o saldo no topo." : avisos.length ? "Há avisos (⚠). Dá para gerar mesmo assim." : "";
}

let enviando = false;
$("#gerar").onclick = async () => {
  if (!ultimo || enviando) return;
  const teste = $("#modoTeste").checked, est = ultimo.estimativa;
  if (!teste && ultimo.saldo.fonte === "nenhum") {
    const r = await modal(`<h3>Antes: quanto você tem de crédito?</h3><p>Informe o saldo da fal.ai para o Gravei mostrar quanto cada vídeo gasta e quanto sobra.</p>`, [{ t: "Gerar sem controlar" }, { t: "Informar saldo", pri: true }]);
    if (r === "1" && !(await ajustarSaldo())) return;
    if (r === "") return;
  }
  const avisos = ultimo.riscos.filter(r => r.nivel === "aviso").length;
  const ok = await modal(`<h3>${teste ? "Simular este vídeo?" : "Gerar este vídeo?"}</h3>
    <p>${est.cenas.length} cena(s) · ${est.duracao}s · ${est.qualidade.toUpperCase()}</p>
    <p style="font-size:24px;margin:6px 0"><b>${teste ? "Grátis" : usd(est.total)}</b>${teste ? "" : ` <small>(até ${usd(est.maximo)})</small>`}</p>
    ${!teste && ultimo.saldo.valor != null ? `<p class="ajuda">Saldo depois: ${usd(ultimo.saldo.valor - est.total)}</p>` : ""}
    ${avisos ? `<p class="ajuda">⚠ O roteiro tem ${avisos} aviso(s).</p>` : ""}
    <p class="ajuda">Leva de 1 a 5 minutos. Você pode acompanhar em "Meus vídeos".</p>`, [{ t: "Cancelar" }, { t: teste ? "Simular" : "Gerar agora", pri: true }]);
  if (ok !== "1") return;
  await enviarGeracao(false);
};
async function enviarGeracao(forcar) {
  enviando = true; atualizarEstimativa();
  try {
    const { id } = await api("/api/projetos", { method: "POST", body: { form: formParaEnvio(), mock: $("#modoTeste").checked, forcar } });
    toast("Vídeo enviado! Acompanhe aqui.");
    abrirAba("meus"); acompanhar(id);
  } catch (e) {
    if (e.dados?.duplicado) {
      const r = await modal(`<h3>Este vídeo já foi pedido</h3><p>Você gerou exatamente este mesmo vídeo há poucos minutos. Gerar de novo vai cobrar outra vez.</p>`, [{ t: "Ver o vídeo" }, { t: "Gerar outro mesmo assim", pri: true }]);
      if (r === "0") abrirAba("meus");
      if (r === "1") { enviando = false; return enviarGeracao(true); }
    } else alerta("Não foi possível gerar", e.message);
  } finally { enviando = false; atualizarEstimativa(); }
}

// ---------------- Laboratório ----------------
const LAB_RASCUNHO = "gravei-lab";
const labVazio = () => ({ titulo: "", modo: "editar", videos: [], duracoes: [], imagens: [], instrucao: "", realismo: false,
  duracao: 8, qualidade: "1080p", formato: "9:16", acabamento: "off" });
let lab = (() => { try { return { ...labVazio(), ...JSON.parse(localStorage.getItem(LAB_RASCUNHO)) }; } catch { return labVazio(); } })();
const salvarLab = () => { try { localStorage.setItem(LAB_RASCUNHO, JSON.stringify(lab)); } catch {} };
let labEnviando = false;

function labEstimar() {
  const L = config.lab.limites, [min, max] = L[lab.modo === "continuar" ? "continuar" : "referencia"];
  const dur = lab.modo === "editar" ? Math.ceil(labDurEdicao()) : Math.min(max, Math.max(min, Number(lab.duracao) || 8));
  const total = dur * config.qualidades[lab.qualidade].usdPorSeg;
  const erros = [];
  if (!lab.instrucao.trim()) erros.push("Escreva a instrução.");
  if (lab.modo === "editar" && lab.videos.length !== 1) erros.push("Envie o vídeo que você quer editar.");
  if (lab.modo === "editar" && labDurEdicao() > L.maxEditSeg) erros.push(`O vídeo tem ${lab.duracoes[0].toFixed(1)}s e o limite é ${L.maxEditSeg}s. Em "Usar do vídeo", escolha até ${L.maxEditSeg}s.`);
  if (lab.modo === "continuar" && lab.videos.length !== 1) erros.push("Envie exatamente 1 vídeo para continuar.");
  if (lab.modo === "referencia" && !lab.videos.length && !lab.imagens.length) erros.push("Envie pelo menos um vídeo de referência.");
  if (lab.modo === "referencia" && lab.videos.length > L.maxVideos) erros.push(`No máximo ${L.maxVideos} vídeos.`);
  if (lab.modo === "referencia" && lab.duracoes.some(d => d > L.maxRefSeg)) erros.push(`Cada vídeo de referência deve ter até ${L.maxRefSeg}s.`);
  return { dur, total, erros };
}
// Duração usada na edição: o vídeo inteiro ou os primeiros N segundos escolhidos em "Usar do vídeo".
function labDurEdicao() {
  const original = lab.duracoes[0] || 0, corte = Number(lab.corte) || 0;
  return corte > 0 && (!original || corte < original) ? corte : original;
}
function labPrompt() { return lab.instrucao.trim() + (lab.realismo ? "\n\n" + config.lab.realismo : ""); }

function desenharLab() {
  const sec = $("#aba-lab"); sec.dataset.modo = lab.modo;
  const L = config.lab.limites, cont = lab.modo === "continuar", edit = lab.modo === "editar", unico = cont || edit;
  if (unico && lab.videos.length > 1) { lab.videos = lab.videos.slice(0, 1); lab.duracoes = lab.duracoes.slice(0, 1); }
  $("#labInstrucao").placeholder = edit
    ? "Descreva a mudança. Ex.: Troque o fundo por uma praia ensolarada no Brasil, com mar e areia. Mantenha a pessoa, a roupa, os movimentos, a fala e a câmera exatamente iguais."
    : cont ? "Descreva o que acontece depois. Ex.: Ela continua andando e diz: \"E aí, gostaram?\""
    : "Ex.: Use the person and voice from the reference video. She is now walking on a beach in Brazil at sunset and says in Brazilian Portuguese: \"Gente, olha que lugar lindo!\"";
  $("#labTitulo").value = lab.titulo; $("#labTitulo").oninput = e => { lab.titulo = e.target.value; labMudou(); };
  ligarSeg($('[data-lab="modo"]'), lab.modo, v => { lab.modo = v; desenharLab(); labMudou(); });
  ["qualidade", "formato", "acabamento"].forEach(k => ligarSeg($(`[data-lab="${k}"]`), lab[k], v => { lab[k] = v; desenharLab(); labMudou(); }));
  $("#labModoAjuda").textContent = edit
    ? "A IA edita o SEU vídeo seguindo a instrução (trocar o fundo, a roupa, o estilo...). O resultado tem a mesma duração. Vídeo de até 15s."
    : cont ? "A IA continua o seu vídeo a partir do último quadro, por mais 3 a 10s. Cobra só o trecho novo."
    : "A IA cria um vídeo novo usando os vídeos (até 3, de até 15s cada) e imagens como referência de pessoa, voz, lugar e estilo.";
  $("#labVideosTitulo").textContent = edit ? "Vídeo para editar" : cont ? "Vídeo para continuar" : "Vídeos de referência";
  $("#labVideosAjuda").textContent = edit ? `Envie 1 vídeo de até ${L.maxEditSeg}s.` : cont ? "Envie 1 vídeo. A continuação começa no último quadro dele." : `Até ${L.maxVideos} vídeos, cada um com até ${L.maxRefSeg}s.`;
  $("#labVideos").innerHTML = lab.videos.map((a, i) => {
    const d = lab.duracoes[i], ruim = !cont && (edit ? labDurEdicao() > L.maxEditSeg : d > L.maxRefSeg);
    return `<div class="upload" data-i="${i}"><video src="/uploads/${a}" muted loop autoplay playsinline></video><button class="tirar">✕</button>${d ? `<span class="legenda ${ruim ? "ruim" : ""}">${d.toFixed(1)}s${ruim ? " (máx. 15s)" : ""}</span>` : ""}</div>`;
  }).join("");
  $$("#labVideos .tirar").forEach(b => b.onclick = () => { const i = Number(b.parentElement.dataset.i); lab.videos.splice(i, 1); lab.duracoes.splice(i, 1); desenharLab(); labMudou(); });
  $("#labAddVideo").hidden = unico ? lab.videos.length >= 1 : lab.videos.length >= L.maxVideos;
  $("#labImagens").innerHTML = lab.imagens.map((a, i) => `<div class="upload" data-i="${i}"><img src="/uploads/${a}" alt=""><button class="tirar">✕</button></div>`).join("");
  $$("#labImagens .tirar").forEach(b => b.onclick = () => { lab.imagens.splice(Number(b.parentElement.dataset.i), 1); desenharLab(); labMudou(); });
  $("#labAddImagem").hidden = lab.imagens.length >= L.maxImagens;
  $("#labInstrucao").value = lab.instrucao; $("#labInstrucao").oninput = e => { lab.instrucao = e.target.value; labMudou(); };
  $("#labRealismo").checked = lab.realismo; $("#labRealismo").onchange = e => { lab.realismo = e.target.checked; labMudou(); };
  const [min, max] = L[cont ? "continuar" : "referencia"];
  $("#labDuracao").innerHTML = Array.from({ length: max - min + 1 }, (_, k) => `<option value="${min + k}">${min + k}s</option>`).join("");
  lab.duracao = Math.min(max, Math.max(min, Number(lab.duracao) || 8));
  $("#labDuracao").value = lab.duracao; $("#labDuracao").onchange = e => { lab.duracao = Number(e.target.value); labMudou(); };
  // Edição: escolher quanto do vídeo usar (corta antes de enviar).
  const orig = lab.duracoes[0] || 0;
  const maxCorte = Math.min(L.maxEditSeg, Math.floor(orig || L.maxEditSeg));
  $("#labCorte").innerHTML = (orig && orig <= L.maxEditSeg ? `<option value="">Inteiro (${orig.toFixed(1)}s)</option>` : "")
    + Array.from({ length: Math.max(0, maxCorte - 2) }, (_, k) => `<option value="${3 + k}">Primeiros ${3 + k}s</option>`).join("");
  if (orig > L.maxEditSeg && !(Number(lab.corte) <= L.maxEditSeg && Number(lab.corte) >= 3)) lab.corte = L.maxEditSeg;
  if (lab.corte && Number(lab.corte) >= orig && orig) lab.corte = null;
  $("#labCorte").value = lab.corte ?? ""; $("#labCorte").onchange = e => { lab.corte = e.target.value ? Number(e.target.value) : null; desenharLab(); labMudou(); };
  labAtualizar();
}
function labMudou() { salvarLab(); labAtualizar(); }
function labAtualizar() {
  const { dur, total, erros } = labEstimar(), teste = $("#modoTeste").checked;
  const n = lab.instrucao.trim() ? lab.instrucao.trim().split(/\s+/).length : 0;
  $("#labContador").textContent = n ? `${n} palavras` : "";
  $("#labPrompt").textContent = labPrompt() || "(escreva a instrução)";
  const depois = saldoAtual?.valor != null ? saldoAtual.valor - total : null;
  $("#labEstimativa").innerHTML = `<table>
    <tr><td>${{ continuar: "Continuação", editar: "Vídeo editado", referencia: "Vídeo novo" }[lab.modo]} · ${dur ? dur + "s" : "envie o vídeo"} · ${lab.qualidade.toUpperCase()}</td><td>${teste ? "grátis" : usd(total)}</td></tr>
    <tr class="total"><td>Total</td><td>${teste ? "grátis" : usd(total)}</td></tr>
    ${teste ? `<tr class="sub"><td colspan="2">Modo teste: simulação sem custo.</td></tr>` : `<tr class="sub"><td>Pode variar até ~10%</td><td>até ${usd(total * 1.1)}</td></tr>`}
    ${!teste && depois != null ? `<tr class="sub"><td>Saldo depois</td><td>${usd(depois)}</td></tr>` : ""}</table>`;
  const semSaldo = !teste && depois != null && depois < 0;
  $("#labErros").innerHTML = [...erros, ...(semSaldo ? ["Saldo insuficiente."] : [])].map(e => `<div class="risco erro">⛔ ${esc(e)}</div>`).join("");
  const g = $("#labGerar");
  g.disabled = labEnviando || erros.length > 0 || semSaldo;
  g.textContent = labEnviando ? "Enviando…" : teste ? "▶ Simular (grátis)" : dur ? `▶ Gerar · ${usd(total)}` : "▶ Gerar (envie o vídeo)";
}
async function labUpload(files, tipo) {
  for (const f of files) {
    try {
      const { arquivo } = await enviar(f);
      if (tipo === "video") { const m = await medirVideo("/uploads/" + arquivo); lab.videos.push(arquivo); lab.duracoes.push(m ? +m.duracao.toFixed(2) : 0); }
      else lab.imagens.push(arquivo);
    } catch (e) { alerta("Não foi possível enviar", e.message); }
  }
  desenharLab(); labMudou();
}
$("#labAddVideo").onclick = () => $("#labInputVideo").click();
$("#labInputVideo").onchange = async e => { toast("Enviando…"); await labUpload([...e.target.files], "video"); e.target.value = ""; };
$("#labAddImagem").onclick = () => $("#labInputImagem").click();
$("#labInputImagem").onchange = async e => { toast("Enviando…"); await labUpload([...e.target.files], "image"); e.target.value = ""; };
$("#labGerar").onclick = async () => {
  const { dur, total, erros } = labEstimar(), teste = $("#modoTeste").checked;
  if (erros.length || labEnviando) return;
  const ok = await modal(`<h3>${teste ? "Simular este teste?" : "Gerar este teste?"}</h3>
    <p>${{ continuar: "Continuar o vídeo", editar: "Editar o vídeo", referencia: "Vídeo novo com referência" }[lab.modo]} · ${dur}s · ${lab.qualidade.toUpperCase()}</p>
    <p style="font-size:24px;margin:6px 0"><b>${teste ? "Grátis" : usd(total)}</b></p>
    <details><summary class="ajuda">Ver o prompt</summary><pre class="prompt">${esc(labPrompt())}</pre></details>`, [{ t: "Cancelar" }, { t: teste ? "Simular" : "Gerar agora", pri: true }]);
  if (ok !== "1") return;
  await labEnviar(false);
};
async function labEnviar(forcar) {
  labEnviando = true; labAtualizar();
  try {
    const { id } = await api("/api/lab", { method: "POST", body: { lab, mock: $("#modoTeste").checked, forcar } });
    toast("Teste enviado! Acompanhe aqui."); abrirAba("meus"); acompanhar(id);
  } catch (e) {
    if (e.dados?.duplicado) {
      const r = await modal(`<h3>Este teste já foi pedido</h3><p>Você gerou exatamente este teste há poucos minutos. Gerar de novo vai cobrar outra vez.</p>`, [{ t: "Ver o vídeo" }, { t: "Gerar outro mesmo assim", pri: true }]);
      if (r === "0") abrirAba("meus");
      if (r === "1") { labEnviando = false; return labEnviar(true); }
    } else alerta("Não foi possível gerar", e.message);
  } finally { labEnviando = false; labAtualizar(); }
}

// ---------------- Pipeline universal ----------------
const PIPE_RASCUNHO = "gravei-pipe";
let pipe = (() => { try { return { brief: "", biblioteca: "", numCenas: 7, qualidade: "720p", audio: "gerado", validarIA: true, ...JSON.parse(localStorage.getItem(PIPE_RASCUNHO)) }; } catch { return { brief: "", biblioteca: "", numCenas: 7, qualidade: "720p", audio: "gerado", validarIA: true }; } })();
const salvarPipe = () => { try { localStorage.setItem(PIPE_RASCUNHO, JSON.stringify(pipe)); } catch {} };
let pipeAtualId = null, bibs = [], pollBib = null, pollPipe = null, pipePlanejando = false;
const STATUS_PIPE = { planejando: "Planejando…", planejado: "Planejado: aguardando confirmação", gerando: "Gerando…", pronto: "Pronto", parcial: "Pronto com falhas", erro: "Com erro" };
const STATUS_CENA = { pendente: "pendente", gerando: "gerando…", validando: "validando…", pronta: "pronta", erro: "erro" };

async function desenharPipeline() {
  $("#pipeBrief").value = pipe.brief; $("#pipeBrief").oninput = e => { pipe.brief = e.target.value; salvarPipe(); };
  $("#pipeCenas").innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} cena${i ? "s" : ""}</option>`).join("");
  $("#pipeCenas").value = pipe.numCenas; $("#pipeCenas").onchange = e => { pipe.numCenas = Number(e.target.value); salvarPipe(); };
  ["qualidade", "audio"].forEach(k => ligarSeg($(`[data-pipe="${k}"]`), pipe[k], v => { pipe[k] = v; salvarPipe(); desenharPipeline(); }));
  $("#pipeValidar").checked = pipe.validarIA; $("#pipeValidar").onchange = e => { pipe.validarIA = e.target.checked; salvarPipe(); };
  await carregarBibs();
  await carregarPipes();
  if (pipeAtualId) abrirPipeline(pipeAtualId);
}

async function carregarBibs() {
  const r = await api("/api/bibliotecas");
  bibs = r.bibliotecas;
  if (!bibs.length) { $("#pipeBibStatus").textContent = "Nenhuma biblioteca em sistema-final/biblioteca/"; return; }
  if (!bibs.some(b => b.nome === pipe.biblioteca)) pipe.biblioteca = bibs[0].nome;
  $("#pipeBib").innerHTML = bibs.map(b => `<option value="${esc(b.nome)}">${esc(b.nome)} (${b.total} vídeos)</option>`).join("");
  $("#pipeBib").value = pipe.biblioteca; $("#pipeBib").onchange = e => { pipe.biblioteca = e.target.value; salvarPipe(); carregarBibs(); };
  const b = bibs.find(x => x.nome === pipe.biblioteca), t = r.tarefa;
  const rodando = t?.rodando && t.biblioteca === b.nome;
  $("#pipeBibStatus").textContent = rodando ? `Catalogando ${t.feitos}/${t.total}: ${t.atual || ""}` : `${b.total} vídeos · ${b.catalogados} catalogados`;
  const pend = b.total - b.catalogados;
  const btn = $("#pipeCatalogar");
  btn.disabled = rodando;
  btn.textContent = rodando ? "Catalogando…" : pend ? `Catalogar ${pend} vídeo(s) · ≈ ${usd(b.custoEstimado)} (uma vez)` : "✓ Catalogada · recatalogar";
  btn.onclick = async () => {
    const teste = $("#modoTeste").checked, forcar = !pend;
    if (!(await confirmar(forcar ? "Recatalogar tudo?" : "Catalogar a biblioteca?",
      `${forcar ? b.total : pend} vídeo(s) serão analisados pela IA (assiste cada vídeo uma vez). ${teste ? "<b>Modo teste: catálogo simulado, grátis.</b>" : `Custo estimado: <b>≈ ${usd(forcar ? b.total * 0.018 : b.custoEstimado)}</b>.`}`, "Catalogar"))) return;
    try { await api(`/api/bibliotecas/${encodeURIComponent(b.nome)}/catalogar`, { method: "POST", body: { forcar, mock: teste } }); toast("Catalogação iniciada"); } catch (e) { return alerta("Erro", e.message); }
    acompanharBib();
  };
  $("#pipeVerCatalogo").onclick = verCatalogo;
  if (rodando) acompanharBib();
}
function acompanharBib() {
  clearInterval(pollBib);
  pollBib = setInterval(async () => {
    const r = await api("/api/bibliotecas").catch(() => null);
    if (!r) return;
    const t = r.tarefa;
    if (!$("#aba-pipeline").hidden) await carregarBibs();
    if (!t?.rodando) { clearInterval(pollBib); toast(t?.falhas?.length ? `Catálogo com ${t.falhas.length} falha(s)` : "Biblioteca catalogada!"); carregarSaldo(); }
  }, 3000);
}
async function verCatalogo() {
  const box = $("#pipeCatalogo");
  if (box.innerHTML) { box.innerHTML = ""; return; }
  const cat = await api(`/api/bibliotecas/${encodeURIComponent(pipe.biblioteca)}/catalogo`);
  const vids = Object.values(cat.videos || {});
  if (!vids.length) { box.innerHTML = `<p class="ajuda">Ainda não catalogada.</p>`; return; }
  box.innerHTML = vids.map(v => `<div class="cat-video"><details><summary><b>${esc(v.arquivo)}</b> · ${v.duracao ?? "?"}s · ${v.cenas?.length || 0} cenas ${v.erro ? `<span class="tag">erro</span>` : ""}${v.teste ? `<span class="tag">teste</span>` : ""}</summary>
    <p>${esc(v.resumo || v.erro || "")}</p><p class="ajuda">Estrutura: ${esc(v.estrutura || "-")}</p>
    ${(v.cenas || []).map(c => `<div class="ajuda">#${c.id} · ${c.inicio.toFixed(1)}–${c.fim.toFixed(1)}s · <b>${esc(c.papel)}</b> · ${esc(c.enquadramento || "")} · ${esc(c.camera || "")}<br>${esc(c.descricao || "")}${c.fala ? `<br>🗣 "${esc(c.fala)}"` : ""}</div>`).join("")}
  </details></div>`).join("");
}

async function carregarPipes() {
  const lista = await api("/api/pipelines").catch(() => []);
  $("#pipeLista").innerHTML = lista.length ? lista.map(p => `<div class="pipe-item" data-id="${p.id}"><span>${p.tipo === "ugc" ? "<span class=\"tag\">UGC · Hook aprovado</span> " : ""}${esc(p.brief.slice(0, 40))}${p.teste ? " <span class=\"tag\">teste</span>" : ""}</span><span>${esc(STATUS_PIPE[p.status] || p.status)}</span></div>`).join("") : "Nenhum ainda.";
  $$("#pipeLista .pipe-item").forEach(el => el.onclick = () => abrirPipeline(el.dataset.id));
}

$("#pipeGerar").onclick = async () => {
  if (pipePlanejando) return;
  const b = bibs.find(x => x.nome === pipe.biblioteca), teste = $("#modoTeste").checked;
  if (!pipe.brief.trim()) return alerta("Falta o pedido", "Escreva o que você quer, por exemplo: \"Crie um anúncio UGC de refrigerante\".");
  if (!b?.catalogados && !teste) return alerta("Biblioteca não catalogada", "Clique em \"Catalogar biblioteca\" primeiro (é feito uma vez só).");
  pipePlanejando = true; $("#pipeGerar").disabled = true; $("#pipeGerar").textContent = "Planejando… (até ~1 min)";
  try {
    const st = await api("/api/pipelines/planejar", { method: "POST", body: { ...pipe, mock: teste } });
    pipeAtualId = st.id; renderPipeline(st); carregarPipes(); carregarSaldo();
    if (st.status !== "planejado") return alerta("O plano falhou", st.erro || "Tente de novo.");
    const e = st.estimativa;
    const ok = await modal(`<h3>Plano pronto: confirmar a geração?</h3>
      <p>${st.cenas.length} cenas · ${e.duracao}s · ${st.qualidade.toUpperCase()}${st.validarIA ? " · com validação" : ""}</p>
      <p style="font-size:24px;margin:6px 0"><b>${teste ? "Grátis (teste)" : usd(e.total)}</b>${teste ? "" : ` <small>(até ${usd(e.maximo)} se todas as cenas precisarem de correção)</small>`}</p>
      ${teste ? "" : `<p class="ajuda">O planejamento já custou ${usd(st.custos.planejamento)}.${saldoAtual?.valor != null ? ` Saldo depois: ~${usd(saldoAtual.valor - e.total)}.` : ""}</p>`}
      <p class="ajuda">Confira o plano abaixo do formulário antes de confirmar.</p>`, [{ t: "Só ver o plano" }, { t: teste ? "Simular" : "Gerar as cenas", pri: true }]);
    if (ok === "1") executarPipeline(st.id);
  } catch (e) { alerta("Não foi possível planejar", e.message); }
  finally { pipePlanejando = false; $("#pipeGerar").disabled = false; $("#pipeGerar").textContent = "▶ Gerar Pipeline Completa"; }
};
async function executarPipeline(id) {
  try { await api(`/api/pipelines/${id}/executar`, { method: "POST", body: {} }); toast("Gerando as cenas…"); abrirPipeline(id); }
  catch (e) { alerta("Não foi possível gerar", e.message); }
}
async function abrirPipeline(id) {
  pipeAtualId = id;
  clearTimeout(pollPipe);
  const st = await api(`/api/pipelines/${id}`).catch(() => null);
  if (!st) { $("#pipeAtual").innerHTML = ""; return; }
  renderPipeline(st);
  if (st.rodando || st.status === "gerando" || st.status === "planejando") pollPipe = setTimeout(() => { if (!$("#aba-pipeline").hidden) abrirPipeline(id); else pollPipe = null; }, 3000);
  else carregarPipes();
}
function renderPipeline(st) {
  if (st.tipo === "ugc") return renderUGCPipeline(st);
  const base = `/pipelines/${st.id}/`, p = st.plano || {}, e = st.estimativa || {}, r = st.relatorio;
  const rodando = st.rodando || st.status === "gerando";
  $("#pipeAtual").innerHTML = `<div class="cartao">
    <div class="cartao-topo"><h2>${esc(p.titulo || st.brief)}</h2><span class="status ${st.status === "pronto" ? "pronto" : st.status === "erro" ? "erro" : "gerando"}">${esc(STATUS_PIPE[st.status] || st.status)}</span></div>
    <p class="ajuda">"${esc(st.brief)}" · ${st.cenas?.length || 0} cenas · ${e.duracao || 0}s · ${st.qualidade?.toUpperCase()} · estimado ${st.teste ? "grátis" : usd(e.total)} · gasto ${st.teste ? "grátis" : usd(st.custos?.total)}</p>
    ${st.erro ? `<div class="risco erro">${esc(st.erro)}</div>` : ""}
    ${(st.avisosPlano || []).map(a => `<div class="risco aviso">⚠ ${esc(a)}</div>`).join("")}
    ${st.ancoras ? `<div class="miniaturas" style="margin-top:8px">${Object.entries(st.ancoras).map(([k, a]) => `<div style="text-align:center"><img src="${base}${a}" style="width:110px;aspect-ratio:3/4;object-fit:cover;border-radius:8px" alt=""><small class="leg">${k === "pessoa" ? "pessoa (âncora)" : "produto (âncora)"}</small></div>`).join("")}</div>` : ""}
    ${p.copy?.length ? `<div class="bible"><b>Copy:</b> ${p.copy.map(f => `"${esc(f)}"`).join(" → ")}</div>` : ""}
    <div class="bible"><b>Produto:</b> ${esc(p.produto?.nome || "")} ${p.produto?.marca ? "(" + esc(p.produto.marca) + ")" : ""} · ${esc(p.produto?.descricao_visual || "")}<br>
      <b>Pessoa:</b> ${esc(p.personagem || "")}<br>${p.voz ? `<b>Voz:</b> ${esc(p.voz)}<br>` : ""}<b>Cenário:</b> ${esc(p.cenario || "")}<br><b>Estilo:</b> ${esc(p.estilo || "")}<br><b>Estrutura:</b> ${esc(p.estrutura || "")}</div>
    ${st.final ? `<div class="pipe-final"><video src="${base}${st.final}?v=${Date.parse(st.log?.at(-1)?.quando || 0)}" controls playsinline></video><div>
      <h3 style="margin-top:0">Relatório</h3>
      ${r ? `<table class="tabela"><tr><td>Cenas geradas</td><td class="num">${r.cenasGeradas}/${r.cenasPlanejadas}</td></tr>
        <tr><td>Duração final</td><td class="num">${r.duracaoFinal}s · ${esc(r.resolucao)}</td></tr>
        <tr><td>Custo: planejamento</td><td class="num">${usd(r.custos.planejamento)}</td></tr>
        <tr><td>Custo: geração</td><td class="num">${usd(r.custos.geracao)}</td></tr>
        <tr><td>Custo: validação</td><td class="num">${usd(r.custos.validacao)}</td></tr>
        <tr><td><b>Custo total</b> (estimado ${usd(r.estimativa)})</td><td class="num"><b>${usd(r.custos.total)}</b></td></tr>
        <tr><td>Continuidade (nota média da validação)</td><td class="num">${r.continuidade.notaMedia ?? "—"}/10</td></tr>
        <tr><td>Cenas corrigidas automaticamente</td><td class="num">${r.correcoes.length ? r.correcoes.join(", ") : "nenhuma"}</td></tr></table>
        ${r.continuidade.cenasComAvisos.map(a => `<div class="risco aviso">Cena ${a.cena}: ${esc(a.problemas.join("; "))}</div>`).join("")}
        ${r.falhas.map(f => `<div class="risco erro">${esc(f)}</div>`).join("")}` : ""}
      <div class="linha-botoes"><a class="botao-sec" href="${base}${st.final}" download="anuncio.mp4">⬇ Baixar</a></div></div></div>` : ""}
    <h3>Cenas</h3>
    <div class="pipe-cenas">${(st.cenas || []).map(c => `<div class="pipe-cena">
      <div><video src="/biblioteca/${encodeURIComponent(st.biblioteca)}/videos/${encodeURIComponent(c.video)}#t=${c.inicio},${c.fim}" muted playsinline preload="metadata" onmouseenter="this.currentTime=${c.inicio};this.play()" onmouseleave="this.pause()"></video><small class="leg">referência</small></div>
      <div>${c.arquivo && !st.teste ? `<video src="${base}${c.arquivo}" muted playsinline preload="metadata" onmouseenter="this.play()" onmouseleave="this.pause()"></video>` : `<div class="vazio-video" style="width:110px">${c.status === "erro" ? "✗" : c.status === "pronta" ? "✓ teste" : "…"}</div>`}<small class="leg">resultado</small></div>
      <div><div class="titulo"><b>Cena ${c.n}</b><span class="tag">${esc(c.papel)}</span><span class="status ${c.status === "pronta" ? "pronto" : c.status === "erro" ? "erro" : "gerando"}">${esc(STATUS_CENA[c.status] || c.status)}</span>
        <span class="ajuda" style="margin:0">${c.duracao}s · ${st.teste ? "grátis" : usd(c.duracao * (e.porSeg || 0))}${c.tentativas > 1 ? ` · ${c.tentativas} tentativas` : ""}</span></div>
        <div class="ajuda" style="margin:0">${esc(c.objetivo)}</div>
        ${c.fala ? `<div>🗣 "${esc(c.fala)}"</div>` : ""}
        <div class="ajuda" style="margin:4px 0 0">Ref.: ${esc(c.video)} · ${c.inicio}–${c.fim}s</div>
        ${c.validacao ? `<div class="ajuda" style="margin:4px 0 0">Validação: ${c.validacao.ok ? "✓ ok" : "⚠ " + esc((c.validacao.problemas || []).join("; "))}${c.validacao.nota != null ? ` · nota ${c.validacao.nota}/10` : ""}</div>` : ""}
        ${c.erro ? `<div class="risco erro">${esc(c.erro)}</div>` : ""}
        <details><summary class="ajuda">Prompt enviado</summary><pre class="prompt">${esc(c.promptUsado || c.prompt)}</pre></details>
      </div></div>`).join("")}</div>
    <details style="margin-top:10px"><summary class="ajuda">Andamento</summary><div class="log">${(st.log || []).slice().reverse().map(l => `<div>${new Date(l.quando).toLocaleTimeString()} · ${esc(l.msg)}</div>`).join("")}</div></details>
    <div class="linha-botoes">
      ${st.status === "planejado" && !rodando ? `<button class="botao-pri" data-pipe-exec>▶ Gerar as cenas · ${st.teste ? "grátis" : usd(e.total)}</button>` : ""}
      ${["erro", "parcial"].includes(st.status) && !rodando ? `<button class="botao-sec" data-pipe-exec>↻ Tentar de novo (só o que falta)</button>` : ""}
      ${!rodando ? `<button class="botao-sec perigo" data-pipe-apagar>🗑 Apagar</button>` : ""}
    </div></div>`;
  $("#pipeAtual [data-pipe-exec]")?.addEventListener("click", () => executarPipeline(st.id));
  $("#pipeAtual [data-pipe-apagar]")?.addEventListener("click", async () => {
    if (!(await confirmar("Apagar este pipeline?", "Os vídeos gerados serão apagados. O histórico de gastos continua.", "Apagar"))) return;
    await api(`/api/pipelines/${st.id}`, { method: "DELETE" }).catch(e => alerta("Erro", e.message));
    pipeAtualId = null; $("#pipeAtual").innerHTML = ""; carregarPipes();
  });
}

// Pipeline UGC: os clipes existentes ficam intactos; apenas a demonstração é gerada depois.
// Apresentação da pipeline UGC final: as cinco etapas já geradas, em ordem narrativa.
function renderUGCCompleto(st) {
  const id = encodeURIComponent(st.id), base = "/pipelines/" + id + "/";
  const roles = {
    gancho: "Hook · Abertura",
    demonstracao: "Influencer apresenta o produto",
    rotina: "Plano-sequência · Uso no dia a dia",
    demonstracao_app: "Demonstração · Painel no celular",
    cta: "CTA · Link da bio"
  };
  const items = (st.cenas || []).map((c, i) => `<div class="pipe-cena">
    <div><video src="${base}${encodeURIComponent(c.arquivo || "")}" controls playsinline preload="metadata" style="width:145px;max-height:275px"></video></div>
    <div style="flex:1;min-width:200px">
      <div class="titulo"><b>${i + 1} · ${esc(roles[c.papel] || c.nome || "Cena")}</b>
      <span class="status ${c.status === "pronta" ? "pronto" : "gerando"}">${c.status === "pronta" ? "Pronta" : esc(c.status || "Pendente")}</span></div>
      <p class="ajuda">${esc(c.objetivo || c.descricao || "")}</p>
      ${c.papel === "rotina" ? '<p class="ajuda">Uma tomada contínua, sem fala da personagem; narração ElevenLabs e lembrete visual ilustrativo.</p>' : ""}
      ${c.papel === "demonstracao_app" ? '<p class="ajuda">Mockup com o print original, sem textos promocionais ou barra de progresso.</p>' : ""}
      ${c.fala ? `<p>🗣 ${esc(c.fala)}</p>` : ""}
      <p class="ajuda">${Number(c.duracao || 0).toFixed(2)} segundos no arquivo da cena.</p>
    </div></div>`).join("");
  $("#pipeAtual").innerHTML = `<div class="cartao">
    <div class="cartao-topo"><h2>Pipeline UGC · 5 etapas</h2><span class="status pronto">Montagem concluída</span></div>
    <p class="ajuda">Hook e apresentação originais, rotina realista, demonstração animada do app e CTA da mesma influencer.</p>
    <div class="pipe-cenas">${items}</div>
    <div class="cartao" style="box-shadow:none;margin-top:16px">
      <h3>Vídeo completo</h3>
      <video src="${base}${encodeURIComponent(st.final || "")}" controls playsinline preload="metadata" style="width:min(100%,360px);display:block;margin:12px auto"></video>
      <a class="botao-sec" href="${base}${encodeURIComponent(st.final || "")}" download="ugc-5-etapas.mp4">Baixar MP4 completo</a>
      <p class="ajuda">Duração: ${Number(st.relatorio?.duracaoFinal || 0).toFixed(2)} s · 360p · vertical 9:16.</p>
      <p class="ajuda">Custo-base acumulado estimado: ${usd(st.custos?.total || 0)}. O valor fal.ai ainda não foi auditado na fatura; narrações ElevenLabs incluídas.</p>
      <p class="ajuda">A notificação é uma representação audiovisual, não comprovação de que o app envia alertas reais.</p>
    </div>
  </div>`;
}
function renderUGCPipeline(st) {
  if (st.cenas?.length >= 5) return renderUGCCompleto(st);
  const c1=st.cenas?.[0] || {}, c2=st.cenas?.[1] || {}, c3=st.cenas?.[2] || null, id=encodeURIComponent(st.id);
  const base="/pipelines/"+id+"/", pronto=st.status==="pronto", rodando=!!st.rodando||st.status==="gerando";
  const nome=st.produto?.nome||"", descricao=st.produto?.descricao||"";
  const exibicao={mesa:"Mesa · produto físico",celular:"Celular · aplicativo/conteúdo digital",computador:"Computador · sistema/painel"}[st.exibicao]||st.exibicao;
  $("#pipeAtual").innerHTML=`<div class="cartao">
    <div class="cartao-topo"><h2>Pipeline UGC · ${st.cenas?.length || 2} etapas</h2>
      <span class="status ${pronto?"pronto":st.status==="erro"?"erro":"gerando"}">${pronto?"Concluída":rodando?"Gerando demonstração…":"Hook aprovado · demonstração planejada"}</span></div>
    <p class="ajuda">Hook e demo acelerados a 1,3× · Etapa 3 em velocidade natural, animada localmente com captura real do aplicativo e voz ElevenLabs. Sem nova chamada à fal.ai.</p>
    <div class="pipe-cenas">
      <div class="pipe-cena">
        <div><video src="${base}${encodeURIComponent(c1.arquivo)}" controls playsinline preload="metadata" style="width:145px;max-height:275px"></video></div>
        <div style="flex:1;min-width:220px"><div class="titulo"><b>1 · Hook — abertura</b><span class="status pronto">Aprovado</span></div>
          <p class="ajuda">${esc(c1.objetivo||"")}</p>
          <p>🗣 "${esc(c1.fala||"")}"</p>
          <p class="ajuda">Duração ${c1.duracao}s · custo-base original ${usd(st.custos?.hook)}. Este clipe foi importado sem nova cobrança.</p>
          <details><summary class="ajuda">Prompt original</summary><pre class="prompt">${esc(c1.prompt||"")}</pre></details>
        </div>
      </div>
      <div class="pipe-cena">
        <div>
          ${c2.arquivo && pronto ? `<video src="${base}${encodeURIComponent(c2.arquivo)}" controls playsinline preload="metadata" style="width:145px;max-height:275px"></video>`
          : `<img src="${base}${encodeURIComponent(c2.imagemInicial||"")}" alt="Quadro final do Hook para iniciar a demonstração" style="width:145px;max-height:275px;object-fit:cover;border-radius:10px">`}
        </div>
        <div style="flex:1;min-width:220px"><div class="titulo"><b>2 · Produto em cena</b>
          <span class="status ${c2.status==="pronta"?"pronto":c2.status==="erro"?"erro":"gerando"}">${c2.status==="pronta"?"Pronta":c2.status==="erro"?"Erro":rodando?"Gerando…":"Planejada"}</span></div>
          <p class="ajuda">Apresentação escolhida automaticamente: <b>${esc(exibicao)}</b>. Etapa de 7 segundos, 360p.</p>
          <p>🗣 "${esc(c2.fala||"")}"</p>
          <p class="ajuda">A continuação parte de um quadro do Hook aprovado, sem criar uma imagem adicional por IA.</p>
          <details><summary class="ajuda">Prompt da demonstração</summary><pre class="prompt">${esc(c2.prompt||"")}</pre></details>
          ${st.erro?`<p class="risco erro">${esc(st.erro)}</p>`:""}
        </div>
      </div>
      ${c3 ? `<div class="pipe-cena">
        <div><video src="${base}${encodeURIComponent(c3.arquivo||"")}" controls playsinline preload="metadata" style="width:145px;max-height:275px"></video></div>
        <div style="flex:1;min-width:220px">
          <div class="titulo"><b>3 · Painel do aplicativo</b><span class="status pronto">Pronta</span></div>
          <p class="ajuda">Mockup de celular animado localmente com a captura original do app. Não aparece o avatar.</p>
          <p>🗣 "${esc(c3.fala||"")}"</p>
          <p class="ajuda">Sem textos adicionados, legendas ou barra de progresso. Somente a captura original do aplicativo dentro do celular animado. Voz ElevenLabs Jully (pt-BR), sem aceleração. Custo ElevenLabs: ${usd(st.custos?.elevenlabs || 0)}.</p>
        </div>
      </div>` : ""}
    </div>
    ${!pronto?`<div class="cartao" style="box-shadow:none;margin-top:14px">
      <h3>Produto da demonstração</h3>
      <p class="ajuda">Diga qual produto está sendo anunciado. O sistema escolhe automaticamente mesa, celular ou computador e atualiza a atuação e o prompt.</p>
      <label>Nome do produto <input id="ugc-produto-nome" maxlength="120" value="${esc(nome)}" ${rodando?"disabled":""}></label>
      <label>Descrição ou categoria (opcional) <textarea id="ugc-produto-desc" rows="2" maxlength="500" ${rodando?"disabled":""}>${esc(descricao)}</textarea></label>
      <div class="linha-botoes">
        <button class="botao-sec" data-ugc-save ${rodando?"disabled":""}>Atualizar produto e enquadramento</button>
        <button class="botao-pri" data-ugc-gerar ${rodando?"disabled":""}>▶ Gerar etapa 2 · ${usd(st.estimativa?.demonstracao)}</button>
      </div>
      <p class="ajuda">O produto atual é apenas um exemplo fictício. Não serão feitas novas gerações até clicar e confirmar.</p>
    </div>`:""}
    <div class="cartao" style="box-shadow:none;margin-top:14px">
      <h3>Custos da pipeline</h3>
      <p class="ajuda">Hook: ${usd(st.custos?.hook)} (já registrado) · Demonstração: ${usd(st.custos?.demonstracao)} · ${c3 ? `Animação local: US$ 0,00 · Voz ElevenLabs: ${usd(st.custos?.elevenlabs || 0)} · ` : ""}Acumulado: <b>${usd(st.custos?.total)}</b>.</p>
      ${!pronto?`<p class="ajuda">Nova geração estimada: ${usd(st.estimativa?.demonstracao)} + possíveis tokens.</p>`:""}
      ${st.final?`<video src="${base}${encodeURIComponent(st.final)}" controls playsinline style="width:min(100%,350px);display:block;margin:12px auto"></video><a class="botao-sec" href="${base}${encodeURIComponent(st.final)}" download="ugc-completo.mp4">Baixar UGC completo</a>`:""}
      <p class="ajuda">Custos fal.ai estimados pela tabela (billing não acessível). A voz ElevenLabs usa a cobrança informada na geração.</p>
    </div>
    <details><summary class="ajuda">Histórico de execução</summary><div class="log">${(st.log||[]).slice().reverse().map(x=>`<div>${esc(x.msg)}</div>`).join("")}</div></details>
  </div>`;
  const btnSave=$("#pipeAtual [data-ugc-save]");
  if(btnSave) btnSave.onclick=async()=>{
    btnSave.disabled=true;
    try {
      await api("/api/ugc/"+id+"/produto",{method:"POST",body:{nome:$("#ugc-produto-nome").value,descricao:$("#ugc-produto-desc").value}});
      toast("Apresentação escolhida automaticamente"); await abrirPipeline(st.id);
    }catch(e){await alerta("Falha ao atualizar produto",e.message);btnSave.disabled=false;}
  };
  const btnGerar=$("#pipeAtual [data-ugc-gerar]");
  if(btnGerar) btnGerar.onclick=async()=>{
    const mock=$("#modoTeste").checked;
    const ok=await confirmar("Gerar etapa 2 do UGC?",
      "Reaproveitaremos o Hook pronto sem cobrá-lo outra vez. A demonstração será "+esc(exibicao)+
      ", com 7 segundos em 360p. "+(mock?"Modo teste: grátis, sem vídeo real.":"Custo-base estimado: "+usd(st.estimativa?.demonstracao)+" (tokens podem ser adicionais)."),
      mock?"Simular etapa 2":"Gerar demonstração real");
    if(!ok)return;
    btnGerar.disabled=true;
    try {
      await api("/api/ugc/"+id+"/cena2",{method:"POST",body:{mock}});
      toast(mock?"Simulação iniciada":"Gerando demonstração pela fal.ai");abrirPipeline(st.id);
    }catch(e){await alerta("Não foi possível iniciar a cena 2",e.message);btnGerar.disabled=false;}
  };
}

// ---------------- Meus vídeos ----------------
const acompanhando = new Set();
const ETAPAS = [["elenco", "Pessoa"], ["quadros", "Fotos"], ["videos", "Vídeos"], ["montagem", "Montagem"], ["pronto", "Pronto"]];
async function carregarLista() {
  const lista = await api("/api/projetos").catch(() => []);
  const box = $("#lista");
  if (!lista.length) { box.innerHTML = `<div class="cartao"><p class="ajuda">Nenhum vídeo ainda. Crie o primeiro na aba "Novo vídeo".</p></div>`; return; }
  box.innerHTML = lista.map(p => `<div class="proj" id="p-${p.id}"></div>`).join("");
  for (const p of lista) { desenharProjeto(await api(`/api/projetos/${p.id}`)); if (p.rodando) acompanhar(p.id); }
}
function atualizarBadge() { const b = $("#contaRodando"); b.hidden = !acompanhando.size; b.textContent = acompanhando.size; }

function desenharProjeto(p) {
  let el = document.getElementById("p-" + p.id);
  if (!el) { el = document.createElement("div"); el.className = "proj"; el.id = "p-" + p.id; $("#lista").prepend(el); }
  const base = `/arquivos/${p.id}/`, status = p.rodando ? "gerando" : p.status;
  const rotulo = { gerando: "Gerando…", pronto: "Pronto", erro: "Com erro" }[status] || status;
  const teste = p.id.endsWith("-teste");
  const idxEtapa = ETAPAS.findIndex(e => e[0] === p.etapa);
  const etapas = ETAPAS.map(([k, nome], i) => `<div class="etapa ${status === "pronto" || i < idxEtapa ? "feita" : i === idxEtapa && status === "gerando" ? "atual" : ""}">${nome}</div>`).join("");
  const rodadas = (p.historico || []).map(h => `${dataHora(h.quando)} · ${h.motivo === "refazer" ? `refez cena ${h.cenas?.join(", ")}` : h.motivo === "retomar" ? "tentou de novo" : "gerou"} · ${h.teste ? "teste" : usd(h.custo)}${h.status === "erro" ? " · erro" : ""}`);
  const ultimaMsg = p.log?.at(-1)?.msg || "Gerando…";
  el.innerHTML = `
    <div>${p.final && !teste && status !== "gerando" ? `<video class="final" src="${base}${p.final}?v=${Date.parse(p.log?.at(-1)?.quando || 0)}" controls playsinline></video>`
      : `<div class="vazio-video">${status === "gerando" ? "⏳<br>" + esc(ultimaMsg) : teste && p.final ? "✓ Simulação concluída<br><small>(o modo teste não gera vídeo real)</small>" : "Sem vídeo final"}</div>`}</div>
    <div>
      <h3>${esc(p.plano?.titulo || p.id)}</h3>
      <span class="status ${status}">${rotulo}</span> ${p.tipo === "lab" ? `<span class="tag">🧪 laboratório</span>` : ""} ${teste ? `<span class="tag">modo teste</span>` : ""}
      <p class="ajuda" style="margin-top:6px">${dataHora(p.criadoEm)} · ${p.plano?.scenes?.length || 0} cena(s) · ${p.estimativa?.duracao || 0}s · ${p.plano?.qualidade?.toUpperCase() || ""} · gasto ${teste ? "grátis" : usd(p.custoGerado)}</p>
      <div class="etapas">${etapas}</div>
      ${p.erro && !p.rodando ? `<div class="risco erro">${esc(p.erro)}</div>` : ""}
      <div class="cenas-proj">${(p.cenas || []).map(c => {
        const est = p.estimativa?.cenas?.[c.n - 1];
        const prev = c.final && !teste ? `<video src="${base}${c.final}" muted playsinline preload="metadata" onmouseenter="this.play()" onmouseleave="this.pause()"></video>`
          : c.frame && !teste ? `<img src="${base}${c.frame}" alt="">` : `<div class="vazio-video">${c.erro ? "✗" : "…"}</div>`;
        return `<div class="cena-proj">${prev}<div>Cena ${c.n}${c.erro ? ` <span class="erro-txt">falhou</span>` : ""}</div>
          ${!p.rodando && est?.tipo !== "meu-video" ? `<button class="link" data-refazer="${c.n}">↻ ${p.tipo === "lab" ? "Gerar de novo" : "Refazer"} · ${teste ? "grátis" : usd(est?.total)}</button>` : ""}</div>`;
      }).join("")}</div>
      ${rodadas.length ? `<div class="mini-hist">${rodadas.map(esc).join("<br>")}</div>` : ""}
      ${(p.cenas || []).some(c => c.videoPrompt || c.framePrompt) ? `<details class="avancado" style="margin-top:10px"><summary>Ver prompts enviados</summary>
        ${(p.cenas || []).map(c => `${p.cenas.length > 1 ? `<p class="rotulo">Cena ${c.n}</p>` : ""}
          ${c.framePrompt ? `<p class="ajuda">Foto inicial:</p><pre class="prompt">${esc(c.framePrompt)}</pre>` : ""}
          ${c.videoPrompt ? `<p class="ajuda">${p.tipo === "lab" ? `Instrução (${c.endpoint?.split("/").pop() || ""})` : "Vídeo"}:</p><pre class="prompt">${esc(c.videoPrompt)}</pre>` : ""}`).join("")}
      </details>` : ""}
      <div class="linha-botoes">
        ${p.final && !teste && status === "pronto" ? `<a class="botao-sec" href="${base}${p.final}" download="${esc((p.plano?.titulo || p.id).replace(/[^\w\- ]/g, ""))}.mp4">⬇ Baixar</a>` : ""}
        ${status === "erro" ? `<button class="botao-sec" data-retomar>↻ Tentar de novo (só o que falta)</button>` : ""}
        <button class="botao-sec" data-editar>✎ Fazer outro a partir deste</button>
        ${!p.rodando ? `<button class="botao-sec perigo" data-apagar>🗑 Apagar</button>` : ""}
      </div>
    </div>`;
  $$("[data-refazer]", el).forEach(b => b.onclick = async () => {
    const n = Number(b.dataset.refazer), custo = p.estimativa?.cenas?.[n - 1]?.total;
    if (!(await confirmar(`Refazer a cena ${n}?`, `Ela será gerada de novo e o vídeo final remontado. As outras cenas não são cobradas de novo.<br><b>${teste ? "Grátis (teste)" : "≈ " + usd(custo)}</b>`, "Refazer"))) return;
    try { await api(`/api/projetos/${p.id}/refazer`, { method: "POST", body: { cenas: [n] } }); acompanhar(p.id); } catch (e) { alerta("Erro", e.message); }
  });
  el.querySelector("[data-retomar]")?.addEventListener("click", async () => {
    try { await api(`/api/projetos/${p.id}/retomar`, { method: "POST", body: {} }); acompanhar(p.id); } catch (e) { alerta("Erro", e.message); }
  });
  el.querySelector("[data-apagar]")?.addEventListener("click", async () => {
    if (!(await confirmar("Apagar este vídeo?", "O vídeo e as cenas serão apagados deste computador. O histórico de gastos continua.", "Apagar"))) return;
    try { await api(`/api/projetos/${p.id}`, { method: "DELETE" }); el.remove(); toast("Vídeo apagado"); } catch (e) { alerta("Erro", e.message); }
  });
  el.querySelector("[data-editar]").onclick = () => {
    const nome = x => x ? String(x).split("/").pop() : null;
    if (p.tipo === "lab") {
      lab = { ...labVazio(), ...structuredClone(p.lab), videos: (p.lab.videos || []).map(nome), imagens: (p.lab.imagens || []).map(nome) };
      lab.titulo = (lab.titulo || "Teste") + " (variação)";
      salvarLab(); abrirAba("lab"); toast("Laboratório preenchido com este teste");
      return;
    }
    const f = structuredClone(p.form);
    f.pessoa.foto = nome(f.pessoa.foto); f.produtos = (f.produtos || []).map(nome); f.videoRef = nome(f.videoRef);
    f.pessoaModo = f.pessoa.foto ? "foto" : "descricao";
    f.cenas = f.cenas.map(c => ({ ...cenaVazia(), ...c, fotoInicial: nome(c.fotoInicial), videoRef: nome(c.videoRef), meuVideo: nome(c.meuVideo), fechada: true }));
    f.titulo = (f.titulo || "") + " (variação)";
    form = f; desenharTudo(); mudou(); abrirAba("novo"); toast("Formulário preenchido com este vídeo");
  };
}

async function acompanhar(id) {
  if (acompanhando.has(id)) return;
  acompanhando.add(id); atualizarBadge();
  try {
    for (;;) {
      const p = await api(`/api/projetos/${id}`).catch(() => null);
      if (p && !$("#aba-meus").hidden) desenharProjeto(p);
      if (!p || !p.rodando) { if (p?.status === "pronto") toast(`"${p.plano?.titulo}" está pronto!`); break; }
      await new Promise(r => setTimeout(r, 3000));
    }
  } finally { acompanhando.delete(id); atualizarBadge(); carregarSaldo(); }
}

// ---------------- Histórico ----------------
async function carregarHistorico() {
  let h;
  try { h = await api("/api/historico"); } catch (e) { $("#tabelaHistorico").innerHTML = `<p class="ajuda">${esc(e.message)}</p>`; return; }
  const s = saldoAtual?.valor;
  $("#totais").innerHTML = [
    ["Gasto total", usd(h.totais.gasto)], ["Gasto este mês", usd(h.totais.gastoMes)],
    ["Vídeos prontos", h.totais.videos], ["Saldo atual", s == null ? "não definido" : usd(s)]
  ].map(([t, v]) => `<div class="total-card"><small>${t}</small><b>${v}</b></div>`).join("");
  if (!h.eventos.length) { $("#tabelaHistorico").innerHTML = `<p class="ajuda">Nada por aqui ainda.</p>`; return; }
  const oque = e => e.tipo === "saldo" ? `Saldo definido em ${usd(e.valor)}` : e.tipo === "apagado" ? "Apagou"
    : e.motivo === "planejar" ? "Planejou o pipeline" : e.motivo === "catalogar" ? "Catalogou a biblioteca"
    : e.motivo === "refazer" ? `Refez a cena ${e.cenas?.join(", ")}` : e.motivo === "retomar" ? "Tentou de novo" : "Gerou o vídeo";
  $("#tabelaHistorico").innerHTML = `<div class="tabela-box"><table class="tabela">
    <tr><th>Quando</th><th>Vídeo</th><th>O que</th><th>Resultado</th><th style="text-align:right">Custo</th></tr>
    ${h.eventos.map(e => `<tr>
      <td>${dataHora(e.quando)}</td>
      <td>${e.tipo !== "saldo" ? esc(e.titulo || e.id) : "—"}</td>
      <td>${oque(e)}${e.lab ? ` <span class="tag">laboratório</span>` : ""}${e.pipeline ? ` <span class="tag">pipeline</span>` : ""}${e.teste ? ` <span class="tag">teste</span>` : ""}</td>
      <td>${e.tipo === "video" ? `<span class="status ${e.status}">${{ pronto: "Pronto", erro: "Erro", gerando: "Gerando" }[e.status] || e.status}</span>` : ""}</td>
      <td class="num">${e.tipo === "video" ? (e.teste ? "grátis" : usd(e.custo)) : ""}</td></tr>`).join("")}
  </table></div>`;
}

// ---------------- Início ----------------
function desenharTudo() { desenharPessoa(); desenharCenas(); desenharAjustes(); }
(async () => {
  config = await api("/api/config");
  try { desenharTudo(); } catch (e) { console.error(e); toast("Rascunho inválido: começando do zero"); form = formVazio(); desenharTudo(); }
  abrirAba(location.hash.slice(1) || "novo");
  carregarSaldo(); atualizarEstimativa();
  const lista = await api("/api/projetos").catch(() => []);
  for (const p of lista.filter(p => p.rodando)) acompanhar(p.id);
})();
