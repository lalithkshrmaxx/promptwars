import React, { useEffect, useRef, useState } from "react";
import { Crosshair, Download, FileText, Printer, SlidersHorizontal } from "lucide-react";

export default function PostMissionInspector({ mission, selectedDetection, onSelectDetection }) {
  const frameCanvasRef = useRef(null);
  const [splitPct, setSplitPct] = useState(50);

  const features = mission?.detections_geojson?.features || [];
  const active = selectedDetection || features[0] || null;
  const props = active?.properties || {};
  const math = props.georef_math || {};
  const pose = props.uav_pose || {};
  const intr = props.intrinsics || {};

  // Render simulated UAV sensor frame with bounding box & pinhole reticle
  useEffect(() => {
    const canvas = frameCanvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d");
    const w = 440;
    const h = 248;
    canvas.width = w;
    canvas.height = h;

    // Dark tactical sensor frame background
    ctx.fillStyle = "#14181F";
    ctx.fillRect(0, 0, w, h);

    // Subtle sensor scanlines / grid
    ctx.strokeStyle = "rgba(246, 245, 240, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 31) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Principal point (cx, cy)
    const sx = w / (intr.image_width || 1920);
    const sy = h / (intr.image_height || 1080);
    const cx = (intr.cx || 960) * sx;
    const cy = (intr.cy || 540) * sy;

    ctx.strokeStyle = "rgba(29, 78, 216, 0.7)";
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    // Bounding Box
    const bbox = props.bbox_px || [880, 490, 965, 560];
    const bx = bbox[0] * sx;
    const by = bbox[1] * sy;
    const bw = (bbox[2] - bbox[0]) * sx;
    const bh = (bbox[3] - bbox[1]) * sy;

    const color =
      props.damage_severity === "SUBMERGED" || props.damage_severity === "SEVERE_DAMAGE"
        ? "#DC2626"
        : "#D97706";

    ctx.fillStyle = "rgba(220, 38, 38, 0.16)";
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);

    // Ground contact point (u, v)
    const gu = (math.u_px || 960) * sx;
    const gv = (math.v_px || 540) * sy;
    ctx.fillStyle = "#F6F5F0";
    ctx.beginPath();
    ctx.arc(gu, gv, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Frame HUD stamp
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = "#F6F5F0";
    ctx.fillText(`${props.frame_id || "FRM"} · ${props.uav_id || "UAV"}`, 10, 18);
    ctx.fillStyle = color;
    ctx.fillText(`${(props.object_class || "").toUpperCase()} · ${props.damage_severity || ""}`, 10, h - 10);
  }, [active, props, math, intr]);

  const handleDownloadGeoJson = () => {
    if (!mission) return;
    const payload = {
      exported_at_utc: new Date().toISOString(),
      scenario: mission.scenario,
      sitrep: mission.sitrep,
      detections_geojson: mission.detections_geojson,
      dispatches: mission.dispatches,
      routes: mission.routes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${mission.scenario.scenario_id}_mission_package.geojson.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-[#F6F5F0] px-6 py-10">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#14181F]/15 pb-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-widest text-[#1D4ED8]">
              ACT III · POST-MISSION PHOTOGRAMMETRIC &amp; TELEMETRY INSPECTOR
            </div>
            <h2 className="text-2xl font-bold text-[#14181F]">
              Detection Projection Math, Temporal Comparison &amp; NDMA SitRep
            </h2>
          </div>

          <div className="no-print flex flex-wrap gap-2">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 border border-[#14181F] bg-white px-3 py-2 font-mono text-xs font-semibold text-[#14181F] hover:bg-[#14181F] hover:text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              PRINT SITREP
            </button>
            <button
              onClick={handleDownloadGeoJson}
              className="flex items-center gap-1.5 border border-[#1D4ED8] bg-[#1D4ED8] px-3 py-2 font-mono text-xs font-semibold text-white hover:bg-[#14181F] hover:border-[#14181F]"
            >
              <Download className="h-3.5 w-3.5" />
              EXPORT GEOJSON PACKAGE
            </button>
          </div>
        </div>

        {/* Detection Selector Pills */}
        <div className="no-print mb-6 flex flex-wrap gap-2">
          {features.map((f) => {
            const p = f.properties;
            const isSelected = p.detection_id === props.detection_id;
            return (
              <button
                key={p.detection_id}
                onClick={() => onSelectDetection(f)}
                className={`border px-3 py-1.5 font-mono text-xs transition ${
                  isSelected
                    ? "border-[#14181F] bg-[#14181F] text-[#F6F5F0]"
                    : "border-[#14181F]/20 bg-white text-[#14181F] hover:border-[#14181F]"
                }`}
              >
                {p.detection_id} · {p.object_class.toUpperCase()} ({p.damage_severity})
              </button>
            );
          })}
        </div>

        {/* Grid: Photogrammetric Inspector + Pre/Post Split Slider */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: UAV Frame & Pinhole Math */}
          <div className="border border-[#14181F]/20 bg-white p-5 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#14181F]">
                <Crosshair className="h-4 w-4 text-[#DC2626]" />
                UAV Pinhole Camera → ENU → WGS84 Projection
              </div>
              <span className="font-mono text-xs text-[#1D4ED8]">
                CONF {(props.confidence * 100 || 0).toFixed(0)}% · NDWI {props.hyperspectral_ndwi}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <canvas ref={frameCanvasRef} className="w-full border border-[#14181F]/20" />
                <p className="mt-2 text-xs text-[#14181F]/80">{props.notes}</p>
              </div>

              <div className="space-y-2 font-mono text-[11px]">
                <div className="border border-[#14181F]/15 bg-[#F6F5F0] p-2.5">
                  <div className="text-[10px] text-[#14181F]/60">CAMERA INTRINSICS (K)</div>
                  <div>fx={intr.fx} fy={intr.fy}</div>
                  <div>cx={intr.cx} cy={intr.cy} k1={intr.k1}</div>
                </div>
                <div className="border border-[#14181F]/15 bg-[#F6F5F0] p-2.5">
                  <div className="text-[10px] text-[#14181F]/60">UAV GNSS &amp; GIMBAL POSE</div>
                  <div>
                    Origin: {pose.lat_0}°, {pose.lon_0}° ({pose.alt_0}m MSL)
                  </div>
                  <div>
                    R/P/Y: {pose.roll_deg}° / {pose.pitch_deg}° / {pose.yaw_deg}°
                  </div>
                </div>
                <div className="border border-[#14181F] bg-[#14181F] p-2.5 text-[#F6F5F0]">
                  <div className="text-[10px] text-[#F6F5F0]/60">WGS84 GROUND PROJECTION</div>
                  <div className="text-xs font-semibold text-amber-400">
                    {math.wgs84_coords?.[0]}° N, {math.wgs84_coords?.[1]}° E
                  </div>
                  <div>
                    Slant: {math.slant_range_m}m · Area: {math.estimated_area_m2} m² · RMSE: ±{math.reprojection_rmse_m}m
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Pre vs Post Disaster Split Slider */}
          <div className="border border-[#14181F]/20 bg-white p-5 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#14181F]">
                <SlidersHorizontal className="h-4 w-4 text-[#1D4ED8]" />
                Pre-Disaster vs. Post-Disaster Comparison
              </div>
              <span className="font-mono text-xs text-[#14181F]/60">{splitPct}%</span>
            </div>

            <div className="relative h-56 w-full overflow-hidden border border-[#14181F]/25 bg-[#ECEAE2]">
              {/* Post-disaster layer (full width underneath) */}
              <div className="absolute inset-0 flex flex-col justify-between bg-[#14181F] p-4 text-[#F6F5F0]">
                <div className="flex justify-between font-mono text-[10px] text-amber-400">
                  <span>POST-DISASTER · EOS-04 SAR + UAV</span>
                  <span>CLOUD COVER: 84% PENETRATED</span>
                </div>
                <div className="my-auto space-y-1 font-mono text-xs">
                  <div className="text-[#DC2626]">● INUNDATION / SCAR DETECTED</div>
                  <div>● FLOOD DEPTH: 1.9m–2.6m</div>
                  <div>● SEVERED ARTERIES: {mission?.road_edges?.filter((e) => e.blocked).length || 0}</div>
                </div>
                <div className="font-mono text-[10px] text-[#F6F5F0]/60">NDWI &gt; 0.50 WATER MASK ACTIVE</div>
              </div>

              {/* Pre-disaster layer (clipped to splitPct) */}
              <div
                className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-[#1D4ED8] bg-[#F6F5F0]"
                style={{ width: `${splitPct}%` }}
              >
                <div className="flex h-full w-[420px] flex-col justify-between p-4 text-[#14181F]">
                  <div className="flex justify-between font-mono text-[10px] text-[#1D4ED8]">
                    <span>PRE-DISASTER · CARTOSAT-3 BASELINE</span>
                    <span>CLEAR SKY (4%)</span>
                  </div>
                  <div className="my-auto space-y-1 font-mono text-xs">
                    <div className="text-emerald-700">● ALL ARTERIES NOMINAL</div>
                    <div>● SURFACE WATER: BASELINE CHANNEL</div>
                    <div>● INFRASTRUCTURE: INTACT</div>
                  </div>
                  <div className="font-mono text-[10px] text-[#14181F]/60">REFERENCE DEM &amp; FOOTPRINTS</div>
                </div>
              </div>
            </div>

            <input
              type="range"
              min={5}
              max={95}
              value={splitPct}
              onChange={(e) => setSplitPct(Number(e.target.value))}
              className="mt-3 w-full accent-[#1D4ED8]"
            />
          </div>
        </div>

        {/* Printable NDMA SitRep */}
        <div className="mt-6 border border-[#14181F]/25 bg-white p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#14181F]/15 pb-3">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#14181F]">
              <FileText className="h-4 w-4 text-[#1D4ED8]" />
              NDMA Official Situation Report ({mission?.sitrep?.report_id})
            </div>
            <span className="font-mono text-[11px] text-[#14181F]/65">
              GENERATED: {mission?.sitrep?.generated_at_utc} · MODE: {mission?.sitrep?.ai_engine_mode}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[#14181F]">{mission?.sitrep?.executive_summary}</p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="border border-[#14181F]/15 bg-[#F6F5F0] p-3.5">
              <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#14181F]">
                Key Operational Findings
              </div>
              <ul className="space-y-1 text-xs text-[#14181F]/85">
                {(mission?.sitrep?.key_findings || []).map((k, idx) => (
                  <li key={idx}>• {k}</li>
                ))}
              </ul>
            </div>
            <div className="border border-[#14181F]/15 bg-[#F6F5F0] p-3.5">
              <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#D97706]">
                Confidence &amp; Uncertainty Flags
              </div>
              <ul className="space-y-1 text-xs text-[#14181F]/85">
                {(mission?.sitrep?.uncertainty_flags || []).map((u, idx) => (
                  <li key={idx}>• {u}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
