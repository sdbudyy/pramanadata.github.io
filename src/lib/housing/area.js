// "What Does Your Area Look Like?": figures for nine parts of the city, and the
// community search. Built by research/03-calgary-housing/scripts/step5_community_lookup.py.
import { f } from './charts.js';

const TYPES = ['Detached', 'Semi and duplex', 'Townhouse', 'Condo apartment'];
const H = 'var(--accent)', C = 'var(--info)', G = '#7F9796';
const PEOPLE = 23.4; // population growth, 2018 to 2025, %
const STRADDLE = ['Huntington Hills', 'Livingston', 'Tuxedo Park', 'Highland Park', 'Thorncliffe', 'Beddington Heights'];

// Each home type: [% more homes, % real price change, 1 if a close call], or 0 when there are too few.
export const A={'NE established':[[0,23],[7,22],[7,26],[18,-5,1]],'NE new suburbs':[[44,21],[117,22],[84,16],[60,14]],'NW established':[[0,17],[11,11],[6,16],[9,-4,1]],'NW new suburbs':[[15,16],[65,17],[35,15],[51,10]],'SE established':[[0,22],[2,23],[3,25],[8,13]],'SE new suburbs':[[28,17],[61,19],[54,17],[67,15]],'SW established':[[0,16],[13,5,1],[4,12],[3,-2,1]],'SW new suburbs':[[21,14,1],[87,12],[79,11],[37,10]],'Downtown and Beltline':[0,0,0,[9,-14,1]]};
// Communities in each area: [examples, all].
export const N={"Downtown and Beltline": [["Beltline", "Downtown East Village", "Downtown West End", "Chinatown", "Eau Claire", "Downtown Commercial Core"], ["Beltline", "Chinatown", "Downtown Commercial Core", "Downtown East Village", "Downtown West End", "Eau Claire"]], "NE established": [["Martindale", "Whitehorn", "Temple", "Harvest Hills", "Pineridge", "Rundle"], ["Abbeydale", "Bridgeland/Riverside", "Castleridge", "Crescent Heights", "Falconridge", "Greenview", "Harvest Hills", "Marlborough", "Marlborough Park", "Martindale", "Mayland Heights", "Monterey Park", "Pineridge", "Renfrew", "Rundle", "Temple", "Tuxedo Park", "Vista Heights", "Whitehorn", "Winston Heights/Mountview"]], "NE new suburbs": [["Saddle Ridge", "Coventry Hills", "Cornerstone", "Skyview Ranch", "Taradale", "Livingston"], ["Cityscape", "Coral Springs", "Cornerstone", "Country Hills Village", "Coventry Hills", "Homestead", "Huxley", "Keystone Hills", "Lewisburg", "Livingston", "Redstone", "Saddle Ridge", "Skyview Ranch", "Taradale"]], "NW established": [["Edgemont", "Varsity", "Huntington Hills", "Beddington Heights", "Bowness", "Hidden Valley"], ["Banff Trail", "Beddington Heights", "Bowness", "Brentwood", "Cambrian Heights", "Capitol Hill", "Charleswood", "Citadel", "Collingwood", "Country Hills", "Dalhousie", "Edgemont", "Greenwood/Greenbriar", "Hawkwood", "Hidden Valley", "Highland Park", "Highwood", "Hillhurst", "Hounsfield Heights/Briar Hill", "Huntington Hills", "MacEwan Glen", "Montgomery", "Mount Pleasant", "North Haven", "North Haven Upper", "Parkdale", "Point McKay", "Ranchlands", "Rosedale", "Rosemont", "Sandstone Valley", "Scenic Acres", "Silver Springs", "St. Andrews Heights", "Sunnyside", "Thorncliffe", "University Heights", "Varsity", "West Hillhurst"]], "NW new suburbs": [["Panorama Hills", "Tuscany", "Evanston", "Sage Hill", "Royal Oak", "Arbour Lake"], ["Arbour Lake", "Carrington", "Evanston", "Glacier Ridge", "Hamptons", "Haskayne", "Kincora", "Moraine", "Nolan Hill", "Panorama Hills", "Rocky Ridge", "Royal Oak", "Sage Hill", "Sherwood", "Tuscany", "University District", "Valley Ridge"]], "SE established": [["Douglasdale/Glen", "McKenzie Lake", "Lake Bonavista", "Dover", "Riverbend", "Acadia"], ["Acadia", "Albert Park/Radisson Heights", "Bonavista Downs", "Deer Ridge", "Deer Run", "Diamond Cove", "Douglasdale/Glen", "Dover", "Erin Woods", "Fairview", "Forest Heights", "Forest Lawn", "Inglewood", "Lake Bonavista", "Maple Ridge", "McKenzie Lake", "Midnapore", "Ogden", "Parkland", "Penbrooke Meadows", "Queensland", "Ramsay", "Red Carpet", "Riverbend", "Southview", "Sundance", "Willow Park"]], "SE new suburbs": [["Cranston", "Mahogany", "McKenzie Towne", "Auburn Bay", "Copperfield", "Legacy"], ["Applewood Park", "Auburn Bay", "Belvedere", "Chaparral", "Copperfield", "Cranston", "Hotchkiss", "Legacy", "Mahogany", "McKenzie Towne", "New Brighton", "Rangeview", "Ricardo Ranch", "Seton", "Walden", "Wolf Willow"]], "SW established": [["Signal Hill", "Woodbine", "Shawnessy", "Killarney/Glengarry", "Canyon Meadows", "Somerset"], ["Altadore", "Bankview", "Bayview", "Bel-Aire", "Braeside", "Britannia", "Canyon Meadows", "Cedarbrae", "Chinook Park", "Christie Park", "Cliff Bungalow", "Coach Hill", "Eagle Ridge", "Elbow Park", "Elboya", "Erlton", "Garrison Woods", "Glamorgan", "Glenbrook", "Glendale", "Haysboro", "Kelvin Grove", "Killarney/Glengarry", "Kingsland", "Lakeview", "Lincoln Park", "Lower Mount Royal", "Manchester", "Mayfair", "Meadowlark Park", "Millrise", "Mission", "North Glenmore Park", "Oakridge", "Palliser", "Parkhill", "Patterson", "Pump Hill", "Richmond", "Rideau Park", "Rosscarrock", "Roxboro", "Rutland Park", "Scarboro", "Scarboro/Sunalta West", "Shaganappi", "Shawnee Slopes", "Shawnessy", "Signal Hill", "Somerset", "South Calgary", "Southwood", "Spruce Cliff", "Strathcona Park", "Sunalta", "Upper Mount Royal", "Westgate", "Wildwood", "Windsor Park", "Woodbine", "Woodlands"]], "SW new suburbs": [["Evergreen", "West Springs", "Bridlewood", "Springbank Hill", "Aspen Woods", "Silverado"], ["Alpine Park", "Aspen Woods", "Belmont", "Bridlewood", "Cougar Ridge", "Crestmont", "Currie Barracks", "Discovery Ridge", "Evergreen", "Garrison Green", "Medicine Hill", "Pine Creek", "Silverado", "Springbank Hill", "West Springs", "Yorkville"]]};
// Typical 2026 property tax, dollars.
const TAX = {"Downtown and Beltline":[5530,null,2840,2130],"NE established":[3700,2900,2220,1910],"NE new suburbs":[4560,3880,2900,1910],"NW established":[4860,4620,2940,2000],"NW new suburbs":[5210,4150,3100,2070],"SE established":[4340,2860,2380,1930],"SE new suburbs":[4820,3850,3000,2020],"SW established":[5230,5570,2920,1910],"SW new suburbs":[5520,4280,3390,2180]};

const sign = (p) => (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%';
const tone = (p) => (p >= 5 ? H : p < -5 ? C : G);
const bill = (v) => (v ? `<p>$${f(v)} property tax in 2026</p>` : '');

export const areaHtml = (a) => {
  const [some, all] = N[a];
  const more = all.length - some.length;
  return {
    about:
      `<p><b>Includes</b> ${some.join(', ')}${more > 0 ? ` and ${more} more` : ''}.</p>` +
      (more > 0 ? `<details><summary>See all ${all.length} communities</summary><p>${all.join(', ')}</p></details>` : ''),
    cards: TYPES.map((n, i) => {
      const r = A[a][i];
      if (!r) return `<div><h4>${n}</h4><p>Too few homes to judge.</p></div>`;
      const [h, p, close] = r;
      const verdict = `${p >= 5 ? 'Prices up' : p < -5 ? 'Prices down' : 'Prices flat'}. Homes grew ${h > PEOPLE ? 'faster' : 'slower'} than the population`;
      return `<div style="border-color:${tone(p)}"><h4>${n}</h4><b>${sign(p)}</b><p>price, after inflation</p><p>${h ? `+${h}% homes` : 'Under 1% more homes'}</p>${bill(TAX[a][i])}<p class="v">${verdict}${close ? '. A close call: a different start year or cut-off changes this.' : '.'}</p></div>`;
    }).join(''),
  };
};

export const communityHtml = ([n, a, list]) => ({
  about: `<p>Part of <b>${a}</b>.${STRADDLE.includes(n) ? ' This community crosses into another part of the city, but most of its addresses are here.' : ''}</p>`,
  cards: TYPES.map((t, i) => {
    const r = list[i];
    if (!r) return `<div><h4>${t}</h4><p>None here.</p></div>`;
    const [p, d, z, tax] = r;
    const wide = A[a][i];
    return `<div style="border-color:${p == null ? 'var(--line)' : tone(p)}"><h4>${t}</h4>${p == null ? '<p>Too few homes to give a fair price change.</p>' : `<b>${sign(p)}</b><p>price, after inflation</p>`}${p != null && wide ? `<p class="s">${a}: ${sign(wide[1])}</p>` : ''}<p>${d === 0 ? 'No change in homes' : `${f(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'} ${Math.abs(d) === 1 ? 'home' : 'homes'}`}<br><span class="s">${f(z)} there now</span></p>${bill(tax)}</div>`;
  }).join(''),
});
