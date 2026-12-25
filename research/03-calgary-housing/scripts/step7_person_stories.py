"""Step 7: numbers for each person's story. Owners: same homes built by 2017, real 2025 dollars.
gain_y = value July y - value July 2018. Tax paid by July y = bills 2019..y. After tax = gain - tax, per home, then median."""
from pathlib import Path
import pandas as pd
R=Path(__file__).resolve().parents[1]; O=R/'data/step7'; O.mkdir(exist_ok=True); Y=range(2019,2027)
cpi=pd.read_csv(R/'data/clean/cpi_calgary.csv').set_index('year').cpi_calgary_all_items; k=lambda y:cpi[2025]/cpi[y]
t=pd.read_csv(R/'data/raw/calgary_residential_tax_rates.csv').set_index('year'); rate=t.municipal+t.provincial
c=pd.read_csv(R/'data/clean/communities.csv',dtype=str)[['comm_code','area9']]
p=pd.read_csv(R/'data/clean/assessment_parcel_panel_2017_2026.csv.gz',dtype=str,usecols=['comm_code','type','year_built']+[f'v{y}' for y in Y]).merge(c,on='comm_code')
for q in ['year_built']+[f'v{y}' for y in Y]: p[q]=pd.to_numeric(p[q],errors='coerce')
h=p[p.type.isin(['Detached','Semi / duplex','Row / townhouse','Condo apartment'])&p.area9.ne('Excluded')&(p.year_built<=2017)&(p[[f'v{y}' for y in Y]]>0).all(axis=1)].copy()
rows=[]; paid=0; h['paid']=0.0
for d in range(2018,2026):               # value date July d is roll year d+1
    if d>2018: h['paid']+=h[f'v{d}']*rate[d]*k(d)
    h['g']=h[f'v{d+1}']*k(d)-h.v2019*k(2018); h['a']=h.g-h.paid
    for n,s in [(x,h[h.type==x]) for x in h.type.unique()]+[('DT condo',h[(h.type=='Condo apartment')&(h.area9=='Downtown + Beltline')])]:
        rows.append((n,d,s.g.median(),s.paid.median(),s.a.median(),(s.a>0).mean()*100,(s.g>0).mean()*100))
o=pd.DataFrame(rows,columns=['type','july','gain','tax_paid','after_tax','pct_ahead_after_tax','pct_gained']).round(1); o.to_csv(O/'owner_gain_after_tax_by_year.csv',index=False)
h['share']=h.paid/h.g; print(h.groupby('type').apply(lambda s:pd.Series({'tax/gain % median, homes that gained':s[s.g>0].share.median()*100}),include_groups=False))
print(o.to_string())
h['fail']=(h.v2026-h.v2019*k(2018)); 
b=pd.read_csv(R/'data/step3/buyers_payment_share.csv'); b=b[b.area=='Calgary (city)']; print(b.groupby(['persona','home','roll_year'])[['median_price','down_payment','down_payment_months_of_income','household_income']].first().round(1).to_string())
m=b.drop_duplicates(['home','roll_year']).pivot(index='roll_year',columns='home',values='median_price'); print(m); m.to_csv(O/'median_price_by_home.csv')
