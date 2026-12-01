"""Resource Allocation & Dispatch Agent: Constrained unit-to-cluster triage & hospital matching."""

from __future__ import annotations

import time
from typing import Dict, List, Optional, Tuple

from backend.agents.routing_agent import compute_route_for_assignment
from backend.models import (
    AgentTraceEntry,
    CriticalFacility,
    DispatchAssignment,
    RescueRoute,
    ResponseUnit,
    RoadEdge,
    RoadNode,
    UnitType,
    VictimCluster,
)


def _priority_label(urgency: float) -> str:
    if urgency >= 75.0:
        return "P1-CRITICAL"
    if urgency >= 55.0:
        return "P2-HIGH"
    return "P3-MODERATE"


def run_dispatch_agent(
    clusters: List[VictimCluster],
    units: List[ResponseUnit],
    facilities: List[CriticalFacility],
    nodes: List[RoadNode],
    edges: List[RoadEdge],
    manual_reassign: Optional[Dict[str, str]] = None,
) -> Tuple[List[DispatchAssignment], List[RescueRoute], AgentTraceEntry]:
    t0 = time.perf_counter()
    nodes_map = {n.node_id: n for n in nodes}
    hospitals = [f for f in facilities if f.facility_type == "hospital" and f.available_beds > 0]
    if not hospitals:
        hospitals = facilities

    available_units = {u.unit_id: u for u in units if u.unit_type != UnitType.EXCAVATOR}
    assignments: List[DispatchAssignment] = []
    routes: List[RescueRoute] = []
    decisions: List[str] = []

    sorted_clusters = sorted(clusters, key=lambda c: c.urgency_score, reverse=True)

    # Apply manual commander reassignment first if provided
    forced_pairs: Dict[str, str] = {}
    if manual_reassign and manual_reassign.get("unit_id") and manual_reassign.get("cluster_id"):
        forced_pairs[manual_reassign["cluster_id"]] = manual_reassign["unit_id"]

    for cluster in sorted_clusters:
        if not available_units:
            break

        best_choice = None
        forced_unit_id = forced_pairs.get(cluster.cluster_id)

        candidate_units = (
            [available_units[forced_unit_id]]
            if forced_unit_id and forced_unit_id in available_units
            else list(available_units.values())
        )

        for unit in candidate_units:
            # Prefer boats/helicopters for water/air-isolated clusters
            if cluster.requires_water_or_air and unit.unit_type == UnitType.AMBULANCE and not forced_unit_id:
                continue

            for hosp in hospitals:
                if hosp.available_beds < min(cluster.estimated_survivors, unit.capacity_persons):
                    continue
                route = compute_route_for_assignment(unit, cluster, hosp, nodes, edges, nodes_map)
                if route is None:
                    continue

                # Score: minimize ETA, favor capacity match
                cap_bonus = -2.0 if unit.capacity_persons >= cluster.estimated_survivors else 3.0
                score = route.estimated_time_min + cap_bonus
                if best_choice is None or score < best_choice[0]:
                    best_choice = (score, unit, hosp, route)

        # Fallback: allow any unit if strict water/air filter found no route
        if best_choice is None:
            for unit in candidate_units:
                for hosp in hospitals:
                    route = compute_route_for_assignment(unit, cluster, hosp, nodes, edges, nodes_map)
                    if route is not None:
                        if best_choice is None or route.estimated_time_min < best_choice[0]:
                            best_choice = (route.estimated_time_min, unit, hosp, route)

        if best_choice is None:
            decisions.append(
                f"FLAG: No viable surface/water route to {cluster.cluster_id} ({cluster.label}); escalate for airlift."
            )
            continue

        _, chosen_unit, chosen_hosp, chosen_route = best_choice
        available_units.pop(chosen_unit.unit_id, None)
        assigned_count = min(cluster.estimated_survivors, chosen_unit.capacity_persons)
        chosen_hosp.available_beds = max(0, chosen_hosp.available_beds - assigned_count)

        rationale = (
            f"Dispatched {chosen_unit.callsign} ({chosen_unit.unit_type.value}, cap {chosen_unit.capacity_persons}) "
            f"to {cluster.label} ({cluster.estimated_survivors} survivors) -> {chosen_hosp.name} "
            f"via {chosen_route.mode.upper()} route ({chosen_route.estimated_time_min:.1f} min, "
            f"{chosen_route.total_distance_km:.1f} km)."
        )
        if chosen_route.rerouted and chosen_route.reroute_reason:
            rationale += f" [{chosen_route.reroute_reason}]"

        assignments.append(
            DispatchAssignment(
                assignment_id=f"DSP-{len(assignments) + 1:02d}",
                unit_id=chosen_unit.unit_id,
                callsign=chosen_unit.callsign,
                unit_type=chosen_unit.unit_type,
                cluster_id=cluster.cluster_id,
                cluster_label=cluster.label,
                hospital_id=chosen_hosp.facility_id,
                hospital_name=chosen_hosp.name,
                survivors_assigned=assigned_count,
                eta_minutes=chosen_route.estimated_time_min,
                triage_priority=_priority_label(cluster.urgency_score),
                rationale=rationale,
            )
        )
        routes.append(chosen_route)
        decisions.append(rationale)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = AgentTraceEntry(
        step=6,
        agent_name="Resource Allocation & Dispatch Agent",
        status="COMPLETED",
        duration_ms=elapsed_ms,
        summary=(
            f"Generated {len(assignments)} unit-to-cluster dispatch orders covering "
            f"{sum(a.survivors_assigned for a in assignments)} survivors."
        ),
        decisions=decisions,
        confidence=0.91,
    )
    return assignments, routes, trace
