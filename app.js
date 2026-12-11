"use strict";

const appContent = document.querySelector("#app-content");
const nav = document.querySelector("#primary-nav");
const locationSelect = document.querySelector("#site-select");
const modalRoot = document.querySelector("#modal-root");
const toastRegion = document.querySelector("#toast-region");
const breadcrumbCurrent = document.querySelector("#breadcrumb-current");
const themeToggle = document.querySelector("#theme-toggle");
const modeBadge = document.querySelector("#mode-badge");

const state = {
  view: "control",
  site: "devin",
  horizon: 6,
  validationResult: null,
  planStatus: "pending",
  planApprovedAt: null,
  scenarioTimeUtc: Date.parse("2026-11-26T19:00:00Z"),
  devinDataStatus: "loading",
  devinRecords: [],
  devinDataError: "",
  devinObservedQCount: 0,
  devinObservedHCount: 0,
  devinEstimatedQCount: 0,
  devinEstimatedHCount: 0,
  persistenceScores: null,
  longHistoryStatus: "loading",
  longHistoryRecords: [],
  longHistoryError: "",
  longHistoryVariable: "q",
};

const DEVIN_DATA_URL = "./data/devin_2025_wide.csv";
const DEVIN_LONG_HISTORY_URL = "./data/devin_long_history.csv";
const DEVIN_EXPECTED_HOURS = 8760;
const HOUR_MS = 60 * 60 * 1000;
const DEVIN_YEAR_START = Date.parse("2025-01-01T00:00:00Z");
const THEME_STORAGE_KEY = "aihydro-theme";
const DEMO_PLAN = {
  id: "PLK-DEMO-041",
  createdAt: Date.parse("2026-11-26T19:05:00Z"),
  startAt: Date.parse("2026-11-26T21:00:00Z"),
  durationMinutes: 45,
  cycles: 1,
  impactLabel: "Synthetic example · +1.8%",
};
const DEMO_RULES = {
  maxCycles: 1,
  minDurationMinutes: 15,
  maxDurationMinutes: 60,
  maxLeadHours: 24,
};
const DEMO_SCENARIOS = [
  {
    id: "baseline",
    label: "No change",
    cycles: 0,
    durationMinutes: 0,
    impact: "Reference state",
    description: "No manipulation proposed.",
  },
  {
    id: "proposed",
    label: "Example proposal",
    cycles: DEMO_PLAN.cycles,
    durationMinutes: DEMO_PLAN.durationMinutes,
    impact: DEMO_PLAN.impactLabel,
    description: "Synthetic plan; not a hydraulic calculation.",
  },
  {
    id: "alternative",
    label: "Alternative",
    cycles: 1,
    durationMinutes: 30,
    impact: "Impact not assessed",
    description: "Variant for comparison after model completion.",
  },
];

const viewNames = {
  control: "Control center",
  assets: "Assets",
  plans: "Plans",
  execution: "Execution",
  diagram: "Flow diagram",
};

const assets = [
  {
    name: "Navigation lock · left",
    type: "Navigation lock",
    status: "Ready",
    tone: "ok",
    reading: "Level 131.42 m above sea level",
    updated: "4 min ago",
  },
  {
    name: "Navigation lock · right",
    type: "Navigation lock",
    status: "Scheduled cycle",
    tone: "warn",
    reading: "Level 131.38 m above sea level",
    updated: "4 min ago",
  },
  {
    name: "Turbine TG1",
    type: "Turbine",
    status: "In operation",
    tone: "ok",
    reading: "Output 88 MW",
    updated: "2 min ago",
  },
  {
    name: "Turbine TG2",
    type: "Turbine",
    status: "In operation",
    tone: "ok",
    reading: "Output 92 MW",
    updated: "2 min ago",
  },
];

const icons = {
  grid: '<svg viewBox="0 0 20 20"><rect x="2.5" y="2.5" width="6" height="6" rx="1"/><rect x="11.5" y="2.5" width="6" height="6" rx="1"/><rect x="2.5" y="11.5" width="6" height="6" rx="1"/><rect x="11.5" y="11.5" width="6" height="6" rx="1"/></svg>',
  layers: '<svg viewBox="0 0 20 20"><path d="m10 2.5 7.5 4L10 10.5l-7.5-4 7.5-4Z"/><path d="m2.5 10 7.5 4 7.5-4M2.5 13.5l7.5 4 7.5-4"/></svg>',
  clipboard: '<svg viewBox="0 0 20 20"><rect x="4" y="4.5" width="12" height="13" rx="2"/><path d="M7.5 4.5v-2h5v2M7 9h6M7 12.5h6M7 16h3"/></svg>',
  activity: '<svg viewBox="0 0 20 20"><path d="M2 10h3.5l2.2-5 4.1 10 2.2-5H18"/></svg>',
  map: '<svg viewBox="0 0 20 20"><path d="m2.5 4.5 5-2 5 2 5-2v13l-5 2-5-2-5 2v-13Z"/><path d="M7.5 2.5v13M12.5 4.5v13"/></svg>',
};

document.querySelectorAll("[data-icon]").forEach((el) => {
  el.innerHTML = icons[el.dataset.icon] || "";
});

function formatNumber(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function currentClock() {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

function updateClock() {
  document.querySelector("#utc-clock").textContent = `UTC ${currentClock()}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "info" ? " info" : ""}`;
  toast.textContent = message;
  toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 3800);
}

function formatValue(value, fractionDigits = 1) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

function formatUtc(timestamp, includeDate = true) {
  const options = {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  if (includeDate) {
    options.day = "2-digit";
    options.month = "2-digit";
    options.year = "numeric";
  }
  return new Intl.DateTimeFormat("en-US", options).format(new Date(timestamp));
}

function getSavedTheme() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch (error) {
    console.warn("The theme could not be loaded from local storage.", error);
    return "light";
  }
}

function applyTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = selectedTheme;
  themeToggle.setAttribute("aria-pressed", String(selectedTheme === "dark"));
  themeToggle.setAttribute(
    "aria-label",
    selectedTheme === "light" ? "Switch to dark theme" : "Switch to light theme",
  );
  themeToggle.title =
    selectedTheme === "light" ? "Switch to dark theme" : "Switch to light theme";
  document.querySelector("#theme-icon").textContent = selectedTheme === "light" ? "☾" : "☀";
  document.querySelector('meta[name="theme-color"]').content =
    selectedTheme === "light" ? "#ffffff" : "#0b121a";
}

function toggleTheme() {
  const nextTheme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(nextTheme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch (error) {
    console.warn("The theme change could not be saved.", error);
  }
}

function updateModeBadge() {
  modeBadge.textContent =
    state.site === "devin" ? "ARCHIVE · NOT LIVE" : "DEMO · SYNTHETIC";
}

function latestDevinRecord(field = "q") {
  const qualityField = field === "q" ? "qualityQ" : "qualityH";
  for (let index = state.devinRecords.length - 1; index >= 0; index -= 1) {
    if (
      state.devinRecords[index][field] !== null &&
      state.devinRecords[index][qualityField] === "measured"
    ) {
      return state.devinRecords[index];
    }
  }
  return null;
}

function scorePersistenceBaseline(records, leadHours) {
  let absoluteError = 0;
  let squaredError = 0;
  let bias = 0;
  let sampleCount = 0;

  for (let issueIndex = 0; issueIndex + leadHours < records.length; issueIndex += 1) {
    const issue = records[issueIndex];
    const target = records[issueIndex + leadHours];
    if (
      issue.qualityQ !== "measured" ||
      target.qualityQ !== "measured" ||
      issue.q === null ||
      target.q === null
    ) {
      continue;
    }

    const error = issue.q - target.q;
    absoluteError += Math.abs(error);
    squaredError += error ** 2;
    bias += error;
    sampleCount += 1;
  }

  if (sampleCount === 0) return null;
  return {
    leadHours,
    sampleCount,
    mae: absoluteError / sampleCount,
    rmse: Math.sqrt(squaredError / sampleCount),
    bias: bias / sampleCount,
  };
}

function calculatePersistenceScores(records) {
  return [3, 6, 24].map((leadHours) =>
    scorePersistenceBaseline(records, leadHours),
  );
}

function persistenceForecast(issueRecord, horizonHours) {
  return Array.from({ length: horizonHours + 1 }, (_, leadTimeHours) => ({
    issue_time_utc: new Date(issueRecord.timestamp).toISOString(),
    valid_time_utc: new Date(
      issueRecord.timestamp + leadTimeHours * HOUR_MS,
    ).toISOString(),
    lead_time_h: leadTimeHours,
    variable_id: "devin_prietok_forecast_m3s",
    value: issueRecord.q,
    unit: "m3/s",
    source_system: "AIHydroHUB · persistence baseline",
    quality_flag: "baseline",
  }));
}

function fillMissingHourlyValues(records, field) {
  const qualityField = `quality${field.toUpperCase()}`;
  const nextObserved = new Array(records.length);
  let nextIndex = -1;
  for (let index = records.length - 1; index >= 0; index -= 1) {
    if (records[index][field] !== null) nextIndex = index;
    nextObserved[index] = nextIndex;
  }

  let previousIndex = -1;
  records.forEach((record, index) => {
    if (record[field] !== null) {
      record[qualityField] = "measured";
      previousIndex = index;
      return;
    }

    const followingIndex = nextObserved[index];
    if (previousIndex === -1 && followingIndex === -1) {
      throw new Error(`The archive contains no usable ${field} measurements.`);
    }

    if (previousIndex !== -1 && followingIndex !== -1) {
      const previous = records[previousIndex];
      const following = records[followingIndex];
      const fraction =
        (record.timestamp - previous.timestamp) /
        (following.timestamp - previous.timestamp);
      record[field] =
        previous[field] + fraction * (following[field] - previous[field]);
    } else {
      const nearest = records[previousIndex !== -1 ? previousIndex : followingIndex];
      record[field] = nearest[field];
    }
    record[qualityField] = "estimated";
  });
}

function completeHourlyGrid(observedRecords) {
  const observedByTimestamp = new Map();
  for (const record of observedRecords) {
    if (
      record.timestamp < DEVIN_YEAR_START ||
      record.timestamp >= DEVIN_YEAR_START + DEVIN_EXPECTED_HOURS * HOUR_MS ||
      record.timestamp % HOUR_MS !== 0
    ) {
      throw new Error("The hourly archive contains a timestamp outside 2025 or outside the hourly grid.");
    }
    observedByTimestamp.set(record.timestamp, record);
  }

  const records = Array.from({ length: DEVIN_EXPECTED_HOURS }, (_, index) => {
    const timestamp = DEVIN_YEAR_START + index * HOUR_MS;
    const observed = observedByTimestamp.get(timestamp);
    return {
      timestamp,
      q: observed?.q ?? null,
      h: observed?.h ?? null,
      sourceSystem: "DanubeHIS · SK5127_HYDRO",
      qUnit: "m³/s",
      hUnit: "cm",
      qualityQ: observed?.q === null || !observed ? "missing" : "measured",
      qualityH: observed?.h === null || !observed ? "missing" : "measured",
    };
  });
  fillMissingHourlyValues(records, "q");
  fillMissingHourlyValues(records, "h");
  return records;
}

function coverageStripSvg() {
  if (state.devinDataStatus !== "ready") {
    const message =
      state.devinDataStatus === "error"
        ? `Annual coverage cannot be displayed: ${state.devinDataError}`
        : "Loading annual coverage…";
    return `<div class="chart-loading" role="${state.devinDataStatus === "error" ? "alert" : "status"}">${escapeHtml(message)}</div>`;
  }
  const runs = [];
  let start = 0;
  for (let index = 1; index <= state.devinRecords.length; index += 1) {
    if (
      index === state.devinRecords.length ||
      state.devinRecords[index].qualityQ !== state.devinRecords[start].qualityQ
    ) {
      runs.push({
        start,
        length: index - start,
        quality: state.devinRecords[start].qualityQ,
      });
      start = index;
    }
  }
  const segments = runs
    .map(
      (run) =>
        `<rect class="coverage-strip-${run.quality}" x="${run.start}" y="2" width="${run.length}" height="12" rx="1"/>`,
    )
    .join("");
  return `<svg class="coverage-strip" viewBox="0 0 ${DEVIN_EXPECTED_HOURS} 16" role="img" aria-label="Annual hourly Q coverage: ${formatNumber(state.devinObservedQCount)} measured and ${formatNumber(state.devinEstimatedQCount)} estimated hours.">${segments}</svg>`;
}

async function loadDevinData() {
  state.devinDataStatus = "loading";
  state.devinRecords = [];
  state.devinDataError = "";
  state.devinObservedQCount = 0;
  state.devinObservedHCount = 0;
  state.devinEstimatedQCount = 0;
  state.devinEstimatedHCount = 0;
  state.persistenceScores = null;
  render();
  try {
    const response = await fetch(DEVIN_DATA_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`The data file could not be loaded (HTTP ${response.status}).`);
    }

    const lines = (await response.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const headers = lines.shift().split(",");
    const timeIndex = headers.indexOf("time_utc");
    const qIndex = headers.indexOf("Q");
    const hIndex = headers.indexOf("h");
    if (timeIndex === -1 || qIndex === -1 || hIndex === -1) {
      throw new Error("CSV does not contain the expected time_utc, Q and h columns.");
    }

    const records = [];
    let previousTimestamp = -Infinity;
    for (const [lineNumber, line] of lines.entries()) {
      if (!line.trim()) continue;
      const columns = line.split(",");
      const timestamp = Date.parse(columns[timeIndex]);
      if (!Number.isFinite(timestamp) || timestamp <= previousTimestamp) {
        throw new Error(`Invalid or unordered timestamp in row ${lineNumber + 2}.`);
      }

      const parseValue = (columnIndex, columnName) => {
        const raw = columns[columnIndex] ? columns[columnIndex].trim() : "";
        if (!raw) return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) {
          throw new Error(`Non-numeric ${columnName} value in row ${lineNumber + 2}.`);
        }
        return value;
      };

      records.push({
        timestamp,
        q: parseValue(qIndex, "Q"),
        h: parseValue(hIndex, "h"),
      });
      previousTimestamp = timestamp;
    }

    if (records.length === 0 || !records.some((record) => record.q !== null)) {
      throw new Error("CSV contains no usable discharge Q measurements.");
    }

    state.devinObservedQCount = records.filter((record) => record.q !== null).length;
    state.devinObservedHCount = records.filter((record) => record.h !== null).length;
    state.devinRecords = completeHourlyGrid(records);
    state.persistenceScores = calculatePersistenceScores(state.devinRecords);
    state.devinEstimatedQCount = state.devinRecords.filter(
      (record) => record.qualityQ === "estimated",
    ).length;
    state.devinEstimatedHCount = state.devinRecords.filter(
      (record) => record.qualityH === "estimated",
    ).length;
    state.devinDataStatus = "ready";
    render();
  } catch (error) {
    state.devinDataStatus = "error";
    state.devinDataError = error instanceof Error ? error.message : String(error);
    render();
    showToast(`The Devín archive could not be loaded: ${state.devinDataError}`, "info");
  }
}

async function loadLongHistory() {
  state.longHistoryStatus = "loading";
  state.longHistoryRecords = [];
  state.longHistoryError = "";
  render();
  try {
    const response = await fetch(DEVIN_LONG_HISTORY_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`The monthly archive could not be loaded (HTTP ${response.status}).`);
    }
    const lines = (await response.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const headers = lines.shift().split(",");
    const indexes = Object.fromEntries(
      ["period_month", "Q_m3s", "h_cm", "q_coverage_pct", "h_coverage_pct", "source_resolution", "quality_q", "quality_h", "source"]
        .map((column) => [column, headers.indexOf(column)]),
    );
    if (Object.values(indexes).some((index) => index === -1)) {
      throw new Error("The monthly CSV does not contain the expected columns.");
    }

    const records = [];
    let previousMonth = "";
    for (const [lineNumber, line] of lines.entries()) {
      if (!line.trim()) continue;
      const columns = line.split(",");
      const month = columns[indexes.period_month];
      if (!/^\d{4}-\d{2}$/.test(month) || month <= previousMonth) {
        throw new Error(`Invalid or unordered month in row ${lineNumber + 2}.`);
      }
      const numeric = (column) => {
        const raw = columns[indexes[column]]?.trim() ?? "";
        if (!raw) return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) {
          throw new Error(`Non-numeric ${column} value in row ${lineNumber + 2}.`);
        }
        return value;
      };
      records.push({
        month,
        timestamp: Date.parse(`${month}-15T00:00:00Z`),
        q: numeric("Q_m3s"),
        h: numeric("h_cm"),
        qCoverage: numeric("q_coverage_pct"),
        hCoverage: numeric("h_coverage_pct"),
        resolution: columns[indexes.source_resolution],
        qualityQ: columns[indexes.quality_q],
        qualityH: columns[indexes.quality_h],
        source: columns[indexes.source],
      });
      if (!Number.isFinite(records[records.length - 1].timestamp)) {
        throw new Error(`Invalid month in row ${lineNumber + 2}.`);
      }
      previousMonth = month;
    }
    if (!records.some((record) => record.month === "1950-01") ||
        !records.some((record) => record.month === "2005-12")) {
      throw new Error("The monthly archive must cover the synthetic period 1950–2005.");
    }
    state.longHistoryRecords = records;
    state.longHistoryStatus = "ready";
    render();
  } catch (error) {
    state.longHistoryStatus = "error";
    state.longHistoryError = error instanceof Error ? error.message : String(error);
    render();
  }
}

function planStatusText() {
  if (state.planStatus === "approved") return "Approved · simulation";
  if (state.planStatus === "rejected") return "Returned for revision";
  return "Awaiting approval";
}

function heading(eyebrow, title, description, actions = "") {
  return `
    <div class="page-heading">
      <div>
        <div class="eyebrow"><span class="eyebrow-mark"></span>${eyebrow}</div>
        <h1>${title}</h1>
        <p class="page-description">${description}</p>
      </div>
      ${actions ? `<div class="heading-actions">${actions}</div>` : ""}
    </div>`;
}

function simulationCallout(site = state.site) {
  if (site === "devin") {
    const detail =
      state.devinDataStatus === "ready"
        ? `DanubeHIS archive for 2025: ${formatNumber(state.devinObservedQCount)} hours are measured and ${formatNumber(state.devinEstimatedQCount)} missing hours are marked as estimates. These are not live data.`
        : state.devinDataStatus === "error"
          ? `The local data archive could not be loaded: ${escapeHtml(state.devinDataError)}`
          : "Loading the local hourly DanubeHIS archive for 2025.";
    return `
      <div class="simulation-callout archive-callout" role="${state.devinDataStatus === "error" ? "alert" : "note"}">
        <span class="callout-icon" aria-hidden="true">${state.devinDataStatus === "error" ? "!" : "◷"}</span>
        <div>
          <strong>Archived measurements · not live data</strong>
          <p>${detail}</p>
        </div>
        <span class="callout-label">DANUBEHIS · 2025</span>
      </div>`;
  }
  const scenarioTime = formatUtc(state.scenarioTimeUtc);
  return `
    <div class="simulation-callout" role="note">
      <span class="callout-icon" aria-hidden="true">!</span>
      <div>
        <strong>Example environment — no live operational data is connected</strong>
        <p>All displayed values and plans are synthetic. Scenario time: ${scenarioTime} UTC. The prototype does not send commands to equipment.</p>
      </div>
      <span class="callout-label">SCENARIO · UTC</span>
    </div>`;
}

function metrics() {
  if (state.site === "devin") {
    const latest = latestDevinRecord();
    const latestLevel = latestDevinRecord("h");
    const coverage = (state.devinObservedQCount / DEVIN_EXPECTED_HOURS) * 100;
    const hasData = state.devinDataStatus === "ready" && latest;
    const currentQ = hasData ? formatValue(latest.q) : "—";
    const hasLevel = state.devinDataStatus === "ready" && latestLevel;
    const currentH = hasLevel ? formatValue(latestLevel.h, 0) : "—";
    const timestamp =
      hasData
        ? `${formatUtc(latest.timestamp)} UTC`
        : state.devinDataStatus === "error"
          ? "Archive could not be loaded"
          : "Loading archive";
    const levelTimestamp = hasLevel
      ? `${formatUtc(latestLevel.timestamp)} UTC`
      : timestamp;
    const coverageFoot =
      state.devinDataStatus === "ready"
        ? `${formatNumber(state.devinObservedQCount)} measured · ${formatNumber(state.devinEstimatedQCount)} estimated`
        : state.devinDataStatus === "error"
          ? "Data file unavailable"
          : "Loading archive";
    const baselineScore = state.persistenceScores?.find(
      (score) => score?.leadHours === state.horizon,
    );
    const cards = [
      ["Latest discharge Q", currentQ, "m³/s", timestamp, "◉", "neutral"],
      ["Latest water level h", currentH, "cm", levelTimestamp, "⌁", "neutral"],
      [
        `Baseline Q · +${state.horizon} h`,
        currentQ,
        "m³/s",
        baselineScore
          ? `MAE ${formatValue(baselineScore.mae)} m³/s · historical test`
          : "Persistence · not an AI forecast",
        "↗",
        "neutral",
      ],
      ["Measured Q coverage · 2025", state.devinDataStatus === "ready" ? `${formatValue(coverage)} %` : "—", "", coverageFoot, "▦", "neutral"],
    ];
    return `<section class="metrics-grid" aria-label="Key indicators">${cards
      .map(
        ([label, value, unit, foot, icon, tone]) => `
          <article class="metric-card">
            <div class="metric-head"><span>${label}</span><span class="metric-symbol" aria-hidden="true">${icon}</span></div>
            <div class="metric-value-row"><strong class="metric-value">${value}</strong><span class="metric-unit">${unit}</span></div>
            <div class="metric-foot"><span class="${tone}">•</span>${foot}</div>
          </article>`,
      )
      .join("")}</section>`;
  }

  const cards = [
    ["Discharge · VDG (example)", "1 742", "m³/s", "synthetic value · not telemetry", "◉", "neutral"],
    ["VDG forecast · +6 h", "1 808", "m³/s", "simulated estimate · not validated", "↗", "positive"],
    ["Locks · ready", "3 / 4", "", "synthetic state · 1 cycle in example", "▤", "neutral"],
    ["Turbine output · VDG", "180", "MW", "synthetic sum TG1 + TG2", "ϟ", "neutral"],
  ];

  return `<section class="metrics-grid" aria-label="Key indicators">
    ${cards
      .map(
        ([label, value, unit, foot, icon, tone]) => `
          <article class="metric-card">
            <div class="metric-head"><span>${label}</span><span class="metric-symbol" aria-hidden="true">${icon}</span></div>
            <div class="metric-value-row"><strong class="metric-value">${value}</strong><span class="metric-unit">${unit}</span></div>
            <div class="metric-foot"><span class="${tone}">${label.includes("Forecast") ? "◇" : "•"}</span>${foot}</div>
          </article>`,
      )
      .join("")}
  </section>`;
}

// Null points or a null segment class leave a gap; isolated points stay visible.
function chartSeriesSvg(points, segmentClass) {
  const markup = [];
  const connected = new Set();
  let activeClass = "";
  let activePath = "";
  const coordinates = (point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  const finishPath = () => {
    if (activePath) {
      markup.push(`<path class="${activeClass}" d="${activePath}"/>`);
    }
    activePath = "";
  };

  points.forEach((point, index) => {
    const previous = points[index - 1];
    const className = previous && point ? segmentClass(previous, point) : null;
    if (!className) {
      finishPath();
      return;
    }
    if (!activePath || className !== activeClass) {
      finishPath();
      activeClass = className;
      activePath = `M${coordinates(previous)}`;
    }
    activePath += ` L${coordinates(point)}`;
    connected.add(index - 1);
    connected.add(index);
  });
  finishPath();

  points.forEach((point, index) => {
    if (point && !connected.has(index)) {
      markup.push(`<circle class="${point.className} chart-point" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3"><title>${escapeHtml(point.label)}</title></circle>`);
    }
  });
  return markup.join("");
}

function makeDevinChartSvg() {
  if (state.devinDataStatus !== "ready") {
    const message =
      state.devinDataStatus === "error"
        ? `Archive could not be loaded: ${state.devinDataError}`
        : "Loading DanubeHIS measurements…";
    const role = state.devinDataStatus === "error" ? "alert" : "status";
    return `<div class="chart-loading" role="${role}">${escapeHtml(message)}</div>`;
  }

  const latest = latestDevinRecord();
  if (!latest) {
    return '<div class="chart-loading" role="alert">The archive contains no usable Q measurements.</div>';
  }

  const width = 720;
  const height = 213;
  const left = 43;
  const right = 12;
  const top = 14;
  const bottom = 27;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const horizonMs = state.horizon * HOUR_MS;
  const historyStart = latest.timestamp - 24 * HOUR_MS;
  const forecastEnd = latest.timestamp + horizonMs;
  const history = state.devinRecords.filter(
    (record) =>
      record.q !== null &&
      record.timestamp >= historyStart &&
      record.timestamp <= latest.timestamp,
  );
  const values = history.map((record) => record.q);
  const range = Math.max(...values) - Math.min(...values);
  const padding = Math.max(range * 0.14, 8);
  const axisMin = Math.min(...values) - padding;
  const axisMax = Math.max(...values) + padding;
  const x = (timestamp) =>
    left + ((timestamp - historyStart) / (forecastEnd - historyStart)) * plotWidth;
  const y = (value) => top + (1 - (value - axisMin) / (axisMax - axisMin)) * plotHeight;
  const historyMarkup = chartSeriesSvg(
    history.map((record) => ({
      record,
      x: x(record.timestamp),
      y: y(record.q),
      className: record.qualityQ === "estimated" ? "chart-line-estimated" : "chart-line-observed",
      label: `${formatUtc(record.timestamp)} UTC · ${record.qualityQ === "estimated" ? "Estimated" : "Measured"} Q: ${record.q} m³/s`,
    })),
    (previous, point) => {
      if (point.record.timestamp - previous.record.timestamp !== HOUR_MS) return null;
      return previous.record.qualityQ === "estimated" || point.record.qualityQ === "estimated"
        ? "chart-line-estimated"
        : "chart-line-observed";
    },
  );

  const grids = [0, 1, 2, 3].map((index) => {
    const gridY = top + (plotHeight / 3) * index;
    const labelValue = axisMax - ((axisMax - axisMin) / 3) * index;
    return `<g><line class="chart-grid" x1="${left}" y1="${gridY}" x2="${width - right}" y2="${gridY}"/><text class="chart-axis-label" x="0" y="${gridY + 3}">${formatNumber(labelValue)}</text></g>`;
  });
  const timeLabels = [
    { timestamp: historyStart, label: "−24 h", anchor: "start" },
    { timestamp: latest.timestamp - 12 * HOUR_MS, label: "−12 h", anchor: "middle" },
    { timestamp: latest.timestamp, label: "0 h", anchor: "middle" },
    { timestamp: forecastEnd, label: `+${state.horizon} h`, anchor: "end" },
  ]
    .map(
      (item) =>
        `<text class="chart-axis-label" text-anchor="${item.anchor}" x="${x(item.timestamp)}" y="${height - 5}">${item.label}</text>`,
    )
    .join("");
  const issueX = x(latest.timestamp);
  const issueY = y(latest.q);
  const baseline = persistenceForecast(latest, state.horizon)
    .slice(1)
    .map(
      (point, index) =>
        `${index === 0 ? `M${issueX.toFixed(1)},${issueY.toFixed(1)} L` : "L"}${x(Date.parse(point.valid_time_utc)).toFixed(1)},${y(point.value).toFixed(1)}`,
    )
    .join(" ");

  return `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Hourly measurements and marked estimates of discharge at Devín over the latest 24 hours and a naive persistence baseline for the next ${state.horizon} hours. Latest measurement ${formatValue(latest.q)} cubic metres per second at ${formatUtc(latest.timestamp)} UTC.">
      ${grids.join("")}
      ${historyMarkup}
      <path class="chart-line-forecast" d="${baseline}"/>
      <line class="chart-event-line" x1="${issueX}" y1="${top}" x2="${issueX}" y2="${top + plotHeight}"/>
      <circle class="chart-event-dot" cx="${issueX}" cy="${issueY}" r="4"/>
      ${timeLabels}
    </svg>`;
}

function makeSyntheticChartSvg() {
  const width = 720;
  const height = 213;
  const left = 43;
  const right = 12;
  const top = 14;
  const bottom = 27;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const count = state.horizon === 3 ? 13 : state.horizon === 6 ? 25 : 49;
  const values = Array.from({ length: count }, (_, index) => {
    const x = index / (count - 1);
    const wave = Math.sin(x * 6.2 + 0.35) * 0.105 + Math.sin(x * 12.8) * 0.033;
    const trend = x * (state.site === "devin" ? 0.19 : 0.12);
    const surge = Math.exp(-Math.pow((x - 0.77) / 0.13, 2)) * 0.075;
    return 0.36 + wave + trend + surge;
  });
  const forecastStart = Math.max(2, Math.floor(count * 0.62));
  const forecast = values.map((value, index) => {
    const drift = Math.max(0, index - forecastStart) / count;
    return value + (index >= forecastStart ? Math.sin(index * 0.55) * 0.024 + drift * 0.34 : 0);
  });
  const y = (value) => top + (1 - (value - 0.18) / 0.76) * plotHeight;
  const x = (index) => left + (index / (count - 1)) * plotWidth;
  const observedPath = values
    .slice(0, forecastStart + 1)
    .map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`)
    .join(" ");
  const forecastPath = forecast
    .slice(forecastStart)
    .map((value, index) => `${index === 0 ? "M" : "L"}${x(index + forecastStart).toFixed(1)},${y(value).toFixed(1)}`)
    .join(" ");
  const fillPath = `${observedPath} L${x(forecastStart).toFixed(1)},${(top + plotHeight).toFixed(1)} L${left},${(top + plotHeight).toFixed(1)} Z`;
  const grids = [0, 1, 2, 3].map((index) => {
    const gy = top + (plotHeight / 3) * index;
    const labelValue = state.site === "devin" ? 1900 - index * 180 : 2100 - index * 190;
    return `<g><line class="chart-grid" x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}"/><text class="chart-axis-label" x="0" y="${gy + 3}">${formatNumber(labelValue)}</text></g>`;
  });
  const timeLabels =
    state.horizon === 3
      ? ["now", "+1 h", "+2 h", "+3 h"]
      : state.horizon === 6
        ? ["now", "+2 h", "+4 h", "+6 h"]
        : ["now", "+6 h", "+12 h", "+18 h", "+24 h"];
  const timeMarkup = timeLabels
    .map((label, index) => {
      const position = left + (plotWidth / (timeLabels.length - 1)) * index;
      return `<text class="chart-axis-label" text-anchor="${index === 0 ? "start" : index === timeLabels.length - 1 ? "end" : "middle"}" x="${position}" y="${height - 5}">${label}</text>`;
    })
    .join("");
  const eventX = x(Math.min(forecastStart, Math.floor(count * 0.76)));
  const eventY = y(values[Math.min(forecastStart, Math.floor(count * 0.76))]);
  const accessibleSummary =
    state.site === "devin"
      ? `Simulated discharge graph for the Devín profile over a ${state.horizon}-hour horizon.`
      : `Simulated discharge and operational signal graph for VDG over a ${state.horizon}-hour horizon.`;

  return `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${accessibleSummary}">
      <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#4fd1bd" stop-opacity=".16"/><stop offset="100%" stop-color="#4fd1bd" stop-opacity="0"/></linearGradient></defs>
      ${grids.join("")}
      <path class="chart-fill" d="${fillPath}"/>
      <path class="chart-line-observed" d="${observedPath}"/>
      <path class="chart-line-forecast" d="${forecastPath}"/>
      <line class="chart-event-line" x1="${eventX}" y1="${top}" x2="${eventX}" y2="${top + plotHeight}"/>
      <circle class="chart-event-dot" cx="${eventX}" cy="${eventY}" r="4"/>
      ${timeMarkup}
    </svg>`;
}

function makeChartSvg() {
  return state.site === "devin" ? makeDevinChartSvg() : makeSyntheticChartSvg();
}

function makeLongHistoryChartSvg() {
  if (state.longHistoryStatus !== "ready") {
    const message =
      state.longHistoryStatus === "error"
        ? `The monthly archive could not be loaded: ${state.longHistoryError}`
        : "Loading monthly historical data…";
    return `<div class="chart-loading" role="${state.longHistoryStatus === "error" ? "alert" : "status"}">${escapeHtml(message)}</div>`;
  }

  const records = state.longHistoryRecords;
  const variable = state.longHistoryVariable;
  const unit = variable === "q" ? "m³/s" : "cm";
  const values = records
    .map((record) => record[variable])
    .filter((value) => value !== null);
  if (values.length === 0) {
    return '<div class="chart-loading" role="status">No monthly values are available for this variable.</div>';
  }
  const width = 1080;
  const height = 270;
  const left = 55;
  const right = 18;
  const top = 16;
  const bottom = 34;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const firstTimestamp = records[0].timestamp;
  const lastTimestamp = records[records.length - 1].timestamp;
  const valueMin = Math.min(...values);
  const valueMax = Math.max(...values);
  const padding = Math.max((valueMax - valueMin) * 0.08, 1);
  const axisMin = valueMin - padding;
  const axisMax = valueMax + padding;
  const x = (timestamp) =>
    left + ((timestamp - firstTimestamp) / (lastTimestamp - firstTimestamp)) * plotWidth;
  const y = (value) => top + (1 - (value - axisMin) / (axisMax - axisMin)) * plotHeight;
  const lineClasses = {
    synthetic_monthly: "history-line-synthetic",
    monthly_from_daily: "history-line-daily",
    monthly_from_hourly: "history-line-hourly",
  };
  const qualityField = variable === "q" ? "qualityQ" : "qualityH";
  const historyMarkup = chartSeriesSvg(
    records.map((record) => {
      if (record[variable] === null) return null;
      const [year, month] = record.month.split("-").map(Number);
      const partialClass = record[qualityField] === "partial" ? " history-line-partial" : "";
      const qualityLabel = record.resolution === "synthetic_monthly"
        ? "Synthetic illustration"
        : record[qualityField] === "partial" ? "Partial coverage" : "Measured";
      const coverage = variable === "q" ? record.qCoverage : record.hCoverage;
      return {
        record,
        monthIndex: year * 12 + month - 1,
        x: x(record.timestamp),
        y: y(record[variable]),
        className: `${lineClasses[record.resolution]}${partialClass}`,
        label: `${record.month} · ${qualityLabel} · ${record[variable]} ${unit}${coverage === null ? "" : ` · coverage ${coverage}%`}`,
      };
    }),
    (previous, point) => {
      if (
        point.monthIndex !== previous.monthIndex + 1 ||
        point.record.resolution !== previous.record.resolution
      ) return null;
      const partialClass = previous.record[qualityField] === "partial" || point.record[qualityField] === "partial"
        ? " history-line-partial"
        : "";
      return `${lineClasses[point.record.resolution]}${partialClass}`;
    },
  );

  const grids = [0, 1, 2, 3].map((index) => {
    const gridY = top + (plotHeight / 3) * index;
    const labelValue = axisMax - ((axisMax - axisMin) / 3) * index;
    return `<g><line class="chart-grid" x1="${left}" y1="${gridY}" x2="${width - right}" y2="${gridY}"/><text class="chart-axis-label" text-anchor="end" x="${left - 8}" y="${gridY + 3}">${formatNumber(labelValue)}</text></g>`;
  });
  const firstYear = Number(records[0].month.slice(0, 4));
  const lastYear = Number(records[records.length - 1].month.slice(0, 4));
  const tickYears = [];
  for (let year = Math.ceil(firstYear / 10) * 10; year <= lastYear; year += 10) {
    tickYears.push(year);
  }
  if (!tickYears.includes(firstYear)) tickYears.unshift(firstYear);
  if (!tickYears.includes(lastYear)) tickYears.push(lastYear);
  const timeLabels = tickYears
    .map((year, index) => {
      const timestamp = Date.UTC(year, 0, 15);
      const anchor = index === 0 ? "start" : index === tickYears.length - 1 ? "end" : "middle";
      return `<text class="chart-axis-label" text-anchor="${anchor}" x="${x(timestamp)}" y="${height - 8}">${year}</text>`;
    })
    .join("");

  return `
    <svg class="history-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly ${variable === "q" ? "discharge Q in m³/s" : "water level h in centimetres"} at Devín from 1950 to ${lastYear}; 1950–2005 is a synthetic illustration, and later values come from the DanubeHIS archive.">
      ${grids.join("")}
      ${historyMarkup}
      ${timeLabels}
      <text class="history-axis-unit" x="${left}" y="11">${unit}</text>
    </svg>`;
}

function longHistoryPanel() {
  const variableLabel = state.longHistoryVariable === "q" ? "discharge Q" : "water level h";
  return `
    <section class="panel history-panel">
      <div class="panel-heading">
        <div><h2>Long-term context · Devín</h2><p>Monthly overview 1950–2026 · synthetic and archived measurements are separated</p></div>
        <div class="period-tabs" role="group" aria-label="Long-term chart variable">
          <button class="period-tab${state.longHistoryVariable === "q" ? " active" : ""}" type="button" data-history-variable="q" aria-pressed="${state.longHistoryVariable === "q"}">Q · m³/s</button>
          <button class="period-tab${state.longHistoryVariable === "h" ? " active" : ""}" type="button" data-history-variable="h" aria-pressed="${state.longHistoryVariable === "h"}">h · cm</button>
        </div>
      </div>
      <div class="history-chart-wrap">${makeLongHistoryChartSvg()}</div>
      <div class="history-legend" aria-label="Source of monthly values">
        <span class="history-legend-item"><i class="history-swatch synthetic"></i>Synthetic illustration · 1950–2005</span>
        <span class="history-legend-item"><i class="history-swatch daily"></i>DanubeHIS · daily averages summarized by month · 2006–2019</span>
        <span class="history-legend-item"><i class="history-swatch hourly"></i>DanubeHIS · hourly data summarized by month · 2020–2026</span>
        <span class="history-legend-item"><i class="history-swatch partial"></i>Dashed line · partial coverage 80–95%</span>
      </div>
      <p class="chart-note"><strong>Methodology:</strong> displaying ${variableLabel}. The synthetic 1950–2005 portion is only an illustrative seasonal series derived from the 2010–2019 monthly climatology, not a reconstruction of historical measurements. Actual monthly averages use the original daily or hourly granularity. Months with coverage below 80% remain blank; the monthly overview uses only original observations, not filled hourly estimates. Source: <a href="https://www.danubehis.org/results/SK5127_HYDRO" target="_blank" rel="noopener noreferrer">DanubeHIS · Bratislava-Devín</a>.</p>
    </section>`;
}

function chartPanel() {
  const isDevin = state.site === "devin";
  const latest = isDevin ? latestDevinRecord() : null;
  const siteLabel = isDevin ? "Devín profile · SK5127_HYDRO" : "VDG · operational profile";
  const description =
    isDevin
      ? latest
        ? `Hourly discharge Q · latest record ${formatUtc(latest.timestamp)} UTC`
        : "Hourly discharge Q · local DanubeHIS archive"
      : "Discharge and operational signals · 15-minute display";
  const legend = isDevin
    ? `<span class="legend-item"><span class="legend-line"></span>Measured discharge Q · DanubeHIS</span>
       <span class="legend-item"><span class="legend-line estimated"></span>Estimated gap</span>
       <span class="legend-item"><span class="legend-line forecast"></span>Naive baseline · latest value</span>
       <span class="legend-item"><span class="legend-event"></span>Latest measurement · t₀</span>`
    : `<span class="legend-item"><span class="legend-line"></span>Synthetic history</span>
       <span class="legend-item"><span class="legend-line forecast"></span>Simulated forecast</span>
       <span class="legend-item"><span class="legend-event"></span>Proposed operating point</span>`;
  const note = isDevin
    ? `<strong>Methodology:</strong> the solid teal line shows measurements; the dashed amber line marks filled points (linear interpolation between measurements, with the nearest measured value at the edge). The dashed blue line is only a persistence baseline, not an AI or official VVB forecast. Source: <a href="https://www.danubehis.org/results/SK5127_HYDRO" target="_blank" rel="noopener noreferrer">DanubeHIS · Bratislava-Devín</a>.`
    : `<strong>Reading the chart:</strong> the solid line represents example historical values and the dashed line a simulated forecast. This is not a validated model or live measurement.`;
  return `
    <section class="panel">
      <div class="panel-heading">
        <div><h2>${siteLabel}</h2><p>${description}</p></div>
        <div class="period-tabs" role="group" aria-label="Chart horizon">
          ${[3, 6, 24]
            .map(
              (horizon) => `
                <button class="period-tab${state.horizon === horizon ? " active" : ""}" type="button" data-horizon="${horizon}" aria-pressed="${state.horizon === horizon}">${horizon} h</button>`,
            )
            .join("")}
        </div>
      </div>
      <div class="chart-wrap">${makeChartSvg()}</div>
      <div class="chart-legend">${legend}</div>
      <p class="chart-note">${note}</p>
    </section>`;
}

function persistenceEvaluationPanel() {
    if (state.devinDataStatus !== "ready" || !state.persistenceScores) {
      return "";
    }
    const latest = latestDevinRecord();
    const forecast = latest ? persistenceForecast(latest, state.horizon) : [];
    const finalForecast = forecast[forecast.length - 1];
    const scores = state.persistenceScores
      .map((score, index) => {
        if (!score) {
          return `<div class="baseline-score"><strong>+${[3, 6, 24][index]} h</strong><span>Insufficient measured pairs</span></div>`;
        }
        return `
          <div class="baseline-score">
            <strong>+${score.leadHours} h</strong>
            <span>MAE ${formatValue(score.mae)} m³/s</span>
            <small>${formatNumber(score.sampleCount)} measured pairs</small>
            <small>RMSE ${formatValue(score.rmse)} m³/s · bias ${formatValue(score.bias)} m³/s</small>
          </div>`;
      })
      .join("");
    return `
      <section class="panel baseline-evaluation">
        <div class="panel-heading">
          <div>
            <h2>Backtest of baseline</h2>
            <p>Persistence: latest measurement as forecast · original measured Q only</p>
          </div>
          <span class="section-tag">HISTORICAL TEST</span>
        </div>
        <p class="baseline-forecast-context">Baseline in chart (generated from the latest archived measurement, not a stored forecast): issued ${latest ? formatUtc(latest.timestamp) : "—"} UTC · valid through ${finalForecast ? formatUtc(Date.parse(finalForecast.valid_time_utc)) : "—"} UTC · horizon +${state.horizon} h.</p>
        <div class="baseline-scores">${scores}</div>
        <p class="chart-note">MAE, RMSE and bias are calculated by a rolling-origin test on the 2025 archive; estimated points are excluded. This result is not the accuracy of an AI model or official forecast.</p>
      </section>`;
}

function signalPanel() {
  const latest = state.site === "devin" ? latestDevinRecord() : null;
  const signalTitle =
    state.site === "devin" ? "Reference baseline" : "Right lock cycle";
  const signalDescription =
    state.site === "devin"
      ? latest
        ? `Discharge Q remains ${formatValue(latest.q)} m³/s in the naive persistence estimate.`
        : "The latest measured value appears after the archive is loaded."
      : "Illustrative start in the example scenario.";
  const signalTime =
    state.site === "devin" ? `+${state.horizon} h` : formatUtc(DEMO_PLAN.startAt, false);
  const expectedValue =
    state.site === "devin"
      ? latest
        ? `${formatValue(latest.q)} m³/s · no uncertainty interval`
        : "Unavailable"
      : "1 cycle · 45 min";
  const modelText = state.site === "devin" ? "No AI model / no VVB forecast" : "Synthetic simulation · not validated";
  const qualityText = state.site === "devin" ? "DanubeHIS · 1 h · 2025 archive" : "Example data";
  return `
    <section class="panel signal-panel">
      <div class="panel-heading">
        <div><h2>${state.site === "devin" ? "Reference calculation" : "Operational signal"}</h2><p>${state.site === "devin" ? "Transparent baseline, not an AI prediction" : "Detected alerts and changes"}</p></div>
        <span class="section-tag"><span class="tiny-dot"></span>${state.site === "devin" ? "BASELINE" : "1 signal"}</span>
      </div>
      <div class="signal-hero">
        <span class="signal-icon" aria-hidden="true">${state.site === "devin" ? "=" : "↗"}</span>
        <div><strong>${signalTitle}</strong><p>${signalDescription}</p></div>
        <span class="signal-time">${signalTime}</span>
      </div>
      <div class="signal-details">
        <div class="signal-row"><span>${state.site === "devin" ? `Baseline +${state.horizon} h` : "Expected range"}</span><strong>${expectedValue}</strong></div>
        <div class="signal-row"><span>${state.site === "devin" ? "Model" : "Impact on turbines"}</span><strong>${modelText}</strong></div>
        <div class="signal-row"><span>Input quality</span><strong class="quality-pill">${qualityText}</strong></div>
      </div>
    </section>`;
}

function evaluateDemoPlan(plan, scenarioTimeUtc) {
  const durationMinutes = plan.durationMinutes;
  const startOffsetHours = (plan.startAt - scenarioTimeUtc) / HOUR_MS;
  const checks = [
    {
      id: "time-window",
      label: "Scenario time window",
      status:
        Number.isFinite(startOffsetHours) &&
        startOffsetHours > 0 &&
        startOffsetHours <= DEMO_RULES.maxLeadHours
          ? "pass"
          : "fail",
      detail: `The start must be after the scenario time and no later than ${DEMO_RULES.maxLeadHours} h.`,
    },
    {
      id: "duration",
      label: "Example cycle duration",
      status:
        Number.isFinite(durationMinutes) &&
        durationMinutes >= DEMO_RULES.minDurationMinutes &&
        durationMinutes <= DEMO_RULES.maxDurationMinutes
          ? "pass"
          : "fail",
      detail: `Example rule: ${DEMO_RULES.minDurationMinutes}–${DEMO_RULES.maxDurationMinutes} min.`,
    },
    {
      id: "cycle-count",
      label: "Cycle count",
      status:
        Number.isInteger(plan.cycles) &&
        plan.cycles >= 1 &&
        plan.cycles <= DEMO_RULES.maxCycles
          ? "pass"
          : "fail",
      detail: `Example limit: maximum ${DEMO_RULES.maxCycles} cycle.`,
    },
  ];
  const status = checks.every((check) => check.status === "pass") ? "pass" : "fail";
  return {
    status,
    checkedAt: Date.now(),
    checks,
    productionGate: {
      status: "blocked",
      detail:
        "Live telemetry, approved operating limits and an authoritative model are not connected.",
    },
  };
}

function planChecksMarkup() {
  const checks = state.validationResult?.checks ?? [
    { label: "Scenario time window", status: "not-run", detail: "The check has not been run yet." },
    { label: "Example cycle duration", status: "not-run", detail: "The check has not been run yet." },
    { label: "Cycle count", status: "not-run", detail: "The check has not been run yet." },
  ];
  const items = checks
    .map((check) => {
      const icon = check.status === "pass" ? "✓" : check.status === "fail" ? "×" : "·";
      const label =
        check.status === "pass"
          ? `${check.label} · passes`
          : check.status === "fail"
            ? `${check.label} · fails`
            : `${check.label} · pending`;
      return `<li class="plan-check plan-check-${check.status}"><span class="check-mark">${icon}</span><span><strong>${label}</strong><small>${escapeHtml(check.detail)}</small></span></li>`;
    })
    .join("");
  return `
    <ul class="plan-checks" aria-label="Deterministic example check results">${items}</ul>
    <div class="production-gate" role="note">
      <strong>Production approval: blocked</strong>
      <p>${escapeHtml(state.validationResult?.productionGate.detail ?? "Without live data and approved operating rules, the safety of real manipulation cannot be verified.")}</p>
    </div>`;
}

function scenarioComparisonPanel() {
  const rows = DEMO_SCENARIOS.map((scenario) => `
    <tr class="${scenario.id === "proposed" ? "scenario-selected" : ""}">
      <td><strong>${scenario.label}</strong>${scenario.id === "proposed" ? '<span class="scenario-tag">Current proposal</span>' : ""}<small>${scenario.description}</small></td>
      <td>${scenario.cycles} · ${scenario.durationMinutes} min</td>
      <td>${scenario.impact}</td>
    </tr>`)
    .join("");
  return `
    <section class="panel scenario-panel">
      <div class="panel-heading">
        <div><h2>Scenario comparison</h2><p>Overview of variants before human decision</p></div>
        <span class="section-tag">SYNTHETIC EXAMPLE</span>
      </div>
      <div class="table-wrap">
        <table class="data-table scenario-table">
          <thead><tr><th>Variant</th><th>Cycle · duration</th><th>Estimated impact</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="chart-note">These variants are static demo data. This is not a hydraulic model or a calculation of effects on turbines, navigation or safety.</p>
    </section>`;
}

function planCard(large = false) {
  const statusLabel = planStatusText();
  const isPending = state.planStatus === "pending";
  const demoChecksPassed = state.validationResult?.status === "pass";
  const statusClass = "pending-badge";
  const startAt = DEMO_PLAN.startAt;
  const endAt = startAt + DEMO_PLAN.durationMinutes * 60 * 1000;
  return `
    <article class="${large ? "plan-list-card" : "plan-card"}">
      <div class="plan-title-row">
        <span class="plan-icon" aria-hidden="true">▤</span>
        <div>
          <h2>Filling · right navigation lock</h2>
          <p>Plan ${DEMO_PLAN.id} · simulation · created ${formatUtc(DEMO_PLAN.createdAt)} UTC</p>
        </div>
        <span class="${statusClass}">${statusLabel}</span>
      </div>
      <div class="plan-summary">
        <div class="plan-summary-item"><span>Proposed scenario time</span><strong>${formatUtc(startAt)} – ${formatUtc(endAt)} UTC</strong></div>
        <div class="plan-summary-item"><span>Cycle count</span><strong>${DEMO_PLAN.cycles} cycle</strong></div>
        <div class="plan-summary-item"><span>Estimated impact</span><strong>${DEMO_PLAN.impactLabel}</strong></div>
      </div>
      ${planChecksMarkup()}
      <div class="plan-actions">
        <span class="plan-actions-note">The proposal requires review and human approval.<br />Approval in the prototype does not operate equipment.</span>
        <div class="plan-actions-buttons">
          ${isPending ? `<button class="quiet-button" type="button" data-action="validate"><span class="button-icon">✓</span>Run demo checks</button>
          <button class="primary-button" type="button" data-action="approve" ${demoChecksPassed ? "" : "disabled"}><span class="button-icon">↗</span>Record simulation approval</button>` : `<button class="quiet-button" type="button" data-action="plan-reset">Reset example plan</button>`}
        </div>
      </div>
    </article>`;
}

function devinAsset() {
  const latest = latestDevinRecord();
  const latestLevel = latestDevinRecord("h");
  const timestampsDiffer = latest && latestLevel && latest.timestamp !== latestLevel.timestamp;
  return {
    name: "Bratislava–Devín profile · SK5127_HYDRO",
    type: "Hydrological station",
    status:
      state.devinDataStatus === "ready"
        ? "2025 archive"
        : state.devinDataStatus === "error"
          ? "Archive unavailable"
          : "Loading",
    tone: "warn",
    reading: latest
      ? `Q ${formatValue(latest.q)} m³/s · h ${latestLevel ? formatValue(latestLevel.h, 0) : "—"} cm`
      : "Waiting for data",
    updated: timestampsDiffer
      ? `Q: ${formatUtc(latest.timestamp)} UTC · h: ${formatUtc(latestLevel.timestamp)} UTC`
      : latest ? `${formatUtc(latest.timestamp)} UTC` : "2025 archive",
  };
}

function assetsPanel() {
  const visibleAssets =
    state.site === "devin"
      ? [devinAsset()]
      : assets;
  const description =
    state.site === "devin"
      ? "Hourly history from DanubeHIS · 2025 archive · not live telemetry"
      : "Example inventory · state is not connected to real telemetry";
  const valueHeading = state.site === "devin" ? "Latest measurement" : "Example value";
  const warning =
    state.site === "devin"
      ? "Latest measured values · Q and h timestamps may differ"
      : "All states are synthetic";
  return `
    <section class="panel">
      <div class="panel-heading">
        <div><h2>${state.site === "devin" ? "Hydrological points" : "Assets and measurement points"}</h2><p>${description}</p></div>
        <span class="section-tag"><span class="tiny-dot"></span>${visibleAssets.length} assets</span>
      </div>
      <div class="view-toolbar">
        <label class="search-wrap"><span class="sr-only">Filter assets</span><input class="search-input" type="search" placeholder="Search for an asset or type…" data-search="assets" /></label>
        <span class="data-footer-warning">${warning}</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Asset</th><th>Type</th><th>State</th><th>${valueHeading}</th><th>Measurement time</th></tr></thead>
          <tbody id="assets-table-body">
            ${visibleAssets.map(assetRow).join("")}
          </tbody>
        </table>
      </div>
    </section>`;
}

function assetsView() {
  const isDevin = state.site === "devin";
  return `
    ${heading(
      isDevin ? "HYDROLOGICAL MEASUREMENTS" : "OPERATING OBJECTS",
      isDevin ? "Assets and measurement point" : "Assets and measurement points",
      isDevin
        ? "Archived measurements for the Devín profile from DanubeHIS; this is not live telemetry."
        : "Overview of synthetic objects and metadata; live telemetry is not connected.",
    )}
    ${simulationCallout()}
    ${assetsPanel()}
    ${dataFooter()}`;
}

function assetRow(asset) {
  return `<tr data-asset-row>
    <td><span class="asset-name-cell"><span class="asset-indicator ${asset.tone === "warn" ? "warn" : ""}"></span>${asset.name}</span></td>
    <td>${asset.type}</td>
    <td><span class="status-badge ${asset.tone === "warn" ? "warn" : ""}">${asset.status}</span></td>
    <td>${asset.reading}</td>
    <td>${asset.updated}</td>
  </tr>`;
}

function assetRowCompact(asset) {
  return `<div class="asset-row"><span class="asset-indicator ${asset.tone === "warn" ? "warn" : ""}"></span><div class="asset-copy"><strong>${asset.name}</strong><span>${asset.type} · ${asset.updated}</span></div><span class="asset-value">${asset.reading}</span></div>`;
}

function devinArchivePanel() {
  const ready = state.devinDataStatus === "ready";
  const latest = latestDevinRecord();
  const recordCount = ready ? state.devinObservedQCount : 0;
  const coverage = (recordCount / DEVIN_EXPECTED_HOURS) * 100;
  return `
    <section class="panel">
      <div class="panel-heading">
        <div><h2>DanubeHIS archive · 2025</h2><p>Bratislava–Devín · hourly Q and h data with quality flags</p></div>
        <a class="quiet-button source-link" href="https://www.danubehis.org/results/SK5127_HYDRO" target="_blank" rel="noopener noreferrer">Source <span class="button-icon">↗</span></a>
      </div>
      <div class="archive-stats">
        <div class="archive-stat"><span>Measured Q coverage</span><strong>${ready ? `${formatValue(coverage)} %` : "—"}</strong></div>
        <div class="archive-stat"><span>Measured Q / expected</span><strong>${ready ? `${formatNumber(recordCount)} / 8 760` : "— / 8 760"}</strong></div>
        <div class="archive-stat"><span>Estimated hours · Q / h</span><strong>${ready ? `${formatNumber(state.devinEstimatedQCount)} / ${formatNumber(state.devinEstimatedHCount)}` : "—"}</strong></div>
      </div>
      <div class="coverage-strip-wrap">${coverageStripSvg()}</div>
      <div class="coverage-strip-legend"><span><i class="coverage-strip-key measured"></i>Measured</span><span><i class="coverage-strip-key estimated"></i>Estimate</span><span class="coverage-strip-years">2025 · UTC · 8,760 hours</span></div>
      <p class="archive-note">${latest ? `Latest measurement: ${formatUtc(latest.timestamp)} UTC. ` : ""}Coverage is calculated only from original measurements. Missing hourly values are filled and marked as estimates; internal gaps use linear interpolation and edge gaps use the nearest measurement.</p>
    </section>`;
}

function dataFooter() {
  if (state.site === "devin") {
    const coverage = (state.devinObservedQCount / DEVIN_EXPECTED_HOURS) * 100;
    return `
      <footer class="data-footer">
        <span class="data-footer-title"><span class="data-icon">◈</span>Data context</span>
        <span class="data-footer-item">Source <strong>DanubeHIS · SK5127_HYDRO</strong></span>
        <span class="data-footer-item">Frequency <strong>1 h · hourly grid</strong></span>
        <span class="data-footer-item">Time <strong>UTC</strong></span>
        <span class="data-footer-item">Measured Q <strong>${state.devinDataStatus === "ready" ? `${formatValue(coverage)} % · ${formatNumber(state.devinEstimatedQCount)} h estimated` : "—"}</strong></span>
        <span class="data-footer-spacer"></span>
        <span class="data-footer-warning">Archive · not live</span>
      </footer>`;
  }
  return `
    <footer class="data-footer">
      <span class="data-footer-title"><span class="data-icon">◈</span>Data context</span>
      <span class="data-footer-item">Source <strong>synthetic simulation</strong></span>
      <span class="data-footer-item">Grid <strong>15 min · display</strong></span>
      <span class="data-footer-item">Time <strong>UTC</strong></span>
      <span class="data-footer-item">Quality <strong>demo · not validated</strong></span>
      <span class="data-footer-spacer"></span>
      <span class="data-footer-warning">No live data</span>
    </footer>`;
}

function plansView() {
  return `
    ${heading("OPERATIONS PLANNING", "Plans and approval", "Example rules validate the scenario; production safety validation remains blocked.")}
    ${simulationCallout("vdg")}
    <div class="plans-list">
      ${planCard(true)}
      ${scenarioComparisonPanel()}
      <section class="panel">
        <div class="panel-heading"><div><h2>Proposal history</h2><p>Example record of recent activities</p></div><span class="section-tag">SIMULATION</span></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Time</th><th>Plan</th><th>Activity</th><th>Performed by</th><th>Result</th></tr></thead>
            <tbody>
              <tr><td>${formatUtc(DEMO_PLAN.createdAt)} UTC</td><td>${DEMO_PLAN.id}</td><td>Proposal created</td><td>Simulation model</td><td><span class="status-badge warn">Awaiting review</span></td></tr>
              <tr><td>${formatUtc(DEMO_PLAN.createdAt - 33 * 60 * 1000)} UTC</td><td>PLK-DEMO-040</td><td>Review completed</td><td>Operations team</td><td><span class="status-badge">Closed · demo</span></td></tr>
              <tr><td>${formatUtc(DEMO_PLAN.createdAt - 108 * 60 * 1000)} UTC</td><td>PLK-DEMO-039</td><td>Proposal revised</td><td>Operations team</td><td><span class="status-badge">Saved · demo</span></td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>`;
}

function executionView() {
  const validation = state.validationResult;
  const validationTime = validation ? `${formatUtc(validation.checkedAt)} UTC` : "—";
  const approvalTime = state.planApprovedAt === null ? "—" : `${formatUtc(state.planApprovedAt)} UTC`;
  const startAt = DEMO_PLAN.startAt;
  return `
    ${heading("OPERATIONS LOG", "Execution and monitoring", "Recorded steps help track proposals without automatically sending commands.")}
    ${simulationCallout("vdg")}
    <section class="panel">
      <div class="panel-heading"><div><h2>Plan timeline ${DEMO_PLAN.id}</h2><p>Right navigation lock · example process state</p></div><span class="pending-badge">${planStatusText()}</span></div>
      <div class="execution-banner"><span class="signal-icon" aria-hidden="true">◇</span><div><strong>Equipment control is unavailable</strong><p>This prototype only displays simulated steps. It does not send commands to SCADA, PLC or other operational systems.</p></div></div>
      <div class="timeline">
        <div class="timeline-item"><span class="timeline-time">${formatUtc(DEMO_PLAN.createdAt)} UTC</span><span class="timeline-rail"><span class="timeline-dot"></span></span><div class="timeline-copy"><strong>Plan proposal created</strong><p>The simulation model proposed one cycle based on synthetic time series.</p></div></div>
        <div class="timeline-item"><span class="timeline-time">${formatUtc(startAt)} UTC</span><span class="timeline-rail"><span class="timeline-dot"></span></span><div class="timeline-copy"><strong>Scheduled scenario time</strong><p>Illustrative manipulation time; this is not an operating command.</p></div></div>
        <div class="timeline-item ${validation ? "" : "pending"}"><span class="timeline-time">${validationTime}</span><span class="timeline-rail"><span class="timeline-dot"></span></span><div class="timeline-copy"><strong>${validation ? "Demo checks completed" : "Awaiting demo checks"}</strong><p>${validation ? `${validation.checks.filter((check) => check.status === "pass").length} of ${validation.checks.length} example rules pass; the production gate remains blocked.` : "Open the Plans section and run the example checks."}</p></div></div>
        <div class="timeline-item ${state.planStatus === "approved" ? "" : "pending"}"><span class="timeline-time">${approvalTime}</span><span class="timeline-rail"><span class="timeline-dot"></span></span><div class="timeline-copy"><strong>${state.planStatus === "approved" ? "Simulation approval recorded" : "Awaiting simulation confirmation"}</strong><p>Production approval is blocked; this record does not change equipment state.</p></div></div>
      </div>
    </section>`;
}

function diagramView() {
  const site = state.site === "devin";
  const latest = site ? latestDevinRecord() : null;
  const devinValue = latest ? formatValue(latest.q) : "—";
  const devinTime = latest ? `${formatUtc(latest.timestamp)} UTC` : "Archive could not be loaded";
  return `
    ${heading("HYDROLOGICAL DIAGRAM", site ? "Devín profile" : "Gabčíkovo hydropower plant", "Simplified orientation diagram. Geometry and operating states are illustrative, not geodetic.")}
    ${simulationCallout()}
    <div class="diagram-layout">
      <section class="panel diagram-canvas">
        <div class="diagram-topline"><div><h2>${site ? "Discharge profile" : "River and operating objects"}</h2><p class="page-description">${site ? "Danube · DanubeHIS · 2025 archive" : "VDG · orientation operating diagram"}</p></div><span class="section-tag"><span class="tiny-dot"></span>Illustrative diagram</span></div>
        <svg class="diagram-svg" viewBox="0 0 820 340" role="img" aria-label="${site ? "Illustrative diagram of the Devín discharge profile" : "Illustrative river and lock diagram for Gabčíkovo hydropower plant"}">
          <path class="bank" d="M28 247c160-28 228 33 370 8s241-78 394-44"/>
          <path class="river" d="M0 206c120-38 210 42 345 13s244-76 475-34v112c-189-38-314 42-474 30S111 279 0 320Z"/>
          <path class="river-line" d="M18 248c137-30 220 43 346 15s247-77 440-39"/>
          ${site ? `
            <rect class="structure" x="542" y="85" width="6" height="127" rx="2"/>
            <rect class="structure" x="541" y="227" width="7" height="82" rx="2"/>
            <circle class="node" cx="545" cy="180" r="10"/>
            <text x="563" y="174" font-size="12" font-weight="650">Devín profile</text>
            <text class="subtext" x="563" y="191" font-size="9">Q ${devinValue} m³/s · ${devinTime}</text>
            <path d="M484 180h45" stroke="#55cbb4" stroke-width="1.5" stroke-dasharray="4 4"/>
            <text class="subtext" x="340" y="108" font-size="10">Danube · flow direction →</text>
            <text class="subtext" x="566" y="248" font-size="9">measurement point</text>
          ` : `
            <rect class="structure" x="342" y="62" width="25" height="143" rx="4"/>
            <rect class="structure" x="342" y="222" width="25" height="84" rx="4"/>
            <rect class="gate" x="339" y="124" width="31" height="6" rx="2"/>
            <rect class="gate" x="339" y="263" width="31" height="6" rx="2"/>
            <rect class="structure" x="407" y="112" width="145" height="44" rx="8"/>
            <rect class="structure" x="407" y="190" width="145" height="44" rx="8"/>
            <rect class="gate" x="475" y="109" width="6" height="50" rx="2"/>
            <rect class="gate" x="475" y="187" width="6" height="50" rx="2"/>
            <circle class="node" cx="456" cy="134" r="7"/>
            <circle class="node-warn" cx="456" cy="212" r="7"/>
            <text x="425" y="105" font-size="10" font-weight="650">Left navigation lock</text>
            <text x="425" y="255" font-size="10" font-weight="650">Right navigation lock</text>
            <text class="subtext" x="418" y="178" font-size="8">state: ready</text>
            <text class="subtext" x="418" y="274" font-size="8">state: cycle proposed</text>
            <rect class="structure" x="612" y="125" width="37" height="37" rx="9"/>
            <rect class="structure" x="612" y="190" width="37" height="37" rx="9"/>
            <circle class="node" cx="630" cy="143" r="6"/>
            <circle class="node" cx="630" cy="208" r="6"/>
            <text x="666" y="141" font-size="10" font-weight="650">TG1 · 88 MW</text>
            <text x="666" y="206" font-size="10" font-weight="650">TG2 · 92 MW</text>
            <text class="subtext" x="62" y="153" font-size="10">Upper water</text>
            <text class="subtext" x="62" y="169" font-size="9">level · 131.42 m above sea level</text>
            <text class="subtext" x="343" y="44" font-size="9">Gabčíkovo hydropower plant</text>
          `}
          <text class="subtext" x="38" y="315" font-size="9">Danube flow · diagram is not to scale</text>
        </svg>
        <div class="diagram-legend"><span><i class="legend-square"></i>${site ? "Measurement point · 2025 archive" : "Stable example state"}</span><span><i class="legend-square amber"></i>${site ? "Illustrative geometry" : "Scheduled / controlled step"}</span><span>${site ? "Discharge from DanubeHIS · 1 h" : "Numbers are synthetic"}</span></div>
      </section>
      <aside class="diagram-info">
        <div class="diagram-info-card"><h3>Location overview</h3><div class="diagram-stat"><span>Asset</span><strong>${site ? "Devín profile" : "Gabčíkovo hydropower plant"}</strong></div><div class="diagram-stat"><span>Time base</span><strong>${site ? "UTC · 1 h" : "UTC · 15 min"}</strong></div><div class="diagram-stat"><span>Display source</span><strong>${site ? "DanubeHIS · SK5127_HYDRO" : "Synthetic demo generator"}</strong></div></div>
        <div class="diagram-info-card"><h3>Diagram warning</h3><p>${site ? "Discharge comes from archived hourly DanubeHIS measurements, not a live feed. Geometry is illustrative; the dashed projection is a simple persistence baseline, not an official forecast." : "Object locations, river geometry, lock states and turbine output are only orientation values. Do not use them for operating decisions."}</p></div>
      </aside>
    </div>`;
}

function dashboardView() {
  const isDevin = state.site === "devin";
  const actions = `<button class="quiet-button" type="button" data-action="refresh"><span class="button-icon">↻</span>${isDevin ? "Reload archive" : "Refresh overview"}</button><button class="primary-button" type="button" data-view-link="plans"><span class="button-icon">＋</span>Open plan</button>`;
  const lowerContent = isDevin
    ? `${devinArchivePanel()}<section class="panel">
        <div class="panel-heading"><div><h2>Source object</h2><p>Measurement point used in the chart above</p></div><button class="quiet-button" type="button" data-view-link="assets">Details <span class="button-icon">→</span></button></div>
        <div class="asset-list">
          ${assetRowCompact(devinAsset())}
        </div>
      </section>`
    : `${planCard()}<section class="panel">
        <div class="panel-heading"><div><h2>Asset states</h2><p>Latest example telemetry</p></div><button class="quiet-button" type="button" data-view-link="assets">All assets <span class="button-icon">→</span></button></div>
        <div class="asset-list">
          ${assets.slice(0, 4).map(assetRowCompact).join("")}
        </div>
      </section>`;
  return `
    ${heading("OPERATIONS OVERVIEW", isDevin ? "Hydrological profile · Devín" : "Gabčíkovo hydropower plant", isDevin ? "Archived measurements, data completeness checks and a transparent reference baseline." : "One place for hydrological signals, forecasts and operating planning.", actions)}
    ${simulationCallout()}
    ${metrics()}
    <div class="dashboard-grid">${chartPanel()}${signalPanel()}</div>
    <div class="lower-grid">${lowerContent}</div>
    ${isDevin ? persistenceEvaluationPanel() : ""}
    ${isDevin ? longHistoryPanel() : ""}
    ${dataFooter()}`;
}

function render() {
  const view = state.view;
  breadcrumbCurrent.textContent = viewNames[view];
  document.title = `AIHydroHUB · ${viewNames[view]}`;
  document.querySelectorAll(".nav-item").forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  switch (view) {
    case "control":
      appContent.innerHTML = dashboardView();
      break;
    case "assets":
      appContent.innerHTML = assetsView();
      break;
    case "plans":
      appContent.innerHTML = plansView();
      break;
    case "execution":
      appContent.innerHTML = executionView();
      break;
    case "diagram":
      appContent.innerHTML = diagramView();
      break;
    default:
      state.view = "control";
      render();
      return;
  }
}

function validatePlan() {
  state.validationResult = evaluateDemoPlan(DEMO_PLAN, state.scenarioTimeUtc);
  render();
  if (state.validationResult.status === "pass") {
    showToast("Example rules pass. The production gate remains blocked.", "info");
  } else {
    showToast("The example plan failed the checks; the simulation cannot be confirmed.", "info");
  }
}

function openApproveDialog() {
  if (state.validationResult?.status !== "pass" || state.planStatus !== "pending") return;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-copy">
        <div class="modal-head"><span class="signal-icon" aria-hidden="true">!</span><div><h2 id="modal-title">Record simulation approval?</h2><p>${DEMO_PLAN.id} · right navigation lock</p></div></div>
        <p class="modal-copy" id="modal-copy">This records only a demo state in the browser. The example checks and result do not prove the safety of real operation.</p>
        <div class="modal-alert"><strong>Production approval is blocked.</strong> No live data or approved operating rules are connected. No command will be sent.</div>
        <div class="modal-actions"><button class="quiet-button" type="button" data-action="modal-close">Cancel</button><button class="primary-button" type="button" data-action="confirm-approve">Record in simulation</button></div>
      </section>
    </div>`;
    modalRoot.querySelector("[data-action='modal-close']").focus();
  }

function closeModal() {
  modalRoot.innerHTML = "";
}

function aboutDialog() {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <div class="modal-head"><span class="signal-icon" aria-hidden="true">i</span><div><h2 id="about-title">About the simulation prototype</h2><p>AIHydroHUB · presentation environment</p></div></div>
        <p class="modal-copy">The prototype combines archived hourly discharge and water-level measurements for Devín from DanubeHIS for 2025, monthly historical context and a synthetic example VDG interface.</p>
        <ul class="about-list"><li>The Devín archive is not a live feed; missing hourly points are marked as estimates and coverage is calculated only from measurements.</li><li>The 1950–2005 period is a synthetic illustration, not historical measurement or validated reconstruction.</li><li>The dashed blue line is a persistence baseline; displayed MAE/bias are backtests of this simple baseline, not AI model performance.</li><li>VDG, its operating data, scenario comparison and rules are synthetic demo values.</li><li>Demo checks cover only the example time window, duration and cycle count. The production gate remains blocked.</li><li>Simulation approval only changes local browser state; it does not send commands.</li><li>Before production use, verify sources, licences, data updates, units, limits and safety requirements.</li></ul>
        <div class="modal-actions" style="margin-top:18px"><button class="primary-button" type="button" data-action="modal-close">Got it</button></div>
      </section>
    </div>`;
    modalRoot.querySelector("[data-action='modal-close']").focus();
  }

nav.addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  state.view = button.dataset.view;
  render();
  appContent.focus({ preventScroll: true });
});

locationSelect.addEventListener("change", (event) => {
  state.site = event.target.value;
  updateModeBadge();
  render();
});

appContent.addEventListener("click", (event) => {
  const viewLink = event.target.closest("[data-view-link]");
  if (viewLink) {
    state.view = viewLink.dataset.viewLink;
    render();
    appContent.focus({ preventScroll: true });
    return;
  }

  const horizon = event.target.closest("[data-horizon]");
  if (horizon) {
    state.horizon = Number(horizon.dataset.horizon);
    render();
    return;
  }

  const historyVariable = event.target.closest("[data-history-variable]");
  if (historyVariable) {
    state.longHistoryVariable = historyVariable.dataset.historyVariable;
    render();
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  const action = actionButton ? actionButton.dataset.action : null;
  if (!action) return;

  if (action === "refresh") {
    if (state.site === "devin") {
      loadDevinData();
      showToast("Reloading the local DanubeHIS archive.", "info");
    } else {
      showToast("Displayed values are synthetic; no live source is connected.", "info");
    }
  } else if (action === "validate") {
    validatePlan();
  } else if (action === "approve") {
    openApproveDialog();
  } else if (action === "plan-reset") {
    state.planStatus = "pending";
    state.planApprovedAt = null;
    state.validationResult = null;
    render();
    showToast("The example plan was reset.", "info");
  } else if (action === "about") {
    aboutDialog();
  }
});

document.querySelector(".help-button").addEventListener("click", aboutDialog);
themeToggle.addEventListener("click", toggleTheme);

appContent.addEventListener("input", (event) => {
  if (event.target.matches("[data-search='assets']")) {
    const query = event.target.value.trim().toLocaleLowerCase("en");
    const rows = [...appContent.querySelectorAll("[data-asset-row]")];
    let visibleCount = 0;
    rows.forEach((row) => {
      const visible = row.textContent.toLocaleLowerCase("en").includes(query);
      row.hidden = !visible;
      if (visible) visibleCount += 1;
    });
    const tbody = appContent.querySelector("#assets-table-body");
    let emptyRow = tbody.querySelector(".table-empty");
    if (visibleCount === 0 && !emptyRow) {
      emptyRow = document.createElement("tr");
      emptyRow.innerHTML = '<td class="table-empty" colspan="5">No assets match the applied filter.</td>';
      tbody.append(emptyRow);
    } else if (visibleCount > 0) {
      if (emptyRow) emptyRow.closest("tr").remove();
    }
  }
});

modalRoot.addEventListener("click", (event) => {
  if (event.target.matches("[data-modal-backdrop]") || event.target.closest("[data-action='modal-close']")) {
    closeModal();
    return;
  }

  if (event.target.closest("[data-action='confirm-approve']")) {
    if (state.validationResult?.status !== "pass" || state.planStatus !== "pending") {
      closeModal();
      showToast("The simulation cannot be confirmed: the example checks failed.", "info");
      return;
    }
    state.planStatus = "approved";
    state.planApprovedAt = Date.now();
    closeModal();
    render();
    showToast("The plan was marked approved in the simulation. Equipment was not affected.");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && modalRoot.childElementCount > 0) closeModal();
});

state.site = locationSelect.value === "vdg" ? "vdg" : "devin";
applyTheme(getSavedTheme());
updateModeBadge();
updateClock();
window.setInterval(updateClock, 1000);
render();
loadDevinData();
loadLongHistory();
