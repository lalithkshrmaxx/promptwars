"""Pydantic schemas for multimodal disaster data, photogrammetry, and agentic dispatch."""

from __future__ import annotations

from enum import Enum
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel, Field


class DamageSeverity(str, Enum):
    INTACT = "INTACT"
    MODERATE_DAMAGE = "MODERATE_DAMAGE"
    SEVERE_DAMAGE = "SEVERE_DAMAGE"
    SUBMERGED = "SUBMERGED"


class ObjectClass(str, Enum):
    PERSON = "person"
    VEHICLE = "vehicle"
    BUILDING = "building"
    AFFECTED_AREA = "affected_area"


class UnitType(str, Enum):
    NDRF_BOAT = "NDRF_BOAT"
    AMBULANCE = "AMBULANCE"
    MEDICAL_TEAM = "MEDICAL_TEAM"
    HELICOPTER = "HELICOPTER"
    EXCAVATOR = "EXCAVATOR"


class CameraIntrinsics(BaseModel):
    fx: float = Field(..., description="Focal length X in pixels")
    fy: float = Field(..., description="Focal length Y in pixels")
    cx: float = Field(..., description="Principal point X in pixels")
    cy: float = Field(..., description="Principal point Y in pixels")
    k1: float = Field(0.0, description="Radial distortion coefficient k1")
    k2: float = Field(0.0, description="Radial distortion coefficient k2")
    image_width: int = 1920
    image_height: int = 1080


class UAVPose(BaseModel):
    uav_id: str
    lat_0: float = Field(..., description="UAV ISRO NavIC (IRNSS) latitude (deg)")
    lon_0: float = Field(..., description="UAV ISRO NavIC (IRNSS) longitude (deg)")
    alt_0: float = Field(..., description="UAV ISRO NavIC altitude MSL (meters)")
    ground_elevation_m: float = Field(..., description="Local terrain elevation MSL (meters)")
    roll_deg: float = Field(..., description="Gimbal/body roll angle (deg)")
    pitch_deg: float = Field(..., description="Gimbal/body pitch angle from nadir/horizontal (deg)")
    yaw_deg: float = Field(..., description="Heading yaw clockwise from North (deg)")
    timestamp_utc: str
    navic_constellation: str = Field("ISRO-NavIC (IRNSS)", description="Positioning constellation")
    navic_band: str = Field("L5 + S-Band", description="Dual-frequency NavIC signal band")
    navic_satellites_locked: int = Field(7, ge=0, le=11, description="Number of locked NavIC satellites")


class RawDetection(BaseModel):
    detection_id: str
    frame_id: str
    object_class: ObjectClass
    damage_severity: DamageSeverity
    confidence: float = Field(..., ge=0.0, le=1.0)
    bbox_px: Tuple[float, float, float, float] = Field(
        ..., description="[x_min, y_min, x_max, y_max] in pixels"
    )
    ground_point_px: Tuple[float, float] = Field(
        ..., description="(u, v) ground-contact or center pixel coordinate"
    )
    sar_corroborated: bool = False
    hyperspectral_ndwi: float = Field(0.0, description="Normalized Difference Water Index [-1, 1]")
    survivor_count_est: int = 0
    notes: str = ""
    uav_pose: UAVPose
    intrinsics: CameraIntrinsics


class GeorefMathBreakdown(BaseModel):
    u_px: float
    v_px: float
    undistorted_norm_xy: Tuple[float, float]
    enu_offset_m: Tuple[float, float, float]
    slant_range_m: float
    reprojection_rmse_m: float
    estimated_area_m2: float
    wgs84_coords: Tuple[float, float, float]


class GeoreferencedFeature(BaseModel):
    type: str = "Feature"
    geometry: Dict[str, Any]
    properties: Dict[str, Any]


class GeoJSONCollection(BaseModel):
    type: str = "FeatureCollection"
    features: List[GeoreferencedFeature]


class RoadNode(BaseModel):
    node_id: str
    name: str
    lat: float
    lon: float
    elevation_m: float = 10.0


class RoadEdge(BaseModel):
    edge_id: str
    from_node: str
    to_node: str
    name: str
    distance_km: float
    base_time_min: float
    road_type: str = "arterial"
    flood_depth_m: float = 0.0
    blocked: bool = False
    blockage_reason: Optional[str] = None
    effective_time_min: float = 0.0
    modes_allowed: List[str] = Field(default_factory=lambda: ["road"])


class CriticalFacility(BaseModel):
    facility_id: str
    name: str
    facility_type: str  # hospital | shelter | helipad
    lat: float
    lon: float
    capacity: int
    available_beds: int = 0
    operational: bool = True


class ResponseUnit(BaseModel):
    unit_id: str
    callsign: str
    unit_type: UnitType
    base_node: str
    lat: float
    lon: float
    capacity_persons: int
    speed_kmh: float
    status: str = "AVAILABLE"


class SensorLayerMeta(BaseModel):
    layer_id: str
    name: str
    sensor_type: str  # OPTICAL | SAR | HYPERSPECTRAL | UAV
    acquisition_time: str
    resolution_m: float
    cloud_cover_pct: float
    summary: str
    geojson_polygons: List[Dict[str, Any]] = Field(default_factory=list)


class ScenarioSummary(BaseModel):
    scenario_id: str
    title: str
    region: str
    disaster_type: str
    center_lat: float
    center_lon: float
    zoom: int
    summary: str
    sensor_layers: List[SensorLayerMeta]


class VictimCluster(BaseModel):
    cluster_id: str
    label: str
    lat: float
    lon: float
    nearest_node: str
    estimated_survivors: int
    urgency_score: float
    severity: DamageSeverity
    requires_water_or_air: bool
    detection_ids: List[str]


class RescueRoute(BaseModel):
    route_id: str
    unit_id: str
    target_cluster_id: str
    target_facility_id: str
    mode: str
    node_sequence: List[str]
    coordinates: List[List[float]]  # [[lat, lon], ...]
    total_distance_km: float
    estimated_time_min: float
    rerouted: bool = False
    reroute_reason: Optional[str] = None


class DispatchAssignment(BaseModel):
    assignment_id: str
    unit_id: str
    callsign: str
    unit_type: UnitType
    cluster_id: str
    cluster_label: str
    hospital_id: str
    hospital_name: str
    survivors_assigned: int
    eta_minutes: float
    triage_priority: str
    rationale: str


class AgentTraceEntry(BaseModel):
    step: int
    agent_name: str
    status: str
    duration_ms: float
    summary: str
    decisions: List[str]
    confidence: float


class SitRep(BaseModel):
    report_id: str
    generated_at_utc: str
    scenario_id: str
    ai_engine_mode: str  # "gemini-live" | "deterministic-fallback"
    executive_summary: str
    key_findings: List[str]
    tactical_rationales: List[str]
    uncertainty_flags: List[str]
    human_approval_required: bool = True


class MissionRunRequest(BaseModel):
    scenario_id: str = "chennai_flood"
    use_gemini: bool = True
    surge_hours: int = Field(0, ge=0, le=24)


class SimulationOverrideRequest(BaseModel):
    scenario_id: str
    block_edge_id: Optional[str] = None
    unblock_edge_id: Optional[str] = None
    surge_hours: Optional[int] = Field(None, ge=0, le=24)
    add_survivor_ping: Optional[Dict[str, Any]] = None  # {lat, lon, survivors, label}
    reassign_unit: Optional[Dict[str, str]] = None  # {unit_id, cluster_id}
    use_gemini: bool = True


class MissionResponse(BaseModel):
    scenario: ScenarioSummary
    detections_geojson: GeoJSONCollection
    victim_clusters: List[VictimCluster]
    road_nodes: List[RoadNode]
    road_edges: List[RoadEdge]
    facilities: List[CriticalFacility]
    units: List[ResponseUnit]
    routes: List[RescueRoute]
    dispatches: List[DispatchAssignment]
    agent_traces: List[AgentTraceEntry]
    sitrep: SitRep
    weather_telemetry: Dict[str, Any] = Field(default_factory=dict)
    navic_telemetry: Dict[str, Any] = Field(default_factory=dict)
    hydrology_forecast: Dict[str, Any] = Field(default_factory=dict)


class AgentAskRequest(BaseModel):
    scenario_id: str = "chennai_flood"
    question: str = Field(..., min_length=1, max_length=1000)
    history: List[Dict[str, str]] = Field(default_factory=list)


class AgentAskResponse(BaseModel):
    answer: str
    ai_engine_mode: str
    scenario_id: str
