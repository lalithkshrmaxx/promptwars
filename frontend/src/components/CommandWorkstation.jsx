import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { CloudRain, Layers, MapPin, RotateCcw, Satellite } from "lucide-react";
import { escapeHtml } from "../utils/sanitize";
import RescuePlanTab from "./tabs/RescuePlanTab";
import SwarmTab from "./tabs/SwarmTab";
import AskAgentTab from "./tabs/AskAgentTab";
import DroneInspectorTab from "./tabs/DroneInspectorTab";
import ComplexDataTab from "./tabs/ComplexDataTab";

const SEVERITY_COLORS = {
  SUBMERGED: "#C24D08",
  SEVERE_DAMAGE: "#C24D08",
  MODERATE_DAMAGE: "#B45309",
  INTACT: "#0F5298",
};

const TABS = [
  { id: "plan", label: "Rescue Plan" },
  { id: "swarm", label: "7-Agent Swarm" },
  { id: "agent", label: "Ask AI Agent" },
  { id: "inspect", label: "Drone & NavIC" },
  { id: "data", label: "Complex Data" },
];

function getDroneImageForDetection(scenarioId, objectClass) {
  if (scenarioId === "hill_landslide") return "/images/drone_wayanad_landslide.jpg";
  if (objectClass === "person") return "/images/drone_ndrf_rescue.jpg";
  return "/images/drone_chennai_flood.jpg";
}

/**
 * Interactive OpenStreetMap / Satellite disaster command workstation with 5 accessible control tabs.
 */
export default function CommandWorkstation({
  mission,
  onInjectSos,
  onToggleEdgeBlock,
  onReassignUnit,
  onResetScenario,
  onAskAgent,
  surgeHours = 0,
  onChangeSurgeHours,
  selectedDetection,
  onSelectDetection,
  darkMode = false,
  loading,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layersGroupRef = useRef(null);
  const unitsLayerRef = useRef(null);
  const tileLayerRef = useRef(null);
  const frameCanvasRef = useRef(null);

  const [activeTab, setActiveTab] = useState("plan");
  const [showLayersMenu, setShowLayersMenu] = useState(false);
  const [layers, setLayers] = useState({
    sar: true,
    detections: true,
    roads: true,
    facilities: true,
    routes: true,
    units: true,
  });
  const [baseMapMode, setBaseMapMode] = useState("tactical");
  const [sosMode, setSosMode] = useState(false);
  const [sosSurvivors, setSosSurvivors] = useState(6);
  const [sosToast, setSosToast] = useState("");
  const [approvedDispatches, setApprovedDispatches] = useState({});
  const [splitPct, setSplitPct] = useState(50);
  const [swarmAnimStep, setSwarmAnimStep] = useState(7);

  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      text: "I'm your RAKSHAK AI Rescue Commander powered by Google Gemini. Ask me about priority survivors, blocked bridges, surge forecasts, or hospital capacities.",
      mode: "ready",
    },
  ]);

  const sosModeRef = useRef(sosMode);
  const sosSurvivorsRef = useRef(sosSurvivors);
  sosModeRef.current = sosMode;
  sosSurvivorsRef.current = sosSurvivors;

  const sendChatQuestion = async (qText) => {
    const trimmed = qText.trim();
    if (!trimmed || chatLoading || !onAskAgent) return;
    const nextHistory = [...chatMessages, { role: "user", text: trimmed }];
    setChatMessages(nextHistory);
    setChatInput("");
    setChatLoading(true);
    const res = await onAskAgent(trimmed, nextHistory);
    setChatMessages((prev) => [...prev, { role: "assistant", text: res.answer, mode: res.mode }]);
    setChatLoading(false);
  };

  const triggerSwarmReplay = () => {
    setSwarmAnimStep(0);
    let step = 0;
    const iv = setInterval(() => {
      step += 1;
      setSwarmAnimStep(step);
      if (step >= 7) clearInterval(iv);
    }, 240);
  };

  // Close Layers dropdown on Escape key
  useEffect(() => {
    if (!showLayersMenu) return;
    const onKey = (e) => {
      if (e.key === "Escape") setShowLayersMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showLayersMenu]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [mission?.scenario?.center_lat || 13.0125, mission?.scenario?.center_lon || 80.2215],
      zoom: mission?.scenario?.zoom || 13,
      zoomControl: true,
    });

    const group = L.layerGroup().addTo(map);
    const unitsGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersGroupRef.current = group;
    unitsLayerRef.current = unitsGroup;

    const timer = setTimeout(() => map.invalidateSize(), 250);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapContainerRef.current);

    map.on("click", (e) => {
      if (sosModeRef.current) {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lon = Number(e.latlng.lng.toFixed(6));
        onInjectSos({ lat, lon, survivors: sosSurvivorsRef.current, label: "Map SOS Pin" });
        setSosMode(false);
        setSosToast(`SOS Pin dropped at ${lat.toFixed(4)}°, ${lon.toFixed(4)}° (${sosSurvivorsRef.current} people)`);
        setTimeout(() => setSosToast(""), 4000);
      }
    });

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layersGroupRef.current = null;
      unitsLayerRef.current = null;
    };
  }, []);

  // Switch Base Tile Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    if (baseMapMode === "satellite") {
      tileLayerRef.current = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { attribution: "Tiles &copy; Esri", maxZoom: 19 }
      ).addTo(map);
    } else if (darkMode) {
      tileLayerRef.current = L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
        { attribution: "&copy; OpenStreetMap &copy; CARTO", maxZoom: 19 }
      ).addTo(map);
    } else {
      const osmLayer = L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 }
      );
      osmLayer.on("tileerror", () => {
        if (mapRef.current && tileLayerRef.current === osmLayer) {
          mapRef.current.removeLayer(osmLayer);
          tileLayerRef.current = L.tileLayer(
            "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
            { attribution: "&copy; OpenStreetMap &copy; CARTO", maxZoom: 19 }
          ).addTo(mapRef.current);
        }
      });
      tileLayerRef.current = osmLayer.addTo(map);
    }
  }, [baseMapMode, darkMode]);

  // Recenter and refresh agent chat context on scenario change
  useEffect(() => {
    if (!mission?.scenario) return;
    if (mapRef.current) {
      mapRef.current.setView(
        [mission.scenario.center_lat, mission.scenario.center_lon],
        mission.scenario.zoom || 13,
        { animate: true }
      );
    }
    setChatMessages([
      {
        role: "assistant",
        text: `Loaded "${mission.scenario.title}". Ask me about survivor priorities, NavIC pins, blocked roads, surge forecasts, or hospital beds.`,
        mode: "ready",
      },
    ]);
  }, [mission?.scenario?.scenario_id]);

  // Draw static geospatial layers (all text escaped via escapeHtml)
  useEffect(() => {
    const group = layersGroupRef.current;
    if (!group || !mission) return;
    group.clearLayers();

    const nodesMap = Object.fromEntries((mission.road_nodes || []).map((n) => [n.node_id, n]));

    if (layers.sar) {
      for (const sl of mission.scenario?.sensor_layers || []) {
        if (sl.sensor_type !== "SAR") continue;
        for (const poly of sl.geojson_polygons || []) {
          const isSub = poly.severity === "SUBMERGED";
          L.polygon(poly.coordinates, {
            color: isSub ? "#0F5298" : "#C24D08",
            weight: 1.5,
            fillColor: isSub ? "#0F5298" : "#C24D08",
            fillOpacity: 0.18,
            dashArray: "4 4",
          })
            .bindTooltip(escapeHtml(`${poly.name} (${poly.depth_m}m)`), { sticky: true })
            .addTo(group);
        }
      }
    }

    if (layers.roads) {
      for (const edge of mission.road_edges || []) {
        const n1 = nodesMap[edge.from_node];
        const n2 = nodesMap[edge.to_node];
        if (!n1 || !n2) continue;
        const color = edge.blocked ? "#DC2626" : edge.flood_depth_m > 0.5 ? "#C24D08" : "#334155";
        L.polyline([[n1.lat, n1.lon], [n2.lat, n2.lon]], {
          color,
          weight: edge.blocked ? 3.5 : 2,
          opacity: edge.blocked ? 0.9 : 0.55,
          dashArray: edge.blocked ? "6 6" : undefined,
        })
          .bindTooltip(
            escapeHtml(`${edge.name} · ${edge.blocked ? "Blocked" : `${edge.effective_time_min} min (${edge.flood_depth_m}m water)`}`),
            { sticky: true }
          )
          .addTo(group);
      }
    }

    if (layers.routes) {
      for (const route of mission.routes || []) {
        const routeColor =
          route.mode === "helicopter" ? "#0F5298" : route.mode.includes("boat") ? "#0284C7" : "#15803D";
        L.polyline(route.coordinates, { color: routeColor, weight: 4, opacity: 0.92, dashArray: "8 6" })
          .bindTooltip(escapeHtml(`${route.mode.toUpperCase()} Route · ${route.estimated_time_min} min`), { sticky: true })
          .addTo(group);
      }
    }

    if (layers.facilities) {
      for (const fac of mission.facilities || []) {
        const badge = fac.facility_type === "hospital" ? "H+" : fac.facility_type === "helipad" ? "HP" : "CAMP";
        const safeLabel = escapeHtml(`${badge} ${fac.name.split(" ")[0]} (${fac.available_beds})`);
        const icon = L.divIcon({
          className: "",
          html: `<div style="background:#14181F;color:#F6F5F0;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:700;white-space:nowrap;border:1px solid #E86A17;box-shadow:0 1px 4px rgba(0,0,0,0.25);">${safeLabel}</div>`,
          iconSize: [110, 22],
        });
        L.marker([fac.lat, fac.lon], { icon })
          .bindTooltip(escapeHtml(`${fac.name} · ${fac.available_beds}/${fac.capacity} beds/slots free`))
          .addTo(group);
      }
    }

    if (layers.detections) {
      for (const feat of mission.detections_geojson?.features || []) {
        const [lon, lat] = feat.geometry.coordinates;
        const p = feat.properties;
        const color = SEVERITY_COLORS[p.damage_severity] || "#14181F";
        const isSelected = selectedDetection?.properties?.detection_id === p.detection_id;
        const isSos = String(p.detection_id || "").startsWith("DET-SOS");

        const marker = L.circleMarker([lat, lon], {
          radius: isSelected || isSos ? 11 : 7,
          color: isSos ? "#FFFFFF" : isSelected ? "#0F5298" : "#FFFFFF",
          weight: isSelected || isSos ? 3 : 2,
          fillColor: isSos ? "#C24D08" : color,
          fillOpacity: 0.98,
        });

        marker.bindTooltip(
          escapeHtml(
            `${p.detection_id} · ${p.object_class.toUpperCase()} (${p.damage_severity.replace("_", " ")})` +
              (p.survivor_count_est ? ` · ${p.survivor_count_est} people` : "")
          ),
          { direction: "top" }
        );
        marker.on("click", () => {
          onSelectDetection(feat);
          setActiveTab("inspect");
        });
        marker.addTo(group);
      }
    }
  }, [mission, layers, selectedDetection, onSelectDetection]);

  // Animate rescue units smoothly along active routes
  useEffect(() => {
    const unitsGroup = unitsLayerRef.current;
    if (!unitsGroup || !mission) return;
    unitsGroup.clearLayers();
    if (!layers.units || !mission.routes?.length) return;

    const unitMarkers = [];
    for (const route of mission.routes) {
      if (!route.coordinates || route.coordinates.length < 2) continue;
      const unit = (mission.units || []).find((u) => u.unit_id === route.unit_id);
      const badgeText = unit?.unit_type === "HELICOPTER" ? "AIR" : unit?.unit_type === "NDRF_BOAT" ? "BOAT" : "AMB";
      const bg = unit?.unit_type === "HELICOPTER" ? "#0F5298" : "#C24D08";

      const icon = L.divIcon({
        className: "",
        html: `<div style="background:${bg};color:#fff;border:2px solid #fff;border-radius:999px;padding:2px 6px;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">${escapeHtml(badgeText)}</div>`,
        iconSize: [44, 22],
      });

      const marker = L.marker(route.coordinates[0], { icon })
        .bindTooltip(escapeHtml(`${unit?.callsign || route.unit_id} → ${route.target_cluster_id} (${route.estimated_time_min} min)`))
        .addTo(unitsGroup);

      unitMarkers.push({ marker, coords: route.coordinates });
    }

    let t = 0;
    const interval = setInterval(() => {
      t = (t + 0.025) % 1;
      for (const item of unitMarkers) {
        const pts = item.coords;
        const segFloat = t * (pts.length - 1);
        const idx = Math.min(pts.length - 2, Math.floor(segFloat));
        const frac = segFloat - idx;
        item.marker.setLatLng([
          pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac,
          pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac,
        ]);
      }
    }, 80);

    return () => clearInterval(interval);
  }, [mission, layers.units]);

  const features = mission?.detections_geojson?.features || [];
  const active = selectedDetection || features[0] || null;
  const props = active?.properties || {};
  const math = props.georef_math || {};
  const pose = props.uav_pose || {};
  const intr = props.intrinsics || {};

  // Draw Real Drone Recon Photo + Pinhole Overlay
  useEffect(() => {
    if (activeTab !== "inspect") return;
    const canvas = frameCanvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d");
    const w = 420;
    const h = 236;
    canvas.width = w;
    canvas.height = h;

    const drawOverlay = () => {
      const sx = w / (intr.image_width || 1920);
      const sy = h / (intr.image_height || 1080);
      const cx = (intr.cx || 960) * sx;
      const cy = (intr.cy || 540) * sy;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();

      const bbox = props.bbox_px || [880, 490, 965, 560];
      const bx = bbox[0] * sx;
      const by = bbox[1] * sy;
      const bw = (bbox[2] - bbox[0]) * sx;
      const bh = (bbox[3] - bbox[1]) * sy;

      ctx.fillStyle = "rgba(194, 77, 8, 0.22)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = "#FB923C";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, by, bw, bh);

      const gu = (math.u_px || 960) * sx;
      const gv = (math.v_px || 540) * sy;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(gu, gv, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(20, 24, 31, 0.82)";
      ctx.fillRect(0, 0, w, 26);
      ctx.fillRect(0, h - 24, w, 24);

      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#F6F5F0";
      ctx.fillText(
        `${props.frame_id || "UAV"} · ${props.uav_id || "UAV-ISRO"} · NAVIC ${pose.navic_satellites_locked || 7} SATS`,
        8,
        16
      );
      ctx.fillStyle = "#FB923C";
      ctx.fillText(
        `LOCK ${(props.object_class || "").toUpperCase()} (${(props.confidence * 100 || 90).toFixed(0)}%) · ${math.wgs84_coords?.[0]}°N, ${math.wgs84_coords?.[1]}°E`,
        8,
        h - 8
      );
    };

    const img = new Image();
    img.src = getDroneImageForDetection(mission?.scenario?.scenario_id, props.object_class);
    img.onload = () => {
      ctx.drawImage(img, 0, 0, w, h);
      drawOverlay();
    };
    img.onerror = () => {
      ctx.fillStyle = "#14181F";
      ctx.fillRect(0, 0, w, h);
      drawOverlay();
    };
  }, [activeTab, active, props, math, intr, pose, mission?.scenario?.scenario_id]);

  const handleDownloadGeoJson = () => {
    if (!mission) return;
    const payload = {
      exported_at_utc: new Date().toISOString(),
      scenario: mission.scenario,
      weather_telemetry: mission.weather_telemetry,
      navic_telemetry: mission.navic_telemetry,
      hydrology_forecast: mission.hydrology_forecast,
      sitrep: mission.sitrep,
      detections_geojson: mission.detections_geojson,
      dispatches: mission.dispatches,
      routes: mission.routes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rakshak_${mission.scenario.scenario_id}_package.geojson.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTabKeyDown = (e, idx) => {
    if (e.key === "ArrowRight") {
      const next = TABS[(idx + 1) % TABS.length];
      setActiveTab(next.id);
      document.getElementById(`tab-${next.id}`)?.focus();
    } else if (e.key === "ArrowLeft") {
      const prev = TABS[(idx - 1 + TABS.length) % TABS.length];
      setActiveTab(prev.id);
      document.getElementById(`tab-${prev.id}`)?.focus();
    }
  };

  const totalSurvivors = (mission?.victim_clusters || []).reduce((s, c) => s + c.estimated_survivors, 0);
  const weather = mission?.weather_telemetry || {};
  const navic = mission?.navic_telemetry || {};
  const hydro = mission?.hydrology_forecast || {};

  return (
    <section
      aria-label="Disaster map and mission control workstation"
      className="flex flex-col lg:h-[calc(100vh-56px)] lg:flex-row"
    >
      {/* LEFT / CENTER: Interactive Map */}
      <div
        role="region"
        aria-label="Interactive OpenStreetMap disaster rescue map"
        className="relative h-[55vh] w-full border-b border-[#14181F]/12 lg:h-full lg:w-[60%] lg:border-b-0 lg:border-r"
      >
        <div ref={mapContainerRef} className={`h-full w-full ${sosMode ? "cursor-crosshair" : ""}`} />

        {/* Floating Top-Left Map Controls */}
        <div className="no-print absolute left-4 top-4 z-[400] flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={sosMode}
            onClick={() => setSosMode((v) => !v)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold shadow-sm transition ${
              sosMode
                ? "bg-[#C24D08] text-white"
                : "border border-[#C24D08]/50 bg-white text-[#B84505] hover:bg-[#C24D08] hover:text-white"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            {sosMode ? "Click map to drop SOS..." : "Drop SOS Pin"}
          </button>

          {sosMode && (
            <div className="flex items-center gap-1.5 rounded-md border border-[#14181F]/25 bg-white px-2.5 py-1.5 text-xs text-[#14181F] shadow-sm">
              <label htmlFor="sos-survivors-input" className="text-[#14181F]/80">
                People:
              </label>
              <input
                id="sos-survivors-input"
                type="number"
                min={1}
                max={100}
                value={sosSurvivors}
                onChange={(e) => setSosSurvivors(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="w-12 rounded border border-[#14181F]/25 px-1 py-0.5 font-mono text-xs"
              />
            </div>
          )}

          <div className="relative">
            <button
              type="button"
              aria-expanded={showLayersMenu}
              aria-haspopup="true"
              aria-controls="map-layers-menu"
              onClick={() => setShowLayersMenu((v) => !v)}
              className="flex items-center gap-1.5 rounded-md border border-[#14181F]/25 bg-white px-3 py-2 text-xs font-medium text-[#14181F] shadow-sm hover:bg-[#F6F5F0]"
            >
              <Layers className="h-3.5 w-3.5 text-[#0F5298]" aria-hidden="true" />
              Layers
            </button>
            {showLayersMenu && (
              <div
                id="map-layers-menu"
                role="group"
                aria-label="Toggle map overlays"
                className="absolute left-0 top-11 w-56 rounded-md border border-[#14181F]/20 bg-white p-2.5 text-[#14181F] shadow-lg"
              >
                {[
                  { key: "sar", label: "Flood & Danger Zones" },
                  { key: "detections", label: "People & Damage Pins" },
                  { key: "roads", label: "Roads & Bridges" },
                  { key: "routes", label: "Rescue Routes" },
                  { key: "units", label: "Live Moving Rescue Units" },
                  { key: "facilities", label: "Hospitals & Shelters" },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs hover:bg-[#F6F5F0]"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={layers[item.key]}
                      onChange={(e) => setLayers((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                      className="accent-[#C24D08]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-pressed={baseMapMode === "satellite"}
            onClick={() => setBaseMapMode((m) => (m === "tactical" ? "satellite" : "tactical"))}
            className="rounded-md border border-[#14181F]/25 bg-white px-3 py-2 text-xs font-medium text-[#14181F] shadow-sm hover:bg-[#F6F5F0]"
          >
            {baseMapMode === "satellite" ? "OpenStreetMap" : "Satellite View"}
          </button>
        </div>

        {/* Floating Live Telemetry Pill on Map */}
        <div
          className={`pointer-events-none absolute right-4 top-4 z-[400] hidden items-center gap-3 rounded-md border px-3 py-2 font-mono text-[11px] shadow-sm xl:flex ${
            darkMode
              ? "border-white/15 bg-[#18202C]/95 text-[#F1F5F9]"
              : "border-[#14181F]/15 bg-white/95 text-[#14181F]"
          }`}
        >
          <span className={`flex items-center gap-1 ${darkMode ? "text-blue-300" : "text-[#0F5298]"}`}>
            <CloudRain className="h-3.5 w-3.5" aria-hidden="true" /> {weather.rainfall_mm_hr || 68.4} mm/h
          </span>
          <span aria-hidden="true">·</span>
          <span className={`flex items-center gap-1 ${darkMode ? "text-[#FB923C]" : "text-[#B84505]"}`}>
            <Satellite className="h-3.5 w-3.5" aria-hidden="true" /> NavIC {navic.min_satellites_locked || 7} sats
          </span>
        </div>

        {/* SOS Confirmation Toast */}
        {sosToast && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-16 z-[400] -translate-x-1/2 rounded-md bg-[#C24D08] px-3.5 py-2 text-xs font-semibold text-white shadow-md"
          >
            {sosToast}
          </div>
        )}

        {/* Legend */}
        <div
          className={`pointer-events-none absolute bottom-4 left-4 z-[400] flex flex-wrap items-center gap-4 rounded-md border px-3 py-2 text-xs shadow-sm ${
            darkMode
              ? "border-white/15 bg-[#18202C]/95 text-[#F1F5F9]"
              : "border-[#0F5298]/20 bg-white/95 text-[#14181F]"
          }`}
        >
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C24D08]" aria-hidden="true" /> Critical / Boat
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#B45309]" aria-hidden="true" /> Moderate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0F5298]" aria-hidden="true" /> Air / Safe Route
          </span>
        </div>
      </div>

      {/* RIGHT PANEL: 5-Tab Mission Control */}
      <aside
        aria-label="Mission control details and AI agent tools"
        className={`flex h-full w-full flex-col lg:w-[40%] ${
          darkMode ? "bg-[#0F141B] text-[#F1F5F9]" : "bg-[#F6F5F0] text-[#14181F]"
        }`}
      >
        <div
          className={`border-b px-5 pt-4 ${
            darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className={`text-base font-bold ${darkMode ? "text-white" : "text-[#14181F]"}`}>
                {mission?.scenario?.title}
              </h2>
              <p className={`mt-0.5 text-xs ${darkMode ? "text-white/75" : "text-[#14181F]/75"}`}>
                {totalSurvivors} survivors · {mission?.dispatches?.length || 0} dispatches ·{" "}
                <span className={`font-semibold ${darkMode ? "text-[#FB923C]" : "text-[#B84505]"}`}>
                  {mission?.agent_traces?.length || 7} AI Agents Active
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onResetScenario}
              disabled={loading}
              aria-label="Reset scenario to default state"
              title="Reset scenario"
              className="rounded-md border border-[#14181F]/20 p-1.5 opacity-80 hover:opacity-100"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Mission control panels"
            className="mt-3 flex gap-4 overflow-x-auto"
          >
            {TABS.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 border-b-2 pb-2.5 text-xs font-semibold transition ${
                    selected
                      ? darkMode
                        ? "border-[#FB923C] text-[#FB923C]"
                        : "border-[#C24D08] text-[#B84505]"
                      : darkMode
                      ? "border-transparent text-white/70 hover:text-[#FB923C]"
                      : "border-transparent text-[#14181F]/70 hover:text-[#B84505]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Accessible Tabpanel */}
        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="flex-1 overflow-y-auto p-5"
        >
          {activeTab === "plan" && (
            <RescuePlanTab
              mission={mission}
              surgeHours={surgeHours}
              onChangeSurgeHours={onChangeSurgeHours}
              approvedDispatches={approvedDispatches}
              onApproveDispatch={(id) => setApprovedDispatches((prev) => ({ ...prev, [id]: true }))}
              onReassignUnit={onReassignUnit}
              onToggleEdgeBlock={onToggleEdgeBlock}
              darkMode={darkMode}
            />
          )}

          {activeTab === "swarm" && (
            <SwarmTab
              mission={mission}
              swarmAnimStep={swarmAnimStep}
              onReplaySwarm={triggerSwarmReplay}
              darkMode={darkMode}
            />
          )}

          {activeTab === "agent" && (
            <AskAgentTab
              chatMessages={chatMessages}
              chatInput={chatInput}
              chatLoading={chatLoading}
              onChangeInput={setChatInput}
              onSendQuestion={sendChatQuestion}
              darkMode={darkMode}
            />
          )}

          {activeTab === "inspect" && (
            <DroneInspectorTab
              features={features}
              active={active}
              props={props}
              math={math}
              pose={pose}
              frameCanvasRef={frameCanvasRef}
              onSelectDetection={onSelectDetection}
              splitPct={splitPct}
              onChangeSplitPct={setSplitPct}
              darkMode={darkMode}
            />
          )}

          {activeTab === "data" && (
            <ComplexDataTab
              mission={mission}
              weather={weather}
              navic={navic}
              hydro={hydro}
              onDownloadGeoJson={handleDownloadGeoJson}
              darkMode={darkMode}
            />
          )}
        </div>
      </aside>
    </section>
  );
}
