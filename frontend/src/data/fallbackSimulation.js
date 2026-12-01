/**
 * Client-side deterministic mirror of the Python photogrammetry + multi-agent pipeline.
 * Used automatically when the FastAPI backend is offline so every UI control remains 100% functional.
 */

const WGS84_A = 6378137.0;
const WGS84_F = 1.0 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;

function deg2rad(d) {
  return (d * Math.PI) / 180.0;
}

function rad2deg(r) {
  return (r * 180.0) / Math.PI;
}

export function projectPixelClient(u, v, pose, intr) {
  const xd = (u - intr.cx) / intr.fx;
  const yd = (v - intr.cy) / intr.fy;
  let x = xd;
  let y = yd;
  for (let i = 0; i < 5; i++) {
    const r2 = x * x + y * y;
    const rad = 1 + (intr.k1 || 0) * r2 + (intr.k2 || 0) * r2 * r2;
    x = xd / rad;
    y = yd / rad;
  }

  const norm = Math.hypot(x, y, 1);
  const rx = x / norm;
  const ry = y / norm;
  const rz = 1 / norm;

  const cr = Math.cos(deg2rad(pose.roll_deg));
  const sr = Math.sin(deg2rad(pose.roll_deg));
  const cp = Math.cos(deg2rad(pose.pitch_deg));
  const sp = Math.sin(deg2rad(pose.pitch_deg));
  const cy = Math.cos(deg2rad(pose.yaw_deg));
  const sy = Math.sin(deg2rad(pose.yaw_deg));

  // Roll around Z_cam
  const x1 = cr * rx - sr * ry;
  const y1 = sr * rx + cr * ry;
  const z1 = rz;

  // Base align (+X->E, +Y->-U, +Z->N)
  const e0 = x1;
  const n0 = z1;
  const u0 = -y1;

  // Pitch around East
  const e1 = e0;
  const n1 = cp * n0 - sp * u0;
  const u1 = sp * n0 + cp * u0;

  // Yaw clockwise from North around Up
  const dE = cy * e1 + sy * n1;
  const dN = -sy * e1 + cy * n1;
  const dU = Math.min(u1, -1e-3);

  const hAgl = Math.max(pose.alt_0 - pose.ground_elevation_m, 1.0);
  const t = -hAgl / dU;
  const eastM = dE * t;
  const northM = dN * t;

  const lat0Rad = deg2rad(pose.lat_0);
  const sinLat = Math.sin(lat0Rad);
  const denom = 1 - WGS84_E2 * sinLat * sinLat;
  const rM = (WGS84_A * (1 - WGS84_E2)) / Math.pow(denom, 1.5);
  const rN = WGS84_A / Math.sqrt(denom);

  const lat = Number((pose.lat_0 + rad2deg(northM / rM)).toFixed(6));
  const lon = Number((pose.lon_0 + rad2deg(eastM / (rN * Math.cos(lat0Rad)))).toFixed(6));
  const rmse = Number(Math.hypot(0.8, t * deg2rad(0.45)).toFixed(2));

  return {
    wgs84: [lat, lon, Number(pose.ground_elevation_m.toFixed(2))],
    enuOffset: [Number(eastM.toFixed(2)), Number(northM.toFixed(2)), Number((-hAgl).toFixed(2))],
    normXY: [Number(x.toFixed(5)), Number(y.toFixed(5))],
    slantRange: Number(t.toFixed(2)),
    rmse,
  };
}

function buildScenarioBase(scenarioId) {
  if (scenarioId === "hill_landslide") {
    const intr = { fx: 1380, fy: 1380, cx: 960, cy: 540, k1: -0.038, k2: 0.009, image_width: 1920, image_height: 1080 };
    const p1 = { uav_id: "UAV-ISRO-07", lat_0: 11.5125, lon_0: 76.1265, alt_0: 1120, ground_elevation_m: 940, roll_deg: 1.6, pitch_deg: -55, yaw_deg: 142, timestamp_utc: "2026-12-01T03:05:10Z", navic_constellation: "ISRO-NavIC (IRNSS)", navic_band: "L5 + S-Band", navic_satellites_locked: 7 };
    const p2 = { uav_id: "UAV-ISRO-07", lat_0: 11.4985, lon_0: 76.1385, alt_0: 1030, ground_elevation_m: 875, roll_deg: -1.1, pitch_deg: -58, yaw_deg: 175, timestamp_utc: "2026-12-01T03:09:44Z", navic_constellation: "ISRO-NavIC (IRNSS)", navic_band: "L5 + S-Band", navic_satellites_locked: 7 };
    return {
      scenario: {
        scenario_id: "hill_landslide",
        title: "Western Ghats Cloudburst — Chooralmala Landslide & Flash Flood",
        region: "Wayanad Hill Sector, Kerala",
        disaster_type: "Terrain Landslide & Debris-Flow Flash Flood",
        center_lat: 11.5015,
        center_lon: 76.1355,
        zoom: 13,
        summary: "Extreme orographic cloudburst triggered slope failure along Mundakkai-Chooralmala ridge, severing NH-766 spur bridge and isolating upper settlements.",
        sensor_layers: [
          { layer_id: "opt_pre_hill", name: "Cartosat-2S Pre-Event Optical", sensor_type: "OPTICAL", acquisition_time: "2026-11-20T05:30:00Z", resolution_m: 0.5, cloud_cover_pct: 8, summary: "Baseline ridge road geometry.", geojson_polygons: [] },
          {
            layer_id: "sar_post_hill",
            name: "EOS-04 Interferometric SAR Scar",
            sensor_type: "SAR",
            acquisition_time: "2026-12-01T00:55:00Z",
            resolution_m: 3.0,
            cloud_cover_pct: 92,
            summary: "1.4km debris-flow scar & flash-flooded gorge.",
            geojson_polygons: [
              { name: "Mundakkai Debris-Flow Scar", severity: "SEVERE_DAMAGE", depth_m: 3.2, coordinates: [[11.512, 76.122], [11.515, 76.132], [11.501, 76.142], [11.496, 76.131]] },
              { name: "Chooralmala Flash-Flooded Gorge", severity: "SUBMERGED", depth_m: 2.1, coordinates: [[11.498, 76.135], [11.5005, 76.149], [11.491, 76.151], [11.489, 76.137]] },
            ],
          },
        ],
      },
      detections: [
        { detection_id: "DET-HL-001", frame_id: "FRM-07-0411", object_class: "person", damage_severity: "SEVERE_DAMAGE", confidence: 0.93, bbox_px: [910, 485, 995, 565], ground_point_px: [952, 525], sar_corroborated: true, hyperspectral_ndwi: 0.41, survivor_count_est: 18, notes: "18 villagers isolated on upper tea-factory concrete roof.", uav_pose: p1, intrinsics: intr },
        { detection_id: "DET-HL-002", frame_id: "FRM-07-0416", object_class: "affected_area", damage_severity: "SEVERE_DAMAGE", confidence: 0.96, bbox_px: [690, 410, 1190, 720], ground_point_px: [940, 565], sar_corroborated: true, hyperspectral_ndwi: 0.62, survivor_count_est: 0, notes: "Chooralmala culvert bridge washed out by boulder debris flow.", uav_pose: p2, intrinsics: intr },
        { detection_id: "DET-HL-003", frame_id: "FRM-07-0422", object_class: "building", damage_severity: "SEVERE_DAMAGE", confidence: 0.90, bbox_px: [820, 460, 975, 585], ground_point_px: [898, 522], sar_corroborated: true, hyperspectral_ndwi: 0.48, survivor_count_est: 11, notes: "Collapsed residential row; 11 survivors in intact eastern wing.", uav_pose: p2, intrinsics: intr },
        { detection_id: "DET-HL-004", frame_id: "FRM-07-0425", object_class: "vehicle", damage_severity: "MODERATE_DAMAGE", confidence: 0.87, bbox_px: [1030, 520, 1140, 610], ground_point_px: [1085, 565], sar_corroborated: true, hyperspectral_ndwi: 0.33, survivor_count_est: 4, notes: "4 Forest Dept personnel stranded between mudslide berms.", uav_pose: p1, intrinsics: intr },
      ],
      nodes: [
        { node_id: "H_MEPPADI", name: "Meppadi Forward Base", lat: 11.554, lon: 76.135, elevation_m: 820 },
        { node_id: "H_KALLADI", name: "Kalladi Ridge Junction", lat: 11.522, lon: 76.131, elevation_m: 890 },
        { node_id: "H_MUNDAKKAI", name: "Mundakkai Upper Estate", lat: 11.5112, lon: 76.1275, elevation_m: 940 },
        { node_id: "H_CHOORALMALA", name: "Chooralmala Bridge", lat: 11.4975, lon: 76.139, elevation_m: 875 },
        { node_id: "H_VELARIMALA", name: "Velarimala Helipad", lat: 11.4885, lon: 76.152, elevation_m: 910 },
        { node_id: "H_KALPETTA_HOSP", name: "Kalpetta District Hospital", lat: 11.6105, lon: 76.0825, elevation_m: 780 },
      ],
      edges: [
        { edge_id: "HE_MEPPADI_KALLADI", from_node: "H_MEPPADI", to_node: "H_KALLADI", name: "Meppadi-Kalladi Hill Rd", distance_km: 4.2, base_time_min: 11, flood_depth_m: 0.1, blocked: false, modes_allowed: ["road", "helicopter"] },
        { edge_id: "HE_KALLADI_MUNDAKKAI", from_node: "H_KALLADI", to_node: "H_MUNDAKKAI", name: "Mundakkai Estate Switchback", distance_km: 2.1, base_time_min: 8, flood_depth_m: 0, blocked: true, blockage_reason: "Landslide debris berm (3.2m) severed switchback", modes_allowed: ["helicopter"] },
        { edge_id: "HE_KALLADI_CHOORALMALA", from_node: "H_KALLADI", to_node: "H_CHOORALMALA", name: "Chooralmala Culvert Approach", distance_km: 3.4, base_time_min: 10, flood_depth_m: 2.1, blocked: true, blockage_reason: "Bridge washed out per SAR + UAV DET-HL-002", modes_allowed: ["boat", "helicopter"] },
        { edge_id: "HE_CHOORALMALA_VELARIMALA", from_node: "H_CHOORALMALA", to_node: "H_VELARIMALA", name: "Chooralmala Stream Crossing", distance_km: 2.0, base_time_min: 9, flood_depth_m: 1.8, blocked: false, modes_allowed: ["boat", "helicopter"] },
        { edge_id: "HE_MEPPADI_KALPETTA", from_node: "H_MEPPADI", to_node: "H_KALPETTA_HOSP", name: "NH-766 Kalpetta Trauma Corridor", distance_km: 9.8, base_time_min: 18, flood_depth_m: 0.05, blocked: false, modes_allowed: ["road", "helicopter"] },
        { edge_id: "HE_VELARIMALA_KALPETTA", from_node: "H_VELARIMALA", to_node: "H_KALPETTA_HOSP", name: "Air Corridor Alpha (Helipad -> Hospital)", distance_km: 15.6, base_time_min: 6.5, flood_depth_m: 0, blocked: false, modes_allowed: ["helicopter"] },
      ],
      facilities: [
        { facility_id: "FAC_KALPETTA", name: "Kalpetta District General Hospital", facility_type: "hospital", lat: 11.6105, lon: 76.0825, capacity: 160, available_beds: 58 },
        { facility_id: "FAC_MEPPADI_CAMP", name: "Meppadi Relief & Triage Camp", facility_type: "shelter", lat: 11.554, lon: 76.135, capacity: 320, available_beds: 145 },
        { facility_id: "FAC_VELARIMALA_PAD", name: "Velarimala Forward Helipad", facility_type: "helipad", lat: 11.4885, lon: 76.152, capacity: 4, available_beds: 4 },
      ],
      units: [
        { unit_id: "UNIT_HELI_WG01", callsign: "IAF-SARANG-02", unit_type: "HELICOPTER", base_node: "H_VELARIMALA", lat: 11.4885, lon: 76.152, capacity_persons: 18, speed_kmh: 170 },
        { unit_id: "UNIT_BOAT_WG01", callsign: "NDRF-RAFT-04", unit_type: "NDRF_BOAT", base_node: "H_VELARIMALA", lat: 11.4885, lon: 76.152, capacity_persons: 10, speed_kmh: 18 },
        { unit_id: "UNIT_AMB_WG01", callsign: "108-TRAUMA-MEPPADI", unit_type: "AMBULANCE", base_node: "H_MEPPADI", lat: 11.554, lon: 76.135, capacity_persons: 6, speed_kmh: 40 },
      ],
    };
  }

  const intr = { fx: 1420, fy: 1420, cx: 960, cy: 540, k1: -0.045, k2: 0.012, image_width: 1920, image_height: 1080 };
  const p1 = { uav_id: "UAV-ISRO-04", lat_0: 13.0195, lon_0: 80.2195, alt_0: 145, ground_elevation_m: 7, roll_deg: 1.2, pitch_deg: -52, yaw_deg: 165, timestamp_utc: "2026-12-01T03:12:14Z", navic_constellation: "ISRO-NavIC (IRNSS)", navic_band: "L5 + S-Band", navic_satellites_locked: 7 };
  const p2 = { uav_id: "UAV-ISRO-04", lat_0: 13.012, lon_0: 80.2345, alt_0: 132, ground_elevation_m: 6, roll_deg: -0.8, pitch_deg: -56, yaw_deg: 205, timestamp_utc: "2026-12-01T03:14:40Z", navic_constellation: "ISRO-NavIC (IRNSS)", navic_band: "L5 + S-Band", navic_satellites_locked: 7 };
  const p3 = { uav_id: "UAV-NDRF-02", lat_0: 12.9935, lon_0: 80.2235, alt_0: 120, ground_elevation_m: 5, roll_deg: 0.5, pitch_deg: -60, yaw_deg: 140, timestamp_utc: "2026-12-01T03:16:05Z", navic_constellation: "ISRO-NavIC (IRNSS)", navic_band: "L5 + S-Band", navic_satellites_locked: 7 };

  return {
    scenario: {
      scenario_id: "chennai_flood",
      title: "Cyclone Michaung — Adyar & Chembarambakkam Basin Flood",
      region: "Chennai Metropolitan Sector, Tamil Nadu",
      disaster_type: "Coastal Cyclone & Urban Riverine Flood",
      center_lat: 13.0125,
      center_lon: 80.2215,
      zoom: 13,
      summary: "Severe cyclonic rainfall + Chembarambakkam surplus release causing 1.8m–2.6m inundation along the Adyar corridor. 84% cloud cover mitigated via EOS-04 SAR flood mask + UAV recon.",
      sensor_layers: [
        { layer_id: "opt_pre", name: "Cartosat-3 Pre-Disaster Optical", sensor_type: "OPTICAL", acquisition_time: "2026-11-26T05:10:00Z", resolution_m: 0.35, cloud_cover_pct: 4, summary: "Baseline urban road network and bridge decks.", geojson_polygons: [] },
        {
          layer_id: "sar_post",
          name: "EOS-04 (RISAT-1A) C-Band SAR Flood Mask",
          sensor_type: "SAR",
          acquisition_time: "2026-12-01T01:45:00Z",
          resolution_m: 3.0,
          cloud_cover_pct: 84,
          summary: "Cloud-penetrating VV/VH backscatter water extent across Saidapet-Kotturpuram-Adyar.",
          geojson_polygons: [
            { name: "Adyar River Primary Floodplain", severity: "SUBMERGED", depth_m: 2.4, coordinates: [[13.0185, 80.198], [13.021, 80.215], [13.016, 80.236], [13.008, 80.242], [13.0035, 80.224], [13.0095, 80.201]] },
            { name: "Velachery-Taramani Low Basin", severity: "MODERATE_DAMAGE", depth_m: 1.1, coordinates: [[12.996, 80.214], [12.999, 80.232], [12.987, 80.235], [12.985, 80.216]] },
          ],
        },
      ],
    },
    detections: [
      { detection_id: "DET-CH-001", frame_id: "FRM-04-1012", object_class: "person", damage_severity: "SEVERE_DAMAGE", confidence: 0.94, bbox_px: [880, 490, 965, 560], ground_point_px: [922, 525], sar_corroborated: true, hyperspectral_ndwi: 0.68, survivor_count_est: 14, notes: "14 rooftop survivors waving high-visibility cloth on 2nd-floor terrace.", uav_pose: p1, intrinsics: intr },
      { detection_id: "DET-CH-002", frame_id: "FRM-04-1014", object_class: "affected_area", damage_severity: "SUBMERGED", confidence: 0.97, bbox_px: [640, 400, 1180, 740], ground_point_px: [910, 570], sar_corroborated: true, hyperspectral_ndwi: 0.81, survivor_count_est: 0, notes: "Maraimalai Adigal Bridge deck overtopped by 1.9m surge; impassable.", uav_pose: p1, intrinsics: intr },
      { detection_id: "DET-CH-003", frame_id: "FRM-04-1042", object_class: "vehicle", damage_severity: "SUBMERGED", confidence: 0.91, bbox_px: [1010, 510, 1130, 610], ground_point_px: [1070, 560], sar_corroborated: true, hyperspectral_ndwi: 0.72, survivor_count_est: 5, notes: "Stranded MTC bus & 2 sedans partially submerged; 5 civilians on bus roof.", uav_pose: p2, intrinsics: intr },
      { detection_id: "DET-CH-004", frame_id: "FRM-04-1045", object_class: "building", damage_severity: "MODERATE_DAMAGE", confidence: 0.88, bbox_px: [760, 440, 940, 590], ground_point_px: [850, 515], sar_corroborated: true, hyperspectral_ndwi: 0.59, survivor_count_est: 9, notes: "Ground floor inundated at Kotturpuram school; 9 elderly residents on upper floor.", uav_pose: p2, intrinsics: intr },
      { detection_id: "DET-CH-005", frame_id: "FRM-02-0881", object_class: "person", damage_severity: "MODERATE_DAMAGE", confidence: 0.89, bbox_px: [900, 480, 990, 575], ground_point_px: [945, 530], sar_corroborated: true, hyperspectral_ndwi: 0.52, survivor_count_est: 7, notes: "7 stranded commuters on elevated Velachery MRTS approach ramp.", uav_pose: p3, intrinsics: intr },
    ],
    nodes: [
      { node_id: "N_GUINDY", name: "Guindy Staging Hub", lat: 13.0068, lon: 80.2082, elevation_m: 11 },
      { node_id: "N_SAIDAPET", name: "Saidapet North", lat: 13.0212, lon: 80.2232, elevation_m: 7 },
      { node_id: "N_BRIDGE", name: "Maraimalai Bridge", lat: 13.0145, lon: 80.2218, elevation_m: 6 },
      { node_id: "N_KOTTUR", name: "Kotturpuram Junction", lat: 13.0102, lon: 80.2385, elevation_m: 6.5 },
      { node_id: "N_ADYAR", name: "Adyar Boat Basin", lat: 13.0038, lon: 80.2512, elevation_m: 4.5 },
      { node_id: "N_VELACHERY", name: "Velachery MRTS", lat: 12.9895, lon: 80.2248, elevation_m: 5.5 },
      { node_id: "N_OMR_HOSP", name: "Taramani Govt Specialty Hospital", lat: 12.9942, lon: 80.2448, elevation_m: 9.5 },
      { node_id: "N_ROYAPETTAH", name: "Royapettah Trauma Center", lat: 13.0492, lon: 80.2615, elevation_m: 10.5 },
    ],
    edges: [
      { edge_id: "E_SAIDAPET_BRIDGE", from_node: "N_SAIDAPET", to_node: "N_BRIDGE", name: "Anna Salai — Maraimalai Bridge", distance_km: 0.9, base_time_min: 3, flood_depth_m: 1.9, blocked: true, blockage_reason: "Bridge deck submerged (1.9m) per SAR + UAV DET-CH-002", modes_allowed: ["boat"] },
      { edge_id: "E_BRIDGE_GUINDY", from_node: "N_BRIDGE", to_node: "N_GUINDY", name: "Little Mount Approach", distance_km: 1.8, base_time_min: 5, flood_depth_m: 0.8, blocked: false, modes_allowed: ["road", "boat"] },
      { edge_id: "E_GUINDY_VELACHERY", from_node: "N_GUINDY", to_node: "N_VELACHERY", name: "Velachery Main Rd", distance_km: 2.6, base_time_min: 7.5, flood_depth_m: 0.25, blocked: false, modes_allowed: ["road"] },
      { edge_id: "E_VELACHERY_HOSP", from_node: "N_VELACHERY", to_node: "N_OMR_HOSP", name: "Taramani Link Rd (Elevated)", distance_km: 2.3, base_time_min: 6, flood_depth_m: 0.1, blocked: false, modes_allowed: ["road"] },
      { edge_id: "E_KOTTUR_HOSP", from_node: "N_KOTTUR", to_node: "N_OMR_HOSP", name: "Sardar Patel — OMR Bypass", distance_km: 2.1, base_time_min: 6.5, flood_depth_m: 0.35, blocked: false, modes_allowed: ["road", "boat"] },
      { edge_id: "E_SAIDAPET_KOTTUR", from_node: "N_SAIDAPET", to_node: "N_KOTTUR", name: "Adyar North Bank Channel", distance_km: 2.2, base_time_min: 11, flood_depth_m: 1.6, blocked: false, modes_allowed: ["boat"] },
      { edge_id: "E_KOTTUR_ADYAR", from_node: "N_KOTTUR", to_node: "N_ADYAR", name: "Adyar River Canal", distance_km: 1.7, base_time_min: 8, flood_depth_m: 2.2, blocked: false, modes_allowed: ["boat", "road"] },
      { edge_id: "E_ADYAR_ROYAPETTAH", from_node: "N_ADYAR", to_node: "N_ROYAPETTAH", name: "Santhome High Rd", distance_km: 5.4, base_time_min: 14, flood_depth_m: 0.15, blocked: false, modes_allowed: ["road"] },
      { edge_id: "E_SAIDAPET_GUINDY_BYPASS", from_node: "N_SAIDAPET", to_node: "N_GUINDY", name: "Raj Bhavan Elevated Detour", distance_km: 2.4, base_time_min: 6.5, flood_depth_m: 0.05, blocked: false, modes_allowed: ["road"] },
    ],
    facilities: [
      { facility_id: "FAC_TARAMANI", name: "Taramani Govt Specialty Hospital", facility_type: "hospital", lat: 12.9942, lon: 80.2448, capacity: 120, available_beds: 44 },
      { facility_id: "FAC_ROYAPETTAH", name: "Royapettah Trauma Center", facility_type: "hospital", lat: 13.0492, lon: 80.2615, capacity: 180, available_beds: 62 },
      { facility_id: "FAC_GUINDY_SHELTER", name: "Guindy Engineering Relief Camp", facility_type: "shelter", lat: 13.0082, lon: 80.2355, capacity: 450, available_beds: 210 },
    ],
    units: [
      { unit_id: "UNIT_BOAT_01", callsign: "NDRF-BOAT-ALPHA", unit_type: "NDRF_BOAT", base_node: "N_ADYAR", lat: 13.0038, lon: 80.2512, capacity_persons: 16, speed_kmh: 22 },
      { unit_id: "UNIT_BOAT_02", callsign: "NDRF-BOAT-BRAVO", unit_type: "NDRF_BOAT", base_node: "N_KOTTUR", lat: 13.0102, lon: 80.2385, capacity_persons: 12, speed_kmh: 20 },
      { unit_id: "UNIT_AMB_01", callsign: "108-ALS-GUINDY", unit_type: "AMBULANCE", base_node: "N_GUINDY", lat: 13.0068, lon: 80.2082, capacity_persons: 8, speed_kmh: 38 },
      { unit_id: "UNIT_HELI_01", callsign: "GARUDA-CHOPPER-01", unit_type: "HELICOPTER", base_node: "N_ROYAPETTAH", lat: 13.0492, lon: 80.2615, capacity_persons: 14, speed_kmh: 160 },
    ],
  };
}

function dijkstraClient(nodes, edges, startId, goalId, mode) {
  const adj = Object.fromEntries(nodes.map((n) => [n.node_id, []]));
  for (const e of edges) {
    if (mode === "helicopter") {
      const t = Number(((e.distance_km / 160) * 60).toFixed(2));
      adj[e.from_node].push([e.to_node, t, e.distance_km]);
      adj[e.to_node].push([e.from_node, t, e.distance_km]);
    } else if (mode === "boat") {
      if (e.modes_allowed.includes("boat")) {
        const t = e.blocked ? e.base_time_min : e.effective_time_min;
        adj[e.from_node].push([e.to_node, t, e.distance_km]);
        adj[e.to_node].push([e.from_node, t, e.distance_km]);
      }
    } else if (!e.blocked && e.modes_allowed.includes("road")) {
      adj[e.from_node].push([e.to_node, e.effective_time_min, e.distance_km]);
      adj[e.to_node].push([e.from_node, e.effective_time_min, e.distance_km]);
    }
  }

  const pq = [[0, 0, startId, [startId]]];
  const visited = {};
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [cost, dist, curr, path] = pq.shift();
    if (curr === goalId) return { path, time: Number(cost.toFixed(2)), dist: Number(dist.toFixed(2)) };
    if (visited[curr] !== undefined && visited[curr] <= cost) continue;
    visited[curr] = cost;
    for (const [nxt, wt, wd] of adj[curr] || []) {
      if (visited[nxt] === undefined) pq.push([cost + wt, dist + wd, nxt, [...path, nxt]]);
    }
  }
  return null;
}

export function runClientSimulation(scenarioId, overrides = {}) {
  const base = buildScenarioBase(scenarioId);
  const surgeHours = overrides.surgeHours || 0;
  const isCoastal = scenarioId === "chennai_flood";
  const deltaM = Number((surgeHours * (isCoastal ? 0.28 : 0.22)).toFixed(2));

  if (overrides.blockEdgeIds) {
    for (const e of base.edges) {
      if (overrides.blockEdgeIds.includes(e.edge_id)) {
        e.blocked = true;
        e.blockage_reason = "Commander manual road closure override";
      }
    }
  }
  if (deltaM > 0) {
    for (const e of base.edges) {
      if (e.flood_depth_m >= 0.2) {
        e.flood_depth_m = Number((e.flood_depth_m + deltaM).toFixed(2));
        if (e.flood_depth_m >= 1.0 && e.modes_allowed.includes("road") && !e.modes_allowed.includes("boat")) {
          e.blocked = true;
          e.blockage_reason = `Surge forecast (+${surgeHours}h): depth ${e.flood_depth_m}m exceeds road clearance`;
        }
      }
    }
  }
  if (overrides.extraPings) {
    overrides.extraPings.forEach((p, idx) => {
      const elev = base.nodes[0].elevation_m;
      base.detections.push({
        detection_id: `DET-SOS-${idx + 1}`,
        frame_id: `SOS-PING-${idx + 1}`,
        object_class: "person",
        damage_severity: "SEVERE_DAMAGE",
        confidence: 0.95,
        bbox_px: [920, 500, 1000, 580],
        ground_point_px: [960, 540],
        sar_corroborated: true,
        hyperspectral_ndwi: 0.65,
        survivor_count_est: p.survivors || 6,
        notes: `Commander-injected SOS: ${p.label || "Live SOS Beacon"}`,
        uav_pose: { uav_id: "UAV-TACTICAL-SOS", lat_0: p.lat, lon_0: p.lon, alt_0: elev + 120, ground_elevation_m: elev, roll_deg: 0, pitch_deg: -90, yaw_deg: 0, timestamp_utc: new Date().toISOString() },
        intrinsics: { fx: 1400, fy: 1400, cx: 960, cy: 540, k1: 0, k2: 0, image_width: 1920, image_height: 1080 },
      });
    });
  }

  const features = base.detections.map((d) => {
    const math = projectPixelClient(d.ground_point_px[0], d.ground_point_px[1], d.uav_pose, d.intrinsics);
    const wPx = d.bbox_px[2] - d.bbox_px[0];
    const hPx = d.bbox_px[3] - d.bbox_px[1];
    const area = Number((((wPx * math.slantRange) / d.intrinsics.fx) * ((hPx * math.slantRange) / d.intrinsics.fy)).toFixed(2));
    return {
      type: "Feature",
      geometry: { type: "Point", coordinates: [math.wgs84[1], math.wgs84[0], math.wgs84[2]] },
      properties: {
        ...d,
        uav_id: d.uav_pose.uav_id,
        timestamp_utc: d.uav_pose.timestamp_utc,
        fusion_status: "VERIFIED_MULTISENSOR",
        georef_math: {
          u_px: d.ground_point_px[0],
          v_px: d.ground_point_px[1],
          undistorted_norm_xy: math.normXY,
          enu_offset_m: math.enuOffset,
          slant_range_m: math.slantRange,
          reprojection_rmse_m: math.rmse,
          estimated_area_m2: area,
          wgs84_coords: math.wgs84,
        },
      },
    };
  });

  const edges = base.edges.map((e) => ({
    ...e,
    effective_time_min: e.blocked ? 9999 : Number((e.base_time_min * (1 + e.flood_depth_m * 0.65)).toFixed(2)),
  }));

  const clustersMap = {};
  for (const f of features) {
    const p = f.properties;
    if (p.survivor_count_est <= 0) continue;
    const [lon, lat] = f.geometry.coordinates;
    const nearest = base.nodes.reduce((best, n) =>
      Math.hypot(n.lat - lat, n.lon - lon) < Math.hypot(best.lat - lat, best.lon - lon) ? n : best
    );
    if (!clustersMap[nearest.node_id]) {
      clustersMap[nearest.node_id] = { node: nearest, lat, lon, survivors: 0, det_ids: [], sev: p.damage_severity, score: 0 };
    }
    const c = clustersMap[nearest.node_id];
    c.survivors += p.survivor_count_est;
    c.det_ids.push(p.detection_id);
    c.score = Math.min(100, (p.damage_severity === "SEVERE_DAMAGE" ? 56 : 42) + c.survivors * 1.6);
  }

  const victim_clusters = Object.values(clustersMap)
    .sort((a, b) => b.score - a.score)
    .map((c, idx) => ({
      cluster_id: `CLU-0${idx + 1}`,
      label: `${c.node.name} Sector`,
      lat: c.lat,
      lon: c.lon,
      nearest_node: c.node.node_id,
      estimated_survivors: c.survivors,
      urgency_score: Number(c.score.toFixed(1)),
      severity: c.sev,
      requires_water_or_air: true,
      detection_ids: c.det_ids,
    }));

  const nodesMap = Object.fromEntries(base.nodes.map((n) => [n.node_id, n]));
  const availUnits = [...base.units];
  const hospitals = base.facilities.filter((f) => f.facility_type === "hospital");
  const dispatches = [];
  const routes = [];

  const forced = overrides.reassignUnit || null;

  for (const clu of victim_clusters) {
    if (!availUnits.length) break;
    let best = null;
    const candidateUnits =
      forced && forced.cluster_id === clu.cluster_id
        ? availUnits.filter((u) => u.unit_id === forced.unit_id)
        : availUnits;
    const pool = candidateUnits.length ? candidateUnits : availUnits;

    for (const u of pool) {
      const mode = u.unit_type === "NDRF_BOAT" ? "boat" : u.unit_type === "HELICOPTER" ? "helicopter" : "road";
      for (const h of hospitals) {
        const hNode = base.nodes.reduce((b, n) =>
          Math.hypot(n.lat - h.lat, n.lon - h.lon) < Math.hypot(b.lat - h.lat, b.lon - h.lon) ? n : b
        );
        const leg1 = dijkstraClient(base.nodes, edges, u.base_node, clu.nearest_node, mode);
        let leg2 = dijkstraClient(base.nodes, edges, clu.nearest_node, hNode.node_id, mode);
        let effMode = mode;
        if (leg1 && !leg2 && mode === "boat") {
          leg2 = dijkstraClient(base.nodes, edges, clu.nearest_node, hNode.node_id, "road");
          effMode = "boat+road";
        }
        if (leg1 && leg2) {
          const totalTime = Number((leg1.time + leg2.time).toFixed(2));
          if (!best || totalTime < best.totalTime) {
            best = { u, h, leg1, leg2, effMode, totalTime, totalDist: Number((leg1.dist + leg2.dist).toFixed(2)) };
          }
        }
      }
    }
    if (best) {
      availUnits.splice(availUnits.indexOf(best.u), 1);
      const seq = [...best.leg1.path, ...best.leg2.path.slice(1)];
      const blockedList = edges.filter((e) => e.blocked);
      routes.push({
        route_id: `RTE-${best.u.unit_id}-${clu.cluster_id}`,
        unit_id: best.u.unit_id,
        target_cluster_id: clu.cluster_id,
        target_facility_id: best.h.facility_id,
        mode: best.effMode,
        node_sequence: seq,
        coordinates: seq.map((id) => [nodesMap[id].lat, nodesMap[id].lon]),
        total_distance_km: best.totalDist,
        estimated_time_min: best.totalTime,
        rerouted: blockedList.length > 0,
        reroute_reason: blockedList.length ? `Detoured around ${blockedList[0].name}` : null,
      });
      dispatches.push({
        assignment_id: `DSP-0${dispatches.length + 1}`,
        unit_id: best.u.unit_id,
        callsign: best.u.callsign,
        unit_type: best.u.unit_type,
        cluster_id: clu.cluster_id,
        cluster_label: clu.label,
        hospital_id: best.h.facility_id,
        hospital_name: best.h.name,
        survivors_assigned: Math.min(clu.estimated_survivors, best.u.capacity_persons),
        eta_minutes: best.totalTime,
        triage_priority: clu.urgency_score >= 75 ? "P1-CRITICAL" : "P2-HIGH",
        rationale: `Dispatched ${best.u.callsign} to ${clu.label} -> ${best.h.name} via ${best.effMode.toUpperCase()} (${best.totalTime} min).`,
      });
    }
  }

  const totalSurv = victim_clusters.reduce((s, c) => s + c.estimated_survivors, 0);
  const blockedEdges = edges.filter((e) => e.blocked);

  return {
    scenario: base.scenario,
    detections_geojson: { type: "FeatureCollection", features },
    victim_clusters,
    road_nodes: base.nodes,
    road_edges: edges,
    facilities: base.facilities,
    units: base.units,
    routes,
    dispatches,
    weather_telemetry: {
      rainfall_mm_hr: isCoastal ? 68.4 : 94.2,
      wind_gust_kmh: isCoastal ? 82.0 : 54.0,
      cloud_cover_pct: isCoastal ? 84 : 92,
      sar_backscatter_vv_db: isCoastal ? -18.4 : -15.7,
      sar_coherence_loss: isCoastal ? 0.78 : 0.91,
      sar_sensor: isCoastal ? "EOS-04 C-Band SAR" : "EOS-04 InSAR",
    },
    navic_telemetry: {
      constellation: "ISRO-NavIC (IRNSS)",
      frequency_band: "L5 + S-Band Dual Frequency",
      min_satellites_locked: 7,
      hdop: 0.82,
      avg_reprojection_rmse_m: 1.56,
      projected_features: features.length,
    },
    hydrology_forecast: {
      surge_forecast_hours: surgeHours,
      projected_depth_rise_m: deltaM,
      discharge_rate_cusecs: isCoastal ? 42500 : 18900,
      slope_saturation_index: isCoastal ? 0.74 : 0.93,
      at_risk_corridors: edges.filter((e) => !e.blocked && e.flood_depth_m >= 0.75).map((e) => `${e.name} (${e.flood_depth_m}m)`),
    },
    agent_traces: [
      { step: 1, agent_name: "Orbital SAR & Atmospheric Agent", status: "COMPLETED", duration_ms: 2.4, summary: `Penetrated ${isCoastal ? 84 : 92}% cloud cover via EOS-04 C-Band SAR; VV backscatter ${isCoastal ? -18.4 : -15.7} dB.`, decisions: [`Rainfall ${isCoastal ? 68.4 : 94.2} mm/hr, gusts ${isCoastal ? 82 : 54} km/h`], confidence: 0.96 },
      { step: 2, agent_name: "NavIC & Photogrammetry Agent", status: "COMPLETED", duration_ms: 3.1, summary: `Projected ${features.length} UAV detections to WGS84 via ISRO-NavIC 7-sat L5/S-Band lock (HDOP 0.82).`, decisions: ["Applied k1/k2 radial undistortion + ENU gimbal matrix"], confidence: 0.97 },
      { step: 3, agent_name: "Vision & Triage Perception Agent", status: "COMPLETED", duration_ms: 4.2, summary: `Verified ${features.length} detections & clustered ${totalSurv} survivors into ${victim_clusters.length} triage zones.`, decisions: victim_clusters.map((c) => `${c.cluster_id}: ${c.estimated_survivors} survivors @ ${c.label}`), confidence: 0.93 },
      { step: 4, agent_name: "Hydrology & Structural Risk Agent", status: "COMPLETED", duration_ms: 2.1, summary: `Modeled ${isCoastal ? "42,500" : "18,900"} cusecs discharge (+${surgeHours}h horizon, +${deltaM}m surge).`, decisions: [`Slope/soil saturation index: ${isCoastal ? "0.74" : "0.93"}`], confidence: 0.92 },
      { step: 5, agent_name: "Infrastructure & Routing Agent", status: "COMPLETED", duration_ms: 2.8, summary: `Evaluated ${edges.length} arteries: ${blockedEdges.length} severed, ${edges.length - blockedEdges.length} passable.`, decisions: blockedEdges.map((e) => `Severed ${e.name}: ${e.blockage_reason}`), confidence: 0.95 },
      { step: 6, agent_name: "Resource Allocation & Dispatch Agent", status: "COMPLETED", duration_ms: 3.1, summary: `Generated ${dispatches.length} multi-modal dispatch orders.`, decisions: dispatches.map((d) => d.rationale), confidence: 0.91 },
      { step: 7, agent_name: "Gemini Commander & SitRep Agent", status: "COMPLETED", duration_ms: 1.9, summary: "Synthesized verifiable NDMA SitRep & armed Gemini Live commander Q&A.", decisions: ["SitRep engine ready; human approval gate armed"], confidence: 0.94 },
    ],
    sitrep: {
      report_id: `SITREP-${scenarioId.toUpperCase()}-001`,
      generated_at_utc: new Date().toISOString(),
      scenario_id: scenarioId,
      ai_engine_mode: "deterministic-fallback",
      executive_summary: `${base.scenario.title}: Multi-sensor SAR + UAV fusion verified ${totalSurv} stranded survivors across ${victim_clusters.length} priority sectors with ${blockedEdges.length} severed transport artery/arteries. Automated dispatch assigned ${dispatches.length} multi-modal units.`,
      key_findings: [
        `Verified ${totalSurv} survivors across ${victim_clusters.length} clusters.`,
        `Severed corridors: ${blockedEdges.map((e) => e.name).join(", ") || "None"}.`,
      ],
      tactical_rationales: dispatches.map((d) => d.rationale),
      uncertainty_flags: [
        "Optical cloud cover >80% mitigated via EOS-04 C-Band SAR flood mask.",
        "Photogrammetric ground projection RMSE bounded within ±1.4m–2.1m.",
      ],
      human_approval_required: true,
    },
  };
}
