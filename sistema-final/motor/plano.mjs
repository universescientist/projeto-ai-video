// Formulário do usuário -> plano do motor, verificador de riscos e estimativa de custo.
// Tudo por regras fixas (sem IA): as regras vêm do que validamos nos testes.
import { VIDEO, IMAGEM } from "./core.mjs";
import { DINAMICAS, falaDuracao, linhaDoTempo } from "./dinamicas.mjs";

export const LIMITES = { minDur: 3, maxDur: 15, durLonga: 10, maxPalavras: 25, folga: 1.4, durSemFala: 5, minExt: 3, maxExt: 10 };

// Tipos de cena:
//   selfie     -> pessoa falando para a câmera frontal (IA)
//   traseira   -> mostra algo com a câmera de trás; a fala vira narração de quem filma (IA)
//   meu-video  -> vídeo do usuário usado como está (grátis)
//   continuar  -> a IA continua o vídeo do usuário (cobra só o trecho novo)
export const TIPOS = ["selfie", "traseira", "meu-video", "continuar"];
export const tipoDa = c => TIPOS.includes(c.tipo) ? c.tipo : (c.camera === "traseira" ? "traseira" : "selfie");
const usaIA = c => tipoDa(c) === "selfie" || tipoDa(c) === "traseira";

export const VOZES = {
  "fem-sp": "warm, relaxed native Brazilian female voice with a São Paulo accent, conversational and informal",
  "fem-rj": "warm, lively native Brazilian female voice with a Rio de Janeiro (carioca) accent, conversational and informal",
  "fem-ne": "warm, friendly native Brazilian female voice with a northeastern Brazilian accent, conversational and informal",
  "masc-sp": "relaxed native Brazilian male voice with a São Paulo accent, conversational and informal",
  "masc-rj": "relaxed, lively native Brazilian male voice with a Rio de Janeiro (carioca) accent, conversational and informal",
  "masc-ne": "friendly native Brazilian male voice with a northeastern Brazilian accent, conversational and informal"
};

const txt = s => String(s ?? "").trim();
const palavras = s => txt(s) ? txt(s).split(/\s+/).length : 0;

export function duracaoCena(c) {
  const t = tipoDa(c);
  if (t === "meu-video") return Math.round((Number(c.meuVideoDuracao) || 0) * 10) / 10;
  if (c.duracao && c.duracao !== "auto") return Number(c.duracao);
  const min = t === "continuar" ? LIMITES.minExt : 4, max = t === "continuar" ? LIMITES.maxExt : LIMITES.maxDur;
  if (txt(c.fala)) return Math.min(max, Math.max(min, Math.ceil(falaDuracao(c.fala) + LIMITES.folga + (txt(c.acao) ? 1 : 0))));
  return Math.min(max, LIMITES.durSemFala);
}

// ---------- Verificador de riscos ----------
// Limite de palavra que entende acentos (o \b do JavaScript não entende "ç", "ã" etc.).
const pal = alternativas => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternativas})(?![\\p{L}\\p{N}])`, "iu");
const REGRAS = [
  { re: pal("celular|telefone|smartphone|iphone|phone|tela|screen|gravar|gravando|grava|filmando|filmar|recording|c[âa]mera do celular"),
    msg: "Menciona celular, tela ou gravação.", dica: "Citar o aparelho faz a IA desenhar um celular na mão. Descreva só a cena; o sistema já trata a selfie." },
  { re: pal("abre|abrir|abrindo|fecha|fechar|entrega|entregar|pega|pegar|pegando|comendo|come|mastiga|espelho|girar?|virar? a c[âa]mera|vira o celular|amarra|veste|vestindo|tira a"),
    msg: "Interação física difícil (abrir, pegar, comer, espelho, girar a câmera...).", dica: "Comece a cena com o resultado pronto (ex.: porta já aberta, objeto já na mão)." },
  { re: pal("come[çc]a a chover|come[çc]a a|passa a|anoitece|escurece|amanhece|vira|se transforma|muda de|starts to|begins to"),
    msg: "Mudança acontecendo dentro da cena.", dica: "A IA mantém o estado da foto inicial. Coloque o novo estado já no 'Lugar' (ex.: 'já está chovendo') e use o corte entre cenas para a mudança." },
  { re: pal("outra pessoa|amig[oa]s?|namorad[oa]|marido|esposa|m[ãa]e|pai|filh[oa]s?|crian[çc]a|beb[êe]|duas pessoas|com algu[ée]m|vendedor[a]?|atendente"),
    msg: "Outras pessoas na cena.", dica: "Pessoas extras aumentam bastante os erros (rostos, mãos). Prefira só a pessoa principal." },
  { re: pal("texto|placa|legenda|letreiro|logo|logotipo|escrito|escrita|nome da loja|marca|apple|samsung|nike|adidas|coca[- ]?cola|mcdonald'?s|ifood|natura|botic[áa]rio"),
    msg: "Pede texto, logotipo ou marca na imagem.", dica: "Logos e textos costumam sair embaralhados ou distorcidos. Descreva o tipo de lugar (ex.: 'loja de eletrônicos clara e moderna') em vez da marca." }
];
const NARRATIVA_NO_LUGAR = pal("come[çc]a falando|fala que|falando que|diz que|dizendo que|conta que|contando que|comenta que|explica que");

export function verificarRiscos(form) {
  const r = [];
  const add = (nivel, cena, msg, dica = "") => r.push({ nivel, cena, msg, dica });
  const cenas = form.cenas || [];
  if (!cenas.length) add("erro", null, "Adicione pelo menos uma cena.");
  const precisaPessoa = cenas.some(c => tipoDa(c) === "selfie" && !c.fotoInicial);
  if (precisaPessoa && !form.pessoa?.foto && !txt(form.pessoa?.descricao))
    add("erro", null, "Envie uma foto da pessoa ou descreva a aparência dela.", "Sem isso, cada cena pode criar uma pessoa diferente.");
  if (!form.pessoa?.foto && !txt(form.pessoa?.roupa) && cenas.filter(c => tipoDa(c) === "selfie").length > 1)
    add("aviso", null, "Roupa não definida.", "Descreva a roupa para ela ficar igual em todas as cenas.");
  if ((form.produtos || []).length && !cenas.some(c => txt(c.mao)))
    add("aviso", null, "Você enviou foto de produto, mas nenhuma cena tem a mão segurando algo.", "Use o campo 'Mão livre segura' (ex.: 'o pote do creme').");

  cenas.forEach((c, i) => {
    const n = i + 1, t = tipoDa(c), dur = duracaoCena(c);
    if (t === "meu-video") {
      if (!c.meuVideo) add("erro", n, "Envie o seu vídeo para esta cena.");
      else if (dur > 60) add("aviso", n, `Seu vídeo tem ${dur}s.`, "Vídeos longos deixam o resultado final longo; corte antes se puder.");
      return;
    }
    if (t === "continuar") {
      if (!c.meuVideo) add("erro", n, "Envie o vídeo que a IA vai continuar.");
      if (dur < LIMITES.minExt || dur > LIMITES.maxExt) add("erro", n, `A continuação deve ter de ${LIMITES.minExt} a ${LIMITES.maxExt}s.`);
    } else {
      if (!txt(c.lugar) && !c.fotoInicial) add("erro", n, "Descreva o lugar e como a cena começa.");
      if (dur < LIMITES.minDur || dur > LIMITES.maxDur) add("erro", n, `Duração de ${dur}s fora do limite (${LIMITES.minDur} a ${LIMITES.maxDur}s).`);
    }
    if (txt(c.fala)) {
      const a = linhaDoTempo(dur, c.fala).aviso;
      if (a) add("erro", n, "A fala não cabe na duração.", a);
      if (palavras(c.fala) > LIMITES.maxPalavras) add("aviso", n, `Fala longa (${palavras(c.fala)} palavras).`, "Divida em duas cenas para soar mais natural.");
    }
    if (dur > LIMITES.durLonga && t !== "continuar") add("aviso", n, `Cena longa (${dur}s).`, "Acima de 10s a pessoa e o cenário variam mais.");
    if (NARRATIVA_NO_LUGAR.test(txt(c.lugar))) add("aviso", n, "O campo 'Lugar' está descrevendo o que a pessoa fala.", "Em 'Lugar' descreva só onde ela está e como a cena começa. O que ela diz vai no campo 'Fala'.");
    const juntos = [c.lugar, c.acao, c.final, c.mao].map(txt).join(" | ");
    for (const regra of REGRAS) if (regra.re.test(juntos)) add("aviso", n, regra.msg, regra.dica);
    const passos = (txt(c.acao).match(/(?<![\p{L}])(e depois|depois|então|em seguida|e aí)(?![\p{L}])|,/giu) || []).length;
    if (passos >= 2) add("aviso", n, "Muitas ações numa cena só.", "Uma ação por cena funciona melhor; divida em duas cenas.");
    if (t === "traseira" && txt(c.mao)) add("aviso", n, "Mão livre não se aplica à câmera traseira (a pessoa não aparece).");
    if (c.mesmoLugar && i > 0 && tipoDa(cenas[i - 1]) === "meu-video")
      add("aviso", n, "'Mesmo lugar da anterior' não funciona depois de um vídeo seu.", "Descreva o lugar no campo 'Lugar'.");
  });
  return r;
}

// ---------- Estimativa ----------
export function estimar(form) {
  const q = VIDEO.qualidades[form.qualidade] ? form.qualidade : VIDEO.padrao;
  const porSeg = VIDEO.qualidades[q].usdPorSeg;
  const cenas = (form.cenas || []).map(c => {
    const t = tipoDa(c), dur = duracaoCena(c);
    if (t === "meu-video") return { tipo: t, duracao: dur, quadro: 0, video: 0, total: 0 };
    const quadro = t === "continuar" || c.fotoInicial ? 0 : IMAGEM.usdQuadro;
    return { tipo: t, duracao: dur, quadro, video: +(dur * porSeg).toFixed(4), total: +(quadro + dur * porSeg).toFixed(4) };
  });
  const precisaPessoa = !form.pessoa?.foto && (form.cenas || []).some(c => tipoDa(c) === "selfie" && !c.fotoInicial);
  const pessoa = precisaPessoa ? IMAGEM.usdPessoa : 0;
  const total = +(pessoa + cenas.reduce((s, c) => s + c.total, 0)).toFixed(2);
  // Margem: a fal.ai também cobra tokens de texto/imagem e o "raciocínio" do modelo de imagem.
  return { qualidade: q, porSeg, pessoa, cenas, total, maximo: +(total * 1.1).toFixed(2),
    duracao: +cenas.reduce((s, c) => s + c.duracao, 0).toFixed(1), pessoaFonte: form.pessoa?.foto ? "foto" : precisaPessoa ? "descricao" : "nenhuma" };
}

// ---------- Formulário -> plano do motor ----------
export function montarPlano(form) {
  const pronoun = form.genero === "he" ? "he" : "she";
  return {
    titulo: txt(form.titulo) || "Sem título",
    pronoun,
    person: form.pessoa?.foto ? "as in the reference photo" : txt(form.pessoa?.descricao),
    outfit: txt(form.pessoa?.roupa) || (form.pessoa?.foto ? "the same clothes as in the reference photo" : "a simple plain everyday T-shirt"),
    voice: VOZES[form.voz] || txt(form.voz) || VOZES[pronoun === "he" ? "masc-sp" : "fem-sp"],
    qualidade: VIDEO.qualidades[form.qualidade] ? form.qualidade : VIDEO.padrao,
    acabamento: form.acabamento || "leve",
    pessoaFoto: form.pessoa?.foto || null,
    produtos: form.produtos || [],
    videoRef: form.videoRef || null,
    scenes: (form.cenas || []).map((c, i) => {
      const t = tipoDa(c);
      return {
        source: t === "meu-video" ? "own" : t === "continuar" ? "extend" : "ai",
        camera: t === "traseira" ? "rear" : "front",
        dynamic: DINAMICAS[c.dinamica] ? c.dinamica : (t === "traseira" ? "parado" : "andando"),
        scene: txt(c.lugar),
        action: txt(c.acao) || null,
        dialogue: txt(c.fala) || null,
        ending: txt(c.final) || null,
        free_hand: txt(c.mao) && t !== "traseira" ? `holds ${txt(c.mao)}` : null,
        duration: duracaoCena(c),
        same_place_as_previous: i > 0 && !!c.mesmoLugar && tipoDa(form.cenas[i - 1]) !== "meu-video",
        first_frame: t === "selfie" || t === "traseira" ? (c.fotoInicial || null) : null,
        video_ref: t === "selfie" ? (c.videoRef || null) : null,
        own_video: t === "meu-video" || t === "continuar" ? (c.meuVideo || null) : null
      };
    })
  };
}
