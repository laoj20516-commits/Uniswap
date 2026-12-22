/**
 * Find forge executable path. Returns full path to forge.exe (Windows) or "forge" (Unix).
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

function getForgePath() {
  if (process.env.FOUNDRY_BIN && fs.existsSync(process.env.FOUNDRY_BIN)) {
    return process.env.FOUNDRY_BIN;
  }

  const isWin = process.platform === "win32";

  const whichCmd = isWin ? ["cmd", ["/c", "where forge"]] : ["sh", ["-c", "which forge"]];
  const whichResult = spawnSync(whichCmd[0], whichCmd[1], { encoding: "utf8", windowsHide: true });
  const out = (whichResult.stdout || "").trim().split(/\r?\n/)[0];
  if (out && fs.existsSync(out)) return out.trim();

  if (isWin) {
    const candidates = [
      process.env.USERPROFILE,
      os.homedir(),
      process.env.HOMEDRIVE && process.env.HOMEPATH
        ? process.env.HOMEDRIVE + process.env.HOMEPATH
        : null,
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "..") : null,
    ].filter(Boolean);

    for (const home of candidates) {
      if (!home) continue;
      const forgeExe = path.resolve(home, ".foundry", "bin", "forge.exe");
      if (fs.existsSync(forgeExe)) return forgeExe;
    }
  }

  const probe = spawnSync("forge", ["--version"], {
    encoding: "utf8",
    shell: isWin,
    windowsHide: true,
  });
  if (probe.status === 0) return "forge";

  return null;
}

module.exports = { getForgePath };
