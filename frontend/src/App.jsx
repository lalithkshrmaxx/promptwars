import React, { useCallback, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import IntroHero from "./components/IntroHero";
import CommandWorkstation from "./components/CommandWorkstation";
import ErrorBoundary from "./components/ErrorBoundary";
import { askAgentApi, runMissionApi, simulateOverrideApi } from "./api/missionApi";
import { runClientSimulation } from "./data/fallbackSimulation";

/**
 * Root RAKSHAK application managing scenario state, live API sync, and accessibility landmarks.
 */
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
      const data = await runMissionApi(targetScenario, targetSurge);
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

  const applyOverrideWithFallback = async (apiPayload, localMutator, selectLastPin = false) => {
    setLoading(true);
    try {
      const data = await simulateOverrideApi({ scenario_id: scenarioId, ...apiPayload });
      setBackendOnline(true);
      setMission(data);
      if (selectLastPin && data.detections_geojson?.features?.length) {
        const feats = data.detections_geojson.features;
        setSelectedDetection(feats[feats.length - 1]);
      }
    } catch {
      const nextOverrides = localMutator(clientOverrides);
      setClientOverrides(nextOverrides);
      const localData = runClientSimulation(scenarioId, nextOverrides);
      setMission(localData);
      if (selectLastPin && localData.detections_geojson?.features?.length) {
        const feats = localData.detections_geojson.features;
        setSelectedDetection(feats[feats.length - 1]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleChangeSurgeHours = (hours) => {
    setSurgeHours(hours);
    applyOverrideWithFallback({ surge_hours: hours }, (prev) => ({ ...prev, surgeHours: hours }));
  };

  const handleInjectSos = (ping) => {
    applyOverrideWithFallback(
      { add_survivor_ping: ping },
      (prev) => ({ ...prev, extraPings: [...prev.extraPings, ping] }),
      true
    );
  };

  const handleToggleEdgeBlock = (edgeId, shouldBlock) => {
    applyOverrideWithFallback(
      {
        block_edge_id: shouldBlock ? edgeId : null,
        unblock_edge_id: !shouldBlock ? edgeId : null,
      },
      (prev) => ({
        ...prev,
        blockEdgeIds: shouldBlock
          ? [...new Set([...prev.blockEdgeIds, edgeId])]
          : prev.blockEdgeIds.filter((id) => id !== edgeId),
      })
    );
  };

  const handleReassignUnit = (clusterId, unitId) => {
    applyOverrideWithFallback(
      { reassign_unit: { cluster_id: clusterId, unit_id: unitId } },
      (prev) => ({ ...prev, reassignUnit: { cluster_id: clusterId, unit_id: unitId } })
    );
  };

  const handleReset = () => {
    setSurgeHours(0);
    setClientOverrides({ blockEdgeIds: [], extraPings: [], surgeHours: 0 });
    fetchMission(scenarioId, 0);
  };

  const handleAskAgent = async (question, history = []) => {
    try {
      const data = await askAgentApi(scenarioId, question, history);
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
      if (q.includes("first") || q.includes("priority") || q.includes("urgent")) {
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
      if (q.includes("rain") || q.includes("weather") || q.includes("sar") || q.includes("surge") || q.includes("flood")) {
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
      return {
        answer: `${mission?.scenario?.title}: ${clusters.reduce((s, c) => s + c.estimated_survivors, 0)} people need rescue across ${clusters.length} zone(s), ${blocked.length} road(s) blocked, and ${dispatches.length} active dispatch(es).`,
        mode: "scenario-engine",
      };
    }
  };

  return (
    <ErrorBoundary>
      <div
        className={`min-h-screen transition-colors duration-200 ${
          darkMode ? "bg-[#0F141B] text-[#F1F5F9]" : "bg-[#F6F5F0] text-[#14181F]"
        }`}
      >
        <a
          href="#rescue-workspace"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[999] focus:rounded-md focus:bg-[#C24D08] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
        >
          Skip to Mission Control
        </a>

        <main>
          <IntroHero onStartScenario={handleSelectScenario} darkMode={darkMode} />

          <header
            id="rescue-workspace"
            className={`no-print sticky top-0 z-[500] grid h-14 grid-cols-3 items-center border-t-2 border-t-[#C24D08] border-b px-5 ${
              darkMode ? "border-b-white/10 bg-[#18202C]" : "border-b-[#14181F]/12 bg-white"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="flex h-3 w-3 items-center justify-center rounded-full bg-[#C24D08]" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              </span>
              <span
                role="status"
                aria-live="polite"
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  darkMode ? "bg-[#FB923C]/15 text-[#FB923C]" : "bg-[#FFF5EC] text-[#B84505]"
                }`}
              >
                {backendOnline ? "Live Server" : "Demo Mode"}
              </span>
            </div>

            <div className="text-center">
              <span className="text-base font-extrabold tracking-[0.14em]">
                <span className={darkMode ? "text-[#FB923C]" : "text-[#C24D08]"}>RAKSHAK</span>
              </span>
            </div>

            <nav aria-label="Scenario and theme controls" className="flex items-center justify-end gap-2">
              <div
                role="group"
                aria-label="Disaster scenario selector"
                className={`flex rounded-md border border-[#C24D08]/30 p-0.5 ${
                  darkMode ? "bg-[#0F141B]" : "bg-[#FFF5EC]"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={scenarioId === "chennai_flood"}
                  onClick={() => handleSelectScenario("chennai_flood")}
                  className={`rounded px-3 py-1 text-xs font-semibold transition ${
                    scenarioId === "chennai_flood"
                      ? "bg-[#C24D08] text-white shadow-sm"
                      : darkMode
                      ? "text-white/80 hover:text-[#FB923C]"
                      : "text-[#14181F]/80 hover:text-[#B84505]"
                  }`}
                >
                  Chennai Flood
                </button>
                <button
                  type="button"
                  aria-pressed={scenarioId === "hill_landslide"}
                  onClick={() => handleSelectScenario("hill_landslide")}
                  className={`rounded px-3 py-1 text-xs font-semibold transition ${
                    scenarioId === "hill_landslide"
                      ? "bg-[#C24D08] text-white shadow-sm"
                      : darkMode
                      ? "text-white/80 hover:text-[#FB923C]"
                      : "text-[#14181F]/80 hover:text-[#B84505]"
                  }`}
                >
                  Wayanad Landslide
                </button>
              </div>

              <button
                type="button"
                aria-pressed={darkMode}
                aria-label={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                onClick={() => setDarkMode((d) => !d)}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                  darkMode
                    ? "border-white/20 bg-[#0F141B] text-[#F1F5F9] hover:border-[#FB923C]"
                    : "border-[#14181F]/20 bg-white text-[#14181F] hover:border-[#C24D08]"
                }`}
              >
                {darkMode ? (
                  <Sun className="h-3.5 w-3.5 text-[#FB923C]" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-[#0F5298]" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{darkMode ? "Light" : "Dark"}</span>
              </button>
            </nav>
          </header>

          <CommandWorkstation
            mission={mission}
            onInjectSos={handleInjectSos}
            onToggleEdgeBlock={handleToggleEdgeBlock}
            onReassignUnit={handleReassignUnit}
            onResetScenario={handleReset}
            onAskAgent={handleAskAgent}
            surgeHours={surgeHours}
            onChangeSurgeHours={handleChangeSurgeHours}
            selectedDetection={selectedDetection}
            onSelectDetection={setSelectedDetection}
            darkMode={darkMode}
            loading={loading}
          />
        </main>
      </div>
    </ErrorBoundary>
  );
}
