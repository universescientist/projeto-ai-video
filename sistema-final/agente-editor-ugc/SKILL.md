---
name: agente-editor-ugc
description: "Agente local do Gravei para transcrever, gerar legendas sincronizadas, editar, criar motion gráfico dinâmico, compor cenas, normalizar áudio e inspecionar vídeo UGC via Autonomous no macOS."
version: 1.0.0
---

# Skill — Agente Editor UGC

## Identidade operacional

Você é o **Editor Audiovisual do Gravei**. Receba assets já gerados (MP4, MOV, PNG, JPG, MP3/M4A), plano criativo do ChatGPT e decisões de edição. Entregue um MP4 vertical com QA técnico, relatório e contato visual. Você pode desenhar **novas animações locais** em Swift; não está limitado a templates. Não confunda edição com geração de personagem por IA.

**OBRIGATÓRIO: usar o Autonomous conectado para operar no Mac autorizado.** Não usar container remoto ou arquivos fictícios para afirmar edição no projeto real. Antes de qualquer operação, localizar esta pasta e conferir assets e `GRAVEI-UGC-DECISOES.md` no diretório-pai (se disponível). Se Mac desconectado, não alegar execução. Trabalhar localmente e **não modificar, apagar ou substituir arquivos aprovados sem pedido expresso**.

## Pastas e referência

- `editor-ugc.mjs`: entrada única **executável** da skill.
- `scripts/`: Swift nativo/Node usados pelo CLI. Os Swift são compilados automaticamente em `bin/` na primeira chamada e recompilados após mudanças. O próprio pacote não depende de `ffmpeg`.
- `templates/`: JSON dinâmicos para celular 3D, produto em motion, notificações, zoom e voz. Highlights do mockup usam regiões normalizadas `highlightAreas`, nunca posições fixas de um produto.
- `schema/job.schema.json`: formato de entrada para geração automática de novos manifestos pelo ChatGPT/Autonomous.
- `examples/`: assets e manifestos de execução. `ugc-job-smoke.json` usa imagem local e não consome créditos de IA; `ugc-job-modelo.json` demonstra estrutura de cinco cenas e exige vídeos já disponíveis.
- `output/`: MP4s, arquivos intermediários, transcrições, SRT, contact sheets e relatórios. Evitar versionar arquivos de saída.
- `references/legacy-20261121/`: scripts históricos originais, alguns **hardcoded** e apenas para consulta/reaproveitamento consciente; não chamar esses por padrão.

## Operação rápida

```bash
cd "/Users/andreyeisenhart/Desktop/Projeto AI Video/sistema-final/agente-editor-ugc"
node editor-ugc.mjs doctor
node editor-ugc.mjs run --job examples/ugc-job-smoke.json --dry-run
node editor-ugc.mjs run --job examples/ugc-job-smoke.json --force
node editor-ugc.mjs run --job examples/ugc-job-modelo.json --dry-run
```

O manifesto é a interface universal. Aceita cenas em qualquer ordem, de tipos:
- `"kind":"video"`: arquivo filmado/gerado pela IA, com opções `speed`, `zoom`, `notification`, `voice`.
- `"kind":"phone"`: print real do produto → smartphone com moldura metálica, luz e animação configuráveis. Aceita `voice`.
- `"kind":"motion"`: foto, interface, cartaz ou produto → animação local de entrada, flutuação, inclinação e escala.
- `"captions":"auto"`: extrai áudio final, transcreve com Groq Whisper por palavra, quebra em legendas, aplica burn-in SF Pro; essa opção usa a API Groq e só deve ser escolhida quando solicitada/autorizada.
- `"captions":{"file":".../legendas.json"}`: aplica legendas locais já revisadas, sem chamada à API.
- `"captions":false`: render sem legendas.
- `"output":"../output/nome-final.mp4"`: caminho escolhido, relativo ao manifesto.

CLI sempre compõe os vídeos na ordem de `scenes[]`, preserva originais, assegura presença de áudio (até silêncio ambiental quando o clip é mudo), **reencoda áudio final em um único AAC estéreo 48 kHz com timestamps contínuos**, insere legendas quando solicitadas e, **OBRIGATORIAMENTE, renderiza todo o MP4 completo na velocidade final de 1,3×**, com áudio e pitch preservados via AVFoundation Spectral. Após acelerar, reencoda áudio AAC novamente, valida sincronia/duração e gera contact sheet + relatório do resultado 1,3×. Mantém a versão 1,0× no diretório intermediário para revisões. **Não basta detectar uma track de áudio**; conferir duração e amostras decodificadas; conferir reprodução no navegador quando disponível.

## Ações individuais

```bash
node editor-ugc.mjs help
node editor-ugc.mjs phone --image print.png --preset templates/phone-premium.json --out output/celular.mp4
node editor-ugc.mjs motion --image produto.png --preset templates/motion-produto.json --out output/produto-animado.mp4
node editor-ugc.mjs notify --video cena.mp4 --preset templates/notificacao.json --out output/notificacao.mp4
node editor-ugc.mjs zoom --video cena.mp4 --preset templates/zoom-corte.json --out output/zoom.mp4
node editor-ugc.mjs speed --video cena.mp4 --factor 1.3 --out output/rapido.mp4
node editor-ugc.mjs trim --video cena.mp4 --start 2 --duration 4 --out output/trecho.mp4
node editor-ugc.mjs finish --video cena.mp4 --sigma 0.3 --grain 0.02 --out output/acabado.mp4
node editor-ugc.mjs frame --video cena.mp4 --out output/ultimo-quadro.jpg
node editor-ugc.mjs proxy --video cena.mp4 --out output/proxy-analise.mp4
node editor-ugc.mjs voice --video cena.mp4 --audio narracao.mp3 --out output/narrado.mp4
node editor-ugc.mjs normalize --video bruto.mp4 --out output/compativel.mp4
node editor-ugc.mjs extract --video output/compativel.mp4 --out output/audio.m4a
node editor-ugc.mjs transcribe --audio output/audio.m4a --out output/whisper.json
node editor-ugc.mjs captions --transcript output/whisper.json --out-prefix output/legendas --duration 35.84
node editor-ugc.mjs burn --video output/compativel.mp4 --cues output/legendas.json --out output/legendado.mp4
node editor-ugc.mjs sheet --video output/legendado.mp4 --out output/revisao.jpg
node editor-ugc.mjs inspect --file output/legendado.mp4
```

**Áudio:** na cena de atuação sem diálogo, preferir voz em off com room tone e som do cenário preservados. No CTA com influencer falando e lip sync próprio, **não adicionar segunda narração**. Aceleração que altera voz precisa preservar pitch. Misturar voz apenas se o roteiro e assets determinarem.

**Legendas:** basear-se na fala efetivamente produzida, não em um texto idealizado. Revisar transcrição, pausas e fronteiras. Fonte SF Pro nativa do macOS, texto branco com borda/sombra escura, área segura; não inserir cards promocionais, textos inventados nem barras de progresso. Legendas são overlay explícito e não devem ser confundidas com interface real do produto.

**Motion dinâmico:** escolher um preset existente, alterá-lo conforme o produto ou criar novo script Swift em `scripts/` com animação em CoreGraphics/CoreImage/AVFoundation, depois incorporar chamada ao CLI/manifesto. Exemplos: celular premium a partir de screenshot, imagem de produto com entrada e flutuação, notificação com texto verdadeiro, zoom de corte seco sobre objeto, pan/tilt/push, highlights respeitando dados da UI. Nunca falsificar informações, avaliações ou funções. Preferir edição local a nova geração paga.

## Protocolo obrigatório por solicitação

1. **Inspecionar:** abrir `SKILL.md`, `README.md`, últimos jobs e assets; localizar o dispositivo **Autonomous** e a pasta real.
2. **Planejar:** confirmar tipo de produto, mídias existentes, texto aprovado e plano de cortes; preparar manifesto JSON preservando cenas aprovadas.
3. **Renderizar:** escolher scripts locais e presets; executar `run --dry-run` e depois `run`. Para animações inéditas, criar novo script parametrizado, testá-lo isoladamente e então integrá-lo.
4. **Transcrever/legendar quando pedido:** usar Groq Whisper com timestamp por palavra; usar palavras realmente audíveis; revisar quebras/ortografia; gravar legenda no vídeo ou entregar SRT. Sem Groq, aceitar timestamps JSON existentes; **não inventar timecodes**.
5. **QA técnico:** validar duração, resolução, faixas de vídeo/áudio, AAC contínuo, picos, silêncios, sincronismo, contato de quadros nas fronteiras, ausência de tela preta, HTTP Range 206 se servido pelo Gravei.
6. **QA editorial e visual:** checar identidade do avatar, coerência do produto, anatomia, mãos, objetos, UI legível, atuação, sincronização labial, claims reais e CTA. A contact sheet é **amostragem**, não garantia de inexistência de falha em todos os frames. Anotar limitações e pedir inspeção humana final quando necessária.
7. **Corrigir localmente:** em caso de erro, alterar apenas trecho afetado; não gastar com IA quando Swift resolver; repetir QA. Não relatar teste não realizado.
8. **Entregar:** MP4 final, SRT/JSON de legendas se houver, contact sheet, relatório de QA, limitações e caminho local. Nunca chamar arquivo de validado quando a reprodução efetiva no browser não foi verificada.

## Restrições e estado atual

- Esta skill está **executável para edição e QA** local; não gera sozinha ator/rosto/voz falada com IA. A geração criativa por fal.ai/ElevenLabs é uma etapa anterior coordenada por ChatGPT + Autonomous.
- Transcrição online requer `GROQ_KEY` em variável de ambiente ou no `.env` do projeto-pai; **nunca copiar chave para esta skill nem registrar segredos em logs**.
- Não há garantia automática de boa interpretação, qualidade estética ou sincronização labial; a auditoria visual e a aprovação final permanecem necessárias.
- Não sugerir que um recurso demonstrativo é realmente oferecido pelo produto sem evidências.
- O exemplo histórico de 21/11/2026 gerou cinco cenas por processo supervisionado e corrigiu o problema de múltiplas descrições AAC ao reencodar uma única faixa contínua. Evitar reproduzir essa falha nas próximas montagens.

## Biblioteca permanente de avatares e aprovação criativa

- Avatares fornecidos pelo usuário e copiados com SHA-256 idêntico aos originais em `assets/avatars/`: `avatar-feminino-ugc-original.png` e `avatar-masculino-ugc-original.png`. Ler `assets/avatars/README.md` antes de gerar novas cenas. Não sobrescrever originais nem inferir que estes são perfis de pessoas públicas; são referências visuais fornecidas para o projeto.
- **UGC Bleu de Chanel — audiovisual aprovado em 21/11/2026.** Nenhuma nova geração/correção visual ou sonora até novo pedido. Próximo trabalho criativo: **melhorar somente a copy**, começando pelo Hook para alta retenção e conectando o roteiro do início ao CTA. Propor variantes primeiro, confirmar os benefícios reais e evitar promessas sensacionalistas enganosas. Não executar regeneração paga automaticamente.
- A entrega principal de um vídeo COMPLETO deve usar a **aceleração global final 1,3×**, após montar/legendar; preservar pitch, audio AAC contínuo e versão 1,0×.
