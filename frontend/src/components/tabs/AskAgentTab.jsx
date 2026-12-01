import React from "react";
import { Bot, Send } from "lucide-react";

const STARTER_QUESTIONS = [
  "Which area needs rescue first?",
  "Which roads are blocked?",
  "Summarize rescue plan & hospital beds",
];

/**
 * Interactive Gemini AI Agent chat tab grounded in the active disaster scenario.
 */
export default function AskAgentTab({
  chatMessages,
  chatInput,
  chatLoading,
  onChangeInput,
  onSendQuestion,
  darkMode,
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick suggested questions">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onSendQuestion(q)}
              disabled={chatLoading}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                darkMode
                  ? "border-white/20 bg-[#18202C] text-[#F1F5F9] hover:border-[#FB923C]"
                  : "border-[#C24D08]/35 bg-white text-[#14181F] hover:border-[#C24D08] hover:text-[#B84505]"
              }`}
            >
              {q}
            </button>
          ))}
        </div>

        <div className="space-y-2.5" role="log" aria-live="polite" aria-label="AI Agent conversation">
          {chatMessages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-lg p-3 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "ml-6 bg-[#0F5298] text-white"
                  : darkMode
                  ? "mr-4 border border-white/15 bg-[#18202C] text-[#F1F5F9]"
                  : "mr-4 border border-[#14181F]/15 bg-white text-[#14181F]"
              }`}
            >
              {msg.role === "assistant" && (
                <div
                  className={`mb-1 flex items-center justify-between text-[10px] font-semibold ${
                    darkMode ? "text-[#FB923C]" : "text-[#B84505]"
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Bot className="h-3 w-3" aria-hidden="true" /> RAKSHAK Gemini Agent
                  </span>
                  {msg.mode && msg.mode !== "ready" && (
                    <span className="font-mono opacity-80">{msg.mode}</span>
                  )}
                </div>
              )}
              <div>{msg.text}</div>
            </div>
          ))}
          {chatLoading && (
            <div
              role="status"
              className={`mr-4 rounded-lg border p-3 text-xs font-medium ${
                darkMode
                  ? "border-[#FB923C]/40 bg-[#18202C] text-[#FB923C]"
                  : "border-[#C24D08]/30 bg-[#FFF5EC] text-[#B84505]"
              }`}
            >
              Thinking with Gemini...
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendQuestion(chatInput);
        }}
        className="flex gap-2 pt-2"
      >
        <label htmlFor="agent-question-input" className="sr-only">
          Ask RAKSHAK AI Agent a question
        </label>
        <input
          id="agent-question-input"
          type="text"
          value={chatInput}
          onChange={(e) => onChangeInput(e.target.value)}
          placeholder="Ask about survivors, roads, or routes..."
          className={`flex-1 rounded-md border px-3 py-2 text-xs focus:border-[#C24D08] ${
            darkMode
              ? "border-white/20 bg-[#18202C] text-white placeholder:text-white/50"
              : "border-[#14181F]/25 bg-white text-[#14181F]"
          }`}
        />
        <button
          type="submit"
          aria-label="Send question to AI Agent"
          disabled={chatLoading || !chatInput.trim()}
          className="flex items-center gap-1 rounded-md bg-[#C24D08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F5298] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
