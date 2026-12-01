"""Shared geospatial and sanitization utilities for RAKSHAK backend agents."""

from __future__ import annotations

import math
from typing import Iterable

from backend.models import RoadNode


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 coordinates."""
    earth_radius_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * earth_radius_km * math.asin(math.sqrt(a))


def nearest_node(lat: float, lon: float, nodes: Iterable[RoadNode]) -> RoadNode:
    """Return the closest road network node to the given WGS84 latitude/longitude."""
    node_list = list(nodes)
    if not node_list:
        raise ValueError("Cannot locate nearest node from an empty node list.")
    return min(node_list, key=lambda n: haversine_km(lat, lon, n.lat, n.lon))
