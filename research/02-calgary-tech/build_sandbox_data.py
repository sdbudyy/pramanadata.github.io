"""Build the Sandbox dataset for Study 02 (Calgary tech) from the study's data files.

    python research/02-calgary-tech/build_sandbox_data.py

Reads research/02-calgary-tech/data/*.csv (copies of the study's project files) and writes
src/data/sandbox-study-02.json, which the Sandbox page loads. Rules (from sandbox-data.md):
- Annual values, keyed by place and year. Quarterly data is averaged and the note says so.
- Missing stays missing: no gap-filling, no estimates added here.
- Size adjustments (per capita, share, LQ) are NOT stored. The page computes them from the
  People variables, so every dataset is adjusted the same way.
- The annual tech-worker values match the published study chart exactly (Census years use the
  Census count; other years average the Census-benchmarked survey quarters).
"""

import csv
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = Path(__file__).resolve().parent / 'data'
OUT = ROOT / 'src' / 'data' / 'sandbox-study-02.json'

# Short names used on the page, in the study's order.
PLACES = {
    'Calgary': 'Calgary',
    'Toronto': 'Toronto',
    'Vancouver': 'Vancouver',
    'Montreal': 'Montreal',
    'Ottawa-Gatineau': 'Ottawa',
    'Kitchener-Cambridge-Waterloo': 'Waterloo',
    'Edmonton': 'Edmonton',
    'Canada': 'Canada',
}
CITIES = [p for p in PLACES.values() if p != 'Canada']


def read(name):
    with open(DATA / name, newline='', encoding='utf-8') as f:
        return [r for r in csv.DictReader(f) if r and not next(iter(r.values()), '').startswith('#')]


def series():
    return {p: {} for p in PLACES.values()}


# Talent: core tech workers (Census anchors + benchmarked survey)
tech = series()
census_years = defaultdict(list)
quarters = defaultdict(lambda: defaultdict(list))
for r in read('tech_workers_combined.csv'):
    place, year, v = PLACES[r['geo']], int(r['period'][:4]), float(r['core_tech_workers'])
    if r['data_type'] == 'census':
        tech[place][year] = round(v)
        census_years[place].append(year)
    else:
        quarters[place][year].append(v)
for place, by_year in quarters.items():
    for year, vals in by_year.items():
        if year <= 2025 and year not in tech[place]:
            tech[place][year] = round(sum(vals) / len(vals))

# People and other LFS occupations
pop, emp, eng = series(), series(), series()
for r in read('statcan_lfs_pop.csv'):
    place, year, v = PLACES[r['geo']], int(r['year']), float(r['value'])
    if r['metric'] == 'population':
        pop[place][year] = round(v)
    elif r['metric'] == 'total_employment':
        emp[place][year] = round(v * 1000)
    elif r['metric'] == 'noc213_engineering':
        eng[place][year] = round(v * 1000)

# Businesses: December snapshots of businesses with employees
TECH_NAICS = {'naics_5112_5132_software_publishers', 'naics_5182_hosting_data_processing',
              'naics_5415_computer_systems_design'}
biz_tech, biz_all, biz_5415 = series(), series(), series()
for r in read('statcan_business_counts.csv'):
    if not r['period'].endswith('-12'):
        continue
    place, year, v = PLACES[r['geo']], int(r['period'][:4]), int(float(r['value']))
    if r['metric'] in TECH_NAICS:
        biz_tech[place][year] = biz_tech[place].get(year, 0) + v
    if r['metric'] == 'naics_5415_computer_systems_design':
        biz_5415[place][year] = v
    if r['metric'] == 'businesses_with_employees_total':
        biz_all[place][year] = v

# Money: CVCA city table (municipalities; Kitchener + Waterloo summed for Waterloo region)
MUNI = {'Toronto': 'Toronto', 'Montreal': 'Montreal', 'Calgary': 'Calgary', 'Vancouver': 'Vancouver',
        'Ottawa': 'Ottawa', 'Edmonton': 'Edmonton', 'Kitchener': 'Waterloo', 'Waterloo': 'Waterloo'}
deals, dollars = series(), series()
dollar_gaps = defaultdict(set)
for r in read('cvca_cities.csv'):
    if r['role'] != 'evidence':
        continue  # Rémillard rows are a cross-check, not evidence
    place, year = MUNI[r['geo_municipality']], int(r['year'])
    deals[place][year] = deals[place].get(year, 0) + int(r['deals'])
    if r['dollars_millions_cad']:
        dollars[place][year] = dollars[place].get(year, 0) + float(r['dollars_millions_cad'])
    else:
        dollar_gaps[place].add(year)
for place, years in dollar_gaps.items():
    for y in years:
        dollars[place].pop(y, None)  # a partial sum would look like a real total

SRC = {
    'census_lfs': 'StatCan Census 2016 and 2021 (98-400-X2016373, 98-10-0449-01) + Labour Force Survey (14-10-0467-01)',
    'lfs': 'StatCan Labour Force Survey, annual, by CMA (14-10-0468-01; Canada row 14-10-0416-01)',
    'pop': 'StatCan population estimates by CMA (17-10-0148-01)',
    'cbc': 'StatCan Canadian Business Counts, with employees, December (33-10-0306 to 33-10-1097)',
    'cvca': 'CVCA Year-End VC Market Overview, 2023 to 2025 (city table)',
}

VARS = [
    dict(id='tech_workers', library='Talent', name='Core tech workers', unit='people',
         short='tech workers', source=SRC['census_lfs'], rating=4.4, geo='cma', share='jobs', lq=True,
         census=True, perScale=1000,
         note='NOC 212 / 2021 groups 21211, 2122, 2123. Census years (2016, 2021) are exact counts; other '
              'years average four survey quarters scaled to the Census. Matches the study chart.',
         data=tech),
    dict(id='engineers', library='Talent', name='Engineers', unit='people', short='engineers',
         source=SRC['lfs'], rating=4.6, geo='cma', share='jobs', lq=True, perScale=1000,
         note='NOC 213, professional occupations in engineering. Survey estimate, not benchmarked to the '
              'Census. Useful for the energy question: many Calgary engineers work in oil and gas.',
         data=eng),
    dict(id='employment', library='People', name='Total employment', unit='people', short='jobs',
         source=SRC['lfs'], rating=4.6, geo='cma', perScale=1000,
         note='Everyone employed in the metro area, all occupations. The denominator for "share of jobs".',
         data=emp),
    dict(id='population', library='People', name='Population', unit='people', short='residents',
         source=SRC['pop'], rating=None, geo='cma',
         note='July 1 estimate for the metro area (CMA). The denominator for every per-resident view. '
              'Not scored separately in the study.',
         data=pop),
    dict(id='tech_businesses', library='Businesses', name='Tech businesses', unit='businesses',
         short='tech businesses', source=SRC['cbc'], rating=4.4, geo='cma', share='businesses',
         perScale=100000, seriesCaution=True,
         note='Employers in NAICS 5112/5132 software publishers, 5182 hosting and data processing, and 5415 '
              'computer systems design. December snapshot. Firms with no employees are not counted. '
              'StatCan advises care using these counts as a time series.',
         data=biz_tech),
    dict(id='systems_design', library='Businesses', name='Computer systems design firms', unit='businesses',
         short='systems design firms', source=SRC['cbc'], rating=4.4, geo='cma', share='businesses',
         perScale=100000, seriesCaution=True,
         note='NAICS 5415 only: IT consulting and contracting. Drives most of the change in tech businesses.',
         data=biz_5415),
    dict(id='all_businesses', library='Businesses', name='All businesses with employees', unit='businesses',
         short='businesses', source=SRC['cbc'], rating=4.4, geo='cma', perScale=100000,
         note='Every employer in the metro area. The denominator for "share of businesses".',
         data=biz_all),
    dict(id='vc_deals', library='Money', name='VC deals', unit='deals', short='VC deals',
         source=SRC['cvca'], rating=3.2, geo='municipal', perScale=100000,
         note='Count of venture capital deals in the city (municipality, not metro area). Waterloo = '
              'Kitchener + Waterloo. Only 2023 to 2025: earlier reports are paywalled.',
         data=deals),
    dict(id='vc_dollars', library='Money', name='VC dollars', unit='$M CAD', short='VC $M',
         source=SRC['cvca'], rating=2.0, geo='municipal', perScale=100000,
         note='Dollars invested, millions CAD, nominal. Context only: one megadeal can swing a year. 2023 '
              'dollars are missing for Waterloo and Ottawa (garbled in the archived PDF), and are left blank.',
         data=dollars),
]


def pack(v):
    data = v.pop('data')
    out = {}
    for place in PLACES.values():
        pts = data.get(place, {})
        if pts:
            out[place] = {str(y): pts[y] for y in sorted(pts)}
    v['values'] = out
    years = sorted({int(y) for s in out.values() for y in s})
    v['years'] = [years[0], years[-1]]
    if v.pop('census', False):
        v['censusYears'] = sorted(set(census_years['Calgary']))
    return v


payload = {
    'study': {
        'number': 2,
        'title': "Is Calgary Canada's Fastest-Growing Tech City?",
        'slug': 'is-calgary-canadas-fastest-growing-tech-city',
    },
    'subject': 'Calgary',
    'places': list(PLACES.values()),
    'cities': CITIES,
    'periods': [{'from': 2019.7, 'to': 2021.6, 'label': 'COVID era'}],
    'variables': [pack(v) for v in VARS],
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes, {len(VARS)} variables)')
