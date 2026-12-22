#!/usr/bin/env bash
set -euo pipefail
NODE_VER=v22.13.1
DEST="$HOME/tools"
mkdir -p "$DEST"
if [ ! -x "$DEST/node-$NODE_VER-linux-x64/bin/node" ]; then
  curl -fsSL "https://nodejs.org/dist/$NODE_VER/node-$NODE_VER-linux-x64.tar.xz" -o /tmp/node-ua.tar.xz
  tar -xJf /tmp/node-ua.tar.xz -C "$DEST"
fi
export PATH="$DEST/node-$NODE_VER-linux-x64/bin:$PATH"
node -v
npm -v
mkdir -p \
  "$HOME/syncnode-ua-phase04/build-workspaces" \
  "$HOME/syncnode-ua-phase04/dependency-cache" \
  "$HOME/syncnode-ua-phase04/build-artifacts" \
  "$HOME/syncnode-ua-phase04/tools"
echo "READY=$HOME/syncnode-ua-phase04"
echo "NODE=$(command -v node)"
