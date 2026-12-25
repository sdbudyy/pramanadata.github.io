"""Step 2: the supply vs demand grid.

For every area (9) x home type, two numbers:
  S  supply growth (%)  = homes on the assessment roll in 2026 / homes on the roll in 2019 - 1
                          (roll 2019 = stock at end of 2018, roll 2026 = stock at end of 2025: 7 years)
  P  real price change (%) = median change of the SAME homes' assessed value, roll 2019 -> 2026
                          (values as of July 2018 -> July 2025), after Calgary inflation
Rental apartments use CMHC instead (by CMHC zone, Oct 2020 -> Oct 2026):
  S  = growth in purpose-built rental units (universe), P = change in average rent after inflation.

Benchmark for high supply: City of Calgary population growth over the same window
  (July 2018 -> July 2025 = +23.4%; for rentals July 2020 -> July 2025 = +19.4%).
Price 'up' / 'down' if the real change is beyond +/-5% (smaller moves are treated as flat:
assessments carry their own error of a few percent).
"""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN, OUT = ROOT / "data/clean", ROOT / "data/step2"
OUT.mkdir(exist_ok=True)
BAND = 5.0

pop = pd.read_csv(ROOT / "data/raw/statcan_17100155_calgary_city_population.csv").set_index("year").population_july1
POP_OWN = (pop[2025] / pop[2018] - 1) * 100      # matches roll 2019 -> 2026 valuation dates
POP_RENT = (pop[2025] / pop[2020] - 1) * 100     # closest match to Oct 2020 -> Oct 2026
cpi = pd.read_csv(CLEAN / "cpi_calgary.csv").set_index("year").cpi_calgary_all_items

AREAS = ["NE established", "NE new", "NW established", "NW new", "SE established", "SE new",
         "SW established", "SW new", "Downtown + Beltline"]
OWN_TYPES = ["Detached", "Semi / duplex", "Row / townhouse", "Condo apartment"]


def verdict(s, p, bench):
    if pd.isna(s) or pd.isna(p):
        return "Not enough data"
    hi = s >= bench
    if p > BAND:
        return "Demand outran a lot of building" if hi else "Shortage"
    if p < -BAND:
        return "Supply is working" if hi else "Weak demand"
    return "Balanced (supply kept pace)" if hi else "Flat (little building, little price change)"


# ---------------------------------------------------------------- ownership types
# FIX (audit): a roll number that was an empty lot in 2019 inherits its later home type, so it used to be
# counted as a 2019 home. Homes whose year built is 2019 or later are now left out of the 2019 stock, and
# the same-home price change uses only homes built by 2017 (complete at the July 2018 valuation).
_c = pd.read_csv(CLEAN / "communities.csv", dtype=str)[["comm_code", "area9"]]
_p = pd.read_csv(CLEAN / "assessment_parcel_panel_2017_2026.csv.gz", dtype=str, usecols=["comm_code", "type", "year_built",
     "v2019", "v2023", "v2026", "comm2019", "comm2023", "comm2026"])
for _k in ["year_built", "v2019", "v2023", "v2026"]:
    _p[_k] = pd.to_numeric(_p[_k], errors="coerce")
_p = _p.merge(_c, on="comm_code", how="left")
_p["area9"] = _p.area9.fillna("Excluded")
_p = _p[_p.type.isin(OWN_TYPES) & _p.area9.ne("Excluded")]
_a = _p[(_p.v2019 > 0) & ~((_p.year_built >= 2019) & _p.area9.str.endswith(" new"))]  # rebuilds in older areas already were homes
_a = _a.assign(year=2019)
_b = _p[_p.v2026 > 0].assign(year=2026)
stock = pd.concat([_a, _b]).groupby(["area9", "type", "year"]).size().rename("parcels").reset_index()
st = stock.set_index(["area9", "type", "year"]).parcels.unstack()


def _chg(y0, cpi0, built_max):
    m = (_p[f"v{y0}"] > 0) & (_p.v2026 > 0) & (_p[f"comm{y0}"] == _p.comm2026) & (_p.year_built <= built_max)
    d = _p[m].copy()
    d["nom"] = d.v2026 / d[f"v{y0}"] - 1
    d["real"] = (1 + d.nom) / (cpi[2025] / cpi0) - 1
    f = dict(n_homes=("nom", "size"), median_chg_nominal=("nom", "median"), median_chg_real=("real", "median"))
    return (d.groupby(["area9", "type"]).agg(**f).reset_index(), d.groupby("type").agg(**f))


full, _cf = _chg(2019, cpi[2018], 2017)
recent, _cr = _chg(2023, cpi[2022], 2021)

rows = []
for a in AREAS:
    for t in OWN_TYPES:
        s0 = st.loc[(a, t), 2019] if (a, t) in st.index else np.nan
        s1 = st.loc[(a, t), 2026] if (a, t) in st.index else np.nan
        f = full[(full.area9 == a) & (full.type == t)]
        r = recent[(recent.area9 == a) & (recent.type == t)]
        S = (s1 / s0 - 1) * 100 if s0 and s0 > 0 else np.nan
        P = f.median_chg_real.iloc[0] * 100 if len(f) else np.nan
        n = int(f.n_homes.iloc[0]) if len(f) else 0
        small = (s0 if not pd.isna(s0) else 0) < 300 or n < 200
        rows.append({"area": a, "type": t, "homes_2019": s0, "homes_2026": s1, "added": s1 - s0,
                     "S_supply_growth_pct": S, "P_real_price_change_pct": P,
                     "P_nominal_price_change_pct": f.median_chg_nominal.iloc[0] * 100 if len(f) else np.nan,
                     "P_recent_2023_2026_real_pct": r.median_chg_real.iloc[0] * 100 if len(r) else np.nan,
                     "same_homes_compared": n, "benchmark_pct": POP_OWN,
                     "verdict": "Too few homes to judge" if small else verdict(S, P, POP_OWN)})
own = pd.DataFrame(rows)

# city-wide row per type
city_rows = []
cs = stock[stock.year.isin([2019, 2026]) & stock.area9.ne("Excluded")].groupby(["type", "year"]).parcels.sum().unstack()
cf, cr = _cf, _cr
for t in OWN_TYPES:
    S = (cs.loc[t, 2026] / cs.loc[t, 2019] - 1) * 100
    P = cf.loc[t, "median_chg_real"] * 100
    city_rows.append({"area": "Calgary (all 9 areas)", "type": t, "homes_2019": cs.loc[t, 2019], "homes_2026": cs.loc[t, 2026],
                      "added": cs.loc[t, 2026] - cs.loc[t, 2019], "S_supply_growth_pct": S, "P_real_price_change_pct": P,
                      "P_nominal_price_change_pct": cf.loc[t, "median_chg_nominal"] * 100,
                      "P_recent_2023_2026_real_pct": cr.loc[t, "median_chg_real"] * 100,
                      "same_homes_compared": int(cf.loc[t, "n_homes"]), "benchmark_pct": POP_OWN,
                      "verdict": verdict(S, P, POP_OWN)})
own = pd.concat([own, pd.DataFrame(city_rows)], ignore_index=True)

# ---------------------------------------------------------------- rental apartments (CMHC zones)
cm = pd.read_csv(CLEAN / "cmhc_rent_vacancy_by_zone.csv")
apt = cm[(cm.structure == "Apartment") & (cm.bedrooms == "Total")]


def val(measure, zone, period):
    x = apt[(apt.measure == measure) & (apt.zone == zone) & (apt.period == period)]
    return (x.value.iloc[0], x.quality.iloc[0]) if len(x) else (np.nan, None)


ZONE_AREA = {  # approximate: CMHC zones are groups of census tracts, not City communities
    "Zone 1 - Downtown": "Downtown + Beltline", "Zone 2 - Beltline": "Downtown + Beltline",
    "Zone 3 - North Hill": "NW / NE established (inner north)", "Zone 4 - Southwest": "SW established",
    "Zone 5 - Southeast": "SE established", "Zone 6 - Northwest": "NW (established + new)",
    "Zone 7 - Northeast": "NE (established + new)", "Zone 8 - Chinook": "SW / SE established (south-central)",
    "Zone 9 - Fish Creek": "SW / SE new (far south)", "Calgary City (Zones 1-9)": "Calgary (city)"}
cpi20, cpi26, cpi24 = cpi[2020], cpi[2026], cpi[2024]
rrows = []
for z, area in ZONE_AREA.items():
    u0, _ = val("universe_units", z, "Oct-20")
    u1, _ = val("universe_units", z, "Oct-26")
    r0, q0 = val("avg_rent_dollars", z, "Oct-20")
    r1, q1 = val("avg_rent_dollars", z, "Oct-26")
    r24, _ = val("avg_rent_dollars", z, "Oct-24")
    v1, qv = val("vacancy_rate_pct", z, "Oct-26")
    S = (u1 / u0 - 1) * 100
    P = ((r1 / cpi26) / (r0 / cpi20) - 1) * 100
    Pr = ((r1 / cpi26) / (r24 / cpi24) - 1) * 100
    rrows.append({"cmhc_zone": z, "approx_area": area, "rental_units_oct2020": u0, "rental_units_oct2026": u1,
                  "added": u1 - u0, "S_supply_growth_pct": S, "avg_rent_oct2020": r0, "avg_rent_oct2026": r1,
                  "P_real_rent_change_pct": P, "P_recent_oct2024_oct2026_real_pct": Pr,
                  "vacancy_oct2026_pct": v1, "rent_quality_2026": q1, "benchmark_pct": POP_RENT,
                  "verdict": verdict(S, P, POP_RENT)})
rent = pd.DataFrame(rrows)

own.round(1).to_csv(OUT / "grid_ownership_by_area_type.csv", index=False)
rent.round(1).to_csv(OUT / "grid_rental_by_cmhc_zone.csv", index=False)
pd.DataFrame({"item": ["pop_growth_jul2018_jul2025_pct", "pop_growth_jul2020_jul2025_pct", "price_band_pct"],
              "value": [round(POP_OWN, 1), round(POP_RENT, 1), BAND]}).to_csv(OUT / "benchmarks.csv", index=False)

pd.set_option("display.width", 250)
print(f"benchmarks: own {POP_OWN:.1f}%  rent {POP_RENT:.1f}%")
print(own[["area", "type", "homes_2019", "added", "S_supply_growth_pct", "P_real_price_change_pct",
           "P_recent_2023_2026_real_pct", "verdict"]].round(1).to_string())
print(rent[["cmhc_zone", "added", "S_supply_growth_pct", "avg_rent_oct2020", "avg_rent_oct2026", "P_real_rent_change_pct",
            "P_recent_oct2024_oct2026_real_pct", "vacancy_oct2026_pct", "verdict"]].round(1).to_string())

# ---------------------------------------------------------------- fact-check additions (23 Dec 2026)
# 1) robustness: does a cell's verdict survive other reasonable settings?
def _v(S, P, b, band):
    if pd.isna(S) or pd.isna(P):
        return None
    hi = S >= b
    return ("up" if P > band else "down" if P < -band else "flat") + ("/hi" if hi else "/lo")
tests = [(POP_OWN, 3), (POP_OWN, 8), (17.0, BAND), (20.8, BAND)]
own["robust_to_band_and_benchmark"] = own.apply(lambda r: all(
    _v(r.S_supply_growth_pct, r.P_real_price_change_pct, b, bd) == _v(r.S_supply_growth_pct, r.P_real_price_change_pct, POP_OWN, BAND)
    for b, bd in tests) if not r.verdict.startswith("Too few") else None, axis=1)
own["same_verdict_if_window_2023_2026"] = own.apply(lambda r: _v(r.S_supply_growth_pct, r.P_recent_2023_2026_real_pct, POP_OWN, BAND)
    == _v(r.S_supply_growth_pct, r.P_real_price_change_pct, POP_OWN, BAND) if not r.verdict.startswith("Too few") else None, axis=1)
own.round(1).to_csv(OUT / "grid_ownership_by_area_type.csv", index=False)

# 2) rentals: average rent rises when pricier new buildings open, so the verdict uses CMHC's
#    same-building rent change, chained Oct 2020 -> Oct 2026. Years CMHC marks '++' (change not
#    statistically significant) are taken as 0%. Zone-level chains have suppressed years ('**'),
#    so a verdict is given for the city only.
same = cm[(cm.structure == "Apartment") & (cm.measure == "same_sample_rent_change_pct") & (cm.bedrooms == "Total")
          & (cm.zone == "Calgary City (Zones 1-9)")]
periods = ["Oct-20 to Oct-21", "Oct-21 to Oct-22", "Oct-22 to Oct-23", "Oct-23 to Oct-24", "Oct-24 to Oct-25", "Oct-25 to Oct-26"]
vals = [same[same.period == q].value.iloc[0] if len(same[same.period == q]) else np.nan for q in periods]
chain_nom = np.prod([1 + (0 if pd.isna(x) else x) / 100 for x in vals]) - 1
chain_real = (1 + chain_nom) / (182.1 / 145.4) - 1   # Calgary CPI Oct 2026 / Oct 2020
rent["verdict"] = "Zone verdict not given (see city row)"
city = rent.cmhc_zone == "Calgary City (Zones 1-9)"
rent.loc[city, "P_same_building_real_pct"] = round(chain_real * 100, 1)
rent.loc[city, "verdict"] = "Supply roughly kept pace (tentative: 2 of 6 years only marked not significant by CMHC)"
rent.round(1).to_csv(OUT / "grid_rental_by_cmhc_zone.csv", index=False)
print("rental same-building chain:", [None if pd.isna(x) else x for x in vals], f"nominal {chain_nom*100:.1f}% real {chain_real*100:.1f}%")
print(own[["area", "type", "verdict", "robust_to_band_and_benchmark", "same_verdict_if_window_2023_2026"]].to_string())
