#!/bin/sh
cd "$(dirname "$0")" || exit 1
for runtime in node /usr/local/bin/node /opt/homebrew/bin/node; do
    if "$runtime" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' 2>/dev/null; then
        exec "$runtime" server.cjs
    fi
done
echo 'Token 用量需要 Node.js 24 或更新版本。' >&2
exit 1
