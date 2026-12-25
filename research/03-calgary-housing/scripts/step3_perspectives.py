"""Step 3: the grid seen from each person's side.

Definitions (all money in nominal dollars of the year shown unless marked 'real'):
  V    price of the home: median assessed value of that type and area for the roll year
       (roll year Y = market value on July 1 of year Y-1)
  i    5-year+ fixed rate on NEW mortgages in July of year Y-1 (Bank of Canada, A4 series:
       insured V122667780 for 10% down, uninsured V122667786 for 20% down)
  d    down payment share (0.10 first-time buyers, 0.20 investors and movers)
  prem CMHC insurance premium on the loan when d = 0.10: 3.10%
  L    loan = V (1 - d) (1 + prem)
  r    monthly rate from a Canadian semi-annual quoted rate: r = (1 + i/2)^(1/6) - 1
  n    300 months (25-year amortization)
  M    monthly payment = L r / (1 - (1 + r)^-n)
  Y_g  median TOTAL (before-tax) income of the household type, Calgary CMA (StatCan 11-10-0190,
       constant 2024 $) converted to nominal dollars of year Y-1 with Calgary CPI; 2025 assumes 2024 real income
  share = 12 M / Y_g   (lenders cap housing costs near 39% of gross income incl. property tax and heat;
                        this share is the mortgage alone)
"""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN, OUT = ROOT / "data/clean", ROOT / "data/step3"
OUT.mkdir(exist_ok=True)

cpi = pd.read_csv(CLEAN / "cpi_calgary.csv").set_index("year").cpi_calgary_all_items
boc = pd.read_csv(ROOT / "data/raw/boc_mortgage_rates_new_lending.csv", comment="#", parse_dates=["date"])
rate_ins = boc.set_index("date").V122667780
rate_unins = boc.set_index("date").V122667786
inc = pd.read_csv(CLEAN / "statcan_income_calgary_alberta.csv")
inc = inc[(inc.geo == "Calgary, Alberta") & (inc.income_concept == "Median total income")]
INC = inc.pivot_table(index="year", columns="family_type", values="value")
HH = {"single": "Non-seniors not in an economic family", "couple": "Couples", "family": "Couples with children"}


def income(hh, year):
    """median total income of household type in nominal $ of `year`.
    StatCan's survey medians for small groups jump around from year to year (sampling noise), so a
    trailing 3-year average of the real (2024 $) median is used. Years after 2024 assume real income
    stayed at its 2022-2024 average."""
    y = min(year, int(INC.index.max()))
    real2024 = INC.loc[y - 2:y, HH[hh]].mean()
    return real2024 * cpi[year] / cpi[2024]


def payment(V, i_pct, d):
    prem = 0.031 if d == 0.10 else 0.0
    L = V * (1 - d) * (1 + prem)
    r = (1 + i_pct / 100 / 2) ** (1 / 6) - 1
    return L * r / (1 - (1 + r) ** -300)


def rate(roll_year, insured=True):
    s = rate_ins if insured else rate_unins
    return s.loc[pd.Timestamp(f"{roll_year - 1}-07-01")]


# FIX (audit): medians are rebuilt from the parcel panel using only homes already built at the roll date
_c = pd.read_csv(CLEAN / "communities.csv", dtype=str)[["comm_code", "area9"]]
_p = pd.read_csv(CLEAN / "assessment_parcel_panel_2017_2026.csv.gz", dtype=str, usecols=["comm_code", "type", "year_built"]
                 + [f"v{y}" for y in range(2019, 2027)]).merge(_c, on="comm_code", how="left")
_p["year_built"] = pd.to_numeric(_p.year_built, errors="coerce")
_l = []
for _y in range(2019, 2027):
    _v = pd.to_numeric(_p[f"v{_y}"], errors="coerce")
    _d = _p[(_v > 0) & (_p.year_built < _y)].assign(v=_v)
    for _k, _n in [(_d.groupby(["area9", "type"]).v, None), (_d.groupby("type").v, "Calgary (city)")]:
        _g = _k.agg(n="size", median_value="median").reset_index().assign(year=_y)
        if _n:
            _g["area9"] = _n
        _l.append(_g)
prices = pd.concat(_l)
AREAS = ["Calgary (city)", "NE established", "NE new", "NW established", "NW new", "SE established", "SE new",
         "SW established", "SW new", "Downtown + Beltline"]

# ---------------------------------------------------------------- buyers: payment share of income, every roll year
PERSONAS = [("First-time buyer, single", "single", "Condo apartment", 0.10),
            ("First-time buyer, couple", "couple", "Condo apartment", 0.10),
            ("First-time buyer, couple", "couple", "Row / townhouse", 0.10),
            ("Family moving up", "family", "Detached", 0.20),
            ("Family moving up", "family", "Semi / duplex", 0.20)]
rows = []
for persona, hh, typ, d in PERSONAS:
    for area in AREAS:
        for ry in range(2019, 2027):
            x = prices[(prices.area9 == area) & (prices.type == typ) & (prices.year == ry)]
            if not len(x) or x.n.iloc[0] < 200:
                continue
            V = x.median_value.iloc[0]
            i = rate(ry, insured=(d == 0.10))
            M = payment(V, i, d)
            Yg = income(hh, ry - 1)
            rows.append({"persona": persona, "household": HH[hh], "home": typ, "area": area, "roll_year": ry,
                         "price_date": f"July {ry - 1}", "median_price": round(V), "down_payment_pct": d * 100,
                         "down_payment": round(V * d), "rate_pct": i, "monthly_payment": round(M),
                         "household_income": round(Yg), "payment_share_of_income_pct": round(12 * M / Yg * 100, 1),
                         "down_payment_months_of_income": round(V * d / (Yg / 12), 1)})
buy = pd.DataFrame(rows)
buy.to_csv(OUT / "buyers_payment_share.csv", index=False)

# ---------------------------------------------------------------- investor: condo bought with 20% down, rented out
cm = pd.read_csv(CLEAN / "cmhc_rms_calgary_latest.csv")
condo_rent = cm[(cm.table == "4.1.3") & (cm.row_label == "Calgary CMA")].pivot_table(index="period", columns="group", values="value")
inv = []
for ry in range(2021, 2027):
    per = f"Oct-{str(ry - 1)[2:]}"
    if per not in condo_rent.index:
        continue
    R = condo_rent.loc[per, "Total"]   # FIX (audit): all-size average rent, to match the all-size median price
    x = prices[(prices.area9 == "Calgary (city)") & (prices.type == "Condo apartment") & (prices.year == ry)]
    V = x.median_value.iloc[0]
    i = rate(ry, insured=False)
    M = payment(V, i, 0.20)
    inv.append({"roll_year": ry, "price_date": f"July {ry - 1}", "condo_median_price": round(V),
                "condo_avg_rent_oct": R, "rent_date": per, "gross_yield_pct": round(12 * R / V * 100, 2),
                "rate_pct": i, "monthly_mortgage_20pct_down": round(M),
                "rent_minus_mortgage": round(R - M),
                "note": "before condo fees, property tax, insurance, vacancy and repairs"})
pd.DataFrame(inv).to_csv(OUT / "investor_condo.csv", index=False)

# ---------------------------------------------------------------- existing owners: real dollar gain, same homes
pan = pd.read_csv(CLEAN / "assessment_parcel_panel_2017_2026.csv.gz",
                  usecols=["comm_code", "type", "year_built", "v2019", "v2026", "comm2019", "comm2026"], dtype={"comm_code": str, "comm2019": str, "comm2026": str})
comm = pd.read_csv(CLEAN / "communities.csv", dtype=str)[["comm_code", "area9"]]
pan = pan.merge(comm, on="comm_code", how="left")
ok = (pan.year_built <= 2017) & (pan.v2019 > 0) & (pan.v2026 > 0) & (pan.comm2019 == pan.comm2026)
own = pan[ok & pan.type.isin(["Detached", "Semi / duplex", "Row / townhouse", "Condo apartment"])].copy()
own["gain_real_2025$"] = own.v2026 - own.v2019 * cpi[2025] / cpi[2018]
og = pd.concat([own.groupby("type")["gain_real_2025$"].median().rename("Calgary (city)").to_frame().T,
                own.groupby(["area9", "type"])["gain_real_2025$"].median().unstack()]).round(-2)
og.to_csv(OUT / "owners_real_gain.csv")

# ---------------------------------------------------------------- builders: units issued per year by type
p = pd.read_csv(CLEAN / "permits_units_by_community_type_year.csv")
iss = p[(p.basis == "issued") & p.year.between(2017, 2026)].groupby(["year", "study_type"]).units.sum().unstack().fillna(0)
iss.to_csv(OUT / "builders_units_issued.csv")

# FIX (audit): 2026 data stop on 17 Dec, so year-on-year comparisons use 1 Jan - 17 Dec of each year
_q = pd.read_csv(CLEAN / "permits_units_2010_2026.csv.gz", low_memory=False, parse_dates=["issueddate"])
_q = _q[(_q.status_group != "Cancelled / expired / refused") & _q.issueddate.notna()]
_q = _q[_q.issueddate.dt.strftime("%m-%d") <= _q.issueddate.max().strftime("%m-%d")]
_q.groupby([_q.issueddate.dt.year.rename("year"), "study_type"]).housingunits.sum().unstack().fillna(0).to_csv(
    OUT / "builders_units_issued_same_period.csv")

# ---------------------------------------------------------------- renters and landlords
apt = cm[(cm.table.isin(["1.1.2", "1.1.1"])) & (cm.row_label == "Calgary City (Zones 1-9)")]
rr = []
for yr in range(2020, 2027):
    per = f"Oct-{str(yr)[2:]}"
    r1 = apt[(apt.table == "1.1.2") & (apt.group == "1 Bedroom") & (apt.period == per)].value
    r2 = apt[(apt.table == "1.1.2") & (apt.group == "2 Bedroom") & (apt.period == per)].value
    vac = apt[(apt.table == "1.1.1") & (apt.group == "Total") & (apt.period == per)].value
    if not len(r1):
        continue
    ys, yc = income("single", yr), income("couple", yr)
    rr.append({"october": yr, "rent_1bed": r1.iloc[0], "rent_2bed": r2.iloc[0], "vacancy_pct": vac.iloc[0] if len(vac) else np.nan,
               "single_income": round(ys), "couple_income": round(yc),
               "single_1bed_rent_share_pct": round(12 * r1.iloc[0] / ys * 100, 1),
               "couple_2bed_rent_share_pct": round(12 * r2.iloc[0] / yc * 100, 1),
               "rent_1bed_real_2025$": round(r1.iloc[0] * cpi[2025] / cpi[yr])})
pd.DataFrame(rr).to_csv(OUT / "renters_landlords.csv", index=False)

pd.set_option("display.width", 250)
print(buy[(buy.area == "Calgary (city)")].pivot_table(index=["persona", "home"], columns="roll_year",
      values="payment_share_of_income_pct").to_string())
print(pd.DataFrame(inv).to_string())
print(og.to_string())
print(iss.round().astype(int).to_string())
print(pd.DataFrame(rr).to_string())
