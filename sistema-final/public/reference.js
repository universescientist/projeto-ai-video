const $ = s => document.querySelector(s);
const state = { videos: [], uploading: false, generating: false, activeJobId: null, poll: null, checking: false, config: null };
const usd = n => "US$ " + Number(n || 0).toFixed(2);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
async function api(url, options = {}) {
  const response = await fetch(url, { headers: { "Content-Type":"application/json" }, ...options, body: options.body ? JSON.stringify(options.body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.erro || "Erro HTTP " + response.status); error.status = response.status; error.data = data; throw error; }
  return data;
}
function duration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video"), url = URL.createObjectURL(file);
    video.preload = "metadata";
    const stop = () => { clearTimeout(timer); video.onloadedmetadata=null; video.onerror=null; video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); };
    const timer = setTimeout(() => { stop(); reject(new Error("Tempo esgotado ao ler o vídeo. Verifique o formato ou converta para MP4.")); }, 15000);
    video.onloadedmetadata = () => { const seconds = video.duration; stop(); resolve(seconds); };
    video.onerror = () => { stop(); reject(new Error("Não foi possível ler a duração deste vídeo.")); };
    video.src = url;
  });
}
function readDataUrl(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo.")); reader.readAsDataURL(file);
  });
}
async function upload(file) {
  if (file.size > 55 * 1024 * 1024) throw new Error(file.name + ": arquivo acima de 55 MB.");
  const ext = file.name.split(".").pop().toLowerCase();
  if (!["mp4","mov","webm"].includes(ext)) throw new Error(file.name + ": use MP4, MOV ou WEBM.");
  return api("/api/upload", { method:"POST", body:{ nome:file.name, dados:await readDataUrl(file) } });
}
function estimate() {
  const duration = Number($("#ref-duration").value), quality = $("#ref-quality").value;
  const rate = state.config?.qualidades?.[quality]?.usdPorSeg || 0;
  return { duration, quality, total:duration*rate };
}
function update() {
  const e=estimate(), test=$("#ref-test").checked;
  $("#ref-count").textContent=state.videos.length+"/3";
  $("#ref-add").hidden=state.videos.length>=3 || state.uploading;
  $("#ref-estimate").textContent=(test?"Simulação gratuita":"Estimativa: "+usd(e.total))+" · "+e.duration+"s · "+e.quality.toUpperCase();
  const invalid=!state.config || !state.videos.length || state.videos.some(v=>v.duration>15) || !$("#ref-prompt").value.trim();
  $("#ref-generate").disabled=state.uploading || state.generating || !!state.activeJobId || invalid;
  $("#ref-generate").textContent=state.generating?"Enviando…":state.activeJobId?"Aguardando geração…":test?"Simular (grátis)":"Gerar vídeo · "+usd(e.total);
}
function renderFiles() {
  $("#ref-files").innerHTML=state.videos.map((v,i)=>`<div class="ref-file"><video src="${esc(v.url)}" controls muted playsinline preload="metadata"></video><button class="tirar" type="button" data-remove="${i}" aria-label="Remover vídeo">✕</button><div class="ref-file-meta">${esc(v.name)}<br>${v.duration.toFixed(1)}s · ${(v.size/1048576).toFixed(1)} MB${v.duration>15?'<br><strong style="color:var(--erro)">Máximo 15s</strong>':''}</div></div>`).join("");
  document.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{state.videos.splice(Number(b.dataset.remove),1);renderFiles();update();});
}
async function addFiles(files) {
  const incoming=[...files];
  if(state.uploading || state.generating) return;
  clearError();
  if(state.videos.length+incoming.length>3){showError("Você pode enviar no máximo 3 vídeos.");return;}
  state.uploading=true;$("#ref-upload-status").textContent="Enviando e verificando vídeos…";update();
  try {
    for(const file of incoming){
      if(file.size>55*1024*1024)throw new Error(file.name+": arquivo acima de 55 MB.");
      if(!/\.(mp4|mov|webm)$/i.test(file.name))throw new Error(file.name+": use MP4, MOV ou WEBM.");
      const seconds=await duration(file);
      if(!Number.isFinite(seconds)||seconds<=0)throw new Error(file.name+": duração inválida.");
      if(seconds>15)throw new Error(file.name+": o limite é de 15 segundos por vídeo.");
      const uploaded=await upload(file);
      state.videos.push({name:file.name,file:uploaded.arquivo,url:uploaded.url,duration:seconds,size:file.size});
    }
    $("#ref-upload-status").textContent="Upload concluído.";
  } catch(error){showError(error.message);$("#ref-upload-status").textContent="Não foi possível concluir o upload.";}
  finally{state.uploading=false;$("#ref-input").value="";renderFiles();update();}
}
function showError(message){const el=$("#ref-error");el.textContent=message;el.hidden=false;}
function clearError(){$("#ref-error").hidden=true;$("#ref-error").textContent="";}
async function generate(){
  clearError();
  if(state.generating || state.uploading || state.activeJobId) return;
  if(!state.videos.length||state.videos.some(v=>v.duration>15))return showError("Adicione ao menos um vídeo de referência de até 15 segundos.");
  const prompt=$("#ref-prompt").value.trim();if(!prompt)return showError("Escreva a instrução para a IA.");
  const e=estimate(),mock=$("#ref-test").checked;
  if(!window.confirm((mock?"Executar uma simulação gratuita?":"Enviar para geração real por "+usd(e.total)+"?")+"\n\n"+state.videos.length+" vídeo(s) · "+e.duration+"s · "+e.quality.toUpperCase()))return;
  state.generating=true;update();
  try{
    const lab={titulo:$("#ref-title").value.trim()||"Reference-to-Video",modo:"referencia",videos:state.videos.map(v=>v.file),duracoes:state.videos.map(v=>v.duration),imagens:[],instrucao:prompt,realismo:$("#ref-realism").checked,duracao:e.duration,qualidade:e.quality,formato:$("#ref-format").value,acabamento:"off"};
    let result;
    try { result=await api("/api/lab",{method:"POST",body:{lab,mock}}); }
    catch(error) {
      if(error.status===409 && error.data?.duplicado && error.data?.id) {
        $("#ref-result").hidden=false;
        showError("Este pedido já foi enviado recentemente. Retomando o projeto existente.");
        poll(error.data.id);
        return;
      }
      throw error;
    }
    $("#ref-result").hidden=false;
    poll(result.id);
  }catch(error){showError(error.message);}
  finally{state.generating=false;update();}
}
function renderResult(project){
  const box=$("#ref-result"),title=esc(project.plano?.titulo||"Reference-to-Video"),running=project.rodando||project.status==="gerando",test=String(project.id||"").endsWith("-teste");
  box.innerHTML=`<div class="ref-result-head"><h2>Resultado</h2><span class="status ${running?"gerando":project.status==="pronto"?"pronto":"erro"}">${running?"Gerando…":project.status==="pronto"?"Pronto":"Erro"}</span></div><h3>${title}</h3>${project.final&&!test?`<video class="ref-result-video" src="/arquivos/${encodeURIComponent(project.id)}/${encodeURIComponent(project.final)}" controls playsinline></video><a class="botao-sec" href="/arquivos/${encodeURIComponent(project.id)}/${encodeURIComponent(project.final)}" download="reference-video.mp4">Baixar vídeo</a>`:test&&project.status==="pronto"?'<p class="ok-msg">Simulação concluída. Nenhum vídeo real foi gerado.</p>':""}${project.erro?`<div class="risco erro">${esc(project.erro)}</div>`:""}<p class="ref-result-log">${esc((project.log||[]).slice(-5).map(x=>x.msg).join("\n"))}</p>`;
}
async function poll(id){
  clearInterval(state.poll);
  state.activeJobId=id;
  try { localStorage.setItem("gravei-reference-active-job",id); } catch {}
  update();
  const finish=()=>{
    clearInterval(state.poll); state.poll=null; state.activeJobId=null;
    try { localStorage.removeItem("gravei-reference-active-job"); } catch {}
    update();
  };
  const check=async()=>{
    if(state.checking || state.activeJobId!==id) return;
    state.checking=true;
    try {
      const project=await api("/api/projetos/"+encodeURIComponent(id));
      if(state.activeJobId!==id) return;
      $("#ref-result").hidden=false; renderResult(project);
      if(!project.rodando && project.status==="gerando") {
        finish();
        showError("A geração foi interrompida. Abra 'Meus vídeos' na página inicial para retomar este projeto.");
      } else if(!project.rodando && project.status!=="gerando") finish();
    } catch(error) {
      if(state.activeJobId!==id) return;
      clearInterval(state.poll); state.poll=null; state.activeJobId=null;
      if(error.status===404) {
        try { localStorage.removeItem("gravei-reference-active-job"); } catch {}
        showError("Projeto não encontrado. Você pode enviar uma nova geração.");
      } else showError("Falha ao consultar o projeto. Recarregue para tentar novamente: "+error.message);
      update();
    } finally { state.checking=false; }
  };
  await check();
  if(state.activeJobId===id) state.poll=setInterval(check,3000);
}
async function startApp(){
  try {
    state.config=await api("/api/config"); update();
    let saved=null; try { saved=localStorage.getItem("gravei-reference-active-job"); } catch {}
    if(saved && /^lab-[\w-]+$/.test(saved)) { $("#ref-result").hidden=false; poll(saved); }
  } catch(error) { showError("Não foi possível carregar as configurações: "+error.message); }
}
$("#ref-add").onclick=()=>$("#ref-input").click();
$("#ref-input").onchange=e=>addFiles(e.target.files);
$("#ref-generate").onclick=generate;
["#ref-prompt","#ref-duration","#ref-quality","#ref-format","#ref-test"].forEach(selector=>$(selector).addEventListener("input",update));
$("#ref-realism").onchange=update;
startApp();
