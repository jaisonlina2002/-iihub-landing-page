/**
 * Indian places, for matching a post's location ("Chennai", "IIT Madras, Chennai",
 * "Tamil Nadu") and for reading "around Trichy" in an alert.
 *
 * State-level matching works today. Radius matching ("within 50 km") is Phase 2:
 * give a city a `lat` and `lng` here, and a `near` condition can use them. Nothing
 * else has to change, because every place goes through resolvePlace().
 */
export interface Place {
  /** The common name, lower-case ("trichy"), or null when only a state is known. */
  city: string | null;
  /** The state or union territory, lower-case ("tamil nadu"), or null. */
  state: string | null;
  /** Phase 2: where the city is. */
  lat?: number;
  lng?: number;
}

/** Lower-case name and the spellings people use for it. */
const STATES: Record<string, string[]> = {
  'andhra pradesh': ['ap'],
  'arunachal pradesh': [],
  assam: [],
  bihar: [],
  chhattisgarh: ['chattisgarh'],
  goa: [],
  gujarat: [],
  haryana: [],
  'himachal pradesh': ['hp'],
  jharkhand: [],
  karnataka: [],
  kerala: [],
  'madhya pradesh': ['mp'],
  maharashtra: [],
  manipur: [],
  meghalaya: [],
  mizoram: [],
  nagaland: [],
  odisha: ['orissa'],
  punjab: [],
  rajasthan: [],
  sikkim: [],
  'tamil nadu': ['tamilnadu', 'tn'],
  telangana: [],
  tripura: [],
  'uttar pradesh': ['up'],
  uttarakhand: ['uttaranchal'],
  'west bengal': ['wb'],
  delhi: ['new delhi', 'delhi ncr', 'ncr'],
  chandigarh: [],
  puducherry: ['pondicherry', 'pondy'],
  'jammu and kashmir': ['jammu & kashmir', 'j&k'],
  ladakh: [],
};

/** state -> "city|alias|alias, city, ..." */
const CITIES_BY_STATE: Record<string, string> = {
  'tamil nadu':
    'chennai|madras, coimbatore|kovai, madurai, trichy|tiruchirappalli|tiruchi|trichirappalli, srirangam, salem, tirunelveli|nellai, tiruppur|tirupur, erode, vellore, thoothukudi|tuticorin, thanjavur|tanjore, dindigul, hosur, kanchipuram|kancheepuram, kumbakonam, nagercoil, karur, cuddalore, namakkal, sivakasi, pollachi, ooty|udhagamandalam, kanyakumari, pudukkottai, ramanathapuram|rameswaram, krishnagiri, dharmapuri, tiruvannamalai, villupuram, perambalur, ariyalur, theni, sivaganga, virudhunagar, nagapattinam, tiruvarur, karaikudi, chengalpattu, sriperumbudur, avadi, tambaram',
  karnataka: 'bengaluru|bangalore|blr, mysuru|mysore, hubballi|hubli, dharwad, mangaluru|mangalore, belagavi|belgaum, kalaburagi|gulbarga, davangere, ballari|bellary, shivamogga|shimoga, tumakuru|tumkur, udupi, hassan, manipal, surathkal',
  kerala: 'thiruvananthapuram|trivandrum, kochi|cochin|ernakulam, kozhikode|calicut, thrissur|trichur, kollam, kannur, alappuzha|alleppey, palakkad|palghat, kottayam, malappuram, kasaragod, idukki, wayanad, pathanamthitta',
  telangana: 'hyderabad|secunderabad, warangal, nizamabad, karimnagar, khammam, mahbubnagar, ramagundam',
  'andhra pradesh': 'visakhapatnam|vizag|vishakhapatnam, vijayawada, guntur, tirupati, nellore, kurnool, rajahmundry|rajamahendravaram, kakinada, anantapur, kadapa|cuddapah, amaravati, ongole, srikakulam',
  maharashtra: 'mumbai|bombay, pune|poona, nagpur, nashik|nasik, aurangabad|chhatrapati sambhajinagar, thane, navi mumbai, solapur, kolhapur, amravati, nanded, sangli, jalgaon, akola, latur, ahmednagar|ahilyanagar, satara, ratnagiri, lonavala',
  gujarat: 'ahmedabad, surat, vadodara|baroda, rajkot, gandhinagar, bhavnagar, jamnagar, junagadh, anand, bharuch, mehsana, morbi, vapi',
  rajasthan: 'jaipur, jodhpur, udaipur, kota, ajmer, bikaner, alwar, bhilwara, pilani, sikar',
  'uttar pradesh': 'lucknow, kanpur, varanasi|banaras|benares, agra, prayagraj|allahabad, ghaziabad, noida|greater noida, meerut, bareilly, aligarh, gorakhpur, mathura, jhansi, moradabad, saharanpur, firozabad',
  delhi: 'delhi|new delhi|dilli',
  haryana: 'gurugram|gurgaon, faridabad, panipat, ambala, hisar, rohtak, karnal, sonipat, kurukshetra, panchkula',
  punjab: 'ludhiana, amritsar, jalandhar, patiala, mohali|sas nagar, bathinda, pathankot, ropar|rupnagar',
  chandigarh: 'chandigarh',
  'west bengal': 'kolkata|calcutta, howrah, durgapur, asansol, siliguri, kharagpur, haldia, kalyani, darjeeling, bardhaman|burdwan, shantiniketan',
  odisha: 'bhubaneswar, cuttack, rourkela, berhampur, sambalpur, puri, balasore',
  bihar: 'patna, gaya, bhagalpur, muzaffarpur, darbhanga, purnia, arrah',
  jharkhand: 'ranchi, jamshedpur, dhanbad, bokaro, hazaribagh, deoghar',
  chhattisgarh: 'raipur, bhilai, bilaspur, durg, korba, raigarh',
  'madhya pradesh': 'bhopal, indore, gwalior, jabalpur, ujjain, sagar, rewa, satna',
  assam: 'guwahati, dibrugarh, silchar, jorhat, tezpur, nagaon',
  goa: 'panaji|panjim, margao, vasco da gama|vasco, mapusa',
  uttarakhand: 'dehradun, haridwar, roorkee, haldwani, rishikesh, nainital, pantnagar',
  'himachal pradesh': 'shimla, solan, dharamshala, mandi, kullu, manali, hamirpur',
  puducherry: 'puducherry|pondicherry|pondy, karaikal',
  'jammu and kashmir': 'srinagar, jammu, anantnag, baramulla',
  ladakh: 'leh, kargil',
  meghalaya: 'shillong',
  manipur: 'imphal',
  tripura: 'agartala',
  nagaland: 'kohima, dimapur',
  mizoram: 'aizawl',
  sikkim: 'gangtok',
  'arunachal pradesh': 'itanagar',
};

const norm = (value: string) => value.toLowerCase().replace(/[.]/g, '').replace(/\s+/g, ' ').trim();

/** Lower-case alias -> canonical name. */
const STATE_OF_ALIAS = new Map<string, string>();
/** Lower-case alias -> { canonical city, state }. */
const CITY_OF_ALIAS = new Map<string, { city: string; state: string }>();

for (const [state, aliases] of Object.entries(STATES)) {
  STATE_OF_ALIAS.set(state, state);
  for (const alias of aliases) STATE_OF_ALIAS.set(norm(alias), state);
}
for (const [state, list] of Object.entries(CITIES_BY_STATE)) {
  for (const entry of list.split(',')) {
    const names = entry.split('|').map(norm).filter(Boolean);
    const canonical = names[0];
    if (!canonical) continue;
    for (const name of names) if (!CITY_OF_ALIAS.has(name)) CITY_OF_ALIAS.set(name, { city: canonical, state });
  }
}

/** The canonical lower-case name of a state, or null when the text is not one. */
export function stateOf(text: string): string | null {
  return STATE_OF_ALIAS.get(norm(text)) ?? null;
}

/** The canonical city and its state, or null when the text is not a known city. */
export function knownCity(text: string): { city: string; state: string } | null {
  return CITY_OF_ALIAS.get(norm(text)) ?? null;
}

/** All state names, for the screen's pickers and tests. */
export const STATE_NAMES: readonly string[] = Object.keys(STATES);

/** City centre coordinates (lat/lng) for radius matching. Keys are canonical lower-case city names. */
export const CITY_COORDS: Record<string, [number, number]> = {
  chennai: [13.0827, 80.2707], coimbatore: [11.0168, 76.9558], madurai: [9.9252, 78.1198],
  trichy: [10.7905, 78.7047], srirangam: [10.8626, 78.6860], salem: [11.6643, 78.1460],
  tirunelveli: [8.7139, 77.7567], tiruppur: [11.1085, 77.3411], erode: [11.3410, 77.7172],
  vellore: [12.9165, 79.1325], thoothukudi: [8.7645, 78.1566], thanjavur: [10.7870, 79.1378],
  dindigul: [10.3673, 77.9803], hosur: [12.7409, 77.8253], kanchipuram: [12.8342, 79.7036],
  kumbakonam: [10.9600, 79.3880], nagercoil: [8.1800, 77.4320], karur: [10.9600, 78.0760],
  cuddalore: [11.7480, 79.7714], pollachi: [10.6540, 77.0070], ooty: [11.4102, 76.6950],
  kanyakumari: [8.0885, 77.5385], bengaluru: [12.9716, 77.5946], mysuru: [12.2958, 76.6394],
  hubballi: [15.3647, 75.4119], mangaluru: [12.9141, 74.8560], thiruvananthapuram: [8.5241, 76.9366],
  kochi: [9.9312, 76.2673], kozhikode: [11.2588, 75.7804], thrissur: [10.5276, 76.2144],
  kollam: [8.8932, 76.6141], hyderabad: [17.3850, 78.4867], warangal: [17.9689, 79.5941],
  visakhapatnam: [17.6868, 83.2185], vijayawada: [16.5062, 80.6480], tirupati: [13.6288, 79.4192],
  mumbai: [19.0760, 72.8777], pune: [18.5204, 73.8567], nagpur: [21.1458, 79.0882],
  nashik: [19.9975, 73.7898], ahmedabad: [23.0225, 72.5714], surat: [21.1702, 72.8311],
  jaipur: [26.9124, 75.7873], lucknow: [26.8467, 80.9462], delhi: [28.7041, 77.1025],
  kolkata: [22.5726, 88.3639], bhubaneswar: [20.2961, 85.8245], patna: [25.5941, 85.1376],
  ranchi: [23.3441, 85.3096], raipur: [21.2514, 81.6296], bhopal: [23.2599, 77.4126],
  indore: [22.7196, 75.8577], guwahati: [26.1445, 91.7362], panaji: [15.4909, 73.8278],
  dehradun: [30.3165, 78.0322], shimla: [31.1048, 77.1734], puducherry: [11.9416, 79.8083],
  srinagar: [34.0837, 74.7973], chandigarh: [30.7333, 76.7794], kohima: [25.6751, 94.1086],
  gangtok: [27.3314, 88.6137], itanagar: [27.0844, 93.6053], shillong: [25.5788, 91.8933],
};

/** Coordinates for a canonical city name, or null when unknown. */
export function coordsFor(city: string | null | undefined): { lat: number; lng: number } | null {
  if (!city) return null;
  const c = CITY_COORDS[city.toLowerCase()];
  return c ? { lat: c[0], lng: c[1] } : null;
}

/** Haversine distance in km between two coordinates. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(s));
}

/** Canonical city names whose centre is within radiusKm of the centre city (bounded, sorted). */
export function citiesWithin(city: string, radiusKm: number): string[] {
  const centre = coordsFor(city);
  if (!centre) return [];
  const out: string[] = [];
  for (const [name, coord] of Object.entries(CITY_COORDS)) {
    if (distanceKm(centre, { lat: coord[0], lng: coord[1] }) <= radiusKm) out.push(name);
  }
  return out.sort();
}

/**
 * Where a piece of free text is: "IIT Madras, Chennai" gives Chennai, Tamil Nadu;
 * "Tamil Nadu" gives the state only; "Block C, Room 12" gives nothing. The pieces
 * are tried from the last (usually the most general) back to the first, and a
 * city also gives its state.
 */
export function resolvePlace(text: string | null | undefined): Place {
  const raw = (text ?? '').slice(0, 200);
  if (!raw.trim()) return { city: null, state: null };
  return resolvePlaceInner(raw);
}

/** Like resolvePlace, plus city-centre coordinates when known (for radius matching). */
export function resolvePlaceWithCoords(text: string | null | undefined): Place {
  const place = resolvePlace(text);
  const coords = coordsFor(place.city);
  return { ...place, ...(coords ?? {}) };
}

function resolvePlaceInner(raw: string): Place {
  const parts = raw.split(/[,;/|()\-–]/).map(norm).filter(Boolean);
  let city: string | null = null;
  let state: string | null = null;
  for (const part of [norm(raw), ...parts.slice().reverse()]) {
    const c = knownCity(part);
    if (c && !city) {
      city = c.city;
      state ??= c.state;
    }
    const s = stateOf(part);
    if (s && !state) state = s;
  }
  // A city name inside a longer piece: "iit madras chennai", "chennai campus".
  if (!city) {
    for (const part of parts.slice().reverse()) {
      for (const word of part.split(' ')) {
        const c = knownCity(word);
        if (c) {
          city = c.city;
          state ??= c.state;
          break;
        }
      }
      if (city) break;
    }
  }
  return { city, state };
}
