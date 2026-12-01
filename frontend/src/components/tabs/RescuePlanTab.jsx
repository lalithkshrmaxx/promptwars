import React from "react";
import { Check, Route, Waves } from "lucide-react";

/**
 * Rescue Plan tab: Surge forecast, unit dispatches with HITL approval/reassignment, and road overrides.
 */
export default function RescuePlanTab({
  mission,
  surgeHours,
  onChangeSurgeHours,
  approvedDispatches,
  onApproveDispatch,
  onReassignUnit,
  onToggleEdgeBlock,
  darkMode,
}) {
  const cardCls = darkMode
    ? "border-white/15 bg-[#18202C] text-[#F1F5F9]"
    : "border-[#14181F]/15 bg-white text-[#14181F]";

  return (
    <div className="space-y-4">
      {/* Surge Forecast Selector */}
      <div className={`flex items-center justify-between rounded-lg border p-3 ${cardCls}`}>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Waves className="h-4 w-4 text-[#0F5298]" aria-hidden="true" />
          <span id="surge-forecast-label">Flood Surge Forecast:</span>
        </div>
        <div className="flex gap-1.5" role="group" aria-labelledby="surge-forecast-label">
          {[0, 2, 4].map((hrs) => (
            <button
              key={hrs}
              type="button"
              aria-pressed={surgeHours === hrs}
              onClick={() => onChangeSurgeHours && onChangeSurgeHours(hrs)}
              className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                surgeHours === hrs
                  ? "bg-[#C24D08] text-white"
                  : darkMode
                  ? "bg-[#0F141B] text-[#F1F5F9] hover:bg-[#C24D08]/30"
                  : "bg-[#F6F5F0] text-[#14181F] hover:bg-[#C24D08]/15"
              }`}
            >
              {hrs === 0 ? "Now" : `+${hrs}h`}
            </button>
          ))}
        </div>
      </div>

      {/* Dispatch Cards */}
      <div className="space-y-3">
        {(mission?.dispatches || []).map((d) => {
          const approved = !!approvedDispatches[d.assignment_id];
          const selectId = `reassign-${d.assignment_id}`;
          return (
            <div key={d.assignment_id} className={`rounded-lg border p-4 shadow-sm ${cardCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">{d.callsign}</h3>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    d.triage_priority === "P1-CRITICAL"
                      ? darkMode
                        ? "bg-[#C24D08]/25 text-[#FB923C]"
                        : "bg-[#FFF5EC] text-[#B84505]"
                      : darkMode
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-amber-50 text-[#92400E]"
                  }`}
                >
                  {d.triage_priority === "P1-CRITICAL" ? "P1 Critical" : "P2 High"}
                </span>
              </div>
              <p className="mt-1.5 text-xs opacity-90">
                {d.cluster_label} → <strong>{d.hospital_name}</strong>
              </p>
              <div className="mt-2 flex items-center gap-3 font-mono text-xs opacity-75">
                <span>{d.survivors_assigned} people</span>
                <span aria-hidden="true">•</span>
                <span>ETA {d.eta_minutes} min</span>
              </div>

              {/* Human-in-the-loop Unit Reassignment */}
              {onReassignUnit && (mission?.units || []).length > 1 && (
                <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={selectId} className="text-[11px] font-medium opacity-75">
                    Assign Unit:
                  </label>
                  <select
                    id={selectId}
                    value={d.unit_id}
                    onChange={(e) => onReassignUnit(d.cluster_id, e.target.value)}
                    className={`rounded border px-2 py-1 font-mono text-[11px] ${
                      darkMode
                        ? "border-white/20 bg-[#0F141B] text-[#F1F5F9]"
                        : "border-[#14181F]/20 bg-[#F6F5F0] text-[#14181F]"
                    }`}
                  >
                    {(mission?.units || []).map((u) => (
                      <option key={u.unit_id} value={u.unit_id}>
                        {u.callsign} ({u.unit_type})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                aria-pressed={approved}
                onClick={() => onApproveDispatch(d.assignment_id)}
                className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold text-white transition ${
                  approved ? "bg-emerald-700" : "bg-[#C24D08] hover:bg-[#0F5298]"
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {approved ? "Approved" : "Approve Dispatch"}
              </button>
            </div>
          );
        })}
      </div>

      {/* Interactive Road Status Toggles */}
      <div className={`rounded-lg border p-4 ${cardCls}`}>
        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold">
          <Route className="h-3.5 w-3.5 text-[#C24D08]" aria-hidden="true" />
          <span>Road &amp; Bridge Status (click to test rerouting)</span>
        </div>
        <div className="space-y-2">
          {(mission?.road_edges || []).slice(0, 5).map((edge) => (
            <div key={edge.edge_id} className="flex items-center justify-between text-xs">
              <span className="truncate pr-3 opacity-90">{edge.name}</span>
              <button
                type="button"
                aria-pressed={edge.blocked}
                aria-label={`${edge.name}: currently ${edge.blocked ? "Blocked" : "Open"}. Click to toggle.`}
                onClick={() => onToggleEdgeBlock(edge.edge_id, !edge.blocked)}
                className={`shrink-0 rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                  edge.blocked
                    ? "bg-[#B91C1C] text-white"
                    : darkMode
                    ? "bg-[#0F141B] text-[#F1F5F9] hover:bg-[#C24D08]"
                    : "bg-[#F6F5F0] text-[#14181F] hover:bg-[#C24D08] hover:text-white"
                }`}
              >
                {edge.blocked ? "Blocked" : "Open"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
