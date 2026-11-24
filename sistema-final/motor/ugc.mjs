// Pipeline UGC: Hook aprovado (reaproveitado) -> Demonstração dinâmica de produto.
// Isolada do pipeline universal baseado em biblioteca. Não regenera o Hook.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DADOS, ROOT, VIDEO, comModo, enviarArquivo, gerarVideo, infoVideo, mp4Valido, montar, erroMsg } from "./core.mjs";
import { lerProjeto, pastaProjeto } from "./projeto.mjs";
import { lerPipeline, PIPELINES } from "./pipeline.mjs";
import { registrar } from "./historico.mjs";
import { debitar } from "./carteira.mjs";

const run = promisify(execFile);
export const UGC_ID = "pipe-ugc-avatar-teste-01";
export const UGC_SOURCE_ID = "lab-ugc-avatar-7s-20261121";
export const ugcExecutando = new Set();
const dir = id => path.join(PIPELINES, path.basename(id));
const validId = id => id === UGC_ID;
const error = (message, code = 400) => Object.assign(new Error(message), { code });
const etapa2BaseUSD = +(7 * VIDEO.qualidades["360p"].usdPorSeg).toFixed(4);

export function escolherExibicao(produto) {
  const texto = String((produto?.nome || "") + " " + (produto?.descricao || "")).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  // Prioridade: telas complexas > objetos físicos > experiências mobile.
  if (/\b(crm|dashboard|painel|saas|erp|gestao empresarial|gestao financeira|sistema web|sistema administrativo|desktop|computador|notebook|planilha|desktop app|web app|plataforma b2b)\b/.test(texto))
    return "computador";
  if (/\b(cosmetico|perfume|creme|shampoo|mascara|hidratante|maquiagem|garrafa|caneca|kit|caixa|frasco|embalagem|suplemento|joia|colar|relogio|sapato|roupa|bolsa|brinquedo|produto fisico|objeto|pote|alimento|chocolate|cafe)\b/.test(texto))
    return "mesa";
  if (/\b(app|aplicativo|mobile|celular|smartphone|curso|ebook|e-book|infoproduto|digital|planner|agenda|organiza|tarefas|metodo|receitas)\b/.test(texto))
    return "celular";
  return "celular"; // UGC de produto desconhecido: suporte móvel é o ponto de partida mais comum.
}

export function planejarDemonstracao(produto) {
  const exibicao = escolherExibicao(produto);
  const nome = String(produto.nome || "aplicativo de organização pessoal").trim();
  const descricao = String(produto.descricao || "um aplicativo simples para organizar tarefas do dia").trim();
  const templates = {
    celular: {
      acao: "She naturally brings her smartphone into view, briefly angles the screen toward the audience, taps once and shows a simple, believable mobile app interface. The phone stays visible for at least 3 seconds; avoid unreadable fine print or brand logos.",
      fala: "Olha aqui! Eu organizo meu dia inteiro nesse aplicativo. É muito mais fácil do que eu imaginava!",
      titulo: "Demonstração no celular"
    },
    computador: {
      acao: "She casually turns the camera to reveal a nearby open laptop with a clean, credible dashboard, points to two simple sections, then looks back to react. The laptop screen remains visible long enough to understand the product, without fabricated readable metrics or brand claims.",
      fala: "Ó, nesse painel eu consigo acompanhar tudo rapidinho. Sério, ficou muito mais simples organizar meu trabalho!",
      titulo: "Demonstração no computador"
    },
    mesa: {
      acao: "She places the product on the nearby table, picks it up and demonstrates one simple use, then looks back to the camera. The product remains clearly visible for at least 3 seconds; believable hand motion, no magical morphing or false labels.",
      fala: "Olha isso aqui! É super prático de usar e já virou parte da minha rotina. Eu amei!",
      titulo: "Demonstração sobre a mesa"
    }
  };
  const t = templates[exibicao];
  const prompt = [
    "Continue the same spontaneous Brazilian UGC creator performance from the provided first frame. Make this a natural product reveal, not a polished commercial.",
    "Product to demonstrate: " + nome + ". " + descricao + ".",
    "Product presentation/action: " + t.acao,
    'Speak exactly in colloquial Brazilian Portuguese: "' + t.fala + '"',
    "Acting: real enthusiasm 7/10, warm, conversational surprise, subtle genuine micro-expressions and natural pauses. Accurate lip sync, natural Brazilian accent and casual influencer energy.",
    "The product must be shown on camera, with visually plausible interaction. Avoid invented claims, fake brand names, superimposed captions, subtitles and extra spoken words.",
    "Finish the complete sentence in 7 seconds. Preserve continuity from the first frame."
  ].join("\n");
  return { exibicao, titulo:t.titulo, acao:t.acao, fala:t.fala, prompt };
}

async function salvar(st) {
  const target = path.join(dir(st.id), "estado.json");
  const temp = target + ".tmp";
  await fs.writeFile(temp, JSON.stringify(st,null,2));
  await fs.rename(temp,target);
}
async function registrarLog(st,msg) {
  st.log = [...(st.log||[]).slice(-99),{quando:new Date().toISOString(),msg}];
  await salvar(st);
}
export async function registrarHookUGC() {
  if (await lerPipeline(UGC_ID)) return lerPipeline(UGC_ID);
  const origem = await lerProjeto(UGC_SOURCE_ID);
  if (!origem || origem.status !== "pronto" || !origem.final)
    throw error("O vídeo aprovado do Hook ainda não está pronto.",409);
  const src=path.join(pastaProjeto(UGC_SOURCE_ID),origem.final);
  if (!(await mp4Valido(src)))throw error("O MP4 do Hook está ausente ou inválido.",409);
  const folder=dir(UGC_ID);
  await fs.mkdir(folder,{recursive:true});
  const hook=path.join(folder,"cena-1-hook.mp4");
  await fs.copyFile(src,hook);
  const frame=path.join(folder,"cena-2-primeiro-quadro.jpg");
  // Extrai um frame do HOOK já gerado. Não chama outro modelo nem cobra imagem.
  await run("swift",[path.join(ROOT,"tools","frame-final.swift"),hook,frame]);
  const info=await infoVideo(hook);
  const produto={nome:"Aplicativo de organização pessoal",descricao:"app que organiza tarefas e rotina de forma visual (exemplo fictício para o teste)"};
  const demo=planejarDemonstracao(produto);
  const registrado = Number(origem.custoGerado)||0.1911;
  const st={
    id:UGC_ID,tipo:"ugc",brief:"UGC aprovado · Hook com avatar + demonstração de produto",status:"planejado",
    gerador:"omni-i2v",qualidade:"360p",formato:"9:16",criadoEm:new Date().toISOString(),
    origem:{projeto:UGC_SOURCE_ID,imagem:"avatar-de-teste-01.png",endpoint:VIDEO.i2v},
    produto, exibicao:demo.exibicao,
    plano:{titulo:"UGC Avatar — Hook aprovado + demonstração",produto:{nome:produto.nome},estrutura:"Hook → produto na câmera",estilo:"UGC natural"},
    cenas:[
      {n:1,papel:"gancho",nome:"Hook · abertura",status:"pronta",aprovada:true,arquivo:"cena-1-hook.mp4",
       duracao:+info.duracao.toFixed(2),fala:"Gente, eu tô passada! Acabei de descobrir uma coisa muito boa e precisava contar pra vocês!",
       objetivo:"Criar curiosidade e retenção nos primeiros segundos",
       prompt:origem.cenas?.[0]?.videoPrompt||origem.lab?.instrucao||"",custoBase:registrado,origem:UGC_SOURCE_ID},
      {n:2,papel:"demonstracao",nome:demo.titulo,status:"planejada",
       duracao:7,objetivo:"Mostrar o produto de forma clara e verossímil",exibicao:demo.exibicao,imagemInicial:"cena-2-primeiro-quadro.jpg",
       prompt:demo.prompt,fala:demo.fala,custoBase:0,requestId:null}
    ],
    custos:{hook:registrado,demonstracao:0,total:registrado,faturamento:"estimativa por tarifa, billing inacessível"},
    estimativa:{hook:registrado,demonstracao:etapa2BaseUSD,total:+(registrado+etapa2BaseUSD).toFixed(4),
       duracao:+(info.duracao+7).toFixed(2),porSeg:VIDEO.qualidades["360p"].usdPorSeg},
    log:[{quando:new Date().toISOString(),msg:"Hook aprovado importado da geração real; não foi gerado nem cobrado novamente."},
         {quando:new Date().toISOString(),msg:"Etapa 2 planejada automaticamente: "+demo.exibicao+"."}]
  };
  await salvar(st);
  return st;
}
export async function configurarProdutoUGC(id,produto) {
  if(!validId(id))throw error("Pipeline UGC não encontrado.",404);
  if(ugcExecutando.has(id))throw error("A cena 2 está gerando.",409);
  const st=await lerPipeline(id);
  if(!st || st.tipo!=="ugc")throw error("Pipeline UGC não encontrado.",404);
  if(st.cenas[1].status==="pronta")throw error("A cena 2 já foi gerada; não é possível mudar o produto desta versão.",409);
  const nome=String(produto?.nome||"").trim().slice(0,120);
  const descricao=String(produto?.descricao||"").trim().slice(0,500);
  if(!nome)throw error("Informe o nome do produto.");
  st.produto={nome,descricao};
  const demo=planejarDemonstracao(st.produto);
  st.exibicao=demo.exibicao;st.plano.produto.nome=nome;
  Object.assign(st.cenas[1],{nome:demo.titulo,exibicao:demo.exibicao,prompt:demo.prompt,fala:demo.fala});
  await registrarLog(st,"Produto atualizado; apresentação escolhida automaticamente: "+demo.exibicao+".");
  return st;
}
export function iniciarEtapa2UGC(id,{mock=false}={}) {
  if(!validId(id))throw error("Pipeline UGC não encontrado.",404);
  if(ugcExecutando.has(id))throw error("Etapa 2 já está em execução.",409);
  ugcExecutando.add(id);
  const job=comModo(mock,()=>gerarEtapa2UGC(id,mock)).catch(e=>console.error("[ugc]",e.message))
    .finally(()=>ugcExecutando.delete(id));
  return job;
}
export async function gerarEtapa2UGC(id,mock=false) {
  const st=await lerPipeline(id);
  if(!st||st.tipo!=="ugc")throw error("Pipeline UGC não encontrado.",404);
  const c=st.cenas[1];
  if(c.status==="pronta" && await mp4Valido(path.join(dir(id),c.arquivo||"")))
    throw error("Cena 2 já pronta; nenhuma segunda geração será cobrada.",409);
  if(!["planejado","erro","parcial","gerando"].includes(st.status))
    throw error("Estado inválido para gerar a etapa 2.",409);
  st.status="gerando"; c.status="gerando"; st.erro=null;
  await registrarLog(st, mock?"Simulando a demonstração UGC...":"Gerando a demonstração UGC real...");
  let custoRodada=0;
  try {
    const file=path.join(dir(id),mock?"cena-2-simulacao.mp4":"cena-2-produto.mp4");
    if(!(await mp4Valido(file))) {
      const imagem=path.join(dir(id),c.imagemInicial);
      const url=await enviarArquivo(imagem);
      const estado={requestId:c.requestId,salvar:async()=>{c.requestId=estado.requestId;await salvar(st);}};
      await gerarVideo({endpoint:VIDEO.i2v, file,estado,input:{
        image_url:url,prompt:c.prompt,duration:7,resolution:"360p",aspect_ratio:"9:16"
      }});
    }
    if(!mock && !c.custoBase) {
      c.custoBase=etapa2BaseUSD;
      custoRodada=etapa2BaseUSD;
      st.custos.demonstracao=etapa2BaseUSD;
      st.custos.total=+(st.custos.hook+etapa2BaseUSD).toFixed(4);
      await salvar(st);
    }
    c.arquivo="cena-2-produto.mp4"; c.status="pronta";c.requestId=null;
    await registrarLog(st,"Etapa 2 concluída; montando Hook + demonstração.");
    if(!mock) {
      await montar([path.join(dir(id),st.cenas[0].arquivo),file],path.join(dir(id),"video-final.mp4"));
      st.final="video-final.mp4";
      const info=await infoVideo(path.join(dir(id),st.final));
      st.relatorio={duracaoFinal:+info.duracao.toFixed(2),resolucao:info.largura+"x"+info.altura,custos:st.custos,
        cenasGeradas:2,cenasPlanejadas:2};
    } else {
      st.final=null; st.relatorio={simulacao:true,cenasGeradas:1,cenasPlanejadas:2};
      c.status="planejada";c.arquivo=null;
      await fs.rm(file,{force:true});
    }
    st.status=mock?"planejado":"pronto";
    await registrarLog(st,mock?"Simulação da etapa 2 concluída, nenhuma cobrança efetuada.":"Pipeline UGC com Hook + demonstração concluída!");
  } catch(e) {
    c.status="erro";c.erro=erroMsg(e);st.status="erro";st.erro=c.erro;
    await registrarLog(st,"Falha na etapa 2: "+c.erro);
  } finally {
    if(custoRodada>0)await debitar(custoRodada,"Pipeline UGC: etapa 2 ("+id+")");
    await registrar({tipo:"video",id,titulo:"Pipeline UGC — demonstração",motivo:mock?"simular":"gerar-etapa-2",custo:custoRodada,
      status:st.status,teste:mock,pipeline:true,erro:st.erro||null});
    await salvar(st);
  }
  return st;
}
