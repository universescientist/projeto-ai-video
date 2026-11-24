// Histórico permanente de gastos e ações. Fica em dados/historico.json e NÃO é apagado junto com os vídeos.
import fs from "node:fs/promises";
import path from "node:path";
import { DADOS } from "./core.mjs";

const ARQ = path.join(DADOS, "historico.json");
let fila = Promise.resolve();

export async function lerHistorico() {
  try { return JSON.parse(await fs.readFile(ARQ, "utf8")); } catch { return []; }
}

// evento: { tipo: "video" | "apagado", id, titulo, motivo, cenas, custo, status, teste, erro }
export function registrar(evento) {
  fila = fila.then(async () => {
    const h = await lerHistorico();
    h.push({ quando: new Date().toISOString(), ...evento });
    const tmp = ARQ + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(h, null, 2));
    await fs.rename(tmp, ARQ);
  });
  return fila;
}
