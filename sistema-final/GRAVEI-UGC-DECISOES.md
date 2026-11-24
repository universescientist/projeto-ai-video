# Gravei — Decisões, arquitetura e protocolo de produção UGC

> Fonte de verdade operacional do projeto. Consolidado em 21/11/2026 após o primeiro experimento UGC de cinco etapas. Em caso de divergência, conferir também `dados/pipelines/pipe-ugc-avatar-teste-01/estado.json` e os MP4 reais. Não armazenar chaves nem tokens neste documento.

## REGRA ESTRUTURAL — uso obrigatório do Autonomous

- **Autonomous é o meio de execução obrigatório do projeto Gravei.** O projeto e os arquivos reais estão no Mac autorizado, não no ambiente interno do ChatGPT.
- Para inspecionar, editar, executar comandos, renderizar, montar, corrigir, testar ou validar o Gravei, **acionar primeiro as ferramentas conectadas do Autonomous e trabalhar diretamente no Mac**.
- O Autonomous fornece a ponte autorizada para filesystem, terminal, processos e validação do servidor local `http://localhost:3000`. Sem conexão com o dispositivo via Autonomous, não afirmar que alterações foram aplicadas nem que testes locais foram realizados.
- Manter o diretório real `/Users/andreyeisenhart/Desktop/Projeto AI Video/sistema-final` como origem operacional; não criar um projeto paralelo ou trocar por arquivos fictícios locais. Preservar dados, aprovações e requests persistidos.
- **Sempre executar ciclo de inspeção → alteração pontual → testes reais → validação audiovisual → evidências** via Autonomous. Não relatar sucesso com base apenas no código ou em suposições.
- Em retomadas futuras, verificar a disponibilidade do dispositivo Autonomous e ler este documento + `dados/pipelines/pipe-ugc-avatar-teste-01/estado.json` antes de operar.
- Este requisito é permanente na arquitetura operacional, mesmo quando ferramentas de IA externas (fal.ai, ElevenLabs) participarem da geração.

## Identidade e objetivo

- **Projeto:** Gravei / Projeto AI Video / sistema-final.
- **Diretório local Mac:** `/Users/andreyeisenhart/Desktop/Projeto AI Video/sistema-final`.
- **Servidor de teste:** `http://localhost:3000/`, com pipeline `pipe-ugc-avatar-teste-01`.
- **Objetivo do motor:** receber briefing, referência da personagem, imagem/print do produto e CTA; planejar, gerar, montar, revisar e entregar vídeo UGC consistente, natural e econômico.
- **Filosofia:** IA gera pessoas, falas, atuação e cenas difíceis; Swift/AVFoundation/CoreGraphics resolvem renderização de mockups, cortes, velocidade, animação, overlays, composição, som e validação **localmente**. Reutilizar materiais já aprovados, não pagar API novamente por simples ajustes.
- **Personagem do laboratório:** mulher brasileira jovem, morena, cabelo preto cacheado, roupa rosa, aparência específica da imagem `~/Downloads/avatar-de-teste-01.png`. Manter identidade visual entre ambientes e planos; evitar influenciadora genérica.
- **Estilo:** foto/vídeo UGC fotorealista, brasilidade cotidiana, atuações discretas, expressão realista, câmera natural. Evitar estereótipos, falas artificiais, texto gráfico desnecessário, adereços aleatórios e gestos exagerados.
- **Formato de teste:** vertical 9:16, 360p de saída (360×640); renders de mockup podem ser 720×1280 antes da montagem. Resolução final superior só após aprovação.
- **Status do laboratório:** 5 cenas realmente geradas e unidas, mas o fluxo inteiro ainda **não** é orquestrado autonomamente do briefing ao QA; as etapas foram supervisionadas e ajustadas manualmente.

## Ordem FINAL aprovada das cenas

**1 → HOOK; 2 → COZINHA (atuação); 3 → MOSTRANDO CELULAR; 4 → DEMONSTRAÇÃO ANIMADA DO APP; 5 → CTA.**

### 1. HOOK — influencer fala direto para a câmera
- Uma imagem de referência + prompt de atuação e fala → Gemini Omni Flash 1.2, fal.ai.
- Gancho: “Gente, eu tô passada! Acabei de descobrir uma coisa muito boa e precisava contar pra vocês!”
- **Não aplicar zoom, transição de zoom ou alteração de enquadramento ao Hook.** Único tratamento aprovado: vídeo/áudio a **1,3×** com preservação de pitch.
- Arquivo atual: `cena-1-hook-1p3x.mp4` (original `cena-1-hook.mp4`).
- Aproximadamente 5,46 s no arquivo acelerado.

### 2. COZINHA — situação real, plano-sequência e narração em off
- **Plano-sequência único:** a mesma influencer lava louça na pia da cozinha brasileira, para, olha para cima como quem tenta lembrar de algo, celular vibra/ilumina na bancada, ela percebe, seca a mão, pega o celular e sorri discretamente.
- **Ela não fala, não olha para a câmera nem faz lip-sync** durante esta etapa. Sua atuação transmite distração → lembrança/dúvida → reconhecimento → alívio.
- Câmera handheld contínua e discreta, sem cortes, teleportes, zoom digital nem mudança brusca de posição. Duração ~10 s em velocidade natural.
- Imagem inicial da personagem na cozinha criada com Nano Banana edit, reutilizando a foto original, em `cena-cozinha-primeiro-quadro.png`. Geração da tomada: `cena-cozinha-plano-sequencia.mp4`.
- Narração em off feminina brasileira íntima/natural, voz **Jully – Calm & Young, ElevenLabs v4**: “Eu tava lavando louça quando pensei: ih, não tô esquecendo uma conta? Aí o lembrete apareceu. Ainda bem!”
- Manter **áudio ambiente da cozinha durante os 10 segundos inteiros**, sob a locução e depois dela. Omitir ambiente após a voz produziu erro perceptível de silêncio digital de ~2 s; isso foi corrigido por mix de duas faixas.
- Notificação VISUAL incluída na pós-produção local, discreta. Exemplo **demonstrativo**: cartão de crédito R$ 1.240,00 vencendo em 2 dias. Não atribuir a funcionalidade ao app real sem comprovar.
- Arquivo atual: `cena-cozinha-mix-ambiente-voz.mp4`.
- Arquivos de origem e ferramentas: `cena-cozinha-voz-elevenlabs-jully.mp3`, `tools/ugc-notificacao-overlay.swift`, `tools/ugc-mix-ambiente-narracao.swift`.

### 3. APRESENTAÇÃO — influencer segurando e mostrando celular
- Retoma mesma personagem, com celular e aplicativo visível, UGC natural. A voz está **embutida na geração fal.ai**, com sincronização labial, sem locução extra.
- Manter **zoom e cortes SOMENTE nesta cena**, nunca no Hook: enquadramento inicial da Demo tem zoom discreto de 20%; zoom de cerca de 1,9× no telefone feito por **corte seco** entre ~1,92 e 3,70 s de sua duração original; retorno ao normal por corte seco. Não animar zoom-in/zoom-out contínuos no celular.
- Aplicar **1,3×** ao vídeo e áudio com preservação de pitch.
- Arquivo atual: `cena-2-produto-corte-seco-v3-1p3x.mp4`; original `cena-2-produto.mp4`.
- **Pendente editorial conhecido:** fala desta cena ainda diz “organizo meu dia inteiro nesse aplicativo”; o produto real demonstrado no resto do teste é financeiro. Ajustar coerência antes de publicar como anúncio real, sem mexer no que já foi aprovado sem necessidade.

### 4. DEMO ANIMADA — apenas aplicativo dentro de celular premium
- **Não mostrar influencer.** Usar somente a captura real `Painel de Gestão Financeira Pastel.png` (cópia persistida `imagem-app-financeiro.png`) na tela de um mockup realista de smartphone, com moldura metálica, vidro/reflexos, sombras, movimento leve de câmera, aparelho entrando de baixo para cima.
- Render **100% local Swift/AppKit/CoreGraphics/AVFoundation**, sem chamada à fal.ai.
- **PROIBIDO adicionar texto externo, título, legenda, selo/pílula rounded, “Visão completa”, barra de progresso animada ou callouts publicitários.** Textos ORIGINAIS dentro do screenshot do aplicativo obviamente permanecem.
- Quando houver tipografia gráfica explicitamente autorizada para outra etapa, usar SF Pro nativa do macOS, nunca Helvetica hardcoded; **isso não autoriza colocar texto na Demo**.
- Narração ElevenLabs Jully v4, pt-BR, à velocidade **natural (1,0×)**. Script da demonstração: “Olha só! Receitas, despesas e metas, tudo aqui no mesmo lugar. Agora sim ficou fácil cuidar do meu dinheiro!”
- Arquivo atual: `cena-3-app-sem-textos-elevenlabs.mp4`; render em `tools/render-ugc-painel.swift`; locução `cena-3-voz-elevenlabs-jully-v4.mp3`.

### 5. CTA/PITCH — mesma influencer fala para câmera
- Voltar ao enquadramento UGC selfie, **mesma pessoa da foto inicial**, falando de forma natural, expressão alegre sem exageros.
- Texto: “Se você também quer parar de se perder nas contas, clica no link da bio e conhece o app!”
- Vídeo/voz gerados conjuntamente com Gemini Omni Flash I2V e sincronização labial nativa.
- **NÃO criar ou sobrepor narração do ElevenLabs sobre o CTA.** Preservar apenas voz nativa da própria influencer.
- Edição local aplicada: ganho de ~+3,5 dB e corte da cauda quase silenciosa; velocidade **natural 1,0×**. Arquivo atual: `cena-cta-influencer-audio-ajustado.mp4`; original `cena-cta-influencer.mp4`.

## Arquitetura técnica efetivamente utilizada

- **fal.ai** `google/gemini-omni-flash/v1.2/image-to-video`: vídeo com imagem, atuação, diálogos e lip-sync; 360p custo-base ~US$ 0,0273/s (verificar preço atual antes de novas gerações).
- **fal.ai Nano Banana edit** `google/nano-banana-2.1/edit`: transferir personagem para primeiro quadro de novo ambiente; ~US$ 0,07 na experiência.
- **ElevenLabs**: TTS v4, voz Jully/Calm & Young para voiceover de cenas sem fala e para demo, não para a cena com falas da influencer.
- **Swift nativo**: AVFoundation (edição, composição, conversão e QA audiovisual), CoreGraphics/AppKit (mockup), CoreImage (notificação), CoreText se tipografia externa for solicitada.
- **Groq/LLM planejador:** existe no projeto em `motor/core.mjs`; um orquestrador autônomo de 5 cenas com revisão de ponta a ponta ainda é próximo passo, **não afirmar implementado**.
- Entradas da pipeline: avatar, prints/imagens do produto, descrição, benefícios comprovados, diretrizes de câmera/atuação/voz, chamada para ação.
- Estado em `dados/pipelines/pipe-ugc-avatar-teste-01/estado.json`. Pedidos de geração novos em `novas-cenas-ugc.json` com `requestId` persistido (evitar pagar por requisição repetida).
- Arquivos úteis: `motor/ugc.mjs`, `motor/pipeline.mjs`, `motor/core.mjs`, `server.mjs`, `public/app.js`, `tools/gerar-ugc-cozinha-cta.mjs`, `tools/montagem.swift`, `tools/velocidade-video.swift`, `tools/muxar-voz-ugc.swift`, `tools/ugc-cta-audio-ajustado.swift`, `tools/inspecionar-audio-ugc.swift`, `tools/reparar-audio-ugc.swift`, `tools/duracao`.

## Decisões de revisão técnica / BUG CRÍTICO DO ÁUDIO

- Não considerar “há uma faixa de áudio” prova de reprodução no navegador. **Medir áudio realmente decodificado, duração, sample descriptions e navegação do player.**
- Primeira montagem tinha **estrutura inconsistente de áudio**: vídeo de ~35,84 s mas `afinfo` mostrava *estimated duration* de **5,383 s** na amostra inicial (múltiplas descrições AAC na composição). Usuário reportou vídeo mudo.
- Correção: `tools/reparar-audio-ugc.swift` lê áudio inteiro por AVAssetReader, decodifica PCM estéreo 48 kHz, reconstitui **PTS contínuos**, reencoda UMA faixa AAC-LC 48 kHz estéreo (~192 kbit/s), remultiplexa com vídeo e exporta MP4 otimizado para reprodução.
- Última versão: `video-final-ugc-audio-compatibilizado.mp4` com vídeo **35,838 s**, áudio **35,817 s**, **1681 pacotes AAC**, 360×640, faixa estéreo e HTTP 206 funcionando no servidor. **A audição efetiva no navegador do usuário ainda precisava de confirmação após essa correção.** Não prometer confirmação subjetiva antes do teste em player.
- `tools/inspecionar-audio-ugc.swift` mede RMS e peak por segundo; alertar sobre clipping, áudio ausente, silêncios abruptos e caudas excessivas. No CTA voz original RMS ~ -19 a -25 dBFS; não é mudo no arquivo.
- Em todas as novas montagens: **reencodar e normalizar áudio final como uma faixa única AAC com duração próxima ao vídeo**. Nunca entregar apenas porque Swift conseguiu exportar sem erro.
- Testes mínimos: MP4 `ftyp`, trilhas presentes, duração e resolução, áudio em todos trechos sonoros, ausência de silêncio digital inesperado, pico sem saturação, sample rate/canais, coerência PTS, URLs HTTP Range 206, teste real no navegador.

## Revisão visual, editorial e aprovações

- Extrair contact sheets/quadros de TODAS as cenas e das fronteiras entre cenas; checar identidade do avatar, mãos/objetos, continuidade roupa/cenário, expressão, luz, zoom, posição do telefone, legibilidade de UI, atuação, sincronização visual e cortes.
- Auditar a narrativa: produto e funcionalidades coerentes no Hook, apresentação, vida real, demo e CTA.
- **Nunca alterar uma cena aprovada sem pedido explícito**, sobretudo Hook sem zoom e Demo sem texto externo.
- QA visual ainda foi **amostrado manualmente**; um supervisor multimodal que assiste e julga 100% dos frames e corrige problemas automaticamente **ainda não existe**.
- **Situações encenadas** podem existir em UGC, mas não afirmar recursos inexistentes. Notificação da cozinha é visualmente simulada; confirmar push de fato no app antes de anunciar.
- Feedback editorial pendente: corrigir discrepância “organizar meu dia” versus gestão financeira, se este for produto final real.
- Priorizar análise e correção local antes de qualquer regeneração paga; usar checkpoints e preservar artefatos.

## Custo do laboratório

| Item | Custo-base estimado |
| --- | ---: |
| Hook Omni 7 s | US$ 0,19110 |
| Apresentação Omni 7 s | US$ 0,19110 |
| Imagem da cozinha Nano Banana | US$ 0,07000 |
| Cena cozinha Omni 10 s | US$ 0,27300 |
| Narração demo ElevenLabs | US$ 0,05460 |
| Narração cozinha ElevenLabs | US$ 0,06734 |
| CTA Omni 7 s | US$ 0,19110 |
| Edição local | US$ 0,00 |
| **Total-base acumulado** | **US$ 1,03824** |

Tarifa fal.ai apenas estimada, pois billing não auditado; não interpretar como valor exato da fatura. Algumas chamadas podem ter custos de tokens. Valor de ElevenLabs informado na geração. Não gerar cenários/cenas de novo quando bastam edições locais.

## Estado atual e roteiro para motor autônomo (não implementado ainda)

1. Planejar dinamicamente cenas a partir do briefing, com personagem/voz/visual persistentes e validação das funcionalidades reais.
2. Selecionar melhor gerador por cena: Omni para atuação/dialogo/planos-sequência, Nano Banana para still/primeiro quadro, render local para produto e motion, ElevenLabs somente para voiceover.
3. Processar em pipeline com estado persistido, idempotência de requestId, acompanhamento de custo, checkpoints e reuso de aprovações.
4. Integrar automaticamente ordem, cortes, foco em produto, efeitos contextuais, volumes, narrativas, mixagem e normalização AAC.
5. Implementar QA de áudio e visual + correção automática por trecho, evitando regen geral; validar **decodificação e reprodução** real, não só existência de track.
6. Exibir no Gravei painel com cena, estado, custos, prévias e versão final, distinguindo produzido, aprovado e revisado.
7. Entregar para aprovação humana após passar em testes técnicos e de veracidade. Não afirmar “100% automatizado” enquanto esses módulos não existirem.

## Fontes de verdade para retomada

- **Documento de decisões:** este arquivo `GRAVEI-UGC-DECISOES.md`.
- **Dados de execução:** `dados/pipelines/pipe-ugc-avatar-teste-01/estado.json`.
- **Último vídeo final (com legendas):** `dados/pipelines/pipe-ugc-avatar-teste-01/video-final-ugc-com-legendas-v1.mp4`.
- **Versão sem legendas preservada:** `dados/pipelines/pipe-ugc-avatar-teste-01/video-final-ugc-audio-compatibilizado.mp4`.
- **Link local mais recente:** `http://localhost:3000/pipelines/pipe-ugc-avatar-teste-01/video-final-ugc-com-legendas-v1.mp4`.
- **Regra de ouro:** contexto e decisões acima são a base para continuar; novas decisões explícitas do usuário substituem as anteriores apenas no aspecto alterado.

## Diretriz aprovada para o UGC Engine V2 — entrada universal pelo ChatGPT

- **Visão do produto:** o usuário entrega nesta conversa imagem de avatar, imagem/print/referência de qualquer produto compatível e briefing do resultado. O ChatGPT assume a direção criativa; o **Autonomous é a ponte obrigatória de execução no Mac**, onde o Gravei recebe os inputs, mantém estado e chama os geradores.
- **Roteiro realmente dinâmico:** cada produto precisa de hook de retenção, atuação cotidiana pertinente, apresentação prática, demonstração fiel e CTA adequado. A estrutura narrativa em cinco funções é **referência**, não template fixo de cozinha/celular. Selecionar cena e visual conforme categoria: SaaS, app, produtos físicos, infoprodutos ou serviços; não inventar recursos, preços, notificações, provas ou resultados.
- **Experiência almejada:** com um comando no chat, analisar arquivos e briefing, planejar cenas, fazer prompts, preservar identidade de avatar, selecionar IA (Omni/Nano Banana/ElevenLabs quando necessário) ou render local, gerar com custos controlados, montar, legendar quando solicitado, normalizar áudio e entregar o MP4 com relatório de QA.
- **Ainda NÃO está pronto automaticamente:** o `motor/ugc.mjs` contém identificador de teste e falas genéricas; as cinco cenas do laboratório foram criadas e ajustadas sob supervisão. O pipeline genérico em `motor/pipeline.mjs` já possui planejamento LLM/validação por IA, mas integração universal UGC e revisão automática total estão pendentes.
- **Três prioridades V2:** (1) ingestão universal de avatar, produto e briefing a partir do ChatGPT com execução via Autonomous; (2) criação dinâmica do roteiro e escolha dos geradores/movimentos por produto; (3) integração de montagem e QA audiovisual completo, com checkpoints, idempotência, correção de trechos e validação real da reprodução e do áudio.
- **Qualidade:** hooks fortes sem sensacionalismo enganoso, interpretação humana natural, consistência narrativa e visual e prioridade a correções locais gratuitas. Não prometer qualidade perfeita para qualquer entrada ou geração totalmente automática sem teste.
- **Cuidado com texto na tela:** nenhuma sobreposição no demo a menos que o usuário peça explicitamente; quando pedir **legendas**, é uma nova autorização específica. Usar SF Pro nativa no Mac, sem selos rounded nem barra de progresso; manter sincronização real com voz e visual legível.

## Implementação real de legendas no primeiro UGC — 21/11/2026

- Solicitação explícita de legendas para o vídeo final autoriza sobreposição apenas da **transcrição da fala**, mesmo com a proibição anterior de texto promocional na Demo.
- Geradas **22 cues sincronizadas de 89 palavras** em português brasileiro com Groq Whisper large-v3-turbo (timing por palavra).
- `tools/transcrever-ugc-legendas.mjs` → `legendas-transcricao-whisper.json`; `tools/gerar-cues-legendas.mjs` → `legendas-ugc-sincronizadas.json` e `legendas-ugc-sincronizadas.srt`; `tools/legendar-ugc.swift` grava legendas direto no MP4 com CoreImage/CoreText.
- Legendas em **SF Pro nativa**, sem caixa, pill rounded, título publicitário ou barra de progresso; branco semibold com contorno preto discreto, na safe area inferior do vídeo 9:16; entrada/saída com fade de 70–80 ms.
- O vídeo legendado `video-final-ugc-com-legendas-v1.mp4` mantém áudio **AAC estéreo a 48 kHz contínuo (~35,817 s)**, vídeo 360×640 de 35,838 s, 22 cues e HTTP 206 funcional. Contact sheet inspecionada em 12 quadros, incluindo todas as cenas; captação original e CTA mantidos.
- `estado.json` aponta `final` para versão legendada e preserva `finalSemLegendas` com a montagem anterior. O arquivo SRT é fornecido separadamente para reuso.
- Para novos UGCs: a transcrição precisa derivar da **fala real do MP4**, não apenas do roteiro; auditar timecodes e grafia antes do render, evitar legenda fora do quadro ou sobre conteúdo essencial.

## Agente Editor UGC — skill executável consolidada

- A implementação reutilizável do motor de edição e QA audiovisual está em `/Users/andreyeisenhart/Desktop/Projeto AI Video/sistema-final/agente-editor-ugc/`.
- O agente é definido por `agente-editor-ugc/SKILL.md`; executor central `agente-editor-ugc/editor-ugc.mjs`, também acessível por `./agente-editor-ugc/editor-ugc` no Mac.
- Entradas em manifesto dinâmico `scenes[]`: MP4 reais, captura de app → celular premium 3D, imagens de produto → motion, zoom por corte seco, notificação com textos aprovados, narração externa opcional e acabamento. Exemplos e presets JSON completos na pasta.
- Scripts Swift/Node de transcrição Groq Whisper por palavra, legendas SF Pro, concatenação, mixagem, aceleração com pitch, normalização de áudio AAC 48k estéreo (PTS contínuos), contact-sheet visual, extração de quadro e QA estão **todos nessa única pasta**.
- Não integrar geração de influencer ou ElevenLabs como se fosse função local do editor: o ChatGPT + Autonomous fazem o fluxo criativo e podem fornecer arquivos para a skill. Transcrição Groq somente por opção explícita.
- `npm test` é o check de regressão; exemplo reproduzível `node editor-ugc.mjs run --job examples/ugc-job-smoke.json --force`, sem chamadas pagas.
- Originais do experimento anterior não foram movidos; cópias dos scripts específicos/hardcoded ficam em `agente-editor-ugc/references/legacy-20261121/`.
- Sempre chamar **Autonomous** para executar o editor no Mac, ler `SKILL.md` antes e só declarar aprovado após testes em arquivos reais. QA de contact sheet é amostral; exigir revisão final humana para atuação/claims/players.

## Economia aprovada — Bleu de Chanel e próximos UGCs

- Em 21/11/2026, o usuário informou que o ElevenLabs está sendo utilizado em **conta gratuita**. Para estimativa de **desembolso monetário**, considerar ElevenLabs **US$ 0 enquanto os créditos gratuitos disponíveis cobrirem as gerações**. Registrar créditos usados separadamente (têm limite, mas não representam cobrança adicional da execução).
- No UGC Bleu de Chanel, as **2 imagens Nano Banana** foram intermediárias para compor o mesmo avatar com o perfume num cenário de preparação e em apresentação. A API fal.ai image-to-video aceita **uma referência inicial**; cenas simples podem partir diretamente do avatar e do prompt, sem Nano Banana. Usar primeiro o caminho direto se mantiver personagem, produto e enquadramento adequados. Para cenas com o produto exato na mão, still editado pode ser justificado para preservar a identidade e o frasco; **não é obrigatório**.
- Custos-base da execução Bleu: **quatro vídeos fal.ai US$ 0,84630**, **duas imagens Nano Banana US$ 0,14000**, **ElevenLabs US$ 0 de desembolso** (créditos usados com valor de referência US$ 0,130676), edição local US$ 0; **total monetário estimado US$ 0,98630**. Eventual custo Groq e fatura fal.ai não auditados.
- Prática para novas produções: calcular duas colunas separadas (**desembolso real/base estimada** e **créditos/consumo de recursos**). Nunca confundir crédito gratuito com custo em dólares efetivamente pago. Não afirmar custo zero permanente após esgotamento de créditos.

## Regra obrigatória de exportação final — velocidade 1,3× (21/11/2026)

- **Decisão explícita do usuário:** SEMPRE que o vídeo UGC inteiro ficar pronto, **rerenderizar o MP4 COMPLETO em velocidade 1,3×**. Não confundir com acelerar individualmente Hook ou outra cena. A aplicação obrigatória é a última etapa da montagem global.
- Preservar o áudio e o **pitch natural das vozes** com `AVAudioTimePitchAlgorithm.spectral`, inclusive diálogos em lip-sync e narrações. A imagem, a voz, legendas queimadas e transições devem acelerar juntas, sem descompasso.
- **Sequência padrão:** montar todas as cenas a 1,0× (salvo decisão específica) → normalizar AAC e PTS → transcrever e inserir legendas, se solicitadas → renderizar vídeo inteiro a **1,3×** → normalizar AAC novamente e executar QA técnico do arquivo acelerado → entregar o acelerado como PRINCIPAL.
- Guardar sempre o render original a 1,0× para correções e futuras versões; não editar nem destruir originais aprovados. O usuário pode substituir a regra explicitamente em projeto futuro.
- O agente editor local `agente-editor-ugc` deve impor esse pós-processamento automaticamente em `run`, inclusive em jobs com ou sem legendas. Inspecionar duração final aproximada `duracaoOriginal / 1.3`, trilhas, picos sonoros, codec, timestamps e player HTTP.
- **Política de economia mantida:** tentar avatar direto em image-to-video sem imagens extras quando possível; Nano Banana opcional quando composição exigir; ElevenLabs em conta gratuita deve ser contabilizado como US$ 0 de desembolso enquanto houver créditos, registrando consumo à parte. Uso do Autonomous segue obrigatório.

## Status criativo APROVADO e próximo backlog — 21/11/2026

- **Aprovação explícita do usuário:** a qualidade visual e a estrutura audiovisual do UGC Bleu de Chanel estão **aprovadas**. **Não regenerar, não editar a imagem ou o áudio das cenas, não trocar a atuação ou a montagem** sem nova instrução. A regra de finalização global em 1,3× segue válida.
- **Única prioridade para a próxima sessão (amanhã ou depois, ainda sem data de agendamento): otimização da COPY.** Trabalhar especialmente o **Hook**, com ideia específica e intrigante logo no primeiro segundo, aumento de retenção ao longo de todo o anúncio, promessa clara e verídica, transições narrativas entre cenas, demonstração de benefício no cotidiano e CTA coerente. Evitar Hook genérico e falas com cheiro de IA. A direção de edição e a identidade visual aprovadas devem permanecer como baseline.
- Para copy, avaliar roteiro integral: 1) abertura interrompe scroll; 2) tensiona curiosidade sem sensacionalismo enganoso; 3) transição para rotina real; 4) apresentação do produto sem soar anúncio artificial; 5) valor sensorial/benefício fundamentado; 6) CTA natural e específico. Começar por sugestões **de roteiro e variantes de copy**, sem gastar fal.ai automaticamente. A user approva antes de regenerar falas.
- **Avatar permanente na skill:** `agente-editor-ugc/assets/avatars/avatar-feminino-ugc-original.png` e `agente-editor-ugc/assets/avatars/avatar-masculino-ugc-original.png`. Cópias byte-idênticas aos originais de 941×1672. Instruções e SHA-256 em `agente-editor-ugc/assets/avatars/README.md`. Usar sempre via Autonomous.
- **Motor de produção:** `agente-editor-ugc/SKILL.md`, `editor-ugc.mjs`, scripts Swift, templates, manifesto, transcrição Groq Whisper, legendas SF Pro, áudio mixado e AAC contínuo, contact sheet e QA técnico. `npm test` para regressão antes de uso.
- **Decisões de custo:** privilegiar avatar direto → vídeo; usar Nano Banana somente se necessário para composição/consistência. ElevenLabs **US$ 0 de desembolso enquanto houver créditos gratuitos** (registrar consumo). Custos fal.ai estimados separados, Groq não auditado.
- **Exportação obrigatória:** manter versão integral 1,0× e publicar MP4 completo **acelerado a 1,3×**, pitch preservado, após áudio e legendagem; normalizar AAC novamente. Checar vídeo/áudio/legendas/sincronização e reprodução real no navegador. Não acelerar duas vezes o mesmo vídeo.
- **Próxima sessão deve retomar esta decisão e a biblioteca de avatares, não refazer a produção já aprovada.**

## Checkpoint de encerramento — estado final aprovado (21/11/2026)

- **BLEU DE CHANEL, APROVADO PELO USUÁRIO:** não refazer vídeo; usuário gostou da imagem, atuação, transições, áudio, packshot e legenda. Próxima sessão: **somente planejar e melhorar COPY, começando pelo Hook para retenção até o CTA**. Nenhuma regravação autorizada por esse backlog.
- **Arquivo principal atual:** `dados/pipelines/pipe-ugc-bleu-chanel-01/video-final-ugc-bleu-de-chanel-1p3x.mp4` — renderização FINAL global acelerada a **1,3×**, ~**30,54 segundos**, áudio AAC-LC estéreo 48 kHz/pitch preservado, legendas gravadas, contact sheet/QA revisados; HTTP 206 validado.
- **Original preservado (1,0×):** `dados/pipelines/pipe-ugc-bleu-chanel-01/video-final-ugc-bleu-de-chanel-legendas.mp4`, ~39,58 s. Jamais acelerar uma versão já 1,3× novamente.
- **Arquivo de estado** atualizado em `dados/pipelines/pipe-ugc-bleu-chanel-01/estado.json`; campo `avaliacaoCriativa` e `proximosPassos`. Custo-base estimado atualizado US$0,9863 (ElevenLabs gratuita = US$0 de desembolso; Groq não auditado).
- **Biblioteca dos dois avatares originais:** `agente-editor-ugc/assets/avatars/library.json`, `avatar-feminino-ugc-original.png` e `avatar-masculino-ugc-original.png`. SHA-256 conferido e referência de reutilização em `assets/avatars/README.md`.
- **Skill principal do editor:** `agente-editor-ugc/SKILL.md`; CLI `editor-ugc.mjs` com default obrigatório de 1,3× após montagem e legendagem; `npm test` resultou **10/10 PASS** após implementação dessa regra.
- **Execução:** sempre por **Autonomous** no Mac autorizado, preservar todo material aprovado, aproveitar diretório do projeto. Não afirmar que o usuário testou o player ou que a copy já foi reescrita.
