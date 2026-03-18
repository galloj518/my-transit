import { NextResponse } from "next/server";
import protobuf from "protobufjs";

// MTA GTFS-RT feed URLs (no API key needed!)
// The L train is in the "gtfs-l" feed
const FEED_URLS: Record<string, string> = {
  "1":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "2":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "3":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "4":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "5":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "6":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs",
  "A":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",
  "C":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",
  "E":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace",
  "B":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  "D":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  "F":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  "M":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-bdfm",
  "G":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-g",
  "J":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-jz",
  "Z":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-jz",
  "L":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-l",
  "N":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  "Q":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  "R":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  "W":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw",
  "7":    "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-7",
  "SIR":  "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-si",
};

// GTFS-RT protobuf schema (subset we need)
const PROTO_SCHEMA = `
syntax = "proto2";
message FeedMessage {
  optional FeedHeader header = 1;
  repeated FeedEntity entity = 2;
}
message FeedHeader {
  optional string gtfs_realtime_version = 1;
  optional uint64 timestamp = 2;
}
message FeedEntity {
  optional string id = 1;
  optional TripUpdate trip_update = 3;
}
message TripUpdate {
  optional TripDescriptor trip = 1;
  repeated StopTimeUpdate stop_time_update = 2;
}
message TripDescriptor {
  optional string trip_id = 1;
  optional string route_id = 5;
}
message StopTimeUpdate {
  optional string stop_id = 4;
  optional StopTimeEvent arrival = 2;
  optional StopTimeEvent departure = 3;
}
message StopTimeEvent {
  optional int64 time = 2;
}
`;

let cachedRoot: protobuf.Root | null = null;

function getProtoRoot() {
  if (!cachedRoot) {
    cachedRoot = protobuf.parse(PROTO_SCHEMA).root;
  }
  return cachedRoot;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const stopId = searchParams.get("stopId"); // e.g. "L06N" or "L06S"
  const line = searchParams.get("line");      // e.g. "L"

  if (!stopId || !line) {
    return NextResponse.json({ error: "stopId and line required" }, { status: 400 });
  }

  const feedUrl = FEED_URLS[line];
  if (!feedUrl) {
    return NextResponse.json({ error: `Unknown line: ${line}` }, { status: 400 });
  }

  try {
    const response = await fetch(feedUrl, {
      next: { revalidate: 30 }, // Cache for 30 seconds
    });
    const buffer = await response.arrayBuffer();
    const root = getProtoRoot();
    const FeedMessage = root.lookupType("FeedMessage");
    const feed = FeedMessage.decode(new Uint8Array(buffer)) as any;

    const arrivals: Array<{
      line: string;
      arrivalTime: number;
      stopId: string;
      tripId: string;
    }> = [];

    for (const entity of feed.entity || []) {
      const tu = entity.tripUpdate;
      if (!tu) continue;

      const routeId = tu.trip?.routeId;
      if (routeId !== line) continue;

      for (const stu of tu.stopTimeUpdate || []) {
        if (stu.stopId === stopId) {
          const time = stu.arrival?.time || stu.departure?.time;
          if (time) {
            arrivals.push({
              line: routeId,
              arrivalTime: Number(time) * 1000, // Convert to ms
              stopId: stu.stopId,
              tripId: tu.trip?.tripId || "",
            });
          }
        }
      }
    }

    arrivals.sort((a, b) => a.arrivalTime - b.arrivalTime);

    return NextResponse.json({
      arrivals: arrivals.slice(0, 6),
      timestamp: Date.now(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch MTA feed" },
      { status: 500 }
    );
  }
}
