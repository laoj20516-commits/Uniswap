#!/bin/bash
# Thin wrapper for Unix shells; Windows / VS Code tasks use prettier.mjs directly.
# Default: write. Pass --check for CI-style check-only.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$SCRIPT_DIR/prettier.mjs" "$@"
