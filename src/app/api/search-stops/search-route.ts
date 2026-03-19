import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q"); // intersection like "1 av and 14 st"
  const lat = searchParams.get("lat");
  const lon = searchParams.get("lon");

  const apiKey = process.env.MTA_BUS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Bus API key not configured" }, { status: 500 });
  }

  try {
    let url: string;

    if (lat && lon) {
      // Search by location
      url = `https://bustime.mta.info/api/where/stops-for-location.json`
        + `?lat=${lat}&lon=${lon}&latSpan=0.005&lonSpan=0.005`
        + `&key=${apiKey}`;
    } else if (query) {
      // Search by route name
      const routeQuery = query.toUpperCase().replace(/\s+/g, "");
      url = `https://bustime.mta.info/api/where/stops-for-route/MTA%20NYCT_${routeQuery}.json`
        + `?key=${apiKey}&includePolylines=false&version=2`;
    } else {
      return NextResponse.json({ error: "q or lat/lon required" }, { status: 400 });
    }

    const response = await fetch(url);
    const data = await response.json();

    // Extract stops from the response
    let rawStops: any[] = [];

    if (data?.data?.list) {
      // stops-for-location response
      rawStops = data.data.list;
    } else if (data?.data?.entry?.stopGroupings) {
      // stops-for-route response
      const groupings = data.data.entry.stopGroupings;
      for (const grouping of groupings) {
        for (const group of grouping.stopGroups || []) {
          for (const stopId of group.stopIds || []) {
            // Look up stop details from references
            const stopRef = data.data.references?.stops?.find(
              (s: any) => s.id === stopId
            );
            if (stopRef) {
              rawStops.push(stopRef);
            }
          }
        }
      }
    }

    // Deduplicate and format stops
    const seen = new Set<string>();
    const stops = rawStops
      .filter((stop: any) => {
        const id = stop.id || stop.code;
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((stop: any) => {
        // Extract the numeric stop code from the id (e.g., "MTA_401193" -> "401193")
        const fullId = stop.id || "";
        const code = stop.code || fullId.replace(/^MTA_/, "");
        // Get route names from the stop
        const routeIds = stop.routeIds || stop.routes || [];
        const routeNames = routeIds
          .map((r: string) => r.replace(/^MTA NYCT_/, "").replace(/-SBS$/, ""))
          .filter((r: string) => r.length > 0);

        return {
          stopId: code,
          name: stop.name || "Unknown",
          lat: stop.lat,
          lon: stop.lon,
          direction: stop.direction || "",
          routes: routeNames,
        };
      })
      .slice(0, 30); // Limit results

    return NextResponse.json({ stops });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to search stops" },
      { status: 500 }
    );
  }
}
