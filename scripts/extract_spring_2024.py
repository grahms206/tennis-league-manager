"""
Turn the Spring 2024 league spreadsheet into seed/spring-2024.json.

Usage: python3 -I scripts/extract_spring_2024.py "<path to BRAD...SeasonSpreadsheet.xlsx>" seed/spring-2024.json

Contact details (emails, phones) are deliberately left out so the seed file
can live in the repository.
"""
import sys, json, re, difflib, datetime
import openpyxl

SUFFIXES = {"JR": "Jr", "SR": "Sr", "IV": "IV", "III": "III", "II": "II"}

def tidy(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    suffix = [SUFFIXES[p.upper()] for p in parts if p.upper() in SUFFIXES]
    parts = [p for p in parts if p.upper() not in SUFFIXES]
    if len(parts) > 1 and parts[0].upper() == "W" and parts[1].upper() == "T":
        parts = ["WT"] + parts[2:]
    def cap(w):
        if w.upper() in ("WT",):
            return w.upper()
        w = w.lower()
        w = "-".join(x[:1].upper() + x[1:] for x in w.split("-"))
        w = re.sub(r"^Mc(\w)", lambda m: "Mc" + m.group(1).upper(), w)
        w = re.sub(r"^O'(\w)", lambda m: "O'" + m.group(1).upper(), w)
        return w
    out = " ".join(cap(p) for p in parts)
    if out.lower().startswith("mark de vere white"):
        out = "Mark de Vere White"
    if suffix:
        out += " " + " ".join(suffix)
    return out

def key(s): return re.sub(r"[^a-z ]", "", s.lower()).split()

def main(src, dst):
    wb = openpyxl.load_workbook(src, data_only=True)

    teams = []
    for r in wb["Teams"].iter_rows(min_row=3, values_only=True):
        if isinstance(r[1], int) and r[3]:
            teams.append({"number": r[1], "name": r[3], "captains": [tidy(r[4]), tidy(r[5])]})
    tname = {t["number"]: t["name"] for t in teams}

    players = {}  # display name -> {ntrp, team}
    def add_player(name, ntrp=None, team=None, sub=False):
        n = tidy(name)
        p = players.setdefault(n, {"name": n, "ntrp": None, "team": None, "sub": False})
        if ntrp is not None and p["ntrp"] is None: p["ntrp"] = float(ntrp)
        if team is not None and p["team"] is None: p["team"] = team
        if sub: p["sub"] = True
        return n

    for r in wb["Players"].iter_rows(min_row=3, values_only=True):
        if r[2]: add_player(r[2], r[3], r[1])
    for r in wb["Captains"].iter_rows(min_row=3, values_only=True):
        if r[1] and r[5]: add_player(r[1], r[4], r[5])
    for r in wb["Subs"].iter_rows(min_row=3, values_only=True):
        if r[1] and r[1] != "Name": add_player(r[1], r[4], None, sub=True)

    # Schedule: list of (week, time, home, visitor)
    weeks_row = None
    sched = []
    ws = wb["16 Week Schedule"]
    for r in ws.iter_rows(values_only=True):
        if r[0] == "Team Number": weeks_row = r
        if isinstance(r[1], int) and r[2] in ("6p", "7:15p", "8:30p") and isinstance(r[3], int):
            sched.append({"week": r[1], "time": {"6p": "18:00", "7:15p": "19:15", "8:30p": "20:30"}[r[2]],
                          "home": tname[r[3]], "away": tname[r[4]]})
    dates = [d.date().isoformat() for d in weeks_row[2:18]]
    for m in sched: m["date"] = dates[m["week"] - 1]

    roster_by_team = {}
    for p in players.values():
        if p["team"]: roster_by_team.setdefault(tname[p["team"]], []).append(p["name"])

    resolutions = {}
    def resolve(written, team):
        w = written.strip()
        kw = key(w)
        roster = roster_by_team.get(team, [])
        everyone = list(players)
        def first_last(n):
            k = [x for x in key(n) if x not in ("jr", "sr", "iv")]
            return k[0], k[-1]
        # 1. first + last within team, then anywhere
        if len(kw) >= 2:
            for pool in (roster, everyone):
                hits = [n for n in pool if first_last(n) == (kw[0], kw[-1])]
                if len(hits) == 1: return hits[0], "exact"
        # 2. initial + last ("J. Barnes")
        if len(kw) == 2 and len(kw[0]) == 1:
            for pool in (roster, everyone):
                hits = [n for n in pool if first_last(n)[0].startswith(kw[0]) and difflib.SequenceMatcher(None, first_last(n)[1], kw[1]).ratio() >= 0.8]
                if len(hits) == 1: return hits[0], "initial"
        # 3. last name only, or a prefix of it ("Young", "Kos", "Od")
        if len(kw) == 1:
            hits = [n for n in roster if first_last(n)[1] == kw[0]]
            if not hits: hits = [n for n in roster if first_last(n)[1].startswith(kw[0])]
            if not hits: hits = [n for n in roster if first_last(n)[0] == kw[0]]
            if not hits: hits = [n for n in everyone if len(key(n)) > 1 and first_last(n)[1] == kw[0]]
            if len(hits) == 1: return hits[0], "last-name"
        # 4. fuzzy within team, then anywhere
        for pool, cut in ((roster, 0.8), (everyone, 0.86)):
            m = difflib.get_close_matches(" ".join(kw), [" ".join(key(n)) for n in pool], n=1, cutoff=cut)
            if m:
                return next(n for n in pool if " ".join(key(n)) == m[0]), "fuzzy"
        return None, "new"

    results = []
    for r in wb["Scores"].iter_rows(min_row=11, values_only=True):
        week = r[1]
        if not isinstance(week, int) or not r[5]:
            continue  # week 1 holds placeholder scores with no players; later weeks are empty
        home, away = r[4], r[7]
        names = {}
        for side, team, cols in (("home", home, (5, 6)), ("away", away, (8, 9))):
            names[side] = []
            for c in cols:
                written = str(r[c]).strip()
                hit, how = resolve(written, team)
                if hit is None:
                    hit = add_player(written, None, None, sub=True)
                    how = "new"
                resolutions[(written, team)] = (hit, how)
                names[side].append({"written": written, "player": hit,
                                    "sub": hit not in roster_by_team.get(team, [])})
        n = lambda v: None if v is None else int(v)
        tb = [n(r[14]), n(r[15])] if (r[14] or r[15]) else None
        results.append({
            "week": week, "time": {"6p": "18:00", "7:15p": "19:15", "8:30p": "20:30"}[r[2]],
            "line": r[3], "home": home, "away": away,
            "homePlayers": names["home"], "awayPlayers": names["away"],
            "set1": [n(r[10]), n(r[11])], "set2": [n(r[12]), n(r[13])], "tiebreak": tb,
            "writtenPoints": [float(r[16]), float(r[17])],
        })

    out = {
        "source": "Spring 2024 Men's Night season spreadsheet (league-wide). Contact details removed.",
        "club": "Seattle Tennis Club",
        "league": {"name": "Team Men's Night", "slug": "mens-night", "lineCourts": [17, 18, 19, 14, 15, 16],
                    "lineWord": "set", "startTimes": ["18:00", "19:15", "20:30"]},
        "season": {"name": "Spring 2024", "startDate": dates[0], "regularWeeks": 16},
        "teams": teams,
        "players": sorted(players.values(), key=lambda p: p["name"]),
        "schedule": sched,
        "results": results,
    }
    json.dump(out, open(dst, "w"), indent=1)
    print(f"{len(teams)} teams, {len(players)} players, {len(sched)} matches, {len(results)} result lines")
    for (w, t), (hit, how) in sorted(resolutions.items(), key=lambda x: x[1][1]):
        if how != "exact": print(f"  {how:10} {t:30} {w!r:24} -> {hit}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
