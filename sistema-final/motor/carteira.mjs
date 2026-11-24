// Saldo: lê o saldo real da fal.ai (precisa de chave com permissão de billing) ou usa uma carteira local.
import fs from "node:fs/promises";
import path from "node:path";
import { DADOS } from "./core.mjs";

const ARQ = path.join(DADOS, "carteira.json");
export const lerCarteira = async () => { try { return JSON.parse(await fs.readFile(ARQ, "utf8")); } catch { return { saldo: null, historico: [] }; } };
const gravar = c => fs.writeFile(ARQ, JSON.stringify(c, null, 2));

async function saldoFal() {
  const key = process.env.FAL_BILLING_KEY || process.env.FAL_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://api.fal.ai/v1/account/billing?expand=credits", { headers: { Authorization: "Key " + key } });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.credits ? { valor: Number(j.credits.current_balance), moeda: j.credits.currency || "USD" } : null;
  } catch { return null; }
}

// { fonte: "fal" | "local" | "nenhum", valor, moeda }
export async function saldo() {
  const real = await saldoFal();
  if (real) return { fonte: "fal", ...real };
  const c = await lerCarteira();
  return c.saldo == null ? { fonte: "nenhum", valor: null, moeda: "USD" } : { fonte: "local", valor: c.saldo, moeda: "USD" };
}

export async function definirSaldo(valor) {
  const c = await lerCarteira();
  c.saldo = Number(valor);
  c.historico.push({ quando: new Date().toISOString(), tipo: "definido", valor: c.saldo });
  await gravar(c);
}

// Desconta da carteira local (no saldo real da fal.ai o desconto é automático).
export async function debitar(valor, descricao) {
  const c = await lerCarteira();
  if (c.saldo == null) return;
  c.saldo = +(c.saldo - valor).toFixed(4);
  c.historico.push({ quando: new Date().toISOString(), tipo: "gasto", valor: -valor, descricao });
  await gravar(c);
}
