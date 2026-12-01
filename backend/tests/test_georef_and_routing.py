"""Verification tests for pinhole georeferencing, bridge-submerged rerouting, and triage dispatch."""

import pytest

from backend.agents.dispatch_agent import run_dispatch_agent
from backend.agents.perception_agent import run_perception_agent
from backend.agents.routing_agent import dijkstra_shortest_path, run_routing_agent
from backend.data_loader import load_scenario
from backend.georef_engine import georeference_detections, project_pixel_to_wgs84
from backend.models import CameraIntrinsics, UAVPose


def test_pinhole_nadir_georeferencing_accuracy():
    """Verify principal point (cx, cy) at nadir (-90 deg pitch) projects to exact UAV GNSS lat/lon."""
    intrinsics = CameraIntrinsics(fx=1420.0, fy=1420.0, cx=960.0, cy=540.0, k1=-0.04, k2=0.01)
    pose = UAVPose(
        uav_id="UAV-TEST",
        lat_0=13.015000,
        lon_0=80.225000,
        alt_0=150.0,
        ground_elevation_m=10.0,
        roll_deg=0.0,
        pitch_deg=-90.0,
        yaw_deg=0.0,
        timestamp_utc="2026-12-01T00:00:00Z",
    )

    wgs84, enu_offset, _, slant_range = project_pixel_to_wgs84(960.0, 540.0, pose, intrinsics)
    assert abs(wgs84[0] - 13.015000) < 1e-5
    assert abs(wgs84[1] - 80.225000) < 1e-5
    assert abs(enu_offset[0]) < 0.05
    assert abs(enu_offset[1]) < 0.05
    assert abs(slant_range - 140.0) < 0.1


def test_oblique_north_projection_moves_north():
    """Verify oblique pitch (-45 deg) facing North (yaw=0) projects north of UAV position."""
    intrinsics = CameraIntrinsics(fx=1400.0, fy=1400.0, cx=960.0, cy=540.0)
    pose = UAVPose(
        uav_id="UAV-TEST-OBLIQUE",
        lat_0=13.010000,
        lon_0=80.220000,
        alt_0=110.0,
        ground_elevation_m=10.0,
        roll_deg=0.0,
        pitch_deg=-45.0,
        yaw_deg=0.0,
        timestamp_utc="2026-12-01T00:00:00Z",
    )

    wgs84, enu_offset, _, _ = project_pixel_to_wgs84(960.0, 540.0, pose, intrinsics)
    # 100m AGL at -45 deg pitch -> ~100m North
    assert 95.0 < enu_offset[1] < 105.0
    assert wgs84[0] > pose.lat_0


def test_bridge_submerged_forces_road_reroute():
    """Verify that when Maraimalai Bridge is blocked, road routing detours via Raj Bhavan Elevated Detour."""
    data = load_scenario("chennai_flood")
    edges, _ = run_routing_agent(data["nodes"], data["edges"])

    bridge_edge = next(e for e in edges if e.edge_id == "E_SAIDAPET_BRIDGE")
    assert bridge_edge.blocked is True

    road_path = dijkstra_shortest_path(data["nodes"], edges, "N_SAIDAPET", "N_OMR_HOSP", "road")
    assert road_path is not None
    node_seq, _, _ = road_path
    assert "N_BRIDGE" not in node_seq
    assert "N_GUINDY" in node_seq


def test_triage_dispatch_matches_highest_urgency_cluster():
    """Verify Perception + Dispatch assigns boats/helicopters to highest-urgency flooded clusters."""
    data = load_scenario("chennai_flood")
    geojson = georeference_detections(data["detections"])
    verified_geojson, clusters, _ = run_perception_agent(geojson, data["nodes"])
    edges, _ = run_routing_agent(data["nodes"], data["edges"])
    dispatches, routes, _ = run_dispatch_agent(
        clusters, data["units"], data["facilities"], data["nodes"], edges
    )

    # DET-CH-006 shadow false positive should be filtered out
    det_ids = [f.properties["detection_id"] for f in verified_geojson.features]
    assert "DET-CH-006" not in det_ids

    assert len(clusters) >= 2
    assert len(dispatches) >= 2
    assert len(routes) == len(dispatches)
    assert dispatches[0].triage_priority == "P1-CRITICAL"
