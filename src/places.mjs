// Turns a phone's GPS position into "Kolathur, Salem", for the City or area field.
// Uses OpenStreetMap's free Nominatim lookup: no key, but at most one request a second,
// and the page must credit OpenStreetMap (web/src/lib/location.tsx does).
const URL_ = "https://nominatim.openstreetmap.org/reverse";
const HEADERS = { "User-Agent": "shop-location-lookup/1.0" }; // Nominatim refuses requests without one
const MAX_WAITING = 5;

// The part of town a customer would recognise, then the city or district.
export function placeName(a = {}) {
  const known = (v) => v && !/^(zone|ward)\b/i.test(v); // council zones mean nothing to customers
  const district = String(a.state_district || a.county || "").replace(/ district$/i, "");
  const area = [a.suburb, a.neighbourhood].find(known);
  const parts = a.city ? [area, a.city] : [a.town || a.village || area || a.hamlet, district || a.state];
  return [...new Set(parts.filter(Boolean))].join(", ").slice(0, 120);
}

export function makePlaces({ fetchImpl = fetch, gapMs = 1100 } = {}) {
  const cache = new Map();
  let queue = Promise.resolve();
  let waiting = 0;

  async function ask(lat, lon) {
    const q = new URLSearchParams({ format: "jsonv2", lat, lon, zoom: "16", addressdetails: "1", "accept-language": "en" });
    const r = await fetchImpl(`${URL_}?${q}`, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Location lookup answered ${r.status}`);
    return placeName((await r.json()).address);
  }

  // Returns the name, or "" where the map has none. Throws if the lookup can't be reached.
  return async function nameOf(latitude, longitude) {
    // Three decimals is about 100 m: enough for the area, without sending the exact spot.
    const [lat, lon] = [latitude.toFixed(3), longitude.toFixed(3)];
    const key = `${lat},${lon}`;
    if (cache.has(key)) return cache.get(key);
    if (waiting >= MAX_WAITING) throw new Error("Too many location lookups are waiting");
    waiting++;
    const answer = queue.then(() => ask(lat, lon));
    queue = answer.catch(() => {}).then(() => new Promise((done) => setTimeout(done, gapMs)));
    try {
      const name = await answer;
      if (cache.size >= 500) cache.delete(cache.keys().next().value);
      cache.set(key, name);
      return name;
    } finally {
      waiting--;
    }
  };
}
