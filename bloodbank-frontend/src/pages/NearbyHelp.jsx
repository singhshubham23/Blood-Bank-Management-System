import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle, ArrowDownUp, ArrowUpRight, Building2, Check,
  ChevronDown, Clock3, Crosshair, Droplet, ExternalLink, Hospital, LocateFixed,
  MapPin, Navigation, Phone, Search, ShieldCheck, Sparkles, X,
} from "lucide-react";
import api from "../api/axios";

const TYPE_FILTERS = [
  { id: "all", label: "All facilities" },
  { id: "blood_bank", label: "Blood banks" },
  { id: "hospital", label: "Hospitals" },
  { id: "donation_center", label: "Donation centres" },
];
const RADII = [5, 10, 20, 30, 50];

function directionsUrl(place) {
  if (Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name} ${place.address || ""}`)}`;
}

function mapEmbedUrl(place, radius) {
  const halfLat = Math.max(radius / 111, 0.025);
  const halfLng = Math.max(radius / (111 * Math.max(Math.cos((place.lat * Math.PI) / 180), 0.2)), 0.025);
  const west = place.lng - halfLng;
  const east = place.lng + halfLng;
  const south = place.lat - halfLat;
  const north = place.lat + halfLat;
  const bbox = `${west},${south},${east},${north}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${place.lat},${place.lng}`;
}

function formatDistance(distance) {
  if (!Number.isFinite(distance)) return "Distance unavailable";
  return distance < 1 ? `${Math.round(distance * 1000)} m away` : `${distance.toFixed(1)} km away`;
}

function locationErrorMessage(error) {
  if (error?.response?.status === 429) return "Too many searches in a short time. Please wait a moment and retry.";
  if (error?.response?.status === 504 || error?.code === "ECONNABORTED") return "The location service took too long to respond. Please retry or choose a nearby city.";
  if (error?.response?.status === 503) return error.response.data?.error || "Map data is temporarily unavailable. Please retry shortly.";
  if (error?.code === "ERR_NETWORK") return "The BloodBank API cannot be reached. Check that the backend is running.";
  return error?.response?.data?.error || "Search could not be completed. Please try again.";
}

function facilityIcon(type) {
  if (type === "hospital") return Hospital;
  if (type === "donation_center") return Sparkles;
  return Droplet;
}

export default function NearbyHelp() {
  const [query, setQuery] = useState("");
  const [searchNeedle, setSearchNeedle] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [radius, setRadius] = useState(20);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("distance");
  const [results, setResults] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [coordinates, setCoordinates] = useState(null);
  const [locationLabel, setLocationLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [openDetails, setOpenDetails] = useState({});
  const [detailLoading, setDetailLoading] = useState({});
  const searchId = useRef(0);
  const autocompleteId = useRef(0);
  const autocompleteAbort = useRef(null);
  const searchBox = useRef(null);

  const fetchNearby = useCallback(async (lat, lng, label, rad, id = ++searchId.current) => {
    setLoading(true);
    setSearched(true);
    setError("");
    setLocationLabel(label);
    setCoordinates({ lat, lng });
    setResults([]);
    setSelectedId(null);
    try {
      const response = await api.get("/places/nearby", {
        params: { lat, lng, radius: rad, type: "all", limit: 100 },
        timeout: 22_000,
      });
      if (id !== searchId.current) return;
      if (!response.data?.success || !Array.isArray(response.data.results)) {
        throw new Error(response.data?.error || "The map data response was invalid.");
      }
      const nextResults = response.data.results;
      setResults(nextResults);
      setSelectedId(nextResults[0]?.id || null);
    } catch (requestError) {
      if (id !== searchId.current) return;
      setError(locationErrorMessage(requestError));
    } finally {
      if (id === searchId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 3 || !showSuggestions) {
      setSuggestions([]);
      setSuggestionLoading(false);
      setSuggestionError("");
      autocompleteAbort.current?.abort();
      return undefined;
    }

    const id = ++autocompleteId.current;
    const controller = new AbortController();
    autocompleteAbort.current?.abort();
    autocompleteAbort.current = controller;
    const timer = window.setTimeout(async () => {
      setSuggestionLoading(true);
      setSuggestionError("");
      try {
        const response = await api.get("/places/search", {
          params: { q: text },
          signal: controller.signal,
          timeout: 10_000,
        });
        if (id !== autocompleteId.current) return;
        setSuggestions(Array.isArray(response.data?.results) ? response.data.results : []);
        setActiveSuggestion(-1);
      } catch (requestError) {
        if (requestError?.code === "ERR_CANCELED" || id !== autocompleteId.current) return;
        setSuggestions([]);
        setSuggestionError(requestError?.response?.status === 429
          ? "Suggestions are rate limited for a moment. You can still submit your search."
          : "Suggestions are unavailable right now. You can still submit your search.");
      } finally {
        if (id === autocompleteId.current) setSuggestionLoading(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, showSuggestions]);

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (!searchBox.current?.contains(event.target)) setShowSuggestions(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  const chooseSuggestion = useCallback((suggestion) => {
    const lat = Number(suggestion.lat);
    const lng = Number(suggestion.lon);
    const label = suggestion.display_name || suggestion.name || query.trim();
    setQuery(label);
    setSearchNeedle(suggestion.name || "");
    setShowSuggestions(false);
    setLocationLoading(false);
    autocompleteAbort.current?.abort();
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError("That location does not have usable map coordinates. Try another result.");
      return;
    }
    void fetchNearby(lat, lng, label, radius);
  }, [fetchNearby, query, radius]);

  const handleSearch = useCallback(async (searchText = query) => {
    const text = searchText.trim();
    if (text.length < 2) {
      setError("Enter a hospital, blood bank, city, area or PIN code to search.");
      return;
    }
    const id = ++searchId.current;
    setLocationLoading(false);
    setLoading(true);
    setSearched(true);
    setError("");
    setSearchNeedle(text);
    setShowSuggestions(false);
    autocompleteAbort.current?.abort();
    try {
      const response = await api.get("/places/search", { params: { q: text }, timeout: 10_000 });
      if (id !== searchId.current) return;
      const match = response.data?.results?.[0];
      if (!match) {
        setResults([]);
        setCoordinates(null);
        setLocationLabel(text);
        setError("No matching location was found. Check the spelling or add a city/state.");
        return;
      }
      const lat = Number(match.lat);
      const lng = Number(match.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("The location service returned invalid coordinates.");
      await fetchNearby(lat, lng, match.display_name || text, radius, id);
      setQuery(match.display_name || text);
    } catch (requestError) {
      if (id === searchId.current) setError(locationErrorMessage(requestError));
    } finally {
      if (id === searchId.current) setLoading(false);
    }
  }, [fetchNearby, query, radius]);

  const detectLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError("This browser does not support location detection. Search by city or PIN code instead.");
      return;
    }
    const id = ++searchId.current;
    setLocationLoading(true);
    setError("");
    setSearched(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (id !== searchId.current) return;
      const lat = Number(coords.latitude);
      const lng = Number(coords.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setLocationLoading(false);
        setError("Your browser returned an invalid location. Search for a city or PIN code instead.");
        return;
      }
      setQuery("Current location");
      setSearchNeedle("");
      setShowSuggestions(false);
      await fetchNearby(lat, lng, "Current location", radius, id);
      setLocationLoading(false);
      try {
        const response = await api.get("/places/reverse-geocode", {
          params: { lat, lon: lng },
          timeout: 10_000,
        });
        if (id !== searchId.current) return;
        const address = response.data?.data?.address || {};
        const place = address.city || address.town || address.village || address.municipality || address.suburb || address.county;
        const label = place ? [place, address.state].filter(Boolean).join(", ") : response.data?.data?.display_name;
        if (label) {
          setLocationLabel(label);
          setQuery(label);
        }
      } catch {
        // Nearby results still work from GPS coordinates when reverse geocoding is unavailable.
      }
    }, (geoError) => {
      if (id !== searchId.current) return;
      setLocationLoading(false);
      const message = geoError.code === 1
        ? "Location access was denied. Allow location permission in your browser or search manually."
        : geoError.code === 2
          ? "Your current location is unavailable. Search manually or try again outdoors."
          : "Location detection timed out. Search manually or try again.";
      setError(message);
    }, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 12_000 });
  }, [fetchNearby, radius]);

  const handleRadiusChange = (value) => {
    const nextRadius = Number(value);
    setRadius(nextRadius);
    if (coordinates && searched) {
      void fetchNearby(coordinates.lat, coordinates.lng, locationLabel, nextRadius);
    }
  };

  const handleInputKeyDown = (event) => {
    if (event.key === "ArrowDown" && suggestions.length) {
      event.preventDefault();
      setShowSuggestions(true);
      setActiveSuggestion((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length) {
      event.preventDefault();
      setActiveSuggestion((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === "Escape") {
      setShowSuggestions(false);
      setActiveSuggestion(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (showSuggestions && suggestions[activeSuggestion]) chooseSuggestion(suggestions[activeSuggestion]);
      else void handleSearch();
    }
  };

  const filteredResults = useMemo(() => {
    const filtered = results.filter((item) => filter === "all" || item.facilityType === filter);
    return filtered.sort((a, b) => {
      if (sort === "relevance") {
        const needle = searchNeedle.toLowerCase();
        const aMatch = needle && needle !== "current location" && a.name.toLowerCase().includes(needle) ? 1 : 0;
        const bMatch = needle && needle !== "current location" && b.name.toLowerCase().includes(needle) ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
      }
      return (a.distance ?? Infinity) - (b.distance ?? Infinity);
    });
  }, [filter, results, searchNeedle, sort]);

  const selectedPlace = filteredResults.find((place) => place.id === selectedId) || filteredResults[0] || null;

  useEffect(() => {
    if (!filteredResults.some((place) => place.id === selectedId)) {
      setSelectedId(filteredResults[0]?.id || null);
    }
  }, [filteredResults, selectedId]);

  const toggleDetails = async (place) => {
    if (openDetails[place.id]) {
      setOpenDetails((current) => ({ ...current, [place.id]: null }));
      return;
    }
    if (!place.osmId) return;
    setDetailLoading((current) => ({ ...current, [place.id]: true }));
    try {
      const response = await api.get(`/places/details/${encodeURIComponent(place.osmId)}`, { timeout: 10_000 });
      setOpenDetails((current) => ({ ...current, [place.id]: response.data?.facility || place }));
    } catch (requestError) {
      setOpenDetails((current) => ({ ...current, [place.id]: { ...place, detailsUnavailable: locationErrorMessage(requestError) } }));
    } finally {
      setDetailLoading((current) => ({ ...current, [place.id]: false }));
    }
  };

  const categoryCounts = useMemo(() => TYPE_FILTERS.reduce((counts, item) => {
    counts[item.id] = item.id === "all" ? results.length : results.filter((place) => place.facilityType === item.id).length;
    return counts;
  }, {}), [results]);

  return (
    <div className="min-h-full bg-rose-50/70 pb-12 text-slate-900">
      <header className="relative isolate overflow-hidden bg-gradient-to-br from-slate-950 via-rose-900 to-rose-600 px-5 pb-20 pt-10 text-white sm:px-8 sm:pt-12 lg:px-12">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-48 h-[34rem] w-[34rem] rounded-full border border-white/10 shadow-[0_0_0_44px_rgba(255,255,255,.025),0_0_0_92px_rgba(255,255,255,.02)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 right-[25%] h-[28rem] w-[28rem] rounded-full border border-white/10" />
        <div className="relative mx-auto flex max-w-7xl flex-col justify-between gap-8 md:flex-row md:items-end">
          <div className="max-w-3xl animate-[fadeIn_.5s_ease-out]">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.2em] text-rose-100"><span className="h-2 w-2 animate-pulse rounded-full bg-green-300" /> Nearby care discovery</span>
            <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-5xl">Care is closer than you think.</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-white/75 sm:text-lg">Find mapped blood banks, hospitals and donation centres. Search by name or place, or choose to share your location.</p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-white/85"><span className="inline-flex items-center gap-2"><MapPin size={17} /> Nearby facilities</span><span className="inline-flex items-center gap-2"><Navigation size={17} /> One-tap directions</span></div>
          </div>
          <a href="tel:108" className="group flex w-full max-w-[290px] items-center gap-4 rounded-2xl border border-white/20 bg-white/10 p-4 text-white no-underline shadow-lg backdrop-blur transition hover:-translate-y-1 hover:bg-white/15">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15"><Phone size={21} /></span>
            <span className="min-w-0"><span className="block text-[10px] font-bold tracking-[.15em] text-rose-100">NEED URGENT HELP?</span><span className="mt-1 block font-bold">Call emergency services</span><span className="mt-1 block text-sm font-semibold text-white/70">108 <ArrowUpRight className="inline" size={14} /></span></span>
          </a>
        </div>
      </header>

      <main className="mx-auto -mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
        <section ref={searchBox} className="relative z-20 rounded-3xl border border-rose-100 bg-white p-5 shadow-[0_25px_65px_rgba(43,15,29,.11)] sm:p-8" aria-labelledby="nearby-search-title">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div><span className="text-xs font-extrabold uppercase tracking-[.18em] text-rose-700">Start your search</span><h2 id="nearby-search-title" className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">Where do you need help?</h2></div>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500"><ShieldCheck size={15} className="text-green-700" /> Your location is only used when you choose to share it</span>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row">
            <div className="relative min-w-0 flex-1">
              <label className="sr-only" htmlFor="nearby-query">Search by facility or location</label>
              <Search aria-hidden="true" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input id="nearby-query" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShowSuggestions(true); setError(""); }} onFocus={() => setShowSuggestions(true)} onKeyDown={handleInputKeyDown} autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions && suggestions.length > 0} aria-controls="nearby-suggestions" aria-activedescendant={activeSuggestion >= 0 ? `nearby-suggestion-${activeSuggestion}` : undefined} placeholder="Hospital, blood bank, city, locality or PIN code" className="h-14 w-full rounded-2xl border border-rose-100 bg-rose-50/40 pl-12 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100" />
              {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); setSuggestions([]); setShowSuggestions(true); }} className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"><X size={16} /></button>}

              {showSuggestions && (suggestionLoading || suggestions.length > 0 || suggestionError) && <div id="nearby-suggestions" role="listbox" className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 max-h-80 overflow-y-auto rounded-2xl border border-rose-100 bg-white p-2 shadow-[0_18px_45px_rgba(16,23,42,.15)]">
                {suggestionLoading && <div className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-rose-200 border-t-rose-600" /> Searching mapped places…</div>}
                {!suggestionLoading && suggestions.map((suggestion, index) => <button key={suggestion.id} id={`nearby-suggestion-${index}`} type="button" role="option" aria-selected={activeSuggestion === index} onMouseEnter={() => setActiveSuggestion(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseSuggestion(suggestion)} className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${activeSuggestion === index ? "bg-rose-50" : "hover:bg-slate-50"}`}>
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-700"><MapPin size={16} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{suggestion.name}</span><span className="mt-0.5 block line-clamp-2 text-xs leading-5 text-slate-500">{suggestion.display_name}</span></span><span className="mt-1 shrink-0 text-[10px] capitalize text-slate-400">{String(suggestion.type).replaceAll("_", " ")}</span>
                </button>)}
                {!suggestionLoading && suggestionError && <p className="px-3 py-2 text-xs text-amber-700">{suggestionError}</p>}
                {!suggestionLoading && !suggestionError && !suggestions.length && query.trim().length >= 3 && <p className="px-3 py-3 text-sm text-slate-500">No mapped suggestions. Press Enter to search this text.</p>}
              </div>}
            </div>
            <button type="button" onClick={() => void handleSearch()} disabled={loading || query.trim().length < 2} className="inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-6 text-sm font-bold text-white shadow-lg shadow-rose-200 transition hover:-translate-y-0.5 hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"><Search size={17} /> Search</button>
            <button type="button" onClick={detectLocation} disabled={loading || locationLoading} className="inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white px-5 text-sm font-bold text-slate-700 transition hover:border-rose-400 hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60">{locationLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-rose-200 border-t-rose-600" /> : <LocateFixed size={17} className="text-rose-600" />}{locationLoading ? "Locating…" : "Use my location"}</button>
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-rose-50 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Crosshair size={15} className="text-rose-500" /> Search within <span className="relative"><select value={radius} onChange={(event) => handleRadiusChange(event.target.value)} className="appearance-none rounded-lg border border-rose-100 bg-white py-2 pl-3 pr-8 text-xs font-bold text-slate-700 outline-none focus:border-rose-400">{RADII.map((value) => <option key={value} value={value}>{value} km</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-500" /></span></label>
            {locationLabel && <span className="inline-flex items-center gap-1.5 truncate text-xs text-slate-500"><MapPin size={13} className="shrink-0 text-rose-500" /><span className="truncate">Searching around {locationLabel}</span></span>}
            <span className="text-[11px] text-slate-400">Listings and contact details come from OpenStreetMap and may be incomplete.</span>
          </div>
        </section>

        {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-white p-4 text-sm text-rose-800 shadow-sm"><AlertCircle size={19} className="mt-0.5 shrink-0 text-rose-600" /><span className="flex-1 leading-6">{error}</span>{coordinates && searched && <button type="button" onClick={() => void fetchNearby(coordinates.lat, coordinates.lng, locationLabel, radius)} className="shrink-0 font-bold text-rose-700 underline underline-offset-2">Retry</button>}</div>}

        {loading && <div role="status" className="mt-8 flex flex-col items-center rounded-3xl border border-rose-100 bg-white/80 px-5 py-12 text-center shadow-sm"><span className="grid h-14 w-14 animate-pulse place-items-center rounded-2xl bg-rose-100 text-rose-700"><MapPin size={25} /></span><strong className="mt-4 text-lg font-bold text-slate-900">Finding mapped care nearby</strong><span className="mt-1 text-sm text-slate-500">Checking OpenStreetMap for facilities within {radius} km…</span></div>}

        {!loading && searched && !error && <section className="mt-8" aria-live="polite">
          <div className="mb-5 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div><span className="text-xs font-extrabold uppercase tracking-[.17em] text-rose-700">Your local options</span><h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">{filteredResults.length} {filteredResults.length === 1 ? "facility" : "facilities"} found</h2><p className="mt-1 text-sm text-slate-500">{locationLabel || "Selected map location"} · within {radius} km</p></div>
            <label className="flex items-center gap-2 self-start rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-semibold text-slate-500 md:self-auto"><ArrowDownUp size={14} className="text-rose-600" /> Sort by <select value={sort} onChange={(event) => setSort(event.target.value)} className="bg-transparent font-bold text-slate-800 outline-none"><option value="distance">Nearest</option><option value="relevance">Relevance</option></select></label>
          </div>

          <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter facilities by type">
            {TYPE_FILTERS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} onClick={() => setFilter(item.id)} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition ${filter === item.id ? "border-rose-600 bg-rose-600 text-white shadow-md shadow-rose-200" : "border-rose-100 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700"}`}>{item.label}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${filter === item.id ? "bg-white/20 text-white" : "bg-rose-50 text-slate-500"}`}>{categoryCounts[item.id] || 0}</span></button>)}
          </div>

          {!filteredResults.length ? <div className="rounded-3xl border border-rose-100 bg-white px-6 py-12 text-center shadow-sm"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600"><Building2 size={24} /></span><h3 className="mt-4 text-lg font-bold text-slate-900">{results.length ? "No facilities in this category" : "No mapped facilities found here"}</h3><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">{results.length ? "Choose another facility type to see the available listings." : "Try a larger search radius or another nearby city. Listings depend on OpenStreetMap coverage."}</p>{results.length === 0 && radius < 50 && <button type="button" onClick={() => handleRadiusChange(Math.min(radius * 2, 50))} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700">Expand search radius <ArrowUpRight size={15} /></button>}</div> : <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,.86fr)]">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {filteredResults.map((place) => {
                const Icon = facilityIcon(place.facilityType);
                const selected = selectedId === place.id;
                const details = openDetails[place.id];
                return <article key={place.id} className={`rounded-2xl border bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${selected ? "border-rose-300 ring-2 ring-rose-100" : "border-rose-100"}`}>
                  <button type="button" onClick={() => setSelectedId(place.id)} className="flex w-full items-start gap-3 text-left">
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${selected ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700"}`}><Icon size={20} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-6 text-slate-950">{place.name}</span><span className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" />{place.type}</span></span>
                    {selected && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-green-100 text-green-700"><Check size={14} /></span>}
                  </button>
                  <div className="mt-4 flex items-center justify-between gap-3 text-xs"><span className="inline-flex items-center gap-1.5 font-semibold text-slate-600"><MapPin size={14} className="text-rose-500" />{formatDistance(place.distance)}</span><a href={place.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-400 no-underline hover:text-rose-600">OSM listing <ExternalLink size={12} /></a></div>
                  <p className="mt-3 min-h-10 text-sm leading-5 text-slate-600">{place.address || "Address not listed in map data."}</p>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-rose-50 pt-4">
                    {place.phone && <a href={`tel:${place.phone}`} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-100 px-3 py-2 text-xs font-bold text-slate-700 no-underline transition hover:bg-rose-50"><Phone size={13} className="text-rose-600" />Call</a>}
                    <a href={directionsUrl(place)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white no-underline transition hover:bg-rose-700"><Navigation size={13} />Directions <ArrowUpRight size={12} /></a>
                    <button type="button" onClick={() => void toggleDetails(place)} disabled={detailLoading[place.id]} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60">{detailLoading[place.id] ? "Loading…" : details ? "Hide details" : "View details"}<ChevronDown size={13} className={details ? "rotate-180" : ""} /></button>
                  </div>
                  {details && <div className="mt-4 space-y-2 rounded-xl bg-rose-50/70 p-3 text-xs text-slate-600">
                    {details.detailsUnavailable ? <p>{details.detailsUnavailable}</p> : <>
                      {details.phone && <p className="flex items-center gap-2"><Phone size={13} className="text-rose-600" />{details.phone}</p>}
                      {details.openingHours && <p className="flex items-start gap-2"><Clock3 size={13} className="mt-0.5 shrink-0 text-rose-600" /><span>Hours listed: {details.openingHours}</span></p>}
                      {details.website && <p><a href={details.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-rose-700">Facility website <ExternalLink size={12} /></a></p>}
                      {!details.phone && !details.openingHours && !details.website && <p>No additional facility details are listed in the map data.</p>}
                    </>}
                    <p className="border-t border-rose-100 pt-2 text-[10px] text-slate-400">Public map information; call ahead to confirm.</p>
                  </div>}
                </article>;
              })}
            </div>

            <aside className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm lg:sticky lg:top-5">
              <div className="flex items-center justify-between border-b border-rose-100 px-4 py-3"><div><h3 className="text-sm font-extrabold text-slate-900">Facility map</h3><p className="mt-0.5 text-[11px] text-slate-500">Select a listing to move the map marker</p></div><a href={selectedPlace ? directionsUrl(selectedPlace) : "https://www.openstreetmap.org"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 no-underline">Open map <ExternalLink size={13} /></a></div>
              {selectedPlace ? <><iframe title={`Map showing ${selectedPlace.name}`} src={mapEmbedUrl(selectedPlace, radius)} className="h-[310px] w-full border-0 sm:h-[390px]" loading="lazy" referrerPolicy="no-referrer-when-downgrade" /><div className="border-t border-rose-100 p-4"><p className="text-xs font-extrabold text-slate-900">Selected: {selectedPlace.name}</p><p className="mt-1 text-xs text-slate-500">{selectedPlace.address || formatDistance(selectedPlace.distance)}</p><div className="mt-3 flex gap-2 overflow-x-auto pb-1">{filteredResults.slice(0, 12).map((place) => <button key={place.id} type="button" onClick={() => setSelectedId(place.id)} title={place.name} aria-label={`Show ${place.name} on map`} className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-xs font-bold transition ${selectedPlace.id === place.id ? "border-rose-600 bg-rose-600 text-white" : "border-rose-100 bg-rose-50 text-rose-700 hover:border-rose-400"}`}>{filteredResults.indexOf(place) + 1}</button>)}</div></div></> : <div className="grid min-h-[310px] place-items-center p-8 text-center text-sm text-slate-500">Choose a facility to display its mapped location.</div>}
            </aside>
          </div>}
          <p className="mt-5 text-center text-[11px] leading-5 text-slate-400">Map data © OpenStreetMap contributors. Listings, contact details and hours may be incomplete or out of date. Confirm directly with the facility.</p>
        </section>}

        {!loading && !searched && !error && <section className="mt-8 grid gap-4 rounded-3xl border border-rose-100 bg-white p-6 shadow-sm sm:grid-cols-[auto_1fr_auto] sm:items-center sm:p-8"><span className="grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600"><MapPin size={25} /></span><div><span className="text-xs font-extrabold uppercase tracking-[.16em] text-rose-700">A good place to start</span><h2 className="mt-1 text-xl font-extrabold text-slate-950">Find care, closer to home.</h2><p className="mt-1 text-sm leading-6 text-slate-500">Search an area above or choose “Use my location” when you’re ready to share your location.</p></div><button type="button" onClick={detectLocation} disabled={locationLoading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"><LocateFixed size={16} />Use my location</button></section>}

        <section className="mt-7 grid gap-3 rounded-2xl border border-rose-100 bg-white p-5 sm:grid-cols-3 sm:p-6" aria-label="Helpful information">
          <div className="sm:col-span-3"><span className="text-[11px] font-extrabold uppercase tracking-[.17em] text-rose-700">A few things to know</span><h2 className="mt-1 text-lg font-extrabold text-slate-950">Use map listings with confidence.</h2></div>
          <div className="flex gap-3 rounded-xl bg-rose-50/70 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-rose-600"><Phone size={16} /></span><div><strong className="text-sm text-slate-900">Call ahead</strong><p className="mt-1 text-xs leading-5 text-slate-500">Confirm services, availability and opening hours before travelling.</p></div></div>
          <div className="flex gap-3 rounded-xl bg-rose-50/70 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-rose-600"><ShieldCheck size={16} /></span><div><strong className="text-sm text-slate-900">Public map data</strong><p className="mt-1 text-xs leading-5 text-slate-500">Listings are community-maintained and may not include every facility.</p></div></div>
          <div className="flex gap-3 rounded-xl bg-rose-50/70 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-rose-600"><Navigation size={16} /></span><div><strong className="text-sm text-slate-900">Check your route</strong><p className="mt-1 text-xs leading-5 text-slate-500">Directions open in Google Maps using the facility’s mapped coordinates.</p></div></div>
        </section>
      </main>
    </div>
  );
}
