// Teste isolado: Gemini Omni 1.2 Flash Image-to-Video via Gemini API oficial, sem fal.ai.
// Rodar: GEMINI_API_KEY=... node tools/testar-google-omni-direto.mjs
// Nunca imprime ou grava a chave. Por padrão cria uma imagem sintética para não usar arquivos privados.
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const key = process.env.GEMINI_API_KEY;
if (!key) { console.error("GEMINI_API_KEY ausente"); process.exit(1); }
const dir = path.join(ROOT, "dados", "testes-google-omni");
await fs.mkdir(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const imagePath = process.env.TEST_IMAGE_PATH || path.join(dir, "entrada-sintetica.png");
const outputPath = path.join(dir, "omni-12-flash-i2v-360p-" + stamp + ".mp4");
const prompt = process.env.TEST_PROMPT ||
 "Animate the attached image as the first frame of a 3-second cinematic yet natural video. " +
 "The small red paper sailboat gently rocks on the turquoise water with realistic ripples. " +
 "Subtle clouds drift slowly, sunlight shimmers on the pond, and the camera makes a soft push-in. " +
 "Keep the same boat, composition, colors and background. Natural ambient water sounds, no music, no text, no dialogue.";
function pngSample(w=960,h=540) {
  const raw=Buffer.alloc(h*(1+w*3));
  const inside=(x,y,cx,cy,rx,ry)=> ((x-cx)/rx)**2+((y-cy)/ry)**2<1;
  for(let y=0;y<h;y++) {
    raw[y*(1+w*3)]=0;
    for(let x=0;x<w;x++) {
      const q=y/(h-1);
      let r,g,b;
      if(y<330) { r=48+q*65;g=133+q*63;b=185+q*35; }
      else {const wave=Math.sin(x*.04+y*.13)*5+Math.sin(x*.012-y*.07)*6;r=19+wave;g=141+wave;b=167+wave;}
      if(inside(x,y,754,138,75,75)){r=255;g=212;b=110;}
      if(inside(x,y,170,118,130,29)||inside(x,y,253,105,85,35)||inside(x,y,582,132,93,19)){r=239;g=246;b=242;}
      if(y>300+18*Math.sin(x*.008) && y<340){r=46;g=127;b=114;}
      // Reflexo aquático
      if(y>337 && Math.abs(x-754)<(y-336)*.4 && Math.sin(y*.52+x*.11)>.30){r=221;g=210;b=140;}
      // Barco: casco de papel dobrado, e vela vermelha
      const bx=453, by=355;
      if(y>=by-68 && y<by+6 && x>=bx-8 && x<bx+11){r=55;g=65;b=78;} // mastro
      if(y>=by-75 && y<by-4 && x>bx+12 && x < bx+12+(by-4-y)*.79){r=223;g=67;b=49;}
      if(y>=by+4 && y<by+36 && x>bx-123+(y-by-4)*1.35 && x<bx+140-(y-by-4)*1.65){r=248;g=238;b=208;}
      if(y>=by+4 && y<by+12 && x>bx-124 && x<bx+140){r=145;g=91;b=63;}
      const i=y*(1+w*3)+1+x*3;raw[i]=Math.max(0,Math.min(255,r));raw[i+1]=Math.max(0,Math.min(255,g));raw[i+2]=Math.max(0,Math.min(255,b));
    }
  }
  const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);table[n]=c>>>0;}
  const crc=buf=>{let c=0xffffffff;for(const b of buf)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  const chunk=(kind,data)=>{const type=Buffer.from(kind),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([type,data])));return Buffer.concat([len,type,data,sum]);};
  const head=Buffer.alloc(13);head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head[8]=8;head[9]=2;head[10]=0;head[11]=0;head[12]=0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",head),chunk("IDAT",zlib.deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
}
let media,mime;
if (process.env.TEST_IMAGE_PATH) {
  media=await fs.readFile(imagePath);mime=/\.png$/i.test(imagePath)?"image/png":"image/jpeg";
} else { media=pngSample();mime="image/png";await fs.writeFile(imagePath,media); }
console.log("INPUT_IMAGE", imagePath);
console.log("MODEL gemini-omni-1.2-flash | image_to_video | 3s | 360p | 16:9 | DIRECT_GOOGLE_API");
const body={
 model:"gemini-omni-1.2-flash",
 input:[{type:"image",data:media.toString("base64"),mime_type:mime},{type:"text",text:prompt}],
 response_format:{type:"video",resolution:"360p",duration:"3s",aspect_ratio:"16:9"},
 generation_config:{video_config:{task:"image_to_video"}},
 background:false,store:false,stream:false
};
const base="https://generativelanguage.googleapis.com/v1beta/interactions";
const secretHeader={"x-goog-api-key":key,"Content-Type":"application/json"};
const deadline=Date.now()+240000;
async function request(url,init={}) {
 const timeout=Math.min(210000, Math.max(15000,deadline-Date.now()));
 const res=await fetch(url,{...init,headers:secretHeader,signal:AbortSignal.timeout(timeout)});
 const data=await res.json().catch(()=>({}));
 if(!res.ok) {
  console.log("GOOGLE_API_HTTP",res.status);
  console.log("GOOGLE_API_ERROR_CODE",data.error?.status||"unknown");
  console.log("GOOGLE_API_ERROR",String(data.error?.message||"No details").replaceAll(key,"[REDACTED]").slice(0,1200));
  process.exit(2);
 }
 return data;
}
let result=await request(base,{method:"POST",body:JSON.stringify(body)});
console.log("GOOGLE_RESPONSE",JSON.stringify({id:result.id,status:result.status,model:result.model,usage:result.usage||null}));
while(result.status==="in_progress" && result.id && Date.now()<deadline) {
 await new Promise(resolve=>setTimeout(resolve,5000));
 result=await request(base+"/"+encodeURIComponent(result.id));
 console.log("GOOGLE_POLL",result.status);
}
if(result.status==="failed") { console.error("GOOGLE_FAILURE",String(result.error?.message||"status failed").slice(0,1000));process.exit(3); }
const videos=(result.steps||[]).flatMap(s=>s.content||[]).filter(c=>c.type==="video");
const payload=videos.find(v=>v.data)||result.output_video;
if(payload?.data) {
 const video=Buffer.from(payload.data,"base64");
 if(video.length<1000 || video.toString("ascii",4,8)!=="ftyp") {console.error("INVALID_MP4",video.length);process.exit(4);}
 await fs.writeFile(outputPath,video);
 console.log("VIDEO_SUCCESS", outputPath);
 console.log("VIDEO_BYTES",video.length);
 console.log("BILLABLE_OUTPUT_TOKENS",result.usage?.total_output_tokens??"unknown");
} else {
 console.log("NO_INLINE_VIDEO",JSON.stringify({id:result.id,status:result.status,outputTypes:videos.map(v=>({mime_type:v.mime_type,hasUri:!!v.uri})),steps:(result.steps||[]).map(s=>s.type)}).slice(0,1600));
 process.exit(5);
}
