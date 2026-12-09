"""Study 01 (was 02) — rebuild the StatCan evidence files from the official API.

Usage:  python pull_statcan.py            (Python 3.9+, no extra packages)
Writes: statcan_lfs_pop.csv, statcan_business_counts.csv (Census 2021 file: see data-quality.md)

Every number comes straight from the Statistics Canada Web Data Service (WDS):
https://www.statcan.gc.ca/en/developers/wds
Member IDs are pinned, and each one is checked against its expected name, so a
StatCan table change makes the script stop instead of silently pulling the wrong series.
"""
import csv, json, re, urllib.request

WDS = "https://www150.statcan.gc.ca/t1/wds/rest/"
YEARS = range(2019, 2026)


def wds(endpoint, body):
    req = urllib.request.Request(WDS + endpoint, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def members(pid):
    o = wds("getCubeMetadata", [{"productId": pid}])[0]["object"]
    return [{m["memberId"]: m for m in d["member"]} for d in o["dimension"]]


def check(dim, mid, pattern):
    name = dim[mid]["memberNameEn"]
    if not re.search(pattern, name):
        raise SystemExit(f"Member {mid} is '{name}', expected /{pattern}/ — table changed, update IDs.")


def coord(*ids):
    ids = list(ids) + [0] * (10 - len(ids))
    return ".".join(map(str, ids))


def series(pid, coords):
    """coords: {key: coordinate}. Returns {key: {refPer: (value, statusCode)}}, matched by coordinate."""
    body = [{"productId": pid, "coordinate": c, "latestN": 30} for c in coords.values()]
    back = {c: k for k, c in coords.items()}
    out = {}
    for x in wds("getDataFromCubePidCoordAndLatestNPeriods", body):
        if x["status"] != "SUCCESS":
            raise SystemExit(f"WDS error for {pid}: {x}")
        k = back[x["object"]["coordinate"]]
        out[k] = {p["refPer"]: (p["value"], p.get("statusCode")) for p in x["object"]["vectorDataPoint"]}
    return out


CITIES = ["Canada", "Toronto", "Montreal", "Vancouver", "Calgary", "Edmonton",
          "Ottawa-Gatineau", "Kitchener-Cambridge-Waterloo"]
NAME = {"Canada": r"^Canada$", "Toronto": r"^Toronto", "Montreal": r"^Montr.al",
        "Vancouver": r"^Vancouver", "Calgary": r"^Calgary", "Edmonton": r"^Edmonton",
        "Ottawa-Gatineau": r"^Ottawa ?- ?Gatineau(?!.*part)", "Kitchener-Cambridge-Waterloo": r"^Kitchener"}


def lfs_pop():
    rows = []
    # Population, July 1, 2021 CMA boundaries
    P = 17100148
    geo = {"Canada": 1, "Toronto": 22, "Montreal": 14, "Vancouver": 44, "Calgary": 37,
           "Edmonton": 39, "Ottawa-Gatineau": 15, "Kitchener-Cambridge-Waterloo": 25}
    d = members(P)
    for c, m in geo.items():
        check(d[0], m, NAME[c])
    check(d[1], 1, r"^Total"); check(d[2], 1, r"^All ages")
    pop = series(P, {c: coord(m, 1, 1) for c, m in geo.items()})
    # LFS employment by occupation (NOC 2021), annual, thousands
    occ = {"total_employment": "Total", "noc212_applied_sci_ex_eng": "applied sciences \\(except engineering\\)",
           "noc213_engineering": "^Professional occupations in engineering",
           "noc22_technical_natapplsci": "^Technical occupations related to natural"}
    L, LC = 14100468, 14100416
    lg = {"Toronto": 19, "Montreal": 11, "Vancouver": 41, "Calgary": 34, "Edmonton": 36,
          "Ottawa-Gatineau": 12, "Kitchener-Cambridge-Waterloo": 22}
    lo = dict(zip(occ, [1, 35, 36, 37]))
    d = members(L)
    for c, m in lg.items():
        check(d[0], m, NAME[c])
    for k, m in lo.items():
        check(d[1], m, occ[k])
    lfs = series(L, {(c, k): coord(g, o, 1) for c, g in lg.items() for k, o in lo.items()})
    co = dict(zip(occ, [1, 17, 18, 19]))
    d = members(LC)
    check(d[0], 1, r"^Canada$"); check(d[1], 2, r"^Employment$"); check(d[3], 1, r"^Total")
    for k, m in co.items():
        check(d[2], m, occ[k].replace("^Total", "Total"))
    lfs.update(series(LC, {("Canada", k): coord(1, 2, o, 1) for k, o in co.items()}))

    for c in CITIES:
        for y in YEARS:
            ref = f"{y}-07-01" if f"{y}-07-01" in pop[c] else f"{y}-01-01"
            v, s = pop[c][ref]
            rows.append([c, y, "population", v, "persons", "Statistics Canada", "17-10-0148-01", "evidence", 5, s or ""])
            for k in occ:
                v, s = lfs[(c, k)][f"{y}-01-01"]
                rows.append([c, y, k, v, "thousands", "Statistics Canada LFS",
                             "14-10-0416-01" if c == "Canada" else "14-10-0468-01", "evidence", 4, s or ""])
    write("statcan_lfs_pop.csv", rows)


BC = {"2020-12": 33100306, "2021-12": 33100495, "2022-12": 33100663,
      "2023-12": 33100808, "2024-12": 33100766, "2025-12": 33101097}
CMA = {"535": "Toronto", "462": "Montreal", "933": "Vancouver", "825": "Calgary",
       "835": "Edmonton", "505": "Ottawa-Gatineau", "541": "Kitchener-Cambridge-Waterloo"}
NAICS = {"total": "businesses_with_employees_total", "5112": "naics_5112_5132_software_publishers",
         "5132": "naics_5112_5132_software_publishers", "5182": "naics_5182_hosting_data_processing",
         "5415": "naics_5415_computer_systems_design"}


def business_counts():
    rows = []
    for per, pid in BC.items():
        d = members(pid)
        geo = {mid: CMA[m["classificationCode"]] for mid, m in d[0].items()
               if m.get("parentMemberId") is None and m.get("classificationCode") in CMA}
        nai = {mid: m["classificationCode"] for mid, m in d[2].items() if m.get("classificationCode") in NAICS}
        check(d[1], 1, r"^Total, with employees"); check(d[2], 1, r"^Total, all industries")
        nai[1] = "total"
        if len(geo) != 7 or len({NAICS[v] for v in nai.values()}) != 4:
            raise SystemExit(f"{per}: found {len(geo)} CMAs / NAICS {sorted(nai.values())} — check table {pid}")
        tid = f"{str(pid)[:2]}-{str(pid)[2:4]}-{str(pid)[4:8]}-01"
        data = series(pid, {(g, n): coord(gm, 1, nm) for gm, g in geo.items() for nm, n in nai.items()})
        for (g, n), pts in data.items():
            (v, s), = pts.values()
            rows.append([g, per, NAICS[n], v, "businesses with employees",
                         "Statistics Canada, Canadian Business Counts", tid, "evidence", 3, s or ""])
    rows.sort(key=lambda r: (r[0], r[1], r[2]))
    write("statcan_business_counts.csv", rows)


def write(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["geo", "year" if "lfs" in path else "period", "metric", "value", "unit",
                    "source", "table", "role", "rating", "status_code"])
        w.writerows(rows)
    print(f"wrote {path}: {len(rows)} rows")


if __name__ == "__main__":
    lfs_pop()
    business_counts()
