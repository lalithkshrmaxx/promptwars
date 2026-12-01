import React from "react";
import { Crosshair, SlidersHorizontal } from "lucide-react";

/**
 * Drone & NavIC tab showing aerial photo canvas overlay, photogrammetric math, and temporal slider.
 */
export default function DroneInspectorTab({
  features,
  active,
  props,
  math,
  pose,
  frameCanvasRef,
  onSelectDetection,
  splitPct,
  onChangeSplitPct,
  darkMode,
}) {
  const cardCls = darkMode
    ? "border-white/15 bg-[#18202C] text-[#F1F5F9]"
    : "border-[#14181F]/15 bg-white text-[#14181F]";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select detection pin to inspect">
        {features.map((f) => {
          const p = f.properties;
          const isSel = p.detection_id === props.detection_id;
          return (
            <button
              key={p.detection_id}
              type="button"
              aria-pressed={isSel}
              onClick={() => onSelectDetection(f)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                isSel
                  ? "bg-[#C24D08] text-white"
                  : darkMode
                  ? "border border-white/20 bg-[#18202C] text-white hover:border-[#FB923C]"
                  : "border border-[#14181F]/20 bg-white text-[#14181F] hover:border-[#C24D08]"
              }`}
            >
              {p.detection_id}
            </button>
          );
        })}
      </div>

      {active && (
        <div className={`rounded-lg border p-4 ${cardCls}`}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold">
              <Crosshair className="h-3.5 w-3.5 text-[#C24D08]" aria-hidden="true" />
              Live UAV Drone Photo &amp; NavIC Lock
            </h3>
            <span className={`font-mono text-[11px] ${darkMode ? "text-blue-300" : "text-[#0F5298]"}`}>
              RMSE ±{math.reprojection_rmse_m} m
            </span>
          </div>
          <canvas
            ref={frameCanvasRef}
            role="img"
            aria-label={`UAV aerial recon photo for ${props.detection_id}: ${props.notes || "detected target"}`}
            className="w-full rounded border border-[#14181F]/15"
          />
          <p className="mt-2 text-xs opacity-90">{props.notes}</p>

          <div
            className={`mt-3 grid grid-cols-2 gap-2 rounded-md p-3 font-mono text-[11px] ${
              darkMode ? "bg-[#0F141B]" : "bg-[#F6F5F0]"
            }`}
          >
            <div>
              <div className="text-[10px] opacity-70">NavIC Location (IRNSS)</div>
              <div className="font-semibold">
                {math.wgs84_coords?.[0]}°, {math.wgs84_coords?.[1]}°
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-70">Drone Tilt / Heading</div>
              <div>
                {pose.roll_deg}° / {pose.pitch_deg}° / {pose.yaw_deg}°
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-70">ENU Offset (E, N)</div>
              <div>
                {math.enu_offset_m?.[0]}m, {math.enu_offset_m?.[1]}m
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-70">Footprint / Slant</div>
              <div>
                {math.estimated_area_m2} m² · {math.slant_range_m}m
              </div>
            </div>
            <div
              className={`col-span-2 border-t border-current/15 pt-2 text-[10px] font-semibold ${
                darkMode ? "text-[#FB923C]" : "text-[#B84505]"
              }`}
            >
              Signal: {pose.navic_constellation || "ISRO-NavIC (IRNSS)"} ·{" "}
              {pose.navic_band || "L5 + S-Band"} · {pose.navic_satellites_locked || 7} sats locked
            </div>
          </div>
        </div>
      )}

      {/* Before vs After Split Slider */}
      <div className={`rounded-lg border p-4 ${cardCls}`}>
        <div className="mb-2 flex items-center justify-between text-xs font-semibold">
          <label htmlFor="temporal-split-slider" className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#C24D08]" aria-hidden="true" />
            Before vs. After Disaster Comparison
          </label>
          <span className="font-mono text-[11px] opacity-75">{splitPct}%</span>
        </div>
        <div className="relative h-28 w-full overflow-hidden rounded border border-[#14181F]/15">
          <div className="absolute inset-0 flex flex-col justify-center bg-[#14181F] p-3 text-xs text-white">
            <div className="font-semibold text-[#FB923C]">After Disaster (Current)</div>
            <div className="mt-1 text-white/85">Flooded arteries &amp; survivor clusters locked</div>
          </div>
          <div
            className="absolute inset-y-0 left-0 flex flex-col justify-center overflow-hidden border-r-2 border-[#C24D08] bg-[#F6F5F0] p-3 text-xs text-[#14181F]"
            style={{ width: `${splitPct}%` }}
          >
            <div className="w-60 font-semibold text-[#0F5298]">Before Disaster (Normal)</div>
            <div className="mt-1 w-60 text-[#14181F]/80">All roads open &amp; dry</div>
          </div>
        </div>
        <input
          id="temporal-split-slider"
          type="range"
          min={10}
          max={90}
          value={splitPct}
          onChange={(e) => onChangeSplitPct(Number(e.target.value))}
          aria-label="Before and after disaster comparison percentage"
          className="mt-2.5 w-full accent-[#C24D08]"
        />
      </div>
    </div>
  );
}
