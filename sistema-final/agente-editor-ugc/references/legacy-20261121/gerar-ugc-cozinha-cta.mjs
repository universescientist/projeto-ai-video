// Gera exatamente duas cenas UGC novas, reutilizando o mesmo avatar;
// etapa "image": 1 imagem de cozinha coerente com a referência,
// etapa "kitchen": 1 plano-sequência sem fala (narração inserida localmente),
// etapa "cta": influencer fala olhando para a câmera.
// Requests são salvas antes do polling para NÃO gerar/cobrar duas vezes.
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fal } from "@fal-ai/client";
import { ROOT, IMAGEM, VIDEO, mp4Valido, infoVideo, baixar } from "../motor/core.mjs";

const PIPE=path.join(ROOT,"dados/pipelines/pipe-ugc-avatar-teste-01");
const STATE=path.join(PIPE,"novas-cenas-ugc.json");
const SOURCE=path.join(process.env.HOME,"Downloads/avatar-de-teste-01.png");
const KITCHEN_IMAGE=path.join(PIPE,"cena-cozinha-primeiro-quadro.png");
const KITCHEN_VIDEO=path.join(PIPE,"cena-cozinha-plano-sequencia.mp4");
const CTA_VIDEO=path.join(PIPE,"cena-cta-influencer.mp4");
const promptKitchenStill=[
 "Edit the supplied reference photograph. Preserve precisely the same young adult Brazilian woman:",
 "her facial identity, expressive eyebrows, warm medium brown skin, dark thick natural curly long hair,",
 "and the same hot pink sleeveless top. New realistic everyday scene: she is standing at a kitchen sink",
 "in an ordinary authentic Brazilian apartment, casually washing a white dinner plate with dish soap.",
 "Medium-wide vertical 9:16 handheld UGC shot from a diagonal 3/4 angle, her torso, shoulders, face,",
 "both hands, the sink and the DRY countertop clearly visible. She is looking casually at the plate,",
 "NOT looking into camera, natural slightly imperfect documentary lighting from a window.",
 "Place her smartphone FACE UP on the dry countertop beside a folded tea towel, visibly in frame,",
 "screen DARK before the notification. Keep clear counter space around phone so it can be framed later.",
 "No overlays, no text, no subtitles, no logo, no extra hands. Photorealistic, natural candid moment.",
 "Keep exact woman's identity from the reference, not a newly invented face."
].join(" ");
const promptKitchenVideo=[
 "ONE CONTINUOUS SINGLE TAKE in a real Brazilian apartment kitchen. This is the same woman",
 "from the first frame wearing the same pink top. Exactly 10 seconds. No edits, no cuts,",
 "no jump cuts, no teleporting, no digital zoom, no time lapses, no added captions.",
 "0-2 seconds: naturally washing a plate in the sink with small ordinary hand movements,",
 "distracted by her everyday routine. Handheld camera drifts gently sideways.",
 "2-4 seconds: she pauses, looks UP slightly, knits her brows in a subtle puzzled 'what did I forget?'",
 "thought, glances to the smartphone lying face-up on the dry counter.",
 "4-6 seconds: the phone buzzes with a soft notification and its screen lights up.",
 "Camera organically drifts with her eyes toward the countertop, but her face and hand remain visible.",
 "6-8 seconds: she dries one hand on the kitchen towel and picks up the phone.",
 "8-10 seconds: reading the reminder, her eyebrows rise slightly with recognition,",
 "then her shoulders relax into a small relieved half-smile. Hold the natural moment.",
 "Candid believable microexpressions, zero dramatic gestures, no direct camera address.",
 "IMPORTANT: she NEVER talks. Keep her lips closed or relaxed, no dialogue, no lip-sync, no singing,",
 "no voiceover. Only ordinary kitchen ambience and a brief phone vibration.",
 "The mobile alert text will be composited after generation; do not attempt legible notification text."
].join(" ");
const promptCTA=[
 "Portrait UGC selfie video, same woman and exact physical identity of the first frame,",
 "natural everyday Brazilian Portuguese; direct conversation to her followers,",
 "friendly genuine confidence not a polished studio advertisement. 7 seconds.",
 "SPEAK EXACTLY these words in Brazilian Portuguese:",
 '"Se você também quer parar de se perder nas contas, clica no link da bio e conhece o app!"',
 "Warm, approachable, animated without exaggerated enthusiasm, discreet hand emphasis",
 "on 'link da bio', natural smile, clear crisp accurate lip sync, real pacing.",
 "Maintain the appearance and scene of the reference photo with minimal camera movement.",
 "No additional spoken words, no captions, no graphics, no inserted text, no music."
].join(" ");
const prompts={image:promptKitchenStill,kitchen:promptKitchenVideo,cta:promptCTA};
const stages={
 image:{endpoint:IMAGEM.edit,file:KITCHEN_IMAGE},
 kitchen:{endpoint:VIDEO.i2v,file:KITCHEN_VIDEO},
 cta:{endpoint:VIDEO.i2v,file:CTA_VIDEO}
};
const stage=process.argv[2]||"status";
const readState=async()=>{try{return JSON.parse(await fs.readFile(STATE,"utf8"))}catch(e){if(e.code==="ENOENT")return{created:new Date().toISOString(),stages:{}};throw e;}};
let s=await readState();
async function save(){const t=STATE+".tmp";await fs.writeFile(t,JSON.stringify(s,null,2));await fs.rename(t,STATE);}
function cleanRecord(key){const r=s.stages[key];return r&&{status:r.status,requestId:r.requestId||null,file:r.file||null,completed:r.completed||null,seconds:r.seconds||null,usdBaseEstimate:r.usdBaseEstimate||null,error:r.error||null};}
if(stage==="status"){console.log("UGC_STAGE_STATUS",JSON.stringify(Object.fromEntries(Object.keys(stages).map(x=>[x,cleanRecord(x)||null]))));process.exit(0);}
if(!stages[stage])throw Error("Use image|kitchen|cta|status");
const endpoint=stages[stage].endpoint,output=stages[stage].file;
s.stages[stage]||={created:new Date().toISOString(),endpoint,status:"new",prompt:prompts[stage],file:path.basename(output)};
const rec=s.stages[stage];
if((await fs.stat(output).catch(()=>null))?.size>1000) {
 const valid=stage==="image"?true:await mp4Valido(output);
 if(valid){rec.status="complete";await save();console.log("ALREADY_DONE_NOT_CHARGED",stage,JSON.stringify(cleanRecord(stage)));process.exit(0);}
}
if(!process.env.FAL_KEY)throw Error("FAL_KEY unavailable");
fal.config({credentials:process.env.FAL_KEY});
async function upload(file,mime) {
 const data=await fs.readFile(file);
 return fal.storage.upload(new Blob([data],{type:mime}));
}
if(!rec.input) {
 if(stage==="image") {
  const photo=await upload(SOURCE,"image/png");
  rec.input={image_urls:[photo],prompt:promptKitchenStill,aspect_ratio:"9:16",resolution:"1K",output_format:"png",num_images:1,thinking_level:"medium"};
 }else{
  if(stage==="kitchen" && !(await fs.stat(KITCHEN_IMAGE).catch(()=>null)))throw Error("Generate kitchen image first");
  const src=stage==="kitchen"?KITCHEN_IMAGE:SOURCE;
  const pic=await upload(src,"image/png");
  rec.input={image_url:pic,prompt:prompts[stage],aspect_ratio:"9:16",resolution:"360p",duration:stage==="kitchen"?10:7};
 }
 await save();
}
if(!rec.requestId){
 const {request_id}=await fal.queue.submit(endpoint,{input:rec.input});
 rec.requestId=request_id;rec.status="submitted";rec.submitted=new Date().toISOString();
 await save();
 console.log("SUBMITTED",JSON.stringify({stage,endpoint,requestId:request_id,costBaseUSD:stage==="image"?0.07:rec.input.duration*VIDEO.qualidades["360p"].usdPorSeg}));
}
try{
 await fal.queue.subscribeToStatus(endpoint,{requestId:rec.requestId,mode:"polling",pollInterval:4000});
 const result=await fal.queue.result(endpoint,{requestId:rec.requestId});
 const url=stage==="image"?result.data?.images?.[0]?.url:result.data?.video?.url;
 if(!url)throw Error("Model response missing output URL");
 await fs.writeFile(output,await baixar(url));
 if(stage!=="image"&&!(await mp4Valido(output)))throw Error("Corrupt mp4");
 const info=stage==="image"?null:await infoVideo(output);
 rec.status="complete";rec.completed=new Date().toISOString();
 rec.bytes=(await fs.stat(output)).size;rec.seconds=info?.duracao||null;
 rec.dimension=info?info.largura+"x"+info.altura:null;
 rec.usdBaseEstimate=stage==="image"?0.07:+(rec.input.duration*VIDEO.qualidades["360p"].usdPorSeg).toFixed(4);
 await save();
 console.log("GENERATED",JSON.stringify(cleanRecord(stage)));
}catch(e){rec.status="error";rec.error=String(e?.message||e).slice(0,600);await save();console.error("GENERATION_ERROR",stage,rec.error);process.exitCode=2;}
