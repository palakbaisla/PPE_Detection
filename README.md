# Anzen AI — PPE Detection System

> Real-time Personal Protective Equipment (PPE) detection and worker tracking powered by **YOLOv8** and a **FastAPI** backend with a modern web dashboard.

![Anzen AI Dashboard](frontend/assets/anzen-hero.png)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [API Reference](#api-reference)
- [Detection Classes](#detection-classes)
- [How It Works](#how-it-works)

---

## Overview

Anzen AI is a construction/industrial site safety monitoring system that:
- **Detects PPE violations** (missing hardhat, safety vest, mask) in uploaded videos and images
- **Tracks individual workers** across video frames using ByteTrack, assigning persistent IDs (W-001, W-002…)
- **Associates violations to specific workers** using bounding-box proximity
- **Streams live progress** via Server-Sent Events (SSE) so the dashboard updates in real time
- **Displays results** in a rich dashboard — detection counts, violation mix charts, worker ID cards

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🎥 Video detection | Upload MP4/AVI/MOV — get back annotated H.264 video |
| 🖼 Image detection | Instant inference on JPG/PNG/WEBP |
| 👷 Worker tracking | Persistent IDs per person across all frames (ByteTrack) |
| ⚠️ Violation attribution | Each PPE violation linked to the nearest tracked worker |
| 📊 Peak counts | Shows max simultaneous count per class (not cumulative sum) |
| 📡 SSE streaming | Real-time progress bar during video processing |
| 🖥 Dashboard | Overview, Violations, Worker IDs, Detect tabs |
| 🌐 CORS ready | Backend allows all origins for easy local development |

---

## 🛠 Tech Stack

**Backend**
- Python 3.9+
- FastAPI + Uvicorn
- Ultralytics YOLOv8 (custom trained on PPE dataset)
- OpenCV (`cv2`) for frame I/O
- FFmpeg for H.264 transcoding
- ByteTrack (via `model.track()`)

**Frontend**
- Vanilla HTML / CSS / JavaScript (no framework)
- Node.js static file server
- Server-Sent Events for live progress

---

## 📁 Project Structure

```
anzen-ai/
├── backend/
│   ├── main.py              # FastAPI app — all endpoints + inference pipeline
│   ├── best.pt              # YOLOv8 weights (custom PPE model)
│   ├── requirements.txt     # Python dependencies
│   ├── outputs/             # Annotated video/image outputs (git-ignored)
│   └── forppe/              # Python virtualenv (git-ignored)
│
└── frontend/
    ├── index.html           # Landing page
    ├── dashboard.html       # Supervisor dashboard (Overview, Violations, Workers, Detect)
    ├── app.js               # All frontend logic — API client, rendering, detect panel
    ├── styles.css           # Full design system
    ├── server.js            # Minimal Node.js static server (port 4173)
    └── assets/              # Images and static assets
```

---

## 🚀 Getting Started

### Prerequisites

- Python 3.9+
- Node.js 16+
- FFmpeg (`brew install ffmpeg` on macOS)

### 1. Backend setup

```bash
cd backend

# Create and activate virtualenv
python3 -m venv forppe
source forppe/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the API server
uvicorn main:app --host 127.0.0.1 --port 8000
```

> ⚠️ **Important:** Do NOT use `--reload` — the virtualenv triggers constant restarts. Restart manually after editing `main.py`.

### 2. Frontend setup

```bash
cd frontend
node server.js
```

### 3. Open in browser

| URL | Description |
|-----|-------------|
| https://ppedetection-production-35555b5e.up.railway.app/ | Landing page |
| https://ppedetection-production-35555b5e.up.railway.app/dashboard.html | Supervisor dashboard |

---

## 📡 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Backend health + loaded classes |
| `POST` | `/predict/image` | Instant image inference |
| `POST` | `/predict/video` | Queue video job → returns `job_id` |
| `GET` | `/jobs/{job_id}` | Poll job status / get result |
| `GET` | `/jobs/{job_id}/stream` | SSE stream for real-time progress |
| `GET` | `/jobs` | List all completed jobs |
| `GET` | `/outputs/{filename}` | Serve annotated output file |

---

## 🎯 Detection Classes

| ID | Class | Type |
|----|-------|------|
| 0 | Hardhat | ✅ Compliant |
| 1 | Mask | ✅ Compliant |
| 2 | NO-Hardhat | ❌ Violation |
| 3 | NO-Mask | ❌ Violation |
| 4 | NO-Safety Vest | ❌ Violation |
| 5 | Person | 👤 Tracked |
| 6 | Safety Cone | ℹ️ Object |
| 7 | Safety Vest | ✅ Compliant |
| 8 | machinery | ℹ️ Object |
| 9 | vehicle | ℹ️ Object |

---

## ⚙️ How It Works

### Video pipeline
1. Video uploaded via `POST /predict/video` → saved to temp file, job queued
2. Every `N`th frame (default: every 2nd) sent to `model.track()` with `persist=True`
3. ByteTrack assigns consistent track IDs to each Person across frames
4. Violation detections matched to nearest Person by bounding-box centre distance
5. Output written frame-by-frame at original FPS (skipped frames reuse last annotated)
6. FFmpeg transcodes intermediate output to browser-compatible H.264 MP4
7. Final SSE message delivers full result payload (counts, workers, video URL)

### Worker ID assignment
- First appearance of a track ID → assigned `W-001`, `W-002`, etc.
- Violation classes (`NO-Hardhat`, `NO-Mask`, `NO-Safety Vest`) linked to nearest tracked Person
- Per-worker record: `worker_id`, `track_id`, `violations[]`, `frames_seen`
- Peak count per class (highest seen in any single frame, not cumulative sum)

---

## 📄 License

MIT — feel free to use, modify and distribute.
