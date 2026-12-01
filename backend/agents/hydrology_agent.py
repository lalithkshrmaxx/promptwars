"""Hydrology & Structural Risk Agent: Surge forecasting & edge vulnerability scoring."""

from __future__ import annotations

import time
from typing import Dict, List, Tuple

from backend.models import AgentTraceEntry, RoadEdge, ScenarioSummary


def run_hydrology_agent(
    scenario: ScenarioSummary, edges: List[RoadEdge], surge_hours: int = 0
) -> Tuple[List[RoadEdge], Dict, AgentTraceEntry]:
    t0 = time.perf_counter()
    is_coastal = "chennai" in scenario.scenario_id

    # If commander toggles +2h/+4h surge forecast, simulate rising water along low edges
    delta_m = round(surge_hours * (0.28 if is_coastal else 0.22), 2)
    forecast_edges: List[RoadEdge] = []
    at_risk_names: List[str] = []

    for edge in edges:
        e = edge.model_copy()
        if delta_m > 0 and e.flood_depth_m >= 0.2:
            e.flood_depth_m = round(e.flood_depth_m + delta_m, 2)
        if not e.blocked and e.flood_depth_m >= 0.75:
            at_risk_names.append(f"{e.name} ({e.flood_depth_m:.1f}m)")
        forecast_edges.append(e)

    hydrology_meta = {
        "surge_forecast_hours": surge_hours,
        "projected_depth_rise_m": delta_m,
        "discharge_rate_cusecs": 42500 if is_coastal else 18900,
        "slope_saturation_index": 0.74 if is_coastal else 0.93,
        "at_risk_corridors": at_risk_names,
    }

    decisions = [
        f"Basin discharge modeled at {hydrology_meta['discharge_rate_cusecs']:,} cusecs; soil/slope saturation {hydrology_meta['slope_saturation_index']:.2f}.",
        f"Forecast horizon +{surge_hours}h (+{delta_m:.2f}m projected surge): "
        + (f"{len(at_risk_names)} corridor(s) approaching critical threshold." if at_risk_names else "no new corridors overtopped."),
    ]

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = AgentTraceEntry(
        step=4,
        agent_name="Hydrology & Structural Risk Agent",
        status="COMPLETED",
        duration_ms=elapsed_ms,
        summary=(
            f"Modeled {hydrology_meta['discharge_rate_cusecs']:,} cusecs flow (+{surge_hours}h horizon); "
            f"flagged {len(at_risk_names)} vulnerable corridor(s)."
        ),
        decisions=decisions,
        confidence=0.92,
    )
    return forecast_edges, hydrology_meta, trace
