#!/bin/bash
set -euo pipefail

# Compatibility wrapper: delegate to cross-platform Node implementation.
node "$(dirname "$0")/lint-composite-action-inputs.mjs"
