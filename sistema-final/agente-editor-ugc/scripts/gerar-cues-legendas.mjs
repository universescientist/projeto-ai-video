#!/usr/bin/env node
// Gera legendas curtas sincronizadas a partir de words[] do Whisper para QUALQUER duração.
import fs from "node:fs/promises";
import path from "node:path";
const argv=process.argv.slice(2),[file,jsonFile,srtFile]=argv.slice(0,3);
if(!file||!jsonFile||!srtFile)throw Error("Uso: captions.mjs whisper.json cues.json captions.srt [--duration=35.8] [--boundaries=5.4,15.4]");
const flags=Object.fromEntries(argv.slice(3).filter(x=>x.startsWith("--")&&x.includes("=")).map(x=>{const i=x.indexOf("=");return[x.slice(2,i),x.slice(i+1)]}));
const data=JSON.parse(await fs.readFile(file,"utf8"));
const words=(data.words||[]).map((w,i)=>({start:Number(w.start),end:Number(w.end),word:String(w.word||"").trim(),i})).filter(w=>w.word&&Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.end>=w.start);
if(words.length<1)throw Error("Transcrição sem words[]; use Whisper com timestamps por palavra.");
const boundaries=(flags.boundaries||"").split(",").filter(Boolean).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
const duration=Number(flags.duration)||Math.max(...words.map(w=>w.end))+0.2;
if(!Number.isFinite(duration)||duration<=0)throw Error("Duração inválida");
const sceneAt=t=>boundaries.findIndex(v=>t<v-0.10);
const sceneOf=t=>{const ix=sceneAt(t);return ix<0?boundaries.length+1:ix+1};
const cues=[];let group=[];
function flush(){
 if(!group.length)return;
 const first=group[0],last=group.at(-1),scene=sceneOf(first.start);
 const next=words[last.i+1],nextInScene=next&&sceneOf(next.start)===scene;
 const endBound=boundaries[scene-1]||duration;
 const start=Math.max(0,first.start-0.05);
 let end=Math.min(duration,endBound-0.03,last.end+0.12);
 if(nextInScene)end=Math.min(end,next.start-0.03);
 end=Math.max(start+0.16,end);
 const text=group.map(w=>w.word).join(" ").replace(/\s+([,.?!:;])/g,"$1").replace(/\bBio\b/g,"bio");
 cues.push({start:+start.toFixed(3),end:+end.toFixed(3),text,scene});
 group=[];
}
for(const w of words){
 const prev=group.at(-1);
 const proposed=(group.map(x=>x.word).join(" ")+" "+w.word).trim();
 if(prev && (sceneOf(prev.start)!==sceneOf(w.start)||w.start-prev.end>0.43||proposed.length>32||group.length>=6||w.end-group[0].start>2.3))flush();
 group.push(w);
 if(/[.!?…]$/.test(w.word)&&group.length>=2)flush();
}
flush();
// O ASR pode atribuir palavras consecutivas com tempos levemente sobrepostos.
// Ajustar a janela visual entre dois cues, SEM editar ou inventar timestamps do áudio.
for(let i=1;i<cues.length;i++){
 const prev=cues[i-1],now=cues[i];
 if(now.start<prev.end+0.025){
  const cut=Math.max(prev.start+0.10,Math.min(now.start-0.018,prev.end));
  if(cut>prev.start)prev.end=+cut.toFixed(3);
  if(now.start<prev.end+0.005)now.start=+(prev.end+0.008).toFixed(3);
 }
}
for(let i=0;i<cues.length;i++){
 const x=cues[i];
 if(x.end>duration+0.01||x.start<0||x.end<=x.start)throw Error("Timestamp inválido "+JSON.stringify(x));
 if(i&&x.start<cues[i-1].end-0.001)throw Error("Legendas sobrepostas após ajuste");
}
function tc(t){
 const ms=Math.round(t*1000);
 return[String(Math.floor(ms/3600000)).padStart(2,"0"),String(Math.floor(ms/60000)%60).padStart(2,"0"),String(Math.floor(ms/1000)%60).padStart(2,"0")].join(":")+","+String(ms%1000).padStart(3,"0");
}
const srt=cues.map((x,i)=>[i+1,tc(x.start)+" --> "+tc(x.end),x.text,""].join("\n")).join("\n");
await fs.mkdir(path.dirname(path.resolve(jsonFile)),{recursive:true});
await fs.writeFile(jsonFile,JSON.stringify({duration,source:"Whisper words[]",style:"SF Pro, branco semibold, contorno leve, lower safe zone",cues},null,2));
await fs.writeFile(srtFile,srt);
console.log("LEGENDAS_OK",JSON.stringify({itens:cues.length,duracao:duration,cenas:new Set(cues.map(x=>x.scene)).size,json:jsonFile,srt:srtFile}));
