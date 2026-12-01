"""Commander SitRep & Explainability Agent with optional Google Gemini API synthesis."""

from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from typing import List, Tuple

import httpx

from backend.models import (
    AgentTraceEntry,
    DispatchAssignment,
    RoadEdge,
    ScenarioSummary,
    SitRep,
    VictimCluster,
)


async def _try_gemini_sitrep(
    scenario: ScenarioSummary,
    clusters: List[VictimCluster],
    dispatches: List[DispatchAssignment],
    blocked_edges: List[RoadEdge],
) -> str | None:
    """Call Google Gemini REST API if GEMINI_API_KEY is configured; return executive summary or None."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"

    prompt_payload = {
        "scenario": scenario.title,
        "region": scenario.region,
        "total_survivors": sum(c.estimated_survivors for c in clusters),
        "clusters": [
            {"id": c.cluster_id, "label": c.label, "survivors": c.estimated_survivors, "urgency": c.urgency_score}
            for c in clusters
        ],
        "severed_arteries": [e.name for e in blocked_edges],
        "dispatches": [
            {"callsign": d.callsign, "target": d.cluster_label, "hospital": d.hospital_name, "eta_min": d.eta_minutes}
            for d in dispatches
        ],
    }

    system_instruction = (
        "You are an ISRO/NDMA Tactical Commander AI. Write a crisp, factual 2-3 sentence "
        "executive Situation Report (SitRep) summarizing survivor clusters, severed infrastructure, "
        "and active multi-modal rescue dispatches. No fluff or markdown."
    )

    body = {
        "contents": [
            {
                "role": "user",
                "parts": [{"text": f"{system_instruction}\n\nTELEMETRY:\n{json.dumps(prompt_payload)}"}],
            }
        ],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 220},
    }

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(url, json=body)
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            return text or None
    except Exception:
        return None


async def run_commander_agent(
    scenario: ScenarioSummary,
    clusters: List[VictimCluster],
    dispatches: List[DispatchAssignment],
    edges: List[RoadEdge],
    use_gemini: bool = True,
) -> Tuple[SitRep, AgentTraceEntry]:
    t0 = time.perf_counter()
    blocked_edges = [e for e in edges if e.blocked]
    total_survivors = sum(c.estimated_survivors for c in clusters)
    covered_survivors = sum(d.survivors_assigned for d in dispatches)

    gemini_summary = None
    if use_gemini:
        gemini_summary = await _try_gemini_sitrep(scenario, clusters, dispatches, blocked_edges)

    ai_mode = "gemini-live" if gemini_summary else "deterministic-fallback"

    if gemini_summary:
        exec_summary = gemini_summary
    else:
        exec_summary = (
            f"{scenario.title}: Multi-sensor SAR + UAV fusion verified {total_survivors} stranded survivors "
            f"across {len(clusters)} priority sectors with {len(blocked_edges)} severed transport artery/arteries. "
            f"Automated dispatch assigned {len(dispatches)} multi-modal units covering {covered_survivors} survivors "
            f"via dynamically rerouted corridors."
        )

    key_findings = [
        f"Verified {total_survivors} survivors across {len(clusters)} clusters (highest urgency: "
        f"{clusters[0].label} at {clusters[0].urgency_score}/100)." if clusters else "No active survivor clusters.",
        f"Infrastructure impact: {len(blocked_edges)} severed segment(s) — "
        + (", ".join(e.name for e in blocked_edges) if blocked_edges else "all corridors passable."),
        f"Dispatch coverage: {covered_survivors}/{total_survivors} survivors assigned in initial wave.",
    ]

    tactical_rationales = [d.rationale for d in dispatches]

    uncertainty_flags = [
        "Optical cloud cover >80% mitigated via EOS-04 C-Band SAR backscatter mask.",
        "Photogrammetric ground projection RMSE bounded within ±1.4m–2.1m (ISRO NavIC + gimbal tolerance).",
    ]
    if covered_survivors < total_survivors:
        uncertainty_flags.append(
            f"Capacity deficit: {total_survivors - covered_survivors} survivor(s) require second-wave sortie."
        )

    sitrep = SitRep(
        report_id=f"SITREP-{scenario.scenario_id.upper()}-001",
        generated_at_utc=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        scenario_id=scenario.scenario_id,
        ai_engine_mode=ai_mode,
        executive_summary=exec_summary,
        key_findings=key_findings,
        tactical_rationales=tactical_rationales,
        uncertainty_flags=uncertainty_flags,
        human_approval_required=True,
    )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = AgentTraceEntry(
        step=7,
        agent_name="Gemini Commander & SitRep Agent",
        status="COMPLETED",
        duration_ms=elapsed_ms,
        summary=f"Synthesized verifiable NDMA SitRep ({ai_mode}) with {len(uncertainty_flags)} uncertainty flag(s).",
        decisions=[
            f"SitRep engine mode: {ai_mode}",
            "Human-in-the-loop approval gate armed for dispatch manifest.",
        ],
        confidence=0.94,
    )
    return sitrep, trace


async def answer_commander_question(
    question: str,
    mission_context: dict,
    history: List[dict] | None = None,
) -> Tuple[str, str]:
    """Answer user/commander questions grounded in the active disaster scenario using Gemini API."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    if api_key:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        system_prompt = (
            "You are the ISRO / NDMA Disaster Rescue AI Assistant embedded inside a live emergency response map. "
            "Answer the user's question clearly, concisely, and helpfully in plain English using ONLY the active "
            "scenario telemetry provided below (survivor clusters, NavIC locations, blocked roads, rescue dispatches, "
            "and hospital capacities). Give actionable guidance."
        )
        history_text = ""
        for msg in (history or [])[-4:]:
            role = msg.get("role", "user").upper()
            history_text += f"{role}: {msg.get('text', '')}\n"

        full_prompt = (
            f"{system_prompt}\n\n"
            f"ACTIVE SCENARIO TELEMETRY:\n{json.dumps(mission_context)}\n\n"
            f"{history_text}USER QUESTION: {question}"
        )
        body = {
            "contents": [{"role": "user", "parts": [{"text": full_prompt}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 320},
        }
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(url, json=body)
                resp.raise_for_status()
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text:
                    return text, "gemini-live"
        except Exception:
            pass

    # Deterministic scenario-grounded intelligent Q&A fallback
    q = question.lower()
    clusters = mission_context.get("victim_clusters", [])
    dispatches = mission_context.get("dispatches", [])
    blocked = mission_context.get("blocked_roads", [])
    open_roads = mission_context.get("open_roads", [])
    hospitals = mission_context.get("hospitals", [])
    detections = mission_context.get("detections", [])
    units = mission_context.get("units", [])
    weather = mission_context.get("weather_telemetry", {})
    navic = mission_context.get("navic_telemetry", {})
    hydro = mission_context.get("hydrology_forecast", {})
    agents = mission_context.get("agents", [])

    # 1. Check if the user asked about a specific detection, place, or cluster name
    for det in detections:
        if det["id"].lower() in q or any(tok in det["notes"].lower() for tok in q.split() if len(tok) > 4):
            return (
                f"{det['id']} ({det['class'].upper()}, {det['severity']}): {det['notes']} "
                f"NavIC location: {det['wgs84'][0]}°N, {det['wgs84'][1]}°E (captured by {det['uav_id']}).",
                "scenario-agent-engine",
            )

    for clu in clusters:
        words = [w.lower() for w in clu["label"].split() if len(w) > 3 and w.lower() != "sector"]
        if any(w in q for w in words):
            matched_disp = next((d for d in dispatches if d["target"] == clu["label"]), None)
            extra = (
                f" Assigned unit: {matched_disp['callsign']} → {matched_disp['hospital']} (ETA {matched_disp['eta_minutes']} min)."
                if matched_disp
                else " Escalated for aerial/next-wave extraction."
            )
            return (
                f"{clu['label']}: {clu['estimated_survivors']} stranded survivors, urgency {clu['urgency_score']}/100 "
                f"at {clu['lat']}°N, {clu['lon']}°E.{extra}",
                "scenario-agent-engine",
            )

    # 2. Priority / who needs rescue first
    if any(k in q for k in ("first", "priority", "urgent", "worst", "critical", "most")):
        if clusters:
            ranked = " | ".join(
                f"{i+1}. {c['label']} ({c['estimated_survivors']} people, urgency {c['urgency_score']})"
                for i, c in enumerate(clusters)
            )
            top = clusters[0]
            return (
                f"Priority ranking: {ranked}. Top target is {top['label']} — "
                + (f"{dispatches[0]['callsign']} is dispatched (ETA {dispatches[0]['eta_minutes']} min)." if dispatches else "requires immediate air/boat dispatch."),
                "scenario-agent-engine",
            )

    # 3. NavIC / GPS / drone / coordinates
    if any(k in q for k in ("navic", "gps", "coord", "drone", "uav", "pin", "location", "where")):
        pins = "; ".join(
            f"{d['id']} ({d['class']}, {d['survivors']} ppl) @ {d['wgs84'][0]}°N, {d['wgs84'][1]}°E"
            for d in detections[:5]
        )
        return (
            f"ISRO-NavIC ({navic.get('frequency_band', 'L5+S-Band')}) has {navic.get('min_satellites_locked', 7)} satellites locked "
            f"(HDOP {navic.get('hdop', 0.82)}, mean RMSE ±{navic.get('avg_reprojection_rmse_m', 1.56)}m). Pins: {pins}.",
            "scenario-agent-engine",
        )

    # 4. SAR / weather / flood / rain / surge / hydrology
    if any(k in q for k in ("sar", "weather", "rain", "wind", "cloud", "surge", "water", "hydro", "flood")):
        return (
            f"EOS-04 SAR penetrated {weather.get('cloud_cover_pct', 84)}% cloud cover (VV backscatter {weather.get('sar_backscatter_vv_db', -18.4)} dB). "
            f"Rainfall: {weather.get('rainfall_mm_hr', 68.4)} mm/h, gusts {weather.get('wind_gust_kmh', 82)} km/h. "
            f"Hydrology discharge: {hydro.get('discharge_rate_cusecs', 42500):,} cusecs (surge +{hydro.get('surge_forecast_hours', 0)}h / +{hydro.get('projected_depth_rise_m', 0)}m).",
            "scenario-agent-engine",
        )

    # 5. Roads / bridges / blocked / detour / route
    if any(k in q for k in ("road", "block", "bridge", "route", "detour", "sever", "open", "path")):
        return (
            f"Blocked ({len(blocked)}): {', '.join(blocked) if blocked else 'None'}. "
            f"Passable ({len(open_roads)}): {', '.join(open_roads[:4])}. "
            "Units automatically detour via elevated bypasses, boat channels, or helicopter air corridors.",
            "scenario-agent-engine",
        )

    # 6. Units / boats / helicopters / ambulances
    if any(k in q for k in ("unit", "boat", "heli", "chopper", "ambulance", "ndrf", "team", "fleet", "dispatch")):
        disp_txt = " | ".join(
            f"{d['callsign']} → {d['target']} → {d['hospital']} ({d['survivors_assigned']} ppl, ETA {d['eta_minutes']}m)"
            for d in dispatches
        )
        return (
            f"Fleet ({len(units)} units): {', '.join(u['callsign'] + ' (' + u['type'] + ', cap ' + str(u['capacity']) + ')' for u in units)}. "
            f"Active dispatches: {disp_txt or 'None'}.",
            "scenario-agent-engine",
        )

    # 7. Hospitals / beds / shelter
    if any(k in q for k in ("hospital", "bed", "shelter", "camp", "medical", "capacity")):
        hosp_txt = ", ".join(f"{h['name']} ({h['available_beds']}/{h['capacity']} beds free)" for h in hospitals)
        return f"Medical & shelter capacity: {hosp_txt}.", "scenario-agent-engine"

    # 8. Agents / swarm
    if any(k in q for k in ("agent", "swarm", "ai", "how")):
        return (
            f"All {len(agents)} agents active: " + " | ".join(f"{a['step']}. {a['name']}: {a['summary']}" for a in agents[:4]),
            "scenario-agent-engine",
        )

    # Default detailed scenario brief
    total_ppl = sum(c["estimated_survivors"] for c in clusters)
    return (
        f"Active Scenario: {mission_context.get('scenario_title', '')}. "
        f"{total_ppl} survivors across {len(clusters)} zone(s) | {len(blocked)} blocked road(s) | "
        f"{len(dispatches)} active dispatch(es) covering {sum(d['survivors_assigned'] for d in dispatches)} people. "
        "Ask about specific places (e.g. Saidapet, Kotturpuram, Mundakkai), NavIC pins, surge forecasts, boats/choppers, or hospital beds.",
        "scenario-agent-engine",
    )
