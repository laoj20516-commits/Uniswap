/**
 * Find forge executable path. Returns full path to forge.exe (Windows) or "forge" (Unix).
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

function getForgePath() {
  const isWin = process.platform === "win32";

  // 1) where / which
  const whichCmd = isWin ? ["cmd", ["/c", "where forge"]] : ["sh", ["-c", "which forge"]];
  const whichResult = spawnSync(whichCmd[0], whichCmd[1], { encoding: "utf8", windowsHide: true });
  const out = (whichResult.stdout || "").trim().split(/\r?\n/)[0];
  if (out && fs.existsSync(out)) return out.trim();

  // 2) Windows: try several home paths (yarn may not pass USERPROFILE)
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

  return null;
}

function addForgeToPath() {
  const forgePath = getForgePath();
  if (forgePath) {
    const dir = path.dirname(forgePath);
    process.env.PATH = dir + path.delimiter + (process.env.PATH || "");
  }
}

module.exports = { addForgeToPath, getForgePath };
