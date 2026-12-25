"""Step 1 cleaning, part A: communities and property assessments.

Inputs (data/raw, pulled from data.calgary.ca on 2026-12-19):
  pramana_communities.csv               Community District Boundaries (surr-xmvs) + address-suffix counts
  pramana_hist_community_populations.csv  Civic census by community (jtpc-xgsh)
  pramana_census2021_by_community.csv   2021 federal census by community (f9wk-wej9)
  pramana_assess_values_wide_2017_2026.csv  assessed value per roll number, roll years 2017-2026
  pramana_assess_attrs_wide_2017_2026.csv   community, use code, land use district, year built per roll year
  pramana_statcan_wds_calgary_alberta.csv  StatCan CPI (18-10-0005, 18-10-0004) for the real-dollar deflator

Outputs (data/clean): see the bottom of this file.
"""
import numpy as np
import pandas as pd
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW, CLEAN = ROOT / "data/raw", ROOT / "data/clean"
CLEAN.mkdir(parents=True, exist_ok=True)
YEARS = list(range(2017, 2027))

# ---------------------------------------------------------------- communities
c = pd.read_csv(RAW / "pramana_communities.csv", dtype=str)
c = c.drop_duplicates("comm_code", keep="first").reset_index(drop=True)
for q in ["NE", "NW", "SE", "SW"]:
    c[f"addr_{q}"] = c[f"addr_{q}"].astype(int)
tot = c[[f"addr_{q}" for q in ["NE", "NW", "SE", "SW"]]].sum(axis=1)
c["quadrant"] = c[[f"addr_{q}" for q in ["NE", "NW", "SE", "SW"]]].idxmax(axis=1).str[-2:]
c.loc[tot == 0, "quadrant"] = ""
c["quadrant_share"] = (c[[f"addr_{q}" for q in ["NE", "NW", "SE", "SW"]]].max(axis=1) / tot.replace(0, np.nan)).round(3)

ESTABLISHED = {"INNER CITY", "1950s", "1960s/1970s", "1980s/1990s"}
NEW = {"2000s", "2010s", "2020s", "BUILDING OUT"}


def area_group(r):
    s, cl = r.comm_structure, r["class"]
    if s == "CENTRE CITY":
        return "Downtown + Beltline"
    if cl != "Residential":
        return "Non-residential"            # industrial, parks, residual sub-areas
    if s in ESTABLISHED:
        return "Established"
    if s in NEW:
        return "New"
    return "Residential - other"            # EMPLOYMENT/OTHER residential (Manchester, University District, U of C)


c["area_group"] = c.apply(area_group, axis=1)
# Pramana call (documented in the methods note): the three 'Residential - other' communities
#   MAN Manchester (old mixed industrial/residential, inner area)  -> Established
#   UND University District (built from ~2017)                     -> New
#   UOC University of Calgary (campus)                              -> excluded (institutional housing)
c.loc[c.comm_code == "MAN", "area_group"] = "Established"
c.loc[c.comm_code == "UND", "area_group"] = "New"
c.loc[c.comm_code == "UOC", "area_group"] = "Non-residential"
# Two City era labels ("2000s") contradict the build years: Abbeydale (median 1980), Monterey Park (1994). Moved 23 Dec 2026.
c.loc[c.comm_code.isin(["ABB", "MOR"]), "area_group"] = "Established"


def area9(r):
    if r.area_group == "Downtown + Beltline":
        return "Downtown + Beltline"
    if r.area_group in ("Established", "New") and r.quadrant:
        return f"{r.quadrant} {r.area_group.lower()}"
    return "Excluded"


c["area9"] = c.apply(area9, axis=1)
c["quadrant_flag"] = np.where((c.quadrant_share < 0.8) & (c.area9 != "Excluded"), "straddles quadrants", "")

# population and dwellings
h = pd.read_csv(RAW / "pramana_hist_community_populations.csv")
# NOTE: the City's historical population file carries wrong community codes for a few rows in 2019
# (e.g. OAKRIDGE coded OGD, PARKLAND coded PKD, TARADALE coded WBN), so it is joined on community NAME.
h19 = h[h.census_year == 2019][["name", "population", "occupied_dwellings"]].rename(
    columns={"population": "pop_2019_civic", "occupied_dwellings": "occ_dwellings_2019_civic"})
h19["name"] = h19.name.str.strip().str.upper()
c["_n"] = c.name.str.strip().str.upper()
c = c.merge(h19, left_on="_n", right_on="name", how="left", suffixes=("", "_h")).drop(columns=["_n", "name_h"])
cen = pd.read_csv(RAW / "pramana_census2021_by_community.csv", usecols=["community_code", "total_pop_household"])
cen = cen.rename(columns={"community_code": "comm_code", "total_pop_household": "pop_2021_census_household"})
c = c.merge(cen, on="comm_code", how="left")
dupes = c[c.comm_code.duplicated(keep=False)]
if len(dupes):
    print("duplicate community rows after population merge (kept first):", sorted(dupes.comm_code.unique()))
c = c.drop_duplicates("comm_code", keep="first").reset_index(drop=True)
c.to_csv(CLEAN / "communities.csv", index=False)

# ---------------------------------------------------------------- CPI (Calgary, all-items)
w = pd.read_csv(RAW / "pramana_statcan_wds_calgary_cpi.csv")
cg = w[w.dims == "Calgary, Alberta | All-items"]
ann = cg[cg.table == 18100005][["ref_period", "value"]]
ann = ann.assign(year=ann.ref_period.str[:4].astype(int)).groupby("year").value.first()
mon = cg[cg.table == 18100004][["ref_period", "value"]]
mon = mon.assign(year=mon.ref_period.str[:4].astype(int))
m26 = mon[mon.year == 2026]
cpi = ann.to_dict()
cpi[2026] = round(m26.value.mean(), 2)          # Jan-Nov 2026 average (latest available)
cpi_df = pd.DataFrame({"year": list(cpi), "cpi_calgary_all_items": list(cpi.values())}).sort_values("year")
cpi_df["note"] = np.where(cpi_df.year == 2026, f"average of {len(m26)} months (Jan-{m26.ref_period.max()[5:7]}) 2026", "annual average")
cpi_df.to_csv(CLEAN / "cpi_calgary.csv", index=False)

# Assessments are valued as of July 1 of the year BEFORE the roll year (roll 2026 = value on 2025-07-01).
# So roll year Y is deflated with CPI of year Y-1, and expressed in 2025 dollars (latest full year).
def to_real(value, roll_year, base=2025):
    if isinstance(roll_year, pd.Series):
        return value * cpi[base] / (roll_year - 1).map(cpi)
    return value * cpi[base] / cpi[roll_year - 1]

# ---------------------------------------------------------------- assessments
v = pd.read_csv(RAW / "pramana_assess_values_wide_2017_2026.csv", dtype={"roll_number": str}, na_values=["NA"])
a = pd.read_csv(RAW / "pramana_assess_attrs_wide_2017_2026.csv", dtype=str)
assert (v.roll_number.values == a.roll_number.values).all()
# FIX (23 Dec 2026): the current-year file pads roll numbers with leading zeros, the historical file does not.
# Strip them and merge the split rows (checked: no two rows ever hold a value for the same year).
_k = v.roll_number.str.lstrip("0")
_mask = v[[f"v{y}" for y in YEARS]].notna().groupby(_k).sum()
assert (_mask <= 1).all().all(), "roll number collision after stripping zeros"
v = v.assign(roll_number=_k).groupby("roll_number", sort=True).first().reset_index()
a = a.assign(roll_number=_k).groupby("roll_number", sort=True).first().reset_index()
assert (v.roll_number.values == a.roll_number.values).all()

TYPE = {
    # unit-level codes (one roll number = one home)
    "R110": "Detached", "R111": "Detached", "R800": "Detached",
    "RE0110": "Detached", "RE0111": "Detached",
    "R120": "Semi / duplex", "R121": "Semi / duplex", "RR01": "Semi / duplex",
    "RE0120": "Semi / duplex", "RE0121": "Semi / duplex",
    "R401": "Row / townhouse", "R402": "Row / townhouse", "R410": "Row / townhouse", "R420": "Row / townhouse",
    "RE0401": "Row / townhouse", "RE0410": "Row / townhouse", "MR0801": "Row / townhouse", "MR0802": "Row / townhouse",
    "R201": "Condo apartment", "R301": "Condo apartment", "RE0201": "Condo apartment", "RE0301": "Condo apartment",
    "R202": "Rental apartment (unit)", "R302": "Rental apartment (unit)", "RE0210": "Rental apartment (unit)",
    "RE0310": "Rental apartment (unit)",
    # building-level codes (one roll number = a whole rental building) - kept but flagged
    "R510": "Rental building", "R520": "Rental building", "R610": "Rental building", "R620": "Rental building",
    "R710": "Rental building", "R810": "Rental building", "R820": "Rental building", "R830": "Rental building",
    "R913": "Rental building", "R912": "Rental building",
    "MR0201": "Rental building", "MR0202": "Rental building", "MR0203": "Rental building", "MR0301": "Rental building",
    "MR0302": "Rental building", "MR0303": "Rental building", "MR0304": "Rental building", "MR0401": "Rental building",
    "MR0402": "Rental building", "MR0403": "Rental building", "MR0220": "Rental building", "MR0221": "Rental building",
    "MR0222": "Rental building", "MR0701": "Rental building", "MR0901": "Rental building",
}
use_cols = [f"use{y}" for y in YEARS]
mapped = a[use_cols].apply(lambda s: s.map(TYPE))
coded = a[use_cols].notna()
# a parcel's type: latest year with a mapped code; if it carries only unmapped codes (parking, storage,
# vacant land, institutional...) it is 'Other / not housing'; with no code in any year it is 'Unknown'.
latest_mapped = mapped.ffill(axis=1).iloc[:, -1]
latest_mapped_year = mapped.notna().iloc[:, ::-1].idxmax(axis=1).where(mapped.notna().any(axis=1)).str[3:]
a["type"] = latest_mapped
a.loc[a.type.isna() & coded.any(axis=1), "type"] = "Other / not housing"
a.loc[a.type.isna(), "type"] = "Unknown"
a["type_from_year"] = latest_mapped_year
a["latest_use_code"] = a[use_cols].ffill(axis=1).iloc[:, -1]
# a type change across years (e.g. a detached lot redeveloped into rowhouses) is tracked separately
a["n_distinct_types"] = mapped.nunique(axis=1)

comm_cols = [f"comm{y}" for y in YEARS]
a["comm_code"] = a[comm_cols].ffill(axis=1).iloc[:, -1]
built_cols = [f"built{y}" for y in YEARS]
a["year_built"] = pd.to_numeric(a[built_cols].ffill(axis=1).iloc[:, -1], errors="coerce")

panel = pd.concat([a[["roll_number", "comm_code", "type", "type_from_year", "latest_use_code", "n_distinct_types",
                      "year_built"]],
                   v[[f"v{y}" for y in YEARS]],
                   a[comm_cols + use_cols + [f"lud{y}" for y in YEARS]]], axis=1)
panel.to_csv(CLEAN / "assessment_parcel_panel_2017_2026.csv.gz", index=False, compression="gzip")

# long format, one row per parcel-year that exists
rows = []
for y in YEARS:
    d = pd.DataFrame({"roll_number": a.roll_number, "year": y, "comm_code": a[f"comm{y}"],
                      "type": a["type"], "use_code": a[f"use{y}"], "lud": a[f"lud{y}"], "value": v[f"v{y}"]})
    rows.append(d[d.value.notna()])
long = pd.concat(rows)
long["value_real_2025"] = to_real(long.value, long.year)
long = long.merge(c[["comm_code", "area9", "area_group", "quadrant"]], on="comm_code", how="left")
long["area9"] = long.area9.fillna("Excluded")

HOUSING = ["Detached", "Semi / duplex", "Row / townhouse", "Condo apartment", "Rental apartment (unit)"]


def summarise(g):
    x = g.value
    return pd.Series({"n": len(x), "median_value": x.median(), "p25_value": x.quantile(.25),
                      "p75_value": x.quantile(.75), "mean_value": x.mean(),
                      "median_value_real_2025": g.value_real_2025.median()})


hs = long[long.type.isin(HOUSING) & (long.value > 0)]
by_comm = hs.groupby(["year", "comm_code", "type"]).apply(summarise, include_groups=False).reset_index()
by_area = hs.groupby(["year", "area9", "type"]).apply(summarise, include_groups=False).reset_index()
by_city = hs.groupby(["year", "type"]).apply(summarise, include_groups=False).reset_index()
by_comm.to_csv(CLEAN / "assess_by_community_type_year.csv", index=False)
by_area.to_csv(CLEAN / "assess_by_area9_type_year.csv", index=False)
by_city.to_csv(CLEAN / "assess_citywide_type_year.csv", index=False)

# stock counts (homes on the roll) by area/type/year, all housing types incl. rental buildings (as parcels)
stock = long[long.type.isin(HOUSING + ["Rental building"])].groupby(["year", "area9", "comm_code", "type"]).size()
stock.rename("parcels").reset_index().to_csv(CLEAN / "assess_stock_by_community_type_year.csv", index=False)

# ---------------------------------------------------------------- same-home price change
# Median of each home's own change, for homes on the roll in both years with the same type.
# This removes the 'new homes are bigger/pricier' composition effect from the medians.
pairs = [(2019, 2026), (2019, 2024), (2024, 2026), (2023, 2026), (2025, 2026)]
out = []
base = a[["roll_number", "comm_code", "type"]].merge(c[["comm_code", "area9"]], on="comm_code", how="left")
base["area9"] = base.area9.fillna("Excluded")
for y0, y1 in pairs:
    ok = v[f"v{y0}"].gt(0) & v[f"v{y1}"].gt(0) & a[f"comm{y0}"].eq(a[f"comm{y1}"])
    ok = ok.to_numpy()
    d = base[ok].copy()
    d["chg_nominal"] = v.loc[ok, f"v{y1}"] / v.loc[ok, f"v{y0}"] - 1
    d["chg_real"] = (to_real(v.loc[ok, f"v{y1}"], y1) / to_real(v.loc[ok, f"v{y0}"], y0)) - 1
    d = d[d.type.isin(HOUSING)]
    for level, keys in [("community", ["comm_code", "type"]), ("area9", ["area9", "type"]), ("city", ["type"])]:
        g = d.groupby(keys).agg(n_homes=("chg_real", "size"), median_chg_nominal=("chg_nominal", "median"),
                                median_chg_real=("chg_real", "median")).reset_index()
        g.insert(0, "level", level)
        g.insert(1, "from_roll_year", y0)
        g.insert(2, "to_roll_year", y1)
        out.append(g)
pd.concat(out).to_csv(CLEAN / "assess_same_home_change.csv", index=False)

# ---------------------------------------------------------------- zoning (land use district) by community and year
def lud_group(s):
    if pd.isna(s):
        return "Missing"
    s = str(s).split(";")[0].strip()
    for pre, g in [("R-C1", "R-C1 (single detached)"), ("R-1", "R-C1 (single detached)"), ("R-C2", "R-C2 (semi/duplex)"),
                   ("R-2", "R-C2 (semi/duplex)"), ("R-CG", "R-CG (rowhouse infill)"), ("H-GO", "H-GO (housing grade-oriented)"),
                   ("R-G", "R-G (low density mixed)"), ("M-", "Multi-residential"), ("DC", "Direct control"),
                   ("MU-", "Mixed use"), ("CC-", "Centre city"), ("C-", "Commercial"), ("I-", "Industrial")]:
        if s.startswith(pre):
            return g
    return "Other"


res = long[long.type.isin(HOUSING + ["Rental building", "Unknown"])].copy()
res["lud_group"] = res.lud.map(lud_group)
z = res.groupby(["year", "comm_code", "area9", "lud_group"]).size().rename("parcels").reset_index()
z.to_csv(CLEAN / "zoning_parcels_by_community_year.csv", index=False)
lud_detail = res.groupby(["year", "lud"]).size().rename("parcels").reset_index()
lud_detail.to_csv(CLEAN / "zoning_district_detail_by_year.csv", index=False)

print("communities", len(c), c.area9.value_counts().to_dict())
print("parcels", len(a), a.type.value_counts().to_dict())
