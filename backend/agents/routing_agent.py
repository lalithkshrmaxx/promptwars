"""Infrastructure & Routing Agent: Dynamic graph weighting + Dijkstra multi-modal rescue routing."""

from __future__ import annotations

import heapq
import time
from typing import Dict, List, Optional, Tuple

from backend.models import (
    AgentTraceEntry,
    CriticalFacility,
    RescueRoute,
    ResponseUnit,
    RoadEdge,
    RoadNode,
    UnitType,
    VictimCluster,
)


def _unit_mode(unit_type: UnitType) -> str:
    if unit_type == UnitType.NDRF_BOAT:
        return "boat"
    if unit_type == UnitType.HELICOPTER:
        return "helicopter"
    return "road"


def update_road_weights(edges: List[RoadEdge]) -> Tuple[List[RoadEdge], List[str]]:
    """Recalculate effective travel times based on flood depth and blockages."""
    updated: List[RoadEdge] = []
    notes: List[str] = []

    for edge in edges:
        e = edge.model_copy()
        if e.blocked:
            e.effective_time_min = 9999.0
            notes.append(f"Severed {e.name} ({e.edge_id}): {e.blockage_reason or 'Blocked'}")
        elif e.flood_depth_m >= 1.0 and "road" in e.modes_allowed and "boat" not in e.modes_allowed:
            e.blocked = True
            e.blockage_reason = f"Flood depth {e.flood_depth_m:.1f}m exceeds road vehicle clearance"
            e.effective_time_min = 9999.0
            notes.append(f"Auto-closed {e.name}: {e.blockage_reason}")
        else:
            # Hydrodynamic drag penalty on partially flooded roads
            penalty = 1.0 + (e.flood_depth_m * 0.65)
            e.effective_time_min = round(e.base_time_min * penalty, 2)
        updated.append(e)

    return updated, notes


def dijkstra_shortest_path(
    nodes: List[RoadNode],
    edges: List[RoadEdge],
    start_node: str,
    goal_node: str,
    mode: str,
) -> Optional[Tuple[List[str], float, float]]:
    """Compute shortest path (node_seq, total_time_min, total_distance_km) for a given transport mode."""
    adj: Dict[str, List[Tuple[str, float, float]]] = {n.node_id: [] for n in nodes}

    for e in edges:
        # Helicopters can traverse all corridors; boats traverse boat-capable edges; road avoids blocked edges
        if mode == "helicopter":
            air_time = round((e.distance_km / 160.0) * 60.0, 2)
            adj[e.from_node].append((e.to_node, air_time, e.distance_km))
            adj[e.to_node].append((e.from_node, air_time, e.distance_km))
        elif mode == "boat":
            if "boat" in e.modes_allowed:
                t_val = e.base_time_min if e.blocked else e.effective_time_min
                adj[e.from_node].append((e.to_node, t_val, e.distance_km))
                adj[e.to_node].append((e.from_node, t_val, e.distance_km))
        else:
            if not e.blocked and "road" in e.modes_allowed:
                adj[e.from_node].append((e.to_node, e.effective_time_min, e.distance_km))
                adj[e.to_node].append((e.from_node, e.effective_time_min, e.distance_km))

    pq: List[Tuple[float, float, str, List[str]]] = [(0.0, 0.0, start_node, [start_node])]
    visited: Dict[str, float] = {}

    while pq:
        cost_t, dist_km, curr, path = heapq.heappop(pq)
        if curr == goal_node:
            return path, round(cost_t, 2), round(dist_km, 2)
        if curr in visited and visited[curr] <= cost_t:
            continue
        visited[curr] = cost_t

        for nxt, w_t, w_d in adj.get(curr, []):
            if nxt not in visited:
                heapq.heappush(pq, (cost_t + w_t, dist_km + w_d, nxt, path + [nxt]))

    return None


def compute_route_for_assignment(
    unit: ResponseUnit,
    cluster: VictimCluster,
    hospital: CriticalFacility,
    nodes: List[RoadNode],
    edges: List[RoadEdge],
    all_nodes_map: Dict[str, RoadNode],
) -> Optional[RescueRoute]:
    """Compute unit -> cluster -> hospital multi-leg route."""
    mode = _unit_mode(unit.unit_type)
    # Find nearest road node to hospital
    hosp_node = min(
        nodes,
        key=lambda n: (n.lat - hospital.lat) ** 2 + (n.lon - hospital.lon) ** 2,
    )

    leg1 = dijkstra_shortest_path(nodes, edges, unit.base_node, cluster.nearest_node, mode)
    leg2 = dijkstra_shortest_path(nodes, edges, cluster.nearest_node, hosp_node.node_id, mode)

    # Fallback: if boat cannot reach hospital by water, allow last-mile staging or helicopter airlift
    effective_mode = mode
    reroute_reason = None
    if leg1 is None or leg2 is None:
        if mode == "boat":
            # Boat reaches cluster, then transfers to road/staging at nearest accessible node
            leg2_road = dijkstra_shortest_path(nodes, edges, cluster.nearest_node, hosp_node.node_id, "road")
            if leg1 is not None and leg2_road is not None:
                leg2 = leg2_road
                effective_mode = "boat+road"
                reroute_reason = "Water-to-ambulance staging handoff to reach hospital"
        if leg1 is None or leg2 is None:
            return None

    full_nodes = leg1[0] + leg2[0][1:]
    total_time = round(leg1[1] + leg2[1], 2)
    total_dist = round(leg1[2] + leg2[2], 2)
    coords = [[all_nodes_map[nid].lat, all_nodes_map[nid].lon] for nid in full_nodes]

    blocked_edges = [e for e in edges if e.blocked]
    rerouted = len(blocked_edges) > 0
    if rerouted and not reroute_reason:
        reroute_reason = f"Detoured around {blocked_edges[0].name} ({blocked_edges[0].blockage_reason})"

    return RescueRoute(
        route_id=f"RTE-{unit.unit_id}-{cluster.cluster_id}",
        unit_id=unit.unit_id,
        target_cluster_id=cluster.cluster_id,
        target_facility_id=hospital.facility_id,
        mode=effective_mode,
        node_sequence=full_nodes,
        coordinates=coords,
        total_distance_km=total_dist,
        estimated_time_min=total_time,
        rerouted=rerouted,
        reroute_reason=reroute_reason,
    )


def run_routing_agent(
    nodes: List[RoadNode], edges: List[RoadEdge]
) -> Tuple[List[RoadEdge], AgentTraceEntry]:
    t0 = time.perf_counter()
    updated_edges, notes = update_road_weights(edges)
    blocked_count = sum(1 for e in updated_edges if e.blocked)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    trace = AgentTraceEntry(
        step=5,
        agent_name="Infrastructure & Routing Agent",
        status="COMPLETED",
        duration_ms=elapsed_ms,
        summary=(
            f"Evaluated {len(updated_edges)} network arteries: {blocked_count} severed/submerged, "
            f"{len(updated_edges) - blocked_count} passable with hydrodynamic/terrain penalties."
        ),
        decisions=notes or ["All primary road corridors nominal."],
        confidence=0.95,
    )
    return updated_edges, trace
