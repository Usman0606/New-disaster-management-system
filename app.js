'use strict';

const AGENTS = [
  {
    id: 'weather',
    num: '01',
    icon: '🌦️',
    shortName: 'Weather',
    name: 'Weather & Disaster Monitoring Agent',
    role: 'Meteorology, River Telemetry & Flood Severity Assessment',
    apiBadge: 'API: Open-Meteo Live + Groq LLM',
    accent: '#38bdf8',
  },
  {
    id: 'gis',
    num: '02',
    icon: '🗺️',
    shortName: 'GIS',
    name: 'GIS & Location Analysis Agent',
    role: 'High-Risk Zones, Population Exposure & Shelter Mapping',
    apiBadge: 'Data: GIS Spatial Registry + Groq LLM',
    accent: '#14b8a6',
  },
  {
    id: 'resource',
    num: '03',
    icon: '🚑',
    shortName: 'Resources',
    name: 'Emergency Resource Agent',
    role: 'NDRF / SDRF Teams, Boats, Relief Camps & Supply Logistics',
    apiBadge: 'Data: Resource Inventory + Groq LLM',
    accent: '#f59e0b',
  },
  {
    id: 'hospital',
    num: '04',
    icon: '🏥',
    shortName: 'Medical',
    name: 'Hospital & Medical Agent',
    role: 'Bed & ICU Availability, Ambulances, Blood Banks & Triage',
    apiBadge: 'Data: Hospital Registry + Groq LLM',
    accent: '#f43f5e',
  },
  {
    id: 'rescue',
    num: '05',
    icon: '🚒',
    shortName: 'Rescue Ops',
    name: 'Rescue Operations Agent',
    role: 'Priority Evacuation Sequencing, Corridors & Boat Rescue',
    apiBadge: 'Data: Evacuation Corridors + Groq LLM',
    accent: '#f97316',
  },
  {
    id: 'alert',
    num: '06',
    icon: '📢',
    shortName: 'Alerts',
    name: 'Public Alert Agent',
    role: 'Bilingual (English / Hindi) Emergency Broadcasts & Helplines',
    apiBadge: 'Data: Control Room Directory + Groq LLM',
    accent: '#a855f7',
  },
];

const API_BASE = window.location.protocol.startsWith('http') ? '' : 'http://127.0.0.1:5000';

let currentDatabaseState = null;
let agentResultsCache = {};
let groqEnvConfigured = false;
let viewMode = 'all'; // 'all' | 'focus'
let activeFocusId = 'weather';

/* ── Utilities ── */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function updateClock() {
  const now = new Date();
  document.getElementById('liveClock').textContent =
    now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
}
setInterval(updateClock, 1000);
updateClock();

function toggleApiKeyVisibility() {
  const input = document.getElementById('apiKey');
  input.type = input.type === 'password' ? 'text' : 'password';
}

function setScenario(text) {
  document.getElementById('scenario').value = text;
}

function setStatus(text, type = '') {
  const banner = document.getElementById('statusBanner');
  const el = document.getElementById('statusText');
  if (!text) {
    banner.hidden = true;
    el.textContent = '';
    return;
  }
  banner.hidden = false;
  banner.className = 'status-banner' + (type ? ` ${type}` : '');
  el.textContent = text;
}

/* ── Stepper & Separate Agent Sections ── */
function buildAgentInterface() {
  const stepper = document.getElementById('agentStepper');
  const container = document.getElementById('agentSectionsContainer');

  stepper.innerHTML = '';
  container.innerHTML = '';

  AGENTS.forEach((agent) => {
    // Stepper pill
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'stepper-pill';
    pill.id = `step-${agent.id}`;
    pill.onclick = () => focusOrScrollTo(agent.id);
    pill.innerHTML = `
      <span>${agent.icon}</span>
      <span class="step-meta">
        <span class="step-num">AGENT ${agent.num}</span>
        <span class="step-label">${escapeHtml(agent.shortName)}</span>
      </span>
    `;
    stepper.appendChild(pill);

    // Separate full-featured section for this agent
    const section = document.createElement('section');
    section.className = 'agent-section';
    section.id = `section-${agent.id}`;
    section.style.setProperty('--agent-accent', agent.accent);
    section.innerHTML = `
      <div class="agent-sec-header">
        <div class="agent-sec-identity">
          <div class="agent-sec-icon">${agent.icon}</div>
          <div>
            <span class="agent-sec-code">AGENT ${agent.num} // ${agent.id.toUpperCase()}</span>
            <h3>${escapeHtml(agent.name)}</h3>
            <p class="agent-sec-role">${escapeHtml(agent.role)}</p>
          </div>
        </div>
        <div class="agent-sec-badges">
          <span class="api-source-badge">${escapeHtml(agent.apiBadge)}</span>
          <span class="agent-status-badge status-waiting" id="status-${agent.id}">Standby</span>
        </div>
      </div>

      <div class="agent-kpi-strip" id="kpis-${agent.id}"></div>

      <div class="agent-sec-body markdown-body" id="result-${agent.id}">
        <p class="standby-msg">Agent standing by. Enter a scenario and deploy the multi-agent matrix.</p>
      </div>

      <div class="agent-sec-footer">
        <span class="footer-note" id="meta-${agent.id}">Module ID: ${agent.id.toUpperCase()} &bull; Sequential Context Enabled</span>
        <div class="agent-footer-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-${agent.id}" onclick="copyAgentReport('${agent.id}')" disabled>📋 Copy</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-rerun-${agent.id}" onclick="rerunSingleAgent('${agent.id}')">↻ Re-run Agent</button>
          <button type="button" class="btn btn-pdf" id="btn-pdf-${agent.id}" onclick="exportAgentPDF('${agent.id}')" disabled>📄 Export PDF</button>
        </div>
      </div>
    `;
    container.appendChild(section);
  });

  // Coordinator pill in stepper
  const coordPill = document.createElement('button');
  coordPill.type = 'button';
  coordPill.className = 'stepper-pill';
  coordPill.id = 'step-coordinator';
  coordPill.onclick = () => focusOrScrollTo('coordinator');
  coordPill.innerHTML = `
    <span>🧠</span>
    <span class="step-meta">
      <span class="step-num">FINAL 07</span>
      <span class="step-label">Conclusion</span>
    </span>
  `;
  stepper.appendChild(coordPill);

  applyViewMode();
}

function setViewMode(mode) {
  viewMode = mode;
  document.getElementById('viewAllBtn').classList.toggle('active', mode === 'all');
  document.getElementById('viewFocusBtn').classList.toggle('active', mode === 'focus');
  applyViewMode();
}

function applyViewMode() {
  AGENTS.forEach((agent) => {
    const sec = document.getElementById(`section-${agent.id}`);
    const pill = document.getElementById(`step-${agent.id}`);
    const isFocused = viewMode === 'focus' && activeFocusId === agent.id;
    sec.classList.toggle('hidden-by-focus', viewMode === 'focus' && activeFocusId !== agent.id);
    pill.classList.toggle('focused', isFocused);
  });

  const coordSec = document.getElementById('coordinatorSection');
  const coordPill = document.getElementById('step-coordinator');
  const coordFocused = viewMode === 'focus' && activeFocusId === 'coordinator';
  coordSec.style.display = viewMode === 'focus' && activeFocusId !== 'coordinator' ? 'none' : 'block';
  coordPill.classList.toggle('focused', coordFocused);
}

function focusOrScrollTo(id) {
  activeFocusId = id;
  if (viewMode === 'focus') {
    applyViewMode();
    return;
  }
  const target = id === 'coordinator'
    ? document.getElementById('coordinatorSection')
    : document.getElementById(`section-${id}`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ── Live KPI Strips Inside Each Agent Section ── */
function renderAgentKPIs() {
  if (!currentDatabaseState) return;
  const d = currentDatabaseState;

  // 01 Weather KPIs
  const w = d.weather || {};
  const wc = w.current || {};
  const ganga = w.river_levels?.ganga || {};
  const yamuna = w.river_levels?.yamuna || {};
  setKpis('weather', [
    { label: 'Data Source', value: w.source || 'Baseline' },
    { label: 'Rain (24h / 48h)', value: `${wc.rainfall_last_24h_mm ?? 0} / ${wc.rainfall_last_48h_mm ?? 0} mm` },
    { label: 'Temp / Wind', value: `${wc.temperature_c ?? '—'}°C • ${wc.wind_speed_kmh ?? '—'} km/h` },
    { label: 'Ganga / Yamuna', value: `${ganga.current_level_m ?? '—'}m / ${yamuna.current_level_m ?? '—'}m` },
  ]);

  // 02 GIS KPIs
  const floodAreas = d.areas?.flood_prone || [];
  const safeZones = d.areas?.safe_zones || [];
  const totalAtRisk = floodAreas.reduce((sum, a) => sum + (Number(a.population) || 0), 0);
  const veryHighCount = floodAreas.filter((a) => a.risk === 'Very High').length;
  const shelterCap = safeZones.reduce((sum, s) => sum + (Number(s.capacity) || 0), 0);
  setKpis('gis', [
    { label: 'Flood-Prone Zones', value: `${floodAreas.length} Localities` },
    { label: 'Critical (Very High)', value: `${veryHighCount} Zones` },
    { label: 'Population at Risk', value: totalAtRisk.toLocaleString('en-IN') },
    { label: 'Safe Zone Capacity', value: `${shelterCap.toLocaleString('en-IN')} (${safeZones.length} sites)` },
  ]);

  // 03 Resource KPIs
  const res = d.emergency_resources || {};
  const ndrfBoats = Number(res.NDRF?.boats || 0);
  const sdrfBoats = Number(res.SDRF?.boats || 0);
  setKpis('resource', [
    { label: 'NDRF / SDRF Teams', value: `${res.NDRF?.teams ?? 0} / ${res.SDRF?.teams ?? 0} Teams` },
    { label: 'Rescue Boats', value: `${ndrfBoats + sdrfBoats} Boats` },
    { label: 'Food Packets Ready', value: Number(res.district_admin?.food_packets_ready || 0).toLocaleString('en-IN') },
    { label: 'Camp Capacity', value: Number(res.district_admin?.total_camp_capacity || 0).toLocaleString('en-IN') },
  ]);

  // 04 Hospital KPIs
  const hospitals = d.hospitals || [];
  const availBeds = hospitals.reduce((s, h) => s + (Number(h.available_beds) || 0), 0);
  const availIcu = hospitals.reduce((s, h) => s + (Number(h.icu_available) || 0), 0);
  const ambulances = hospitals.reduce((s, h) => s + (Number(h.ambulances) || 0), 0);
  const bloodBanks = hospitals.filter((h) => h.blood_bank).length;
  setKpis('hospital', [
    { label: 'Network Hospitals', value: `${hospitals.length} Facilities` },
    { label: 'Available Beds', value: `${availBeds} Beds` },
    { label: 'Free ICU Beds', value: `${availIcu} ICU` },
    { label: 'Ambulances / Blood Banks', value: `${ambulances} Amb • ${bloodBanks} Banks` },
  ]);

  // 05 Rescue KPIs
  const routes = d.evacuation_routes || [];
  const openCount = routes.filter((r) => r.status === 'Open').length;
  const partialCount = routes.filter((r) => r.status === 'Partially Flooded').length;
  const submergedCount = routes.filter((r) => r.status === 'Submerged').length;
  setKpis('rescue', [
    { label: 'Evacuation Corridors', value: `${routes.length} Mapped` },
    { label: 'Open Corridors', value: `${openCount} Clear` },
    { label: 'Partially Flooded', value: `${partialCount} Caution` },
    { label: 'Submerged (Boat Only)', value: `${submergedCount} Blocked` },
  ]);

  // 06 Alert KPIs
  const rooms = d.control_rooms || {};
  setKpis('alert', [
    { label: 'Active Helplines', value: `${Object.keys(rooms).length} Channels` },
    { label: 'DM Control Room', value: rooms['District DM Control Room'] || '0532-2623030' },
    { label: 'Flood Control', value: rooms['Flood Control Room'] || '0532-2504045' },
    { label: 'Emergency / Ambulance', value: '112 / 108 / 1070' },
  ]);
}

function setKpis(agentId, items) {
  const el = document.getElementById(`kpis-${agentId}`);
  if (!el) return;
  el.innerHTML = items
    .map(
      (item) => `
      <div class="kpi-tile">
        <div class="kpi-label">${escapeHtml(item.label)}</div>
        <div class="kpi-value">${escapeHtml(item.value)}</div>
      </div>`
    )
    .join('');
}

/* ── Backend Health, Models & Live Weather API ── */
async function initApp() {
  buildAgentInterface();
  await Promise.all([loadHealthAndModels(), fetchDatabaseData()]);
}

async function loadHealthAndModels() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    const data = await res.json();
    groqEnvConfigured = Boolean(data.groq_env_configured);

    const badge = document.getElementById('groqEnvBadge');
    const hint = document.getElementById('apiKeyHint');
    if (groqEnvConfigured) {
      badge.textContent = 'Groq: .env Active';
      hint.textContent = '(.env server key active — leave blank or override)';
    } else {
      badge.textContent = 'Groq: Key Required';
      hint.textContent = '(Required — enter your gsk_... key)';
    }

    if (Array.isArray(data.models) && data.models.length) {
      const sel = document.getElementById('modelSelect');
      sel.innerHTML = data.models
        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`)
        .join('');
    }
  } catch (err) {
    document.getElementById('groqEnvBadge').textContent = 'Backend Offline';
    setStatus('Backend not reachable at Flask server. Run `python app.py` first.', 'error');
  }
}

async function syncLiveWeather() {
  const topBtn = document.getElementById('syncWeatherTopBtn');
  const mainBtn = document.getElementById('weatherSyncBtn');
  topBtn.disabled = true;
  mainBtn.disabled = true;
  topBtn.textContent = 'Syncing...';

  try {
    const res = await fetch(`${API_BASE}/api/weather/live?sync=true`);
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'Weather sync failed');
    }
    if (currentDatabaseState) {
      currentDatabaseState.weather = data.weather;
      renderDatabaseForms(currentDatabaseState);
      renderAgentKPIs();
    }
    updateHeaderWeatherChip(data.weather);
    setStatus(`✅ Synced live Prayagraj weather from Open-Meteo (${data.weather.current.temperature_c}°C, ${data.weather.current.condition}).`, 'success');
  } catch (err) {
    setStatus(`❌ Weather API sync failed: ${err.message}`, 'error');
  } finally {
    topBtn.disabled = false;
    mainBtn.disabled = false;
    topBtn.textContent = 'Sync Live';
  }
}

function updateHeaderWeatherChip(weather) {
  if (!weather) return;
  const dot = document.getElementById('weatherDot');
  const label = document.getElementById('headerWeatherSummary');
  const isLive = String(weather.source || '').includes('Open-Meteo');
  dot.classList.toggle('online', isLive);
  const c = weather.current || {};
  label.textContent = isLive
    ? `Open-Meteo Live: ${c.temperature_c}°C • ${c.rainfall_last_24h_mm}mm/24h`
    : `Weather: Baseline (${c.rainfall_last_24h_mm ?? 0}mm/24h)`;
}

/* ── Database Panel Logic ── */
function toggleDbPanel() {
  document.getElementById('dbHeader').classList.toggle('open');
  document.getElementById('dbBody').classList.toggle('open');
}

function switchDbTab(event, tabId) {
  document.querySelectorAll('.db-tab').forEach((t) => t.classList.remove('active'));
  document.querySelectorAll('.db-tab-content').forEach((c) => c.classList.remove('active'));
  event.currentTarget.classList.add('active');
  document.getElementById(tabId).classList.add('active');
}

async function fetchDatabaseData() {
  try {
    const res = await fetch(`${API_BASE}/api/data`);
    const data = await res.json();
    currentDatabaseState = data;
    renderDatabaseForms(data);
    renderAgentKPIs();
    updateHeaderWeatherChip(data.weather);
  } catch (err) {
    console.error('Failed to load database:', err);
  }
}

function renderDatabaseForms(data) {
  const hBody = document.getElementById('hospitalsTableBody');
  hBody.innerHTML = data.hospitals
    .map(
      (h, idx) => `
      <tr>
        <td><input type="text" value="${escapeHtml(h.name)}" data-hospital="${idx}" data-field="name"></td>
        <td><input type="text" value="${escapeHtml(h.location)}" data-hospital="${idx}" data-field="location"></td>
        <td><input type="number" value="${Number(h.beds)}" data-hospital="${idx}" data-field="beds"></td>
        <td><input type="number" value="${Number(h.available_beds)}" data-hospital="${idx}" data-field="available_beds"></td>
        <td><input type="number" value="${Number(h.icu_beds)}" data-hospital="${idx}" data-field="icu_beds"></td>
        <td><input type="number" value="${Number(h.icu_available)}" data-hospital="${idx}" data-field="icu_available"></td>
        <td><input type="number" value="${Number(h.ambulances)}" data-hospital="${idx}" data-field="ambulances"></td>
        <td>
          <select data-hospital="${idx}" data-field="blood_bank">
            <option value="true" ${h.blood_bank ? 'selected' : ''}>Yes</option>
            <option value="false" ${!h.blood_bank ? 'selected' : ''}>No</option>
          </select>
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('floodAreasTableBody').innerHTML = data.areas.flood_prone
    .map(
      (a, idx) => `
      <tr>
        <td><input type="text" value="${escapeHtml(a.name)}" data-flood="${idx}" data-field="name"></td>
        <td><input type="number" value="${Number(a.population)}" data-flood="${idx}" data-field="population"></td>
        <td>
          <select data-flood="${idx}" data-field="risk">
            <option value="Very High" ${a.risk === 'Very High' ? 'selected' : ''}>Very High</option>
            <option value="High" ${a.risk === 'High' ? 'selected' : ''}>High</option>
            <option value="Moderate" ${a.risk === 'Moderate' ? 'selected' : ''}>Moderate</option>
            <option value="Low" ${a.risk === 'Low' ? 'selected' : ''}>Low</option>
          </select>
        </td>
        <td><input type="text" value="${escapeHtml(a.near_river)}" data-flood="${idx}" data-field="near_river"></td>
        <td><input type="number" value="${Number(a.elevation_m)}" data-flood="${idx}" data-field="elevation_m"></td>
      </tr>`
    )
    .join('');

  document.getElementById('safeZonesTableBody').innerHTML = data.areas.safe_zones
    .map(
      (s, idx) => `
      <tr>
        <td><input type="text" value="${escapeHtml(s.name)}" data-safe="${idx}" data-field="name"></td>
        <td><input type="number" value="${Number(s.capacity)}" data-safe="${idx}" data-field="capacity"></td>
        <td><input type="text" value="${escapeHtml((s.facilities || []).join(', '))}" data-safe="${idx}" data-field="facilities"></td>
      </tr>`
    )
    .join('');

  if (data.emergency_resources) {
    const er = data.emergency_resources;
    document.getElementById('res_ndrf_teams').value = er.NDRF.teams;
    document.getElementById('res_ndrf_boats').value = er.NDRF.boats;
    document.getElementById('res_sdrf_teams').value = er.SDRF.teams;
    document.getElementById('res_sdrf_boats').value = er.SDRF.boats;
    document.getElementById('res_camp_capacity').value = er.district_admin.total_camp_capacity;
    document.getElementById('res_food_packets').value = er.district_admin.food_packets_ready;
    document.getElementById('res_tarpaulins').value = er.district_admin.tarpaulins;
    document.getElementById('res_water_tankers').value = er.district_admin.water_tankers;
  }

  if (data.weather) {
    const w = data.weather;
    document.getElementById('w_source_label').textContent = w.source || 'Simulated Baseline';
    document.getElementById('w_synced_label').textContent = w.last_synced_ist || 'Not synced yet';
    document.getElementById('w_rain24').value = w.current.rainfall_last_24h_mm;
    document.getElementById('w_rain48').value = w.current.rainfall_last_48h_mm;
    document.getElementById('w_temp').value = w.current.temperature_c ?? 32;
    document.getElementById('w_humidity').value = w.current.humidity_pct ?? 90;
    document.getElementById('w_wind').value = w.current.wind_speed_kmh ?? 20;
    document.getElementById('w_ganga_level').value = w.river_levels.ganga.current_level_m;
    document.getElementById('w_ganga_danger').value = w.river_levels.ganga.danger_level_m;
    document.getElementById('w_yamuna_level').value = w.river_levels.yamuna.current_level_m;
    document.getElementById('w_yamuna_danger').value = w.river_levels.yamuna.danger_level_m;
    document.getElementById('w_imd_alert').value = w.imd_alert;
  }

  document.getElementById('routesTableBody').innerHTML = data.evacuation_routes
    .map(
      (r, idx) => `
      <tr>
        <td><input type="text" value="${escapeHtml(r.from)}" data-route="${idx}" data-field="from"></td>
        <td><input type="text" value="${escapeHtml(r.to)}" data-route="${idx}" data-field="to"></td>
        <td><input type="text" value="${escapeHtml(r.route)}" data-route="${idx}" data-field="route"></td>
        <td><input type="number" step="0.1" value="${Number(r.distance_km)}" data-route="${idx}" data-field="distance_km"></td>
        <td>
          <select data-route="${idx}" data-field="status">
            <option value="Open" ${r.status === 'Open' ? 'selected' : ''}>Open</option>
            <option value="Partially Flooded" ${r.status === 'Partially Flooded' ? 'selected' : ''}>Partially Flooded</option>
            <option value="Submerged" ${r.status === 'Submerged' ? 'selected' : ''}>Submerged</option>
          </select>
        </td>
        <td><input type="text" value="${escapeHtml(r.road_condition)}" data-route="${idx}" data-field="road_condition"></td>
      </tr>`
    )
    .join('');

  document.getElementById('contactsTableBody').innerHTML = Object.entries(data.control_rooms)
    .map(
      ([name, num]) => `
      <tr>
        <td><input type="text" value="${escapeHtml(name)}" class="contact-key"></td>
        <td><input type="text" value="${escapeHtml(num)}" class="contact-val"></td>
      </tr>`
    )
    .join('');
}

async function saveDatabaseData() {
  if (!currentDatabaseState) return;
  const updated = JSON.parse(JSON.stringify(currentDatabaseState));

  document.querySelectorAll('#hospitalsTableBody tr').forEach((tr) => {
    const idx = tr.querySelector('[data-hospital]').dataset.hospital;
    updated.hospitals[idx].name = tr.querySelector('[data-field="name"]').value;
    updated.hospitals[idx].location = tr.querySelector('[data-field="location"]').value;
    updated.hospitals[idx].beds = parseInt(tr.querySelector('[data-field="beds"]').value, 10) || 0;
    updated.hospitals[idx].available_beds = parseInt(tr.querySelector('[data-field="available_beds"]').value, 10) || 0;
    updated.hospitals[idx].icu_beds = parseInt(tr.querySelector('[data-field="icu_beds"]').value, 10) || 0;
    updated.hospitals[idx].icu_available = parseInt(tr.querySelector('[data-field="icu_available"]').value, 10) || 0;
    updated.hospitals[idx].ambulances = parseInt(tr.querySelector('[data-field="ambulances"]').value, 10) || 0;
    updated.hospitals[idx].blood_bank = tr.querySelector('[data-field="blood_bank"]').value === 'true';
  });

  document.querySelectorAll('#floodAreasTableBody tr').forEach((tr) => {
    const idx = tr.querySelector('[data-flood]').dataset.flood;
    updated.areas.flood_prone[idx].name = tr.querySelector('[data-field="name"]').value;
    updated.areas.flood_prone[idx].population = parseInt(tr.querySelector('[data-field="population"]').value, 10) || 0;
    updated.areas.flood_prone[idx].risk = tr.querySelector('[data-field="risk"]').value;
    updated.areas.flood_prone[idx].near_river = tr.querySelector('[data-field="near_river"]').value;
    updated.areas.flood_prone[idx].elevation_m = parseFloat(tr.querySelector('[data-field="elevation_m"]').value) || 0;
  });

  document.querySelectorAll('#safeZonesTableBody tr').forEach((tr) => {
    const idx = tr.querySelector('[data-safe]').dataset.safe;
    updated.areas.safe_zones[idx].name = tr.querySelector('[data-field="name"]').value;
    updated.areas.safe_zones[idx].capacity = parseInt(tr.querySelector('[data-field="capacity"]').value, 10) || 0;
    updated.areas.safe_zones[idx].facilities = tr
      .querySelector('[data-field="facilities"]')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  });

  updated.emergency_resources.NDRF.teams = parseInt(document.getElementById('res_ndrf_teams').value, 10) || 0;
  updated.emergency_resources.NDRF.boats = parseInt(document.getElementById('res_ndrf_boats').value, 10) || 0;
  updated.emergency_resources.SDRF.teams = parseInt(document.getElementById('res_sdrf_teams').value, 10) || 0;
  updated.emergency_resources.SDRF.boats = parseInt(document.getElementById('res_sdrf_boats').value, 10) || 0;
  updated.emergency_resources.district_admin.total_camp_capacity = parseInt(document.getElementById('res_camp_capacity').value, 10) || 0;
  updated.emergency_resources.district_admin.food_packets_ready = parseInt(document.getElementById('res_food_packets').value, 10) || 0;
  updated.emergency_resources.district_admin.tarpaulins = parseInt(document.getElementById('res_tarpaulins').value, 10) || 0;
  updated.emergency_resources.district_admin.water_tankers = parseInt(document.getElementById('res_water_tankers').value, 10) || 0;

  updated.weather.current.rainfall_last_24h_mm = parseFloat(document.getElementById('w_rain24').value) || 0;
  updated.weather.current.rainfall_last_48h_mm = parseFloat(document.getElementById('w_rain48').value) || 0;
  updated.weather.current.temperature_c = parseFloat(document.getElementById('w_temp').value) || 0;
  updated.weather.current.humidity_pct = parseFloat(document.getElementById('w_humidity').value) || 0;
  updated.weather.current.wind_speed_kmh = parseFloat(document.getElementById('w_wind').value) || 0;
  updated.weather.river_levels.ganga.current_level_m = parseFloat(document.getElementById('w_ganga_level').value) || 0;
  updated.weather.river_levels.ganga.danger_level_m = parseFloat(document.getElementById('w_ganga_danger').value) || 0;
  updated.weather.river_levels.yamuna.current_level_m = parseFloat(document.getElementById('w_yamuna_level').value) || 0;
  updated.weather.river_levels.yamuna.danger_level_m = parseFloat(document.getElementById('w_yamuna_danger').value) || 0;
  updated.weather.imd_alert = document.getElementById('w_imd_alert').value;

  document.querySelectorAll('#routesTableBody tr').forEach((tr) => {
    const idx = tr.querySelector('[data-route]').dataset.route;
    updated.evacuation_routes[idx].from = tr.querySelector('[data-field="from"]').value;
    updated.evacuation_routes[idx].to = tr.querySelector('[data-field="to"]').value;
    updated.evacuation_routes[idx].route = tr.querySelector('[data-field="route"]').value;
    updated.evacuation_routes[idx].distance_km = parseFloat(tr.querySelector('[data-field="distance_km"]').value) || 0;
    updated.evacuation_routes[idx].status = tr.querySelector('[data-field="status"]').value;
    updated.evacuation_routes[idx].road_condition = tr.querySelector('[data-field="road_condition"]').value;
  });

  const newContacts = {};
  document.querySelectorAll('#contactsTableBody tr').forEach((tr) => {
    const k = tr.querySelector('.contact-key').value.trim();
    const v = tr.querySelector('.contact-val').value.trim();
    if (k && v) newContacts[k] = v;
  });
  updated.control_rooms = newContacts;

  const statusEl = document.getElementById('dbStatus');
  statusEl.textContent = 'Saving changes...';
  try {
    const res = await fetch(`${API_BASE}/api/data/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    const result = await res.json();
    if (result.success) {
      currentDatabaseState = result.data;
      renderAgentKPIs();
      updateHeaderWeatherChip(result.data.weather);
      statusEl.textContent = '✅ Database updated! Agents will use these values.';
    } else {
      statusEl.textContent = `❌ Failed: ${result.error}`;
    }
  } catch {
    statusEl.textContent = '❌ Network error saving database.';
  }
}

async function resetDatabaseData() {
  if (!confirm('Reset district database to baseline defaults?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/data/reset`, { method: 'POST' });
    const result = await res.json();
    if (result.success) {
      currentDatabaseState = result.data;
      renderDatabaseForms(result.data);
      renderAgentKPIs();
      updateHeaderWeatherChip(result.data.weather);
      document.getElementById('dbStatus').textContent = '✅ Database reset to baseline defaults.';
    }
  } catch {
    document.getElementById('dbStatus').textContent = '❌ Failed to reset database.';
  }
}

/* ── Agent State Transitions ── */
function resetAllSections() {
  agentResultsCache = {};
  AGENTS.forEach((agent) => {
    document.getElementById(`section-${agent.id}`).className = 'agent-section';
    document.getElementById(`step-${agent.id}`).className = 'stepper-pill';
    const badge = document.getElementById(`status-${agent.id}`);
    badge.className = 'agent-status-badge status-waiting';
    badge.textContent = 'Standby';
    document.getElementById(`result-${agent.id}`).innerHTML =
      '<p class="standby-msg">Agent standing by for deployment...</p>';
    document.getElementById(`btn-pdf-${agent.id}`).disabled = true;
    document.getElementById(`btn-copy-${agent.id}`).disabled = true;
  });

  document.getElementById('step-coordinator').className = 'stepper-pill';
  const cBadge = document.getElementById('coord-status');
  cBadge.className = 'agent-status-badge status-waiting';
  cBadge.textContent = 'Standby';
  document.getElementById('coord-placeholder').hidden = false;
  document.getElementById('coord-sections-grid').hidden = true;
  document.getElementById('btn-rerun-coord').disabled = true;
  document.getElementById('btn-pdf-coord').disabled = true;
  document.getElementById('btn-pdf-full').disabled = true;
  applyViewMode();
}

function markAgentProcessing(id) {
  if (id === 'coordinator') {
    document.getElementById('step-coordinator').className = 'stepper-pill processing';
    const cBadge = document.getElementById('coord-status');
    cBadge.className = 'agent-status-badge status-processing';
    cBadge.innerHTML = '<span class="spinner"></span> Synthesizing';
    document.getElementById('coord-placeholder').hidden = false;
    document.getElementById('coord-placeholder').querySelector('h4').textContent =
      'Synthesizing Final Multi-Section Action Plan...';
    return;
  }
  document.getElementById(`section-${id}`).className = 'agent-section processing';
  document.getElementById(`step-${id}`).className = 'stepper-pill processing';
  const badge = document.getElementById(`status-${id}`);
  badge.className = 'agent-status-badge status-processing';
  badge.innerHTML = '<span class="spinner"></span> Analyzing';
  applyViewMode();
}

function markAgentComplete(id, result, modelUsed) {
  agentResultsCache[id] = result;
  if (id === 'coordinator') {
    document.getElementById('step-coordinator').className = 'stepper-pill complete';
    const cBadge = document.getElementById('coord-status');
    cBadge.className = 'agent-status-badge status-complete';
    cBadge.textContent = '✓ Complete';
    document.getElementById('coord-placeholder').hidden = true;
    document.getElementById('coord-sections-grid').hidden = false;
    renderCoordinatorSections(result);
    document.getElementById('btn-rerun-coord').disabled = false;
    document.getElementById('btn-pdf-coord').disabled = false;
    document.getElementById('btn-pdf-full').disabled = false;
    return;
  }

  document.getElementById(`section-${id}`).className = 'agent-section complete';
  document.getElementById(`step-${id}`).className = 'stepper-pill complete';
  const badge = document.getElementById(`status-${id}`);
  badge.className = 'agent-status-badge status-complete';
  badge.textContent = '✓ Complete';
  document.getElementById(`result-${id}`).innerHTML = marked.parse(result);
  if (modelUsed) {
    document.getElementById(`meta-${id}`).textContent = `Module ID: ${id.toUpperCase()} • Model: ${modelUsed}`;
  }
  document.getElementById(`btn-pdf-${id}`).disabled = false;
  document.getElementById(`btn-copy-${id}`).disabled = false;
  applyViewMode();
}

function markAgentError(id, error) {
  agentResultsCache[id] = `Agent error: ${error}`;
  if (id === 'coordinator') {
    document.getElementById('step-coordinator').className = 'stepper-pill error';
    const cBadge = document.getElementById('coord-status');
    cBadge.className = 'agent-status-badge status-error';
    cBadge.textContent = '✗ Error';
    document.getElementById('coord-placeholder').hidden = false;
    document.getElementById('coord-placeholder').querySelector('h4').textContent = `Coordinator Error: ${error}`;
    return;
  }

  document.getElementById(`section-${id}`).className = 'agent-section error';
  document.getElementById(`step-${id}`).className = 'stepper-pill error';
  const badge = document.getElementById(`status-${id}`);
  badge.className = 'agent-status-badge status-error';
  badge.textContent = '✗ Error';
  document.getElementById(`result-${id}`).textContent = `Agent error: ${error}`;
  applyViewMode();
}

/* ── Split Final Conclusion into Separate Executive Sections ── */
function renderCoordinatorSections(markdownText) {
  const sectionSlots = [
    { key: 'summary',       match: ['situation summary', 'overview'],          bodyId: 'conc-body-summary',       cardId: 'conc-summary' },
    { key: 'severity',      match: ['severity assessment', 'severity'],        bodyId: 'conc-body-severity',      cardId: 'conc-severity' },
    { key: 'immediate',     match: ['immediate actions', '0-6', '0–6'],        bodyId: 'conc-body-immediate',     cardId: 'conc-immediate' },
    { key: 'shortterm',     match: ['short-term', 'short term', '6-24', '6–24'], bodyId: 'conc-body-shortterm',   cardId: 'conc-shortterm' },
    { key: 'resources',     match: ['resource deployment', 'resources'],       bodyId: 'conc-body-resources',     cardId: 'conc-resources' },
    { key: 'medical',       match: ['medical response', 'hospital'],           bodyId: 'conc-body-medical',       cardId: 'conc-medical' },
    { key: 'communication', match: ['communication plan', 'communication'],    bodyId: 'conc-body-communication', cardId: 'conc-communication' },
    { key: 'command',       match: ['command structure', 'command'],           bodyId: 'conc-body-command',       cardId: 'conc-command' },
    { key: 'helplines',     match: ['helpline', 'control room'],               bodyId: 'conc-body-helplines',     cardId: 'conc-helplines' },
  ];

  // Clear all slots
  sectionSlots.forEach((slot) => {
    document.getElementById(slot.bodyId).innerHTML = '';
    document.getElementById(slot.cardId).hidden = false;
  });
  const extraRow = document.getElementById('conc-extra-row');
  extraRow.innerHTML = '';
  extraRow.hidden = true;

  // Parse markdown by ## headings
  const chunks = [];
  const regex = /^##\s+(.+)$/gm;
  let match;
  let lastIndex = 0;
  let lastTitle = null;

  while ((match = regex.exec(markdownText)) !== null) {
    if (lastTitle !== null) {
      chunks.push({ title: lastTitle, body: markdownText.slice(lastIndex, match.index).trim() });
    } else if (match.index > 0) {
      const preamble = markdownText.slice(0, match.index).trim();
      if (preamble) chunks.push({ title: 'SITUATION SUMMARY', body: preamble });
    }
    lastTitle = match[1].trim();
    lastIndex = match.index + match[0].length;
  }
  if (lastTitle !== null) {
    chunks.push({ title: lastTitle, body: markdownText.slice(lastIndex).trim() });
  }

  if (chunks.length === 0) {
    document.getElementById('conc-body-summary').innerHTML = marked.parse(markdownText);
    return;
  }

  const assignedKeys = new Set();
  chunks.forEach((chunk) => {
    const normalized = chunk.title.toLowerCase();
    const matchedSlot = sectionSlots.find(
      (s) => !assignedKeys.has(s.key) && s.match.some((kw) => normalized.includes(kw))
    );

    if (matchedSlot) {
      assignedKeys.add(matchedSlot.key);
      document.getElementById(matchedSlot.bodyId).innerHTML = marked.parse(chunk.body || '_No details provided._');
    } else {
      extraRow.hidden = false;
      const card = document.createElement('article');
      card.className = 'conclusion-card accent-cyan';
      card.innerHTML = `
        <div class="conc-card-head"><span class="conc-icon">📄</span><h4>${escapeHtml(chunk.title)}</h4></div>
        <div class="conc-card-body markdown-body">${marked.parse(chunk.body || '')}</div>
      `;
      extraRow.appendChild(card);
    }
  });

  // Hide any unused default slots so layout stays clean
  sectionSlots.forEach((slot) => {
    if (!assignedKeys.has(slot.key)) {
      document.getElementById(slot.cardId).hidden = true;
    }
  });
}

/* ── API Actions ── */
async function testConnection() {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('modelSelect').value;
  if (!apiKey && !groqEnvConfigured) {
    alert('Please enter your Groq API key (or configure GROQ_API_KEY in .env).');
    return;
  }

  const btn = document.getElementById('testBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Testing...';
  setStatus('Testing connection to Groq AI...', '');

  try {
    const res = await fetch(`${API_BASE}/api/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, model }),
    });
    const data = await res.json();
    if (data.success) {
      setStatus(`✅ ${data.message}`, 'success');
    } else {
      setStatus(`❌ Connection failed: ${data.error}`, 'error');
    }
  } catch (err) {
    setStatus(`❌ Network error: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Test Groq Link';
  }
}

async function startAnalysis() {
  const apiKey = document.getElementById('apiKey').value.trim();
  const scenario = document.getElementById('scenario').value.trim();
  const model = document.getElementById('modelSelect').value;
  const syncLive = document.getElementById('autoSyncWeather').checked;

  if (!apiKey && !groqEnvConfigured) {
    alert('Please enter your Groq API key (or set GROQ_API_KEY in .env).');
    return;
  }
  if (!scenario) {
    alert('Please enter an incident / disaster scenario.');
    return;
  }

  const btn = document.getElementById('analyzeBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Deploying Agents...';

  resetAllSections();
  markAgentProcessing(AGENTS[0].id);
  setStatus(`Agent 1/7: ${AGENTS[0].name} analyzing...`, '');

  try {
    const response = await fetch(`${API_BASE}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenario,
        api_key: apiKey,
        model,
        sync_live_weather: syncLive,
      }),
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || `Server error ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        let data;
        try {
          data = JSON.parse(line.slice(6));
        } catch {
          continue;
        }

        if (data.type === 'weather_synced' && data.weather) {
          if (currentDatabaseState) {
            currentDatabaseState.weather = data.weather;
            renderDatabaseForms(currentDatabaseState);
            renderAgentKPIs();
          }
          updateHeaderWeatherChip(data.weather);
          continue;
        }

        if (data.status === 'done') {
          setStatus('✅ All 7 AI agents completed analysis. Final Executive Conclusion ready in separate sections.', 'success');
          continue;
        }

        if (data.status === 'error' && !data.agent_id) {
          setStatus(`❌ Error: ${data.result}`, 'error');
          continue;
        }

        const agentId = data.agent_id;
        if (agentId === 'coordinator') {
          if (data.status === 'complete') {
            markAgentComplete('coordinator', data.result, data.model_used);
          } else {
            markAgentError('coordinator', data.result);
          }
        } else {
          if (data.status === 'complete') {
            markAgentComplete(agentId, data.result, data.model_used);
          } else {
            markAgentError(agentId, data.result);
          }

          const currentIdx = AGENTS.findIndex((a) => a.id === agentId);
          const nextIdx = currentIdx + 1;
          if (nextIdx < AGENTS.length) {
            markAgentProcessing(AGENTS[nextIdx].id);
            setStatus(`Agent ${nextIdx + 1}/7: ${AGENTS[nextIdx].name} analyzing...`, '');
          } else {
            markAgentProcessing('coordinator');
            setStatus('Agent 7/7: Crisis Coordinator synthesizing multi-section final plan...', '');
          }
        }
      }
    }
  } catch (err) {
    setStatus(`❌ Error: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '🚀 Deploy Multi-Agent Matrix';
  }
}

async function rerunSingleAgent(agentId) {
  const apiKey = document.getElementById('apiKey').value.trim();
  const scenario = document.getElementById('scenario').value.trim();
  const model = document.getElementById('modelSelect').value;

  if (!apiKey && !groqEnvConfigured) {
    alert('Please enter your Groq API key (or set GROQ_API_KEY in .env).');
    return;
  }
  if (!scenario) {
    alert('Please enter an incident / disaster scenario first.');
    return;
  }

  markAgentProcessing(agentId);
  setStatus(`Re-running ${agentId.toUpperCase()} agent...`, '');

  try {
    const res = await fetch(`${API_BASE}/api/analyze/${encodeURIComponent(agentId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenario,
        api_key: apiKey,
        model,
        prior_results: agentResultsCache,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.status === 'error') {
      throw new Error(data.result || data.error || 'Agent execution failed');
    }
    markAgentComplete(agentId, data.result, data.model_used);
    setStatus(`✅ ${data.agent_name} updated.`, 'success');
  } catch (err) {
    markAgentError(agentId, err.message);
    setStatus(`❌ ${agentId.toUpperCase()} failed: ${err.message}`, 'error');
  }
}

function copyAgentReport(agentId) {
  const text = agentResultsCache[agentId];
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    setStatus(`📋 Copied ${agentId.toUpperCase()} report to clipboard.`, 'success');
  });
}

/* ── PDF Exports ── */
function exportAgentPDF(agentId) {
  const rawResult = agentResultsCache[agentId];
  if (!rawResult) {
    alert('Report not ready yet.');
    return;
  }

  const agentObj =
    agentId === 'coordinator'
      ? { id: 'coordinator', icon: '🧠', name: 'Crisis Coordinator — Final Executive Action Plan' }
      : AGENTS.find((a) => a.id === agentId);

  const scenario = document.getElementById('scenario').value.trim() || 'Prayagraj Disaster Incident';
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const printContainer = document.getElementById('pdfPrintContainer');
  printContainer.style.display = 'block';
  printContainer.innerHTML = `
    <div style="padding: 28px; font-family: Arial, sans-serif; color: #1e293b; background: #fff; max-width: 800px; margin: 0 auto;">
      <div style="border-bottom: 3px solid #ef4444; padding-bottom: 12px; margin-bottom: 18px;">
        <h1 style="margin: 0; font-size: 19px; color: #0f172a; text-transform: uppercase;">PRAYAGRAJ DISTRICT DISASTER MANAGEMENT AUTHORITY</h1>
        <p style="margin: 4px 0 0; font-size: 12px; color: #64748b;">Multi-Agent Emergency Response Report</p>
      </div>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 18px; font-size: 12px;">
        <div><strong>Agent:</strong> ${escapeHtml(agentObj.icon)} ${escapeHtml(agentObj.name)}</div>
        <div><strong>Generated:</strong> ${escapeHtml(now)} IST</div>
        <div><strong>Scenario:</strong> ${escapeHtml(scenario)}</div>
      </div>
      <div style="font-size: 13px; line-height: 1.65;">${marked.parse(rawResult)}</div>
    </div>
  `;

  html2pdf()
    .set({
      margin: [0.4, 0.4, 0.4, 0.4],
      filename: `Prayagraj_${agentId}_Report_${Date.now()}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    })
    .from(printContainer)
    .save()
    .then(() => {
      printContainer.style.display = 'none';
    });
}

function exportFullUnifiedPDF() {
  if (!agentResultsCache.coordinator) {
    alert('Complete analysis matrix not ready yet.');
    return;
  }

  const scenario = document.getElementById('scenario').value.trim() || 'Prayagraj Disaster Incident';
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  let compiled = `
    <div style="margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px solid #3b82f6;">
      <h2 style="font-size: 16px; color: #1d4ed8;">🧠 FINAL EXECUTIVE CONCLUSION — CRISIS COORDINATOR</h2>
      <div style="font-size: 12px; line-height: 1.6;">${marked.parse(agentResultsCache.coordinator)}</div>
    </div>
  `;

  AGENTS.forEach((agent) => {
    if (agentResultsCache[agent.id]) {
      compiled += `
        <div style="margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px dashed #cbd5e1; page-break-inside: avoid;">
          <h3 style="font-size: 14px; color: #0f172a;">${escapeHtml(agent.icon)} ${escapeHtml(agent.name)}</h3>
          <div style="font-size: 12px; line-height: 1.6;">${marked.parse(agentResultsCache[agent.id])}</div>
        </div>
      `;
    }
  });

  const printContainer = document.getElementById('pdfPrintContainer');
  printContainer.style.display = 'block';
  printContainer.innerHTML = `
    <div style="padding: 28px; font-family: Arial, sans-serif; color: #1e293b; background: #fff; max-width: 800px; margin: 0 auto;">
      <div style="border-bottom: 4px solid #ef4444; padding-bottom: 12px; margin-bottom: 18px;">
        <h1 style="margin: 0; font-size: 20px; color: #0f172a;">PRAYAGRAJ DISASTER MANAGEMENT — UNIFIED DOSSIER</h1>
        <p style="margin: 4px 0 0; font-size: 12px; color: #ef4444; font-weight: 700;">7-AGENT RESPONSE MATRIX &amp; DISTRICT MAGISTRATE ACTION PLAN</p>
      </div>
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 18px; font-size: 12px;">
        <div><strong>Generated:</strong> ${escapeHtml(now)} IST</div>
        <div><strong>Scenario:</strong> ${escapeHtml(scenario)}</div>
      </div>
      ${compiled}
    </div>
  `;

  html2pdf()
    .set({
      margin: [0.4, 0.4, 0.4, 0.4],
      filename: `Prayagraj_FULL_DISASTER_REPORT_${Date.now()}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    })
    .from(printContainer)
    .save()
    .then(() => {
      printContainer.style.display = 'none';
    });
}

document.addEventListener('DOMContentLoaded', initApp);
