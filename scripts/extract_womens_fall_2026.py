"""Build seed/womens-fall-2026.json from Serve Me a Cocktail's Fall 2026 Women's Night workbook.

    python3 -I scripts/extract_womens_fall_2026.py path/to/Serve_Me_a_Cocktail_STC_Fall_2026.xlsx

The workbook is one team's captain sheet, so this is a partial season (a test):
  - 8 teams and their captains (Full Schedule + Captain contact), numbered by the
    seeding list at the top of Full Schedule
  - the full regular schedule (weeks 1-10, cancelled slots skipped) plus the
    quarterfinal and semifinal pairings (the final's teams are TBD in the sheet)
  - Serve Me a Cocktail's roster with ratings, and its Yes/No/Maybe availability
  - court-by-court scores for the two matches Sheet7 records (week 2 and week 10),
    with the players named there added to their teams
Phone numbers and emails are left out on purpose.
"""
import datetime as dt
import json
import re
import sys

import openpyxl

TEAMS = ["Sets Pistols", "Hits Different", "Serve Me a Cocktail", "Court Jesters",
         "Snap Shots", "Smash Sisters", "Glamour Slammers", "Kick Ace"]
OURS = "Serve Me a Cocktail"
COURTS = [17, 18, 19, 16, 15, 14]  # court 1 (strongest) plays on #17 ... court 6 on #14


def team_of(cell: str) -> str:
    head = re.split(r"\s+-", str(cell))[0].strip().lower()
    for t in TEAMS:
        if t.lower() == head:
            return t
    raise ValueError(f"unknown team {cell!r}")


def hhmm(v) -> str:
    if isinstance(v, dt.time):
        return v.strftime("%H:%M")
    s = str(v).lower()
    if "7:15" in s:
        return "19:15"
    m = re.match(r"(\d+):(\d+)", s)
    h, mi = int(m.group(1)), int(m.group(2))
    return f"{h + 12 if h < 12 else h:02d}:{mi:02d}"


def main(path: str) -> None:
    wb = openpyxl.load_workbook(path, data_only=True)

    # Captains (title case; Kick Ace has one)
    captains: dict[str, list[tuple[str, float]]] = {}
    team = None
    for row in wb["Captain contact"].iter_rows(min_row=2, values_only=True):
        a, b = row[0], row[1]
        if a and b is None:
            team = next(t for t in TEAMS if t.lower() == str(a).strip().lower())
        elif a and team:
            captains.setdefault(team, []).append((str(a).strip().title(), float(b)))

    # Schedule
    sched, playoffs = [], []
    for row in wb["Full Schedule"].iter_rows(min_row=1, values_only=True):
        wk, date, time, hn, an, home, away = row[1:8]
        if not isinstance(date, dt.datetime) or home in (None, "#N/A"):
            continue
        if "TBD" in (home, away):
            continue  # the final's teams aren't set in the sheet
        item = {"time": hhmm(time), "date": date.date().isoformat(), "home": team_of(home), "away": team_of(away)}
        if "outside" in str(time).lower():
            item["note"] = "Outside courts"
        if isinstance(wk, str):
            # playoffs: Q1/Q2 quarterfinal nights, S1/S2 semifinals, F final
            rnd = {"Q": "quarterfinal", "S": "semifinal", "F": "final"}[wk[0]]
            playoffs.append({**item, "round": rnd})
        else:
            sched.append({**item, "week": int(wk)})
    # playoff nights continue the week count (Thanksgiving week has no matches)
    last = max(m["week"] for m in sched)
    for i, d in enumerate(sorted({m["date"] for m in playoffs})):
        for m in playoffs:
            if m["date"] == d:
                m["week"] = last + 1 + i
    week_of = {m["date"]: m["week"] for m in sched}
    # our playoff nights too (not the ones we sat out)
    week_of.update({m["date"]: m["week"] for m in playoffs if OURS in (m["home"], m["away"])})

    players: dict[str, dict] = {}

    def add(name, ntrp, team, sub=False):
        p = players.setdefault(name, {"name": name, "ntrp": ntrp, "team": team, "sub": sub})
        if p["ntrp"] is None:
            p["ntrp"] = ntrp

    # Our roster and availability
    ws = wb["Availability"]
    date_cols = {c.column: c.value.date().isoformat() for c in ws[7] if isinstance(c.value, dt.datetime)}
    availability = []
    for r in range(10, 60):
        name = ws.cell(r, 1).value
        rating = ws.cell(r, 2).value
        if not name or not isinstance(rating, (int, float)):
            continue
        name = re.sub(r"\s*\(captain\)", "", str(name), flags=re.I).strip()
        add(name, float(rating), OURS)
        for col, d in date_cols.items():
            v = str(ws.cell(r, col).value or "").strip().lower()
            wk = week_of.get(d)
            if not v or wk is None:
                continue
            status = "yes" if v == "yes" else "no" if v == "no" else "maybe"
            availability.append({"player": name, "week": wk, "status": status})

    for t, cs in captains.items():
        for name, ntrp in cs:
            add(name, ntrp, t)

    # Smash Sisters roster list beside the week 2 card (Sheet7 H38:I56)
    s7 = wb["Sheet7"]
    for r in range(38, 60):
        n, v = s7.cell(r, 8).value, s7.cell(r, 9).value
        if n and isinstance(v, (int, float)):
            add(str(n).strip(), float(v), "Smash Sisters")

    def pair(text, team):
        """'Kira Sorensen, Tina Garcia' or 'Dana Satterwhite 4.0 / Julie Bouscaren 3.5' -> players"""
        out = []
        for part in re.split(r"\s*[/,]\s*", str(text).strip()):
            sub = "(sub)" in part.lower()
            m = re.match(r"(.+?)\s*([0-9.]+)?\s*(\(sub\))?$", part.strip(), flags=re.I)
            written = m.group(1).strip()
            if written.lower() == "sub":
                continue  # unnamed sub
            fix = {"Melissa Clarke": "Melissa Clark", "Courtney Wiliams": "Courtney Williams", "Alice Forman": "Alice Foreman",
                   "Adrienne": "Adrienne Shanahan", "Annabelle": "Annabelle Burgett"}
            name = fix.get(written, written)
            ntrp = float(m.group(2)) if m.group(2) else None
            if name not in players:
                add(name, ntrp, None if sub else team, sub)
            out.append({"written": written, "player": name, "sub": sub})
        return out

    def num(v):
        return int(v) if isinstance(v, (int, float)) else 0

    results = []
    # Week 10, 11/10: Serve Me a Cocktail (home) v Hits Different, columns A-E, ours on the first row
    # Week 2, 9/15: Smash Sisters (home) v Serve Me a Cocktail, columns J-N, Smash on the first row
    for wk, col, first_is_home in ((10, 1, True), (2, 10, True)):
        m = next(x for x in sched if x["week"] == wk and OURS in (x["home"], x["away"]))
        r = 39
        line = 0
        while line < 6:
            court = s7.cell(r, col).value
            if isinstance(court, (int, float)) and int(court) in COURTS:
                line = COURTS.index(int(court)) + 1
                a, b = r, r + 1
                home_row, away_row = (a, b) if first_is_home else (b, a)
                home = pair(s7.cell(home_row, col + 1).value, m["home"])
                away = pair(s7.cell(away_row, col + 1).value, m["away"])
                h1, h2 = num(s7.cell(home_row, col + 2).value), num(s7.cell(home_row, col + 3).value)
                a1, a2 = num(s7.cell(away_row, col + 2).value), num(s7.cell(away_row, col + 3).value)
                hp = s7.cell(home_row, col + 4).value or 0
                ap = s7.cell(away_row, col + 4).value or 0
                results.append({
                    "week": wk, "time": m["time"], "line": line, "home": m["home"], "away": m["away"],
                    "homePlayers": home, "awayPlayers": away,
                    "set1": [h1, a1], "set2": [h2, a2], "tiebreak": None,
                    "writtenPoints": [float(hp), float(ap)],
                })
            r += 1

    seeds = {t: i + 1 for i, t in enumerate(TEAMS)}
    data = {
        "source": "Serve Me a Cocktail's Fall 2026 Women's Night captain workbook (partial season, for testing). Contact details removed.",
        "club": "Seattle Tennis Club",
        "league": {"name": "Women's Night", "slug": "womens-night", "lineCourts": COURTS, "lineWord": "court",
                   "startTimes": ["18:00", "19:15", "20:30"], "matchNight": "Tuesday"},
        "season": {"name": "Fall 2026", "startDate": sched[0]["date"], "regularWeeks": last},
        "teams": [{"number": seeds[t], "name": t, "captains": [n for n, _ in captains.get(t, [])]} for t in TEAMS],
        "players": sorted(players.values(), key=lambda p: p["name"]),
        "schedule": sched + playoffs,
        "results": results,
        "availability": availability,
    }
    with open("seed/womens-fall-2026.json", "w") as f:
        json.dump(data, f, indent=1)
    print(f"{len(data['teams'])} teams, {len(data['players'])} players, {len(data['schedule'])} matches, "
          f"{len(results)} courts with scores, {len(availability)} availability answers")


if __name__ == "__main__":
    main(sys.argv[1])
