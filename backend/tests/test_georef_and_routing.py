"""Verification tests for pinhole georeferencing, distortion, rerouting, and triage dispatch."""

from backend.agents.dispatch_agent import run_dispatch_agent
from backend.agents.perception_agent import run_perception_agent
from backend.agents.routing_agent import dijkstra_shortest_path, run_routing_agent
from backend.data_loader import load_scenario
from backend.georef_engine import georeference_detections, project_pixel_to_wgs84, undistort_pixel
from backend.models import CameraIntrinsics, UAVPose


def test_pinhole_nadir_georeferencing_accuracy():
    """Verify principal point (cx, cy) at nadir (-90 deg pitch) projects to exact UAV NavIC lat/lon."""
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
    assert 95.0 < enu_offset[1] < 105.0
    assert wgs84[0] > pose.lat_0


def test_radial_undistortion_and_horizon_guard():
    """Verify radial distortion inversion and horizon-pointing ray clamp remain finite."""
    intrinsics = CameraIntrinsics(fx=1400.0, fy=1400.0, cx=960.0, cy=540.0, k1=-0.08, k2=0.02)
    xn, yn = undistort_pixel(1300.0, 740.0, intrinsics)
    assert xn > (1300.0 - 960.0) / 1400.0
    assert yn > (740.0 - 540.0) / 1400.0

    # Horizon pitch (0 deg) should safely clamp ray downward instead of dividing by zero
    horizon_pose = UAVPose(
        uav_id="UAV-HORIZON",
        lat_0=13.01,
        lon_0=80.22,
        alt_0=120.0,
        ground_elevation_m=10.0,
        roll_deg=0.0,
        pitch_deg=0.0,
        yaw_deg=90.0,
        timestamp_utc="2026-12-01T00:00:00Z",
    )
    wgs84, _, _, slant = project_pixel_to_wgs84(960.0, 540.0, horizon_pose, intrinsics)
    assert slant > 0
    assert -90.0 <= wgs84[0] <= 90.0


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


def test_hill_landslide_helicopter_multihop_routing():
    """Verify Wayanad scenario routes airlift around landslide-severed switchbacks."""
    data = load_scenario("hill_landslide")
    edges, _ = run_routing_agent(data["nodes"], data["edges"])

    road_path = dijkstra_shortest_path(data["nodes"], edges, "H_MEPPADI", "H_MUNDAKKAI", "road")
    assert road_path is None  # Road spur severed by landslide

    heli_path = dijkstra_shortest_path(data["nodes"], edges, "H_VELARIMALA", "H_MUNDAKKAI", "helicopter")
    assert heli_path is not None
    assert heli_path[0][-1] == "H_MUNDAKKAI"


def test_triage_dispatch_matches_highest_urgency_cluster():
    """Verify Perception + Dispatch assigns boats/helicopters to highest-urgency survivor clusters."""
    data = load_scenario("chennai_flood")
    geojson = georeference_detections(data["detections"])
    verified_geojson, clusters, _ = run_perception_agent(geojson, data["nodes"])
    edges, _ = run_routing_agent(data["nodes"], data["edges"])
    dispatches, routes, _ = run_dispatch_agent(
        clusters, data["units"], data["facilities"], data["nodes"], edges
    )

    det_ids = [f.properties["detection_id"] for f in verified_geojson.features]
    assert "DET-CH-006" not in det_ids
    assert len(clusters) >= 2
    assert len(dispatches) >= 2
    assert len(routes) == len(dispatches)
    assert dispatches[0].triage_priority == "P1-CRITICAL"
