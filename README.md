# RAKSHAK — Agentic AI Disaster Assessment & Emergency Response System

> **PromptWars x TechSpark** · Aligned with **ISRO's Disaster Management Support Programme (DMSP)** & **NDMA**

**RAKSHAK** (*"Protector"*) is a full-stack, multi-agent geospatial command platform that fuses **EOS-04 C-Band SAR**, **ISRO NavIC (IRNSS)** UAV photogrammetry, **hydrology surge forecasting**, and **Google Gemini 2.5 Flash** reasoning into an interactive OpenStreetMap rescue workstation.

---

## Core Capabilities

### 1. 7-Agent Autonomous Orchestration Pipeline (`backend/agents/`)
| Step | Agent | Responsibility |
| :--- | :--- | :--- |
| **01** | **Orbital SAR & Atmospheric Agent** (`sar_agent.py`) | Bypasses heavy cyclone cloud cover (84%–92%) via EOS-04 C-Band VV/VH backscatter (`-18.4 dB`) and models rainfall/gust telemetry. |
| **02** | **NavIC & Photogrammetry Agent** (`georef_agent.py`) | Audits ISRO-NavIC (`L5 + S-Band`, 7 satellites, `HDOP 0.82`) lock and projects 2D UAV bounding boxes to WGS84 via pinhole `K` intrinsics + `roll/pitch/yaw` ENU rotation. |
| **03** | **Vision & Triage Perception Agent** (`perception_agent.py`) | Filters optical shadow false positives using SAR/NDWI cross-checks and clusters stranded survivors by urgency. |
| **04** | **Hydrology & Structural Risk Agent** (`hydrology_agent.py`) | Models basin discharge (`cusecs`), slope saturation, and interactive `+2h / +4h` flood surge forecasts. |
| **05** | **Infrastructure & Routing Agent** (`routing_agent.py`) | Dynamically weights road graphs and computes multi-modal Dijkstra detours (`road`, `boat`, `helicopter`). |
| **06** | **Resource Allocation & Dispatch Agent** (`dispatch_agent.py`) | Matches NDRF boats, 108 ambulances, and helicopters to priority survivor clusters and hospitals with available beds. |
| **07** | **Gemini Commander & SitRep Agent** (`commander_agent.py`) | Synthesizes verifiable NDMA SitReps and powers live scenario-grounded Q&A via Google Gemini (`gemini-2.5-flash`) with deterministic fallback. |

### 2. Interactive RAKSHAK Workstation (`frontend/`)
- **ISRO Saffron & Deep Blue Theme** with instant **Light / Dark Mode** toggle.
- **Live OpenStreetMap & Satellite Map:** Displays SAR flood/landslide polygons, severed vs. passable roads, **animated moving rescue units**, and one-click **Drop SOS Pin** injection.
- **5 Mission Control Tabs:**
  - **Rescue Plan:** Priority dispatches, approval gates, interactive road closures, and `Now / +2h / +4h` surge forecast controls.
  - **7-Agent Swarm:** Step-by-step execution trace, confidence bounds, and live swarm replay.
  - **Ask AI Agent:** Interactive Gemini Commander chat grounded in active survivors, NavIC locks, blocked bridges, and hospital capacity.
  - **Drone & NavIC:** Aerial UAV recon imagery overlaid with live pinhole bounding boxes, `K`-matrix/ENU math, NavIC signal status, and a Before/After split-slider.
  - **Complex Data:** SAR/hydrology matrix, road hydrodynamic drag table, hospital bed utilization bars, printable NDMA SitRep, and GeoJSON Mission Package export.

---

## Aerial Drone Recon Previews

| Chennai Cyclone & Flood | NDRF Boat Extraction | Wayanad Landslide & Flash Flood |
| :---: | :---: | :---: |
| ![Chennai Flood Drone](frontend/public/images/drone_chennai_flood.jpg) | ![NDRF Rescue Drone](frontend/public/images/drone_ndrf_rescue.jpg) | ![Wayanad Landslide Drone](frontend/public/images/drone_wayanad_landslide.jpg) |

---

## Project Structure

```text
prompt wars/
├── backend/
│   ├── agents/                 # 7 specialized AI agents (SAR, NavIC Georef, Perception, Hydrology, Routing, Dispatch, Commander)
│   ├── scenarios/              # Chennai Cyclone Flood & Wayanad Hill Landslide scenarios
│   ├── tests/                  # Pytest unit tests for photogrammetry, rerouting & triage
│   ├── data_loader.py          # Scenario ingestion
│   ├── georef_engine.py        # Pure-Python pinhole + k1/k2 undistortion + ENU->WGS84 math
│   ├── main.py                 # FastAPI REST API (/api/mission/run, /api/mission/simulate-override, /api/agent/ask)
│   └── models.py               # Pydantic schemas
├── frontend/
│   ├── public/images/          # Aerial UAV drone recon imagery
│   └── src/
│       ├── components/         # IntroHero.jsx & CommandWorkstation.jsx
│       └── data/               # Client-side deterministic mirror (fallbackSimulation.js)
├── start.bat                   # Windows one-command launcher
└── start.sh                    # Linux/macOS launcher
```

---

## Quick Start

### 1. Environment Setup (Optional Gemini Key)
Copy `backend/.env.example` to `backend/.env` and add your Google Gemini API key:
```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
```
*(Without a key, RAKSHAK automatically runs in deterministic scenario-agent mode so every feature still works offline.)*

### 2. Backend (FastAPI + Pytest)
```bash
pip install -r backend/requirements.txt
python -m pytest backend/tests/test_georef_and_routing.py
python -m uvicorn backend.main:app --reload --port 8000
```

### 3. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** (or run `.\start.bat` on Windows to start both servers together).
