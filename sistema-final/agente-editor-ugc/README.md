# Agente Editor UGC — Gravei

Skill executável de **edição audiovisual local para macOS**, construída a partir dos scripts usados no teste UGC de 21/11/2026. Trabalha por comando único: transcrever, legendar, acelerar, cortar, aplicar zoom de corte seco, inserir notificação, gerar mockup de celular 3D, animar imagem de produto, misturar locução, montar clips, normalizar áudio e gerar QA visual.

## Como usar

No Mac autorizado, sempre pela integração **Autonomous**:

```bash
cd "/Users/andreyeisenhart/Desktop/Projeto AI Video/sistema-final/agente-editor-ugc"
node editor-ugc.mjs doctor
node editor-ugc.mjs help
node editor-ugc.mjs run --job examples/ugc-job-smoke.json --dry-run
node editor-ugc.mjs run --job examples/ugc-job-smoke.json --force
```

O teste `ugc-job-smoke.json` gera, **sem chamadas de API**, um vídeo 9:16 com mockup 3D, zoom, notificação e motion de imagem. O processo acrescenta áudio silencioso às cenas sem voz, concatena, reconstrói AAC estéreo contínuo, insere legendas quando selecionadas e **renderiza obrigatoriamente o vídeo inteiro a 1,3×** mantendo a tonalidade vocal. Faz novo remux AAC, salva um relatório em `output/<job-id>/relatorio-qa.json`, um storyboard em `revisao-visual.jpg` e guarda a versão 1,0× para futuras alterações.

Para um UGC com avatar real, coloque os MP4s ou o produto em `examples/assets/` e adapte `examples/ugc-job-modelo.json`. O motor de geração de personagens/cenas por IA existe fora desta skill: o editor recebe mídias já produzidas.

## Pipeline dinâmico

```text
ChatGPT / briefing / avatar / produto
       ↓ (via Autonomous + modelo de geração, quando necessário)
Entradas MP4 / PNG / JPG / MP3 / M4A
       ↓ editor-ugc.mjs run --job job.json
Scenes[] ordenadas: video | phone | motion
       ↓
Zoom corte seco / notificação JSON / velocidade / mixagem
       ↓
Audio track presente para TODAS as cenas
       ↓
Concatenação Swift AVFoundation
       ↓
AAC-LC 48 kHz estéreo, PTS contínuo e MP4 otimizado
       ↓
Legendas automáticas opcionais por Whisper (API) ou JSON local
       ↓
Render COMPLETO a 1,3× (áudio + legendas + vídeo juntos; pitch spectral)
       ↓
Segundo remux AAC contínuo e QA da versão acelerada
       ↓
Contact sheet / áudio RMS + peak / metadados / relatório
       ↓
MP4 final e aprovação visual humana
```

A combinação de `phone`, `motion` e `video` não é fixa. Um anúncio de cosmético pode ter 3 tomadas gravadas e animação de embalagem; um SaaS pode ter tela do app e close no computador; um app pode ter planos-sequência e demo do celular. Tudo é definido pelo manifesto. A apresentação pré-aprovada não deve ser regenerada sem pedido.

## Exemplo de manifesto

```json
{
  "name": "ugc-produto",
  "output": "../output/ugc-produto.mp4",
  "qaFrames": 16,
  "captions": "auto",
  "scenes": [
    {"kind":"video","file":"assets/hook.mp4","speed":1.3},
    {"kind":"video","file":"assets/atuacao.mp4","voice":"assets/narracao.mp3","voicePreset":"../templates/voz-natural.json"},
    {"kind":"video","file":"assets/apresentacao.mp4","zoom":"../templates/zoom-corte.json"},
    {"kind":"phone","image":"assets/tela-produto.png","preset":"../templates/phone-premium.json"},
    {"kind":"video","file":"assets/cta.mp4"}
  ]
}
```

Caminhos de mídia, presets, legenda e output no manifesto são relativos **ao arquivo manifesto**; caminhos absolutos também funcionam. O resultado não sobrescreve um MP4 existente sem `--force`. Áudio e duração de todo material são conferidos; cenas sem áudio recebem silêncio codificado para manter sincronização da timeline. Os intermediários ficam isolados em `output/<nome-hash>/`.

## Todos os comandos

| Comando | O que faz |
| --- | --- |
| `doctor` | Diagnóstico de Node, macOS, Swift e presença opcional do GROQ_KEY |
| `run --job JOB.json` | Orquestração dinâmica de todas as cenas e QA |
| `run --job JOB.json --dry-run` | Planejamento sem renderização nem API |
| `phone --image A.png --preset P.json --out A.mp4` | Mockup 3D realista com print original |
| `motion --image A.png --preset P.json --out A.mp4` | Animação local de imagem: flutuação/entrada/zoom |
| `notify --video A.mp4 --preset P.json --out B.mp4` | Notificação editável sem inventar texto |
| `zoom --video A.mp4 --preset P.json --out B.mp4` | Destaque por corte seco com foco e escala |
| `voice --video A.mp4 --audio B.mp3 --out C.mp4` | Voz em off + áudio ambiente preservado |
| `speed --video A.mp4 --factor 1.3 --out B.mp4` | Aceleração com preservação de pitch |
| `trim --video A.mp4 --start 2 --duration 4 --out B.mp4` | Corte local sem alterar o original |
| `finish --video A.mp4 --sigma 0.3 --grain 0.02 --out B.mp4` | Acabamento suave e grão tipo câmera |
| `frame --video A.mp4 --out quadro.jpg` | Extrai último quadro para continuidade |
| `proxy --video A.mp4 --out proxy.mp4` | Versão leve para análise multimodal |
| `concat --videos A.mp4,B.mp4 --out C.mp4` | Junção local com AVFoundation |
| `normalize --video A.mp4 --out B.mp4` | Reconstrói áudio único AAC-LC e timestamps |
| `extract --video A.mp4 --out B.m4a` | Extrai áudio para ASR |
| `transcribe --audio B.m4a --out W.json` | Whisper/Groq com timestamps por palavra |
| `captions --transcript W.json --out-prefix X --duration 35` | Gera X.json e X.srt |
| `burn --video A.mp4 --cues X.json --out B.mp4` | Insere legendas SF Pro sobre vídeo preservando áudio |
| `sheet --video A.mp4 --out A.jpg` | QA visual com contact sheet |
| `inspect --file A.mp4` | Metadados + RMS e peaks por segundo |
| `video-info --video A.mp4` | Metadados JSON |
| `audio-qa --video A.mp4` | Inspeção de áudio PCM decodificado |

## Presets de animação

`templates/phone-premium.json`: largura, altura, duração, FPS, cor de fundo, duas cores de iluminação, amplitude de flutuação, ângulo inicial e highlights opcionais. **Sem texto externo ao screenshot.**

`templates/motion-produto.json`: entrada `slide-up`, `fade` ou `scale`, duração, rotação, ampliação final, flutuação, cores e tamanho da imagem.

`templates/notificacao.json`: título, mensagem, detalhe, logo de até duas letras, cor, início/fim e posição `top` ou `bottom`. **A notificação é dramatização visual, não comprovação da funcionalidade do produto.**

`templates/zoom-corte.json`: início, fim, `scale` (1 a 4), `focusX` e `focusY` (0 a 1). O movimento usa corte seco: não há interpolação.

`templates/voz-natural.json`: volume do ambiente, locução, início da voz e recuperação do som ambiente ao fim da locução.

Para novas animações, crie preset novo dentro de `templates/` ou novo script em `scripts/`. Se quiser destacar seções específicas de uma captura no celular, configure `highlightRegions: true` e `highlightAreas` (lista de regiões com `x`, `y`, `width`, `height` de 0 a 1, coordenadas a partir do topo esquerdo da tela); não há mais áreas de destaque fixas do aplicativo financeiro. O esquema de manifesto está em `schema/job.schema.json`. Leia `SKILL.md` para o protocolo de integração de módulos e QA. **O editor não exige nenhuma dependência de Node adicional**; precisa de macOS + Node 20+ + Swift/AVFoundation. Groq é usado apenas com transcrição solicitada.

## Lições do laboratório

- Áudio da concatenação com origens variadas pode ter descrições AAC múltiplas e cabeçalho de duração incorreto, deixando player sem som. **Sempre usar `normalize` depois do `concat`; em `run` já é automático.**
- Voz em off pode acabar antes do vídeo: preservar room tone para não criar silêncio digital.
- Transcrições precisam partir do áudio de verdade; não reaproveitar timestamps de outro anúncio.
- O Hook pode ter tratamento de ritmo sem receber zoom; a cena de apresentação pode ter zoom por corte seco.
- CTA com lip sync nativo da própria influencer **não** deve receber uma segunda voz.
- A inspeção visual por contact sheet é uma amostra; **não substitui** revisão da performance humana, claims e playback no navegador.

## Originais preservados

Todos os arquivos históricos de 21/11 estão em `references/legacy-20261121/` e só devem ser usados como fonte para refatoração. Nenhum arquivo do Gravei acima desta pasta precisa ser modificado para rodar o editor. O `SKILL.md` é a fonte de instruções do agente.

