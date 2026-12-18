#!/bin/zsh
set -euo pipefail
GDRIVE=$(find "$HOME/Library/CloudStorage" -maxdepth 1 -name "GoogleDrive-*" 2>/dev/null | head -n 1 || true)
if [ -z "$GDRIVE" ]; then
  echo "Google Drive mount not found under ~/Library/CloudStorage."
  exit 1
fi
BACKUP="$GDRIVE/My Drive/Travers Park Chronicles (tpc) Backup"
mkdir -p "$BACKUP"
rsync -av --delete --exclude='.godot/' --exclude='.git/' --exclude='__pycache__/' --exclude='.DS_Store' "/Users/computer/Projects/travers-park-chronicles/" "$BACKUP/"
echo "TPC_GDRIVE_BACKUP_COMPLETE -> $BACKUP"
