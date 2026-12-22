const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");
const p = path.join(process.env.APPDATA, "Cursor", "User", "globalStorage", "state.vscdb");
console.log("size_before_mb", +(fs.statSync(p).size / 1024 / 1024).toFixed(1));
const db = new Database(p, { timeout: 10000, fileMustExist: true });
try {
  const tables = db.prepare("select name from sqlite_master where type='table'").all().map((r) => r.name);
  console.log("tables", tables);
  for (const t of tables) {
    try {
      const n = db.prepare(`select count(*) as c from "${t}"`).get().c;
      console.log("count", t, n);
    } catch (e) {
      console.log("count_fail", t, e.message);
    }
  }
  console.log("vacuuming...");
  db.exec("VACUUM");
  console.log("vacuum done");
} finally {
  db.close();
}
console.log("size_after_mb", +(fs.statSync(p).size / 1024 / 1024).toFixed(1));
