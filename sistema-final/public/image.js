const $ = selector => document.querySelector(selector);
const state = { image: null, uploading: false, generating: false, jobId: null, interval: null, checking: false, config: null };
const storageKey = "gravei-image-to-video-job";
const fmtUsd = n => "US$ " + Number(n || 0).toFixed(2);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.erro || "HTTP " + response.status);
    error.status = response.status; error.data = data;
    throw error;
  }
  return data;
}

function showError(message) {
  $("#i2v-error").textContent = String(message);
  $("#i2v-error").hidden = false;
}
function clearError() { $("#i2v-error").hidden = true; $("#i2v-error").textContent = ""; }

function estimate() {
  const qualidade = $("#i2v-quality").value, duracao = Number($("#i2v-duration").value);
  const porSegundo = state.config?.qualidades?.[qualidade]?.usdPorSeg;
  return { qualidade, duracao, total: Number.isFinite(porSegundo) ? +(duracao * porSegundo).toFixed(4) : null };
}
function update() {
  const e = estimate(), test = $("#i2v-test").checked;
  $("#i2v-add").disabled = state.uploading || state.generating || !!state.jobId;
  $("#i2v-add").textContent = state.image ? "Trocar imagem" : "+ Enviar imagem";
  $("#i2v-estimate").textContent = !state.config ? "Carregando estimativa…" :
    (test ? "Simulação gratuita" : "Custo-base estimado: " + fmtUsd(e.total)) + " · " + e.duracao + "s · " + e.qualidade.toUpperCase();
  $("#i2v-generate").disabled = !state.config || !state.image || !$("#i2v-prompt").value.trim() ||
    state.uploading || state.generating || !!state.jobId;
  $("#i2v-generate").textContent = state.generating ? "Enviando…" : state.jobId ? "Gerando vídeo…" :
    test ? "Simular (grátis)" : "Gerar vídeo · " + fmtUsd(e.total);
}
function renderImage() {
  const box = $("#i2v-preview");
  box.hidden = !state.image;
  if (!state.image) { box.innerHTML = ""; return; }
  box.innerHTML = '<img alt="Prévia da imagem inicial" src="' + esc(state.image.url) + '">' +
    '<div class="i2v-img-meta">' + esc(state.image.nome) + ' · ' + (state.image.bytes / 1048576).toFixed(1) + ' MB</div>';
}
async function dataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}
async function addImage(file) {
  if (!file || state.uploading || state.generating || state.jobId) return;
  clearError();
  if (!/\.(jpe?g|png|webp)$/i.test(file.name) ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    return showError("Envie uma imagem JPG, PNG ou WEBP.");
  if (!file.size || file.size > 12 * 1024 * 1024)
    return showError("O arquivo deve ter até 12 MB e não pode estar vazio.");
  state.uploading = true; $("#i2v-upload-status").textContent = "Enviando imagem…"; update();
  try {
    const uploaded = await api("/api/upload", { method: "POST", body: { nome: file.name, dados: await dataUrl(file) } });
    if (!uploaded.arquivo || !uploaded.url) throw new Error("O servidor não confirmou o upload.");
    state.image = { arquivo: uploaded.arquivo, url: uploaded.url, nome: file.name, bytes: file.size };
    renderImage(); $("#i2v-upload-status").textContent = "Imagem enviada.";
  } catch (error) { showError("Falha no upload: " + error.message); $("#i2v-upload-status").textContent = "Upload não concluído."; }
  finally { state.uploading = false; $("#i2v-input").value = ""; update(); }
}

function renderResult(project) {
  const running = project.rodando || project.status === "gerando", test = String(project.id || "").endsWith("-teste");
  const title = esc(project.plano?.titulo || "Image-to-Video");
  const safeId = encodeURIComponent(project.id || ""), safeFile = encodeURIComponent(project.final || "");
  const url = "/arquivos/" + safeId + "/" + safeFile;
  const status = running ? "Gerando…" : project.status === "pronto" ? "Pronto" : "Erro";
  const style = running ? "gerando" : project.status === "pronto" ? "pronto" : "erro";
  const result = $("#i2v-result");
  result.hidden = false;
  result.innerHTML =
    '<div class="ref-result-head"><h2>Resultado</h2><span class="status ' + style + '">' + status + '</span></div>' +
    "<h3>" + title + "</h3>" +
    (project.final && !test && project.status === "pronto" ?
      '<video class="i2v-result-video" controls playsinline src="' + url + '"></video>' +
      '<div class="i2v-results-actions"><a class="botao-sec" href="' + url + '" download="image-to-video.mp4">Baixar MP4</a></div>' : "") +
    (test && project.status === "pronto" ? '<p>Simulação concluída: nenhum vídeo real foi gerado e nada foi cobrado.</p>' : "") +
    (project.erro ? '<p class="risco erro">' + esc(project.erro) + '</p>' : "") +
    '<p class="ref-result-log">' + esc((project.log || []).slice(-5).map(x => x.msg).join("\n")) + "</p>";
}
function clearJob() {
  clearInterval(state.interval); state.interval = null; state.jobId = null;
  try { localStorage.removeItem(storageKey); } catch {}
  update();
}
async function watch(id) {
  clearInterval(state.interval);
  state.jobId = id; state.checking = false;
  try { localStorage.setItem(storageKey, id); } catch {}
  update();
  let missingCount = 0;
  const check = async () => {
    if (state.checking || state.jobId !== id) return;
    state.checking = true;
    try {
      const project = await api("/api/projetos/" + encodeURIComponent(id));
      if (state.jobId !== id) return;
      missingCount = 0;
      renderResult(project);
      if (!project.rodando && project.status === "gerando") {
        clearJob(); showError("Geração interrompida. Abra 'Meus vídeos' para retomar o projeto.");
      } else if (!project.rodando && project.status !== "gerando") clearJob();
    } catch (error) {
      if (state.jobId !== id) return;
      if (error.status === 404 && ++missingCount < 4) return;
      clearInterval(state.interval); state.interval = null; state.jobId = null;
      if (error.status === 404) {
        try { localStorage.removeItem(storageKey); } catch {}
        showError("Projeto não encontrado. Você pode iniciar um novo teste.");
      } else showError("Não foi possível consultar o vídeo; atualize a página para tentar acompanhar novamente: " + error.message);
      update();
    } finally { state.checking = false; }
  };
  await check();
  if (state.jobId === id) state.interval = setInterval(check, 3000);
}
async function generate() {
  clearError();
  if (!state.image || !state.config || state.uploading || state.generating || state.jobId) return;
  const prompt = $("#i2v-prompt").value.trim();
  if (!prompt) return showError("Escreva o prompt para gerar o vídeo.");
  const e = estimate(), mock = $("#i2v-test").checked;
  if (e.total == null) return showError("Não foi possível calcular o custo.");
  if (!window.confirm((mock ? "Executar simulação gratuita?" : "Gerar vídeo real pela fal.ai com custo-base estimado de " + fmtUsd(e.total) + "?") +
    "\n\n" + e.duracao + " segundos · " + e.qualidade.toUpperCase())) return;
  state.generating = true; update();
  const lab = {
    titulo: $("#i2v-title").value.trim() || "Image-to-Video",
    modo: "imagem", videos: [], duracoes: [], imagens: [state.image.arquivo],
    instrucao: prompt, realismo: false, duracao: e.duracao,
    qualidade: e.qualidade, formato: $("#i2v-format").value, acabamento: "off"
  };
  try {
    const result = await api("/api/lab", { method: "POST", body: { lab, mock } });
    if (!result.id) throw new Error("Resposta sem identificador do projeto.");
    $("#i2v-result").hidden = false; await watch(result.id);
  } catch (error) {
    if (error.status === 409 && error.data?.duplicado && error.data.id) {
      showError("Este pedido já foi enviado. Recuperando o projeto existente.");
      await watch(error.data.id);
    } else showError(error.message);
  } finally { state.generating = false; update(); }
}
async function start() {
  try {
    state.config = await api("/api/config"); update();
    let saved = null;
    try { saved = localStorage.getItem(storageKey); } catch {}
    if (saved && /^lab-[\w-]+$/.test(saved)) watch(saved);
  } catch (error) { showError("Falha ao carregar configuração: " + error.message); }
}

$("#i2v-add").onclick = () => $("#i2v-input").click();
$("#i2v-input").onchange = e => addImage(e.target.files?.[0]);
$("#i2v-generate").onclick = generate;
["#i2v-prompt", "#i2v-quality", "#i2v-duration", "#i2v-format", "#i2v-test"].forEach(s => $(s).addEventListener("input", update));
start();
