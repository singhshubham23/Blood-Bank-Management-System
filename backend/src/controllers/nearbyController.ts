import { Request, Response } from "express";

const DEFAULT_OVERPASS_ENDPOINTS = [
  "https://ovp.dresel.systems/api-as/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const OVERPASS_ENDPOINTS = (process.env.OVERPASS_API_URLS || DEFAULT_OVERPASS_ENDPOINTS.join(","))
  .split(",").map((url) => url.trim()).filter(Boolean);
const PHOTON_BASE_URL = (process.env.PHOTON_BASE_URL || "https://photon.komoot.io").replace(/\/+$/, "");
const OSM_CACHE_TTL = 30_000;
const GEOCODE_CACHE_TTL = 60_000;
const responseCache = new Map<string, { expiresAt: number; value: unknown }>();
let lastPhotonRequestAt = 0;
let photonQueue: Promise<void> = Promise.resolve();

type FacilityType = "blood_bank" | "hospital" | "donation_center";
type OSMElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function cached<T>(key: string): T | undefined {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function cache(key: string, value: unknown, ttl: number) {
  if (responseCache.size > 500) {
    for (const [cacheKey, entry] of responseCache) {
      if (entry.expiresAt <= Date.now() || responseCache.size > 450) responseCache.delete(cacheKey);
    }
  }
  responseCache.set(key, { expiresAt: Date.now() + ttl, value });
}

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = Math.PI / 180;
  const dLat = (lat2 - lat1) * radians;
  const dLng = (lng2 - lng1) * radians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function classify(tags: Record<string, string> = {}): FacilityType | null {
  const name = `${tags.name || ""} ${tags["name:en"] || ""} ${tags.operator || ""}`.toLowerCase();
  const bloodRelated = /blood|transfusion|ha?ematology|red cross/.test(name);
  if (tags.amenity === "blood_bank" || tags.healthcare === "blood_bank" || tags.blood_bank === "yes") return "blood_bank";
  if (tags.blood_donation === "yes" || /blood donation|donation centre|donation center/.test(name)) return "donation_center";
  if (bloodRelated && !/hospital|clinic/.test(name)) return "blood_bank";
  if (tags.amenity === "hospital" || tags.healthcare === "hospital") return "hospital";
  if (bloodRelated) return "blood_bank";
  return null;
}

function displayType(type: FacilityType) {
  if (type === "blood_bank") return "Blood bank";
  if (type === "donation_center") return "Donation centre";
  return "Hospital";
}

function formatFacility(element: OSMElement, center?: { lat: number; lng: number }) {
  const tags = element.tags || {};
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  const type = classify(tags);
  if (lat === undefined || lng === undefined || !type) return null;
  const address = tags["addr:full"] || [
    tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"],
    tags["addr:city"] || tags["addr:town"] || tags["addr:village"], tags["addr:state"], tags["addr:postcode"],
  ].filter(Boolean).join(", ");
  return {
    id: `${element.type}-${element.id}`,
    osmId: `${element.type}-${element.id}`,
    name: tags.name || tags["name:en"] || (type === "hospital" ? "Hospital" : displayType(type)),
    type: displayType(type),
    facilityType: type,
    address: address || null,
    phone: tags.phone || tags["contact:phone"] || null,
    website: tags.website || tags["contact:website"] || null,
    openingHours: tags.opening_hours || null,
    lat,
    lng,
    distance: center ? Math.round(haversineDistance(center.lat, center.lng, lat, lng) * 10) / 10 : null,
    source: "OpenStreetMap",
    sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
  };
}

function getType(value: unknown): FacilityType | "all" | null {
  if (value === undefined || value === "all") return "all";
  if (value === "bloodbank" || value === "blood_bank") return "blood_bank";
  if (value === "hospital") return "hospital";
  if (value === "donation" || value === "donation_center") return "donation_center";
  return null;
}

async function fetchPhoton(url: string, signal: AbortSignal) {
  let release!: () => void;
  const currentTurn = new Promise<void>((resolve) => { release = resolve; });
  const previousTurn = photonQueue;
  photonQueue = previousTurn.then(() => currentTurn);
  await previousTurn;
  try {
    const delay = Math.max(0, 1000 - (Date.now() - lastPhotonRequestAt));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (signal.aborted) {
      const error = new Error("Location request timed out");
      error.name = "AbortError";
      throw error;
    }
    lastPhotonRequestAt = Date.now();
    const response = await fetch(url, {
      signal,
      headers: { Accept: "application/geo+json, application/json", "User-Agent": "BloodBankApp/1.0 (nearby facility search)" },
    });
    if (!response.ok) {
      const error = new Error(`Geocoding service returned HTTP ${response.status}`);
      (error as any).status = response.status === 429 ? 503 : response.status;
      throw error;
    }
    return response;
  } finally {
    release();
  }
}

function abortAfter(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { controller, clear: () => clearTimeout(timer) };
}

async function fetchPhotonFacilities(center: { lat: number; lng: number }, radiusKm: number) {
  const zoom = radiusKm <= 5 ? "13" : radiusKm <= 10 ? "12" : radiusKm <= 20 ? "11" : radiusKm <= 30 ? "10" : "9";
  const queries = ["hospital", "blood bank", "blood donation"];
  const timeout = abortAfter(11_000);
  const calls = queries.map(async (q) => {
    const url = new URL(`${PHOTON_BASE_URL}/api/`);
    url.search = new URLSearchParams({
      q, limit: "50", lang: "en", lat: String(center.lat), lon: String(center.lng), zoom,
      location_bias_scale: "0.2",
    }).toString();
    const response = await fetchPhoton(url.toString(), timeout.controller.signal);
    return await response.json() as { features?: any[] };
  });
  try {
    const responses = await Promise.allSettled(calls);
    const successful = responses.filter((response): response is PromiseFulfilledResult<{ features?: any[] }> => response.status === "fulfilled");
    if (!successful.length) throw new Error("The nearby map search provider is unavailable.");

    const facilities = new Map<string, any>();
    for (const response of successful) {
      for (const feature of response.value.features || []) {
        const properties = feature.properties || {};
        const [lng, lat] = feature.geometry?.coordinates || [];
        const rawType = properties.osm_type;
        const elementType = ({ N: "node", W: "way", R: "relation" } as Record<string, string>)[rawType] || rawType;
        if (!elementType || !Number.isFinite(Number(properties.osm_id)) || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) continue;
        const tags: Record<string, string> = {
          name: properties.name || "",
          operator: properties.operator || "",
        };
        if (properties.osm_key && properties.osm_value) tags[properties.osm_key] = properties.osm_value;
        const facility = formatFacility({ type: elementType, id: Number(properties.osm_id), lat: Number(lat), lon: Number(lng), tags }, center);
        if (!facility || facility.distance === null || facility.distance > radiusKm) continue;
        const address = [properties.street, properties.district, properties.city, properties.state, properties.postcode, properties.country].filter(Boolean).join(", ");
        facility.address = address || null;
        if (!facilities.has(facility.osmId)) facilities.set(facility.osmId, facility);
      }
    }
    return [...facilities.values()].sort((a, b) => a.distance - b.distance);
  } finally { timeout.clear(); }
}

export async function getNearbyBloodBanks(req: Request, res: Response) {
  const rawLat = String(req.query.lat ?? "").trim();
  const rawLng = String(req.query.lng ?? "").trim();
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  const radiusKm = Number(req.query.radius ?? 20);
  const type = getType(req.query.type);
  const limit = Math.min(Math.max(Number(req.query.limit ?? 100), 1), 100);
  const offset = Math.max(Number(req.query.offset ?? 0), 0);

  if (!rawLat || !rawLng || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ success: false, error: "A valid latitude and longitude are required." });
  }
  if (!Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 50) {
    return res.status(400).json({ success: false, error: "Radius must be between 1 and 50 km." });
  }
  if (!type) return res.status(400).json({ success: false, error: "Type must be all, bloodbank, hospital or donation." });
  if (!Number.isInteger(limit) || !Number.isInteger(offset)) return res.status(400).json({ success: false, error: "Limit and offset must be whole numbers." });

  const center = { lat, lng };
  const cacheKey = `osm:${lat.toFixed(5)}:${lng.toFixed(5)}:${radiusKm}:${type}`;
  const cachedResponse = cached<any>(cacheKey);
  if (cachedResponse) return res.json({ ...cachedResponse, cached: true });

  const radiusMeters = Math.round(radiusKm * 1000);
  const query = `[out:json][timeout:8];(nwr["amenity"="hospital"](around:${radiusMeters},${lat},${lng});nwr["healthcare"="hospital"](around:${radiusMeters},${lat},${lng});nwr["amenity"="blood_bank"](around:${radiusMeters},${lat},${lng});nwr["healthcare"="blood_bank"](around:${radiusMeters},${lat},${lng});nwr["blood_bank"="yes"](around:${radiusMeters},${lat},${lng});nwr["blood_donation"="yes"](around:${radiusMeters},${lat},${lng});nwr["name"~"blood|transfusion|haematology|hematology|red cross",i](around:${radiusMeters},${lat},${lng}););out center tags;`;
  const requests = OVERPASS_ENDPOINTS.map(async (endpoint) => {
    const timeout = abortAfter(9_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "BloodBankApp/1.0" },
        signal: timeout.controller.signal,
      });
      if (!response.ok) throw new Error(`OpenStreetMap search returned HTTP ${response.status}`);
      return (await response.json()) as { elements?: OSMElement[] };
    } finally { timeout.clear(); }
  });

  const responses = await Promise.allSettled(requests);
  const successful = responses.filter((result): result is PromiseFulfilledResult<{ elements?: OSMElement[] }> => result.status === "fulfilled");
  const allElements = successful.flatMap((result) => result.value.elements || []);
  const unique = new Map<string, any>();
  for (const element of allElements) {
    const facility = formatFacility(element, center);
    if (!facility || facility.distance === null || facility.distance > radiusKm || (type !== "all" && facility.facilityType !== type)) continue;
    if (!unique.has(facility.osmId)) unique.set(facility.osmId, facility);
  }
  let source = "OpenStreetMap via Overpass";
  if (unique.size === 0) {
    try {
      const photonResults = await fetchPhotonFacilities(center, radiusKm);
      photonResults.forEach((facility) => {
        if (type === "all" || facility.facilityType === type) unique.set(facility.osmId, facility);
      });
      source = successful.length ? "OpenStreetMap via Photon (Overpass had no matches)" : "OpenStreetMap via Photon";
    } catch {
      if (!successful.length) {
        const timedOut = responses.some((result) => result.status === "rejected" && (result.reason as any)?.name === "AbortError");
        return res.status(timedOut ? 504 : 503).json({ success: false, error: timedOut ? "Map data timed out. Please retry in a moment." : "Map data services are temporarily unavailable. Please retry shortly." });
      }
      source = "OpenStreetMap via Overpass (Photon fallback unavailable)";
    }
  }
  const sorted = [...unique.values()].sort((a, b) => a.distance - b.distance);
  const payload = {
    success: true,
    count: sorted.length,
    results: sorted.slice(offset, offset + limit),
    page: { limit, offset, hasMore: offset + limit < sorted.length },
    searchCenter: center,
    searchRadiusKm: radiusKm,
    source,
  };
  cache(cacheKey, payload, OSM_CACHE_TTL);
  return res.json(payload);
}

export async function geocodeLocation(req: Request, res: Response) {
  const query = String(req.query.q || "").trim();
  if (query.length < 2) return res.status(400).json({ success: false, error: "Enter at least two characters to search." });
  if (query.length > 200) return res.status(400).json({ success: false, error: "Location search must be 200 characters or fewer." });

  const cacheKey = `geocode:${query.toLowerCase()}`;
  const cachedResults = cached<any[]>(cacheKey);
  if (cachedResults) return res.json({ success: true, results: cachedResults, cached: true });

  const timeout = abortAfter(8_000);
  try {
    const url = new URL(`${PHOTON_BASE_URL}/api/`);
    url.search = new URLSearchParams({ q: query, limit: "8", lang: "en" }).toString();
    const response = await fetchPhoton(url.toString(), timeout.controller.signal);
    const data = await response.json() as { features?: any[] };
    const results = (data.features || []).map((feature) => {
      const item = feature.properties || {};
      const [lng, lat] = feature.geometry?.coordinates || [];
      const locality = item.city || item.district || item.county || item.state;
      const displayName = [...new Set([
        item.name,
        item.housenumber && item.street ? `${item.housenumber} ${item.street}` : item.street,
        item.district,
        item.city,
        item.state,
        item.postcode,
        item.country,
      ].filter(Boolean))].join(", ");
      const osmType = ({ N: "node", W: "way", R: "relation" } as Record<string, string>)[item.osm_type] || item.osm_type;
      return {
        id: osmType && item.osm_id ? `${osmType}-${item.osm_id}` : `${lat}-${lng}`,
        lat: Number(lat),
        lon: Number(lng),
        name: item.name || locality || item.country || "Location",
        display_name: displayName || item.name || "Mapped location",
        type: item.osm_value || item.type || "place",
        osm_type: osmType,
        osm_id: item.osm_id,
        address: item,
      };
    }).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));
    cache(cacheKey, results, GEOCODE_CACHE_TTL);
    return res.json({ success: true, results });
  } catch (error: any) {
    const status = error?.name === "AbortError" ? 504 : error?.status || 503;
    return res.status(status).json({ success: false, error: status === 504 ? "Location search timed out. Please try again." : "Location search is temporarily unavailable." });
  } finally { timeout.clear(); }
}

export async function reverseGeocodeLocation(req: Request, res: Response) {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lon ?? req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ success: false, error: "A valid latitude and longitude are required." });
  }
  const key = `reverse:${lat.toFixed(5)}:${lng.toFixed(5)}`;
  const cachedResult = cached<any>(key);
  if (cachedResult) return res.json({ success: true, data: cachedResult, cached: true });
  const timeout = abortAfter(8_000);
  try {
    const url = new URL(`${PHOTON_BASE_URL}/reverse`);
    url.search = new URLSearchParams({ lat: String(lat), lon: String(lng), lang: "en" }).toString();
    const response = await fetchPhoton(url.toString(), timeout.controller.signal);
    const data = await response.json() as { features?: any[] };
    const feature = data.features?.[0];
    const properties = feature?.properties || {};
    const address = {
      city: properties.city,
      town: properties.city,
      village: properties.city,
      municipality: properties.district,
      suburb: properties.district,
      county: properties.county,
      state: properties.state,
      postcode: properties.postcode,
    };
    const result = {
      lat: feature?.geometry?.coordinates?.[1] ?? lat,
      lon: feature?.geometry?.coordinates?.[0] ?? lng,
      display_name: [properties.name, properties.street, properties.city, properties.state, properties.country].filter(Boolean).join(", "),
      address,
      name: properties.name,
    };
    cache(key, result, GEOCODE_CACHE_TTL);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    const status = error?.name === "AbortError" ? 504 : error?.status || 503;
    return res.status(status).json({ success: false, error: status === 504 ? "Address lookup timed out. You can still search this location." : "Address lookup is temporarily unavailable." });
  } finally { timeout.clear(); }
}

export async function getFacilityDetails(req: Request, res: Response) {
  const rawIdParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const match = /^(node|way|relation)-(\d+)$/.exec(rawIdParam || "");
  if (!match) return res.status(400).json({ success: false, error: "Facility ID must be a valid OpenStreetMap object ID." });
  const [, elementType, rawId] = match;
  const objectId = Number(rawId);
  const query = `[out:json];${elementType}(${objectId});out center tags;`;
  const calls = OVERPASS_ENDPOINTS.map(async (endpoint) => {
    const timeout = abortAfter(8_000);
    try {
      const response = await fetch(endpoint, { method: "POST", body: new URLSearchParams({ data: query }), headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "BloodBankApp/1.0" }, signal: timeout.controller.signal });
      if (!response.ok) throw new Error(`OpenStreetMap returned HTTP ${response.status}`);
      return await response.json() as { elements?: OSMElement[] };
    } finally { timeout.clear(); }
  });
  const settled = await Promise.allSettled(calls);
  const result = settled.find((item): item is PromiseFulfilledResult<{ elements?: OSMElement[] }> => item.status === "fulfilled");
  if (!result) return res.status(503).json({ success: false, error: "Facility details are temporarily unavailable." });
  const element = result.value.elements?.[0];
  if (!element) return res.status(404).json({ success: false, error: "This facility is no longer present in map data." });
  const facility = formatFacility(element);
  if (!facility) return res.status(404).json({ success: false, error: "This map entry is not a supported facility." });
  return res.json({ success: true, facility });
}
