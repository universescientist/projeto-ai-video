// Transcrição e alinhamento por palavra via Groq Whisper (sem expor token).
// Uso: node tools/transcrever-ugc-legendas.mjs audio.m4a words.json
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error("Uso: audio.m4a words.json");
if(!process.env.GROQ_KEY)throw Error("GROQ_KEY ausente");
const audio=await fs.readFile(input);
const form=new FormData();
form.set("file",new Blob([audio],{type:"audio/mp4"}),path.basename(input));
form.set("model","whisper-large-v3-turbo");
form.set("language","pt");
form.set("temperature","0");
form.set("response_format","verbose_json");
form.append("timestamp_granularities[]","word");
form.append("timestamp_granularities[]","segment");
const r=await fetch("https://api.groq.com/openai/v1/audio/transcriptions",{
 method:"POST",headers:{Authorization:"Bearer "+process.env.GROQ_KEY},body:form
});
const raw=await r.text();
if(!r.ok)throw Error("Groq transcrição HTTP "+r.status+": "+raw.slice(0,500));
const data=JSON.parse(raw);
await fs.writeFile(output,JSON.stringify(data,null,2));
console.log("TRANSCRIPTION_OK",JSON.stringify({
 text:data.text,wordCount:data.words?.length||0,
 segmentCount:data.segments?.length||0,
 words:data.words?.map(w=>({s:w.start,e:w.end,t:w.word})),
 segments:data.segments?.map(x=>({s:x.start,e:x.end,t:x.text}))
}));
