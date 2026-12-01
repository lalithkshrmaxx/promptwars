"""FastAPI REST & Telemetry Server for ISRO/NDMA Agentic Disaster Response."""

from __future__ import annotations

import os
import sys
from typing import Dict

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from backend.agents.commander_agent import answer_commander_question, run_commander_agent
from backend.agents.dispatch_agent import run_dispatch_agent
from backend.agents.georef_agent import run_georef_agent
from backend.agents.hydrology_agent import run_hydrology_agent
from backend.agents.perception_agent import run_perception_agent
from backend.agents.routing_agent import run_routing_agent
from backend.agents.sar_agent import run_sar_agent
from backend.data_loader import list_scenarios, load_scenario
from backend.models import (
    AgentAskRequest,
    AgentAskResponse,
    CameraIntrinsics,
    DamageSeverity,
    MissionResponse,
    MissionRunRequest,
    ObjectClass,
    RawDetection,
    SimulationOverrideRequest,
    UAVPose,
)

load_dotenv()

app = FastAPI(
    title="ISRO / NDMA Agentic Disaster Assessment & Emergency Response API",
    version="1.0.0",
)

_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]
_ENV_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ENV_ORIGINS or _DEFAULT_ORIGINS,
    allow_origin_regex=r"^https://[a-zA-Z0-9-]+\.netlify\.app$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    """Attach defensive HTTP security headers to all API responses."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

# Lightweight in-memory state per scenario for live commander overrides
_ACTIVE_SCENARIOS: Dict[str, dict] = {}


async def _execute_pipeline(
    scenario_data: dict,
    use_gemini: bool = True,
    manual_reassign: Dict[str, str] | None = None,
    surge_hours: int = 0,
) -> MissionResponse:
    summary = scenario_data["summary"]
    raw_detections = scenario_data["detections"]
    nodes = scenario_data["nodes"]
    edges = scenario_data["edges"]
    facilities = [f.model_copy() for f in scenario_data["facilities"]]
    units = [u.model_copy() for u in scenario_data["units"]]

    # Agent 1: Orbital SAR & Atmospheric Fusion
    weather_telemetry, trace1 = run_sar_agent(summary)

    # Agent 2: NavIC & Photogrammetry Georeferencing
    geojson_all, navic_telemetry, trace2 = run_georef_agent(raw_detections)

    # Agent 3: Vision & Triage Perception
    geojson_verified, clusters, trace3 = run_perception_agent(geojson_all, nodes)

    # Agent 4: Hydrology & Structural Risk Forecast
    forecast_edges, hydrology_forecast, trace4 = run_hydrology_agent(summary, edges, surge_hours=surge_hours)

    # Agent 5: Infrastructure & Dynamic Road Weighting
    updated_edges, trace5 = run_routing_agent(nodes, forecast_edges)

    # Agent 6: Resource Allocation & Multi-Modal Dispatch
    dispatches, routes, trace6 = run_dispatch_agent(
        clusters, units, facilities, nodes, updated_edges, manual_reassign=manual_reassign
    )

    # Agent 7: Gemini Commander & SitRep
    sitrep, trace7 = await run_commander_agent(
        summary, clusters, dispatches, updated_edges, use_gemini=use_gemini
    )

    return MissionResponse(
        scenario=summary,
        detections_geojson=geojson_verified,
        victim_clusters=clusters,
        road_nodes=nodes,
        road_edges=updated_edges,
        facilities=facilities,
        units=units,
        routes=routes,
        dispatches=dispatches,
        agent_traces=[trace1, trace2, trace3, trace4, trace5, trace6, trace7],
        sitrep=sitrep,
        weather_telemetry=weather_telemetry,
        navic_telemetry=navic_telemetry,
        hydrology_forecast=hydrology_forecast,
    )


@app.get("/api/health")
def health_check():
    """Lightweight system diagnostics and memory footprint telemetry."""
    gemini_configured = bool(os.getenv("GEMINI_API_KEY", "").strip())
    maps_configured = bool(os.getenv("GOOGLE_MAPS_API_KEY", "").strip())
    return {
        "status": "NOMINAL",
        "service": "isro-ndma-agentic-backend",
        "python_version": sys.version.split()[0],
        "gemini_api_configured": gemini_configured,
        "google_maps_configured": maps_configured,
        "active_scenarios_cached": list(_ACTIVE_SCENARIOS.keys()),
    }


@app.get("/api/scenarios")
def get_scenarios():
    """List available disaster scenarios and pre/post sensor layers."""
    return {"scenarios": list_scenarios()}


@app.post("/api/mission/run", response_model=MissionResponse)
async def run_mission(req: MissionRunRequest):
    """Execute the full 7-agent pipeline for a selected scenario."""
    try:
        scenario_data = load_scenario(req.scenario_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    scenario_data["surge_hours"] = req.surge_hours
    _ACTIVE_SCENARIOS[req.scenario_id] = scenario_data
    return await _execute_pipeline(scenario_data, use_gemini=req.use_gemini, surge_hours=req.surge_hours)


@app.post("/api/mission/simulate-override", response_model=MissionResponse)
async def simulate_override(req: SimulationOverrideRequest):
    """Apply human-in-the-loop road closure, SOS survivor ping, or unit reassignment and recompute."""
    if req.scenario_id not in _ACTIVE_SCENARIOS:
        try:
            _ACTIVE_SCENARIOS[req.scenario_id] = load_scenario(req.scenario_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    scenario_data = _ACTIVE_SCENARIOS[req.scenario_id]

    if req.block_edge_id:
        for edge in scenario_data["edges"]:
            if edge.edge_id == req.block_edge_id:
                edge.blocked = True
                edge.blockage_reason = "Commander manual road closure / collapse override"

    if req.unblock_edge_id:
        for edge in scenario_data["edges"]:
            if edge.edge_id == req.unblock_edge_id:
                edge.blocked = False
                edge.blockage_reason = None

    if req.add_survivor_ping:
        ping = req.add_survivor_ping
        lat = max(-90.0, min(90.0, float(ping.get("lat", scenario_data["summary"].center_lat))))
        lon = max(-180.0, min(180.0, float(ping.get("lon", scenario_data["summary"].center_lon))))
        survivors = max(1, min(100, int(ping.get("survivors", 6))))
        label = str(ping.get("label", "Live SOS Beacon Ping"))[:80]
        idx = len(scenario_data["detections"]) + 1
        ground_elev = scenario_data["nodes"][0].elevation_m
        # Place UAV directly overhead at nadir so (cx, cy) projects to exact (lat, lon)
        scenario_data["detections"].append(
            RawDetection(
                detection_id=f"DET-SOS-{idx:03d}",
                frame_id=f"SOS-PING-{idx:03d}",
                object_class=ObjectClass.PERSON,
                damage_severity=DamageSeverity.SEVERE_DAMAGE,
                confidence=0.95,
                bbox_px=(920.0, 500.0, 1000.0, 580.0),
                ground_point_px=(960.0, 540.0),
                sar_corroborated=True,
                hyperspectral_ndwi=0.65,
                survivor_count_est=survivors,
                notes=f"Commander-injected SOS: {label} ({survivors} survivors)",
                uav_pose=UAVPose(
                    uav_id="UAV-TACTICAL-SOS",
                    lat_0=lat,
                    lon_0=lon,
                    alt_0=ground_elev + 120.0,
                    ground_elevation_m=ground_elev,
                    roll_deg=0.0,
                    pitch_deg=-90.0,
                    yaw_deg=0.0,
                    timestamp_utc="2026-12-01T03:45:00Z",
                ),
                intrinsics=CameraIntrinsics(fx=1400.0, fy=1400.0, cx=960.0, cy=540.0),
            )
        )

    if req.surge_hours is not None:
        scenario_data["surge_hours"] = req.surge_hours

    return await _execute_pipeline(
        scenario_data,
        use_gemini=req.use_gemini,
        manual_reassign=req.reassign_unit,
        surge_hours=int(scenario_data.get("surge_hours", 0)),
    )


@app.post("/api/agent/ask", response_model=AgentAskResponse)
async def ask_agent(req: AgentAskRequest):
    """Interactive Gemini AI Agent Q&A grounded in the active disaster scenario."""
    if req.scenario_id not in _ACTIVE_SCENARIOS:
        try:
            _ACTIVE_SCENARIOS[req.scenario_id] = load_scenario(req.scenario_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    mission = await _execute_pipeline(
        _ACTIVE_SCENARIOS[req.scenario_id],
        use_gemini=False,
        surge_hours=int(_ACTIVE_SCENARIOS[req.scenario_id].get("surge_hours", 0)),
    )
    context = {
        "scenario_id": mission.scenario.scenario_id,
        "scenario_title": mission.scenario.title,
        "region": mission.scenario.region,
        "summary": mission.scenario.summary,
        "weather_telemetry": mission.weather_telemetry,
        "navic_telemetry": mission.navic_telemetry,
        "hydrology_forecast": mission.hydrology_forecast,
        "detections": [
            {
                "id": f.properties["detection_id"],
                "class": f.properties["object_class"],
                "severity": f.properties["damage_severity"],
                "survivors": f.properties["survivor_count_est"],
                "notes": f.properties["notes"],
                "wgs84": f.properties["georef_math"]["wgs84_coords"],
                "uav_id": f.properties["uav_id"],
            }
            for f in mission.detections_geojson.features
        ],
        "victim_clusters": [
            {
                "id": c.cluster_id,
                "label": c.label,
                "estimated_survivors": c.estimated_survivors,
                "urgency_score": c.urgency_score,
                "severity": c.severity.value,
                "lat": c.lat,
                "lon": c.lon,
            }
            for c in mission.victim_clusters
        ],
        "blocked_roads": [f"{e.name} ({e.blockage_reason})" for e in mission.road_edges if e.blocked],
        "open_roads": [f"{e.name} ({e.effective_time_min} min, {e.flood_depth_m}m water)" for e in mission.road_edges if not e.blocked],
        "units": [
            {
                "callsign": u.callsign,
                "type": u.unit_type.value,
                "capacity": u.capacity_persons,
                "speed_kmh": u.speed_kmh,
            }
            for u in mission.units
        ],
        "dispatches": [
            {
                "callsign": d.callsign,
                "target": d.cluster_label,
                "hospital": d.hospital_name,
                "survivors_assigned": d.survivors_assigned,
                "eta_minutes": d.eta_minutes,
                "priority": d.triage_priority,
            }
            for d in mission.dispatches
        ],
        "hospitals": [
            {"name": f.name, "type": f.facility_type, "available_beds": f.available_beds, "capacity": f.capacity}
            for f in mission.facilities
        ],
        "agents": [
            {"step": t.step, "name": t.agent_name, "summary": t.summary}
            for t in mission.agent_traces
        ],
    }

    answer, mode = await answer_commander_question(req.question, context, req.history)
    return AgentAskResponse(answer=answer, ai_engine_mode=mode, scenario_id=req.scenario_id)
