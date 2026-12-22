/**
 * v4-periphery needs solc 0.8.26 (v4-core / periphery) and 0.8.28 (permit2).
 * Foundry stores compilers under ~/.foundry/solc/<version>/solc.exe on Windows.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");

const REQUIRED = ["0.8.26", "0.8.28"];
/** Valid solc.exe is several MB; partial downloads are much smaller. */
const MIN_BYTES = 5_000_000;

function solcDir(version) {
  return path.join(os.homedir(), ".foundry", "solc", version);
}

function solcExe(version) {
  return path.join(solcDir(version), process.platform === "win32" ? "solc.exe" : "solc");
}

function isInstalled(version) {
  try {
    const exe = solcExe(version);
    return fs.existsSync(exe) && fs.statSync(exe).size >= MIN_BYTES;
  } catch {
    return false;
  }
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchJson(res.headers.location).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https
      .get(url, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close();
          fs.unlink(dest, () => {});
          downloadFile(res.headers.location, dest).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          file.close();
          fs.unlink(dest, () => {});
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        res.pipe(file);
        file.on("finish", () => file.close(resolve));
      })
      .on("error", (err) => {
        file.close();
        fs.unlink(dest, () => {});
        reject(err);
      });
  });
}

async function installVersion(version, releases) {
  const asset = releases[version];
  if (!asset) {
    throw new Error(`solc ${version} not listed on binaries.soliditylang.org`);
  }
  const platform =
    process.platform === "win32"
      ? "windows-amd64"
      : process.platform === "darwin"
        ? "macosx-amd64"
        : "linux-amd64";
  const url = `https://binaries.soliditylang.org/${platform}/${asset}`;
  fs.mkdirSync(solcDir(version), { recursive: true });
  const dest = solcExe(version);
  process.stdout.write(`[ensure-solc] downloading ${version} …\n`);
  await downloadFile(url, dest);
  if (process.platform !== "win32") {
    fs.chmodSync(dest, 0o755);
  }
  const size = fs.statSync(dest).size;
  if (size < MIN_BYTES) {
    fs.unlinkSync(dest);
    throw new Error(`solc ${version} download looks truncated (${size} bytes)`);
  }
  process.stdout.write(`[ensure-solc] installed ${version} (${size} bytes)\n`);
}

async function main() {
  const missing = REQUIRED.filter((v) => !isInstalled(v));
  if (missing.length === 0) {
    return;
  }

  process.stdout.write(
    `[ensure-solc] missing or incomplete: ${missing.join(", ")} (need ~/.foundry/solc/<version>/solc.exe)\n`,
  );

  const platform =
    process.platform === "win32"
      ? "windows-amd64"
      : process.platform === "darwin"
        ? "macosx-amd64"
        : "linux-amd64";
  const list = await fetchJson(`https://binaries.soliditylang.org/${platform}/list.json`);

  for (const version of missing) {
    await installVersion(version, list.releases);
  }
}

main().catch((err) => {
  process.stderr.write(`[ensure-solc] ${err.message}\n`);
  process.stderr.write(
    "[ensure-solc] Install manually, then re-run:\n" +
      "  forge build   (from packages/v4-periphery)\n" +
      "Or download from https://binaries.soliditylang.org/\n",
  );
  process.exit(1);
});
