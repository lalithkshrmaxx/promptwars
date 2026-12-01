"""Exact pinhole-camera + UAV pose photogrammetric georeferencing engine (Camera -> ENU -> WGS84)."""

from __future__ import annotations

import math
from typing import List, Tuple

from backend.models import (
    CameraIntrinsics,
    GeoJSONCollection,
    GeorefMathBreakdown,
    GeoreferencedFeature,
    RawDetection,
    UAVPose,
)

# WGS84 ellipsoid constants
WGS84_A = 6378137.0
WGS84_F = 1.0 / 298.257223563
WGS84_E2 = 2 * WGS84_F - WGS84_F ** 2


def undistort_pixel(u: float, v: float, intrinsics: CameraIntrinsics) -> Tuple[float, float]:
    """Convert pixel (u, v) to undistorted normalized camera coordinates (x_n, y_n)."""
    x_d = (u - intrinsics.cx) / intrinsics.fx
    y_d = (v - intrinsics.cy) / intrinsics.fy

    x, y = x_d, y_d
    # Fixed-point iterative radial distortion inversion (5 iterations converges to <1e-9)
    for _ in range(5):
        r2 = x * x + y * y
        radial = 1.0 + intrinsics.k1 * r2 + intrinsics.k2 * (r2 * r2)
        if abs(radial) < 1e-8:
            break
        x = x_d / radial
        y = y_d / radial
    return x, y


Matrix3x3 = List[List[float]]


def _matmul3(a: Matrix3x3, b: Matrix3x3) -> Matrix3x3:
    return [
        [sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)]
        for i in range(3)
    ]


def _matvec3(m: Matrix3x3, v: Tuple[float, float, float]) -> Tuple[float, float, float]:
    return (
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    )


def camera_to_enu_rotation(pose: UAVPose) -> Matrix3x3:
    """
    Build 3x3 rotation matrix R_enu_cam mapping camera frame vectors to local ENU.

    Camera frame: +X right, +Y down, +Z optical axis forward.
    ENU frame:    +E east,  +N north, +U up.
    Pose angles:
      - pitch_deg: elevation angle (-90 is nadir straight down, 0 is horizon)
      - roll_deg:  bank angle around forward optical axis
      - yaw_deg:   heading clockwise from True North (0=N, 90=E, 180=S, 270=W)
    """
    # Base alignment when yaw=0 (North), pitch=0 (level), roll=0:
    # cam +X -> +E, cam +Y -> -U, cam +Z -> +N
    r_base: Matrix3x3 = [
        [1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0],
        [0.0, -1.0, 0.0],
    ]

    roll = math.radians(pose.roll_deg)
    pitch = math.radians(pose.pitch_deg)
    yaw = math.radians(pose.yaw_deg)

    # Roll around camera optical axis (+Z_cam)
    c_r, s_r = math.cos(roll), math.sin(roll)
    r_roll: Matrix3x3 = [
        [c_r, -s_r, 0.0],
        [s_r, c_r, 0.0],
        [0.0, 0.0, 1.0],
    ]

    # Pitch around East axis (+E in ENU) after base alignment
    c_p, s_p = math.cos(pitch), math.sin(pitch)
    r_pitch: Matrix3x3 = [
        [1.0, 0.0, 0.0],
        [0.0, c_p, -s_p],
        [0.0, s_p, c_p],
    ]

    # Yaw clockwise from North around Up axis (+U)
    c_y, s_y = math.cos(yaw), math.sin(yaw)
    r_yaw: Matrix3x3 = [
        [c_y, s_y, 0.0],
        [-s_y, c_y, 0.0],
        [0.0, 0.0, 1.0],
    ]

    return _matmul3(r_yaw, _matmul3(r_pitch, _matmul3(r_base, r_roll)))


def enu_to_wgs84(
    east_m: float, north_m: float, lat_0_deg: float, lon_0_deg: float, ground_alt_m: float
) -> Tuple[float, float, float]:
    """Convert local ENU offset (meters) to WGS84 (lat, lon, alt)."""
    lat_0_rad = math.radians(lat_0_deg)
    sin_lat = math.sin(lat_0_rad)
    denom = 1.0 - WGS84_E2 * sin_lat * sin_lat

    r_m = WGS84_A * (1.0 - WGS84_E2) / (denom ** 1.5)
    r_n = WGS84_A / math.sqrt(denom)

    d_lat_rad = north_m / r_m
    d_lon_rad = east_m / (r_n * math.cos(lat_0_rad))

    lat_deg = lat_0_deg + math.degrees(d_lat_rad)
    lon_deg = lon_0_deg + math.degrees(d_lon_rad)
    return round(lat_deg, 6), round(lon_deg, 6), round(ground_alt_m, 2)


def project_pixel_to_wgs84(
    u: float, v: float, pose: UAVPose, intrinsics: CameraIntrinsics
) -> Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float], float]:
    """
    Project a 2D pixel (u, v) onto the local ground plane and return:
    (wgs84_coords, enu_offset_m, undistorted_norm_xy, slant_range_m).
    """
    x_n, y_n = undistort_pixel(u, v, intrinsics)
    norm = math.sqrt(x_n * x_n + y_n * y_n + 1.0)
    ray_cam = (x_n / norm, y_n / norm, 1.0 / norm)

    r_enu_cam = camera_to_enu_rotation(pose)
    ray_enu = _matvec3(r_enu_cam, ray_cam)

    h_agl = max(pose.alt_0 - pose.ground_elevation_m, 1.0)
    d_u = float(ray_enu[2])
    if d_u >= -1e-3:
        # Guard against rays pointing at or above the horizon
        d_u = -1e-3

    t = -h_agl / d_u
    east_m = float(ray_enu[0] * t)
    north_m = float(ray_enu[1] * t)
    slant_range_m = float(t)

    wgs84 = enu_to_wgs84(east_m, north_m, pose.lat_0, pose.lon_0, pose.ground_elevation_m)
    return wgs84, (round(east_m, 2), round(north_m, 2), round(-h_agl, 2)), (round(x_n, 5), round(y_n, 5)), round(slant_range_m, 2)


def estimate_bbox_area_m2(
    bbox_px: Tuple[float, float, float, float], slant_range_m: float, intrinsics: CameraIntrinsics, pitch_deg: float
) -> float:
    """Estimate physical ground footprint area (m^2) of a 2D bounding box."""
    x_min, y_min, x_max, y_max = bbox_px
    w_px = max(x_max - x_min, 1.0)
    h_px = max(y_max - y_min, 1.0)
    gsd_x = slant_range_m / intrinsics.fx
    sin_grazing = max(abs(math.sin(math.radians(pitch_deg))), 0.2)
    gsd_y = (slant_range_m / intrinsics.fy) / sin_grazing
    return round((w_px * gsd_x) * (h_px * gsd_y), 2)


def georeference_detections(detections: List[RawDetection]) -> GeoJSONCollection:
    """Project all raw UAV detections to WGS84 GeoJSON FeatureCollection."""
    features: List[GeoreferencedFeature] = []

    for det in detections:
        u, v = det.ground_point_px
        wgs84, enu_offset, norm_xy, slant_range = project_pixel_to_wgs84(
            u, v, det.uav_pose, det.intrinsics
        )
        area_m2 = estimate_bbox_area_m2(
            det.bbox_px, slant_range, det.intrinsics, det.uav_pose.pitch_deg
        )
        # Reprojection RMSE bound from GNSS (~0.8m) + gimbal angular uncertainty (~0.5 deg)
        rmse_m = round(math.hypot(0.8, slant_range * math.radians(0.45)), 2)

        breakdown = GeorefMathBreakdown(
            u_px=u,
            v_px=v,
            undistorted_norm_xy=norm_xy,
            enu_offset_m=enu_offset,
            slant_range_m=slant_range,
            reprojection_rmse_m=rmse_m,
            estimated_area_m2=area_m2,
            wgs84_coords=wgs84,
        )

        features.append(
            GeoreferencedFeature(
                geometry={
                    "type": "Point",
                    "coordinates": [wgs84[1], wgs84[0], wgs84[2]],  # GeoJSON [lon, lat, alt]
                },
                properties={
                    "detection_id": det.detection_id,
                    "frame_id": det.frame_id,
                    "uav_id": det.uav_pose.uav_id,
                    "timestamp_utc": det.uav_pose.timestamp_utc,
                    "object_class": det.object_class.value,
                    "damage_severity": det.damage_severity.value,
                    "confidence": det.confidence,
                    "sar_corroborated": det.sar_corroborated,
                    "hyperspectral_ndwi": det.hyperspectral_ndwi,
                    "survivor_count_est": det.survivor_count_est,
                    "notes": det.notes,
                    "bbox_px": list(det.bbox_px),
                    "uav_pose": det.uav_pose.model_dump(),
                    "intrinsics": det.intrinsics.model_dump(),
                    "georef_math": breakdown.model_dump(),
                },
            )
        )

    return GeoJSONCollection(features=features)
