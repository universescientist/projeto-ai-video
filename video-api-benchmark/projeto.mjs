// CLI do motor de projetos multi-cena (o front-end vai chamar lib/projeto.mjs diretamente).
//
//   node projeto.mjs --prompt="..." [--pessoa=foto.jpg] [--produto=a.png|b.png] [--id=nome]
//        (sem flag)  mostra o plano de cenas e o custo (grátis). "Cena 1: ... Cena 2: ..." = várias cenas
//        --run       gera tudo e monta o vídeo final (pago; respeita --max-cost)
//        --mock      simula tudo sem API e sem custo
import { criarProjeto } from "./lib/projeto.mjs";
import { usd } from "./lib/core.mjs";
import fs from "node:fs";

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, ...v] = a.replace(/^--/, "").split("=");
  return [k, v.length ? v.join("=") : true];
}));
if (!args.prompt && !args.plano) { console.error('Uso: node projeto.mjs (--prompt="..." | --plano=plano.json) [--pessoa=foto.jpg] [--produto=foto.png] [--run | --mock]'); process.exit(1); }
const plano = args.plano ? JSON.parse(fs.readFileSync(args.plano, "utf8")) : undefined;

try {
  const r = await criarProjeto({
    id: args.id, prompt: args.prompt, plano, refazer: args.refazer ? String(args.refazer).split(",").map(Number) : [], pessoa: args.pessoa || null,
    produtos: args.produto ? String(args.produto).split("|") : [],
    gerar: !!(args.run || args.mock), mock: !!args.mock,
    maxCost: Number(args["max-cost"] ?? 10), resolution: args.resolution, acabamento: args.acabamento,
    onProgress: ev => console.log(`[${ev.etapa}] ${ev.msg}`)
  });
  console.log(`\nProjeto: ${r.id} | pasta: ${r.dir}`);
  console.log(`Pessoa: ${r.plano.person ?? "(da foto/descrição)"} | roupa: ${r.plano.outfit ?? "-"}`);
  console.log(`Voz: ${r.plano.voice ?? "-"}`);
  r.plano.scenes.forEach((c, i) => console.log(`\nCena ${i + 1} (${c.duration}s, ${c.dynamic}${c.same_place_as_previous ? ", mesmo lugar" : ""}):\n  ${c.scene}${c.dialogue ? `\n  Fala: "${c.dialogue}"` : ""}${c.free_hand ? `\n  Mão livre: ${c.free_hand}` : ""}`));
  console.log(`\nDuração total: ${r.estimativa.duracao}s | custo estimado: ${usd(r.estimativa.total)}`);
  if (r.gerado) console.log(`\n✓ Vídeo final: ${r.arquivo}`);
  else console.log("\nNada gerado. Para gerar: mesmo comando com --run");
} catch (e) {
  console.error("\n✗ " + (e?.message ?? e));
  process.exit(1);
}
