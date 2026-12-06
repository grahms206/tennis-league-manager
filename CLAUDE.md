# Notes for Claude

Read AGENTS.md first: this is Next.js 16, check `node_modules/next/dist/docs/` before using an API from memory (e.g. `proxy.ts` replaced middleware).

- League rules are code with tests: `src/lib/scoring.ts`, `standings.ts`, `playoffs.ts`. Change a rule there and in its test together.
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`. The `line_facts` view is in a hand-written migration; recreate it in a new migration if columns change.
- Authorization is enforced in server code (`src/lib/auth.ts`, `permissions()` in `src/lib/results.ts`), not by RLS.
- A result counts in standings and stats only when `team_matches.status = 'confirmed'`.
- Before pushing: `npm test && npm run typecheck && npm run lint && npm run build`.
