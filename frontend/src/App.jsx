import React, { useCallback, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import IntroHero from "./components/IntroHero";
import CommandWorkstation from "./components/CommandWorkstation";
import { runClientSimulation } from "./data/fallbackSimulation";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function App() {
  const [scenarioId, setScenarioId] = useState("chennai_flood");
  const [mission, setMission] = useState(() => runClientSimulation("chennai_flood"));
  const [selectedDetection, setSelectedDetection] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [surgeHours, setSurgeHours] = useState(0);
  const [clientOverrides, setClientOverrides] = useState({ blockEdgeIds: [], extraPings: [], surgeHours: 0 });

  const fetchMission = useCallback(async (targetScenario, targetSurge = 0) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mission/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: targetScenario, use_gemini: true, surge_hours: targetSurge }),
      });
      if (!res.ok) throw new Error("Backend unavailable");
      const data = await res.json();
      setBackendOnline(true);
      setMission(data);
      setSelectedDetection(data.detections_geojson?.features?.[0] || null);
    } catch {
      setBackendOnline(false);
      const localData = runClientSimulation(targetScenario, { surgeHours: targetSurge });
      setMission(localData);
      setSelectedDetection(localData.detections_geojson?.features?.[0] || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMission(scenarioId, 0);
  }, [scenarioId, fetchMission]);

  const handleSelectScenario = (nextId) => {
    setSurgeHours(0);
    setClientOverrides({ blockEdgeIds: [], extraPings: [], surgeHours: 0 });
    setScenarioId(nextId);
  };

  const handleChangeSurgeHours = async (hours) => {
    setSurgeHours(hours);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mission/simulate-override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: scenarioId, surge_hours: hours, use_gemini: true }),
      });
      if (!res.ok) throw new Error("Backend unavailable");
      const data = await res.json();
      setBackendOnline(true);
      setMission(data);
    } catch {
      const nextOverrides = { ...clientOverrides, surgeHours: hours };
      setClientOverrides(nextOverrides);
      setMission(runClientSimulation(scenarioId, nextOverrides));
    } finally {
      setLoading(false);
    }
  };

  const handleInjectSos = async (ping) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mission/simulate-override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario_id: scenarioId,
          add_survivor_ping: ping,
          use_gemini: true,
        }),
      });
      if (!res.ok) throw new Error("Backend unavailable");
      const data = await res.json();
      setBackendOnline(true);
      setMission(data);
      const features = data.detections_geojson?.features || [];
      if (features.length) setSelectedDetection(features[features.length - 1]);
    } catch {
      const nextOverrides = {
        ...clientOverrides,
        extraPings: [...clientOverrides.extraPings, ping],
      };
      setClientOverrides(nextOverrides);
      const localData = runClientSimulation(scenarioId, nextOverrides);
      setMission(localData);
      const features = localData.detections_geojson?.features || [];
      if (features.length) setSelectedDetection(features[features.length - 1]);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleEdgeBlock = async (edgeId, shouldBlock) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mission/simulate-override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario_id: scenarioId,
          block_edge_id: shouldBlock ? edgeId : null,
          unblock_edge_id: !shouldBlock ? edgeId : null,
          use_gemini: true,
        }),
      });
      if (!res.ok) throw new Error("Backend unavailable");
      const data = await res.json();
      setBackendOnline(true);
      setMission(data);
    } catch {
      const nextBlocks = shouldBlock
        ? [...new Set([...clientOverrides.blockEdgeIds, edgeId])]
        : clientOverrides.blockEdgeIds.filter((id) => id !== edgeId);
      const nextOverrides = { ...clientOverrides, blockEdgeIds: nextBlocks };
      setClientOverrides(nextOverrides);
      setMission(runClientSimulation(scenarioId, nextOverrides));
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setSurgeHours(0);
    setClientOverrides({ blockEdgeIds: [], extraPings: [], surgeHours: 0 });
    fetchMission(scenarioId, 0);
  };

  const handleAskAgent = async (question, history = []) => {
    try {
      const res = await fetch(`${API_BASE}/api/agent/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: scenarioId, question, history }),
      });
      if (!res.ok) throw new Error("Backend unavailable");
      const data = await res.json();
      setBackendOnline(true);
      return { answer: data.answer, mode: data.ai_engine_mode };
    } catch {
      const clusters = mission?.victim_clusters || [];
      const dispatches = mission?.dispatches || [];
      const detections = (mission?.detections_geojson?.features || []).map((f) => f.properties);
      const blocked = (mission?.road_edges || []).filter((e) => e.blocked).map((e) => `${e.name} (${e.blockage_reason || "Blocked"})`);
      const openRoads = (mission?.road_edges || []).filter((e) => !e.blocked).map((e) => `${e.name} (${e.effective_time_min}m)`);
      const hospitals = mission?.facilities || [];
      const navic = mission?.navic_telemetry || {};
      const weather = mission?.weather_telemetry || {};
      const hydro = mission?.hydrology_forecast || {};
      const q = question.toLowerCase();

      for (const clu of clusters) {
        const words = clu.label.toLowerCase().split(" ").filter((w) => w.length > 3 && w !== "sector");
        if (words.some((w) => q.includes(w))) {
          const d = dispatches.find((x) => x.cluster_label === clu.label);
          return {
            answer: `${clu.label}: ${clu.estimated_survivors} stranded people (urgency ${clu.urgency_score}/100) at ${clu.lat}°N, ${clu.lon}°E.${d ? ` Assigned: ${d.callsign} → ${d.hospital_name} (ETA ${d.eta_minutes} min).` : ""}`,
            mode: "scenario-engine",
          };
        }
      }

      if (q.includes("first") || q.includes("priority") || q.includes("urgent") || q.includes("worst")) {
        const top = clusters[0];
        return {
          answer: top
            ? `Highest priority is ${top.label} with ${top.estimated_survivors} stranded people (urgency ${top.urgency_score}/100).${dispatches[0] ? ` ${dispatches[0].callsign} is dispatched (ETA ${dispatches[0].eta_minutes} min).` : ""}`
            : "No active clusters found.",
          mode: "scenario-engine",
        };
      }
      if (q.includes("navic") || q.includes("gps") || q.includes("coord") || q.includes("drone") || q.includes("pin")) {
        const pins = detections.slice(0, 4).map((d) => `${d.detection_id} (${d.object_class}) @ ${d.georef_math?.wgs84_coords?.[0]}°N, ${d.georef_math?.wgs84_coords?.[1]}°E`).join("; ");
        return {
          answer: `ISRO-NavIC (${navic.frequency_band || "L5 + S-Band"}) locked ${navic.min_satellites_locked || 7} sats (HDOP ${navic.hdop || 0.82}). Pins: ${pins}.`,
          mode: "scenario-engine",
        };
      }
      if (q.includes("rain") || q.includes("weather") || q.includes("sar") || q.includes("surge") || q.includes("flood") || q.includes("water")) {
        return {
          answer: `EOS-04 SAR penetrated ${weather.cloud_cover_pct || 84}% clouds (VV ${weather.sar_backscatter_vv_db || -18.4} dB). Rainfall: ${weather.rainfall_mm_hr || 68.4} mm/h. Discharge: ${hydro.discharge_rate_cusecs || 42500} cusecs (surge +${hydro.surge_forecast_hours || 0}h).`,
          mode: "scenario-engine",
        };
      }
      if (q.includes("road") || q.includes("block") || q.includes("bridge") || q.includes("route")) {
        return {
          answer: `Blocked (${blocked.length}): ${blocked.join(", ") || "None"}. Passable: ${openRoads.slice(0, 3).join(", ")}.`,
          mode: "scenario-engine",
        };
      }
      if (q.includes("hospital") || q.includes("bed") || q.includes("shelter")) {
        return {
          answer: `Medical & Shelter Beds: ${hospitals.map((h) => `${h.name} (${h.available_beds}/${h.capacity} free)`).join(", ")}.`,
          mode: "scenario-engine",
        };
      }
      if (q.includes("unit") || q.includes("boat") || q.includes("heli") || q.includes("dispatch") || q.includes("plan")) {
        return {
          answer: `Active Dispatches (${dispatches.length}): ${dispatches.map((d) => `${d.callsign} → ${d.cluster_label} → ${d.hospital_name} (ETA ${d.eta_minutes}m)`).join(" | ")}.`,
          mode: "scenario-engine",
        };
      }
      return {
        answer: `${mission?.scenario?.title}: ${clusters.reduce((s, c) => s + c.estimated_survivors, 0)} people need rescue across ${clusters.length} zone(s), ${blocked.length} road(s) blocked, and ${dispatches.length} active dispatch(es). Try asking about a place, NavIC pins, surge, or hospital beds!`,
        mode: "scenario-engine",
      };
    }
  };

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        darkMode ? "bg-[#0F141B] text-[#F1F5F9]" : "bg-[#F6F5F0] text-[#14181F]"
      }`}
    >
      {/* Opening Intro Hero */}
      <IntroHero onStartScenario={handleSelectScenario} darkMode={darkMode} />

      {/* Clean 56px Sticky Workspace Bar */}
      <header
        id="rescue-workspace"
        className={`no-print sticky top-0 z-[500] grid h-14 grid-cols-3 items-center border-t-2 border-t-[#E86A17] border-b px-5 ${
          darkMode ? "border-b-white/10 bg-[#18202C]" : "border-b-[#14181F]/12 bg-white"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="flex h-3 w-3 items-center justify-center rounded-full bg-[#E86A17]">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
          </span>
          <span className="rounded bg-[#E86A17]/15 px-2 py-0.5 text-[11px] font-semibold text-[#E86A17]">
            {backendOnline ? "Live Server" : "Demo Mode"}
          </span>
        </div>

        {/* Centered Brand Name */}
        <div className="text-center">
          <span className={`text-base font-extrabold tracking-[0.14em] ${darkMode ? "text-white" : "text-[#14181F]"}`}>
            <span className="text-[#E86A17]">RAKSHAK</span>
          </span>
        </div>

        {/* Scenario Switcher Pills + Theme Toggle */}
        <div className="flex items-center justify-end gap-2">
          <div
            className={`flex rounded-md border border-[#E86A17]/25 p-0.5 ${
              darkMode ? "bg-[#0F141B]" : "bg-[#FFF5EC]"
            }`}
          >
            <button
              onClick={() => handleSelectScenario("chennai_flood")}
              className={`rounded px-3 py-1 text-xs font-semibold transition ${
                scenarioId === "chennai_flood"
                  ? "bg-[#E86A17] text-white shadow-sm"
                  : darkMode
                  ? "text-white/75 hover:text-[#E86A17]"
                  : "text-[#14181F]/75 hover:text-[#E86A17]"
              }`}
            >
              Chennai Flood
            </button>
            <button
              onClick={() => handleSelectScenario("hill_landslide")}
              className={`rounded px-3 py-1 text-xs font-semibold transition ${
                scenarioId === "hill_landslide"
                  ? "bg-[#E86A17] text-white shadow-sm"
                  : darkMode
                  ? "text-white/75 hover:text-[#E86A17]"
                  : "text-[#14181F]/75 hover:text-[#E86A17]"
              }`}
            >
              Wayanad Landslide
            </button>
          </div>

          <button
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
              darkMode
                ? "border-white/15 bg-[#0F141B] text-[#F1F5F9] hover:border-[#E86A17]"
                : "border-[#14181F]/15 bg-white text-[#14181F] hover:border-[#E86A17]"
            }`}
          >
            {darkMode ? <Sun className="h-3.5 w-3.5 text-[#E86A17]" /> : <Moon className="h-3.5 w-3.5 text-[#0F5298]" />}
            <span className="hidden sm:inline">{darkMode ? "Light" : "Dark"}</span>
          </button>
        </div>
      </header>

      {/* Main Simple Interactive Workspace */}
      <CommandWorkstation
        mission={mission}
        onInjectSos={handleInjectSos}
        onToggleEdgeBlock={handleToggleEdgeBlock}
        onResetScenario={handleReset}
        onAskAgent={handleAskAgent}
        surgeHours={surgeHours}
        onChangeSurgeHours={handleChangeSurgeHours}
        selectedDetection={selectedDetection}
        onSelectDetection={setSelectedDetection}
        darkMode={darkMode}
        loading={loading}
      />
    </div>
  );
}
