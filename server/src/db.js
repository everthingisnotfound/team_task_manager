import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

const ssl =
  process.env.DATABASE_SSL === "true" || config.databaseUrl.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl,
  max: 10,
  idleTimeoutMillis: 30000
});

export function query(text, params = []) {
  return pool.query(text, params);
}

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
