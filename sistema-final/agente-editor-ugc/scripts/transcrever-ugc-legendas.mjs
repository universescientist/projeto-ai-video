#!/usr/bin/env node
// Extrai timestamps REAIS (por palavra) usando Groq Whisper; não gera novas cenas.
import fs from "node:fs/promises";
import path from "node:path";
const [input,output]=process.argv.slice(2);
if (!input||!output) throw Error("Uso: transcrever.mjs audio.m4a transcricao.json");
if(!process.env.GROQ_KEY && typeof process.loadEnvFile==="function"){
 for(const f of [path.resolve(".env"),path.resolve(import.meta.dirname,"../../.env"),path.resolve(import.meta.dirname,".env")]){
  try{process.loadEnvFile(f)}catch{}
  if(process.env.GROQ_KEY)break;
 }
}
if(!process.env.GROQ_KEY)throw Error("GROQ_KEY não configurada. Sem API, use um JSON/SRT já preparado; NUNCA inventar timestamps.");
const bytes=await fs.readFile(input);
if(bytes.length>24*1024*1024)throw Error("Arquivo >24MB. Recorte o áudio em segmentos antes da transcrição.");
const mime={".m4a":"audio/mp4",".mp3":"audio/mpeg",".mp4":"video/mp4",".wav":"audio/wav",".aiff":"audio/aiff",".ogg":"audio/ogg"}[path.extname(input).toLowerCase()]||"application/octet-stream";
const body=new FormData();
body.set("file",new Blob([bytes],{type:mime}),path.basename(input));
body.set("model","whisper-large-v3-turbo");
body.set("language",process.env.UGC_TRANSCRIBE_LANGUAGE||"pt");
body.set("response_format","verbose_json");
body.set("temperature","0");
body.append("timestamp_granularities[]","word");
body.append("timestamp_granularities[]","segment");
const response=await fetch("https://api.groq.com/openai/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+process.env.GROQ_KEY},body});
const raw=await response.text();
if(!response.ok)throw Error("Transcrição falhou HTTP "+response.status+": "+raw.slice(0,400));
const result=JSON.parse(raw);
if(!Array.isArray(result.words)||result.words.length===0)throw Error("Resposta sem tempos por palavra; não é seguro gerar legenda sincronizada.");
await fs.mkdir(path.dirname(path.resolve(output)),{recursive:true});
await fs.writeFile(output,JSON.stringify(result,null,2));
console.log("TRANSCRICAO_OK",JSON.stringify({arquivo:output,palavras:result.words.length,segmentos:result.segments?.length||0}));
