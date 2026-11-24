// Cena dinâmica Bleu de Chanel: imagens de identidade + fal.ai Omni Flash.
// Executar etapas individualmente: images; hook; routine; present; cta; status.
// request_id salvo IMEDIATAMENTE, nunca repete geração após erro de polling.
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import {fal} from "@fal-ai/client";
import {ROOT, VIDEO, IMAGEM, baixar, mp4Valido,infoVideo} from "../motor/core.mjs";
const PIPE=path.join(ROOT,"dados/pipelines/pipe-ugc-bleu-chanel-01");
const ASSETS=path.join(PIPE,"assets");
const STATE=path.join(PIPE,"geracoes-fal.json");
await fs.mkdir(ASSETS,{recursive:true});
fal.config({credentials:process.env.FAL_KEY});
const files={
 avatar:path.join(ASSETS,"avatar-original.png"),
 product:path.join(ASSETS,"bleu-de-chanel-parfum-product.jpg"),
 stillRoutine:path.join(ASSETS,"quadro-rotina.png"),
 stillPresent:path.join(ASSETS,"quadro-apresentacao.png"),
 hook:path.join(PIPE,"cena-01-hook.mp4"),
 routine:path.join(PIPE,"cena-02-rotina-muda.mp4"),
 present:path.join(PIPE,"cena-03-apresentacao.mp4"),
 cta:path.join(PIPE,"cena-05-cta.mp4")
};
const stillPromptBase="Edit using TWO reference images: first is exact male Brazilian host (wavy brown hair, moustache and short beard, olive skin, black long-sleeve shirt); second is exact product bottle Bleu de Chanel Parfum black-blue square glass with golden lettering. Preserve his exact identity and the bottle shape, colors and typography. Candid documentary photo, Brazilian sophisticated warm wood home office, natural window light, same room as first avatar image, authentic smartphone UGC, 9:16 portrait. Photorealistic. No text overlays, subtitles, watermarks or fake logos.";
const prompts={
 routine:stillPromptBase+" Frame BEFORE video animation: person standing in front of a bookshelf and small mirror adjusting the collar of his black button-up shirt while reaching for the Bleu de Chanel Parfum bottle on a small wooden tray. Natural three-quarter mid shot; his face, shoulders, upper torso, both hands, bottle and mirror clearly visible. Not looking at camera, relaxed quiet private moment. Product bottle upright with exact shape. One right hand near fragrance bottle, no deformed fingers.",
 present:stillPromptBase+" Frame for direct-to-camera UGC: same man seated in the same black office chair as the original image, same dark shirt, same bookshelf/plant/window background, holding the Bleu de Chanel Parfum bottle upright in one hand near his chest at a comfortable angle, showing the bottle to camera, natural friendly expression. Bottle correct square body and black cap, deep navy blue-black color, original centered gold label BLEU DE CHANEL and PARFUM.",
 hook:"Realistic phone selfie UGC, original same man from source photo, same black collared shirt, same warm home-office environment, handheld camera with slight organic motion. He talks TO CAMERA, expressive immediate eyebrows with a knowing surprise but NEVER exaggerated/AI fake. EXACT spoken Brazilian Portuguese: 'Sabe um detalhe que muda a impressão que você deixa? O perfume que você escolhe.' Natural fluent speech with accurate lip sync and room tone. Seven seconds, no overlays, no captions, no music, no cuts, no prop changes.",
 routineVideo:"ONE CONTINUOUS 8-second take, exactly same Brazilian male person in the first frame, authentic 9:16 vertical home office. He is preparing to go out: gently adjusts his black shirt collar at mirror, looks down at the Bleu de Chanel bottle on wooden tray, picks it up naturally with right hand, sprays once discreetly at side of neck or wrist, looks up with a small confident half-smile. Understated microexpressions. The camera drifts smoothly sideward like natural smartphone handheld footage. He never speaks, mouth closed, no lip sync, only subtle room sound and gentle spray. No cuts, no subtitle, no text and no exaggerated product glow. Preserve bottle overall proportions and face identity.",
 presentVideo:"Single-take natural smartphone UGC with the exact man in the first frame sitting in his warm wooden office, same dark shirt, holding the original Bleu de Chanel Parfum dark blue rectangular bottle near his chest without covering his mouth. Accurate hand anatomy and bottle. He SPEAKS EXACTLY in Brazilian Portuguese: 'Esse é o Bleu de Chanel Parfum. Elegante, amadeirado, e sem precisar exagerar.' Calm friend-to-friend conversational delivery, natural restrained smile, authentic lipsync, no announcer voice. Gently turns bottle to show front label once; no new text added, no jump cuts, no music. Eight seconds.",
 cta:"Same exact male person as input selfie photo, same home office, same hairstyle, mustache, short beard, dark collared shirt, warm natural lighting, authentic UGC direct to lens, subtle handheld motion. SPEAK EXACTLY these words in Brazilian Portuguese: 'Curtiu? Então salva esse vídeo pra lembrar do Bleu de Chanel Parfum. Depois me conta o que achou.' Natural sincere expression and accurate lipsync, relaxed understated subtle hand gesture, no exaggerated sales pitch, no extra speech, no music, no text, no subtitles. Eight seconds."
};
const jobs={
 images:{endpoint:IMAGEM.edit,kind:"image",outputs:[files.stillRoutine,files.stillPresent]},
 hook:{endpoint:VIDEO.i2v,kind:"video",output:files.hook,inputKey:"hook",duration:7},
 routine:{endpoint:VIDEO.i2v,kind:"video",output:files.routine,inputKey:"routineVideo",duration:8},
 present:{endpoint:VIDEO.i2v,kind:"video",output:files.present,inputKey:"presentVideo",duration:8},
 cta:{endpoint:VIDEO.i2v,kind:"video",output:files.cta,inputKey:"cta",duration:8}
};
async function read(){return JSON.parse(await fs.readFile(STATE,"utf8").catch(e=>e.code==="ENOENT"?'{"stages":{}}':Promise.reject(e)));}
let state=await read();
async function save(){await fs.writeFile(STATE+".tmp",JSON.stringify(state,null,2));await fs.rename(STATE+".tmp",STATE);}
const op=process.argv[2]||"status";
if(op==="status"){console.log("STATUS",JSON.stringify(state.stages));process.exit(0);}
if(!jobs[op])throw Error("Use images|hook|routine|present|cta|status");
const job=jobs[op],rec=state.stages[op]||{endpoint:job.endpoint,kind:job.kind,started:new Date().toISOString(),status:"pending"};
state.stages[op]=rec;
async function upload(file){const buf=await fs.readFile(file);const mime=/\.png$/i.test(file)?"image/png":"image/jpeg";return fal.storage.upload(new Blob([buf],{type:mime}));}
if(rec.status==="complete" && (await Promise.all((job.outputs||[job.output]).map(f=>fs.stat(f).then(s=>s.size>1000,()=>false)))).every(Boolean)){console.log("ALREADY_COMPLETE",op);process.exit(0);}
if(!rec.input){
 if(op==="images"){
  const refs=[await upload(files.avatar),await upload(files.product)];
  rec.inputs=[
   {image_urls:refs,prompt:prompts.routine,aspect_ratio:"9:16",resolution:"1K",output_format:"png",num_images:1,thinking_level:"medium"},
   {image_urls:refs,prompt:prompts.present,aspect_ratio:"9:16",resolution:"1K",output_format:"png",num_images:1,thinking_level:"medium"}
  ];
  rec.input=rec.inputs[0];rec.queueIds=[null,null];
 }else{
  const still=op==="routine"?files.stillRoutine:op==="present"?files.stillPresent:files.avatar;
  if(!(await fs.stat(still).catch(()=>null)))throw Error("Missing still "+still);
  rec.input={image_url:await upload(still),prompt:prompts[job.inputKey],resolution:"360p",aspect_ratio:"9:16",duration:job.duration};
 }
 await save();
}
if(op==="images"){
 for(let i=0;i<2;i++){
  const target=job.outputs[i];
  if((await fs.stat(target).catch(()=>null))?.size>1000)continue;
  if(!rec.queueIds[i]){
   const submit=await fal.queue.submit(job.endpoint,{input:rec.inputs[i]});
   rec.queueIds[i]=submit.request_id;rec.status="submitted";await save();
   console.log("SUBMITTED_IMAGE",i,submit.request_id);
  }
  await fal.queue.subscribeToStatus(job.endpoint,{requestId:rec.queueIds[i],mode:"polling",pollInterval:4000});
  const result=(await fal.queue.result(job.endpoint,{requestId:rec.queueIds[i]})).data;
  const url=result.images?.[0]?.url;
  if(!url)throw Error("No image result "+i);
  await fs.writeFile(target,await baixar(url));
  console.log("GENERATED_IMAGE",i,path.basename(target),(await fs.stat(target)).size);
 }
 rec.status="complete";rec.completed=new Date().toISOString();rec.estimatedUSD=0.14;await save();
}else{
 if(!rec.requestId){
  const submit=await fal.queue.submit(job.endpoint,{input:rec.input});
  rec.requestId=submit.request_id;rec.status="submitted";await save();
  console.log("SUBMITTED_VIDEO",op,rec.requestId,"estimatedUSD",+(job.duration*VIDEO.qualidades["360p"].usdPorSeg).toFixed(4));
 }
 await fal.queue.subscribeToStatus(job.endpoint,{requestId:rec.requestId,mode:"polling",pollInterval:4000});
 const result=(await fal.queue.result(job.endpoint,{requestId:rec.requestId})).data;
 const url=result.video?.url;
 if(!url)throw Error("No video url");
 await fs.writeFile(job.output,await baixar(url));
 if(!(await mp4Valido(job.output)))throw Error("Invalid video generated");
 const m=await infoVideo(job.output);
 rec.status="complete";rec.completed=new Date().toISOString();rec.estimatedUSD=+(job.duration*VIDEO.qualidades["360p"].usdPorSeg).toFixed(4);
 rec.result={file:path.basename(job.output),duration:m.duracao,width:m.largura,height:m.altura};await save();
 console.log("GENERATED_VIDEO",op,JSON.stringify(rec.result));
}
