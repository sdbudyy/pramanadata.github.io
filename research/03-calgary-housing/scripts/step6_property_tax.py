"""Step 6: property tax. tax_y = assessed value on roll y x (municipal + provincial residential rate for y), per home.
Same homes (built by 2017) with a value every year 2019-2026. Real = 2025 dollars, Calgary CPI (2026 = Jan-Nov average).
Gain is July 2018 -> July 2025, so the tax set against it is the seven bills 2019-2025."""
from pathlib import Path
import pandas as pd
R=Path(__file__).resolve().parents[1]; O=R/'data/step6'; Y=range(2019,2027)
cpi=pd.read_csv(R/'data/clean/cpi_calgary.csv').set_index('year').cpi_calgary_all_items
t=pd.read_csv(R/'data/raw/calgary_residential_tax_rates.csv').set_index('year'); rate=t.municipal+t.provincial
c=pd.read_csv(R/'data/clean/communities.csv',dtype=str)[['comm_code','area9']]
p=pd.read_csv(R/'data/clean/assessment_parcel_panel_2017_2026.csv.gz',dtype=str,usecols=['comm_code','type','year_built']+[f'v{y}' for y in Y]).merge(c,on='comm_code')
for k in ['year_built']+[f'v{y}' for y in Y]: p[k]=pd.to_numeric(p[k],errors='coerce')
T=['Detached','Semi / duplex','Row / townhouse','Condo apartment']
h=p[p.type.isin(T)&p.area9.ne('Excluded')&(p.year_built<=2017)&(p[[f'v{y}' for y in Y]]>0).all(axis=1)].copy()
for y in Y:
    h[f't{y}']=h[f'v{y}']*rate[y]; h[f'r{y}']=h[f't{y}']*cpi[2025]/cpi[y]
h['gain']=h.v2026-h.v2019*cpi[2025]/cpi[2018]
h['paid7']=h[[f'r{y}' for y in range(2019,2026)]].sum(axis=1); h['extra7']=h.paid7-7*h.r2019
h['left']=h.gain-h.paid7; h['ate']=h.left<=0
h['chg']=h.r2026/h.r2019-1
def s(g): return pd.Series({'homes':len(g),'value_2026':g.v2026.median(),'tax_2019':g.t2019.median(),'tax_2026':g.t2026.median(),'real_tax_2019':g.r2019.median(),'real_tax_2026':g.r2026.median(),'real_tax_change_pct':g.chg.median()*100,'real_gain':g.gain.median(),'tax_paid_7yrs_real':g.paid7.median(),'extra_vs_2019_real':g.extra7.median(),'gain_after_tax':g.left.median(),'pct_homes_tax_exceeds_gain':g.ate.mean()*100})
a=h.groupby('type').apply(s,include_groups=False); a.loc['Condo, Downtown + Beltline']=s(h[(h.type=='Condo apartment')&(h.area9=='Downtown + Beltline')]); a.round(1).to_csv(O/'owners_tax_vs_gain.csv')
b=h[h.type=='Detached'].groupby('area9').apply(s,include_groups=False); b.round(1).to_csv(O/'owners_tax_vs_gain_detached_by_area.csv')
yr=pd.DataFrame({x:[h[h.type==x][f'r{y}'].median() for y in Y] for x in T},index=Y); yr['Detached municipal']=[(h[h.type=='Detached'][f'v{y}']*t.municipal[y]).median()*cpi[2025]/cpi[y] for y in Y]; yr['Detached provincial']=[(h[h.type=='Detached'][f'v{y}']*t.provincial[y]).median()*cpi[2025]/cpi[y] for y in Y]; yr.round(0).to_csv(O/'real_tax_by_year.csv')
x=pd.read_csv(R/'data/step3/buyers_payment_share.csv'); x=x[x.area=='Calgary (city)'].copy()
x['tax']=x.median_price*x.roll_year.map(rate); x['tax_share']=x.tax/x.household_income*100; x['with_tax']=x.payment_share_of_income_pct+x.tax_share; x.round(2).to_csv(O/'buyers_share_with_tax.csv',index=False)
if __name__=='__main__':
    pd.set_option('display.width',250); pd.set_option('display.max_columns',30)
    print(rate); print(a.round(0).T.to_string()); print(b[['real_gain','tax_paid_7yrs_real','gain_after_tax','pct_homes_tax_exceeds_gain','real_tax_change_pct']].round(0).to_string()); print(yr.round(0).to_string())
    print(x.pivot_table(index=['persona','home'],columns='roll_year',values='with_tax').round(1).to_string()); print(x[x.roll_year.isin([2019,2025,2026])][['persona','home','roll_year','median_price','tax','tax_share','payment_share_of_income_pct','with_tax']].round(1).to_string())
    print('all homes: tax exceeded gain %',h.ate.mean()*100,'median detached 706k check',706000*rate[2026])
