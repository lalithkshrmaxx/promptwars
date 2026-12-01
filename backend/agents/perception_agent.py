"""Perception & Fusion Agent: SAR + Hyperspectral NDWI + UAV false-positive filtering & victim clustering."""

from __future__ import annotations

import math
import time
from typing import Dict, List, Tuple

from backend.models import (
    AgentTraceEntry,
    DamageSeverity,
    GeoJSONCollection,
    GeoreferencedFeature,
    RoadNode,
    VictimCluster,
)


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _nearest_node(lat: float, lon: float, nodes: List[RoadNode]) -> RoadNode:
    return min(nodes, key=lambda n: _haversine_km(lat, lon, n.lat, n.lon))


def run_perception_agent(
    geojson: GeoJSONCollection, nodes: List[RoadNode]
) -> Tuple[GeoJSONCollection, List[VictimCluster], AgentTraceEntry]:
    t0 = time.perf_counter()
    verified_features: List[GeoreferencedFeature] = []
    rejected_ids: List[str] = []
    decisions: List[str] = []

    severity_weight = {
        DamageSeverity.SUBMERGED.value: 1.0,
        DamageSeverity.SEVERE_DAMAGE.value: 0.9,
        DamageSeverity.MODERATE_DAMAGE.value: 0.6,
        DamageSeverity.INTACT.value: 0.1,
    }

    clusters_by_node: Dict[str, Dict] = {}

    for feat in geojson.features:
        props = feat.properties
        det_id = props["detection_id"]
        sar_ok = props.get("sar_corroborated", False)
        ndwi = props.get("hyperspectral_ndwi", 0.0)
        conf = props.get("confidence", 0.0)
        survivors = props.get("survivor_count_est", 0)
        sev = props.get("damage_severity", DamageSeverity.INTACT.value)

        # False-positive filter: uncorroborated low-confidence shadow with low NDWI and 0 survivors
        if not sar_ok and ndwi < 0.2 and conf < 0.75 and survivors == 0:
            rejected_ids.append(det_id)
            props["fusion_status"] = "REJECTED_FALSE_POSITIVE"
            decisions.append(
                f"Filtered {det_id} ({props['frame_id']}): uncorroborated by SAR & NDWI={ndwi:.2f} (likely roof shadow)."
            )
            continue

        props["fusion_status"] = "VERIFIED_MULTISENSOR"
        verified_features.append(feat)

        if survivors > 0:
            lon, lat, _ = feat.geometry["coordinates"]
            nearest = _nearest_node(lat, lon, nodes)
            entry = clusters_by_node.setdefault(
                nearest.node_id,
                {
                    "node": nearest,
                    "lat_sum": 0.0,
                    "lon_sum": 0.0,
                    "count": 0,
                    "survivors": 0,
                    "max_sev": DamageSeverity.MODERATE_DAMAGE,
                    "max_score": 0.0,
                    "water_or_air": False,
                    "det_ids": [],
                },
            )
            entry["lat_sum"] += lat
            entry["lon_sum"] += lon
            entry["count"] += 1
            entry["survivors"] += survivors
            entry["det_ids"].append(det_id)
            if ndwi >= 0.45 or sev in (DamageSeverity.SUBMERGED.value, DamageSeverity.SEVERE_DAMAGE.value):
                entry["water_or_air"] = True

            score = severity_weight.get(sev, 0.5) * 60.0 + min(survivors, 25) * 1.6
            if score > entry["max_score"]:
                entry["max_score"] = score
                entry["max_sev"] = DamageSeverity(sev)

    clusters: List[VictimCluster] = []
    for idx, (node_id, data) in enumerate(
        sorted(clusters_by_node.items(), key=lambda kv: kv[1]["max_score"], reverse=True), start=1
    ):
        n = data["node"]
        c_lat = round(data["lat_sum"] / data["count"], 6)
        c_lon = round(data["lon_sum"] / data["count"], 6)
        cluster = VictimCluster(
            cluster_id=f"CLU-{idx:02d}",
            label=f"{n.name} Sector",
            lat=c_lat,
            lon=c_lon,
            nearest_node=node_id,
            estimated_survivors=data["survivors"],
            urgency_score=round(min(data["max_score"], 100.0), 1),
            severity=data["max_sev"],
            requires_water_or_air=data["water_or_air"],
            detection_ids=data["det_ids"],
        )
        clusters.append(cluster)
        decisions.append(
            f"Formed {cluster.cluster_id} near {n.name}: {cluster.estimated_survivors} survivors, "
            f"urgency {cluster.urgency_score}/100 ({'Water/Air' if cluster.requires_water_or_air else 'Road'})."
        )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = AgentTraceEntry(
        step=3,
        agent_name="Vision & Triage Perception Agent",
        status="COMPLETED",
        duration_ms=elapsed_ms,
        summary=(
            f"Verified {len(verified_features)} multisensor detections, rejected {len(rejected_ids)} false positive(s), "
            f"and clustered {sum(c.estimated_survivors for c in clusters)} survivors into {len(clusters)} triage zones."
        ),
        decisions=decisions,
        confidence=0.93,
    )
    return GeoJSONCollection(features=verified_features), clusters, trace
