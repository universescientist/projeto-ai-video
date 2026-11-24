import "dotenv/config";
import { fal } from "@fal-ai/client";
import fs from "node:fs/promises";
import path from "node:path";

const run = process.argv.includes("--run");
const promptArg = process.argv.find(a => a.startsWith("--prompt="));
const prompt = promptArg ? promptArg.slice(9) :
  "Vertical 9:16 smartphone selfie video, a Brazilian man around 30 years old casually walking inside a real modern retail store while filming himself with one hand and speaking naturally to the camera. Authentic handheld micro-shakes, imperfect natural framing, realistic gait and arm movement, subtle facial expressions, visible skin pores and natural imperfections, practical store lighting, believable reflections and background activity, documentary UGC feel, no cinematic polish, no animation, no artificial beauty filter. He says in Brazilian Portuguese: 'Pessoal, olha só o que eu encontrei aqui hoje.' Natural Brazilian Portuguese voice, accurate lip sync.";

const duration = "5";
const outDir = path.resolve("results");
const jobs = [
  { name: "kling-3-pro", endpoint: "fal-ai/kling-video/v3/pro/text-to-video",
    input: { prompt, duration, aspect_ratio: "9:16", generate_audio: true } },
  { name: "seedance-2-fast", endpoint: "bytedance/seedance-2.0/fast/text-to-video",
    input: { prompt, duration, resolution: "720p", aspect_ratio: "9:16", generate_audio: true } }
];

console.log("Kling 3.0 Pro vs Seedance 2.0 Fast | 5s | 9:16 | áudio ligado");
console.log("Estimativa: Kling ~US$ 0,84; Seedance Fast ~US$ 1,21, mais eventual token billing.");
if (!run) {
  console.log("Modo seguro: nenhuma geração enviada; nenhum crédito consumido.");
  console.log("Configure FAL_KEY em .env e rode npm test -- --run para executar.");
  process.exit(0);
}
if (!process.env.FAL_KEY) {
  console.error("FAL_KEY ausente. Configure em .env; nunca cole a chave no código.");
  process.exit(1);
}
fal.config({ credentials: process.env.FAL_KEY });
await fs.mkdir(outDir, { recursive: true });

const results = await Promise.all(jobs.map(async job => {
  const started = Date.now();
  console.log("Enviando:", job.name);
  const response = await fal.subscribe(job.endpoint, {
    input: job.input, logs: true,
    onQueueUpdate(update) {
      if (update.status === "IN_PROGRESS")
        for (const item of update.logs ?? []) console.log(job.name, item.message);
    }
  });
  const videoUrl = response.data?.video?.url;
  if (!videoUrl) throw new Error(job.name + ": resposta sem URL de vídeo");
  const res = await fetch(videoUrl);
  if (!res.ok) throw new Error(job.name + ": download HTTP " + res.status);
  const filename = path.join(outDir, job.name + ".mp4");
  await fs.writeFile(filename, Buffer.from(await res.arrayBuffer()));
  const record = { model: job.name, endpoint: job.endpoint, requestId: response.requestId,
    videoUrl, localFile: filename, elapsedSeconds: Math.round((Date.now()-started)/1000),
    durationSeconds: Number(duration), aspectRatio: "9:16", audio: true };
  await fs.writeFile(path.join(outDir, job.name + ".json"), JSON.stringify(record, null, 2));
  console.log("Salvo:", filename);
  return record;
}));
await fs.writeFile(path.join(outDir, "summary.json"), JSON.stringify(results, null, 2));
console.log("Benchmark concluído:", outDir);
