# Tennis League Manager

Schedules, standings, results and stats for intra-club doubles leagues (first up: STC Team Men's Night).

- **Members** see this week's matches, the schedule, standings with tiebreaks and a playoff picture, team pages, match pages, player profiles (partners, courts, history) and a stats explorer with CSV download.
- **Captains** get *My team*: availability, a lineup builder, the roster, and the result flow: photograph the paper card, check the read-out beside the photo, send it to the away captain, who confirms or disputes. Nothing counts until both agree.
- **League admins** get a results desk (edit anything, every change is logged), season setup, people and roles, and a season CSV export.

## How it's built

| Piece | Choice |
|---|---|
| App | Next.js 16 (App Router, server actions), Tailwind |
| Database | Postgres (Supabase in production), Drizzle ORM, migrations in `drizzle/` |
| Sign-in | One-time code by email, normally once per device (Supabase Auth). A league opens only for its rostered players, subs, captains and admins (`src/lib/access.ts`) |
| Photos | Supabase Storage bucket `scorecards` (private); `.data/uploads` locally |
| Card reading | Claude vision via the Anthropic API, structured output (`src/lib/scorecard-reader.ts`) |

Key rules live in plain, tested code:

- `src/lib/scoring.ts` line points (1 / .75 / .5 / .25, tiebreak bonus, forfeits)
- `src/lib/standings.ts` total points, then head-to-head, then lines won
- `src/lib/playoffs.ts` seeding, byes for 6 and 7 teams, three matches a night
- `src/lib/access.ts` who can open a league
- `src/lib/email-policy.ts` what the app may email: sign-in codes only, and only to `ADMIN_EMAILS` for now
- `src/lib/names.ts` matching handwritten names to players
- `drizzle/0001_views_and_rls.sql` the `line_facts` view every stat is built on (one row per player per line)

## Run it locally

Needs Node 22 and a Postgres database.

```bash
npm install
cp .env.example .env.local && cp .env.example .env   # .env is read by the db scripts
createdb league                                        # or any Postgres you like
npm run db:migrate
npm run db:seed -- --dev                               # Spring 2024 data + local sign-in users
npm run dev
```

Open http://localhost:3000 and sign in as `admin@example.test` (league admin), a captain such as `chris.andrews@example.test` (Overserved) or `matt.hipps@example.test` (Hipps Don't Lie), or `member@example.test`.

`npm test` runs the rules tests; `npm run typecheck` and `npm run lint` check the code.

## Seed data

`seed/spring-2024.json` comes from the league's Spring 2024 season spreadsheet via `scripts/extract_spring_2024.py`: 8 teams, rosters with NTRP ratings, the 16-week schedule, and line-by-line results for weeks 2 to 5. Contact details are left out on purpose. Week 1 in the sheet holds placeholder scores and is left unplayed. Some handwritten names were matched by guesswork (the script prints each guess); one line (week 2, 6:00, line 1: 7-6 0-0) is scored .75–.25 by the rules but .5–.5 in the sheet.

## Deploy (Vercel + Supabase)

1. Import the GitHub repo into Vercel (Hobby plan is fine) and deploy. Without a database the build still succeeds.
2. In the Vercel project, open **Storage**, create a **Supabase** database and connect it to the project. This creates the Supabase project and adds its settings to Vercel (`POSTGRES_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, ...). No keys to copy.
3. In **Settings → Environment Variables**, add `ADMIN_EMAILS` with your email, then redeploy. The build (`npm run vercel-build`) runs the migrations and loads the Spring 2024 seed the first time.
4. In Supabase, **Authentication → URL Configuration**: set the Site URL to the Vercel address and add `https://YOUR-APP/auth/callback` under Redirect URLs.
5. Sign in with your email, then add captains under **Admin → People and roles**. Captains add their players and subs on **My team**. Other people can't get a sign-in email until sign-in codes are turned on (next section). The private `scorecards` photo bucket is created on the first upload.
6. Optional: add `ANTHROPIC_API_KEY` to switch on automatic card reading.

### Turning on sign-in codes for everyone (needs Grahm's approval)

Supabase's own email service only reaches the project's team, and on newer free projects its email has a link but no code.

1. Set up custom SMTP in Supabase (**Authentication → Emails**) with a mail provider.
2. Put `{{ .Token }}` in both the **Magic link** and **Confirm sign up** email templates.
3. Set `SIGN_IN_EMAILS_FOR_EVERYONE` to `true` in `src/lib/email-policy.ts`, and update its test.

This only lets someone who already has access ask for their own code. The app has no code that emails a team.

Row level security is on for every table with no policies, so Supabase's public data API can't read anything; the app reaches the database only from the server.
