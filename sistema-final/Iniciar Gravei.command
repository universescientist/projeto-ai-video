#!/bin/bash
# Dê dois cliques neste arquivo para abrir o Gravei.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then echo "Instale o Node.js (https://nodejs.org) e tente de novo."; read -r; exit 1; fi
[ -d node_modules ] || npm install
[ -f .env ] || { cp .env.example .env; echo "Coloque sua chave da fal.ai no arquivo .env (FAL_KEY=...) e abra de novo."; open -e .env; read -r; exit 1; }
PORTA=$(grep -E '^PORTA=' .env | cut -d= -f2); PORTA=${PORTA:-3000}
if curl -s -o /dev/null "http://localhost:$PORTA/api/config"; then open "http://localhost:$PORTA"; exit 0; fi
(sleep 1.5; open "http://localhost:$PORTA") &
echo "Gravei aberto em http://localhost:$PORTA — deixe esta janela aberta enquanto usa. Para fechar: Ctrl+C."
npm start
