import React from "react";
import { ArrowDown, Bot, MapPin, Navigation, Satellite, ShieldCheck } from "lucide-react";

export default function IntroHero({ onStartScenario, darkMode = false }) {
  const scrollToWorkspace = () => {
    const el = document.getElementById("rescue-workspace");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const handlePickScenario = (id) => {
    onStartScenario(id);
    scrollToWorkspace();
  };

  return (
    <section
      className={`no-print border-t-4 border-[#E86A17] border-b px-6 py-14 md:py-20 ${
        darkMode
          ? "border-b-white/10 bg-gradient-to-b from-[#1A1614] via-[#0F141B] to-[#0F141B]"
          : "border-b-[#14181F]/12 bg-gradient-to-b from-[#FFF5EC] via-[#F6F5F0] to-[#F6F5F0]"
      }`}
    >
      <div className="mx-auto max-w-6xl text-center">
        {/* Centered Brand Name */}
        <div className="mb-3 text-3xl font-extrabold tracking-[0.22em] text-[#E86A17] md:text-5xl">
          RAKSHAK
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E86A17]/35 bg-[#E86A17]/10 px-4 py-1.5 text-xs font-semibold text-[#E86A17]">
          <span className="h-2 w-2 rounded-full bg-[#E86A17]" />
          ISRO-Inspired 7-Agent Disaster Assessment &amp; Rescue Command
        </div>

        {/* Clear Headline */}
        <h1
          className={`mx-auto mt-6 max-w-3xl text-3xl font-bold tracking-tight md:text-5xl md:leading-[1.12] ${
            darkMode ? "text-white" : "text-[#14181F]"
          }`}
        >
          Find stranded people fast.
          <span className="block text-[#E86A17]">Guide rescue teams safely.</span>
        </h1>

        <p
          className={`mx-auto mt-5 max-w-2xl text-base leading-relaxed md:text-lg ${
            darkMode ? "text-white/75" : "text-[#14181F]/75"
          }`}
        >
          Unifies EOS-04 SAR cloud-penetrating radar, ISRO NavIC positioning, live UAV drone imagery,
          hydrology surge forecasts, and Gemini AI agents on one live map.
        </p>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={scrollToWorkspace}
            className="flex items-center gap-2 rounded-lg bg-[#E86A17] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0F5298]"
          >
            Open Live Mission Control
            <ArrowDown className="h-4 w-4" />
          </button>

          <button
            onClick={() => handlePickScenario("chennai_flood")}
            className={`rounded-lg border px-4 py-3 text-sm font-semibold transition ${
              darkMode
                ? "border-white/15 bg-[#18202C] text-white hover:border-[#E86A17]"
                : "border-[#0F5298]/25 bg-white text-[#0F5298] hover:border-[#0F5298] hover:bg-[#0F5298]/5"
            }`}
          >
            Chennai Cyclone &amp; Flood
          </button>

          <button
            onClick={() => handlePickScenario("hill_landslide")}
            className={`rounded-lg border px-4 py-3 text-sm font-semibold transition ${
              darkMode
                ? "border-white/15 bg-[#18202C] text-white hover:border-[#E86A17]"
                : "border-[#0F5298]/25 bg-white text-[#0F5298] hover:border-[#0F5298] hover:bg-[#0F5298]/5"
            }`}
          >
            Wayanad Landslide &amp; Flash Flood
          </button>
        </div>

        {/* Live Telemetry Highlights */}
        <div className="mx-auto mt-8 flex max-w-3xl flex-wrap items-center justify-center gap-2.5">
          {[
            { icon: Bot, label: "7 Autonomous AI Agents" },
            { icon: Satellite, label: "EOS-04 SAR + ISRO NavIC" },
            { icon: Navigation, label: "Multi-Modal Boat / Air Routing" },
          ].map((item) => (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
                darkMode
                  ? "border-white/10 bg-[#18202C] text-white/85"
                  : "border-[#14181F]/12 bg-white text-[#14181F]/80"
              }`}
            >
              <item.icon className="h-3.5 w-3.5 text-[#E86A17]" />
              {item.label}
            </span>
          ))}
        </div>

        {/* Live Aerial Drone Recon Gallery Strip */}
        <div className="mt-12 grid grid-cols-1 gap-4 text-left md:grid-cols-3">
          {[
            {
              img: "/images/drone_chennai_flood.jpg",
              tag: "UAV-ISRO-04 · CHENNAI",
              title: "Submerged Bridge & Stranded Vehicles",
              desc: "NavIC lock 13.0145°N, 80.2218°E · Flood depth 1.9m",
              scenario: "chennai_flood",
            },
            {
              img: "/images/drone_ndrf_rescue.jpg",
              tag: "NDRF-BOAT-ALPHA · SORTIE",
              title: "Active Rooftop & Balcony Extraction",
              desc: "14 rooftop survivors prioritized for P1 boat rescue",
              scenario: "chennai_flood",
            },
            {
              img: "/images/drone_wayanad_landslide.jpg",
              tag: "UAV-ISRO-07 · WAYANAD",
              title: "Debris-Flow Scar & Severed Culvert",
              desc: "NavIC lock 11.4975°N, 76.1390°E · Airlift staging",
              scenario: "hill_landslide",
            },
          ].map((card) => (
            <button
              key={card.title}
              onClick={() => handlePickScenario(card.scenario)}
              className={`group overflow-hidden rounded-xl border text-left transition hover:border-[#E86A17] ${
                darkMode ? "border-white/10 bg-[#18202C]" : "border-[#14181F]/12 bg-white"
              }`}
            >
              <div className="relative h-36 w-full overflow-hidden">
                <img
                  src={card.img}
                  alt={card.title}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <span className="absolute left-2.5 top-2.5 rounded bg-[#14181F]/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E86A17]">
                  {card.tag}
                </span>
              </div>
              <div className="p-4">
                <h3 className={`text-sm font-bold ${darkMode ? "text-white" : "text-[#14181F]"}`}>
                  {card.title}
                </h3>
                <p className={`mt-1 text-xs ${darkMode ? "text-white/65" : "text-[#14181F]/65"}`}>
                  {card.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
