"use client";

import { useState, useEffect, useCallback, useRef } from "react";

// ============================================================
// CONFIGURATION — Your real MTA stop IDs go here
// ============================================================

// Subway stop IDs: find yours at https://data.ny.gov/Transportation/MTA-Subway-Stops/3khr-b7c7
// The "N" suffix = Manhattan-bound / "S" suffix = Brooklyn-bound for the L
// Bus stop IDs: find yours at https://bustime.mta.info (click a stop on the map)

interface StopConfig {
  id: string;
  name: string;
  lines: string[];
  type: "subway" | "bus";
  // For subway: array of { gtfsStopId, direction } per direction you want
  // For bus: the MTA Bus Time stop ID
  subwayStops?: { gtfsStopId: string; direction: string }[];
  busStopId?: string;
  busLineRefs?: string[]; // e.g. ["MTA NYCT_M14A", "MTA NYCT_M14D"]
}

const STOP_LIBRARY: StopConfig[] = [
  {
    id: "1av-l",
    name: "1 Av",
    lines: ["L"],
    type: "subway",
    subwayStops: [
      { gtfsStopId: "L06N", direction: "8 Av / Manhattan" },
      { gtfsStopId: "L06S", direction: "Canarsie / Brooklyn" },
    ],
  },
  {
    id: "avea-14-m14",
    name: "Av A & E 14 St",
    lines: ["M14A", "M14D"],
    type: "bus",
    busStopId: "401194",
    busLineRefs: ["MTA NYCT_M14A-SBS", "MTA NYCT_M14D-SBS"],
  },
  {
    id: "1av-14-m14",
    name: "1 Av & E 14 St",
    lines: ["M14A", "M14D"],
    type: "bus",
    busStopId: "401193",
    busLineRefs: ["MTA NYCT_M14A-SBS", "MTA NYCT_M14D-SBS"],
  },
  {
    id: "1av-17-m15",
    name: "1 Av & E 17 St",
    lines: ["M15"],
    type: "bus",
    busStopId: "401688",
    busLineRefs: ["MTA NYCT_M15"],
  },
  {
    id: "2av-17-m15",
    name: "2 Av & E 17 St",
    lines: ["M15"],
    type: "bus",
    busStopId: "401781",
    busLineRefs: ["MTA NYCT_M15"],
  },
  {
    id: "2av-13-m15",
    name: "2 Av & E 13 St",
    lines: ["M15"],
    type: "bus",
    busStopId: "405340",
    busLineRefs: ["MTA NYCT_M15"],
  },
  // Extra stops people can add
  { id: "un", name: "Union Sq–14 St", lines: ["4","5","6","L","N","Q","R","W"], type: "subway",
    subwayStops: [
      { gtfsStopId: "L03N", direction: "8 Av / Manhattan" },
      { gtfsStopId: "L03S", direction: "Canarsie / Brooklyn" },
      { gtfsStopId: "635N", direction: "Uptown" },
      { gtfsStopId: "635S", direction: "Downtown" },
      { gtfsStopId: "R20N", direction: "Uptown" },
      { gtfsStopId: "R20S", direction: "Downtown" },
    ],
  },
  { id: "3av-l", name: "3 Av", lines: ["L"], type: "subway",
    subwayStops: [
      { gtfsStopId: "L05N", direction: "8 Av / Manhattan" },
      { gtfsStopId: "L05S", direction: "Canarsie / Brooklyn" },
    ],
  },
  { id: "bed", name: "Bedford Av", lines: ["L"], type: "subway",
    subwayStops: [
      { gtfsStopId: "L08N", direction: "8 Av / Manhattan" },
      { gtfsStopId: "L08S", direction: "Canarsie / Brooklyn" },
    ],
  },
];

const DEFAULT_PEOPLE = [
  { name: "Me", stopIds: ["1av-l", "avea-14-m14", "1av-14-m14", "1av-17-m15", "2av-17-m15", "2av-13-m15"] },
];

// ============================================================
// Styling constants
// ============================================================

const LINE_COLORS: Record<string, string> = {
  "1": "#EE352E", "2": "#EE352E", "3": "#EE352E",
  "4": "#00933C", "5": "#00933C", "6": "#00933C",
  "7": "#B933AD",
  A: "#0039A6", C: "#0039A6", E: "#0039A6",
  B: "#FF6319", D: "#FF6319", F: "#FF6319", M: "#FF6319",
  G: "#6CBE45",
  J: "#996633", Z: "#996633",
  L: "#A7A9AC",
  N: "#FCCC0A", Q: "#FCCC0A", R: "#FCCC0A", W: "#FCCC0A",
  S: "#808183",
};
const DARK_TEXT_LINES = ["N", "Q", "R", "W"];
const PERSON_COLORS = ["#EE352E", "#0039A6", "#00933C", "#FF6319", "#B933AD", "#6CBE45", "#996633"];
function getPersonColor(i: number) { return PERSON_COLORS[i % PERSON_COLORS.length]; }

// ============================================================
// Data fetching
// ============================================================

interface Arrival {
  line: string;
  arrivalTime: number;
  direction: string;
  destination: string;
}

async function fetchSubwayArrivals(stop: StopConfig): Promise<Arrival[]> {
  if (!stop.subwayStops) return [];
  const arrivals: Arrival[] = [];

  for (const sub of stop.subwayStops) {
    // Determine which line feed to hit based on the stop's lines
    const line = stop.lines[0]; // Primary line for feed lookup
    try {
      const resp = await fetch(`/api/subway?stopId=${sub.gtfsStopId}&line=${line}`);
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const a of data.arrivals || []) {
        arrivals.push({
          line: a.line || line,
          arrivalTime: a.arrivalTime,
          direction: sub.direction,
          destination: sub.direction,
        });
      }
    } catch {
      // API error — skip silently
    }
  }

  return arrivals;
}

async function fetchBusArrivals(stop: StopConfig): Promise<Arrival[]> {
  if (!stop.busStopId) return [];
  const arrivals: Arrival[] = [];

  try {
    const resp = await fetch(`/api/bus?stopId=${stop.busStopId}`);
    if (!resp.ok) return [];
    const data = await resp.json();
    for (const a of data.arrivals || []) {
      arrivals.push({
        line: a.line || "?",
        arrivalTime: a.arrivalTime,
        direction: a.direction || "",
        destination: a.destination || a.direction || "Unknown",
      });
    }
  } catch {
    // API error — skip silently
  }

  return arrivals;
}

async function fetchArrivalsForStop(stop: StopConfig): Promise<Arrival[]> {
  const arrivals = stop.type === "subway"
    ? await fetchSubwayArrivals(stop)
    : await fetchBusArrivals(stop);
  arrivals.sort((a, b) => a.arrivalTime - b.arrivalTime);
  return arrivals;
}

// ============================================================
// Formatting helpers
// ============================================================

function formatCountdown(ms: number) {
  if (ms < 30000) return "arriving";
  if (ms < 60000) return "<1 min";
  return `${Math.floor(ms / 60000)} min`;
}

// ============================================================
// Components
// ============================================================

function LineBadge({ line, size = "md" }: { line: string; size?: "sm" | "md" | "lg" }) {
  // Determine if this is a bus line
  const isBus = line.length > 1 || line === "?";
  // Clean up bus line names (remove -SBS suffix for display)
  const displayName = line.replace(/-SBS$/, "");
  const bgColor = isBus ? "#0039A6" : (LINE_COLORS[line] || "#A7A9AC");
  const isDarkText = DARK_TEXT_LINES.includes(line);
  const sz = size === "sm" ? "20px" : size === "lg" ? "36px" : "28px";
  const fs = isBus
    ? (size === "sm" ? "7px" : size === "lg" ? "11px" : "9px")
    : (size === "sm" ? "11px" : size === "lg" ? "16px" : "14px");
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      width: sz, height: sz, minWidth: sz,
      borderRadius: "50%",
      backgroundColor: bgColor,
      color: isDarkText ? "#1a1a1a" : "#fff",
      fontSize: fs, fontWeight: 700,
      fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
      letterSpacing: "-0.02em", lineHeight: 1, flexShrink: 0,
      padding: 0,
    }}>
      {displayName}
    </span>
  );
}

function ArrivalRow({ arrival, now }: { arrival: Arrival; now: number }) {
  const ms = arrival.arrivalTime - now;
  if (ms < -30000) return null;
  const countdown = formatCountdown(ms);
  const isArriving = ms < 30000;
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: "12px",
      padding: "9px 0",
      borderBottom: "1px solid rgba(255,255,255,0.04)",
    }}>
      <LineBadge line={arrival.line} />
      <div style={{
        flex: 1, minWidth: 0,
        fontSize: "14px", fontWeight: 500, color: "#e8e8e8",
        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
      }}>
        {arrival.destination}
      </div>
      <div style={{
        fontSize: isArriving ? "16px" : "18px",
        fontWeight: 700,
        color: isArriving ? "#00FF88" : "#fff",
        fontVariantNumeric: "tabular-nums",
        minWidth: "65px", textAlign: "right",
        animation: isArriving ? "pulse 1s ease-in-out infinite" : "none",
      }}>
        {countdown}
      </div>
    </div>
  );
}

function StopCard({ stop, arrivals, onRemove, now, loading }: {
  stop: StopConfig; arrivals: Arrival[]; onRemove: (id: string) => void; now: number; loading: boolean;
}) {
  const isBus = stop.type === "bus";
  const visible = arrivals.filter(a => a.arrivalTime - now > -30000);

  // Group by direction, 3 per direction
  const grouped: Record<string, Arrival[]> = {};
  for (const a of visible) {
    if (!grouped[a.direction]) grouped[a.direction] = [];
    grouped[a.direction].push(a);
  }
  const directions = Object.keys(grouped);
  for (const dir of directions) {
    grouped[dir].sort((a, b) => a.arrivalTime - b.arrivalTime);
    grouped[dir] = grouped[dir].slice(0, 3);
  }

  return (
    <div style={{
      background: "linear-gradient(135deg, #1a1a1a 0%, #111 100%)",
      borderRadius: "12px",
      border: "1px solid rgba(255,255,255,0.08)",
      overflow: "hidden",
    }}>
      <div style={{
        padding: "16px 18px 12px",
        borderBottom: "1px solid rgba(255,255,255,0.06)",
        display: "flex", alignItems: "flex-start", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span style={{
              fontSize: "10px", fontWeight: 600, textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: isBus ? "#4A9FFF" : "#FF6B35",
              background: isBus ? "rgba(74,159,255,0.1)" : "rgba(255,107,53,0.1)",
              padding: "2px 8px", borderRadius: "3px",
            }}>
              {isBus ? "Bus" : "Subway"}
            </span>
            {loading && (
              <span style={{ fontSize: "10px", color: "#555" }}>updating...</span>
            )}
          </div>
          <h3 style={{
            margin: 0, fontSize: "17px", fontWeight: 700, color: "#fff",
            fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
          }}>
            {stop.name}
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "8px" }}>
            {stop.lines.map(l => <LineBadge key={l} line={l} size="sm" />)}
          </div>
        </div>
        <button
          onClick={() => onRemove(stop.id)}
          style={{
            background: "none", border: "none", cursor: "pointer",
            color: "#555", fontSize: "20px", padding: "0 4px",
            lineHeight: 1,
          }}
          title="Remove stop"
        >
          ×
        </button>
      </div>
      <div style={{ padding: "4px 18px 14px" }}>
        {directions.length === 0 ? (
          <div style={{ padding: "16px 0", color: "#555", fontSize: "13px", textAlign: "center" }}>
            {loading ? "Loading arrivals..." : "No upcoming arrivals"}
          </div>
        ) : (
          directions.map((dir, di) => (
            <div key={dir}>
              {di > 0 && <div style={{ height: "1px", background: "rgba(255,255,255,0.08)", margin: "8px 0" }} />}
              <div style={{
                fontSize: "11px", fontWeight: 700, textTransform: "uppercase",
                letterSpacing: "0.08em", color: "#555",
                padding: "8px 0 2px",
              }}>
                {dir}
              </div>
              {grouped[dir].map((a, i) => (
                <ArrivalRow key={`${a.line}-${dir}-${i}`} arrival={a} now={now} />
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// Person selector
function PersonSelector({ people, activePerson, activeIndex, onSelect, onAddPerson, onRemovePerson }: {
  people: { name: string; stopIds: string[] }[];
  activePerson: { name: string; stopIds: string[] };
  activeIndex: number;
  onSelect: (name: string) => void;
  onAddPerson: (name: string) => void;
  onRemovePerson: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false); setAdding(false); setNewName("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleAdd = () => {
    const trimmed = newName.trim();
    if (trimmed && !people.find(p => p.name.toLowerCase() === trimmed.toLowerCase())) {
      onAddPerson(trimmed);
      setNewName(""); setAdding(false); setOpen(false);
    }
  };

  const accentColor = getPersonColor(activeIndex);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => { setOpen(!open); setAdding(false); }}
        style={{
          display: "flex", alignItems: "center", gap: "8px",
          padding: "8px 14px",
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "8px",
          color: "#fff", fontSize: "15px", fontWeight: 600,
          cursor: "pointer", fontFamily: "inherit",
        }}
      >
        <span style={{
          width: "26px", height: "26px", borderRadius: "50%",
          background: accentColor,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "13px", fontWeight: 800, color: "#fff", flexShrink: 0,
        }}>
          {activePerson.name.charAt(0).toUpperCase()}
        </span>
        {activePerson.name}
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ marginLeft: "2px", transform: open ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>
          <path d="M3 4.5L6 7.5L9 4.5" stroke="#888" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", left: 0,
          minWidth: "240px", background: "#1a1a1a",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "10px", boxShadow: "0 12px 40px rgba(0,0,0,0.6)",
          zIndex: 100, overflow: "hidden",
        }}>
          <div style={{ padding: "4px 6px 2px 12px", marginTop: "10px" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#555" }}>People</span>
          </div>
          <div style={{ padding: "4px 6px" }}>
            {people.map((person, idx) => {
              const isActive = person.name === activePerson.name;
              const color = getPersonColor(idx);
              return (
                <div key={person.name} style={{
                  display: "flex", alignItems: "center", gap: "10px",
                  padding: "10px 12px", borderRadius: "6px", cursor: "pointer",
                  background: isActive ? `${color}18` : "transparent",
                }}
                onClick={() => { onSelect(person.name); setOpen(false); }}
                >
                  <span style={{
                    width: "30px", height: "30px", borderRadius: "50%",
                    background: isActive ? color : "#333",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "14px", fontWeight: 800, color: "#fff", flexShrink: 0,
                  }}>
                    {person.name.charAt(0).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, fontSize: "14px", fontWeight: isActive ? 600 : 400, color: isActive ? "#fff" : "#aaa" }}>
                    {person.name}
                  </span>
                  <span style={{ fontSize: "11px", color: "#555", marginRight: "4px" }}>
                    {person.stopIds.length} stop{person.stopIds.length !== 1 ? "s" : ""}
                  </span>
                  {people.length > 1 && (
                    <button
                      onClick={e => { e.stopPropagation(); onRemovePerson(person.name); }}
                      style={{ background: "none", border: "none", cursor: "pointer", color: "#444", fontSize: "16px", padding: "0 2px", lineHeight: 1 }}
                    >×</button>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "6px" }}>
            {!adding ? (
              <button
                onClick={() => setAdding(true)}
                style={{
                  width: "100%", padding: "10px 12px",
                  background: "transparent", border: "none", borderRadius: "6px",
                  color: "#888", fontSize: "13px", fontWeight: 500,
                  cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                }}
              >+ Add a person</button>
            ) : (
              <div style={{ display: "flex", gap: "6px", padding: "4px" }}>
                <input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") { setAdding(false); setNewName(""); } }}
                  placeholder="Name..."
                  autoFocus
                  style={{
                    flex: 1, padding: "8px 10px", background: "#0a0a0a",
                    border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px",
                    color: "#fff", fontSize: "13px", fontFamily: "inherit", outline: "none",
                  }}
                />
                <button onClick={handleAdd} style={{
                  padding: "8px 14px", background: "#EE352E", border: "none",
                  borderRadius: "6px", color: "#fff", fontSize: "12px", fontWeight: 700,
                  cursor: "pointer", fontFamily: "inherit",
                }}>Add</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Main App
// ============================================================

export default function Home() {
  const [people, setPeople] = useState<{ name: string; stopIds: string[] }[] | null>(null);
  const [activePersonName, setActivePersonName] = useState<string | null>(null);
  const [arrivalsMap, setArrivalsMap] = useState<Record<string, Arrival[]>>({});
  const [loadingStops, setLoadingStops] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(Date.now());
  const [showPicker, setShowPicker] = useState(false);
  const [search, setSearch] = useState("");

  // Load saved people from localStorage
  useEffect(() => {
    let data = null;
    try {
      const saved = localStorage.getItem("nyc-transit-people-v3");
      if (saved) data = JSON.parse(saved);
    } catch {}
    if (!data || !data.people || data.people.length === 0) {
      data = { people: DEFAULT_PEOPLE, active: DEFAULT_PEOPLE[0].name };
    }
    setPeople(data.people);
    setActivePersonName(data.active || data.people[0].name);
  }, []);

  const save = useCallback((ppl: typeof DEFAULT_PEOPLE, active: string) => {
    try { localStorage.setItem("nyc-transit-people-v3", JSON.stringify({ people: ppl, active })); } catch {}
  }, []);

  const activePerson = people ? people.find(p => p.name === activePersonName) || people[0] : null;
  const activeIndex = people ? people.findIndex(p => p.name === activePerson?.name) : 0;
  const favorites = activePerson
    ? activePerson.stopIds.map(id => STOP_LIBRARY.find(s => s.id === id)).filter(Boolean) as StopConfig[]
    : [];

  // Fetch arrivals for all favorite stops
  const refreshArrivals = useCallback(async () => {
    if (favorites.length === 0) return;
    const loading = new Set(favorites.map(f => f.id));
    setLoadingStops(loading);

    const results: Record<string, Arrival[]> = {};
    await Promise.all(
      favorites.map(async (stop) => {
        const arrivals = await fetchArrivalsForStop(stop);
        results[stop.id] = arrivals;
      })
    );

    setArrivalsMap(results);
    setLoadingStops(new Set());
  }, [favorites.map(f => f.id).join(",")]);

  // Refresh on mount and when favorites change
  useEffect(() => { refreshArrivals(); }, [refreshArrivals]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const id = setInterval(refreshArrivals, 30000);
    return () => clearInterval(id);
  }, [refreshArrivals]);

  // Tick every second for countdown display
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Actions
  const updatePerson = (name: string, newStopIds: string[]) => {
    if (!people) return;
    const updated = people.map(p => p.name === name ? { ...p, stopIds: newStopIds } : p);
    setPeople(updated);
    save(updated, activePersonName || "");
  };

  const addFavorite = (stop: StopConfig) => {
    if (!activePerson || activePerson.stopIds.includes(stop.id)) return;
    updatePerson(activePerson.name, [...activePerson.stopIds, stop.id]);
    // Immediately fetch arrivals for the new stop
    fetchArrivalsForStop(stop).then(arrivals => {
      setArrivalsMap(prev => ({ ...prev, [stop.id]: arrivals }));
    });
    setShowPicker(false);
    setSearch("");
  };

  const removeFavorite = (id: string) => {
    if (!activePerson) return;
    updatePerson(activePerson.name, activePerson.stopIds.filter(sid => sid !== id));
  };

  const addPerson = (name: string) => {
    if (!people) return;
    const updated = [...people, { name, stopIds: [] as string[] }];
    setPeople(updated);
    setActivePersonName(name);
    save(updated, name);
  };

  const removePerson = (name: string) => {
    if (!people) return;
    const updated = people.filter(p => p.name !== name);
    if (updated.length === 0) return;
    setPeople(updated);
    const newActive = name === activePersonName ? updated[0].name : activePersonName || "";
    setActivePersonName(newActive);
    save(updated, newActive);
  };

  const selectPerson = (name: string) => {
    setActivePersonName(name);
    setShowPicker(false);
    setSearch("");
    if (people) save(people, name);
  };

  const filtered = STOP_LIBRARY.filter(s =>
    !activePerson?.stopIds.includes(s.id) &&
    (s.name.toLowerCase().includes(search.toLowerCase()) ||
     s.lines.some(l => l.toLowerCase().includes(search.toLowerCase())))
  );

  if (!people || !activePerson) return null;

  const time = new Date(now);
  const timeStr = time.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const accentColor = getPersonColor(activeIndex);

  return (
    <div style={{
      minHeight: "100vh",
      background: "#0a0a0a",
      color: "#fff",
      fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
      padding: "0 0 40px",
    }}>
      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
        @keyframes slideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        input::placeholder { color: #555; }
        * { box-sizing: border-box; }
      `}</style>

      {/* Header */}
      <div style={{
        padding: "28px 24px 20px",
        borderBottom: `3px solid ${accentColor}`,
        background: "linear-gradient(180deg, #111 0%, #0a0a0a 100%)",
      }}>
        <div style={{
          display: "flex", alignItems: "flex-start", justifyContent: "space-between",
          maxWidth: "720px", margin: "0 auto",
        }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
              <div style={{
                width: "32px", height: "32px", borderRadius: "50%",
                background: accentColor, display: "flex", alignItems: "center",
                justifyContent: "center", fontWeight: 900, fontSize: "16px",
              }}>M</div>
              <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 800, letterSpacing: "-0.03em" }}>
                My Stops
              </h1>
            </div>
            <PersonSelector
              people={people}
              activePerson={activePerson}
              activeIndex={activeIndex}
              onSelect={selectPerson}
              onAddPerson={addPerson}
              onRemovePerson={removePerson}
            />
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{
              fontSize: "22px", fontWeight: 300, color: "#888",
              fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em",
            }}>{timeStr}</div>
            <p style={{
              margin: "4px 0 0", fontSize: "12px", color: "#666",
              letterSpacing: "0.05em", textTransform: "uppercase",
            }}>NYC Transit Tracker</p>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "20px 24px" }}>
        {/* Add stop button */}
        {!showPicker && (
          <button
            onClick={() => setShowPicker(true)}
            style={{
              width: "100%", padding: "14px",
              background: "rgba(255,255,255,0.03)",
              border: "2px dashed rgba(255,255,255,0.12)",
              borderRadius: "12px", color: "#888",
              fontSize: "14px", fontWeight: 600,
              cursor: "pointer", fontFamily: "inherit", marginBottom: "20px",
            }}
          >
            + Add a Stop for {activePerson.name}
          </button>
        )}

        {/* Stop picker */}
        {showPicker && (
          <div style={{
            background: "#141414", borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.1)",
            padding: "16px", marginBottom: "20px",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search stops or lines..."
                autoFocus
                style={{
                  flex: 1, padding: "10px 14px", background: "#0a0a0a",
                  border: "1px solid rgba(255,255,255,0.12)", borderRadius: "8px",
                  color: "#fff", fontSize: "14px", fontFamily: "inherit", outline: "none",
                }}
              />
              <button
                onClick={() => { setShowPicker(false); setSearch(""); }}
                style={{ background: "none", border: "none", color: "#888", fontSize: "14px", cursor: "pointer", fontFamily: "inherit", padding: "10px" }}
              >Cancel</button>
            </div>
            <div style={{ maxHeight: "280px", overflowY: "auto" }}>
              {filtered.length === 0 ? (
                <div style={{ padding: "20px", textAlign: "center", color: "#555", fontSize: "13px" }}>No matching stops</div>
              ) : (
                filtered.map(stop => (
                  <button
                    key={stop.id}
                    onClick={() => addFavorite(stop)}
                    style={{
                      width: "100%", padding: "10px 12px",
                      background: "transparent", border: "none",
                      borderRadius: "8px", cursor: "pointer",
                      display: "flex", alignItems: "center", gap: "12px",
                      textAlign: "left", fontFamily: "inherit",
                    }}
                  >
                    <span style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase", color: stop.type === "bus" ? "#4A9FFF" : "#FF6B35", width: "42px", flexShrink: 0 }}>
                      {stop.type}
                    </span>
                    <span style={{ flex: 1, color: "#e0e0e0", fontSize: "14px", fontWeight: 500 }}>{stop.name}</span>
                    <div style={{ display: "flex", gap: "3px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {stop.lines.slice(0, 6).map(l => <LineBadge key={l} line={l} size="sm" />)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Stop cards */}
        {favorites.length === 0 && !showPicker ? (
          <div style={{ textAlign: "center", padding: "60px 20px", color: "#444" }}>
            <div style={{ fontSize: "48px", marginBottom: "16px", opacity: 0.3 }}>🚇</div>
            <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "6px", color: "#555" }}>
              No stops for {activePerson.name} yet
            </div>
            <div style={{ fontSize: "13px" }}>Add frequent stops to track arrivals</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {favorites.map((stop, i) => (
              <div key={stop.id} style={{ animation: `slideIn 0.3s ease ${i * 0.05}s both` }}>
                <StopCard
                  stop={stop}
                  arrivals={arrivalsMap[stop.id] || []}
                  onRemove={removeFavorite}
                  now={now}
                  loading={loadingStops.has(stop.id)}
                />
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: "32px", textAlign: "center", fontSize: "11px", color: "#444", lineHeight: 1.5 }}>
          Live MTA data · Auto-refreshes every 30s
          <br />
          <button
            onClick={refreshArrivals}
            style={{
              background: "none", border: "none", color: "#666",
              cursor: "pointer", fontFamily: "inherit", fontSize: "11px",
              textDecoration: "underline", marginTop: "4px",
            }}
          >
            Refresh now
          </button>
        </div>
      </div>
    </div>
  );
}