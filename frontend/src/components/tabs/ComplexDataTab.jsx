import React from "react";
import { Database, Download, Printer } from "lucide-react";

/**
 * Complex Data tab: SAR/hydrology telemetry, road graph table, hospital beds, and report exports.
 */
export default function ComplexDataTab({
  mission,
  weather,
  navic,
  hydro,
  onDownloadGeoJson,
  darkMode,
}) {
  const cardCls = darkMode
    ? "border-white/15 bg-[#18202C] text-[#F1F5F9]"
    : "border-[#14181F]/15 bg-white text-[#14181F]";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">
        {[
          { label: "SAR VV Backscatter", val: `${weather.sar_backscatter_vv_db || -18.4} dB` },
          { label: "Cloud Penetrated", val: `${weather.cloud_cover_pct || 84}%` },
          { label: "Basin Discharge", val: `${(hydro.discharge_rate_cusecs || 42500).toLocaleString()} cusecs` },
          { label: "NavIC HDOP", val: `${navic.hdop || 0.82} (${navic.min_satellites_locked || 7} sats)` },
        ].map((m) => (
          <div key={m.label} className={`rounded-lg border p-3 ${cardCls}`}>
            <div className="text-[10px] font-medium uppercase opacity-75">{m.label}</div>
            <div className={`mt-1 font-mono text-xs font-bold ${darkMode ? "text-[#FB923C]" : "text-[#B84505]"}`}>
              {m.val}
            </div>
          </div>
        ))}
      </div>

      <div className={`rounded-lg border p-4 ${cardCls}`}>
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
          <Database className="h-3.5 w-3.5 text-[#0F5298]" aria-hidden="true" />
          Road Graph &amp; Hydrodynamic Drag Telemetry
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-[11px]">
            <caption className="sr-only">Road corridors, flood depth, travel time, and status</caption>
            <thead>
              <tr className="border-b border-current/15 opacity-75">
                <th scope="col" className="py-1.5 pr-2">Corridor</th>
                <th scope="col" className="py-1.5 pr-2">Depth</th>
                <th scope="col" className="py-1.5 pr-2">ETA</th>
                <th scope="col" className="py-1.5">State</th>
              </tr>
            </thead>
            <tbody>
              {(mission?.road_edges || []).map((e) => (
                <tr key={e.edge_id} className="border-b border-current/10">
                  <td className="py-1.5 pr-2 font-sans">{e.name}</td>
                  <td className="py-1.5 pr-2">{e.flood_depth_m}m</td>
                  <td className="py-1.5 pr-2">{e.blocked ? "—" : `${e.effective_time_min}m`}</td>
                  <td
                    className={`py-1.5 font-semibold ${
                      e.blocked
                        ? darkMode
                          ? "text-red-400"
                          : "text-[#B91C1C]"
                        : darkMode
                        ? "text-emerald-400"
                        : "text-emerald-700"
                    }`}
                  >
                    {e.blocked ? "SEVERED" : "OPEN"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={`rounded-lg border p-4 ${cardCls}`}>
        <h3 className="mb-2.5 text-xs font-semibold">Hospital &amp; Shelter Bed Availability</h3>
        <div className="space-y-2.5">
          {(mission?.facilities || []).map((f) => {
            const pct = Math.round((f.available_beds / Math.max(f.capacity, 1)) * 100);
            return (
              <div key={f.facility_id}>
                <div className="flex justify-between text-xs">
                  <span>{f.name}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    {f.available_beds}/{f.capacity} free
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${f.name} available beds`}
                  aria-valuenow={f.available_beds}
                  aria-valuemin={0}
                  aria-valuemax={f.capacity}
                  className="mt-1 h-2 w-full overflow-hidden rounded-full bg-current/15"
                >
                  <div className="h-full bg-[#0F5298]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => window.print()}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-semibold ${
            darkMode
              ? "border-white/20 bg-[#18202C] text-white"
              : "border-[#14181F]/25 bg-white text-[#14181F]"
          }`}
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          Print SitRep
        </button>
        <button
          type="button"
          onClick={onDownloadGeoJson}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#C24D08] py-2 text-xs font-semibold text-white hover:bg-[#0F5298]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download GeoJSON
        </button>
      </div>
    </div>
  );
}
