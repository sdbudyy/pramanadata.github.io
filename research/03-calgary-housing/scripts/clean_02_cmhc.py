"""Step 1 cleaning, part B: CMHC Rental Market Survey, Calgary workbooks (editions 2021-2026).

Each edition holds two October surveys (e.g. the 2026 edition = Oct-25 and Oct-26), so editions
2021-2026 cover October 2020 to October 2026. Every table is flattened to one long file that keeps
CMHC's own quality grade (a-d), suppression marks (** and ++) and significance arrows.
Where two editions report the same table/zone/bedroom/period, the LATER edition is kept (CMHC revises).
"""
import re
from pathlib import Path

import openpyxl
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW, CLEAN = ROOT / "data/raw", ROOT / "data/clean"
PERIOD = re.compile(r"^(Oct|Apr)-\d\d")
QUAL = {"a", "b", "c", "d"}
SIG = {"↑", "↓", "-", "–"}


def to_num(s):
    if s is None:
        return None
    s = str(s).replace(",", "").replace("$", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


records = []
for path in sorted(RAW.glob("cmhc_rmr-calgary-*-en.xlsx")):
    edition = int(re.search(r"(\d{4})", path.name).group(1))
    wb = openpyxl.load_workbook(path, read_only=True)
    for sheet in wb.sheetnames:
        if not sheet.startswith("Table"):
            continue
        rows = [list(r) for r in wb[sheet].iter_rows(values_only=True)]
        title = next((str(r[0]) for r in rows if r and r[0]), sheet)
        # locate the header row: the first row containing period labels
        hdr_i = next((i for i, r in enumerate(rows) if any(c and PERIOD.match(str(c).strip()) for c in r)), None)
        if hdr_i is None:
            continue
        hdr = rows[hdr_i]
        groups = rows[hdr_i - 1] if hdr_i > 0 else [None] * len(hdr)
        # carry the group label (e.g. bedroom type) forward across its period columns
        grp, cur = [], None
        for j in range(len(hdr)):
            if j < len(groups) and groups[j]:
                cur = str(groups[j]).strip()
            grp.append(cur)
        pcols = [j for j, c in enumerate(hdr) if c and PERIOD.match(str(c).strip())]
        row_label_name = str(hdr[0]).strip() if hdr[0] else "row"
        for r in rows[hdr_i + 1:]:
            if not r or not r[0] or str(r[0]).startswith(("§", "Quality", "a —", "**", "Other", "↑", "↓", "–", "Source", "©", "*", "++", "Note")):
                if r and r[0] and str(r[0]).startswith(("§", "Quality", "Source")):
                    break
                continue
            label = str(r[0]).strip()
            for k, j in enumerate(pcols):
                nxt = pcols[k + 1] if k + 1 < len(pcols) else len(r)
                cells = [r[x] for x in range(j, min(nxt, len(r)))]
                raw = cells[0] if cells else None
                qual = next((str(c).strip() for c in cells[1:] if c and str(c).strip() in QUAL), None)
                sig = next((str(c).strip() for c in cells[1:] if c and str(c).strip() in SIG), None)
                records.append({
                    "edition": edition, "table": sheet.replace("Table ", ""), "title": title,
                    "row_dimension": row_label_name, "row_label": label, "group": grp[j],
                    "period": str(hdr[j]).strip().replace("\n", " "), "value_raw": raw,
                    "value": to_num(raw), "quality": qual, "significance": sig,
                    "suppressed": str(raw).strip() in ("**", "++") if raw is not None else None,
                })

df = pd.DataFrame(records)
df["value_raw"] = df.value_raw.astype(str)
df.to_csv(CLEAN / "cmhc_rms_calgary_all_editions_long.csv", index=False)
# de-duplicated: latest edition wins for the same table/row/group/period
key = ["table", "row_label", "group", "period"]
dedup = df.sort_values("edition").drop_duplicates(key, keep="last")
dedup.to_csv(CLEAN / "cmhc_rms_calgary_latest.csv", index=False)

# tidy core series: apartment + townhouse, average rent / vacancy / universe / same-sample change, by zone
core = dedup[dedup.table.isin(["1.1.1", "1.1.2", "1.1.3", "1.1.5", "2.1.1", "2.1.2", "2.1.3", "2.1.5",
                               "3.1.1", "3.1.2", "3.1.3", "3.1.5"])].copy()
core["structure"] = core.table.str[0].map({"1": "Apartment", "2": "Row (townhouse)", "3": "Apartment + row"})
core["measure"] = core.table.str[-1].map({"1": "vacancy_rate_pct", "2": "avg_rent_dollars",
                                          "3": "universe_units", "5": "same_sample_rent_change_pct"})
core = core.rename(columns={"row_label": "zone", "group": "bedrooms"})
core[["structure", "measure", "zone", "bedrooms", "period", "value", "quality", "significance", "suppressed",
      "edition"]].to_csv(CLEAN / "cmhc_rent_vacancy_by_zone.csv", index=False)
print(df.groupby("edition").size().to_dict(), len(dedup), core.measure.value_counts().to_dict())
