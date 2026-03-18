import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const stopId = searchParams.get("stopId");
  const lineRef = searchParams.get("lineRef");

  if (!stopId) {
    return NextResponse.json({ error: "stopId required" }, { status: 400 });
  }

  const apiKey = process.env.MTA_BUS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Bus API key not configured" }, { status: 500 });
  }

  try {
    let url = `https://bustime.mta.info/api/siri/stop-monitoring.json`
      + `?key=${apiKey}`
      + `&OperatorRef=MTA`
      + `&MonitoringRef=${stopId}`
      + `&MaximumStopVisits=6`;

    if (lineRef) {
      url += `&LineRef=${encodeURIComponent(lineRef)}`;
    }

    const response = await fetch(url, {
      next: { revalidate: 30 },
    });
    const data = await response.json();

    const deliveries = data?.Siri?.ServiceDelivery
      ?.StopMonitoringDelivery?.[0]
      ?.MonitoredStopVisit || [];

    const arrivals = deliveries.map((visit: any) => {
      const journey = visit.MonitoredVehicleJourney;
      const call = journey?.MonitoredCall;

      // PublishedLineName can be a string or an array — handle both
      let lineName = journey?.PublishedLineName;
      if (Array.isArray(lineName)) {
        lineName = lineName[0];
      }
      if (!lineName) {
        // Fallback: extract from LineRef like "MTA NYCT_M14A-SBS"
        const ref = journey?.LineRef || "";
        lineName = ref.split("_").pop() || "?";
      }
      // Clean up: remove "-SBS" suffix for display
      lineName = String(lineName).replace(/-SBS$/, "");

      // Get destination
      let destination = journey?.DestinationName;
      if (Array.isArray(destination)) {
        destination = destination[0];
      }
      destination = destination || "Unknown";

      // Direction: 0 = generally away from origin, 1 = toward origin
      // For crosstown routes this maps to East/West, for N/S routes to Uptown/Downtown
      const dirRef = journey?.DirectionRef;
      let direction = "";
      // Try to infer from destination name
      if (destination) {
        direction = String(destination).substring(0, 40);
      } else {
        direction = dirRef === "0" ? "Direction A" : "Direction B";
      }

      return {
        line: lineName,
        destination: String(destination),
        direction: direction,
        arrivalTime: call?.ExpectedArrivalTime
          ? new Date(call.ExpectedArrivalTime).getTime()
          : null,
        distanceFromStop: call?.Extensions?.Distances?.PresentableDistance || null,
        stopsTilArrival: call?.Extensions?.Distances?.StopsFromCall || null,
      };
    }).filter((a: any) => a.arrivalTime !== null);

    arrivals.sort((a: any, b: any) => a.arrivalTime - b.arrivalTime);

    return NextResponse.json({
      arrivals,
      timestamp: Date.now(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch bus data" },
      { status: 500 }
    );
  }
}