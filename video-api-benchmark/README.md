# Video API Benchmark — Kling 3.0 Pro x Seedance 2.0 Fast

## Objetivo
Comparar os dois modelos com o mesmo prompt, duração de 5 segundos, formato vertical 9:16 e áudio nativo ativado.

## Estrutura
- `benchmark.mjs`: executa o benchmark e baixa os vídeos.
- `.env.example`: modelo da variável de ambiente.
- `.env`: chave privada local da fal.ai (não versionar nem compartilhar).
- `results/`: vídeos MP4 e metadados JSON gerados.
- `package.json` / `package-lock.json`: dependências e scripts.

## Pré-requisitos
- Node.js instalado.
- Dependências instaladas com `npm install`.
- Chave pessoal da fal.ai em `FAL_KEY`, no arquivo `.env`.

## Preparação da chave
Na pasta deste projeto, crie o arquivo `.env` copiando `.env.example` e substitua o valor de exemplo pela sua chave pessoal:

```env
FAL_KEY=sua_chave_pessoal_aqui
```

Nunca envie a chave pelo chat, não a coloque no código e não faça commit do arquivo `.env`. O `.gitignore` já exclui `.env`, `node_modules/` e `results/`.

## Comandos
```bash
npm install
npm test
```

`npm test` executa somente a validação/preflight: não envia geração e não consome créditos.

Somente depois de conferir a configuração e aceitar o custo estimado, execute:

```bash
npm test -- --run
```

Esse comando envia duas gerações à fal.ai e consome créditos. Não execute para simples validação.

## Projetos multi-cena (produto)
O cliente manda **um prompt**, com ou sem foto da pessoa e/ou do produto. O motor devolve **um vídeo final** com várias cenas consistentes.

```bash
npm run projeto -- --prompt='...'                                          # mostra o plano de cenas e o custo (grátis)
npm run projeto -- --prompt='...' --pessoa=eu.jpg --produto=creme.png --run   # gera e monta (pago)
npm run projeto -- --prompt='Cena 1: ... Cena 2: ...' --run                 # várias cenas, montadas num vídeo só
npm run projeto -- --prompt='...' --mock                                    # simula tudo sem custo
```
Use `--id=nome` para nomear o projeto. Rodar de novo com o mesmo id retoma de onde parou, sem pagar de novo.

Etapas, todas em `results/projetos/<id>/`:
1. **Roteiro** (`projeto.json`): sem IA e grátis. Cada marcador "Cena N:" vira uma cena (sem marcadores, o vídeo tem uma cena só). A duração de cada cena (4–10s) é calculada pela fala, e pessoa, roupa e voz recebem uma descrição padrão, igual em todas as cenas.
2. **Elenco** (`pessoa.jpg`): a foto do cliente, ou uma foto gerada uma única vez (≈ US$ 0,06).
3. **Quadros** (`cena-N-frame.jpg`): gerados em sequência. As referências são a pessoa, o produto e a cena anterior quando o lugar é o mesmo. Mantém rosto, roupa, produto, lugar e luz.
4. **Vídeos** (`cena-N.mp4` + `-final.mp4`): gerados em paralelo, com todas as camadas de realismo e a mesma descrição de voz.
5. **Montagem** (`video-final.mp4`): junta as cenas em ordem (AVFoundation, local, grátis).

Para o front-end, chame `criarProjeto()` de `lib/projeto.mjs`. Ela recebe prompt, imagens, `gerar`, `maxCost` e `onProgress`, e devolve plano, estimativa e arquivo final.

## Máquina de conteúdo (pipeline realista)
Padrão: Gemini Omni Flash 1.2 (`omni-flash`), 1080p, 8s, 9:16, acabamento leve. Todo vídeo recebe automaticamente as camadas de realismo:
- câmera na mão conforme a dinâmica;
- linha do tempo da fala;
- uma única mão segurando o celular, que nunca aparece;
- pele "de câmera de celular";
- fundo sem texto legível;
- som de microfone de celular.

### Pedido avulso (um vídeo)
```bash
npm run gerar -- --prompt='Mulher no mercado reclamando do preço e diz: "Gente, olha o preço disso."'          # só texto
npm run gerar -- --prompt='Ela mostra o creme e diz: "Esse aqui mudou minha pele."' --ref='eu.jpg|creme.png'    # com sua(s) referência(s)
npm run gerar -- --prompt='Ela diz: "Olha que dia lindo."' --first-frame=foto.jpg                               # sua foto vira o 1º quadro
npm run gerar -- --scene="She is in a supermarket aisle." --dialogue="Gente, olha isso." --character=ana        # personagem fixa
```
Todos aceitam `--dynamic=andando|parado|sentado`, `--duration=8`, `--ending="..."` e `--id=nome`. Sem `--run`, só mostram a estimativa. `--show-prompts` mostra o que será enviado.

### Lote (arquivo `.json` ou `.csv`)
| Campo | Uso |
|---|---|
| `id` | nome único do vídeo |
| `prompt` | descrição livre do vídeo (pode trazer a fala entre aspas); as camadas de realismo são adicionadas automaticamente |
| `scene` + `dialogue` | alternativa estruturada: cena e fala exata em português |
| `ending` | opcional: como o vídeo termina |
| `dynamic` | `andando` (padrão), `parado` ou `sentado` (`dinamicas.mjs`) |
| `free_hand` | opcional, em inglês: o que a mão livre segura (ex.: `holds a takeaway coffee cup`). Mão ocupada evita que a IA invente objetos, como um segundo celular |
| `character` | personagem de `personagens.json` (mesma pessoa em todos os vídeos) |
| `reference_image` | caminho ou URL de imagem(ns) suas, separadas por `\|`: pessoa e/ou produto |
| `first_frame` | imagem sua usada direto como primeiro quadro |
| `pronoun` | `she`/`he` (detectado pelo texto se faltar) |
| `locale` | contexto do lugar; padrão: Brasil (pessoas, ruas, roupa leve). Use `none` para desligar ou escreva outro |
| `raw` | `true` envia o `prompt` exatamente como está, sem camadas |
| `direct` | `true` pula o quadro inicial (texto direto para vídeo, mais barato e menos realista) |

### Etapas e custo por vídeo de 8s
1. Quadro inicial (≈ US$ 0,07): foto realista gerada a partir da personagem, da sua referência ou só do texto. Com `first_frame`, essa etapa é pulada.
2. Vídeo (1080p ≈ US$ 0,98): o Omni Flash anima o quadro inicial.
3. Acabamento (grátis, local): suavização leve que tira o microdetalhe "hiper-real" da pele. Salvo como `<id>-<modelo>-final.mp4`, mantendo o original. Use `--acabamento=off|leve|medio`.

Personagem nova: foto de referência gerada uma única vez (≈ US$ 0,06) em `results/_personagens/`. Personagens têm `description` (rosto) e `outfit` (roupa travada).

O sistema calcula a duração da fala (≈ 3 palavras/s mais pausas em "...") e recusa o pedido, antes de gastar, se ela não couber no vídeo. Os textos das camadas ficam em `prompts.mjs` e `dinamicas.mjs`.

## Geração em massa (`batch.mjs`)
Lê os prompts de `prompts.csv` (colunas `id,prompt` obrigatórias; `model`, `duration`, `aspect_ratio` opcionais) ou de um `.json` com os mesmos campos.

```bash
npm run batch                          # só valida e estima custo (grátis)
npm run batch -- --mock                # simula o lote inteiro sem API (grátis)
npm run batch -- --run --limit=1       # gera 1 vídeo de verdade (pago)
npm run batch -- --run --max-cost=50   # gera o lote, com teto de US$ 50
```

Opções: `--file=arquivo.csv`, `--model=kling|seedance` (padrão para linhas sem modelo), `--duration=5`, `--aspect=9:16`, `--audio=false`, `--concurrency=3`, `--retries=2`, `--max-cost=10`, `--limit=N`, `--batch=nome`, `--mock-fail-rate=0.3`.

Saída em `results/<nome-do-lote>/`:
- `<id>-<modelo>.mp4`: cada vídeo, verificado como MP4 válido.
- `manifest.json`: estado de cada job, incluindo o `requestId` da fal.ai.
- `report.csv`: status, tempo, custo estimado e erro por vídeo.

Para retomar, basta rodar o mesmo comando de novo: os vídeos concluídos são pulados. Pedidos já enviados são recuperados pelo `requestId` em vez de reenviados, para não pagar duas vezes.

## Endpoints e parâmetros conferidos
- Kling 3.0 Pro: `fal-ai/kling-video/v3/pro/text-to-video`
- Seedance 2.0 Fast: `bytedance/seedance-2.0/fast/text-to-video`
- Duração: 5 segundos.
- Proporção: 9:16.
- Áudio: ativado.
- Seedance: resolução 720p.

Os endpoints e os parâmetros acima correspondem às documentações públicas consultadas em 10/11/2026.

## Atenção: comparação de voz
A documentação do Kling V3 Pro informa suporte de voz em chinês e inglês; outros idiomas podem ser traduzidos para inglês. O prompt atual pede fala em português brasileiro. Assim, a comparação visual continua controlada, mas a avaliação de voz/lip-sync em português não é equivalente entre os modelos. Registre esse fator ao avaliar os resultados.

## Custos de referência
- Kling 3.0 Pro com áudio: aproximadamente US$ 0,168 por segundo; 5s ≈ US$ 0,84.
- Seedance 2.0 Fast 720p: aproximadamente US$ 0,2419 por segundo; 5s ≈ US$ 1,21, podendo haver cobrança adicional por tokens conforme a página do modelo.
- Total de referência para as duas gerações: aproximadamente US$ 2,05, sem eventual cobrança adicional do Seedance.

Preços podem mudar. Confira a página de cada modelo antes de executar.

## Critérios de avaliação
1. Realismo facial e textura da pele.
2. Caminhada, braços, mãos e interação com o celular.
3. Estabilidade e naturalidade da câmera.
4. Coerência do cenário e objetos.
5. Fidelidade ao prompt.
6. Áudio, idioma e sincronização labial (considerando a limitação acima).
7. Tempo de geração e custo por vídeo aprovado.

## Estado em 10/11/2026
- Projeto e dependências presentes na pasta.
- Arquivo `.env` ainda não existe; a chave não foi configurada.
- Nenhuma geração paga foi iniciada.
- Próxima etapa: configurar a chave localmente, executar `npm test` e revisar a saída antes de qualquer geração paga.
