/**
 * API client for RAKSHAK FastAPI backend with deterministic fallback support.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function postJson(path, payload) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}`);
  }
  return res.json();
}

export function runMissionApi(scenarioId, surgeHours = 0) {
  return postJson("/api/mission/run", {
    scenario_id: scenarioId,
    use_gemini: true,
    surge_hours: surgeHours,
  });
}

export function simulateOverrideApi(payload) {
  return postJson("/api/mission/simulate-override", {
    ...payload,
    use_gemini: true,
  });
}

export function askAgentApi(scenarioId, question, history = []) {
  return postJson("/api/agent/ask", {
    scenario_id: scenarioId,
    question,
    history,
  });
}
