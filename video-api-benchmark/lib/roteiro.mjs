// Roteiro: transforma o prompt do cliente num plano de cenas, SEM IA (regras fixas, grátis).
// - "Cena 1: ... Cena 2: ..." -> uma cena por marcador.
// - Sem marcadores -> uma cena só.
// Pessoa, roupa e voz recebem descrições padrão idênticas em todas as cenas (a foto de referência garante o rosto).
import { DINAMICAS, falaDuracao } from "../dinamicas.mjs";
import { extractDialogue, guessPronoun, guessFreeHand } from "../prompts.mjs";

export const LIMITES = { maxCenas: 6, minDur: 4, maxDur: 10, folgaFala: 1.4 };

// Divide "Cena 1: ... Cena 2: ..." sem IA.
function dividir(prompt) {
  const partes = prompt.split(/(?:^|\n|\s)(?:cena|scene)\s*\d+\s*[:\-–]\s*/i).map(s => s.trim()).filter(Boolean);
  const pronoun = guessPronoun(prompt);
  return {
    title: "Projeto", pronoun, origem: partes.length > 1 ? "marcadores" : "cena única",
    // Sem IA: descrições padrão, idênticas em todas as cenas (a foto de referência garante o rosto).
    person: `an ordinary Brazilian ${pronoun === "he" ? "man" : "woman"} in their late twenties, natural everyday look`,
    outfit: "a simple plain everyday T-shirt",
    voice: "natural, warm, mid-pitched, relaxed, with a neutral Brazilian Portuguese accent",
    scenes: partes.map(p => {
      const dialogue = extractDialogue(p);
      const words = dialogue ? falaDuracao(dialogue) : 0;
      return { scene: p, dialogue, dialogueInScene: !!dialogue,
        dynamic: /sentad|carro|sofá|mesa/i.test(p) ? "sentado" : /parad|em pé/i.test(p) ? "parado" : "andando",
        duration: Math.min(LIMITES.maxDur, Math.max(LIMITES.minDur, Math.ceil(words + LIMITES.folgaFala))),
        free_hand: guessFreeHand(p), ending: null, same_place_as_previous: false };
    })
  };
}

// Corrige o que dá para corrigir e recusa o resto.
export function validarPlano(plano) {
  const erros = [];
  if (!Array.isArray(plano.scenes) || !plano.scenes.length) erros.push("plano sem cenas");
  if (plano.scenes?.length > LIMITES.maxCenas) erros.push(`plano com ${plano.scenes.length} cenas (máx. ${LIMITES.maxCenas})`);
  plano.pronoun = plano.pronoun === "he" ? "he" : "she";
  (plano.scenes || []).forEach((c, i) => {
    if (!c.scene?.trim()) erros.push(`cena ${i + 1} sem descrição`);
    if (!DINAMICAS[c.dynamic]) c.dynamic = "andando";
    c.camera = c.camera === "rear" ? "rear" : "front";
    // free_hand é só o que a mão SEGURA a cena toda. Ações (abrir, pegar, mostrar depois) vão para o ending,
    // senão a foto inicial já mostra a ação feita (ex.: mão na porta antes da hora).
    if (c.free_hand && /\b(reach|reaches|open|opens|slide|slides|grab|grabs|pick|picks|near the end|then|later)\b/i.test(c.free_hand)) {
      c.ending = [c.ending, c.free_hand.replace(/^(is empty;?\s*)/i, "with the free hand ")].filter(Boolean).join("; ");
      c.free_hand = null;
    }
    if (c.camera === "rear" && c.dialogue) erros.push(`cena ${i + 1}: câmera traseira não mostra a boca; use fala só em cenas de selfie`);
    const precisa = c.dialogue ? Math.ceil(falaDuracao(c.dialogue) + LIMITES.folgaFala) : LIMITES.minDur;
    c.duration = Math.max(Number(c.duration) || 0, precisa, LIMITES.minDur);
    if (c.duration > LIMITES.maxDur) erros.push(`cena ${i + 1}: a fala é longa demais para ${LIMITES.maxDur}s; divida em duas cenas`);
    if (i === 0) c.same_place_as_previous = false;
  });
  if (erros.length) throw new Error("Plano inválido:\n- " + erros.join("\n- "));
  return plano;
}

export function planejar({ prompt }) {
  return { plano: validarPlano(dividir(prompt)), custo: 0 };
}
