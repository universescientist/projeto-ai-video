// Teste autorizado: uma única imagem (Downloads) + prompt UGC, via fal.ai, 7 segundos em 360p.
// Evita repetir uma requisição faturável se o projeto já existe.
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { VIDEO, comModo, infoVideo } from "../motor/core.mjs";
import { gerarLab, validarLab, estimarLab } from "../motor/lab.mjs";
import { lerProjeto, pastaProjeto } from "../motor/projeto.mjs";

const imagePath = path.join(process.env.HOME, "Downloads", "avatar-de-teste-01.png");
const id = "lab-ugc-avatar-7s-20261121";
const prompt = [
  "Spoken dialogue, exactly in natural Brazilian Portuguese:",
  '"Gente, eu tô passada! Acabei de descobrir uma coisa muito boa e precisava contar pra vocês!"',
  "Acting style: spontaneous creator-style UGC, like a real enthusiastic conversation with followers, never sounding like a scripted commercial.",
  "Enthusiasm level 8/10; genuine pleasant surprise, warm expressive delivery, subtle natural smiles and micro-expressions, casual rhythm and natural breathing.",
  "Speak clearly and naturally with authentic Brazilian pronunciation, accurate lip synchronization, complete the sentence within 7 seconds. Do not add any other spoken words."
].join("\n");
const lab = {
  titulo: "UGC Avatar Teste 01 - 7s 360p",
  modo: "imagem",
  videos: [], duracoes: [], imagens: [imagePath],
  instrucao: prompt, realismo: false,
  duracao: 7, qualidade: "360p", formato: "9:16", acabamento: "off"
};
const errors = validarLab(lab);
if (errors.length) throw Error(errors.join(" "));
const est = estimarLab(lab);
const original = await fs.readFile(imagePath);
if (original.length < 1000 || !original.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw Error("O avatar não é um PNG válido.");
if (await lerProjeto(id)) {
 const p = await lerProjeto(id);
 console.log("ALREADY_EXISTS_NO_DUPLICATE_BILLING",JSON.stringify({id,status:p.status,erro:p.erro||null,final:p.final||null,requestId:p.cenas?.[0]?.requestId||null}));
 process.exit(p.status === "pronto" ? 0 : 3);
}
const dir = pastaProjeto(id);
await fs.mkdir(dir, {recursive:true});
await fs.writeFile(path.join(dir, "prompt-ugc.txt"), prompt, "utf8");
console.log("TEST_START",JSON.stringify({
  id, inputFile:path.basename(imagePath), bytes:original.length, imageCount:1,
  promptLength:prompt.length, endpoint:VIDEO.i2v, seconds:7, quality:"360p",
  aspectRatio:"9:16", baseRateUSD:VIDEO.qualidades["360p"].usdPorSeg,
  baseCostUSD:7*VIDEO.qualidades["360p"].usdPorSeg,
  appEstimateUSD:est.total
}));
const started = performance.now();
try {
 const result = await comModo(false, () => gerarLab({id,lab,mock:false,motivo:"teste-ugc"}));
 const durationMs = Math.round(performance.now()-started);
 const out = { id, status:result.status, error:result.erro||null, timeElapsedMs:durationMs,
  requestId:result.cenas?.[0]?.requestId||null,
  endpoint:result.cenas?.[0]?.endpoint||null,
  inputResolution:result.cenas?.[0]?.entrada?.resolution||null,
  inputDuration:result.cenas?.[0]?.entrada?.duration||null,
  imageCount:result.cenas?.[0]?.entrada?.image_url?1:0,
  localCostRegisteredUSD:result.custoGerado,
  estimatedBaseCostUSD:7*VIDEO.qualidades["360p"].usdPorSeg
 };
 if(result.status==="pronto" && result.final) {
   const file = path.join(dir,result.final);
   const stat=await fs.stat(file);
   out.file=file;out.bytes=stat.size;
   try {out.videoInfo=await infoVideo(file);}catch(e){out.videoInfoError=e.message;}
 }
 console.log("TEST_RESULT",JSON.stringify(out));
 process.exitCode = result.status === "pronto" ? 0 : 2;
} catch(error) {
 console.error("TEST_FAILURE",String(error?.message||error).slice(0,1000));
 process.exitCode=2;
}
