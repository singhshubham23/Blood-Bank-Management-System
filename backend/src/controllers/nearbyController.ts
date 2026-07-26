import { Request, Response } from "express";

function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function isBloodBankRelated(tags: Record<string, any>): boolean {
  const searchableText = [
    tags.amenity,
    tags.healthcare,
    tags.blood_bank,
    tags.blood_donation,
    tags["healthcare:speciality"],
    tags.name,
    tags["name:en"],
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return /blood[_ -]?(bank|donation|storage|centre|center)|transfusion|haematology|hematology|red cross/.test(
    searchableText,
  );
}

export async function getNearbyBloodBanks(req: Request, res: Response) {
  try {
    const lat = req.query.lat as string;
    const lng = req.query.lng as string;
    const radius = (req.query.radius as string) || "5";
    const place = ((req.query.place as string) || "").trim();

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        error: "Latitude and longitude are required",
      });
    }

    const userLat = parseFloat(lat);
    const userLng = parseFloat(lng);
    const parsedRadius = parseFloat(radius);
    if (
      !Number.isFinite(userLat) ||
      !Number.isFinite(userLng) ||
      userLat < -90 ||
      userLat > 90 ||
      userLng < -180 ||
      userLng > 180
    ) {
      return res
        .status(400)
        .json({ success: false, error: "Invalid latitude or longitude" });
    }
    const safeRadius = Number.isFinite(parsedRadius) ? parsedRadius : 10;
    const searchRadiusKm = Math.min(Math.max(safeRadius, 1), 50);
    const searchRadius = searchRadiusKm * 1000;

    const overpassEndpoints = [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
    ];
    let lastOsmError = "unknown error";
    const strictBloodBankQuery = `
        [out:json][timeout:4];
        (
          nwr["amenity"="blood_bank"](around:${searchRadius},${userLat},${userLng});
          nwr["healthcare"="blood_bank"](around:${searchRadius},${userLat},${userLng});
          nwr["amenity"="blood_donation"](around:${searchRadius},${userLat},${userLng});
          nwr["blood_bank"="yes"](around:${searchRadius},${userLat},${userLng});
          nwr["blood_donation"="yes"](around:${searchRadius},${userLat},${userLng});
          nwr["healthcare:speciality"~"blood|transfusion|haematology|hematology",i](around:${searchRadius},${userLat},${userLng});
          nwr["name"~"blood[ -]?(bank|donation|centre|center)|transfusion",i](around:${searchRadius},${userLat},${userLng});
        );
        out center body;
      `;
    const broadBloodBankQuery = `
        [out:json][timeout:4];
        (
          nwr["name"~"blood|transfusion|haematology|hematology|red cross",i](around:${searchRadius},${userLat},${userLng});
          nwr["operator"~"blood|transfusion|haematology|hematology|red cross",i](around:${searchRadius},${userLat},${userLng});
          nwr["healthcare:speciality"~"blood|transfusion|haematology|hematology",i](around:${searchRadius},${userLat},${userLng});
        );
        out center body;
      `;

    const queryOverpass = async (
      endpoint: string,
      query: string,
      controller: AbortController,
    ) => {
      const overpassUrl = `${endpoint}?data=${encodeURIComponent(query)}`;
      const timeout = setTimeout(() => controller.abort(), 4500);
      try {
        const response = await fetch(overpassUrl, {
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "User-Agent": "BloodBankApp/1.0",
          },
        });

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = (await response.json()) as any;
        return (data.elements || [])
          .filter((el: any) => {
            const elLat = el.lat || el.center?.lat;
            const elLng = el.lon || el.center?.lon;
            return elLat && elLng && isBloodBankRelated(el.tags || {});
          })
          .map((el: any) => {
            const elLat = el.lat || el.center?.lat;
            const elLng = el.lon || el.center?.lon;
            const distance = haversineDistance(userLat, userLng, elLat, elLng);
            const tags = el.tags || {};

            return {
              source: "openstreetmap",
              osmId: `${el.type}-${el.id}`,
              name: tags.name || tags["name:en"] || "Hospital Blood Bank",
              address:
                [tags["addr:street"], tags["addr:city"], tags["addr:state"]]
                  .filter(Boolean)
                  .join(", ") ||
                tags.address ||
                "Address not available",
              phone: tags.phone || tags["contact:phone"] || null,
              type: "Hospital Blood Bank",
              lat: elLat,
              lng: elLng,
              distance: Math.round(distance * 10) / 10,
              openingHours: tags.opening_hours || null,
              website: tags.website || null,
            };
          })
          .filter((hospital: any) => hospital.distance <= searchRadiusKm);
      } catch (osmErr: any) {
        throw new Error(
          osmErr?.name === "AbortError" ? "request timed out" : osmErr.message,
        );
      } finally {
        clearTimeout(timeout);
      }
    };

    const fetchFromOverpassMirrors = async (query: string) => {
      const controllers = overpassEndpoints.map(() => new AbortController());
      const responses = await Promise.allSettled(
        overpassEndpoints.map((endpoint, index) =>
          queryOverpass(endpoint, query, controllers[index]),
        ),
      );

      const fulfilledResponses = responses
        .filter(
          (response): response is PromiseFulfilledResult<any[]> =>
            response.status === "fulfilled",
        )
        .map((response) => response.value);
      const firstNonEmpty = fulfilledResponses.find(
        (results) => results.length > 0,
      );
      const rejectedResponse = responses.find(
        (response): response is PromiseRejectedResult =>
          response.status === "rejected",
      );

      if (rejectedResponse) {
        lastOsmError = rejectedResponse.reason?.message || lastOsmError;
      }

      controllers.forEach((controller) => controller.abort());
      return firstNonEmpty || fulfilledResponses[0] || [];
    };

    const fetchFromNominatimPlaceSearch = async () => {
      if (!place) return [];
      const searchUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=20&q=${encodeURIComponent(
        `blood bank ${place}`,
      )}`;

      try {
        const response = await fetch(searchUrl, {
          headers: {
            Accept: "application/json",
            "User-Agent": "BloodBankApp/1.0",
          },
        });

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = (await response.json()) as any[];
        return data
          .filter(
            (item) =>
              item.lat &&
              item.lon &&
              isBloodBankRelated({ name: item.display_name }),
          )
          .map((item) => {
            const itemLat = parseFloat(item.lat);
            const itemLng = parseFloat(item.lon);
            const distance = haversineDistance(
              userLat,
              userLng,
              itemLat,
              itemLng,
            );
            const name =
              item.name ||
              item.display_name?.split(",")[0] ||
              "Hospital Blood Bank";

            return {
              source: "nominatim",
              osmId: `${item.osm_type}-${item.osm_id}`,
              name,
              address: item.display_name || "Address not available",
              phone: null,
              type: "Hospital Blood Bank",
              lat: itemLat,
              lng: itemLng,
              distance: Math.round(distance * 10) / 10,
              openingHours: null,
              website: null,
            };
          })
          .filter((item) => item.distance <= searchRadiusKm);
      } catch (searchErr: any) {
        lastOsmError = searchErr.message || lastOsmError;
        return [];
      }
    };

    let osmResults = await fetchFromOverpassMirrors(strictBloodBankQuery);
    if (osmResults.length === 0) {
      osmResults = await fetchFromOverpassMirrors(broadBloodBankQuery);
    }
    if (osmResults.length === 0) {
      osmResults = await fetchFromNominatimPlaceSearch();
    }

    const uniqueResults = Array.from(
      new Map(
        osmResults.map((item) => [
          item.osmId || `${item.name}-${item.lat}-${item.lng}`,
          item,
        ]),
      ).values(),
    );

    if (uniqueResults.length === 0) {
      console.warn(
        "No nearby hospital blood banks returned from Overpass:",
        lastOsmError,
      );
    }

    const allResults = uniqueResults.sort((a, b) => {
      if (a.distance === null) return 1;
      if (b.distance === null) return -1;
      return a.distance - b.distance;
    });

    const limitedResults = allResults.slice(0, 50);

    res.json({
      success: true,
      count: limitedResults.length,
      results: limitedResults,
      searchCenter: { lat: userLat, lng: userLng },
      searchRadiusKm,
    });
  } catch (err: any) {
    console.error("getNearbyBloodBanks error:", err);
    res
      .status(500)
      .json({ success: false, error: "Failed to fetch nearby blood banks" });
  }
}

/**
 * Proxy endpoint for Nominatim geocoding - prevents CORS issues in frontend
 * GET /api/nearby/geocode?q=location_query
 */
export async function geocodeLocation(req: Request, res: Response) {
  try {
    const query = ((req.query.q as string) || "").trim();

    if (!query) {
      return res.status(400).json({
        success: false,
        error: "Location query (q) parameter is required",
      });
    }

    if (query.length > 255) {
      return res.status(400).json({
        success: false,
        error: "Query is too long",
      });
    }

    const searchUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=10&q=${encodeURIComponent(query)}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(searchUrl, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "BloodBankApp/1.0",
        },
      });

      if (!response.ok) {
        throw new Error(`Nominatim API error: ${response.status}`);
      }

      const data = (await response.json()) as any[];

      const results = data.map((item) => ({
        lat: parseFloat(item.lat),
        lon: parseFloat(item.lon),
        display_name: item.display_name,
        name: item.name,
        osm_type: item.osm_type,
        osm_id: item.osm_id,
        type: item.type,
        importance: item.importance,
      }));

      res.json({
        success: true,
        results,
      });
    } catch (fetchErr: any) {
      if (fetchErr?.name === "AbortError") {
        return res.status(408).json({
          success: false,
          error: "Location search request timed out",
        });
      }
      throw fetchErr;
    } finally {
      clearTimeout(timeout);
    }
  } catch (err: any) {
    console.error("geocodeLocation error:", err);
    res.status(500).json({
      success: false,
      error: "Failed to geocode location",
    });
  }
}

/**
 * Proxy endpoint for Nominatim reverse geocoding - prevents CORS issues in frontend
 * GET /api/nearby/reverse-geocode?lat=latitude&lon=longitude
 */
export async function reverseGeocodeLocation(req: Request, res: Response) {
  try {
    const lat = req.query.lat as string;
    const lon = req.query.lon as string;

    if (!lat || !lon) {
      return res.status(400).json({
        success: false,
        error: "Latitude (lat) and longitude (lon) parameters are required",
      });
    }

    const parsedLat = parseFloat(lat);
    const parsedLon = parseFloat(lon);

    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLon) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLon < -180 ||
      parsedLon > 180
    ) {
      return res.status(400).json({
        success: false,
        error: "Invalid latitude or longitude",
      });
    }

    const reverseUrl = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=10&lat=${parsedLat}&lon=${parsedLon}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(reverseUrl, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "BloodBankApp/1.0",
        },
      });

      if (!response.ok) {
        throw new Error(`Nominatim API error: ${response.status}`);
      }

      const data = (await response.json()) as any;

      res.json({
        success: true,
        data: {
          lat: data.lat,
          lon: data.lon,
          display_name: data.display_name,
          address: data.address || {},
          name: data.name,
        },
      });
    } catch (fetchErr: any) {
      if (fetchErr?.name === "AbortError") {
        return res.status(408).json({
          success: false,
          error: "Reverse geocode request timed out",
        });
      }
      throw fetchErr;
    } finally {
      clearTimeout(timeout);
    }
  } catch (err: any) {
    console.error("reverseGeocodeLocation error:", err);
    res.status(500).json({
      success: false,
      error: "Failed to reverse geocode location",
    });
  }
}
