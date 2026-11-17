// Applies db/migrations/*.sql to the database in DATABASE_URL. Statements are idempotent (create if not exists).
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
for (const file of readdirSync("db/migrations").sort()) {
  const statements = readFileSync(`db/migrations/${file}`, "utf8").replace(/--.*\n/g, "").split(";").map((s) => s.trim()).filter(Boolean);
  for (const statement of statements) await sql.query(statement);
  process.stdout.write(`applied ${file} (${statements.length} statements)\n`);
}
const tables = await sql.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
process.stdout.write(`tables: ${tables.map((t) => t.table_name).join(", ")}\n`);
