"""Multimodal, multisource & multi-temporal disaster data ingestion loader."""

from __future__ import annotations

import copy
from typing import Dict, List

from backend.models import ScenarioSummary
from backend.scenarios.chennai_flood import get_chennai_scenario
from backend.scenarios.hill_landslide import get_hill_landslide_scenario


_SCENARIO_BUILDERS = {
    "chennai_flood": get_chennai_scenario,
    "hill_landslide": get_hill_landslide_scenario,
}


def list_scenarios() -> List[ScenarioSummary]:
    """Return summaries and sensor layer metadata for all available scenarios."""
    return [builder()["summary"] for builder in _SCENARIO_BUILDERS.values()]


def load_scenario(scenario_id: str) -> Dict:
    """Load a fresh deep-copied scenario payload by ID."""
    if scenario_id not in _SCENARIO_BUILDERS:
        raise KeyError(f"Unknown scenario_id '{scenario_id}'. Available: {list(_SCENARIO_BUILDERS.keys())}")
    return copy.deepcopy(_SCENARIO_BUILDERS[scenario_id]())
