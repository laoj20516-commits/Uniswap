const fs = require("fs");
const path = require("path");
const buildDir = path.join(__dirname, "..", "build");
if (fs.existsSync(buildDir)) {
  fs.rmSync(buildDir, { recursive: true, force: true });
}
