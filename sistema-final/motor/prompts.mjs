// Camadas de realismo da máquina de conteúdo. São aplicadas automaticamente a qualquer entrada
// (prompt livre, cena+fala, com ou sem imagem de referência). Use raw=true para desligar no vídeo.
// Princípio: descrever um momento comum gravado no celular, em linguagem simples e concreta.
import { DINAMICAS, linhaDoTempo, preencher } from "./dinamicas.mjs";

export const words = pronoun => pronoun === "he"
  ? { s: "he", o: "him", p: "his", noun: "man" }
  : { s: "she", o: "her", p: "her", noun: "woman" };
const cap = s => s[0].toUpperCase() + s.slice(1);

// Detecta o gênero pelo texto quando não informado (padrão: mulher).
export function guessPronoun(text = "") {
  return /\b(man|guy|boy|he|his|homem|rapaz|cara|garoto|moço|senhor|ele)\b/i.test(text) ? "he" : "she";
}
// Se o texto já diz que a pessoa segura/mostra algo, a mão livre fica com esse objeto (e não "vazia").
export function guessFreeHand(text = "") {
  const t = text.replace(/["“][^"”]*["”]/g, "");
  return /\b(segurando|segura|holding|holds|mostrando|mostra|shows|showing|na mão|in (her|his) hand|tomando|bebendo|drinking|comendo|eating)\b/i.test(t)
    ? "keeps holding the object described in the scene, steady and clearly the same object"
    : null;
}
// Primeira fala entre aspas dentro de um prompt livre.
export function extractDialogue(text = "") {
  const m = text.match(/["“]([^"”]{8,})["”]/);
  return m ? m[1].trim() : null;
}
// Remove a fala (entre aspas) da descrição da foto, junto com o verbo que a introduz ("e diz:", "says:").
const stripQuotes = t => (t || "")
  .replace(/,?\s*(e\s+|and\s+)?\b(fala|diz|dizendo|falando|says|saying)\b\s*:?\s*["“][^"”]*["”]/gi, ".")
  .replace(/["“][^"”]*["”]/g, ".")
  .replace(/\s+([.,])/g, "$1").replace(/[.,:]*\.[.,:]*/g, ".").replace(/\s+/g, " ").trim()
  .replace(/^\.$/, "").replace(/([^.!?])$/, "$1.");

// ---------- Camadas fixas ----------
const SKIN = "Skin looks the way a real phone front camera captures it in daylight: lifelike, soft natural texture, slightly uneven tone, a little natural shine on the nose and forehead; not airbrushed, and no exaggerated pores, dots or speckles.";
// Não citar "phone" ao falar da mão livre: mencionar o objeto faz o modelo desenhá-lo.
// Se a cena der algo para a mão livre segurar (free_hand), ela fica ocupada e não inventa objetos.
const ONE_PHONE = (w, freeHand, acaoNaCena = false) => `We see ${w.o} only from the camera's point of view: one arm extended toward the lens. ` + (freeHand
  ? `${cap(w.p)} other hand ${freeHand.replace(/\.$/, "")}, the whole time.`
  : acaoNaCena
    ? `${cap(w.p)} other hand is empty and relaxed, used only for the action described in the timeline, and empty again right after.`
    : `${cap(w.p)} other arm hangs relaxed at ${w.p} side, mostly out of frame, hand open and empty the whole time.`);
const BACKGROUND_TEXT = "Any shop signs or writing in the background are small, distant and slightly out of focus, not readable.";
const PHONE_PHOTO = "Real phone photo, not a professional shot: wide-angle front-camera perspective with deep focus, so the background stays mostly sharp (no shallow depth of field, no bokeh, no DSLR look); the extended arm is only partly visible at the edge of the frame, never a large blurry shape covering the image; natural light, slightly imperfect framing, mild sensor noise, natural colors, no retouching, no beauty filter.";
// Contexto padrão: Brasil (pessoas, lugares, roupa e clima). Pode ser trocado pelo campo "locale".
export const DEFAULT_LOCALE = "Set in Brazil: a typical everyday Brazilian place, with Brazilian people, and clothing that fits the warm Brazilian weather (light clothes, no winter coats or scarves) unless the scene says otherwise.";

// Foto de referência fixa de uma personagem da biblioteca (gerada uma vez).
export function buildCharacterPrompt(c) {
  const w = words(c.pronoun);
  return [
    `A candid, unretouched front-camera smartphone selfie of ${c.description}, wearing ${c.outfit}.`,
    `Taken indoors by a window with soft daylight, plain wall behind ${w.o}, phone held at arm's length, head and shoulders in frame, looking straight into the camera with a relaxed, neutral expression.`,
    SKIN, PHONE_PHOTO
  ].join(" ");
}

// Quadro inicial (a foto que o vídeo vai animar).
export function buildFramePrompt(job) {
  const w = words(job.pronoun), d = DINAMICAS[job.dynamic];
  const parts = [];
  if (job.mode === "character") {
    parts.push(`The person in this photo must be exactly the same person from the reference image, not a lookalike: identical face shape, eyes, nose, lips, eyebrows, skin tone and hairstyle.`);
    if (job.character.outfit) parts.push(`${cap(w.s)} is wearing exactly ${job.character.outfit}, and nothing else on top (no jacket, no extra layers, no accessories that are not in the reference).`);
  } else if (job.mode === "reference") {
    parts.push(`Use the reference image${job.refs.length > 1 ? "s" : ""} faithfully: any person keeps exactly the same face, hair and identity (not a lookalike), and any product or object keeps exactly the same shape, colors, label and details.`);
  } else if (job.mode === "project") {
    // Projeto multi-cena: as referências vêm em ordem fixa: pessoa, [produto...], [cena anterior].
    parts.push(`Reference image 1 is the person: the person in this photo must be exactly the same person, not a lookalike: identical face shape, eyes, nose, lips, eyebrows, skin tone and hairstyle.`);
    if (job.outfit) parts.push(`${cap(w.s)} is wearing exactly ${job.outfit}, and nothing else on top unless the scene says so.`);
    if (job.productRefs) parts.push(`Reference image${job.productRefs > 1 ? "s 2-" + (job.productRefs + 1) : " 2"} show${job.productRefs > 1 ? "" : "s"} the product: keep exactly the same shape, colors, label and details.`);
    if (job.hasPrev) parts.push(`The last reference image is an earlier moment of the same video: keep the same place and time of day; the weather and light follow this scene's description (they can change, e.g. rain starting).`);
  }
  const subject = job.mode === "text" && job.subject ? ` of ${job.subject}` : "";
  parts.push(`A candid front-camera smartphone selfie photo${subject}, vertical frame; ${w.s} is ${preencher(d.pose, w)}.`);
  parts.push(stripQuotes(job.scene));
  parts.push(job.locale);
  parts.push(`${cap(w.s)} is looking at the phone screen with a natural, relaxed expression, lips slightly parted as if about to speak.`);
  parts.push(ONE_PHONE(w, job.freeHand), BACKGROUND_TEXT, SKIN, PHONE_PHOTO);
  return parts.filter(Boolean).join(" ");
}

// Prompt do vídeo, com linha do tempo calculada pela duração da fala.
export function buildVideoPrompt(job) {
  const w = words(job.pronoun), d = DINAMICAS[job.dynamic], f = s => preencher(s, w);
  const t = linhaDoTempo(job.duration, job.dialogue);
  const speech = job.dialogueInScene
    ? `${w.s} says the line quoted above, talking casually to the camera like updating friends, in natural Brazilian Portuguese with a native accent and normal conversational pace.`
    : `${w.s} talks casually to the camera like updating friends, in natural Brazilian Portuguese with a native accent and normal conversational pace, and says: "${job.dialogue}"`;

  const beats = [];
  if (job.dialogue) {
    beats.push(`0.0-${t.inicioFala.toFixed(1)}s: ${f(d.abertura)}.`);
    beats.push(`${t.inicioFala.toFixed(1)}-${t.fimFala.toFixed(1)}s: ${speech}`);
    if (t.fimFala < job.duration) beats.push(`${t.fimFala.toFixed(1)}-${job.duration.toFixed(1)}s: ${job.ending ? job.ending.replace(/\.$/, "") + ", then " : ""}${w.s} ${f(d.final)}.`);
  } else {
    beats.push(`0.0-${job.duration.toFixed(1)}s: ${f(d.abertura)}.${job.ending ? " " + job.ending : ""}`);
  }

  const fromImage = job.mode !== "direct";
  return [
    fromImage
      ? `A real, unplanned smartphone selfie video continuing exactly from this image: the ${w.noun} in the image is recording ${w.o}self with the front camera, vertical video, one continuous ${job.duration}-second take.`
      : `A real, unplanned smartphone selfie video${job.subject ? " of " + job.subject : ""}, recording ${w.o}self with the front camera, vertical video, one continuous ${job.duration}-second take.`,
    job.scene,
    job.action ? `What happens in this scene: ${job.action.replace(/\.$/, "")}.` : null,
    job.locale,
    `Timeline: ${beats.join(" ")}`,
    `Camera: handheld phone, not a gimbal. ${f(d.movimento)} Autofocus and exposure adjust slightly on their own.`,
    ONE_PHONE(w, job.freeHand, /free hand|other hand/i.test(job.ending || "")),
    `Behavior: natural blinking, small unplanned facial expressions, short breaths between phrases, ${w.p} lips matching every Portuguese syllable.`,
    `Sound recorded by the phone microphone: ${w.p} voice close and clear, real ambient noise of the place, no music.`,
    job.voice ? `${cap(w.p)} voice: ${job.voice.replace(/\.$/, "")}; exactly this same voice in every scene of the video.` : null,
    SKIN, BACKGROUND_TEXT,
    fromImage ? `Keep ${w.p} face, hair, clothes, any product and the place exactly as in the image for the whole video.` : null
  ].filter(Boolean).join("\n");
}

// ---------- Câmera traseira (a pessoa vira o celular para mostrar algo; ela não aparece) ----------
const REAR_PHONE_LOOK = "Real phone footage from the rear camera, not a professional shot: deep focus, natural colors, slight imperfect framing, mild sensor noise, no bokeh, no cinematic grading.";

export function buildRearFramePrompt(job) {
  return [
    job.hasPrev ? "The reference image is an earlier moment in the same place: keep the same place and time of day; the weather follows this scene's description." : null,
    `A candid photo taken with a phone's rear camera, vertical frame, held by someone standing there (no person visible in the photo). ${stripQuotes(job.scene)}`,
    job.locale, BACKGROUND_TEXT, REAR_PHONE_LOOK
  ].filter(Boolean).join(" ");
}

export function buildRearVideoPrompt(job) {
  // Câmera traseira: a pessoa não aparece. Se houver fala, é narração de quem está filmando (fora do quadro).
  const w = words(job.pronoun);
  const t = linhaDoTempo(job.duration, job.dialogue);
  const timeline = job.dialogue ? [
    `Timeline: 0.0-${t.inicioFala.toFixed(1)}s: the view as in the image.`,
    `${t.inicioFala.toFixed(1)}-${t.fimFala.toFixed(1)}s: the ${w.noun} holding the phone, who is not visible, speaks off-camera in natural Brazilian Portuguese with a native accent, casually, like showing something to friends: "${job.dialogue}"`,
    t.fimFala < job.duration ? `${t.fimFala.toFixed(1)}-${job.duration.toFixed(1)}s: ${job.ending ? job.ending.replace(/\.$/, "") : "the view continues"}.` : null
  ].filter(Boolean).join(" ") : null;
  return [
    `A real, unplanned smartphone video recorded with the rear camera, continuing exactly from this image: the person filming is holding the phone and is not visible, vertical video, one continuous ${job.duration}-second take.`,
    job.scene,
    job.action ? `What happens: ${job.action.replace(/\.$/, "")}.` : null,
    !job.dialogue && job.ending ? `Then: ${job.ending}` : null,
    timeline,
    job.locale,
    "Camera: handheld phone, not a gimbal: small natural hand tremors, a slow slight drift and one small framing correction; autofocus and exposure adjust slightly on their own.",
    job.dialogue
      ? `Sound recorded by the phone microphone: the off-camera voice close and clear${job.voice ? ` (${job.voice.replace(/\.$/, "")}, the same voice as in the other scenes)` : ""}, plus the real ambient sound of the place; no music.`
      : "Sound recorded by the phone microphone: only the real ambient sound of the place, no voice, no music.",
    BACKGROUND_TEXT,
    "Keep the place, light and weather exactly as in the image, changing only as described."
  ].filter(Boolean).join("\n");
}

// Continuar um vídeo do usuário (extend): a IA segue a partir do último quadro do vídeo enviado.
export function buildExtendPrompt(job) {
  const base = job.camera === "rear" ? buildRearVideoPrompt(job) : buildVideoPrompt(job);
  const corpo = base.split("\n").slice(1).join("\n").replace("exactly as in the image", "exactly as in the video");
  return `Continue this real smartphone video seamlessly from its last frame for ${job.duration} more seconds, as the same continuous recording: same person, clothes, place, light, camera style and the same voice.\n` + corpo;
}
