"""
============================================================
Multi-Agent Disaster Management System
============================================================
Prayagraj District, Uttar Pradesh, India

Tech Stack: Flask + LangChain + Groq AI + Open-Meteo Live API
Agents:    6 Specialist AI Agents + 1 Crisis Coordinator
Data:      Live Open-Meteo Weather + Prayagraj District Registry
============================================================
"""

from datetime import datetime, timedelta, timezone
import copy
import json
import os
import traceback

import httpx
from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS
from langchain.tools import tool
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__, static_folder="static", static_url_path="/static")
CORS(app)

IST = timezone(timedelta(hours=5, minutes=30))


# ============================================================
#  ENVIRONMENT LOADER (.env support without extra packages)
# ============================================================

def load_local_env():
    """Load key=value pairs from .env if present without overriding existing env vars."""
    for candidate in [
        os.path.join(BASE_DIR, ".env"),
        os.path.join(os.path.dirname(BASE_DIR), ".env"),
    ]:
        if not os.path.isfile(candidate):
            continue
        try:
            with open(candidate, "r", encoding="utf-8") as fh:
                for raw_line in fh:
                    line = raw_line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, value = line.split("=", 1)
                    key = key.strip()
                    value = value.strip().strip('"').strip("'")
                    if key and key not in os.environ and value:
                        os.environ[key] = value
        except OSError:
            pass


load_local_env()


# ============================================================
#  GROQ MODELS — Active models with fallback list
# ============================================================

GROQ_MODELS = [
    {"id": "llama-3.3-70b-versatile", "label": "Llama 3.3 70B Versatile (Recommended)"},
    {"id": "openai/gpt-oss-120b", "label": "GPT-OSS 120B (High Reasoning)"},
    {"id": "openai/gpt-oss-20b", "label": "GPT-OSS 20B (Fast)"},
    {"id": "qwen/qwen3-32b", "label": "Qwen 3 32B"},
    {"id": "llama-3.1-8b-instant", "label": "Llama 3.1 8B Instant (Ultra Fast)"},
]
GROQ_MODEL_IDS = [m["id"] for m in GROQ_MODELS]


# ============================================================
#  PRAYAGRAJ DISTRICT DATA REGISTRY
# ============================================================

PRAYAGRAJ_DATA = {
    "district_info": {
        "name": "Prayagraj (Allahabad)",
        "state": "Uttar Pradesh",
        "population": 6810000,
        "area_sq_km": 5482,
        "coordinates": {"lat": 25.4358, "lon": 81.8463},
        "major_rivers": ["Ganga", "Yamuna"],
        "confluence": "Triveni Sangam — Ganga, Yamuna & mythical Saraswati",
        "tehsils": ["Sadar", "Soraon", "Handia", "Meja", "Koraon", "Bara", "Phulpur", "Pratappur"],
        "dm_name": "Shri Anil Kumar Singh (IAS)",
    },

    "areas": {
        "flood_prone": [
            {"name": "Daraganj",     "population": 45000, "risk": "Very High", "near_river": "Ganga",          "elevation_m": 82},
            {"name": "Jhunsi",       "population": 62000, "risk": "High",      "near_river": "Ganga & Yamuna", "elevation_m": 83},
            {"name": "Phaphamau",    "population": 55000, "risk": "High",      "near_river": "Ganga",          "elevation_m": 83},
            {"name": "Naini",        "population": 78000, "risk": "Moderate",  "near_river": "Yamuna",         "elevation_m": 85},
            {"name": "Arail",        "population": 32000, "risk": "Very High", "near_river": "Sangam area",    "elevation_m": 81},
            {"name": "Salori",       "population": 28000, "risk": "High",      "near_river": "Ganga",          "elevation_m": 83},
            {"name": "Bakshi Bandh", "population": 18000, "risk": "Very High", "near_river": "Ganga",          "elevation_m": 81},
            {"name": "Rasoolabad",   "population": 22000, "risk": "High",      "near_river": "Ganga",          "elevation_m": 83},
            {"name": "Chhatnag",     "population": 15000, "risk": "Moderate",  "near_river": "Yamuna",         "elevation_m": 85},
        ],
        "safe_zones": [
            {"name": "Civil Lines",  "capacity": 15000, "facilities": ["Minto Hall", "Govt. Schools", "Community Hall"]},
            {"name": "George Town",  "capacity": 12000, "facilities": ["Madan Mohan Malviya Stadium", "Govt. Buildings"]},
            {"name": "Tagore Town",  "capacity": 8000,  "facilities": ["Central Academy School", "Parks"]},
            {"name": "Lukerganj",    "capacity": 10000, "facilities": ["Municipal Community Centers", "Temples"]},
            {"name": "Kydganj",      "capacity": 7000,  "facilities": ["Government Inter College", "Open Grounds"]},
            {"name": "Allapur",      "capacity": 9000,  "facilities": ["University Grounds", "Hostels"]},
            {"name": "Bamrauli",     "capacity": 6000,  "facilities": ["Air Force Station grounds (civilian area)"]},
        ],
    },

    "hospitals": [
        {"name": "Swaroop Rani Nehru Hospital",   "location": "Lowther Road", "beds": 800, "available_beds": 120, "icu_beds": 45, "icu_available": 8, "ambulances": 8, "blood_bank": True,  "distance_from_sangam_km": 3.5},
        {"name": "MLN Medical College & Hospital", "location": "George Town",  "beds": 600, "available_beds": 85,  "icu_beds": 30, "icu_available": 5, "ambulances": 5, "blood_bank": True,  "distance_from_sangam_km": 4.0},
        {"name": "Beli Hospital",                  "location": "Beli Gaon",    "beds": 250, "available_beds": 45,  "icu_beds": 15, "icu_available": 3, "ambulances": 3, "blood_bank": False, "distance_from_sangam_km": 5.2},
        {"name": "Colvin Hospital",                "location": "Civil Lines",  "beds": 200, "available_beds": 35,  "icu_beds": 12, "icu_available": 4, "ambulances": 2, "blood_bank": False, "distance_from_sangam_km": 4.8},
        {"name": "United Medicity",                "location": "Naini",        "beds": 350, "available_beds": 60,  "icu_beds": 25, "icu_available": 7, "ambulances": 4, "blood_bank": True,  "distance_from_sangam_km": 6.0},
        {"name": "Tej Hospital",                   "location": "Tagore Town",  "beds": 150, "available_beds": 30,  "icu_beds": 10, "icu_available": 2, "ambulances": 2, "blood_bank": False, "distance_from_sangam_km": 5.5},
        {"name": "Kamla Nehru Hospital",           "location": "Tagore Town",  "beds": 180, "available_beds": 40,  "icu_beds": 8,  "icu_available": 3, "ambulances": 2, "blood_bank": False, "distance_from_sangam_km": 5.0},
    ],

    "emergency_resources": {
        "NDRF": {"teams": 3, "personnel_per_team": 45, "total_personnel": 135, "boats": 12, "base": "Lucknow — 3hr deployment", "status": "Standby"},
        "SDRF": {"teams": 2, "personnel_per_team": 45, "total_personnel": 90,  "boats": 8,  "base": "Prayagraj",               "status": "Active"},
        "fire_brigade": {"stations": 4, "personnel": 120, "fire_tenders": 10, "rescue_vehicles": 5, "locations": ["Civil Lines", "Naini", "Phaphamau", "George Town"]},
        "police": {"stations": 18, "total_personnel": 2500, "patrol_vehicles": 80, "wireless_sets": 45, "PAC_battalions": 2},
        "district_admin": {
            "relief_camps_ready": 25,
            "total_camp_capacity": 50000,
            "boats_available": 20,
            "tarpaulins": 5000,
            "food_packets_ready": 100000,
            "water_tankers": 15,
            "generators": 20,
            "medical_kits": 500,
        },
        "ngo_volunteers": {"organizations": ["Red Cross Prayagraj", "Ganga Seva Abhiyan", "Lions Club", "Rotary Club"], "total_volunteers": 350},
    },

    "weather": {
        "source": "Simulated Baseline",
        "last_synced_ist": None,
        "current": {
            "date": "2024-08-15",
            "condition": "Heavy Monsoon Rain",
            "rainfall_last_24h_mm": 185,
            "rainfall_last_48h_mm": 310,
            "temperature_c": 32,
            "humidity_pct": 92,
            "wind_speed_kmh": 45,
            "wind_direction": "East-Southeast",
            "visibility_km": 2,
        },
        "river_levels": {
            "ganga":  {"current_level_m": 84.73, "danger_level_m": 84.734, "highest_flood_level_m": 85.129, "trend": "Rising"},
            "yamuna": {"current_level_m": 82.10, "danger_level_m": 82.553, "highest_flood_level_m": 83.82,  "trend": "Rising"},
        },
        "imd_alert": "RED ALERT — Heavy to very heavy rainfall (>200mm) expected in next 24 hours",
        "forecast_24h": "Heavy to very heavy rainfall expected. Thunderstorms likely. Rivers expected to breach danger marks.",
        "forecast_48h": "Moderate rainfall. Water levels expected to remain above danger mark for 48-72 hours.",
        "upstream_status": "Heavy discharge from Kanpur barrage — 6.5 lakh cusecs. Expected to reach Prayagraj in 18-24 hours.",
    },

    "evacuation_routes": [
        {"from": "Daraganj",     "to": "Civil Lines", "route": "Daraganj → MG Marg → Civil Lines",        "distance_km": 4.5, "status": "Open",              "road_condition": "Waterlogged in patches"},
        {"from": "Jhunsi",       "to": "Bamrauli",    "route": "Jhunsi → NH-19 → Bamrauli",                "distance_km": 8.0, "status": "Partially Flooded", "road_condition": "NH-19 elevated — usable"},
        {"from": "Phaphamau",    "to": "Teliyarganj", "route": "Phaphamau Bridge → GT Road → Teliyarganj", "distance_km": 6.0, "status": "Open",              "road_condition": "Good"},
        {"from": "Naini",        "to": "George Town", "route": "Naini → Old Naini Bridge → George Town",   "distance_km": 5.0, "status": "Open",              "road_condition": "Moderate"},
        {"from": "Arail",        "to": "George Town", "route": "Arail → Boat Bridge → George Town",        "distance_km": 3.0, "status": "Submerged",         "road_condition": "Impassable — boat rescue only"},
        {"from": "Bakshi Bandh", "to": "Kydganj",     "route": "Bakshi Bandh → MG Marg → Kydganj",        "distance_km": 3.5, "status": "Open",              "road_condition": "Usable"},
        {"from": "Salori",       "to": "Lukerganj",   "route": "Salori → Kamla Nehru Road → Lukerganj",    "distance_km": 5.0, "status": "Partially Flooded", "road_condition": "Waterlogged — slow traffic"},
        {"from": "Rasoolabad",   "to": "Allapur",     "route": "Rasoolabad → University Road → Allapur",   "distance_km": 4.0, "status": "Open",              "road_condition": "Good"},
    ],

    "control_rooms": {
        "District DM Control Room": "0532-2623030",
        "Flood Control Room":       "0532-2504045",
        "Police Control Room":      "112 / 0532-2624270",
        "Fire Emergency":           "101",
        "Ambulance (108)":          "108",
        "NDRF Helpline":            "011-24363260",
        "UP Helpline":              "1070",
        "Child Helpline":           "1098",
        "Women Helpline":           "181",
    },
}

DEFAULT_PRAYAGRAJ_DATA = copy.deepcopy(PRAYAGRAJ_DATA)


# ============================================================
#  OPEN-METEO LIVE WEATHER API CLIENT (Prayagraj)
# ============================================================

WMO_CODES = {
    0: "Clear Sky",
    1: "Mainly Clear",
    2: "Partly Cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing Rime Fog",
    51: "Light Drizzle",
    53: "Moderate Drizzle",
    55: "Dense Drizzle",
    61: "Slight Rain",
    63: "Moderate Rain",
    65: "Heavy Rain",
    71: "Slight Snow",
    80: "Slight Rain Showers",
    81: "Moderate Rain Showers",
    82: "Violent Rain Showers",
    95: "Thunderstorm",
    96: "Thunderstorm with Hail",
    99: "Severe Thunderstorm with Hail",
}


def _compass_direction(degrees):
    if degrees is None:
        return "Variable"
    dirs = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"]
    idx = int(((degrees + 22.5) % 360) / 45)
    return dirs[idx]


def fetch_live_prayagraj_weather(sync_into_db=True):
    """Fetch live weather and 48h precipitation history/forecast for Prayagraj via Open-Meteo."""
    coords = PRAYAGRAJ_DATA["district_info"]["coordinates"]
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": coords["lat"],
        "longitude": coords["lon"],
        "current": "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,visibility",
        "hourly": "precipitation,rain",
        "daily": "precipitation_sum",
        "past_days": 2,
        "forecast_days": 2,
        "timezone": "Asia/Kolkata",
    }

    with httpx.Client(transport=httpx.HTTPTransport(local_address="0.0.0.0"), timeout=12.0) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()

    current = payload.get("current", {})
    hourly = payload.get("hourly", {})
    times = hourly.get("time", [])
    precip_series = hourly.get("precipitation", [])

    # Compute 24h & 48h past rainfall and upcoming 24h forecast using current hour index
    now_ist = datetime.now(IST)
    now_hour_str = now_ist.strftime("%Y-%m-%dT%H:00")
    pivot_idx = len(times) // 2
    for idx, t in enumerate(times):
        if t >= now_hour_str:
            pivot_idx = idx
            break

    past_24_slice = [v or 0.0 for v in precip_series[max(0, pivot_idx - 24):pivot_idx]]
    past_48_slice = [v or 0.0 for v in precip_series[max(0, pivot_idx - 48):pivot_idx]]
    next_24_slice = [v or 0.0 for v in precip_series[pivot_idx:min(len(precip_series), pivot_idx + 24)]]
    next_48_slice = [v or 0.0 for v in precip_series[pivot_idx:min(len(precip_series), pivot_idx + 48)]]

    rain_24h = round(sum(past_24_slice), 1)
    rain_48h = round(sum(past_48_slice), 1)
    forecast_24_mm = round(sum(next_24_slice), 1)
    forecast_48_mm = round(sum(next_48_slice), 1)

    vis_m = current.get("visibility")
    vis_km = round(vis_m / 1000.0, 1) if vis_m is not None else 10.0

    w_code = current.get("weather_code", 0)
    condition = WMO_CODES.get(w_code, f"Weather Code {w_code}")

    if forecast_24_mm >= 115 or rain_24h >= 115:
        imd_alert = f"RED ALERT — Very heavy rainfall ({rain_24h}mm past 24h, {forecast_24_mm}mm next 24h forecast)"
    elif forecast_24_mm >= 64.5 or rain_24h >= 64.5:
        imd_alert = f"ORANGE ALERT — Heavy rainfall warning ({rain_24h}mm past 24h, {forecast_24_mm}mm next 24h forecast)"
    elif forecast_24_mm >= 15 or rain_24h >= 15:
        imd_alert = f"YELLOW WATCH — Moderate rainfall activity ({rain_24h}mm past 24h, {forecast_24_mm}mm next 24h forecast)"
    else:
        imd_alert = f"GREEN / NORMAL — Live conditions: {condition} ({forecast_24_mm}mm expected next 24h)"

    live_weather = {
        "source": "Open-Meteo Live API",
        "last_synced_ist": now_ist.strftime("%Y-%m-%d %H:%M:%S IST"),
        "current": {
            "date": now_ist.strftime("%Y-%m-%d"),
            "condition": condition,
            "rainfall_last_24h_mm": rain_24h,
            "rainfall_last_48h_mm": rain_48h,
            "temperature_c": round(current.get("temperature_2m", 0), 1),
            "humidity_pct": round(current.get("relative_humidity_2m", 0), 1),
            "wind_speed_kmh": round(current.get("wind_speed_10m", 0), 1),
            "wind_direction": _compass_direction(current.get("wind_direction_10m")),
            "visibility_km": vis_km,
        },
        "river_levels": copy.deepcopy(PRAYAGRAJ_DATA["weather"]["river_levels"]),
        "imd_alert": imd_alert,
        "forecast_24h": f"Expected precipitation: {forecast_24_mm} mm over next 24h. Condition: {condition}.",
        "forecast_48h": f"Expected cumulative precipitation: {forecast_48_mm} mm over next 48h.",
        "upstream_status": PRAYAGRAJ_DATA["weather"]["upstream_status"],
    }

    if sync_into_db:
        PRAYAGRAJ_DATA["weather"] = live_weather

    return live_weather


# ============================================================
#  LANGCHAIN TOOLS — Data Access Layer
# ============================================================

@tool
def get_weather_data(query: str = "all") -> str:
    """Retrieve current weather, river levels, IMD alerts, and forecasts for Prayagraj district."""
    return json.dumps(PRAYAGRAJ_DATA["weather"], indent=2, ensure_ascii=False)


@tool
def get_location_data(query: str = "all") -> str:
    """Retrieve flood-prone areas, safe zones, and district info for Prayagraj."""
    return json.dumps({
        "district_info": PRAYAGRAJ_DATA["district_info"],
        "flood_prone_areas": PRAYAGRAJ_DATA["areas"]["flood_prone"],
        "safe_zones": PRAYAGRAJ_DATA["areas"]["safe_zones"],
    }, indent=2, ensure_ascii=False)


@tool
def get_hospital_data(query: str = "all") -> str:
    """Retrieve hospital information including beds, ICU, ambulances, blood banks in Prayagraj."""
    return json.dumps(PRAYAGRAJ_DATA["hospitals"], indent=2, ensure_ascii=False)


@tool
def get_resource_data(query: str = "all") -> str:
    """Retrieve emergency resources including NDRF, SDRF, police, fire brigade, district admin supplies."""
    return json.dumps(PRAYAGRAJ_DATA["emergency_resources"], indent=2, ensure_ascii=False)


@tool
def get_evacuation_data(query: str = "all") -> str:
    """Retrieve evacuation routes with current status and road conditions."""
    return json.dumps(PRAYAGRAJ_DATA["evacuation_routes"], indent=2, ensure_ascii=False)


@tool
def get_control_room_numbers(query: str = "all") -> str:
    """Retrieve all emergency control room phone numbers for Prayagraj district."""
    return json.dumps(PRAYAGRAJ_DATA["control_rooms"], indent=2, ensure_ascii=False)


# ============================================================
#  LANGCHAIN AGENT CONFIGS
# ============================================================

AGENT_CONFIGS = [
    {
        "id": "weather",
        "name": "Weather & Disaster Monitoring Agent",
        "short_name": "Weather Monitor",
        "icon": "🌦️",
        "api_source": "Open-Meteo Live API + Groq LLM",
        "tool": get_weather_data,
        "system_prompt": """You are the Weather & Disaster Monitoring Agent for Prayagraj District, Uttar Pradesh.

Your job: Analyze the disaster scenario using the weather and river telemetry data provided.

Report these points concisely (use markdown bullet points):
• Disaster TYPE and SEVERITY (scale 1-5, where 5 is catastrophic)
• Current weather conditions (temperature, humidity, wind, rainfall) & data source
• Ganga river level vs danger mark (84.734m) — how close/above?
• Yamuna river level vs danger mark (82.553m) — how close/above?
• IMD alert status
• Upstream water release impact
• 24-48 hour forecast and operational implications

Keep it to 6-8 crisp bullet points. Be factual, use numbers from the data.""",
    },
    {
        "id": "gis",
        "name": "GIS & Location Analysis Agent",
        "short_name": "GIS & Location",
        "icon": "🗺️",
        "api_source": "GIS Registry + Groq LLM",
        "tool": get_location_data,
        "system_prompt": """You are the GIS & Location Analysis Agent for Prayagraj District, Uttar Pradesh.

Your job: Identify affected locations and population at risk.

Report these points concisely:
• List each affected area with population, elevation, and risk level
• Total estimated population at risk
• Which areas are MOST CRITICAL (Very High risk first)
• Nearest safe zones for each flood-prone area
• Total shelter capacity available vs estimated evacuees
• Any areas that may get cut off (surrounded by water)

Use the location data provided. Reference specific locality names. Keep it factual with numbers.""",
    },
    {
        "id": "resource",
        "name": "Emergency Resource Agent",
        "short_name": "Resources",
        "icon": "🚑",
        "api_source": "Resource Inventory + Groq LLM",
        "tool": get_resource_data,
        "system_prompt": """You are the Emergency Resource Agent for Prayagraj District.

Your job: Assess and recommend resource deployment.

Using the previous agents' findings and resource data, report:
• NDRF status and deployment recommendation
• SDRF current deployment
• Boats available and exact sector allocation
• Police and PAC deployment for crowd/traffic management
• Fire brigade positioning
• Relief supplies status (food packets, water, tarpaulins, medical kits)
• NGO volunteer coordination
• Any resource GAPS that need urgent procurement

Be specific — mention numbers and locations.""",
    },
    {
        "id": "hospital",
        "name": "Hospital & Medical Agent",
        "short_name": "Medical & ICU",
        "icon": "🏥",
        "api_source": "Hospital Capacity Registry + Groq LLM",
        "tool": get_hospital_data,
        "system_prompt": """You are the Hospital & Medical Response Agent for Prayagraj District.

Your job: Coordinate medical response.

Report:
• List hospitals with AVAILABLE beds and ICU capacity
• Total ambulances deployable
• Which hospitals serve which affected areas (proximity-based)
• Blood bank availability
• Recommended medical staging points near affected zones
• Medical teams needed for relief camps
• Special needs: pregnant women, elderly, children, dialysis patients in affected areas

Prioritize hospitals closest to high-risk zones.""",
    },
    {
        "id": "rescue",
        "name": "Rescue Operations Agent",
        "short_name": "Rescue Ops",
        "icon": "🚒",
        "api_source": "Evacuation Corridor DB + Groq LLM",
        "tool": get_evacuation_data,
        "system_prompt": """You are the Rescue Operations Agent for Prayagraj District.

Your job: Create a detailed rescue and evacuation plan.

Using evacuation route data and previous agents' reports:
• PRIORITY ORDER of areas to evacuate (most critical first)
• Evacuation routes — which are open, partially flooded, or submerged
• Alternative routes / boat rescue plans for cut-off areas (like Arail)
• Timeline: when to start, phase-wise evacuation schedule
• Special evacuation: elderly, disabled, pregnant women, children
• Traffic management on evacuation routes
• Assembly points for each area

Be very specific with route names and timings.""",
    },
    {
        "id": "alert",
        "name": "Public Alert Agent",
        "short_name": "Public Alerts",
        "icon": "📢",
        "api_source": "Control Room Directory + Groq LLM",
        "tool": get_control_room_numbers,
        "system_prompt": """You are the Public Alert & Communication Agent for Prayagraj District.

Your job: Draft emergency alerts for the public.

Create TWO clear sections:

### ENGLISH EMERGENCY ALERT
A clear emergency message covering: what happened, who is affected, what to do, where to go, helpline numbers.

### HINDI EMERGENCY ALERT (हिंदी आपातकालीन चेतावनी)
Same information in clear, natural Hindi for the local population.

### SAFETY DO'S, DON'TS & RUMOR CONTROL
• Essential DO's and DON'Ts
• Social media & official broadcast advisory
• Rumor control verification message

Use the control room numbers from the data. Make alerts CLEAR, URGENT, and ACTIONABLE.""",
    },
    {
        "id": "coordinator",
        "name": "Crisis Coordinator",
        "short_name": "Final Coordinator",
        "icon": "🧠",
        "api_source": "Multi-Agent Synthesis + Groq LLM",
        "tool": get_control_room_numbers,
        "system_prompt": """You are the CRISIS COORDINATOR — the central command authority for Prayagraj District Disaster Management.

You have received reports from ALL 6 specialist agents. Synthesize everything into a UNIFIED ACTION PLAN for the District Magistrate.

You MUST use these EXACT 9 top-level `##` headings so the Command Center can display each conclusion in its own dedicated section:

## SITUATION SUMMARY
(Concise 3-4 line executive overview addressed to District Magistrate, Prayagraj)

## SEVERITY ASSESSMENT
(Overall severity level 1-5, estimated population at risk, critical zones, immediate threats)

## IMMEDIATE ACTIONS (0-6 Hours)
(Numbered list of urgent life-saving actions)

## SHORT-TERM ACTIONS (6-24 Hours)
(Numbered list of stabilization, shelter, and supply actions)

## RESOURCE DEPLOYMENT MATRIX
(Clear mapping of NDRF, SDRF, Police, Fire, Boats, and Relief Supplies to specific areas)

## MEDICAL RESPONSE PLAN
(Hospital allocation, ICU triage, ambulance staging, camp medical teams)

## COMMUNICATION PLAN
(Public alerts in English/Hindi, siren/PA schedule, media briefing protocol)

## COMMAND STRUCTURE
(Clear chain of command: DM -> ADM/NDMA -> Field Commanders -> Sector Leads)

## HELPLINE NUMBERS
(Quick-reference emergency control room directory)

Be decisive, specific, and actionable.""",
    },
]

AGENT_MAP = {cfg["id"]: cfg for cfg in AGENT_CONFIGS}


# ============================================================
#  LLM HELPERS
# ============================================================

def resolve_api_key(provided_key):
    key = (provided_key or "").strip()
    if key:
        return key
    return os.environ.get("GROQ_API_KEY", "").strip()


def _format_error(e):
    msg = ""
    if hasattr(e, "message"):
        msg = str(e.message)
    if not msg and hasattr(e, "body") and isinstance(e.body, dict):
        err_obj = e.body.get("error", {})
        msg = err_obj.get("message", "") if isinstance(err_obj, dict) else str(err_obj)
    if not msg and hasattr(e, "args") and e.args:
        msg = str(e.args[0])
    if not msg:
        msg = repr(e)
    return msg


def get_working_llm(api_key, preferred_model=None):
    models_to_try = []
    if preferred_model:
        models_to_try.append(preferred_model)
    for m in GROQ_MODEL_IDS:
        if m not in models_to_try:
            models_to_try.append(m)

    # Force IPv4 transport to avoid Windows dual-stack IPv6 read timeouts
    ipv4_client = httpx.Client(
        transport=httpx.HTTPTransport(local_address="0.0.0.0"),
        timeout=60.0,
    )

    last_error = None
    for model_name in models_to_try:
        try:
            llm = ChatGroq(
                api_key=api_key,
                model_name=model_name,
                temperature=0.3,
                max_tokens=1600,
                http_client=ipv4_client,
            )
            return llm, model_name
        except Exception as e:
            last_error = e
            continue

    raise RuntimeError(f"Could not initialize any Groq model. Last error: {_format_error(last_error)}")


def build_agent_chain(config, llm):
    parser = StrOutputParser()
    if config["id"] == "coordinator":
        prompt = ChatPromptTemplate.from_messages([
            ("system", config["system_prompt"]),
            ("human",
             "DISASTER SCENARIO:\n{scenario}\n\n"
             "AGENT REPORTS:\n{all_reports}\n\n"
             "CONTROL ROOM NUMBERS:\n{data}\n\n"
             "Now produce the final unified action plan using the 9 required ## headings."),
        ])
    else:
        prompt = ChatPromptTemplate.from_messages([
            ("system", config["system_prompt"]),
            ("human",
             "DISASTER SCENARIO:\n{scenario}\n\n"
             "DATA:\n{data}\n\n"
             "PREVIOUS AGENT REPORTS (for context):\n{context}\n\n"
             "Produce your analysis now."),
        ])
    return prompt | llm | parser


# ============================================================
#  ANALYSIS PIPELINE
# ============================================================

def run_analysis(scenario, api_key, model_name=None):
    """Run all 7 agents sequentially, yielding SSE-ready dicts."""
    try:
        llm, used_model = get_working_llm(api_key, model_name)
    except Exception as e:
        yield {
            "agent_id": "weather",
            "agent_name": "System",
            "agent_icon": "⚠️",
            "result": f"Failed to initialize Groq API: {_format_error(e)}",
            "status": "error",
        }
        return

    results = {}
    for config in AGENT_CONFIGS:
        agent_id = config["id"]
        try:
            data = config["tool"].invoke("fetch")
            chain = build_agent_chain(config, llm)

            if agent_id == "coordinator":
                all_reports = "\n\n".join(
                    f"=== {aid.upper()} AGENT ===\n{text}"
                    for aid, text in results.items()
                )
                chain_input = {"scenario": scenario, "all_reports": all_reports, "data": data}
            else:
                context = "\n\n".join(
                    f"[{aid.upper()}]: {text[:500]}"
                    for aid, text in results.items()
                ) if results else "No previous reports yet."
                chain_input = {"scenario": scenario, "data": data, "context": context}

            result = chain.invoke(chain_input)
            results[agent_id] = result
            yield {
                "agent_id": agent_id,
                "agent_name": config["name"],
                "agent_icon": config["icon"],
                "model_used": used_model,
                "result": result,
                "status": "complete",
            }
        except Exception as e:
            error_msg = _format_error(e)
            traceback.print_exc()
            results[agent_id] = f"[ERROR: {error_msg}]"
            yield {
                "agent_id": agent_id,
                "agent_name": config["name"],
                "agent_icon": config["icon"],
                "result": f"Agent error: {error_msg}",
                "status": "error",
            }


# ============================================================
#  FLASK API ROUTES
# ============================================================

@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "groq_env_configured": bool(os.environ.get("GROQ_API_KEY", "").strip()),
        "weather_source": PRAYAGRAJ_DATA["weather"].get("source", "Simulated Baseline"),
        "weather_last_synced": PRAYAGRAJ_DATA["weather"].get("last_synced_ist"),
        "models": GROQ_MODELS,
    })


@app.route("/api/models")
def list_models():
    return jsonify({"models": GROQ_MODELS})


@app.route("/api/weather/live", methods=["GET", "POST"])
def live_weather():
    """Fetch real-time weather & 48h precipitation for Prayagraj from Open-Meteo."""
    sync_param = request.args.get("sync", "true").lower() != "false"
    try:
        weather = fetch_live_prayagraj_weather(sync_into_db=sync_param)
        return jsonify({"success": True, "weather": weather})
    except Exception as e:
        return jsonify({
            "success": False,
            "error": f"Open-Meteo sync failed: {_format_error(e)}",
            "weather": PRAYAGRAJ_DATA["weather"],
        }), 502


@app.route("/api/test", methods=["POST"])
def test_connection():
    data = request.json or {}
    api_key = resolve_api_key(data.get("api_key"))
    model = data.get("model")

    if not api_key:
        return jsonify({"success": False, "error": "Groq API key is required (enter in UI or set GROQ_API_KEY in .env)."}), 400

    try:
        llm, used_model = get_working_llm(api_key, model)
        prompt = ChatPromptTemplate.from_messages([
            ("system", "Reply with exactly: OK"),
            ("human", "Test"),
        ])
        chain = prompt | llm | StrOutputParser()
        chain.invoke({})
        return jsonify({
            "success": True,
            "model": used_model,
            "message": f"Connected to Groq ({used_model})",
        })
    except Exception as e:
        return jsonify({"success": False, "error": _format_error(e)}), 400


@app.route("/api/analyze", methods=["POST"])
def analyze():
    data = request.json or {}
    scenario = (data.get("scenario") or "").strip()
    api_key = resolve_api_key(data.get("api_key"))
    model = data.get("model")
    sync_weather = bool(data.get("sync_live_weather", False))

    if not scenario:
        return jsonify({"error": "Incident scenario is required."}), 400
    if not api_key:
        return jsonify({"error": "Groq API key is required (enter in UI or configure .env)."}), 400

    def generate():
        if sync_weather:
            try:
                live = fetch_live_prayagraj_weather(sync_into_db=True)
                yield f"data: {json.dumps({'type': 'weather_synced', 'weather': live}, ensure_ascii=False)}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'weather_sync_warning', 'message': _format_error(e)}, ensure_ascii=False)}\n\n"

        try:
            for agent_result in run_analysis(scenario, api_key, model):
                yield f"data: {json.dumps(agent_result, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'status': 'done'})}\n\n"
        except Exception as e:
            traceback.print_exc()
            yield f"data: {json.dumps({'status': 'error', 'result': _format_error(e)})}\n\n"

    return Response(
        generate(),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@app.route("/api/analyze/<agent_id>", methods=["POST"])
def analyze_single_agent(agent_id):
    """Run or re-run a single specialist agent (or coordinator) on demand."""
    if agent_id not in AGENT_MAP:
        return jsonify({"error": f"Unknown agent '{agent_id}'"}), 404

    data = request.json or {}
    scenario = (data.get("scenario") or "").strip()
    api_key = resolve_api_key(data.get("api_key"))
    model = data.get("model")
    prior_results = data.get("prior_results") or {}

    if not scenario:
        return jsonify({"error": "Incident scenario is required."}), 400
    if not api_key:
        return jsonify({"error": "Groq API key is required."}), 400

    config = AGENT_MAP[agent_id]
    try:
        llm, used_model = get_working_llm(api_key, model)
        tool_data = config["tool"].invoke("fetch")
        chain = build_agent_chain(config, llm)

        if agent_id == "coordinator":
            all_reports = "\n\n".join(
                f"=== {aid.upper()} AGENT ===\n{text}"
                for aid, text in prior_results.items()
                if aid != "coordinator" and text
            ) or "No specialist reports supplied."
            chain_input = {"scenario": scenario, "all_reports": all_reports, "data": tool_data}
        else:
            context = "\n\n".join(
                f"[{aid.upper()}]: {text[:500]}"
                for aid, text in prior_results.items()
                if aid != agent_id and aid != "coordinator" and text
            ) or "No previous reports yet."
            chain_input = {"scenario": scenario, "data": tool_data, "context": context}

        result = chain.invoke(chain_input)
        return jsonify({
            "agent_id": agent_id,
            "agent_name": config["name"],
            "agent_icon": config["icon"],
            "model_used": used_model,
            "result": result,
            "status": "complete",
        })
    except Exception as e:
        return jsonify({
            "agent_id": agent_id,
            "agent_name": config["name"],
            "agent_icon": config["icon"],
            "result": f"Agent error: {_format_error(e)}",
            "status": "error",
        }), 500


@app.route("/api/data")
def get_data():
    return jsonify(PRAYAGRAJ_DATA)


@app.route("/api/data/update", methods=["POST"])
def update_data():
    global PRAYAGRAJ_DATA
    try:
        new_data = request.json
        if not new_data or not isinstance(new_data, dict):
            return jsonify({"success": False, "error": "Invalid data format"}), 400
        for key, val in new_data.items():
            if key in PRAYAGRAJ_DATA:
                PRAYAGRAJ_DATA[key] = val
        return jsonify({"success": True, "message": "Database updated successfully", "data": PRAYAGRAJ_DATA})
    except Exception as e:
        return jsonify({"success": False, "error": _format_error(e)}), 400


@app.route("/api/data/reset", methods=["POST"])
def reset_data():
    global PRAYAGRAJ_DATA
    try:
        PRAYAGRAJ_DATA = copy.deepcopy(DEFAULT_PRAYAGRAJ_DATA)
        return jsonify({"success": True, "message": "Database reset to baseline defaults", "data": PRAYAGRAJ_DATA})
    except Exception as e:
        return jsonify({"success": False, "error": _format_error(e)}), 400


# ============================================================
#  ENTRY POINT
# ============================================================
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print("\n" + "=" * 60)
    print("  Prayagraj Multi-Agent Disaster Management System")
    print(f"  Server: http://127.0.0.1:{port}")
    print(f"  Groq .env key loaded: {'Yes' if os.environ.get('GROQ_API_KEY') else 'No (enter in UI)'}")
    print("  Live Weather API: Open-Meteo (Prayagraj 25.4358N, 81.8463E)")
    print("=" * 60 + "\n")
    app.run(debug=True, port=port)
