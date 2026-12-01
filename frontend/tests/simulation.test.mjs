import test from "node:test";
import assert from "node:assert/strict";
import { projectPixelClient, runClientSimulation } from "../src/data/fallbackSimulation.js";
import { escapeHtml } from "../src/utils/sanitize.js";

test("projectPixelClient projects nadir principal point accurately", () => {
  const intr = { fx: 1420, fy: 1420, cx: 960, cy: 540, k1: -0.04, k2: 0.01 };
  const pose = {
    lat_0: 13.015,
    lon_0: 80.225,
    alt_0: 150,
    ground_elevation_m: 10,
    roll_deg: 0,
    pitch_deg: -90,
    yaw_deg: 0,
  };
  const res = projectPixelClient(960, 540, pose, intr);
  assert.ok(Math.abs(res.wgs84[0] - 13.015) < 1e-5);
  assert.ok(Math.abs(res.wgs84[1] - 80.225) < 1e-5);
  assert.ok(Math.abs(res.slantRange - 140) < 0.2);
});

test("runClientSimulation generates 7 agents and valid telemetry for both scenarios", () => {
  for (const sid of ["chennai_flood", "hill_landslide"]) {
    const sim = runClientSimulation(sid);
    assert.equal(sim.agent_traces.length, 7);
    assert.equal(sim.navic_telemetry.constellation, "ISRO-NavIC (IRNSS)");
    assert.ok(sim.victim_clusters.length >= 2);
    assert.ok(sim.dispatches.length >= 1);
  }
});

test("runClientSimulation handles surge forecast, road closures, SOS pings, and reassignment", () => {
  const sim = runClientSimulation("chennai_flood", {
    surgeHours: 4,
    blockEdgeIds: ["E_BRIDGE_GUINDY"],
    extraPings: [{ lat: 13.01, lon: 80.22, survivors: 8, label: "Test SOS" }],
    reassignUnit: { cluster_id: "CLU-01", unit_id: "UNIT_HELI_01" },
  });
  assert.equal(sim.hydrology_forecast.surge_forecast_hours, 4);
  assert.ok(sim.hydrology_forecast.projected_depth_rise_m > 1.0);
  const blocked = sim.road_edges.find((e) => e.edge_id === "E_BRIDGE_GUINDY");
  assert.equal(blocked.blocked, true);
  assert.ok(sim.detections_geojson.features.some((f) => f.properties.notes.includes("Test SOS")));
  assert.equal(sim.dispatches[0].unit_id, "UNIT_HELI_01");
});

test("escapeHtml neutralizes XSS payloads", () => {
  const raw = `<img src=x onerror="alert('xss')"> & 'test'`;
  const escaped = escapeHtml(raw);
  assert.ok(!escaped.includes("<"));
  assert.ok(!escaped.includes(">"));
  assert.ok(escaped.includes("&lt;img"));
  assert.ok(escaped.includes("&amp;"));
});
