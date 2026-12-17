-- Each league gets its own players. Existing players are assigned to the league they
-- play in; anyone found in two leagues is copied so each league has its own record.
ALTER TABLE "players" ADD COLUMN "league_id" uuid;--> statement-breakpoint
CREATE TEMP TABLE "player_use" ON COMMIT DROP AS
  SELECT r.player_id, s.league_id FROM roster_entries r
    JOIN teams t ON t.id = r.team_id JOIN seasons s ON s.id = t.season_id
  UNION SELECT lp.player_id, s.league_id FROM line_players lp
    JOIN lines l ON l.id = lp.line_id JOIN team_matches tm ON tm.id = l.team_match_id JOIN seasons s ON s.id = tm.season_id
  UNION SELECT ls.player_id, s.league_id FROM lineup_slots ls
    JOIN team_matches tm ON tm.id = ls.team_match_id JOIN seasons s ON s.id = tm.season_id;--> statement-breakpoint
CREATE TEMP TABLE "player_split" ON COMMIT DROP AS
  SELECT u.player_id AS old_id, u.league_id, gen_random_uuid() AS new_id FROM player_use u
  WHERE u.league_id <> (SELECT u2.league_id FROM player_use u2 WHERE u2.player_id = u.player_id ORDER BY u2.league_id LIMIT 1);--> statement-breakpoint
INSERT INTO "players" (id, league_id, full_name, email, phone, ntrp, created_at)
  SELECT sp.new_id, sp.league_id, p.full_name, p.email, p.phone, p.ntrp, p.created_at
  FROM player_split sp JOIN players p ON p.id = sp.old_id;--> statement-breakpoint
UPDATE roster_entries r SET player_id = sp.new_id FROM player_split sp, teams t, seasons s
  WHERE r.player_id = sp.old_id AND t.id = r.team_id AND s.id = t.season_id AND s.league_id = sp.league_id;--> statement-breakpoint
UPDATE line_players lp SET player_id = sp.new_id FROM player_split sp, lines l, team_matches tm, seasons s
  WHERE lp.player_id = sp.old_id AND l.id = lp.line_id AND tm.id = l.team_match_id AND s.id = tm.season_id AND s.league_id = sp.league_id;--> statement-breakpoint
UPDATE lineup_slots ls SET player_id = sp.new_id FROM player_split sp, team_matches tm, seasons s
  WHERE ls.player_id = sp.old_id AND tm.id = ls.team_match_id AND s.id = tm.season_id AND s.league_id = sp.league_id;--> statement-breakpoint
UPDATE "players" p SET league_id = (SELECT u.league_id FROM player_use u WHERE u.player_id = p.id ORDER BY u.league_id LIMIT 1)
  WHERE p.league_id IS NULL;--> statement-breakpoint
UPDATE "players" SET league_id = (SELECT id FROM leagues ORDER BY created_at LIMIT 1) WHERE league_id IS NULL;--> statement-breakpoint
ALTER TABLE "players" ALTER COLUMN "league_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "players_league_id_full_name_index" ON "players" USING btree ("league_id","full_name");
