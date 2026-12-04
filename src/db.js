// Tiny JSON-file database so the project runs with zero setup.
// For production, replace with Postgres (the shape below maps 1:1 to tables).
const fs = require("fs");
const path = require("path");

const FILE = process.env.DB_FILE || path.join(__dirname, "..", "data", "db.json");
const EMPTY = { users: {}, sessions: {}, otps: {}, recipients: {}, transfers: {}, webhookEvents: {} };

let data;
try {
  data = { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
} catch {
  data = structuredClone(EMPTY);
}

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE); // atomic replace
}

module.exports = { data, save };
