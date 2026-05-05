import { closePool } from "../db.js";
import { migrate } from "../migrations.js";
import { seedDemoData } from "../seed.js";

try {
  await migrate();
  const result = await seedDemoData();
  console.log(result.skipped ? "Seed skipped because users already exist." : "Demo workspace seeded.");
} catch (error) {
  console.error("Seed failed.", error);
  process.exitCode = 1;
} finally {
  await closePool();
}
