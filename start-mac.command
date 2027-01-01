#!/bin/zsh
# Double-click to start the trainer. Closing this window stops it.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then
  echo "Потрібен Node.js. Встанови його з https://nodejs.org і запусти цей файл ще раз."
  exit 1
fi
exec node server.mjs --open
