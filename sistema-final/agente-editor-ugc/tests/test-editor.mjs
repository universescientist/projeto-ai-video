#!/usr/bin/env node
// Regressão gratuita da skill — nenhuma chamada de API externa.
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const ROOT=path.resolve(import.meta.dirname,"..");
const inside=p=>path.join(ROOT,p);
const run=(command,args=[])=>{
 const r=spawnSync(command,args,{cwd:ROOT,encoding:"utf8",timeout:5*60*1000});
 if(r.status!==0)throw Error("TEST_COMMAND_FAILED: "+command+" "+args.join(" ")+"\n"+(r.stdout||"")+"\n"+(r.stderr||""));
 return r.stdout;
};
const assertions=[];
function check(name,fn){fn();assertions.push({name,result:"PASS"})}
const required=[
 "SKILL.md","README.md","editor-ugc.mjs","package.json",
 "scripts/legendar-ugc.swift","scripts/gerar-cues-legendas.mjs","scripts/transcrever-ugc-legendas.mjs",
 "scripts/montagem.swift","scripts/reparar-audio-ugc.swift","scripts/render-ugc-painel.swift",
 "scripts/motion-imagem.swift","scripts/notificacao.swift","scripts/mixar-voz.swift","scripts/contact-sheet.swift",
 "templates/phone-premium.json","templates/zoom-corte.json",
 "examples/ugc-job-smoke.json","examples/assets/exemplo-app-financeiro.png"
];
const missing=[];for(const x of required)if(!(await fs.stat(inside(x)).catch(()=>null)))missing.push(x);
check("Arquivos da skill",()=>assert.deepEqual(missing,[]));
const doctor=run(process.execPath,["editor-ugc.mjs","doctor"]);
check("macOS e Node",()=>{assert.match(doctor,/"autonomousRequired": true/);assert.match(doctor,/"platform": "darwin"/)});
const dry=run(process.execPath,["editor-ugc.mjs","run","--job","examples/ugc-job-smoke.json","--dry-run"]);
check("Manifesto dinâmico",()=>assert.match(dry,/PLANO_DE_EDICAO/));
const render=run(process.execPath,["editor-ugc.mjs","run","--job","examples/ugc-job-smoke.json","--force"]);
check("Render de duas cenas, motion e notificação",()=>assert.match(render,/EDITOR_UGC_SUCCESS/));
const video=inside("output/ugc-editor-smoke.mp4");
const metadata=JSON.parse(run(process.execPath,["editor-ugc.mjs","video-info","--video",video]).trim());
check("MP4 9:16 com velocidade global 1,3x",()=>{assert.equal(metadata.width,360);assert.equal(metadata.height,640);assert.ok(metadata.duration>2.3&&metadata.duration<3.1)});
check("Áudio AAC contínuo",()=>{assert.equal(metadata.hasAudio,true);assert.equal(metadata.channels,2);assert.equal(metadata.sampleRate,48000);assert.ok(Math.abs(metadata.audioDuration-metadata.duration)<0.15)});
const reportPath=render.match(/"report":"([^"]+)"/)?.[1];
if(!reportPath)throw Error("Relatório ausente");
const report=JSON.parse(await fs.readFile(reportPath,"utf8"));
check("QA estruturado, contact sheet e aceleração obrigatória",()=>{assert.equal(report.verified.tech,true);assert.equal(report.sourceScenarios.length,2);assert.equal(report.finalSpeed,1.3);assert.equal(report.pitchPreserved,true);assert.ok(report.original1x?.file);assert.ok(report.visual.contactSheet)});
const sheet=await fs.stat(report.visual.contactSheet);
check("Imagem de revisão visual",()=>assert.ok(sheet.size>20000));

const prefix=inside("output/smoke-caption");
run(process.execPath,["editor-ugc.mjs","captions","--transcript","examples/fixture-transcricao.json","--out-prefix",prefix,"--duration","3.4"]);
const generated=JSON.parse(await fs.readFile(prefix+".json","utf8"));
check("Transcrição offline → legendas",()=>{assert.equal(generated.cues.length,2);assert.equal(generated.cues[0].text,"Olha esse exemplo!")});
const captionVideo=inside("output/ugc-editor-smoke-legendado.mp4");
run(process.execPath,["editor-ugc.mjs","burn","--video",video,"--cues",prefix+".json","--out",captionVideo]);
const captioned=JSON.parse(run(process.execPath,["editor-ugc.mjs","video-info","--video",captionVideo]));
check("Burn-in legenda sem quebrar áudio",()=>{assert.ok(Math.abs(captioned.duration-metadata.duration)<0.1);assert.equal(captioned.hasAudio,true);assert.ok(Math.abs(captioned.audioDuration-captioned.duration)<0.15)});
const zeroCost={apiPaidCalls:0,newFalAICalls:0,newElevenLabsCalls:0};
const final={timestamp:new Date().toISOString(),success:true,tests:assertions,video,legendado:captionVideo,report:reportPath,zeroCost};
await fs.writeFile(inside("output/testes.json"),JSON.stringify(final,null,2));
console.log("TEST_SUITE_PASS",JSON.stringify({total:assertions.length,passed:assertions.length,output:inside("output/testes.json")}));
