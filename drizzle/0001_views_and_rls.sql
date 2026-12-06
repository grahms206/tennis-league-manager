-- One row per player per line, from that player's side. Every analytics
-- question (partners, opponents, courts, games, sets) is a filter on this view.
-- Only confirmed results count.
CREATE VIEW line_facts AS
WITH l AS (
  SELECT
    ln.*,
    tm.season_id, tm.week, tm.round, tm.match_date, tm.start_time,
    tm.home_team_id, tm.away_team_id,
    (CASE WHEN ln.set1_home > ln.set1_away THEN 1 ELSE 0 END
     + CASE WHEN NOT ln.set2_unfinished AND ln.set2_home > ln.set2_away THEN 1 ELSE 0 END
     + CASE WHEN NOT ln.tb_unfinished AND ln.tb_home > ln.tb_away THEN 1 ELSE 0 END) AS sets_home,
    (CASE WHEN ln.set1_away > ln.set1_home THEN 1 ELSE 0 END
     + CASE WHEN NOT ln.set2_unfinished AND ln.set2_away > ln.set2_home THEN 1 ELSE 0 END
     + CASE WHEN NOT ln.tb_unfinished AND ln.tb_away > ln.tb_home THEN 1 ELSE 0 END) AS sets_away,
    coalesce(ln.set1_home, 0) + coalesce(ln.set2_home, 0) AS games_home,
    coalesce(ln.set1_away, 0) + coalesce(ln.set2_away, 0) AS games_away
  FROM lines ln
  JOIN team_matches tm ON tm.id = ln.team_match_id
  WHERE tm.status = 'confirmed'
)
SELECT
  l.id AS line_id,
  l.team_match_id,
  l.season_id,
  s.name AS season_name,
  lg.id AS league_id,
  lg.name AS league_name,
  l.week,
  l.round,
  l.match_date,
  l.start_time,
  l.line_no,
  l.court,
  lp.player_id,
  p.full_name AS player_name,
  lp.side,
  lp.is_sub,
  t.id AS team_id,
  t.name AS team_name,
  pp.player_id AS partner_id,
  pq.full_name AS partner_name,
  o1.player_id AS opp1_id,
  op1.full_name AS opp1_name,
  o2.player_id AS opp2_id,
  op2.full_name AS opp2_name,
  ot.id AS opponent_team_id,
  ot.name AS opponent_team_name,
  CASE WHEN lp.side = 'home' THEN l.home_points ELSE l.away_points END AS points_for,
  CASE WHEN lp.side = 'home' THEN l.away_points ELSE l.home_points END AS points_against,
  CASE WHEN lp.side = 'home' THEN l.sets_home ELSE l.sets_away END AS sets_won,
  CASE WHEN lp.side = 'home' THEN l.sets_away ELSE l.sets_home END AS sets_lost,
  CASE WHEN lp.side = 'home' THEN l.games_home ELSE l.games_away END AS games_won,
  CASE WHEN lp.side = 'home' THEN l.games_away ELSE l.games_home END AS games_lost,
  (l.tb_home IS NOT NULL) AS tiebreak_played,
  (l.forfeit_by IS NOT NULL) AS forfeit,
  CASE
    WHEN (CASE WHEN lp.side = 'home' THEN l.home_points - l.away_points ELSE l.away_points - l.home_points END) > 0 THEN 'W'
    WHEN (CASE WHEN lp.side = 'home' THEN l.home_points - l.away_points ELSE l.away_points - l.home_points END) < 0 THEN 'L'
    ELSE 'T'
  END AS result
FROM l
JOIN seasons s ON s.id = l.season_id
JOIN leagues lg ON lg.id = s.league_id
JOIN line_players lp ON lp.line_id = l.id
JOIN players p ON p.id = lp.player_id
JOIN teams t ON t.id = CASE WHEN lp.side = 'home' THEN l.home_team_id ELSE l.away_team_id END
JOIN teams ot ON ot.id = CASE WHEN lp.side = 'home' THEN l.away_team_id ELSE l.home_team_id END
LEFT JOIN line_players pp ON pp.line_id = l.id AND pp.side = lp.side AND pp.position <> lp.position
LEFT JOIN players pq ON pq.id = pp.player_id
LEFT JOIN line_players o1 ON o1.line_id = l.id AND o1.side <> lp.side AND o1.position = 1
LEFT JOIN players op1 ON op1.id = o1.player_id
LEFT JOIN line_players o2 ON o2.line_id = l.id AND o2.side <> lp.side AND o2.position = 2
LEFT JOIN players op2 ON op2.id = o2.player_id;
--> statement-breakpoint
ALTER VIEW line_facts SET (security_invoker = true);
--> statement-breakpoint
-- The app reads and writes through its own server over a direct database
-- connection. Row level security with no policies stops the public Supabase
-- data API from reading any table.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;
