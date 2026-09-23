import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import buildList from "./buildList.mjs";
import { loadEnvForChainify } from "./buildTokenList.ts";

loadEnvForChainify();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, "..", "build", "uniswap-default.tokenlist.json");

buildList()
  .then((list) => {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(list, null, 2), "utf8");
    console.error("Build complete:", outPath);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
