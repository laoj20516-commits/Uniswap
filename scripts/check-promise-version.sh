#!/bin/bash
# Thin wrapper for Unix shells; Windows / VS Code tasks use check-promise-version.mjs directly.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$SCRIPT_DIR/check-promise-version.mjs" "$@"
