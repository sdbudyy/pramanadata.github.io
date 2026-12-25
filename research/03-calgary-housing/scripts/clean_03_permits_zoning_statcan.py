"""Step 1 cleaning, part C: building permits (new units and demolitions), secondary suites registry,
development permits, land use redesignations, and StatCan income/population for Calgary.
"""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW, CLEAN = ROOT / "data/raw", ROOT / "data/clean"
comm = pd.read_csv(CLEAN / "communities.csv", dtype=str)[["comm_code", "area9", "area_group", "quadrant"]]

# ---------------------------------------------------------------- building permits that create units
p = pd.read_csv(RAW / "pramana_permits_units_2010_2026.csv", low_memory=False)
for col in ["applieddate", "issueddate", "completeddate"]:
    p[col] = pd.to_datetime(p[col], errors="coerce")
p["housingunits"] = pd.to_numeric(p.housingunits, errors="coerce").fillna(0)
p["estprojectcost"] = pd.to_numeric(p.estprojectcost, errors="coerce")

PCLASS = {
    "1106": "Detached", "1108": "Detached",
    "1407": "Semi / duplex", "1408": "Semi / duplex",
    "1606": "Row / townhouse", "1706": "Row / townhouse",
    "1506": "Apartment", "1507": "Apartment", "1508": "Apartment",
    "1110": "Secondary / backyard suite", "1111": "Secondary / backyard suite", "1112": "Secondary / backyard suite",
    "1113": "Secondary / backyard suite", "1114": "Secondary / backyard suite",
}
GROUP = {"Single Family": "Detached", "Two Family": "Semi / duplex", "Townhouse": "Row / townhouse",
         "Apartment": "Apartment", "Secondary Suites": "Secondary / backyard suite",
         "Additional Dwelling": "Secondary / backyard suite"}
code = p.permitclass.astype(str).str[:4]
p["study_type"] = code.map(PCLASS)
p.loc[p.study_type.isna(), "study_type"] = p.permitclassgroup.map(GROUP)
p["study_type"] = p.study_type.fillna("Other / unspecified")
p["issued_year"] = p.issueddate.dt.year
p["completed_year"] = p.completeddate.dt.year
p["applied_year"] = p.applieddate.dt.year
DEAD = {"Cancelled", "Expired", "Refused", "Suspended-Expired", "File Closed"}
p["status_group"] = np.select(
    [p.statuscurrent.eq("Completed"), p.statuscurrent.isin(DEAD), p.issueddate.notna()],
    ["Completed", "Cancelled / expired / refused", "Issued, not complete"], "Not yet issued")
p = p.rename(columns={"communitycode": "comm_code"}).merge(comm, on="comm_code", how="left")
p["area9"] = p.area9.fillna("Excluded")
p.to_csv(CLEAN / "permits_units_2010_2026.csv.gz", index=False, compression="gzip")

live = p[p.status_group != "Cancelled / expired / refused"]
agg = []
for basis, ycol, frame in [("issued", "issued_year", live), ("completed", "completed_year", p[p.status_group == "Completed"]),
                           ("applied", "applied_year", p)]:
    g = frame.dropna(subset=[ycol]).groupby([ycol, "comm_code", "area9", "study_type"]).agg(
        permits=("permitnum", "nunique"), units=("housingunits", "sum"), est_cost=("estprojectcost", "sum")).reset_index()
    g = g.rename(columns={ycol: "year"})
    g.insert(0, "basis", basis)
    agg.append(g)
pd.concat(agg).to_csv(CLEAN / "permits_units_by_community_type_year.csv", index=False)

# ---------------------------------------------------------------- demolitions (residential)
d = pd.read_csv(RAW / "pramana_permits_res_demolitions_2010_2026.csv", low_memory=False)
for col in ["applieddate", "issueddate", "completeddate"]:
    d[col] = pd.to_datetime(d[col], errors="coerce")
d["issued_year"] = d.issueddate.dt.year
d["completed_year"] = d.completeddate.dt.year
d["demo_type"] = d.permitclass.astype(str).str[:4].map(PCLASS).fillna(d.permitclassgroup.map(GROUP)).fillna("Other / unspecified")
d = d.rename(columns={"communitycode": "comm_code"}).merge(comm, on="comm_code", how="left")
d["area9"] = d.area9.fillna("Excluded")
d.to_csv(CLEAN / "permits_res_demolitions_2010_2026.csv", index=False)
d[d.statuscurrent.eq("Completed")].groupby(["completed_year", "comm_code", "area9", "demo_type"]).size().rename(
    "demolition_permits").reset_index().to_csv(CLEAN / "demolitions_by_community_year.csv", index=False)

# ---------------------------------------------------------------- secondary suites registry
s = pd.read_csv(RAW / "pramana_secondary_suites.csv")
s["completion_year"] = pd.to_datetime(s.completiondate, errors="coerce").dt.year
s.to_csv(CLEAN / "secondary_suites_registry.csv", index=False)

# ---------------------------------------------------------------- development permits (zoning-level approvals)
dp = pd.read_csv(RAW / "pramana_dev_permits_2015_2026.csv", low_memory=False)
dp["applied_year"] = pd.to_datetime(dp.applieddate, errors="coerce").dt.year
dp["decision_year"] = pd.to_datetime(dp.decisiondate, errors="coerce").dt.year
dp_res = dp[dp.category.astype(str).str.startswith("Residential")].copy()
dp_res = dp_res.rename(columns={"communitycode": "comm_code"}).merge(comm, on="comm_code", how="left")
dp_res.to_csv(CLEAN / "dev_permits_residential_2015_2026.csv.gz", index=False, compression="gzip")
dp_res.groupby(["applied_year", "area9", "category", "landusedistrict", "decision"], dropna=False).size().rename(
    "dev_permits").reset_index().to_csv(CLEAN / "dev_permits_residential_summary.csv", index=False)

# ---------------------------------------------------------------- land use redesignations (rezoning applications)
lu = pd.read_csv(RAW / "pramana_land_use_redesignations.csv")
lu["applied_year"] = pd.to_datetime(lu.applieddate, errors="coerce").dt.year
lu["completed_year"] = pd.to_datetime(lu.completeddate, errors="coerce").dt.year
lu.to_csv(CLEAN / "land_use_redesignations.csv", index=False)
lu.groupby(["applied_year", "proposedlud", "statuscurrent"], dropna=False).size().rename("applications").reset_index().to_csv(
    CLEAN / "land_use_redesignations_summary.csv", index=False)

# ---------------------------------------------------------------- StatCan: income and population (Calgary)
w = pd.read_csv(RAW / "pramana_statcan_wds_calgary_alberta.csv")
# NOTE (fixed 23 Dec 2026): WDS batch responses do not come back in request order, so the text label
# stored with each row can be wrong. Income rows are relabelled from the coordinate StatCan returned
# (geography.income_concept.family_type), using the member lists from getCubeMetadata(11100190).
CONCEPT = {1: "Number of persons", 2: "Number of families", 3: "Average market income", 4: "Median market income",
           5: "Average government transfers", 6: "Median government transfers", 7: "Average total income",
           8: "Median total income", 9: "Average income tax", 10: "Median income tax",
           11: "Average after-tax income", 12: "Median after-tax income"}
FAMILY = ["Economic families and persons not in an economic family", "Economic families", "Senior families",
          "Senior couples", "Other senior families", "Non-senior families", "Couples", "Couples with children",
          "Couples with other relatives", "One-parent families", "One-parent families in which the parent is a man+",
          "One-parent families in which the parent is a woman+", "Other non-senior families",
          "Persons not in an economic family", "Seniors not in an economic family",
          "Senior men+ not in an economic family", "Senior women+ not in an economic family",
          "Non-seniors not in an economic family", "Non-senior men+ not in an economic family",
          "Non-senior women+ not in an economic family"]
GEO = {12: "Alberta", 19: "Calgary, Alberta"}
inc = w[w.table == 11100190].copy()
co = inc.coordinate.str.split(".", expand=True).astype(int)
inc["geo"], inc["income_concept"] = co[0].map(GEO), co[1].map(CONCEPT)
inc["family_type"] = (co[2] - 1).map(dict(enumerate(FAMILY)))
inc["year"] = inc.ref_period.str[:4].astype(int)
inc[["geo", "income_concept", "family_type", "year", "value", "vector", "coordinate", "status_code", "symbol_code"]].to_csv(
    CLEAN / "statcan_income_calgary_alberta.csv", index=False)
# population: the batch pull of 17-10-0135 (archived, ends 2022) had the same label problem and is not used;
# the study uses 17-10-0155 (City of Calgary CSD, July 1) pulled one series at a time.
pd.read_csv(RAW / "statcan_17100155_calgary_city_population.csv").to_csv(CLEAN / "statcan_population_calgary_city.csv", index=False)
(CLEAN / "statcan_population_calgary_cma.csv").unlink(missing_ok=True)
cpi = pd.read_csv(RAW / "pramana_statcan_wds_calgary_cpi.csv")
cpi.to_csv(CLEAN / "statcan_cpi_calgary_all_series.csv", index=False)

print(p.groupby(["issued_year", "study_type"]).housingunits.sum().unstack().loc[2017:].round())
print(p.status_group.value_counts())
