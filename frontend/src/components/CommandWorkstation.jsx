import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  Activity,
  Bot,
  Check,
  CloudRain,
  Crosshair,
  Database,
  Download,
  Layers,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  Route,
  Satellite,
  Send,
  SlidersHorizontal,
  Waves,
} from "lucide-react";

const SEVERITY_COLORS = {
  SUBMERGED: "#E86A17",
  SEVERE_DAMAGE: "#E86A17",
  MODERATE_DAMAGE: "#F59E0B",
  INTACT: "#0F5298",
};

function getDroneImageForDetection(scenarioId, objectClass) {
  if (scenarioId === "hill_landslide") return "/images/drone_wayanad_landslide.jpg";
  if (objectClass === "person") return "/images/drone_ndrf_rescue.jpg";
  return "/images/drone_chennai_flood.jpg";
}

export default function CommandWorkstation({
  mission,
  onInjectSos,
  onToggleEdgeBlock,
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

  const [activeTab, setActiveTab] = useState("plan"); // "plan" | "swarm" | "agent" | "inspect" | "data"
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

  // Gemini AI Agent Chat state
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
    setChatMessages((prev) => [
      ...prev,
      { role: "assistant", text: res.answer, mode: res.mode },
    ]);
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
        onInjectSos({
          lat,
          lon,
          survivors: sosSurvivorsRef.current,
          label: "Map SOS Pin",
        });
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

  // Draw static geospatial layers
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
            color: isSub ? "#0F5298" : "#E86A17",
            weight: 1.5,
            fillColor: isSub ? "#0F5298" : "#E86A17",
            fillOpacity: 0.18,
            dashArray: "4 4",
          })
            .bindTooltip(`${poly.name} (${poly.depth_m}m)`, { sticky: true })
            .addTo(group);
        }
      }
    }

    if (layers.roads) {
      for (const edge of mission.road_edges || []) {
        const n1 = nodesMap[edge.from_node];
        const n2 = nodesMap[edge.to_node];
        if (!n1 || !n2) continue;

        const color = edge.blocked ? "#DC2626" : edge.flood_depth_m > 0.5 ? "#E86A17" : "#334155";
        L.polyline(
          [
            [n1.lat, n1.lon],
            [n2.lat, n2.lon],
          ],
          {
            color,
            weight: edge.blocked ? 3.5 : 2,
            opacity: edge.blocked ? 0.9 : 0.55,
            dashArray: edge.blocked ? "6 6" : undefined,
          }
        )
          .bindTooltip(
            `${edge.name} · ${edge.blocked ? "Blocked" : `${edge.effective_time_min} min (${edge.flood_depth_m}m water)`}`,
            { sticky: true }
          )
          .addTo(group);
      }
    }

    if (layers.routes) {
      for (const route of mission.routes || []) {
        const routeColor =
          route.mode === "helicopter" ? "#0F5298" : route.mode.includes("boat") ? "#0284C7" : "#15803D";
        L.polyline(route.coordinates, {
          color: routeColor,
          weight: 4,
          opacity: 0.92,
          dashArray: "8 6",
        })
          .bindTooltip(`${route.mode.toUpperCase()} Route · ${route.estimated_time_min} min`, { sticky: true })
          .addTo(group);
      }
    }

    if (layers.facilities) {
      for (const fac of mission.facilities || []) {
        const icon = L.divIcon({
          className: "",
          html: `<div style="background:#14181F;color:#F6F5F0;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:700;white-space:nowrap;border:1px solid #E86A17;box-shadow:0 1px 4px rgba(0,0,0,0.25);">${
            fac.facility_type === "hospital" ? "H+" : fac.facility_type === "helipad" ? "HP" : "CAMP"
          } ${fac.name.split(" ")[0]} (${fac.available_beds})</div>`,
          iconSize: [110, 22],
        });
        L.marker([fac.lat, fac.lon], { icon })
          .bindTooltip(`${fac.name} · ${fac.available_beds}/${fac.capacity} beds/slots free`)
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
          fillColor: isSos ? "#E86A17" : color,
          fillOpacity: 0.98,
        });

        marker.bindTooltip(
          `${p.detection_id} · ${p.object_class.toUpperCase()} (${p.damage_severity.replace("_", " ")})` +
            (p.survivor_count_est ? ` · ${p.survivor_count_est} people` : ""),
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

  // Animate rescue units smoothly along their assigned routes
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
      const bg = unit?.unit_type === "HELICOPTER" ? "#0F5298" : "#E86A17";

      const icon = L.divIcon({
        className: "",
        html: `<div style="background:${bg};color:#fff;border:2px solid #fff;border-radius:999px;padding:2px 6px;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">${badgeText}</div>`,
        iconSize: [44, 22],
      });

      const marker = L.marker(route.coordinates[0], { icon })
        .bindTooltip(`${unit?.callsign || route.unit_id} → ${route.target_cluster_id} (${route.estimated_time_min} min)`)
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
        const lat = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac;
        const lon = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac;
        item.marker.setLatLng([lat, lon]);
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

  // Draw REAL Drone Recon Photo + Pinhole Bounding Box Overlay on Canvas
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

      // Principal point crosshair
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();

      // Bounding box
      const bbox = props.bbox_px || [880, 490, 965, 560];
      const bx = bbox[0] * sx;
      const by = bbox[1] * sy;
      const bw = (bbox[2] - bbox[0]) * sx;
      const bh = (bbox[3] - bbox[1]) * sy;

      const color =
        props.damage_severity === "SUBMERGED" || props.damage_severity === "SEVERE_DAMAGE"
          ? "#E86A17"
          : "#F59E0B";

      ctx.fillStyle = "rgba(232, 106, 23, 0.2)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, by, bw, bh);

      // Ground contact point (u, v)
      const gu = (math.u_px || 960) * sx;
      const gv = (math.v_px || 540) * sy;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(gu, gv, 4, 0, Math.PI * 2);
      ctx.fill();

      // HUD telemetry bar at top and bottom
      ctx.fillStyle = "rgba(20, 24, 31, 0.78)";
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

  const totalSurvivors = (mission?.victim_clusters || []).reduce((s, c) => s + c.estimated_survivors, 0);
  const weather = mission?.weather_telemetry || {};
  const navic = mission?.navic_telemetry || {};
  const hydro = mission?.hydrology_forecast || {};

  return (
    <div className="flex flex-col lg:h-[calc(100vh-56px)] lg:flex-row">
      {/* LEFT / CENTER: Interactive Map */}
      <div className="relative h-[55vh] w-full border-b border-[#14181F]/12 lg:h-full lg:w-[60%] lg:border-b-0 lg:border-r">
        <div
          ref={mapContainerRef}
          className={`h-full w-full ${sosMode ? "cursor-crosshair" : ""}`}
        />

        {/* Floating Top-Left Map Controls */}
        <div className="no-print absolute left-4 top-4 z-[400] flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSosMode((v) => !v)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold shadow-sm transition ${
              sosMode
                ? "bg-[#E86A17] text-white"
                : "border border-[#E86A17]/40 bg-white text-[#E86A17] hover:bg-[#E86A17] hover:text-white"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            {sosMode ? "Click map to drop SOS..." : "Drop SOS Pin"}
          </button>

          {sosMode && (
            <div className="flex items-center gap-1.5 rounded-md border border-[#14181F]/20 bg-white px-2.5 py-1.5 text-xs text-[#14181F] shadow-sm">
              <span className="text-[#14181F]/70">People:</span>
              <input
                type="number"
                min={1}
                max={40}
                value={sosSurvivors}
                onChange={(e) => setSosSurvivors(Number(e.target.value) || 1)}
                className="w-11 rounded border border-[#14181F]/20 px-1 py-0.5 font-mono text-xs"
              />
            </div>
          )}

          <div className="relative">
            <button
              onClick={() => setShowLayersMenu((v) => !v)}
              className="flex items-center gap-1.5 rounded-md border border-[#14181F]/20 bg-white px-3 py-2 text-xs font-medium text-[#14181F] shadow-sm hover:bg-[#F6F5F0]"
            >
              <Layers className="h-3.5 w-3.5 text-[#0F5298]" />
              Layers
            </button>
            {showLayersMenu && (
              <div className="absolute left-0 top-11 w-56 rounded-md border border-[#14181F]/15 bg-white p-2.5 text-[#14181F] shadow-lg">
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
                      className="accent-[#E86A17]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => setBaseMapMode((m) => (m === "tactical" ? "satellite" : "tactical"))}
            className="rounded-md border border-[#14181F]/20 bg-white px-3 py-2 text-xs font-medium text-[#14181F] shadow-sm hover:bg-[#F6F5F0]"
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
          <span className="flex items-center gap-1 text-[#0F5298]">
            <CloudRain className="h-3.5 w-3.5" /> {weather.rainfall_mm_hr || 68.4} mm/h
          </span>
          <span>·</span>
          <span className="flex items-center gap-1 text-[#E86A17]">
            <Satellite className="h-3.5 w-3.5" /> NavIC {navic.min_satellites_locked || 7} sats
          </span>
        </div>

        {/* SOS Confirmation Toast */}
        {sosToast && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-[400] -translate-x-1/2 rounded-md bg-[#E86A17] px-3.5 py-2 text-xs font-semibold text-white shadow-md">
            {sosToast}
          </div>
        )}

        {/* Clean Compact Legend */}
        <div
          className={`pointer-events-none absolute bottom-4 left-4 z-[400] flex flex-wrap items-center gap-4 rounded-md border px-3 py-2 text-xs shadow-sm ${
            darkMode
              ? "border-white/15 bg-[#18202C]/95 text-[#F1F5F9]"
              : "border-[#0F5298]/20 bg-white/95 text-[#14181F]"
          }`}
        >
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E86A17]" /> Critical / Boat
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" /> Moderate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0F5298]" /> Air / Safe Route
          </span>
        </div>
      </div>

      {/* RIGHT PANEL: 5-Tab Mission Control */}
      <aside
        className={`flex h-full w-full flex-col lg:w-[40%] ${
          darkMode ? "bg-[#0F141B] text-[#F1F5F9]" : "bg-[#F6F5F0] text-[#14181F]"
        }`}
      >
        {/* Scenario Title + Tabs */}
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
              <p className={`mt-0.5 text-xs ${darkMode ? "text-white/65" : "text-[#14181F]/65"}`}>
                {totalSurvivors} survivors · {mission?.dispatches?.length || 0} dispatches ·{" "}
                <span className="font-semibold text-[#E86A17]">
                  {mission?.agent_traces?.length || 7} AI Agents Active
                </span>
              </p>
            </div>
            <button
              onClick={onResetScenario}
              disabled={loading}
              title="Reset scenario"
              className="rounded-md border border-[#14181F]/15 p-1.5 opacity-75 hover:opacity-100"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex gap-4 overflow-x-auto">
            {[
              { id: "plan", label: "Rescue Plan" },
              { id: "swarm", label: "7-Agent Swarm" },
              { id: "agent", label: "Ask AI Agent" },
              { id: "inspect", label: "Drone & NavIC" },
              { id: "data", label: "Complex Data" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 border-b-2 pb-2.5 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "border-[#E86A17] text-[#E86A17]"
                    : darkMode
                    ? "border-transparent text-white/60 hover:text-[#E86A17]"
                    : "border-transparent text-[#14181F]/60 hover:text-[#E86A17]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Tab Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: RESCUE PLAN */}
          {activeTab === "plan" && (
            <div className="space-y-4">
              {/* Surge Forecast Selector */}
              <div
                className={`flex items-center justify-between rounded-lg border p-3 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Waves className="h-4 w-4 text-[#0F5298]" />
                  <span>Flood Surge Forecast:</span>
                </div>
                <div className="flex gap-1.5">
                  {[0, 2, 4].map((hrs) => (
                    <button
                      key={hrs}
                      onClick={() => onChangeSurgeHours && onChangeSurgeHours(hrs)}
                      className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                        surgeHours === hrs
                          ? "bg-[#E86A17] text-white"
                          : darkMode
                          ? "bg-[#0F141B] text-white/75 hover:text-white"
                          : "bg-[#F6F5F0] text-[#14181F] hover:bg-[#E86A17]/15"
                      }`}
                    >
                      {hrs === 0 ? "Now" : `+${hrs}h`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {(mission?.dispatches || []).map((d) => {
                  const approved = !!approvedDispatches[d.assignment_id];
                  return (
                    <div
                      key={d.assignment_id}
                      className={`rounded-lg border p-4 shadow-sm ${
                        darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">{d.callsign}</span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            d.triage_priority === "P1-CRITICAL"
                              ? "bg-[#E86A17]/15 text-[#E86A17]"
                              : "bg-amber-500/15 text-amber-500"
                          }`}
                        >
                          {d.triage_priority === "P1-CRITICAL" ? "P1 Critical" : "P2 High"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs opacity-80">
                        {d.cluster_label} → <strong>{d.hospital_name}</strong>
                      </p>
                      <div className="mt-2 flex items-center gap-3 font-mono text-xs opacity-65">
                        <span>{d.survivors_assigned} people</span>
                        <span>•</span>
                        <span>ETA {d.eta_minutes} min</span>
                      </div>
                      <button
                        onClick={() =>
                          setApprovedDispatches((prev) => ({ ...prev, [d.assignment_id]: true }))
                        }
                        className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                          approved
                            ? "bg-emerald-700 text-white"
                            : "bg-[#E86A17] text-white hover:bg-[#0F5298]"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {approved ? "Approved" : "Approve Dispatch"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Interactive Road Status Toggles */}
              <div
                className={`rounded-lg border p-4 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold">
                  <Route className="h-3.5 w-3.5 text-[#E86A17]" />
                  Road &amp; Bridge Status (click to test rerouting)
                </div>
                <div className="space-y-2">
                  {(mission?.road_edges || []).slice(0, 5).map((edge) => (
                    <div key={edge.edge_id} className="flex items-center justify-between text-xs">
                      <span className="truncate pr-3 opacity-85">{edge.name}</span>
                      <button
                        onClick={() => onToggleEdgeBlock(edge.edge_id, !edge.blocked)}
                        className={`shrink-0 rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                          edge.blocked
                            ? "bg-[#DC2626] text-white"
                            : darkMode
                            ? "bg-[#0F141B] text-white hover:bg-[#E86A17]"
                            : "bg-[#F6F5F0] text-[#14181F] hover:bg-[#E86A17] hover:text-white"
                        }`}
                      >
                        {edge.blocked ? "Blocked" : "Open"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 7-AGENT SWARM */}
          {activeTab === "swarm" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Activity className="h-4 w-4 text-[#E86A17]" />
                  Multi-Agent Pipeline ({mission?.agent_traces?.length || 7} Agents)
                </div>
                <button
                  onClick={triggerSwarmReplay}
                  className="flex items-center gap-1 rounded-md bg-[#E86A17] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0F5298]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Replay Swarm
                </button>
              </div>

              <div
                className={`rounded-lg border p-4 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#E86A17]">Gemini SitRep Summary</span>
                  <span className="font-mono text-[10px] opacity-60">{mission?.sitrep?.ai_engine_mode}</span>
                </div>
                <p className="text-xs leading-relaxed opacity-85">{mission?.sitrep?.executive_summary}</p>
              </div>

              <div className="space-y-2.5">
                {(mission?.agent_traces || []).map((t) => {
                  const activeNow = t.step <= swarmAnimStep;
                  return (
                    <div
                      key={t.step}
                      className={`rounded-lg border p-3.5 transition ${
                        activeNow
                          ? darkMode
                            ? "border-[#E86A17]/40 bg-[#18202C]"
                            : "border-[#E86A17]/35 bg-white"
                          : "opacity-40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">
                          <span className="text-[#E86A17]">0{t.step}</span> · {t.agent_name}
                        </span>
                        <span className="font-mono text-[10px] opacity-60">
                          {Math.round((t.confidence || 0.9) * 100)}% conf · {t.duration_ms}ms
                        </span>
                      </div>
                      <p className="mt-1 text-xs opacity-80">{t.summary}</p>
                      <ul className="mt-2 space-y-1 text-[11px] opacity-70">
                        {t.decisions.slice(0, 3).map((d, i) => (
                          <li key={i}>› {d}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: ASK AI AGENT */}
          {activeTab === "agent" && (
            <div className="flex h-full flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Which area needs rescue first?",
                    "Which roads are blocked?",
                    "Summarize rescue plan & hospital beds",
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => sendChatQuestion(q)}
                      disabled={chatLoading}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        darkMode
                          ? "border-white/15 bg-[#18202C] text-white/85 hover:border-[#E86A17]"
                          : "border-[#E86A17]/30 bg-white text-[#14181F] hover:border-[#E86A17] hover:text-[#E86A17]"
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  {chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-lg p-3 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "ml-6 bg-[#0F5298] text-white"
                          : darkMode
                          ? "mr-4 border border-white/10 bg-[#18202C] text-[#F1F5F9]"
                          : "mr-4 border border-[#14181F]/12 bg-white text-[#14181F]"
                      }`}
                    >
                      {msg.role === "assistant" && (
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-[#E86A17]">
                          <span className="flex items-center gap-1">
                            <Bot className="h-3 w-3" /> RAKSHAK Gemini Agent
                          </span>
                          {msg.mode && msg.mode !== "ready" && (
                            <span className="font-mono opacity-75">{msg.mode}</span>
                          )}
                        </div>
                      )}
                      <div>{msg.text}</div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="mr-4 rounded-lg border border-[#E86A17]/25 bg-[#FFF5EC] p-3 text-xs font-medium text-[#E86A17]">
                      Thinking with Gemini...
                    </div>
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatQuestion(chatInput);
                }}
                className="flex gap-2 pt-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about survivors, roads, or routes..."
                  className={`flex-1 rounded-md border px-3 py-2 text-xs outline-none focus:border-[#E86A17] ${
                    darkMode
                      ? "border-white/15 bg-[#18202C] text-white placeholder:text-white/40"
                      : "border-[#14181F]/20 bg-white text-[#14181F]"
                  }`}
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="flex items-center gap-1 rounded-md bg-[#E86A17] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F5298] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: DRONE & NAVIC */}
          {activeTab === "inspect" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {features.map((f) => {
                  const p = f.properties;
                  const isSel = p.detection_id === props.detection_id;
                  return (
                    <button
                      key={p.detection_id}
                      onClick={() => onSelectDetection(f)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        isSel
                          ? "bg-[#E86A17] text-white"
                          : darkMode
                          ? "border border-white/15 bg-[#18202C] text-white hover:border-[#E86A17]"
                          : "border border-[#14181F]/15 bg-white text-[#14181F] hover:border-[#E86A17]"
                      }`}
                    >
                      {p.detection_id}
                    </button>
                  );
                })}
              </div>

              {active && (
                <div
                  className={`rounded-lg border p-4 ${
                    darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <Crosshair className="h-3.5 w-3.5 text-[#E86A17]" />
                      Live UAV Drone Photo &amp; NavIC Lock
                    </span>
                    <span className="font-mono text-[11px] text-[#0F5298]">
                      RMSE ±{math.reprojection_rmse_m} m
                    </span>
                  </div>
                  <canvas ref={frameCanvasRef} className="w-full rounded border border-[#14181F]/15" />
                  <p className="mt-2 text-xs opacity-80">{props.notes}</p>

                  <div
                    className={`mt-3 grid grid-cols-2 gap-2 rounded-md p-3 font-mono text-[11px] ${
                      darkMode ? "bg-[#0F141B]" : "bg-[#F6F5F0]"
                    }`}
                  >
                    <div>
                      <div className="text-[10px] opacity-60">NavIC Location (IRNSS)</div>
                      <div className="font-semibold">
                        {math.wgs84_coords?.[0]}°, {math.wgs84_coords?.[1]}°
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-60">Drone Tilt / Heading</div>
                      <div>
                        {pose.roll_deg}° / {pose.pitch_deg}° / {pose.yaw_deg}°
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-60">ENU Offset (E, N)</div>
                      <div>
                        {math.enu_offset_m?.[0]}m, {math.enu_offset_m?.[1]}m
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-60">Footprint / Slant</div>
                      <div>
                        {math.estimated_area_m2} m² · {math.slant_range_m}m
                      </div>
                    </div>
                    <div className="col-span-2 border-t border-current/10 pt-2 text-[10px] text-[#E86A17]">
                      Signal: {pose.navic_constellation || "ISRO-NavIC (IRNSS)"} ·{" "}
                      {pose.navic_band || "L5 + S-Band"} · {pose.navic_satellites_locked || 7} sats locked
                    </div>
                  </div>
                </div>
              )}

              {/* Pre vs Post Slider */}
              <div
                className={`rounded-lg border p-4 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#E86A17]" />
                    Before vs. After Disaster Comparison
                  </span>
                  <span className="font-mono text-[11px] opacity-60">{splitPct}%</span>
                </div>
                <div className="relative h-28 w-full overflow-hidden rounded border border-[#14181F]/15">
                  <div className="absolute inset-0 flex flex-col justify-center bg-[#14181F] p-3 text-xs text-white">
                    <div className="font-semibold text-[#E86A17]">After Disaster (Current)</div>
                    <div className="mt-1 text-white/80">Flooded arteries &amp; survivor clusters locked</div>
                  </div>
                  <div
                    className="absolute inset-y-0 left-0 flex flex-col justify-center overflow-hidden border-r-2 border-[#E86A17] bg-[#F6F5F0] p-3 text-xs text-[#14181F]"
                    style={{ width: `${splitPct}%` }}
                  >
                    <div className="w-60 font-semibold text-[#0F5298]">Before Disaster (Normal)</div>
                    <div className="mt-1 w-60 text-[#14181F]/75">All roads open &amp; dry</div>
                  </div>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  className="mt-2.5 w-full accent-[#E86A17]"
                />
              </div>
            </div>
          )}

          {/* TAB 5: COMPLEX DATA & TELEMETRY */}
          {activeTab === "data" && (
            <div className="space-y-4">
              {/* Atmospheric + Hydrology Matrix */}
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "SAR VV Backscatter", val: `${weather.sar_backscatter_vv_db || -18.4} dB` },
                  { label: "Cloud Penetrated", val: `${weather.cloud_cover_pct || 84}%` },
                  { label: "Basin Discharge", val: `${(hydro.discharge_rate_cusecs || 42500).toLocaleString()} cusecs` },
                  { label: "NavIC HDOP", val: `${navic.hdop || 0.82} (${navic.min_satellites_locked || 7} sats)` },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`rounded-lg border p-3 ${
                      darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                    }`}
                  >
                    <div className="text-[10px] uppercase opacity-60">{m.label}</div>
                    <div className="mt-1 font-mono text-xs font-bold text-[#E86A17]">{m.val}</div>
                  </div>
                ))}
              </div>

              {/* Road Network Graph Table */}
              <div
                className={`rounded-lg border p-4 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                  <Database className="h-3.5 w-3.5 text-[#0F5298]" />
                  Road Graph &amp; Hydrodynamic Drag Telemetry
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead>
                      <tr className="border-b border-current/15 opacity-60">
                        <th className="py-1.5 pr-2">Corridor</th>
                        <th className="py-1.5 pr-2">Depth</th>
                        <th className="py-1.5 pr-2">ETA</th>
                        <th className="py-1.5">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(mission?.road_edges || []).map((e) => (
                        <tr key={e.edge_id} className="border-b border-current/10">
                          <td className="py-1.5 pr-2 font-sans">{e.name}</td>
                          <td className="py-1.5 pr-2">{e.flood_depth_m}m</td>
                          <td className="py-1.5 pr-2">{e.blocked ? "—" : `${e.effective_time_min}m`}</td>
                          <td className={`py-1.5 font-semibold ${e.blocked ? "text-[#DC2626]" : "text-emerald-600"}`}>
                            {e.blocked ? "SEVERED" : "OPEN"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Hospital Capacity Bars */}
              <div
                className={`rounded-lg border p-4 ${
                  darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
                }`}
              >
                <div className="mb-2.5 text-xs font-semibold">Hospital &amp; Shelter Bed Availability</div>
                <div className="space-y-2.5">
                  {(mission?.facilities || []).map((f) => {
                    const pct = Math.round((f.available_beds / Math.max(f.capacity, 1)) * 100);
                    return (
                      <div key={f.facility_id}>
                        <div className="flex justify-between text-xs">
                          <span>{f.name}</span>
                          <span className="font-mono text-[11px] opacity-75">
                            {f.available_beds}/{f.capacity} free
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-current/10">
                          <div className="h-full bg-[#0F5298]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Exports */}
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-semibold ${
                    darkMode
                      ? "border-white/15 bg-[#18202C] text-white"
                      : "border-[#14181F]/20 bg-white text-[#14181F]"
                  }`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print SitRep
                </button>
                <button
                  onClick={handleDownloadGeoJson}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#E86A17] py-2 text-xs font-semibold text-white hover:bg-[#0F5298]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download GeoJSON
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
