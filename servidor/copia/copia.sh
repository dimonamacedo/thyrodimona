#!/bin/bash
# Cópia de segurança diária do banco de laudos (ThyroDimona).
#   copia.sh agora   → uma cópia imediata (com teste de restauração)
#   copia.sh estado  → lista as cópias (servidor e Google Drive)
#   copia.sh laco    → roda todo dia às 03:45 (horário da Bahia)
# Origem: a cópia do dia que o próprio servidor do site gera (/dados/copias/exames-AAAA-MM-DD.sqlite, VACUUM INTO).
# Destinos, CIFRADOS com a mesma senha (RESTIC_PASSWORD_FILE):
#   servidor: /backup/restic (volume)      Google Drive: pasta "thyrodimona-backup" (se houver /s/rclone.conf)
set -euo pipefail
LOCAL=/backup/restic
REMOTO="rclone:gdrive:thyrodimona-backup"
TMP=/tmp/copia
log() { echo "$(date -Iseconds) copia: $*"; }

preparar_remoto() {
  REMOTO_OK=nao
  if [ -s /s/rclone.conf ]; then
    cp /s/rclone.conf "$RCLONE_CONFIG"   # cópia gravável: o rclone renova o acesso ao Drive
    restic -r "$REMOTO" cat config >/dev/null 2>&1 || { restic -r "$REMOTO" init >/dev/null && log "repositório no Google Drive criado"; }
    REMOTO_OK=sim
  fi
}

conferir() {  # restaura a última cópia e confere o banco
  local repo=$1 t="$TMP/teste"
  rm -rf "$t"; mkdir -p "$t"
  restic -r "$repo" restore latest --quiet --tag diario --target "$t" >/dev/null
  local f; f=$(find "$t" -name 'exames.sqlite' | head -1)
  [ -n "$f" ] && [ "$(sqlite3 "$f" 'PRAGMA integrity_check;')" = "ok" ] && sqlite3 "$f" 'SELECT count(*) FROM exames;'
}

uma_copia() {
  rm -rf "$TMP"; mkdir -p "$TMP/laudos"
  local origem; origem=$(ls -1 /dados/copias/exames-*.sqlite 2>/dev/null | sort | tail -1)
  [ -n "$origem" ] || { log "FALHOU: nenhuma cópia do dia em /dados/copias"; return 1; }
  cp "$origem" "$TMP/laudos/exames.sqlite"
  [ "$(sqlite3 "$TMP/laudos/exames.sqlite" 'PRAGMA integrity_check;')" = "ok" ] || { log "FALHOU: $origem com defeito"; return 1; }
  [ -f "$LOCAL/config" ] || { restic -r "$LOCAL" init --quiet; log "repositório no servidor criado"; }
  preparar_remoto
  local resumo="" n
  for repo in "$LOCAL" $([ "$REMOTO_OK" = sim ] && echo "$REMOTO"); do
    restic -r "$repo" backup --quiet --tag diario --host laudos "$TMP/laudos"
    restic -r "$repo" forget --quiet --tag diario --keep-daily 30 --keep-weekly 12 --keep-monthly 24 --prune
    n=$(conferir "$repo") || { log "FALHOU: restauração de teste em $repo"; return 1; }
    resumo="$resumo $([ "$repo" = "$LOCAL" ] && echo servidor || echo 'Google Drive'): $n exames;"
  done
  restic -r "$LOCAL" check --quiet
  rm -rf "$TMP"
  log "ok ($(basename "$origem")):$resumo restauração de teste conferida$([ "$REMOTO_OK" = nao ] && echo ' (SEM cópia fora do servidor: falta rclone.conf)')"
  date -Iseconds > /backup/ultimo-ok
}

case "${1:-agora}" in
  agora) uma_copia ;;
  estado)
    echo "== servidor"; restic -r "$LOCAL" snapshots --compact || true
    preparar_remoto
    if [ "$REMOTO_OK" = sim ]; then echo "== Google Drive"; restic -r "$REMOTO" snapshots --compact || true; fi ;;
  laco)
    log "esperando o horário (03:45)"
    while true; do
      agora=$(date +%s); alvo=$(date -d 'today 03:45' +%s); [ "$alvo" -le "$agora" ] && alvo=$(date -d 'tomorrow 03:45' +%s)
      sleep $(( alvo - agora ))
      uma_copia || log "a cópia de hoje falhou; nova tentativa amanhã"
    done ;;
  *) echo "uso: copia.sh agora|estado|laco"; exit 2 ;;
esac
