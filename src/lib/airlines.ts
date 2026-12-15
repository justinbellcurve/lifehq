/*
 * Airline ICAO → IATA codes and names, for showing imported flights as "AC 1908". Covers the main
 * carriers; an unknown ICAO code is shown as it is.
 */
const AIRLINES: Record<string, [iata: string, name: string]> = {
  // North America
  ACA: ["AC", "Air Canada"], ROU: ["RV", "Air Canada Rouge"], JZA: ["QK", "Air Canada Jazz"], WJA: ["WS", "WestJet"],
  WEN: ["WR", "WestJet Encore"], WSW: ["WO", "Swoop"], POE: ["PD", "Porter"], TSC: ["TS", "Air Transat"], FLE: ["F8", "Flair"],
  SWG: ["WG", "Sunwing"], PCO: ["8P", "Pacific Coastal"], CRQ: ["7F", "First Air"], MAL: ["MO", "Calm Air"],
  AAL: ["AA", "American"], UAL: ["UA", "United"], DAL: ["DL", "Delta"], SWA: ["WN", "Southwest"], JBU: ["B6", "JetBlue"],
  ASA: ["AS", "Alaska"], NKS: ["NK", "Spirit"], FFT: ["F9", "Frontier"], AAY: ["G4", "Allegiant"], HAL: ["HA", "Hawaiian"],
  SCX: ["SY", "Sun Country"], ENY: ["MQ", "Envoy"], SKW: ["OO", "SkyWest"], RPA: ["YX", "Republic"], ASH: ["YV", "Mesa"],
  JIA: ["OH", "PSA"], PDT: ["PT", "Piedmont"], EDV: ["9E", "Endeavor"], GJS: ["G7", "GoJet"], QXE: ["QX", "Horizon"],
  AMX: ["AM", "Aeroméxico"], VIV: ["VB", "Viva Aerobus"], VOI: ["Y4", "Volaris"], BWA: ["BW", "Caribbean Airlines"],
  // Caribbean, Central & South America
  CMP: ["CM", "Copa"], AVA: ["AV", "Avianca"], LRC: ["LR", "Avianca Costa Rica"], TAI: ["TA", "Avianca El Salvador"],
  LAN: ["LA", "LATAM"], TAM: ["JJ", "LATAM Brasil"], GLO: ["G3", "Gol"], AZU: ["AD", "Azul"], ARG: ["AR", "Aerolíneas Argentinas"],
  JAT: ["JA", "JetSMART"], BHS: ["UP", "Bahamasair"], CAY: ["KX", "Cayman Airways"], WIA: ["8W", "Winair"],
  // Europe
  AUA: ["OS", "Austrian"], DLH: ["LH", "Lufthansa"], DLA: ["EN", "Air Dolomiti"], CLH: ["CL", "Lufthansa CityLine"],
  EWG: ["EW", "Eurowings"], SWR: ["LX", "Swiss"], BEL: ["SN", "Brussels Airlines"], BAW: ["BA", "British Airways"],
  CFE: ["BA", "BA CityFlyer"], VIR: ["VS", "Virgin Atlantic"], EIN: ["EI", "Aer Lingus"], RYR: ["FR", "Ryanair"],
  EZY: ["U2", "easyJet"], EJU: ["EC", "easyJet Europe"], AFR: ["AF", "Air France"], KLM: ["KL", "KLM"], HOP: ["A5", "HOP!"],
  IBE: ["IB", "Iberia"], IBS: ["I2", "Iberia Express"], VLG: ["VY", "Vueling"], AEA: ["UX", "Air Europa"],
  TAP: ["TP", "TAP Air Portugal"], ITY: ["AZ", "ITA Airways"], SAS: ["SK", "SAS"], FIN: ["AY", "Finnair"],
  ICE: ["FI", "Icelandair"], NOZ: ["DY", "Norwegian"], LOT: ["LO", "LOT"], CSA: ["OK", "Czech Airlines"],
  WZZ: ["W6", "Wizz Air"], LGL: ["LG", "Luxair"], AEE: ["A3", "Aegean"], THY: ["TK", "Turkish Airlines"],
  PGT: ["PC", "Pegasus"], CTN: ["OU", "Croatia Airlines"], ROT: ["RO", "TAROM"], TVS: ["QS", "Smartwings"],
  CXI: ["XC", "Corendon"], CFG: ["DE", "Condor"], TOM: ["BY", "TUI Airways"], EXS: ["LS", "Jet2"],
  // Middle East, Africa, Asia, Oceania
  UAE: ["EK", "Emirates"], QTR: ["QR", "Qatar Airways"], ETD: ["EY", "Etihad"], ELY: ["LY", "El Al"], SVA: ["SV", "Saudia"],
  RJA: ["RJ", "Royal Jordanian"], MSR: ["MS", "EgyptAir"], RAM: ["AT", "Royal Air Maroc"], ETH: ["ET", "Ethiopian"],
  KQA: ["KQ", "Kenya Airways"], SAA: ["SA", "South African"], AIC: ["AI", "Air India"], IGO: ["6E", "IndiGo"],
  SIA: ["SQ", "Singapore Airlines"], CPA: ["CX", "Cathay Pacific"], JAL: ["JL", "Japan Airlines"], ANA: ["NH", "ANA"],
  KAL: ["KE", "Korean Air"], AAR: ["OZ", "Asiana"], CAL: ["CI", "China Airlines"], EVA: ["BR", "EVA Air"],
  CCA: ["CA", "Air China"], CES: ["MU", "China Eastern"], CSN: ["CZ", "China Southern"], THA: ["TG", "Thai Airways"],
  MAS: ["MH", "Malaysia Airlines"], GIA: ["GA", "Garuda"], PAL: ["PR", "Philippine Airlines"], VJC: ["VJ", "VietJet"],
  HVN: ["VN", "Vietnam Airlines"], AXM: ["AK", "AirAsia"], QFA: ["QF", "Qantas"], VOZ: ["VA", "Virgin Australia"],
  JST: ["JQ", "Jetstar"], ANZ: ["NZ", "Air New Zealand"], FJI: ["FJ", "Fiji Airways"],
};

/** "ACA" → { code: "AC", name: "Air Canada" }; unknown codes come back as given. */
export function airlineFromIcao(icao: string): { code: string; name?: string } {
  const hit = AIRLINES[icao.trim().toUpperCase()];
  return hit ? { code: hit[0], name: hit[1] } : { code: icao.trim().toUpperCase() };
}

/** "AC1908", "ac 1908" → "AC 1908" (for display and matching). */
export const normalizeFlightNumber = (v: string) =>
  v
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/^([A-Z0-9]{2}?[A-Z]?)(\d+[A-Z]?)$/, "$1 $2")
    .trim();
