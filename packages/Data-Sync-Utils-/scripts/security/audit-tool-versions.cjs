/**
 * Pinned Aderyn / Halmos toolchain (plus the uv bootstrapper that installs
 * Halmos into an isolated managed Python). Local installs and CI both read
 * this file, so bumping a version is a single reviewed change.
 *
 * sha256 values are copied from each project's GitHub release and verified
 * against the downloaded archive; a mismatch aborts the install.
 */
module.exports = {
  aderyn: {
    version: '0.6.8',
    releaseBase: 'https://github.com/Cyfrin/aderyn/releases/download/aderyn-v0.6.8',
    assets: {
      'linux-x64': {
        name: 'aderyn-x86_64-unknown-linux-gnu.tar.xz',
        sha256: 'ffd6ca658962e211a3ac821c646f69c8e14bf1b1001cbfe091bcd4535a691e46',
      },
    },
    // No upstream Windows binary, and crates.io stopped at 0.1.9: build this release's source.
    source: {
      name: 'source.tar.gz',
      sha256: '2d4afdb52bae30f8488e5d9470a281d284c0b286455b61b474e6c2e7dafe343a',
      cratePath: 'aderyn-0.6.8/aderyn',
      // Each `find` must match exactly once or the install aborts. Changing this list
      // changes the build fingerprint, so existing Windows builds are rebuilt.
      windowsPatches: [
        // 0.6.8 defines the MCP server's SIGTERM future only under cfg(unix), so the crate
        // does not compile on Windows. Scanning never reaches this code; the non-unix arm
        // just waits for Ctrl+C.
        {
          file: 'aderyn-0.6.8/aderyn/src/mcp.rs',
          find: '    tokio::select! {\n        _ = ctrl_c => {},\n        _ = terminate => {},',
          replace:
            '    #[cfg(not(unix))]\n    let terminate = std::future::pending::<()>();\n\n' +
            '    tokio::select! {\n        _ = ctrl_c => {},\n        _ = terminate => {},',
        },
        // Ignore-line stats are keyed by std::fs::canonicalize(root).join("contracts/X.sol"),
        // i.e. `\\?\D:\...\contracts/X.sol` on Windows, but looked up via
        // dunce::canonicalize (`D:\...\contracts\X.sol`), so every finding panics with
        // "File Not Found in Ignore stats". Re-key the lookup map the same way the lookup
        // canonicalizes; on unix the separator swap is a no-op and the key is unchanged.
        {
          file: 'aderyn-0.6.8/aderyn_core/src/detect/entrypoint.rs',
          find: '        ignore_lines.extend(context.ignore_lines_stats.clone());\n',
          replace:
            '        ignore_lines.extend(context.ignore_lines_stats.iter().map(|(file, lines)| {\n' +
            "            let native = PathBuf::from(file.replace('/', std::path::MAIN_SEPARATOR_STR));\n" +
            '            let key = dunce::canonicalize(&native)\n' +
            '                .map(|p| p.to_string_lossy().to_string())\n' +
            '                .unwrap_or_else(|_| file.clone());\n' +
            '            (key, lines.clone())\n' +
            '        }));\n',
        },
      ],
    },
  },
  halmos: {
    version: '0.3.3',
    python: '3.12',
  },
  uv: {
    version: '0.12.19',
    releaseBase: 'https://github.com/astral-sh/uv/releases/download/0.12.19',
    assets: {
      'linux-x64': {
        name: 'uv-x86_64-unknown-linux-gnu.tar.gz',
        sha256: '23bf5552d220e0842b65c862097b2ebaeba0064b74eda5e565e77fd25969d8c8',
      },
      'win32-x64': {
        name: 'uv-x86_64-pc-windows-msvc.zip',
        sha256: '6dbb02d79e419522f1c500f0adb1cddcff0cda7d59b0d66ea7f5e3b4a1b2f5f0',
      },
    },
  },
};
