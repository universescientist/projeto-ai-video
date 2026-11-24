# Biblioteca de avatares UGC — Gravei

Estes dois arquivos são **cópias exatas das imagens originais fornecidas pelo usuário** e devem ser reutilizados em produções futuras via **Autonomous**. Não alterar, comprimir nem substituir esses arquivos-base. Não são clones de voz ou vídeos: são **referências visuais** para ferramentas de geração.

| ID | Arquivo | Descrição visível | Origem | Dimensões |
| --- | --- | --- | --- | --- |
| `avatar-feminino-ugc` | `avatar-feminino-ugc-original.png` | Mulher jovem, cabelo cacheado escuro, top rosa; usada nos exemplos do aplicativo financeiro | `~/Downloads/avatar-de-teste-01.png` | 941×1672 |
| `avatar-masculino-ugc` | `avatar-masculino-ugc-original.png` | Homem jovem com cabelo castanho ondulado, barba curta e camisa social preta, em escritório com prateleira e planta; usado no Bleu de Chanel | `dados/pipelines/pipe-ugc-bleu-chanel-01/assets/avatar-original.png` | 941×1672 |

## Reutilização por um novo projeto

1. Ler `../SKILL.md` e `../../GRAVEI-UGC-DECISOES.md`.
2. Copiar a imagem de referência escolhida para `dados/pipelines/NOVA_PIPELINE/assets/`, **sem sobrescrever a referência da biblioteca**.
3. Preservar rosto, cabelo, roupa e características visíveis entre as cenas; para alterar roupa ou ambiente intencionalmente, registrar a nova instrução.
4. Se o plano já é compatível com image-to-video direto, usar **avatar → vídeo** antes de considerar imagens intermediárias pagas. Se for essencial mostrar produto físico com identidade exata na mão, criar um still intermediário somente se necessário.
5. Não confundir o avatar visual com uma voz ElevenLabs. Para cenas com fala direta, preferir a própria fala sincronizada do gerador de vídeo; narração ElevenLabs somente para planos mudos e demonstrações.
6. Respeitar os limites de uso das imagens e do produto conforme autorização do usuário.

## Integridade verificada (SHA-256)

- Feminino: `4be4dc1b8494e54da4b8fad041d26c76554eb92d55a68a2ce652fc002c85cca9`
- Masculino: `ef6237f47236222c196a090529313c2b7c29b443f22f75eda58ea2596de20e3c`

As cópias foram verificadas como idênticas byte a byte aos originais no momento da inclusão.
