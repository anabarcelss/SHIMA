#!/bin/sh
set -e

mkdir -p /app/.wwebjs_auth /app/.wwebjs_cache

if [ "$(id -u)" = "0" ]; then
    chown -R node:node /app/.wwebjs_auth /app/.wwebjs_cache
    exec gosu node "$@"
fi

exec "$@"
