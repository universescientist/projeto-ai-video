# Projeto AI Video — Gravei

Workspace para criar, editar e avaliar vídeos com IA, com automação e execução local em macOS via **Autonomous**.

## Projetos

- **`sistema-final/`** — Gravei: interface web, motor de orquestração, APIs, pipelines de cenas e mídia.
- **`sistema-final/agente-editor-ugc/`** — skill executável de edição UGC, com `SKILL.md`, `AGENTS.md`, `editor-ugc.mjs`, presets de motion, animação de smartphone, narração, legendas, renderização e QA.
- **`video-api-benchmark/`** — laboratório de avaliação de modelos e parâmetros de geração de vídeo.

## Pré-requisitos

- **Mac** com Node.js 20+ e Swift/AVFoundation.
- **Autonomous** conectado ao Mac para executar e testar os pipelines locais.
- Credenciais das APIs utilizadas, configuradas em arquivos `.env` locais. **Nunca enviar chaves ao repositório.**

## Primeiro uso

```bash
git clone <URL_DO_REPOSITORIO>
cd "Projeto AI Video/sistema-final"
npm ci
cp .env.example .env   # inserir credenciais somente no Mac
npm start
```

O comando `npm start` depende dos scripts definidos em `sistema-final/package.json`. Consulte o README específico para rotas e comandos atualizados.

Para o agente editor:

```bash
cd sistema-final/agente-editor-ugc
node editor-ugc.mjs doctor
npm test
node editor-ugc.mjs help
```

Leia **`sistema-final/GRAVEI-UGC-DECISOES.md`** e **`sistema-final/agente-editor-ugc/SKILL.md`** antes de editar o fluxo audiovisual. As decisões aprovadas incluem velocidade final global de 1,3×, preservação de pitch, áudio AAC contínuo e reutilização de avatares.

## Armazenamento e segurança

Este repositório contém **código, documentação, presets e exemplos pequenos**. Não versionamos `node_modules/`, `.env`, vídeos e áudios gerados, uploads, resultados de benchmarks, bancos de dados locais e `dados/` das pipelines.

Os arquivos de mídia **não são apagados do Mac**: ficam apenas fora do Git. Ao clonar o repositório em outro computador, os arquivos gerados devem ser importados ou regenerados conforme necessário.

Para colaborar, use branches e pull requests. O repositório deve permanecer **privado** até uma decisão explícita de publicação.
