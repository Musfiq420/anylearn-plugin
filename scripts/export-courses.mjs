// Saves the newest courses from the database to courses-export.json (gitignored),
// so they can be reviewed. Usage: node scripts/export-courses.mjs [count]
import fs from "node:fs";
import postgres from "postgres";

const file = [".env.local", "env.local"].find((f) => fs.existsSync(f));
if (!file) throw new Error("No .env.local found in this folder.");
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const count = Math.min(Number(process.argv[2]) || 20, 100);
const sql = postgres(process.env.DATABASE_URL, { prepare: false, ssl: "require", max: 1 });
const rows = await sql`
  select id, status, title, language, created_at, updated_at, data
  from anylearn_plugin.courses order by created_at desc limit ${count}`;
await sql.end();

fs.writeFileSync("courses-export.json", JSON.stringify(rows, null, 1));
console.log(`Saved ${rows.length} courses to courses-export.json`);
for (const r of rows) console.log(`${r.created_at.toISOString().slice(0, 16)}  ${r.id}  ${r.status.padEnd(9)} ${r.title}`);
