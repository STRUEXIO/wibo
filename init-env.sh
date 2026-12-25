#!/bin/sh
set -eu
umask 077
case "${1:-}" in https://?*) ;; *) echo "Usage: sh init-env.sh https://board.example.org" >&2; exit 1 ;; esac
host=${1#https://}
case "$host" in *[!A-Za-z0-9.:-]*) echo "Use an HTTPS origin without a path" >&2; exit 1;; esac
key=$(openssl rand -hex 32)
pass=$(openssl rand -hex 32)
set -C
{
  printf 'WIBO_URL=%s\nWIBO_SETUP_KEY=%s\nDB_PASSWORD=%s\n' "$1" "$key" "$pass"
  printf 'WIBO_BIND_IP=127.0.0.1\nWIBO_PORT=8090\nTZ=Europe/Berlin\nBACKUP_TIME=02:30\nBACKUP_KEEP_DAYS=14\n'
} > .env
echo 'Created .env. Save a secure copy before setup.'
