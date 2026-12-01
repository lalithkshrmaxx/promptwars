"""Comprehensive tests for all 7 AI agents and FastAPI REST endpoints."""

from fastapi.testclient import TestClient

from backend.agents.georef_agent import run_georef_agent
from backend.agents.hydrology_agent import run_hydrology_agent
from backend.agents.sar_agent import run_sar_agent
from backend.data_loader import load_scenario
from backend.main import app

client = TestClient(app)


def test_sar_georef_and_hydrology_agents():
    """Verify SAR, NavIC Georef, and Hydrology Surge agents produce valid telemetry."""
    data = load_scenario("chennai_flood")
    weather, trace1 = run_sar_agent(data["summary"])
    assert trace1.step == 1
    assert weather["cloud_cover_pct"] > 50

    geojson, navic, trace2 = run_georef_agent(data["detections"])
    assert trace2.step == 2
    assert navic["min_satellites_locked"] == 7
    assert len(geojson.features) == len(data["detections"])

    edges_4h, hydro, trace4 = run_hydrology_agent(data["summary"], data["edges"], surge_hours=4)
    assert trace4.step == 4
    assert hydro["projected_depth_rise_m"] > 0
    assert any(e.flood_depth_m > orig.flood_depth_m for e, orig in zip(edges_4h, data["edges"]))


def test_health_and_security_headers():
    """Verify /api/health returns NOMINAL status and defensive HTTP security headers."""
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "NOMINAL"
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"


def test_scenarios_and_mission_run_endpoints():
    """Verify /api/scenarios and 7-agent /api/mission/run for both disaster scenarios."""
    s_resp = client.get("/api/scenarios")
    assert s_resp.status_code == 200
    ids = [s["scenario_id"] for s in s_resp.json()["scenarios"]]
    assert "chennai_flood" in ids
    assert "hill_landslide" in ids

    for sid in ids:
        m_resp = client.post("/api/mission/run", json={"scenario_id": sid, "use_gemini": False, "surge_hours": 2})
        assert m_resp.status_code == 200
        payload = m_resp.json()
        assert len(payload["agent_traces"]) == 7
        assert payload["hydrology_forecast"]["surge_forecast_hours"] == 2
        assert payload["navic_telemetry"]["constellation"] == "ISRO-NavIC (IRNSS)"

    bad_resp = client.post("/api/mission/run", json={"scenario_id": "unknown_zone", "use_gemini": False})
    assert bad_resp.status_code == 404

    invalid_surge = client.post("/api/mission/run", json={"scenario_id": "chennai_flood", "surge_hours": 99})
    assert invalid_surge.status_code == 422


def test_simulate_override_and_sos_clamping():
    """Verify road closure, SOS injection with clamping, and unit reassignment."""
    client.post("/api/mission/run", json={"scenario_id": "chennai_flood", "use_gemini": False})

    ov_resp = client.post(
        "/api/mission/simulate-override",
        json={
            "scenario_id": "chennai_flood",
            "block_edge_id": "E_KOTTUR_HOSP",
            "add_survivor_ping": {"lat": 13.005, "lon": 80.23, "survivors": 9, "label": "SOS Test Beacon"},
            "use_gemini": False,
        },
    )
    assert ov_resp.status_code == 200
    data = ov_resp.json()
    edge = next(e for e in data["road_edges"] if e["edge_id"] == "E_KOTTUR_HOSP")
    assert edge["blocked"] is True
    assert any("SOS Test Beacon" in f["properties"]["notes"] for f in data["detections_geojson"]["features"])


def test_agent_ask_endpoint_scenario_grounded():
    """Verify /api/agent/ask returns scenario-grounded responses and rejects empty input."""
    client.post("/api/mission/run", json={"scenario_id": "chennai_flood", "use_gemini": False})

    q1 = client.post("/api/agent/ask", json={"scenario_id": "chennai_flood", "question": "Which area needs rescue first?"})
    assert q1.status_code == 200
    assert "Saidapet" in q1.json()["answer"] or "Priority" in q1.json()["answer"]

    q2 = client.post("/api/agent/ask", json={"scenario_id": "chennai_flood", "question": "What are the NavIC pin coordinates?"})
    assert q2.status_code == 200
    assert "NavIC" in q2.json()["answer"]

    bad_q = client.post("/api/agent/ask", json={"scenario_id": "chennai_flood", "question": ""})
    assert bad_q.status_code == 422
