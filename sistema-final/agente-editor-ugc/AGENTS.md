# Instruções para agentes de código — Gravei Editor UGC

**Leia `SKILL.md` antes de qualquer operação neste diretório.**

- Executor autorizado: **Autonomous**, trabalhando no Mac local, não em workspace substituto.
- Roteamento de operações: `node editor-ugc.mjs help` e `schema/job.schema.json`.
- Arquivos aprovados do Gravei fora desta pasta são somente referência: não sobrescreva sem pedido explícito.
- Modifique ou estenda animações em `scripts/` e `templates/`, sempre parametrizadas; evite prender nomes de avatar, falas, datas, telas e durações a scripts.
- **REGRA FIXA DO USUÁRIO: vídeo FINAL sempre rerenderizado globalmente a 1,3×, áudio com pitch preservado, após legendagem; re-normalizar AAC e validar o MP4 acelerado.** Manter original 1,0× intacto.
- Confirme qualidade com `npm test`, contact sheets, áudio AAC contínuo e inspeção de playback quando disponível.
- `references/legacy-20261121/` contém código histórico hardcoded, apenas como referência.
- APIs de vídeo/voz são tratadas fora do editor; a transcrição Groq só é executada mediante opção solicitada.
