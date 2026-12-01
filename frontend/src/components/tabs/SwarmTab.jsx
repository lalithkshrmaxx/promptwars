import React from "react";
import { Activity, RefreshCw } from "lucide-react";

/**
 * 7-Agent Swarm tab displaying live reasoning traces, confidence scores, and replay controls.
 */
export default function SwarmTab({ mission, swarmAnimStep, onReplaySwarm, darkMode }) {
  const cardCls = darkMode
    ? "border-white/15 bg-[#18202C] text-[#F1F5F9]"
    : "border-[#14181F]/15 bg-white text-[#14181F]";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Activity className="h-4 w-4 text-[#C24D08]" aria-hidden="true" />
          <span>Multi-Agent Pipeline ({mission?.agent_traces?.length || 7} Agents)</span>
        </div>
        <button
          type="button"
          onClick={onReplaySwarm}
          className="flex items-center gap-1 rounded-md bg-[#C24D08] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0F5298]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Replay Swarm
        </button>
      </div>

      <div className={`rounded-lg border p-4 ${cardCls}`}>
        <div className="mb-1 flex items-center justify-between">
          <span className={`text-xs font-semibold ${darkMode ? "text-[#FB923C]" : "text-[#B84505]"}`}>
            Gemini SitRep Summary
          </span>
          <span className="font-mono text-[10px] opacity-75">{mission?.sitrep?.ai_engine_mode}</span>
        </div>
        <p className="text-xs leading-relaxed opacity-90">{mission?.sitrep?.executive_summary}</p>
      </div>

      <ol className="space-y-2.5">
        {(mission?.agent_traces || []).map((t) => {
          const activeNow = t.step <= swarmAnimStep;
          return (
            <li
              key={t.step}
              className={`rounded-lg border p-3.5 transition ${
                activeNow
                  ? darkMode
                    ? "border-[#E86A17]/40 bg-[#18202C]"
                    : "border-[#C24D08]/35 bg-white"
                  : "opacity-40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold">
                  <span className={darkMode ? "text-[#FB923C]" : "text-[#B84505]"}>0{t.step}</span> ·{" "}
                  {t.agent_name}
                </h3>
                <span className="font-mono text-[10px] opacity-75">
                  {Math.round((t.confidence || 0.9) * 100)}% conf · {t.duration_ms}ms
                </span>
              </div>
              <p className="mt-1 text-xs opacity-90">{t.summary}</p>
              <ul className="mt-2 space-y-1 text-[11px] opacity-80">
                {t.decisions.slice(0, 3).map((d, i) => (
                  <li key={i}>› {d}</li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
