#!/bin/zsh
# Atalho Mac para verificar ambiente e apresentar comandos.
cd "$(dirname "$0")" || exit 1
node editor-ugc.mjs doctor || exit 1
node editor-ugc.mjs help
