// Builds src/data/airports.json from OurAirports (public domain: https://ourairports.com/data/), with IANA time
// zones from mwgg/Airports (MIT: https://github.com/mwgg/Airports). Keeps airports with an IATA code and
// scheduled service (large + medium), large ones first. Row: [iata, name, city, country, lat, lon, large, tz].
// Run: node scripts/build-airports.mjs
import { writeFileSync } from "node:fs";

const SOURCE = "https://davidmegginson.github.io/ourairports-data";

// Where OurAirports' municipality is a suburb or district, the city people fly "to".
const CITY = {
  PTY: "Panama City", NRT: "Tokyo", HND: "Tokyo", KIX: "Osaka", ICN: "Seoul", GMP: "Seoul", CDG: "Paris", ORY: "Paris",
  BVA: "Paris", SYD: "Sydney", MEX: "Mexico City", EZE: "Buenos Aires", GRU: "São Paulo", GIG: "Rio de Janeiro",
  BKK: "Bangkok", DMK: "Bangkok", CGK: "Jakarta", MNL: "Manila", KUL: "Kuala Lumpur", PVG: "Shanghai", PEK: "Beijing",
  PKX: "Beijing", CAN: "Guangzhou", TPE: "Taipei", SIN: "Singapore", DEL: "Delhi", BOM: "Mumbai", LGW: "London",
  STN: "London", LTN: "London", LCY: "London", LHR: "London", SAW: "Istanbul", IST: "Istanbul", AMS: "Amsterdam",
  FRA: "Frankfurt", MUC: "Munich", BER: "Berlin", ZRH: "Zurich", GVA: "Geneva", BRU: "Brussels", CPH: "Copenhagen",
  ARN: "Stockholm", OSL: "Oslo", HEL: "Helsinki", MXP: "Milan", LIN: "Milan", BGY: "Milan", FCO: "Rome", CIA: "Rome",
  VCE: "Venice", BCN: "Barcelona", MAD: "Madrid", DUB: "Dublin", KEF: "Reykjavík", EWR: "Newark", JFK: "New York",
  LGA: "New York", IAD: "Washington", DCA: "Washington", BWI: "Baltimore", SFO: "San Francisco", SEA: "Seattle",
  YUL: "Montréal", YVR: "Vancouver", YOW: "Ottawa", YYC: "Calgary", YEG: "Edmonton", SJO: "San José", LIR: "Liberia",
  CUN: "Cancún", PUJ: "Punta Cana", SDQ: "Santo Domingo", HAV: "Havana", BOG: "Bogotá", LIM: "Lima", SCL: "Santiago",
  DXB: "Dubai", DOH: "Doha", AUH: "Abu Dhabi", JNB: "Johannesburg", CPT: "Cape Town", MEL: "Melbourne", AKL: "Auckland",
  ATH: "Athens", ADB: "İzmir", ANU: "St. John's", DPS: "Denpasar", EDI: "Edinburgh", KRK: "Kraków", LJU: "Ljubljana",
  LYS: "Lyon", MRS: "Marseille", OTP: "Bucharest", TIA: "Tirana", ZAG: "Zagreb", TRN: "Turin", VRN: "Verona",
  TRS: "Trieste", MVD: "Montevideo", NGO: "Nagoya", ISB: "Islamabad", MFM: "Macau", LEJ: "Leipzig", CGN: "Cologne",
  FLR: "Florence", GOA: "Genoa", NAP: "Naples", BSL: "Basel", GRZ: "Graz", MZT: "Mazatlán", BJX: "León", LIL: "Lille",
  OSR: "Ostrava", SKP: "Skopje", WMI: "Warsaw", DJE: "Djerba", SDJ: "Sendai", KNO: "Medan", NCE: "Nice", ALC: "Alicante",
};

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ""])));
}

const get = async (file) => parseCsv(await (await fetch(`${SOURCE}/${file}`)).text());
const [airports, countries, zones] = await Promise.all([
  get("airports.csv"),
  get("countries.csv"),
  fetch("https://raw.githubusercontent.com/mwgg/Airports/master/airports.json").then((r) => r.json()),
]);
const withTz = Object.values(zones).filter((z) => z.tz);
const tzByIcao = new Map(withTz.map((z) => [z.icao, z.tz]));
const tzByIata = new Map(withTz.filter((z) => z.iata).map((z) => [z.iata, z.tz]));
// Not in mwgg: the nearest airport that has a zone (same region in practice).
const nearestTz = (lat, lon) => {
  let best, bestD = Infinity;
  for (const z of withTz) {
    const d = (z.lat - lat) ** 2 + ((z.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) [best, bestD] = [z.tz, d];
  }
  return best;
};
const countryName = Object.fromEntries(countries.map((c) => [c.code, c.name]));

// "Toronto Pearson International Airport" → "Toronto Pearson"
const shortName = (n) => n.replace(/\s+(International\s+)?(Airport|Airfield|Aerodrome)$/i, "").replace(/\s+International$/i, "") || n;
// "Sydney (Mascot)" → "Sydney"
const cleanCity = (m) => m.replace(/\s*\(.*\)\s*$/, "").split(/\s*[/,]\s*/)[0].trim();

const seen = new Set();
const rows = airports
  .filter((a) => /^[A-Z]{3}$/.test(a.iata_code) && a.scheduled_service === "yes" && (a.type === "large_airport" || a.type === "medium_airport"))
  .sort((a, b) => (a.type === b.type ? a.iata_code.localeCompare(b.iata_code) : a.type === "large_airport" ? -1 : 1))
  .filter((a) => !seen.has(a.iata_code) && seen.add(a.iata_code))
  .map((a) => [
    a.iata_code,
    shortName(a.name),
    CITY[a.iata_code] ?? (cleanCity(a.municipality) || shortName(a.name)),
    countryName[a.iso_country] ?? a.iso_country,
    Math.round(Number(a.latitude_deg) * 1000) / 1000,
    Math.round(Number(a.longitude_deg) * 1000) / 1000,
    a.type === "large_airport" ? 1 : 0,
    tzByIcao.get(a.icao_code || a.ident) ?? tzByIata.get(a.iata_code) ?? nearestTz(Number(a.latitude_deg), Number(a.longitude_deg)),
  ]);

const out = new URL("../src/data/airports.json", import.meta.url);
writeFileSync(out, JSON.stringify(rows).replace(/\],\[/g, "],\n["));
console.log(`${rows.length} airports → ${out.pathname}`);
