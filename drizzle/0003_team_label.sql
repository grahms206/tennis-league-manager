-- Team name as shown in lists: captains' last names in parentheses, e.g. "Serve Me a Cocktail (Batteiger/Kueber)".
-- Left plain when the team has no captain or the name already contains every captain's last name
-- (e.g. "Eric Hagen & Mark Symington"). Suffixes like Jr/Sr/III are skipped, and
-- particles are kept with the last name ("La Cava", "van der Berg").
CREATE OR REPLACE FUNCTION team_label(tid uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  WITH t AS (SELECT name FROM teams WHERE id = tid),
  c AS (
    SELECT DISTINCT substring(
             regexp_replace(trim(p.full_name), ',?\s+(jr|sr|ii|iii|iv)\.?$', '', 'i')
             FROM '(?i)\m((?:(?:la|le|de|del|della|van|von|der|da|di|du)\s+)*\S+)$') AS last
    FROM roster_entries r JOIN players p ON p.id = r.player_id
    WHERE r.team_id = tid AND r.is_captain
  )
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM c WHERE position(lower(c.last) IN lower(t.name)) = 0) THEN t.name
    ELSE t.name || ' (' || (SELECT string_agg(c.last, '/' ORDER BY c.last) FROM c) || ')'
  END
  FROM t
$$;
