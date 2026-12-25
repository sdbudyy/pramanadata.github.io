"""Step 4: zoning test. Blanket rezoning took effect 6 Aug 2024; repeal took effect 4 Aug 2026.
A. development permit applications by housing FORM (not district: almost every lot became R-CG by definition)
B. building permits issued (units), established vs new communities, in 12-month windows 6 Aug - 5 Aug
C. same-home value change by the district a home had BEFORE rezoning, compared inside the same community
D. what a new home costs by form in established areas
"""
from pathlib import Path
import numpy as np, pandas as pd
ROOT=Path(__file__).resolve().parents[1]; C=ROOT/"data/clean"; O=ROOT/"data/step4"; O.mkdir(exist_ok=True)
comm=pd.read_csv(C/"communities.csv",dtype=str)[["comm_code","area9","area_group"]]
def win(d):  # policy year label = starting year of the 6 Aug - 5 Aug window
    return d.dt.year-((d.dt.month<8)|((d.dt.month==8)&(d.dt.day<6))).astype(int)
def grp(s): return np.where(s=="Established","Established",np.where(s=="New","New",np.where(s=="Downtown + Beltline","Downtown","Other")))
# A
d=pd.read_csv(C/"dev_permits_residential_2015_2026.csv.gz",low_memory=False).drop(columns=["area9","area_group","quadrant_y"],errors="ignore").merge(comm,on="comm_code",how="left")
d["date"]=pd.to_datetime(d.applieddate); d["g"]=grp(d.area_group)
u=d.proposedusedescription.fillna("").str.upper()+" "+d.description.fillna("").str.upper(); cat=d.category.fillna("")
new=cat.str.contains("New Single|Contextual Dwelling|Multi-Family")&~cat.str.contains("Renovations")
d["form"]=np.select([new&u.str.contains("ROWHOUSE|TOWNHOUSE"),new&u.str.contains("SEMI-DETACHED|DUPLEX"),new&u.str.contains("SINGLE"),new,cat.str.contains("Secondary Suite")],["Row / townhouse","Semi / duplex","Detached","Other multi","Suite"],"Other")
d["win"]=win(d.date); d["q"]=d.date.dt.to_period("Q").astype(str)
A=d[d.g.isin(["Established","New"])].groupby(["g","form","win"]).size().unstack().fillna(0).astype(int); A.to_csv(O/"dev_permits_by_form_window.csv")
AQ=d[(d.g=="Established")&(d.date>="2022")].groupby(["q","form"]).size().unstack().fillna(0).astype(int); AQ.to_csv(O/"dev_permits_established_quarterly.csv")
# B
p=pd.read_csv(C/"permits_units_2010_2026.csv.gz",low_memory=False).drop(columns=["area9","area_group"],errors="ignore").merge(comm,on="comm_code",how="left")
p=p[(p.status_group!="Cancelled / expired / refused")&p.issueddate.notna()]; p["date"]=pd.to_datetime(p.issueddate); p["g"]=grp(p.area_group); p["win"]=win(p.date)
B=p[p.g.isin(["Established","New"])&(p.win>=2016)].groupby(["g","study_type","win"]).housingunits.sum().unstack().fillna(0).astype(int); B.to_csv(O/"building_units_by_form_window.csv")
q=p[(p.date.dt.strftime("%m-%d")>="08-06")&(p.date.dt.strftime("%m-%d")<="12-17")&(p.date.dt.year>=2021)]
B2=q[q.g.isin(["Established","New"])].groupby(["g","study_type",q.date.dt.year]).housingunits.sum().unstack().fillna(0).astype(int); B2.to_csv(O/"building_units_6aug_17dec.csv")
d2=d[(d.date.dt.strftime("%m-%d")>="08-06")&(d.date.dt.strftime("%m-%d")<="12-17")&(d.date.dt.year>=2021)&(d.g=="Established")]
A2=d2.groupby(["form",d2.date.dt.year]).size().unstack().fillna(0).astype(int); A2.to_csv(O/"dev_permits_6aug_17dec.csv")
dm=pd.read_csv(C/"permits_res_demolitions_2010_2026.csv",low_memory=False).drop(columns=["area9","area_group"],errors="ignore").merge(comm,on="comm_code",how="left"); dm["date"]=pd.to_datetime(dm.issueddate); dm=dm[dm.date.notna()]; dm["win"]=win(dm.date); dm["g"]=grp(dm.area_group)
# C
Y=[2019,2021,2022,2023,2024,2025,2026]
v=pd.read_csv(C/"assessment_parcel_panel_2017_2026.csv.gz",dtype=str,usecols=["roll_number","comm_code","type","year_built","lud2024"]+[f"v{y}" for y in Y])
for k in ["year_built"]+[f"v{y}" for y in Y]: v[k]=pd.to_numeric(v[k],errors="coerce")
v=v.merge(comm,on="comm_code",how="left"); e=v[(v.area_group=="Established")].copy()
l=e.lud2024.fillna("").str.strip()
e["pre"]=np.select([l.str.match(r"^(R-C1|R-1)"),l.str.match(r"^(R-C2|R-2)"),l.str.match(r"^R-CG")],["R-C1 family","R-C2 family","already R-CG"],"other")
x=e[(e.type=="Detached")&(e.year_built<1980)&e.pre.ne("other")&(e[[f"v{y}" for y in Y]]>0).all(axis=1)].copy()
per={"pre 2019-22":(2019,2022),"pre 2022-24":(2022,2024),"test 2024-26":(2024,2026)}
for n,(a,b) in per.items(): x[n]=np.log(x[f"v{b}"]/x[f"v{a}"])
city=x.groupby("pre")[list(per)].median()
city["n"]=x.groupby("pre").size()
def within(a,b):
    out=[]
    w=x[x.pre.isin([a,b])]; cnt=w.groupby(["comm_code","pre"]).size().unstack().fillna(0); ok=cnt[(cnt.get(a,0)>=15)&(cnt.get(b,0)>=15)].index
    m=w[w.comm_code.isin(ok)].groupby(["comm_code","pre"])[list(per)].median().unstack(); rng=np.random.default_rng(1)
    for n in per:
        z=(m[n][a]-m[n][b]).values*100; bs=[np.median(rng.choice(z,len(z))) for _ in range(4000)]
        out.append({"compare":f"{a} minus {b}","period":n,"communities":len(z),"median_gap_pct_pts":np.median(z).round(2),"lo95":np.percentile(bs,2.5).round(2),"hi95":np.percentile(bs,97.5).round(2)})
    return out
W=pd.DataFrame(within("R-C2 family","R-C1 family")); W.to_csv(O/"price_by_prior_zoning.csv",index=False)
# D
z=v[(v.area_group=="Established")&(v.v2026>0)]
N=z[z.year_built.between(2021,2025)&z.type.isin(["Detached","Semi / duplex","Row / townhouse"])].groupby("type").v2026.agg(["size","median"])
old=z[(z.type=="Detached")&(z.year_built<1980)].v2026.agg(["size","median"]); N.loc["Older detached (pre-1980)"]=old; N.to_csv(O/"cost_by_form_established.csv")
if __name__=="__main__":
    pd.set_option("display.width",220); pd.set_option("display.max_columns",40)
    print(A.to_string());print(AQ.to_string());print(B.to_string());print("6 Aug-17 Dec BP");print(B2.to_string());print("DP");print(A2.to_string())
    print("demolitions est",dm[dm.g=="Established"].groupby("win").size().loc[2016:].to_dict()); print(city.round(3));print(W.to_string());print(N)
