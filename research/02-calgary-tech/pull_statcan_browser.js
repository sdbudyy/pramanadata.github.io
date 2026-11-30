/*
 * Pramana — Study 02 "Is Calgary Canada's fastest-growing tech city?"
 * Reproduce every Statistics Canada number used in the study.
 *
 * HOW TO RUN
 *   1. Open https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1410046701 in Chrome or Firefox.
 *   2. Open the developer console (F12 → Console).
 *   3. Paste this whole file and press Enter. It takes about 30 seconds.
 *   4. A file named pramana-study02-statcan-<date>.csv downloads. Compare it with the study's data files.
 *
 * WHY A BROWSER SCRIPT
 *   StatCan's Web Data Service (WDS) is public, but its firewall refuses requests from command-line
 *   scripts (HTTP 403). Running the same API calls from a normal browser tab works, and every
 *   request below is a documented WDS endpoint: https://www.statcan.gc.ca/en/developers/wds
 *
 * SAFETY CHECKS
 *   Member IDs are pinned and each is checked against its expected name. If StatCan renumbers a
 *   table, the script stops with a clear message instead of silently pulling the wrong series.
 *
 * NOT COVERED HERE
 *   The 2016 Census (table 98-400-X2016373) is on StatCan's older census site and has no WDS API.
 *   Its 8 values are listed in definitions.md with the table link.
 */
(async () => {
  const DOWNLOAD = true;            // set to false to only print a summary
  const WDS = '/t1/wds/rest/';
  if (!location.host.endsWith('statcan.gc.ca')) throw new Error('Run this on a www150.statcan.gc.ca page.');

  const post = async (ep, body) => {
    const r = await fetch(WDS + ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`StatCan returned HTTP ${r.status} for ${ep}. If 5xx, StatCan is down; try later.`);
    return r.json();
  };
  const meta = async pid => (await post('getCubeMetadata', [{ productId: pid }]))[0].object.dimension
    .map(d => Object.fromEntries(d.member.map(m => [m.memberId, m])));
  const check = (dim, id, re, what) => {
    const name = dim[id] && dim[id].memberNameEn;
    if (!name || !re.test(name)) throw new Error(`${what}: member ${id} is "${name}", expected ${re}. Table changed — update IDs.`);
  };
  const coord = (...ids) => ids.concat(Array(10 - ids.length).fill(0)).join('.');
  // Fetch series by coordinate; results are matched by coordinate (the API does not keep request order).
  const series = async (pid, coords, n) => {
    const back = Object.fromEntries(Object.entries(coords).map(([k, c]) => [c, k]));
    const out = {}, list = Object.values(coords);
    for (let i = 0; i < list.length; i += 50) {
      const res = await post('getDataFromCubePidCoordAndLatestNPeriods',
        list.slice(i, i + 50).map(c => ({ productId: pid, coordinate: c, latestN: n })));
      for (const x of res) {
        if (x.status !== 'SUCCESS') throw new Error(`WDS error in table ${pid}: ${JSON.stringify(x).slice(0, 200)}`);
        out[back[x.object.coordinate]] = x.object.vectorDataPoint.map(p => ({ ref: p.refPer.slice(0, 7), v: p.value, flag: p.statusCode || '' }));
      }
    }
    return out;
  };
  const rows = [];
  const add = (geo, period, metric, value, unit, table, flag = '') => rows.push([geo, period, metric, value, unit, table, flag]);
  const NAME = {
    Canada: /^Canada$/, Toronto: /^Toronto/, Montreal: /^Montr.al/, Vancouver: /^Vancouver/, Calgary: /^Calgary/,
    Edmonton: /^Edmonton/, 'Ottawa-Gatineau': /^Ottawa ?- ?Gatineau(?!.*part)/, 'Kitchener-Cambridge-Waterloo': /^Kitchener/
  };

  // 1. Population, July 1, 2021 CMA boundaries (17-10-0148-01)
  {
    const pid = 17100148, d = await meta(pid);
    const G = { Canada: 1, Toronto: 22, Montreal: 14, Vancouver: 44, Calgary: 37, Edmonton: 39, 'Ottawa-Gatineau': 15, 'Kitchener-Cambridge-Waterloo': 25 };
    for (const [g, id] of Object.entries(G)) check(d[0], id, NAME[g], 'Population geo');
    const s = await series(pid, Object.fromEntries(Object.entries(G).map(([g, id]) => [g, coord(id, 1, 1)])), 12);
    for (const g in s) for (const p of s[g]) if (+p.ref.slice(0, 4) >= 2016) add(g, p.ref.slice(0, 4), 'population', p.v, 'persons', '17-10-0148-01', p.flag);
  }

  // 2. LFS employment by occupation, CMAs: annual (14-10-0468-01) and 3-month moving average (14-10-0467-01)
  const LG = { Toronto: 19, Montreal: 11, Vancouver: 41, Calgary: 34, Edmonton: 36, 'Ottawa-Gatineau': 12, 'Kitchener-Cambridge-Waterloo': 22 };
  const LO = { total_employment: [1, /^Total employed/], noc212_applied_sci_ex_eng: [35, /applied sciences \(except engineering\)/],
               noc213_engineering: [36, /^Professional occupations in engineering/], noc22_technical_natapplsci: [37, /^Technical occupations related to natural/] };
  for (const [pid, table, n, label] of [[14100468, '14-10-0468-01', 12, 'annual'], [14100467, '14-10-0467-01', 140, '3mma']]) {
    const d = await meta(pid);
    for (const [g, id] of Object.entries(LG)) check(d[0], id, NAME[g], `LFS ${table} geo`);
    for (const [k, [id, re]] of Object.entries(LO)) check(d[1], id, re, `LFS ${table} occupation`);
    const c = {}; for (const g in LG) for (const k in LO) c[g + '|' + k] = coord(LG[g], LO[k][0], 1);
    const s = await series(pid, c, n);
    for (const key in s) {
      const [g, k] = key.split('|');
      for (const p of s[key]) if (+p.ref.slice(0, 4) >= 2016)
        add(g, label === 'annual' ? p.ref.slice(0, 4) : p.ref, `${k}${label === '3mma' ? '_3mma' : ''}`, p.v, 'thousands', table, p.flag);
    }
  }
  // Canada, annual (14-10-0416-01)
  {
    const pid = 14100416, d = await meta(pid);
    check(d[0], 1, /^Canada$/, 'LFS Canada geo'); check(d[1], 2, /^Employment$/, 'LFS characteristic'); check(d[3], 1, /^Total/, 'LFS gender');
    const CO = { total_employment: [1, /^Total, all occupations/], noc212_applied_sci_ex_eng: [17, /applied sciences \(exce/],
                 noc213_engineering: [18, /^Professional occupations in engineering/], noc22_technical_natapplsci: [19, /^Technical occupations related to natural/] };
    for (const [k, [id, re]] of Object.entries(CO)) check(d[2], id, re, 'LFS Canada occupation');
    const s = await series(pid, Object.fromEntries(Object.entries(CO).map(([k, [id]]) => [k, coord(1, 2, id, 1)])), 12);
    for (const k in s) for (const p of s[k]) if (+p.ref.slice(0, 4) >= 2016) add('Canada', p.ref.slice(0, 4), k, p.v, 'thousands', '14-10-0416-01', p.flag);
  }

  // 3. Census 2021, occupation unit groups (98-10-0449-01). Core tech = 21211 + 2122 + 2123.
  {
    const pid = 98100449, d = await meta(pid);
    const CG = { Canada: 1, Toronto: 100, Montreal: 37, Vancouver: 166, Calgary: 123, Edmonton: 126, 'Ottawa-Gatineau': 85, 'Kitchener-Cambridge-Waterloo': 78 };
    const CN = { all_occupations: [3, /^All occupations$/], noc21211_data_scientists: [134, /^21211 Data scientists/],
                 noc2122_computer_info_systems_prof: [135, /^2122 Computer and information systems/], noc2123_software_web_dev: [140, /^2123 Computer, software and Web/],
                 noc2120_architects_planners_surveyors: [127, /^2120 Architects/] };
    for (const [g, id] of Object.entries(CG)) check(d[0], id, NAME[g], 'Census geo');
    for (const [k, [id, re]] of Object.entries(CN)) check(d[4], id, re, 'Census occupation');
    check(d[5], 1, /^Total - Labour force status/, 'Census LF status'); check(d[5], 2, /^Employed$/, 'Census LF status');
    const c = {}; for (const g in CG) for (const k in CN) for (const lf of [1, 2]) c[`${g}|${k}|${lf}`] = coord(CG[g], 1, 1, 1, CN[k][0], lf);
    const s = await series(pid, c, 1);
    for (const key in s) {
      const [g, k, lf] = key.split('|');
      add(g, '2021', `${lf === '1' ? 'lf_total' : 'employed'}_${k}`, s[key][0].v, 'persons, May 2021', '98-10-0449-01', s[key][0].flag);
    }
  }

  // 4. Canadian Business Counts, businesses with employees, CMAs — one table per period
  {
    const BC = { '2020-06': 33100269, '2020-12': 33100306, '2021-06': 33100397, '2021-12': 33100495, '2022-06': 33100576, '2022-12': 33100663,
                 '2023-06': 33100719, '2023-12': 33100808, '2024-06': 33100763, '2024-12': 33100766, '2025-06': 33101016, '2025-12': 33101097, '2026-06': 33101176 };
    const CMA = { '535': 'Toronto', '462': 'Montreal', '933': 'Vancouver', '825': 'Calgary', '835': 'Edmonton', '505': 'Ottawa-Gatineau', '541': 'Kitchener-Cambridge-Waterloo' };
    const NA = { '5112': 'naics_5112_5132_software_publishers', '5132': 'naics_5112_5132_software_publishers',
                 '5182': 'naics_5182_hosting_data_processing', '5415': 'naics_5415_computer_systems_design' };
    for (const [per, pid] of Object.entries(BC)) {
      const d = await meta(pid);
      check(d[1], 1, /^Total, with employees/, `Business Counts ${per} size`); check(d[2], 1, /^Total, all industries/, `Business Counts ${per} NAICS`);
      const geo = Object.values(d[0]).filter(m => m.parentMemberId == null && CMA[m.classificationCode]);
      const nai = Object.values(d[2]).filter(m => NA[m.classificationCode]);
      if (geo.length !== 7 || new Set(nai.map(m => NA[m.classificationCode])).size !== 3) throw new Error(`Business Counts ${per}: unexpected geography/NAICS members.`);
      const c = {};
      for (const g of geo) for (const n of [...nai, { memberId: 1, classificationCode: 'total' }])
        c[`${CMA[g.classificationCode]}|${NA[n.classificationCode] || 'businesses_with_employees_total'}`] = coord(g.memberId, 1, n.memberId);
      const s = await series(pid, c, 1);
      const tid = String(pid).replace(/^(\d\d)(\d\d)(\d{4})$/, '$1-$2-$3-01');
      for (const key in s) { const [g, k] = key.split('|'); add(g, per, k, s[key][0].v, 'businesses with employees', tid, s[key][0].flag); }
    }
  }

  rows.sort((a, b) => (a[5] + a[0] + a[1] + a[2]).localeCompare(b[5] + b[0] + b[1] + b[2]));
  const csv = ['geo,period,metric,value,unit,table,status_flag', ...rows.map(r => r.map(x => /[",]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x).join(','))].join('\n');
  window.pramanaStudy02 = { rows, csv };
  const byTable = rows.reduce((o, r) => (o[r[5]] = (o[r[5]] || 0) + 1, o), {});
  console.table(byTable);
  if (DOWNLOAD) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `pramana-study02-statcan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }
  console.log(`Done: ${rows.length} rows. ${rows.filter(r => r[6]).length} carry a StatCan quality/suppression flag.`);
  return { rows: rows.length, byTable };
})();
