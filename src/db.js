const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");

const TABLES = {
  users: "users",
  sessions: "sessions",
  otps: "otps",
  recipients: "recipients",
  transfers: "transfers",
};

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not configured");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 10000,
  ...(process.env.NODE_ENV === "production"
    ? {
        ssl: {
          ca: fs.readFileSync(
            path.join(__dirname, "..", "certs", "railway-postgres-root.crt"),
            "utf8"
          ),
          rejectUnauthorized: true,
        },
      }
    : {}),
});

async function init() {
  for (const table of Object.values(TABLES)) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${table} (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL
      )
    `);
  }

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
    ON users ((data->>'email'))
  `);
}

function tableName(name) {
  const table = TABLES[name];
  if (!table) throw new Error("Unknown database table");
  return table;
}

async function get(table, id) {
  const result = await pool.query(
    `SELECT data FROM ${tableName(table)} WHERE id = $1`,
    [id]
  );
  return result.rows[0]?.data ?? null;
}

async function list(table) {
  const result = await pool.query(
    `SELECT data FROM ${tableName(table)}`
  );
  return result.rows.map(row => row.data);
}

async function put(table, id, value) {
  await pool.query(
    `INSERT INTO ${tableName(table)} (id, data)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (id)
     DO UPDATE SET data = EXCLUDED.data`,
    [id, JSON.stringify(value)]
  );
  return value;
}

async function remove(table, id) {
  await pool.query(
    `DELETE FROM ${tableName(table)} WHERE id = $1`,
    [id]
  );
}

async function findByField(table, field, value) {
  const allowedFields = ["email", "userId", "idempotencyKey"];
  if (!allowedFields.includes(field)) {
    throw new Error("Unsupported database field");
  }

  const result = await pool.query(
    `SELECT data FROM ${tableName(table)}
     WHERE data->>$1 = $2 LIMIT 1`,
    [field, String(value)]
  );

  return result.rows[0]?.data ?? null;
}

async function close() {
  await pool.end();
}

module.exports = {
  pool,
  init,
  get,
  list,
  put,
  remove,
  findByField,
  close,
};
