#!/usr/bin/env node
/**
 * Create-loop sync is complete in-repo (tick fields + D3 wiring).
 * Do not re-pull unused Create stubs — they fail import/no-unused-modules locally.
 * Prefer pages/Pool/Positions/create/* as the create ownership boundary.
 */
console.log('skip: create-loop sync already applied; no files to pull')
