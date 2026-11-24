// Divide palavras com timestamps (Whisper) em legendas legíveis sem alterar conteúdo.
import fs from "node:fs/promises";
const [source,jsonOut,srtOut]=process.argv.slice(2);
if(!source||!jsonOut||!srtOut)throw Error("Use whisper.json legends.json legends.srt");
const data=JSON.parse(await fs.readFile(source,"utf8"));
const words=(data.words||[]).map((w,i)=>({start:Number(w.start),end:Number(w.end),word:String(w.word||"").trim(),i}))
  .filter(w=>w.word&&Number.isFinite(w.start)&&Number.isFinite(w.end));
if(words.length<50)throw Error("Too few words for transcription");
const boundaries=[5.459,15.459,20.920,29.454,35.838];
// Tolerância de 100ms para primeiras sílabas detectadas antes do corte.
const sceneAt=t=>boundaries.findIndex(v=>t<v-0.10);
const cues=[];
let group=[];
function flush(){
 if(!group.length)return;
 const first=group[0],last=group[group.length-1];
 const ci=sceneAt(first.start);
 const next=words[last.i+1];
 const nextStartsNew=next&&sceneAt(next.start)===ci;
 const capEnd=boundaries[ci];
 let end=Math.min(last.end+0.13,capEnd-0.05);
 if(nextStartsNew)end=Math.min(end,next.start-0.06);
 const start=Math.max(0,first.start-0.055);
 if(end<start+0.26)end=Math.min(capEnd-0.02,start+0.30);
 const line=group.map(w=>w.word).join(" ").replace(/\s+([,.?!:;])/g,"$1").replace(/\bBio\b/g,"bio");
 cues.push({start:+start.toFixed(3),end:+end.toFixed(3),text:line,scene:ci+1});
 group=[];
}
for(let i=0;i<words.length;i++){
 const word=words[i],prev=group[group.length-1],current=group.map(w=>w.word).join(" ");
 const s=word.word, proposed=current?(current+" "+s):s;
 const gap=prev?word.start-prev.end:0;
 const segChange=prev&&sceneAt(prev.start)!==sceneAt(word.start);
 if(group.length&&(segChange||gap>0.42||proposed.length>29||group.length>=5||(word.end-group[0].start)>2.20))flush();
 group.push(word);
 if(/[.!?…]$/.test(s)&&group.length>=2)flush();
}
flush();
const byScene={};for(const c of cues)byScene[c.scene]=(byScene[c.scene]||0)+1;
function timestamp(v){
 const ms=Math.round(v*1000);const h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60,r=ms%1000;
 return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")+","+String(r).padStart(3,"0");
}
await fs.writeFile(jsonOut,JSON.stringify({source:"Groq Whisper word timestamps",duration:35.838,style:"SF Pro semibold, white shadow, centered lower safe zone, no pill, no progress bar",cues},null,2));
await fs.writeFile(srtOut,cues.map((c,i)=>String(i+1)+"\n"+timestamp(c.start)+" --> "+timestamp(c.end)+"\n"+c.text+"\n").join("\n"));
console.log("SUBTITLE_CUES_OK",JSON.stringify({count:cues.length,wordCount:words.length,byScene,cues}));
