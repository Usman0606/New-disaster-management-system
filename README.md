# 🚨 Prayagraj Multi-Agent Disaster Management System (v2)

An upgraded multi-agent AI command center for **Prayagraj District, Uttar Pradesh**, featuring dedicated UI sections per AI agent, a multi-section executive conclusion, **Groq LLM** inference (with `.env` + UI configuration), and **Open-Meteo Live Weather API** telemetry.

## ✨ What Was Upgraded

- **Dedicated Section for Each AI Agent**: All 6 specialist agents (`Weather`, `GIS`, `Resources`, `Hospital`, `Rescue Ops`, `Public Alerts`) have their own distinct section with live telemetry KPIs, API source badges, individual `Re-run Agent` controls, clipboard copy, and PDF export.
- **Interactive Pipeline Navigator & Focus Mode**: Jump directly to any agent section or switch between **All Sections** and **Single Focus** view.
- **Multi-Section Final Conclusion**: The Crisis Coordinator's final output is separated into **9 structured executive sections**:
  1. Situation Summary
  2. Severity Assessment & Impact
  3. Immediate Actions (0–6 Hours)
  4. Short-Term Actions (6–24 Hours)
  5. Resource Deployment Matrix
  6. Medical Response Plan
  7. Communication & Public Alert Plan
  8. Incident Command Structure
  9. Emergency Helpline Directory
- **Proper API Wiring**:
  - **Groq API**: Removed hardcoded API key from `index.html` placeholder; added `.env` (`GROQ_API_KEY`) backend fallback + `/api/health` + `/api/test` + per-agent `/api/analyze/<agent_id>`.
  - **Open-Meteo Live Weather API**: Added `/api/weather/live` for real-time Prayagraj (`25.4358° N, 81.8463° E`) weather, 24h/48h rainfall, wind, humidity, and forecast syncing (no API key needed).

## 🚀 Run Locally

Using the existing virtual environment in the parent folder:

```powershell
cd "C:\Users\Lab\Desktop\My Resume Projects\dister management\new disaster management system"
copy .env.example .env   # Optional: add GROQ_API_KEY=gsk_...
..\venv\Scripts\python.exe app.py
```

Then open **http://127.0.0.1:5000** in your browser.
