import { closePool } from "../db.js";
import { migrate } from "../migrations.js";

try {
  await migrate();
  console.log("Database migration completed.");
} catch (error) {
  console.error("Database migration failed.", error);
  process.exitCode = 1;
} finally {
  await closePool();
}
