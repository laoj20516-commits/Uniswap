#!/usr/bin/env node
/**
 * Shared progress markers for `yarn install` monitoring.
 *
 * Yarn link lines use `➤ YNxxxx:`; postinstall phases use `[install-progress]`.
 * Turbo prepare is invoked with `--ui=stream` so task lines appear in the same
 * text stream (TUI does not tee/filter well on Windows pipes).
 *
 * Keep INSTALL_PROGRESS_PATTERN in sync with docs/TROUBLESHOOTING.md.
 */
'use strict'

/** Stable prefix for root postinstall phase banners (must stay filterable). */
const INSTALL_PROGRESS_PREFIX = '[install-progress]'

/**
 * Progress / failure lines for install + postinstall + turbo prepare.
 * Intentionally broader than Yarn-only `YN*` so prepare no longer looks hung
 * under Select-String / progress wrappers.
 */
const INSTALL_PROGRESS_PATTERN_SOURCE =
  [
    // Yarn Berry
    String.raw`YN\d{4}`,
    String.raw`typescript@patch`,
    String.raw`Done in `,
    // Root postinstall / ensure gates
    String.raw`\[install-progress\]`,
    String.raw`\[ensure-native-deps\]`,
    String.raw`\[verify-yarn-patch-files\]`,
    // Turbo (stream UI)
    String.raw`• Running `,
    String.raw`• Packages in scope`,
    String.raw`Tasks:\s`,
    String.raw`>>> `,
    String.raw`cache (hit|miss|bypass)`,
    // Failures (Yarn + turbo + node)
    String.raw`\bERROR\b`,
    String.raw`\bError:`,
    String.raw`\bFailed:`,
    String.raw`couldn't be built successfully`,
    String.raw`ELIFECYCLE`,
    String.raw`Command failed`,
  ].join('|')

const INSTALL_PROGRESS_PATTERN = new RegExp(INSTALL_PROGRESS_PATTERN_SOURCE, 'i')

function lineMatchesInstallProgress(line) {
  return INSTALL_PROGRESS_PATTERN.test(String(line))
}

function formatInstallProgress(phase, detail = '') {
  const suffix = detail ? ` ${detail}` : ''
  return `${INSTALL_PROGRESS_PREFIX} phase=${phase}${suffix}`
}

module.exports = {
  INSTALL_PROGRESS_PREFIX,
  INSTALL_PROGRESS_PATTERN_SOURCE,
  INSTALL_PROGRESS_PATTERN,
  lineMatchesInstallProgress,
  formatInstallProgress,
}
