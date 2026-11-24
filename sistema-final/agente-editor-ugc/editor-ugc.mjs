#!/usr/bin/env node
// Agente Editor UGC — CLI universal local macOS, acionado pelo Autonomous.
// Mantém os originais intactos; Swift nativo para motion, edição, mixagem e QA.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS=path.join(ROOT,"scripts"),BIN=path.join(ROOT,"bin");
const argv=process.argv.slice(2),cmd=argv.shift()||"help";
const flags=new Map(),positional=[];
for(let i=0;i<argv.length;i++){
 const x=argv[i];
 if(x.startsWith("--")){
  const equals=x.indexOf("=");
  if(equals>0){flags.set(x.slice(2,equals),x.slice(equals+1));continue;}
  const key=x.slice(2),next=argv[i+1];
  if(next && !next.startsWith("--")){flags.set(key,next);i++;}else flags.set(key,true);
 }else positional.push(x);
}
const f=(n,defaultValue)=>flags.has(n)?flags.get(n):defaultValue;
const req=(n,where=0)=>{const val=positional[where]||f(n);if(!val)throw Error("Parâmetro obrigatório: "+n);return String(val)};
const exists=async p=>fs.stat(p).then(()=>true,()=>false);
function absolute(p){return path.resolve(String(p))}
function reference(p,manifest){return path.isAbsolute(p)?p:path.resolve(path.dirname(manifest),p)}
async function exec(command,args=[],capture=false){
 return await new Promise((resolve,reject)=>{
  const child=spawn(command,args,{cwd:ROOT,env:process.env,stdio:capture?["ignore","pipe","pipe"]:"inherit"});
  let out="",err="";
  if(capture){
   child.stdout.on("data",b=>out+=b.toString());
   child.stderr.on("data",b=>err+=b.toString());
  }
  const timer=setTimeout(()=>{child.kill("SIGTERM")},10*60*1000);
  child.on("error",e=>{clearTimeout(timer);reject(e)});
  child.on("close",code=>{clearTimeout(timer);
   if(code===0)resolve(out.trim());
   else reject(Error(command+" falhou ("+code+"): "+(err||out).slice(-1400)));
  });
 });
}
async function swift(name,args=[],capture=false){
 const src=path.join(SCRIPTS,name+".swift"),binary=path.join(BIN,name);
 if(!(await exists(src)))throw Error("Swift script ausente "+name);
 await fs.mkdir(BIN,{recursive:true});
 const a=await fs.stat(src),b=await fs.stat(binary).catch(()=>null);
 if(!b||b.mtimeMs<a.mtimeMs){
  console.log("COMPILANDO",name);
  await exec("swiftc",["-O",src,"-o",binary]);
  await fs.chmod(binary,0o755);
 }
 return exec(binary,args.map(String),capture);
}
const json=async p=>JSON.parse(await fs.readFile(p,"utf8"));
const save=async(p,data)=>{await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(data,null,2))};
async function meta(p){
 const out=await swift("metadata",[p],true);
 const line=out.split("\n").at(-1);return JSON.parse(line);
}
async function validate(p){
 const m=await meta(p),stat=await fs.stat(p);
 if(!m.hasVideo||m.duration<0.3||stat.size<1000)throw Error("Arquivo vídeo inválido: "+p);
 return {...m,bytes:stat.size};
}
async function silenceWav(dest,seconds){
 const rate=48000,ch=2,bits=16,frames=Math.ceil(seconds*rate);
 const dataBytes=frames*ch*(bits/8);
 const head=Buffer.alloc(44);
 head.write("RIFF",0);head.writeUInt32LE(dataBytes+36,4);head.write("WAVEfmt ",8);
 head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(ch,22);
 head.writeUInt32LE(rate,24);head.writeUInt32LE(rate*ch*bits/8,28);head.writeUInt16LE(ch*bits/8,32);head.writeUInt16LE(bits,34);
 head.write("data",36);head.writeUInt32LE(dataBytes,40);
 const handle=await fs.open(dest,"w");
 try{
  await handle.write(head);
  let remaining=dataBytes;const chunk=Buffer.alloc(128*1024);
  while(remaining>0){const n=Math.min(chunk.length,remaining);await handle.write(chunk,0,n);remaining-=n;}
 }finally{await handle.close()}
}
function loadProjectEnv(){
 // O projeto Gravei armazena a .env fora desta skill. Nunca copiar segredos para o pacote.
 if(process.env.GROQ_KEY)return;
 if(typeof process.loadEnvFile==="function"){
  for(const p of [path.resolve(ROOT,"../.env"),path.resolve(ROOT,".env"),path.resolve(".env")]){
   try{process.loadEnvFile(p)}catch{}
   if(process.env.GROQ_KEY)break;
  }
 }
}
async function callNode(name,args=[]){return exec(process.execPath,[path.join(SCRIPTS,name+".mjs"),...args])}
async function status(){
 const scripts=(await fs.readdir(SCRIPTS)).filter(x=>x.endsWith(".swift")||x.endsWith(".mjs"));
 loadProjectEnv();
 console.log(JSON.stringify({skill:ROOT,node:process.version,platform:process.platform,architecture:process.arch,swiftScripts:scripts.filter(x=>x.endsWith(".swift")).length,nodeScripts:scripts.filter(x=>x.endsWith(".mjs")).length,groqConfigured:!!process.env.GROQ_KEY,autonomousRequired:true,description:"Editor local; não gera vídeos de influencer nem consome API sem comando explícito."},null,2));
 if(process.platform!=="darwin")throw Error("AVFoundation precisa do macOS.");
 await exec("swiftc",["--version"]);
}
async function runJob(manifestPath){
 const manifest=absolute(manifestPath);
 const project=await json(manifest);
 if(!Array.isArray(project.scenes)||project.scenes.length<1||project.scenes.length>30)throw Error("Manifest deve conter scenes[] com 1 a 30 itens.");
 const slug=String(project.name||"video").normalize("NFKD").replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,55);
 const dest=project.output?reference(project.output,manifest):path.join(ROOT,"output",slug+".mp4");
 const planned=project.scenes.map((s,i)=>{
  if(!["video","phone","motion"].includes(s.kind))throw Error("Cena "+(i+1)+": kind inválido (video, phone, motion)");
  const media=s.kind==="video"?"file":"image";
  if(!s[media])throw Error("Cena "+(i+1)+": campo "+media+" obrigatório");
  if(s.kind==="motion"&&!s.preset)throw Error("Cena "+(i+1)+": motion exige preset JSON");
  return {number:i+1,kind:s.kind,source:reference(s[media],manifest),speed:s.speed||1,hasVoice:!!s.voice,hasNotification:!!s.notification,hasZoom:!!s.zoom};
 });
 // Hash de conteúdo lógico + assinatura dos assets. Trocar o mesmo MP4 ou preset
 // deve invalidar caches automaticamente; evitar entregar intermediários antigos.
 const paths=[manifest,fileURLToPath(import.meta.url)];
 // Uma mudança no motor também invalida intermediários previamente renderizados.
 for(const item of (await fs.readdir(SCRIPTS)))if(item.endsWith(".swift")||item.endsWith(".mjs"))paths.push(path.join(SCRIPTS,item));
 for(const s of project.scenes)
  for(const key of ["file","image","preset","voice","voicePreset","notification","zoom"])
   if(s[key])paths.push(reference(s[key],manifest));
 if(project.captions?.file)paths.push(reference(project.captions.file,manifest));
 const snapshot=[];
 for(const p of [...new Set(paths)]){
  const st=await fs.stat(p).catch(()=>null);
  if(!st?.isFile())throw Error("Asset ou preset ausente: "+p);
  snapshot.push([p,st.size,Math.round(st.mtimeMs)]);
 }
 const signature=crypto.createHash("sha256").update(JSON.stringify(project)).update(JSON.stringify(snapshot)).digest("hex").slice(0,10);
 const work=path.join(ROOT,"output",slug+"-"+signature);
 console.log("PLANO_DE_EDICAO",JSON.stringify({nome:slug,destino:dest,assinatura:signature,cenas:planned,legendas:project.captions||false,velocidadeFinalObrigatoria:1.3}));
 if(f("dry-run",false))return;
 if(await exists(dest)&&!f("force",false))throw Error("O resultado já existe. Use outro nome de saída ou --force; nenhum arquivo aprovado será sobrescrito.");
 await fs.mkdir(work,{recursive:true});
 const edited=[],timings=[];
 for(let i=0;i<project.scenes.length;i++){
  const s=project.scenes[i],n=i+1,stem=path.join(work,"cena-"+String(n).padStart(2,"0"));
  let current=planned[i].source;
  console.log("EDITANDO_CENA",n,s.kind);
  if(s.kind==="phone"){
   const next=stem+"-phone.mp4",args=[current,next];
   if(s.preset)args.push(reference(s.preset,manifest));
   if(!(await exists(next)))await swift("render-ugc-painel",args);
   current=next;
  }else if(s.kind==="motion"){
   if(!s.preset)throw Error("Cena motion requer preset JSON.");
   const next=stem+"-motion.mp4";
   if(!(await exists(next)))await swift("motion-imagem",[current,reference(s.preset,manifest),next]);
   current=next;
  }
  if(s.zoom){
   const next=stem+"-zoom.mp4";
   if(!(await exists(next)))await swift("zoom-corte",[current,reference(s.zoom,manifest),next]);
   current=next;
  }
  if(s.notification){
   const next=stem+"-notification.mp4";
   if(!(await exists(next)))await swift("notificacao",[current,reference(s.notification,manifest),next]);
   current=next;
  }
  if(s.speed&&Number(s.speed)!==1){
   const speed=Number(s.speed);
   if(!Number.isFinite(speed)||speed<=1||speed>2)throw Error("speed deve ser 1 ou entre 1 e 2");
   const next=stem+"-speed.mp4";
   if(!(await exists(next)))await swift("velocidade-video",[current,next,speed]);
   current=next;
  }
  if(s.voice){
   const next=stem+"-voice.mp4",args=[current,reference(s.voice,manifest),next];
   if(s.voicePreset)args.push(reference(s.voicePreset,manifest));
   if(!(await exists(next)))await swift("mixar-voz",args);
   current=next;
  }
  let m=await validate(current);
  if(!m.hasAudio){
   const next=stem+"-silence.mp4",wav=stem+"-silence.wav";
   if(!(await exists(next))){
    await silenceWav(wav,m.duration);
    await swift("mixar-voz",[current,wav,next]);
   }
   current=next;m=await validate(current);
  }
  if(!m.hasAudio||m.audioDuration<m.duration-0.5)throw Error("Cena "+n+" sem áudio válido para concatenação.");
  edited.push(current);timings.push(m.duration);
 }
 const raw=path.join(work,"mix-bruto.mp4");
 if(!(await exists(raw))){
  if(edited.length===1)await fs.copyFile(edited[0],raw);
  else await swift("montagem",[raw,...edited]);
 }
 const aac=path.join(work,"audio-final-normalizado.m4a"),normalized=path.join(work,"mix-normalizado.mp4");
 if(!(await exists(normalized)))await swift("reparar-audio-ugc",[raw,aac,normalized]);
 const expected=timings.reduce((a,b)=>a+b,0);
 let m=await validate(normalized);
 if(Math.abs(m.duration-expected)>0.50||!m.hasAudio||Math.abs((m.audioDuration||0)-m.duration)>0.25)throw Error("QA falhou: vídeo e faixa AAC fora de sincronismo. "+JSON.stringify({m,expected}));
 let final=normalized,subtitles=null;
 if(project.captions===true||project.captions==="auto"||project.captions?.mode==="auto"){
  loadProjectEnv();
  if(!process.env.GROQ_KEY)throw Error("Para captions:auto, configure GROQ_KEY, ou forneça captions.json com word timestamps.");
  const audio=path.join(work,"audio-transcricao.m4a"),transcription=path.join(work,"transcricao.json");
  if(!(await exists(audio)))await swift("extrair-audio",[normalized,audio]);
  if(!(await exists(transcription)))await callNode("transcrever-ugc-legendas",[audio,transcription]);
  const cueFile=path.join(work,"legendas.json"),srt=path.join(work,"legendas.srt");
  const boundaries=[];let elapsed=0;for(const t of timings){elapsed+=t;boundaries.push(+elapsed.toFixed(3))}
  if(!(await exists(cueFile)))await callNode("gerar-cues-legendas",[transcription,cueFile,srt,"--duration="+m.duration,"--boundaries="+boundaries.join(",")]);
  const captioned=path.join(work,"legendas-queimadas.mp4");
  if(!(await exists(captioned)))await swift("legendar-ugc",[normalized,cueFile,captioned]);
  final=captioned;subtitles={json:cueFile,srt,transcricao:transcription};
 }else if(project.captions?.file){
  const cueFile=reference(project.captions.file,manifest),captioned=path.join(work,"legendas-fornecidas.mp4");
  if(!(await exists(captioned)))await swift("legendar-ugc",[normalized,cueFile,captioned]);
  final=captioned;subtitles={json:cueFile};
 }
 m=await validate(final);
 if(Math.abs(m.duration-expected)>0.50||!m.hasAudio||Math.abs((m.audioDuration||0)-m.duration)>0.25)throw Error("QA 1x falhou: "+JSON.stringify(m));
 // REGRA PERMANENTE DO GRAVEI: finalizar TODO o vídeo a 1,3x, com pitch natural.
 // Legendas são queimadas ANTES da aceleração, para manter sincronia perfeita.
 // O original 1,0x permanece preservado como artefato de correção.
 const originalFinal1x=final,originalMeta1x=m,globalSpeed=1.3;
 const sped=path.join(work,"montagem-final-1p3x.mp4");
 const spedAAC=path.join(work,"montagem-final-1p3x-audio.m4a");
 const spedCompatible=path.join(work,"montagem-final-1p3x-aac.mp4");
 if(!(await exists(sped)))await swift("velocidade-video",[originalFinal1x,sped,globalSpeed]);
 // Segundo remux para garantir AAC LC contínuo e compatível com o navegador.
 if(!(await exists(spedCompatible)))await swift("reparar-audio-ugc",[sped,spedAAC,spedCompatible]);
 final=spedCompatible;
 m=await validate(final);
 const finalExpected=expected/globalSpeed;
 if(Math.abs(m.duration-finalExpected)>0.5||!m.hasAudio||Math.abs((m.audioDuration||0)-m.duration)>0.25)throw Error("QA final 1,3x falhou: "+JSON.stringify({meta:m,duracaoEsperada:finalExpected}));
 const sheet=path.join(work,"revisao-visual.jpg");
 if(!(await exists(sheet)))await swift("contact-sheet",[final,sheet,project.qaFrames||12,1000]);
 const audioQA=await swift("inspecionar-audio-ugc",[final],true);
 const silentSeconds=[...audioQA.matchAll(/SEC_(\d+) rmsDbFS=([\-\d.]+)/g)].map(x=>({s:Number(x[1]),db:Number(x[2])})).filter(x=>x.db<-80);
 const report={
  skill:"agente-editor-ugc",name:slug,input:manifest,createdAt:new Date().toISOString(),
  output:dest,sourceScenarios:planned,segments:timings,expectedSeconds:finalExpected,sourceDuration1x:expected,original1x:{file:originalFinal1x,metadata:originalMeta1x},finalSpeed:globalSpeed,pitchPreserved:true,metadata:m,
  audio:{codecGoal:"AAC LC stereo 48k, single continuous timeline",hasAudio:m.hasAudio,audioDuration:m.audioDuration,silentSeconds},
  visual:{contactSheet:sheet,samples:project.qaFrames||12,humanApprovalRequired:true},
  captions:subtitles,verified:{tech:true,subjectiveVoice:false,semanticCoherence:false,browserPlayback:false},
  estimatedNewGenerationCostUSD:0,transcriptionAPIUsed:project.captions===true||project.captions==="auto"||project.captions?.mode==="auto",transcriptionAPICost:"não auditado; quando captions:auto é solicitado, Groq pode cobrar",notes:"Edição local; não cobra fal.ai/ElevenLabs. Groq só é chamado com captions:auto."
 };
 await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(final,dest);
 const reportPath=path.join(work,"relatorio-qa.json");await save(reportPath,report);
 console.log("EDITOR_UGC_SUCCESS",JSON.stringify({video:dest,duration:m.duration,original1x:originalFinal1x,finalSpeed:globalSpeed,pitchPreserved:true,report:reportPath,preview:sheet,captions:subtitles,alertasSilencio:silentSeconds.length,techValidated:true}));
}

try {
 switch(cmd){
  case "help":
   console.log(`AGENTE EDITOR UGC — via Autonomous, macOS
  node editor-ugc.mjs doctor
  node editor-ugc.mjs inspect --file /path/video.mp4
  node editor-ugc.mjs run --job ./examples/ugc-job.exemplo.json [--dry-run] [--force]
  node editor-ugc.mjs phone --image tela.png --preset templates/phone-premium.json --out demo.mp4
  node editor-ugc.mjs motion --image produto.png --preset templates/motion-produto.json --out animacao.mp4
  node editor-ugc.mjs notify --video cena.mp4 --preset templates/notificacao.json --out aviso.mp4
  node editor-ugc.mjs zoom --video cena.mp4 --preset templates/zoom-corte.json --out destaque.mp4
  node editor-ugc.mjs voice --video cena.mp4 --audio narracao.mp3 --out cena-narrada.mp4
  node editor-ugc.mjs speed --video cena.mp4 --factor 1.3 --out cena-rapida.mp4
  node editor-ugc.mjs trim --video cena.mp4 --start 2 --duration 4 --out trecho.mp4
  node editor-ugc.mjs finish --video cena.mp4 --sigma 0.35 --grain 0.02 --out acabado.mp4
  node editor-ugc.mjs frame --video cena.mp4 --out ultimo-quadro.jpg
  node editor-ugc.mjs proxy --video cena.mp4 --out proxy-analise.mp4
  node editor-ugc.mjs concat --videos cena1.mp4,cena2.mp4 --out final-bruto.mp4
  node editor-ugc.mjs normalize --video final-bruto.mp4 --out final-compativel.mp4
  node editor-ugc.mjs transcribe --audio audio.m4a --out transcript.json
  node editor-ugc.mjs captions --transcript transcript.json --out-prefix legendas --duration 35.8
  node editor-ugc.mjs burn --video video.mp4 --cues legendas.json --out legendado.mp4
  node editor-ugc.mjs sheet --video video.mp4 --out revisao.jpg
  node editor-ugc.mjs extract --video video.mp4 --out audio.m4a
  node editor-ugc.mjs audio-qa --video video.mp4
  node editor-ugc.mjs video-info --video video.mp4
CLI local, sem geração de avatar; a produção com IA é feita fora desta skill.
`);
   break;
  case "doctor": await status();break;
  case "run": await runJob(req("job"));break;
  case "inspect":{
   const p=absolute(req("file")),m=await validate(p);
   console.log("VIDEO_METADATA",JSON.stringify(m,null,2));
   if(m.hasAudio)console.log(await swift("inspecionar-audio-ugc",[p],true));
   break;
  }
  case "video-info":console.log(JSON.stringify(await validate(absolute(req("video"))),null,2));break;
  case "audio-qa":console.log(await swift("inspecionar-audio-ugc",[absolute(req("video"))],true));break;
  case "phone":{
   const args=[absolute(req("image")),absolute(req("out"))];
   if(f("preset"))args.push(absolute(f("preset")));
   await swift("render-ugc-painel",args);break;
  }
  case "motion":await swift("motion-imagem",[absolute(req("image")),absolute(req("preset")),absolute(req("out"))]);break;
  case "notify":await swift("notificacao",[absolute(req("video")),absolute(req("preset")),absolute(req("out"))]);break;
  case "zoom":await swift("zoom-corte",[absolute(req("video")),absolute(req("preset")),absolute(req("out"))]);break;
  case "speed":await swift("velocidade-video",[absolute(req("video")),absolute(req("out")),String(f("factor",1.3))]);break;
  case "trim":await swift("cortar",[absolute(req("video")),absolute(req("out")),Number(f("duration",NaN)),Number(f("start",0))]);break;
  case "finish":await swift("acabamento",[absolute(req("video")),absolute(req("out")),Number(f("sigma",0.4)),Number(f("grain",0.01))]);break;
  case "frame":await swift("frame-final",[absolute(req("video")),absolute(req("out"))]);break;
  case "proxy":await swift("proxy",[absolute(req("video")),absolute(req("out"))]);break;
  case "voice":{
   const args=[absolute(req("video")),absolute(req("audio")),absolute(req("out"))];
   if(f("preset"))args.push(absolute(f("preset")));
   await swift("mixar-voz",args);break;
  }
  case "concat":{
   const files=String(req("videos")).split(",").map(absolute);
   if(files.length<2)throw Error("Passe pelo menos dois vídeos em --videos");
   await swift("montagem",[absolute(req("out")),...files]);console.log("ATENÇÃO: rode 'normalize' após concatenar codecs diferentes.");break;
  }
  case "normalize":{
   const dest=absolute(req("out")),aac=dest.replace(/\.mp4$/i,".m4a");
   await swift("reparar-audio-ugc",[absolute(req("video")),aac,dest]);break;
  }
  case "extract":await swift("extrair-audio",[absolute(req("video")),absolute(req("out"))]);break;
  case "transcribe":loadProjectEnv();await callNode("transcrever-ugc-legendas",[absolute(req("audio")),absolute(req("out"))]);break;
  case "captions":{
   const prefix=absolute(req("out-prefix"));
   const args=[absolute(req("transcript")),prefix+".json",prefix+".srt"];
   if(f("duration"))args.push("--duration="+f("duration"));
   if(f("boundaries"))args.push("--boundaries="+f("boundaries"));
   await callNode("gerar-cues-legendas",args);break;
  }
  case "burn":await swift("legendar-ugc",[absolute(req("video")),absolute(req("cues")),absolute(req("out"))]);break;
  case "sheet":await swift("contact-sheet",[absolute(req("video")),absolute(req("out")),Number(f("frames",12)),Number(f("width",1000))]);break;
  default:throw Error("Comando não reconhecido: "+cmd+". Use help.");
 }
}catch(e){console.error("EDITOR_UGC_ERROR",e.message);process.exitCode=1}
