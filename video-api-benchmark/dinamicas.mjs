// Biblioteca de dinâmicas: como a pessoa e o celular se movem em cada tipo de gravação.
// Cada dinâmica define a pose do quadro inicial e a física da câmera na mão durante o vídeo.
// {s} = she/he, {o} = her/him, {p} = her/his, {S} = She/He
// Regra: nunca citar tela, gravar, parar de gravar ou celular: o modelo desenha o celular na mão.

export const DINAMICAS = {
  andando: {
    descricao: "selfie andando na rua",
    pose: "caught mid-stride, phone held at arm's length slightly above eye level and tilted a little, {p} extended arm visible at the edge of the frame",
    abertura: "{S} is already walking; {s} glances down for a split second, then looks into the lens",
    movimento: "The phone bobs gently up and down in rhythm with {p} footsteps, with small wrist rotations and a slight sideways sway. The framing drifts and {s} keeps correcting it, sometimes cutting off the top of {p} head. The background moves past with real walking parallax.",
    final: "keeps walking, still in the middle of the moment"
  },
  parado: {
    descricao: "selfie parado(a) em pé",
    pose: "standing still, phone at arm's length at eye level, relaxed shoulders",
    abertura: "{S} is already in the moment, standing relaxed",
    movimento: "The phone is almost still: only tiny hand tremors, a slow drift of the frame, and one small weight shift from one foot to the other.",
    final: "stays in the moment, looking into the lens with a natural expression"
  },
  sentado: {
    descricao: "selfie sentado(a) (carro, sofá, mesa)",
    pose: "sitting, phone held closer than arm's length with the elbow resting, slightly low angle",
    abertura: "{S} settles back in the seat and props {p} elbow",
    movimento: "The phone is held close and steady with small natural shifts as {s} gestures with {p} other hand and leans slightly while talking.",
    final: "leans back slightly, still looking into the lens"
  }
};

// Velocidade de fala casual em português brasileiro (palavras por segundo).
const PALAVRAS_POR_SEG = 3.0;
const PAUSA_SEG = 0.5;      // cada "..." vira uma pausa
const ABERTURA_SEG = 0.6;   // tempo antes de começar a falar

export function falaDuracao(dialogo) {
  if (!dialogo) return 0;
  const palavras = dialogo.trim().split(/\s+/).length;
  const pausas = (dialogo.match(/\.\.\.|…/g) || []).length;
  return palavras / PALAVRAS_POR_SEG + pausas * PAUSA_SEG;
}

// Linha do tempo: abertura -> fala -> final. Retorna os trechos e um aviso se a fala não couber.
export function linhaDoTempo(duracao, dialogo) {
  const fala = falaDuracao(dialogo);
  const inicioFala = dialogo ? ABERTURA_SEG : 0;
  const fimFala = +(inicioFala + fala).toFixed(1);
  const sobra = duracao - fimFala;
  const aviso = dialogo && sobra < 0.8
    ? `a fala leva ~${fala.toFixed(1)}s e quase não cabe em ${duracao}s (sobra ${sobra.toFixed(1)}s). Aumente a duração ou encurte a fala.`
    : null;
  return { inicioFala, fimFala: Math.min(fimFala, duracao), aviso };
}

export function preencher(texto, w) {
  return texto.replace(/\{s\}/g, w.s).replace(/\{o\}/g, w.o).replace(/\{p\}/g, w.p)
    .replace(/\{S\}/g, w.s[0].toUpperCase() + w.s.slice(1));
}
