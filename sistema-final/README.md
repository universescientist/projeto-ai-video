# Gravei

Vídeos de IA que parecem gravados de verdade no celular: selfie, câmera na mão, fala em português e várias cenas com a mesma pessoa.

Modelo: **Gemini Omni Flash 1.2** (via fal.ai). As fotos iniciais das cenas são feitas com o Nano Banana 2.1.

## Como usar
**Jeito fácil:** dê dois cliques em **`Iniciar Gravei.command`**. Ele instala o que falta, inicia o sistema e abre o navegador. Deixe a janela do Terminal aberta enquanto usa.

Pelo Terminal: `npm install` (uma vez), depois `npm start`, e abra **http://localhost:3000**.

A chave da fal.ai fica no arquivo `.env` (`FAL_KEY=...`). Ela nunca vai para o navegador.

## Na tela
**Topo:** gasto do mês, **saldo** e **modo teste**.
- **Saldo:** com `FAL_BILLING_KEY` no `.env` (uma chave da fal.ai com permissão BILLING ou READONLY), mostra o saldo real. Sem ela, clique em "Definir saldo", informe o valor e o Gravei desconta cada vídeo.
- **Modo teste:** simula tudo, de graça, sem gerar vídeo de verdade.

**Novo vídeo**, em 3 passos:
1. **Quem aparece:** escolha *Usar uma foto* ou *Descrever a pessoa*. O sistema mostra qual opção vai valer e avisa se a foto for pequena. Também ficam aqui gênero, roupa e voz (6 sotaques).
2. **Cenas:** cada cena tem um tipo.
   - 🤳 **Selfie falando:** a pessoa fala para a câmera.
   - 📷 **Mostrando algo:** câmera de trás. A fala vira **narração** de quem está filmando.
   - 🎞️ **Meu vídeo:** um vídeo seu entra no vídeo final do jeito que está, sem custo.
   - ➕ **Continuar meu vídeo:** a IA continua o seu vídeo por mais 3 a 10s (experimental).
   As cenas podem ser fechadas, duplicadas e reordenadas.
3. **Ajustes finais:** nome, qualidade (720p, 1080p ou 4K), acabamento, fotos de produto e vídeo de referência (experimental).

**Resumo e custo** (painel lateral): de onde vem a pessoa, o custo de cada cena, o total, a margem de até ~10% e o saldo depois. Também mostra o **verificador de riscos**: os itens com ⛔ bloqueiam a geração, e os com ⚠ são avisos.

**Proteções:**
- O botão é bloqueado enquanto o pedido é enviado.
- O sistema avisa se você pedir **o mesmo vídeo de novo** em menos de 10 minutos.
- A geração é bloqueada se faltar saldo.

**Meus vídeos:** etapas ao vivo (Pessoa → Fotos → Vídeos → Montagem → Pronto), player, download, refazer uma cena (com o custo), tentar de novo, fazer outro a partir deste e apagar.

**🧪 Laboratório:** mesmo motor, sem roteiro. Você envia o vídeo de referência e escreve a instrução livremente, para testar instruções novas.
- **Novo vídeo a partir da referência:** até 3 vídeos de até 15s, mais até 10 imagens e a instrução. Usa o `reference-to-video`.
- **Continuar o vídeo:** 1 vídeo e a instrução, gerando de 3 a 10s a mais. Usa o `extend`.
- **Editar o vídeo** (modo padrão): 1 vídeo de até 15s e a instrução da mudança (ex.: "troque o fundo por uma praia; mantenha a pessoa, a fala e os movimentos"). O resultado tem a mesma duração do original, e o custo é cobrado por essa duração. Usa o `edit`.
- A **camada de realismo** é opcional (desligada por padrão), e a página mostra o **prompt exato** que será enviado.
- O resultado vai para "Meus vídeos" (com "gerar de novo" e "fazer outro a partir deste") e para o Histórico.

Em "Meus vídeos", cada vídeo tem **"Ver prompts enviados"**, com o texto exato usado em cada cena.

**🧩 Pipeline** (terceiro teste): você escreve um objetivo ("Crie um anúncio UGC de…") e o sistema monta o anúncio inteiro.

```
pedido → PLANEJADOR (IA) → recuperação dos trechos (código) → EDIT da fal.ai por cena → VALIDAÇÃO (código + IA) → MONTAGEM
```

- **Biblioteca** (`biblioteca/<nome>/videos/`): os vídeos de referência originais, nunca alterados. A primeira é `snaptask`, com os 21 criativos C01–C11 e AD01–AD10.
- **Catálogo** (`biblioteca/<nome>/catalogo.json`): feito **uma única vez** por uma IA que assiste cada vídeo (Gemini, via `openrouter/router/video` na fal.ai). Registra as cenas com tempos, papel narrativo, enquadramento, câmera, movimento, ambiente, luz, falas e textos. A duração e a resolução são medidas localmente. Cada vídeo tem uma impressão digital (tamanho + data) e não é reanalisado se não mudou. O modo teste usa outro arquivo, `catalogo-teste.json`.
- **Planejador** (`openrouter/router`, Gemini Pro): recebe o pedido e o **resumo** do catálogo (não reassiste os vídeos). Ele escolhe a estrutura, a referência e o trecho de cada cena, e escreve o prompt de edição de cada uma. Também define produto, personagem, cenário e estilo, que o código repete em todos os prompts para manter a continuidade. Não há prompt fixo por produto.
- **Validação do plano, por código:** referências existentes, tempos dentro do vídeo e duração dentro do limite real do gerador (EDIT: 2 a 15s). Se o plano vier inválido, o sistema pede uma correção ao planejador.
- **Gerador trocável** (`GERADORES` em `motor/pipeline.mjs`): hoje usa `omni-edit`. Para trocar o modelo, adicione uma entrada com o endpoint, os limites, os preços e o formato de entrada; o motor não muda.
- **Validação de cada cena:** primeiro por código (duração e resolução). Opcionalmente, uma IA assiste a cena e confere produto, instrução e anatomia, com no máximo 1 correção automática por cena.
- **Fila e estado:** um pipeline por vez, até 3 cenas em paralelo. O estado fica em `dados/pipelines/<id>/estado.json`, e a retomada não paga de novo.
- **Custo:** o planejamento custa ≈ US$ 0,03. Depois, o sistema mostra a estimativa (geração + validação, e o pior caso com correções) e **só gera com a sua confirmação**. No final, o relatório traz o custo real, a duração, a nota de continuidade, as correções e as falhas.

**Histórico:** gasto total, gasto do mês, vídeos prontos e a lista de tudo o que foi gerado, refeito, apagado ou ajustado (incluindo o catálogo e os planejamentos), com data e custo. Ele fica em `dados/historico.json` e não some quando você apaga um vídeo.

## Regras que tornam o vídeo natural (já embutidas)
- O vídeo segue a **foto inicial** de cada cena. Por isso o "Lugar e começo" deve conter tudo o que já está na cena (porta aberta, chovendo, produto na mão).
- **Uma ação por cena.** Mudanças (ex.: começar a chover) acontecem no corte entre cenas.
- Nunca citar celular, tela ou gravação: isso faz a IA desenhar um celular na mão. O sistema já trata a selfie e a mão livre.
- Evitar portas abrindo, comer, espelhos, outras pessoas e textos na imagem.
- Contexto brasileiro por padrão. Câmera na mão, pele de celular e som de microfone são aplicados em todos os vídeos.

## Custos (fal.ai, novembro de 2026)
| Item | Custo |
|---|---|
| Vídeo 720p / 1080p / 4K | US$ 0,082 / 0,123 / 0,246 por segundo |
| Foto inicial de cada cena | ≈ US$ 0,07 (não cobrada se você enviar a foto da cena) |
| Foto de referência da pessoa, criada quando você não envia foto | ≈ US$ 0,06, uma vez por vídeo |

Exemplo: 1 cena de 8s em 1080p custa ≈ US$ 1,05. Um vídeo de 4 cenas e 26s custa ≈ US$ 3,40.

## Estrutura
```
server.mjs          servidor web local (API + arquivos)
public/             interface (HTML, CSS, JS)
motor/core.mjs      chamadas à fal.ai, preços, acabamento e montagem
motor/plano.mjs     formulário -> plano, verificador de riscos, estimativa
motor/projeto.mjs   geração das cenas e do vídeo final (retomável)
motor/prompts.mjs   camadas de realismo dos prompts
motor/dinamicas.mjs movimentos de câmera na mão e linha do tempo da fala
motor/carteira.mjs  saldo (real da fal.ai ou local)
tools/*.swift       acabamento, montagem (aceita vídeos de tamanhos diferentes) e duração (nativos do macOS)
dados/              projetos gerados, uploads e carteira (não versionar)
```

## Limitações atuais
- **Roda no macOS:** o acabamento e a montagem usam AVFoundation. Para rodar num servidor Linux, troque `tools/` por ffmpeg.
- O **vídeo de referência** e o **continuar meu vídeo** são experimentais: ainda não foram testados com geração real.
- O saldo local é uma estimativa. O valor oficial fica no painel da fal.ai.
- Uso local, para uma pessoa: ainda não tem login, multiusuário nem cobrança de clientes.
