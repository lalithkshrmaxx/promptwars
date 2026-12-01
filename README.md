# ISRO / NDMA Agentic AI-Powered Disaster Assessment & Emergency Response System

Production-grade prototype for **PromptWars x TechSpark** aligned with ISRO's Disaster Management Support Programme (DMSP).

## Architecture Overview

1. **Backend (`backend/` — FastAPI + Pydantic + NumPy):**
   - `data_loader.py` & `scenarios/`: Multimodal pre/post Optical, EOS-04 C-Band SAR, Hyperspectral NDWI, UAV telemetry, road graphs, facilities, and NDRF units for **Chennai Cyclone & Flood** and **Wayanad Hill-Terrain Landslide**.
   - `georef_engine.py`: Exact pinhole camera + radial distortion (`k1, k2`) + gimbal `roll/pitch/yaw` ENU-to-WGS84 photogrammetric projection with reprojection RMSE bounds.
   - `agents/`: 4-node inspectable multi-agent pipeline:
     - `perception_agent.py`: SAR/NDWI false-positive filtering & survivor clustering.
     - `routing_agent.py`: Dynamic edge weighting & Dijkstra multi-modal routing (`road`, `boat`, `helicopter`).
     - `dispatch_agent.py`: Constrained unit-to-cluster triage & hospital bed matching.
     - `commander_agent.py`: Verifiable NDMA SitRep synthesis with **optional Google Gemini 2.5 Flash API** (`GEMINI_API_KEY`) and automatic deterministic fallback.

2. **Frontend (`frontend/` — React + Vite + Tailwind + GSAP ScrollTrigger + Leaflet):**
   - **Act I (`ReconScrollCanvas.jsx`):** Pinned GSAP ScrollTrigger `<canvas>` scrubbing from Orbital SAR swath to UAV pinhole lock to WGS84 GeoJSON handoff (supports `public/frames/frame-001.png`–`030.png` with automatic procedural vector fallback).
   - **Act II (`CommandWorkstation.jsx`):** 3-pane tactical workstation with layer toggles, **optional Google Satellite Hybrid tiles** (`VITE_GOOGLE_MAPS_API_KEY`), live map-click SOS injection, road closure overrides, expandable 4-agent reasoning trace, and dispatch approval controls.
   - **Act III (`PostMissionInspector.jsx`):** UAV frame + pinhole math inspector, Pre/Post split-slider comparison, printable NDMA SitRep, and GeoJSON Mission Package export.

## Google API Key Setup (Optional)

- **Backend Gemini SitRep:** Copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY`.
- **Frontend Google Satellite Map:** Copy `frontend/.env.example` to `frontend/.env` and set `VITE_GOOGLE_MAPS_API_KEY` (or click **GOOGLE API KEYS** in the top bar at runtime).
- Both systems run cleanly in deterministic offline mode if keys are omitted.

## Quick Start

### Backend
```bash
pip install -r backend/requirements.txt
pytest backend/tests/test_georef_and_routing.py
uvicorn backend.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Or run `start.bat` (Windows) / `./start.sh` (Linux/macOS).
