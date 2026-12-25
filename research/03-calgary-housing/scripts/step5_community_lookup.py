"""Community lookup for the study page. Price: median change of the same homes (built by 2017), July 2018 -> July 2025, after CPI,
shown only with 50+ matched homes. Homes added: end of 2018 -> end of 2025. In established areas a home built 2019+ on a property that
already had a 2019 value is a rebuild, so it counts as an existing home; in new suburbs it was an empty lot."""
import json,re,sys
from pathlib import Path
import pandas as pd
R=Path(__file__).resolve().parents[1]; T=['Detached','Semi / duplex','Row / townhouse','Condo apartment']; MIN=50
c=pd.read_csv(R/'data/clean/communities.csv',dtype=str); c=c[c.area9!='Excluded'][['comm_code','name','area9']]
p=pd.read_csv(R/'data/clean/assessment_parcel_panel_2017_2026.csv.gz',dtype=str,usecols=['comm_code','type','year_built','v2019','v2020','v2026','comm2019','comm2026'])
for k in ['year_built','v2019','v2020','v2026']: p[k]=pd.to_numeric(p[k],errors='coerce')
p=p[p.type.isin(T)].merge(c,on='comm_code'); new=p.area9.str.endswith(' new'); late=p.year_built>=2019
k=['comm_code','type']; s0=p[(p.v2019>0)&~(late&new)].groupby(k).size(); s1=p[p.v2026>0].groupby(k).size()
d=p[(p.v2019>0)&(p.v2026>0)&(p.comm2019==p.comm2026)&(p.year_built<=2017)].copy(); d['r']=d.v2026/d.v2019/(175.3/141.1)-1
d['j']=d.v2020/d.v2019-1; bad=d.groupby(k).j.median()>.5  # valued while still under construction in 2018
g=d.groupby(k).r.agg(['size','median']); g=g[~bad.reindex(g.index).fillna(False).astype(bool)]; tot=s1.groupby(level=0).sum()
TAX26=.0038906+.0027593  # 2026 residential rate, City + Province; typical bill from finished homes only, 20+ needed
fin=p[(p.v2026>0)&(p.year_built<=2024)]; tx=fin.groupby(k).v2026.agg(['size','median']); ta=fin.groupby(['area9','type']).v2026.agg(['size','median'])
bill=lambda q,i:(round(q.loc[i,'median']*TAX26/10)*10 if i in q.index and q.loc[i,'size']>=20 else None)
fix={'MACEWAN GLEN':'MacEwan Glen','MCKENZIE LAKE':'McKenzie Lake','MCKENZIE TOWNE':'McKenzie Towne','POINT MCKAY':'Point McKay'}
lab=lambda a:a.replace(' new',' new suburbs').replace('Downtown + Beltline','Downtown and Beltline')
out=[];rows=[]
for _,x in c.sort_values('name').iterrows():
    if tot.get(x.comm_code,0)<20: continue
    nm=fix.get(x['name'],re.sub(r"[A-Za-z]+",lambda m:m[0].capitalize(),x['name'])); L=[]
    for t in T:
        a,b=int(s0.get((x.comm_code,t),0)),int(s1.get((x.comm_code,t),0)); n,m=(g.loc[(x.comm_code,t)] if (x.comm_code,t) in g.index else (0,0))
        L.append(0 if max(a,b)==0 else [round(m*100) if n>=MIN else None,b-a,b,bill(tx,(x.comm_code,t))]); rows.append([nm,lab(x.area9),t,a,b,int(n),round(m*100,1) if n>=MIN else None])
    out.append([nm,lab(x.area9),L])
(R/'data/step5').mkdir(exist_ok=True); pd.DataFrame(rows,columns=['community','area','type','homes_2019','homes_2026','same_homes','real_price_change_pct']).to_csv(R/'data/step5/community_lookup.csv',index=False)
json.dump(out,open(R/'data/step5/lookup.json','w'),separators=(',',':'),ensure_ascii=False)
print(len(out)); f=pd.DataFrame(rows,columns=list('cathbnp'))
print('tiles with a price',f.p.notna().sum(),'of',(f.b>0).sum(),'range',f.p.min(),f.p.max()); print(f.sort_values('p').dropna().iloc[[0,1,2,-3,-2,-1]].to_string())
print(f[f.c.isin(['Altadore','Bowness','Cornerstone','Beltline'])].to_string())
print('rebuild effect, established:',(p[(p.v2019>0)&late&~new].groupby(['area9','type']).size()).to_dict())

print(json.dumps({lab(a):[bill(ta,(a,t)) for t in T] for a in sorted(c.area9.unique())}))
