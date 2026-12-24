# Notes for Claude

Read AGENTS.md first: this is Next.js 16, check `node_modules/next/dist/docs/` before using an API from memory (e.g. `proxy.ts` replaced middleware).

- League rules are code with tests: `src/lib/scoring.ts`, `standings.ts`, `playoffs.ts`. Change a rule there and in its test together.
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`. The `line_facts` view is in a hand-written migration; recreate it in a new migration if columns change.
- Authorization is enforced in server code (`src/lib/auth.ts`, `permissions()` in `src/lib/results.ts`), not by RLS.
- League access: only a league's rostered players (subs included), captains and admins may open it. Rules are in `src/lib/access.ts` with tests. A page or route that takes an id must call `requireLeague` / `canSeeLeague`, and `getFacts` takes the person's `leagueIds`.
- **Never send anyone anything without Grahm's approval first** (email, text, push), and that includes turning on a sender. No bulk or team emails, ever, and no messaging or message-board features. The only email the app can send is a sign-in code to the one person asking for it; `src/lib/email-policy.ts` limits that to `ADMIN_EMAILS` while the site is in demo mode.
- New tables need `ENABLE ROW LEVEL SECURITY` in their migration.
- A result counts in standings and stats only when `team_matches.status = 'confirmed'`.
- Before pushing: `npm test && npm run typecheck && npm run lint && npm run build`.
