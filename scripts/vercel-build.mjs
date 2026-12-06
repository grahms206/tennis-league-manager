// Vercel build: set up the database when one is attached, then build the app.
// Migrations only add what's missing, and the seed skips itself once data exists.
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const hasDb = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;
if (hasDb) {
  run("npm run db:migrate");
  run("npm run db:seed");
} else {
  console.log("No database attached yet: building without one. Connect Supabase in Vercel, then redeploy.");
}
run("npx next build");
