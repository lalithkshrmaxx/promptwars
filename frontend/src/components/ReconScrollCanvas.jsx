import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const FRAME_COUNT = 30;

function padFrame(n) {
  return String(n).padStart(3, "0");
}

export default function ReconScrollCanvas({ scenario }) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const progressRef = useRef(0);
  const framesRef = useRef([]);
  const [mode, setMode] = useState("procedural"); // "frames" | "procedural"
  const [preloadPct, setPreloadPct] = useState(100);
  const [hudState, setHudState] = useState({
    phase: "ORBITAL SAR PASS",
    progress: 0,
    altM: 520000,
    sarDb: "-18.4 dB VV",
    rmseM: "3.00 m",
  });

  useEffect(() => {
    let cancelled = false;
    // Probe for optional pre-rendered PNG sequence in public/frames/
    const probe = new Image();
    probe.onload = () => {
      if (cancelled) return;
      setMode("frames");
      setPreloadPct(0);
      const imgs = new Array(FRAME_COUNT);
      let loaded = 0;
      for (let i = 1; i <= FRAME_COUNT; i++) {
        const img = new Image();
        img.src = `/frames/frame-${padFrame(i)}.png`;
        img.onload = () => {
          loaded += 1;
          if (!cancelled) setPreloadPct(Math.round((loaded / FRAME_COUNT) * 100));
        };
        imgs[i - 1] = img;
      }
      framesRef.current = imgs;
    };
    probe.onerror = () => {
      if (!cancelled) setMode("procedural");
    };
    probe.src = "/frames/frame-001.png";

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    let rafId = null;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const drawProcedural = (p) => {
      const w = window.innerWidth;
      const h = window.innerHeight;

      // Warm alabaster tactical field canvas transitioning slightly deeper during UAV lock
      ctx.fillStyle = "#F6F5F0";
      ctx.fillRect(0, 0, w, h);

      // Subtle coordinate graticule
      const gridSize = 48 - p * 14;
      ctx.strokeStyle = "rgba(20, 24, 31, 0.065)";
      ctx.lineWidth = 1;
      for (let x = (w % gridSize) / 2; x < w; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = (h % gridSize) / 2; y < h; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // River / Basin contour geometry scaled by zoom (orbital -> UAV -> map snap)
      const zoom = 0.7 + p * 0.65;
      ctx.save();
      ctx.translate(w * 0.5, h * 0.52);
      ctx.scale(zoom, zoom);

      // River channel & SAR flood extent
      ctx.beginPath();
      ctx.moveTo(-w * 0.45, h * 0.14);
      ctx.bezierCurveTo(-w * 0.15, -h * 0.12, w * 0.12, h * 0.22, w * 0.46, -h * 0.08);
      ctx.lineWidth = 68 + Math.min(p, 0.5) * 40;
      ctx.strokeStyle = "rgba(29, 78, 216, 0.14)";
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-w * 0.45, h * 0.14);
      ctx.bezierCurveTo(-w * 0.15, -h * 0.12, w * 0.12, h * 0.22, w * 0.46, -h * 0.08);
      ctx.lineWidth = 26;
      ctx.strokeStyle = "rgba(29, 78, 216, 0.35)";
      ctx.stroke();

      // Road arteries
      const drawRoad = (x1, y1, x2, y2, severed) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.setLineDash(severed ? [8, 6] : []);
        ctx.lineWidth = severed ? 3 : 2;
        ctx.strokeStyle = severed ? "#DC2626" : "rgba(20, 24, 31, 0.42)";
        ctx.stroke();
        ctx.setLineDash([]);
      };

      drawRoad(-240, -140, -20, 10, true); // Severed bridge
      drawRoad(-240, -140, -150, 120, false); // Detour leg 1
      drawRoad(-150, 120, 180, 95, false); // Detour leg 2
      drawRoad(180, 95, 250, -80, false);

      // Phase 1 (0 - 0.35): Orbital SAR C-band Swath Sweep
      if (p < 0.42) {
        const swathAlpha = p < 0.3 ? 1 : Math.max(0, 1 - (p - 0.3) / 0.12);
        const sweepX = -w * 0.45 + (p / 0.35) * (w * 0.9);
        ctx.fillStyle = `rgba(29, 78, 216, ${0.12 * swathAlpha})`;
        ctx.fillRect(sweepX - 90, -h * 0.4, 180, h * 0.8);
        ctx.strokeStyle = `rgba(29, 78, 216, ${0.75 * swathAlpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sweepX, -h * 0.4);
        ctx.lineTo(sweepX, h * 0.4);
        ctx.stroke();
      }

      // Phase 2 (0.30 - 0.70): UAV Pinhole Bounding Boxes & Gimbal Reticle
      if (p >= 0.25) {
        const boxAlpha = Math.min(1, (p - 0.25) / 0.15);
        const targets = [
          { x: -120, y: -45, w: 62, h: 46, label: "PERSON [14] · SEVERE", color: "#DC2626" },
          { x: -20, y: 10, w: 96, h: 52, label: "BRIDGE · SUBMERGED 1.9M", color: "#DC2626" },
          { x: 115, y: 42, w: 58, h: 40, label: "VEHICLE [5] · STRANDED", color: "#D97706" },
        ];

        targets.forEach((t, idx) => {
          const snap = Math.max(0, (p - 0.65) / 0.35);
          const bx = t.x - t.w / 2;
          const by = t.y - t.h / 2;

          ctx.strokeStyle = t.color;
          ctx.globalAlpha = boxAlpha;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bx, by, t.w * (1 - snap * 0.45), t.h * (1 - snap * 0.45));

          // Ground contact / GeoJSON snap pin
          ctx.fillStyle = t.color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 3.5 + snap * 2.5, 0, Math.PI * 2);
          ctx.fill();

          if (p > 0.36) {
            ctx.font = '600 10px "JetBrains Mono", monospace';
            const tag = snap > 0.35 ? `WGS84 LOCK #${idx + 1}` : t.label;
            ctx.fillStyle = "#14181F";
            ctx.fillRect(bx, by - 17, ctx.measureText(tag).width + 10, 15);
            ctx.fillStyle = "#F6F5F0";
            ctx.fillText(tag, bx + 5, by - 6);
          }
          ctx.globalAlpha = 1;
        });
      }

      ctx.restore();

      // Phase 2 UAV Artificial Horizon Tape (30% - 68%)
      if (p >= 0.28 && p <= 0.74) {
        const hudAlpha = p < 0.38 ? (p - 0.28) / 0.1 : p > 0.64 ? (0.74 - p) / 0.1 : 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, hudAlpha));
        ctx.translate(w / 2, h / 2);
        const rollRad = Math.sin(p * 10) * 0.04;
        ctx.rotate(rollRad);

        ctx.strokeStyle = "rgba(20, 24, 31, 0.38)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-110, 0);
        ctx.lineTo(-35, 0);
        ctx.moveTo(35, 0);
        ctx.lineTo(110, 0);
        ctx.stroke();

        // Center gimbal reticle
        ctx.strokeStyle = "#1D4ED8";
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    };

    const renderLoop = () => {
      const p = progressRef.current;
      if (mode === "frames" && framesRef.current.length === FRAME_COUNT) {
        const idx = Math.min(FRAME_COUNT - 1, Math.floor(p * (FRAME_COUNT - 1)));
        const img = framesRef.current[idx];
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, 0, 0, window.innerWidth, window.innerHeight);
        } else {
          drawProcedural(p);
        }
      } else {
        drawProcedural(p);
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);

    const st = ScrollTrigger.create({
      trigger: container,
      start: "top top",
      end: "+=180%",
      pin: true,
      scrub: 0.4,
      onUpdate: (self) => {
        const p = self.progress;
        progressRef.current = p;

        let phase = "ORBITAL SAR PASS · EOS-04";
        let altM = Math.round(520000 - p * 490000);
        let rmseM = "3.00 m";
        if (p >= 0.3 && p < 0.65) {
          phase = "LOW-ALTITUDE UAV RECON · PINHOLE LOCK";
          altM = Math.round(450 - ((p - 0.3) / 0.35) * 310);
          rmseM = "1.85 m";
        } else if (p >= 0.65) {
          phase = "WGS84 GEOJSON HANDOFF · DISPATCH READY";
          altM = 140;
          rmseM = "1.42 m";
        }

        setHudState({
          phase,
          progress: Math.round(p * 100),
          altM,
          sarDb: p < 0.4 ? "-18.4 dB VV (WATER)" : "-14.1 dB VH (FUSED)",
          rmseM,
        });
      },
    });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      st.kill();
    };
  }, [mode]);

  const latLabel = scenario ? `${scenario.center_lat.toFixed(4)}° N` : "13.0125° N";
  const lonLabel = scenario ? `${scenario.center_lon.toFixed(4)}° E` : "80.2215° E";

  return (
    <section ref={containerRef} className="relative h-screen w-full overflow-hidden border-b border-[#14181F]/15">
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Top ISRO / NDMA Telemetry Strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between border-b border-[#14181F]/15 bg-[#F6F5F0]/90 px-6 py-3 backdrop-blur-[2px]">
        <div className="flex items-center gap-3">
          <span className="inline-block h-2.5 w-2.5 bg-[#DC2626]" />
          <span className="font-mono text-xs font-semibold tracking-wider text-[#14181F]">
            ISRO DMSP // NDMA TACTICAL COMMAND
          </span>
          <span className="hidden border border-[#14181F]/20 px-2 py-0.5 font-mono text-[11px] text-[#14181F]/70 sm:inline-block">
            ACT I · RECON SCRUB ({mode === "frames" ? `FRAMES ${preloadPct}%` : "VECTOR ENGINE"})
          </span>
        </div>
        <div className="flex items-center gap-5 font-mono text-xs text-[#14181F]">
          <span>{latLabel} · {lonLabel}</span>
          <span className="hidden md:inline text-[#1D4ED8] font-semibold">{hudState.phase}</span>
        </div>
      </div>

      {/* Center Editorial Title Block (fades gently as user scrubs into UAV & Map) */}
      <div
        className="pointer-events-none absolute left-6 top-20 max-w-xl border border-[#14181F]/20 bg-[#F6F5F0]/92 p-5 transition-opacity duration-200 md:left-10"
        style={{ opacity: hudState.progress < 78 ? 1 : 0.15 }}
      >
        <div className="mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-[#1D4ED8]">
          <span>Multimodal Orbital + UAV Assessment</span>
          <span>//</span>
          <span>{hudState.progress}%</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#14181F] md:text-3xl">
          Agentic Disaster Assessment &amp; Emergency Response
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#14181F]/75">
          Scroll to scrub from EOS-04 C-Band SAR cloud-penetrating flood detection to UAV pinhole
          photogrammetry and live multi-agent rescue dispatch.
        </p>
      </div>

      {/* Bottom Telemetry Callouts */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 grid grid-cols-2 gap-px border-t border-[#14181F]/15 bg-[#14181F]/15 md:grid-cols-4">
        <div className="bg-[#F6F5F0]/95 px-5 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#14181F]/60">SAR C-Band Backscatter</div>
          <div className="font-mono text-sm font-semibold text-[#1D4ED8]">{hudState.sarDb}</div>
        </div>
        <div className="bg-[#F6F5F0]/95 px-5 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#14181F]/60">Sensor Altitude</div>
          <div className="font-mono text-sm font-semibold text-[#14181F]">{hudState.altM.toLocaleString()} m</div>
        </div>
        <div className="bg-[#F6F5F0]/95 px-5 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#14181F]/60">Reprojection RMSE</div>
          <div className="font-mono text-sm font-semibold text-[#D97706]">± {hudState.rmseM}</div>
        </div>
        <div className="flex items-center justify-between bg-[#F6F5F0]/95 px-5 py-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#14181F]/60">Workstation Handoff</div>
            <div className="font-mono text-sm font-semibold text-[#14181F]">SCROLL TO DEPLOY ↓</div>
          </div>
        </div>
      </div>
    </section>
  );
}
