"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");

function hourlyCsv(rows) {
  return "time_utc,Q,h\n" + rows.map(([hour, q, h]) =>
    `2025-12-31T${hour}:00Z,${q},${h}\n`,
  ).join("");
}

const defaultHourly = hourlyCsv([
  [18, 100, 200], [19, 110, 210], [20, 120, 220], [21, 130, 230], [22, 140, 240],
]);
const historyHeader = "period_month,Q_m3s,h_cm,q_coverage_pct,h_coverage_pct,source_resolution,quality_q,quality_h,source\n";
const defaultHistory = historyHeader + [
  ["1950-01", 100, 200, "", "", "synthetic_monthly", "synthetic", "synthetic", "Synthetic illustration"],
  ["1950-02", 110, 210, "", "", "synthetic_monthly", "synthetic", "synthetic", "Synthetic illustration"],
  ["2005-12", 120, 220, "", "", "synthetic_monthly", "synthetic", "synthetic", "Synthetic illustration"],
  ["2006-01", 130, 230, 100, 100, "monthly_from_daily", "measured", "measured", "Test daily archive"],
  ["2006-02", 140, 240, 85, 85, "monthly_from_daily", "partial", "partial", "Test daily archive"],
  ["2006-03", 150, 250, 100, 100, "monthly_from_daily", "measured", "measured", "Test daily archive"],
  ["2006-04", "", "", 50, 50, "monthly_from_daily", "insufficient_coverage", "insufficient_coverage", "Test daily archive"],
  ["2006-05", 160, 260, 85, 85, "monthly_from_daily", "partial", "partial", "Test daily archive"],
  ["2006-07", 170, 270, 100, 100, "monthly_from_daily", "measured", "measured", "Test daily archive"],
  ["2006-08", 180, 280, 100, 100, "monthly_from_hourly", "measured", "measured", "Test hourly archive"],
  ["2006-09", 190, 290, 100, 100, "monthly_from_hourly", "measured", "measured", "Test hourly archive"],
].map((row) => row.join(",") + "\n").join("");

async function waitFor(predicate, message) {
  const deadline = Date.now() + 2000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, message);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function loadApp(t, {
  hourly = defaultHourly,
  history = defaultHistory,
  missing = false,
  hourlyError = missing,
  now = () => Date.now(),
} = {}) {
  const runtimeErrors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => runtimeErrors.push(String(error)));
  virtualConsole.on("error", (...args) => runtimeErrors.push(args.join(" ")));
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "http://localhost/",
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  const { document } = window;
  t.after(() => {
    window.close();
    assert.deepEqual(runtimeErrors, [], "The application must not emit runtime errors.");
  });
  window.addEventListener("error", (event) => {
    runtimeErrors.push(String(event.error || event.message));
  });
  window.addEventListener("unhandledrejection", (event) => {
    runtimeErrors.push(String(event.reason));
  });
  window.Date.now = now;
  window.fetch = async (url) => {
    const pathname = new URL(String(url), window.location.href).pathname;
    assert.ok(["/data/devin_2025_wide.csv", "/data/devin_long_history.csv"].includes(pathname));
    return {
      ok: !missing,
      status: missing ? 404 : 200,
      text: async () => pathname.endsWith("devin_long_history.csv") ? history : hourly,
    };
  };
  window.eval(appSource);
  await waitFor(() => {
    const hourlyDone = hourlyError
      ? document.querySelector('.archive-callout[role="alert"]')
      : document.querySelector(".baseline-evaluation");
    const historyDone = missing
      ? document.querySelector('.history-panel [role="alert"]')
      : document.querySelector(".history-chart-svg");
    return hourlyDone && historyDone;
  }, "Both archive requests must finish and render their results.");
  return { window, document };
}

function navigate(document, view) {
  document.querySelector(`[data-view="${view}"]`).click();
}

function pathPoints(element) {
  const coordinates = element.getAttribute("d").match(/-?\d+(?:\.\d+)?/g).map(Number);
  const points = [];
  for (let index = 0; index < coordinates.length; index += 2) {
    points.push(coordinates.slice(index, index + 2));
  }
  return points;
}

function approvalTime(document) {
  navigate(document, "execution");
  return document.querySelector(".timeline-item:last-child .timeline-time").textContent;
}

function confirmPlan(document) {
  navigate(document, "plans");
  document.querySelector('[data-action="validate"]').click();
  assert.equal(document.querySelectorAll(".plan-check-pass").length, 3);
  document.querySelector('[data-action="approve"]').click();
  document.querySelector('[data-action="confirm-approve"]').click();
  assert.match(document.querySelector(".pending-badge").textContent, /Approved/);
}

test("dashboard, navigation and demo approval render without runtime errors", async (t) => {
  const { window, document } = await loadApp(t);
  assert.equal(document.querySelectorAll(".metric-card").length, 4);
  assert.match(document.querySelector("#app-content").textContent, /Measured Q coverage/);
  const context = document.querySelector(".baseline-forecast-context").textContent;
  assert.match(context, /issued .* valid through .* horizon \+6 h/);
  assert.doesNotMatch(context, /valid_time do|horizont/);

  for (const site of ["devin", "vdg"]) {
    const select = document.querySelector("#site-select");
    select.value = site;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    for (const view of ["control", "assets", "plans", "execution", "diagram"]) {
      navigate(document, view);
      assert.ok(document.querySelector("#app-content h1"));
    }
  }
  confirmPlan(document);
  assert.match(document.querySelector(".production-gate").textContent, /Production approval: blocked/);
});

for (const scenario of [
  {
    name: "Q is newer than h",
    rows: [[18, 100, 200], [19, 110, 210], [22, 140, ""]],
    q: "140", h: "210", qHour: "22:00", hHour: "19:00",
  },
  {
    name: "h is newer than Q",
    rows: [[20, 100, 200], [21, 110, 210], [22, "", 220]],
    q: "110", h: "220", qHour: "21:00", hHour: "22:00",
  },
  {
    name: "zero is a measured value",
    rows: [[21, 100, 200], [22, 0, 0]],
    q: "0", h: "0", qHour: "22:00", hHour: "22:00",
  },
]) {
  test(`latest measured values retain their own timestamps: ${scenario.name}`, async (t) => {
    const { document } = await loadApp(t, { hourly: hourlyCsv(scenario.rows) });
    const [qCard, hCard] = document.querySelectorAll(".metric-card");
    for (const [card, value, hour] of [[qCard, scenario.q, scenario.qHour], [hCard, scenario.h, scenario.hHour]]) {
      assert.equal(card.querySelector(".metric-value").textContent, value);
      assert.ok(card.querySelector(".metric-foot").textContent.includes(`12/31/2025, ${hour} UTC`));
    }
    const compactAsset = document.querySelector(".asset-row").textContent;
    assert.ok(compactAsset.includes(`h ${scenario.h} cm`));
    assert.ok(compactAsset.includes(scenario.hHour));
    navigate(document, "assets");
    const cells = document.querySelector("[data-asset-row]").cells;
    assert.equal(cells[3].textContent, `Q ${scenario.q} m³/s · h ${scenario.h} cm`);
    if (scenario.qHour !== scenario.hHour) {
      assert.equal(cells[4].textContent,
        `Q: 12/31/2025, ${scenario.qHour} UTC · h: 12/31/2025, ${scenario.hHour} UTC`);
    } else {
      assert.equal(cells[4].textContent, `12/31/2025, ${scenario.qHour} UTC`);
    }
  });
}

test("an archive without h measurements reports unavailable data", async (t) => {
  const { document } = await loadApp(t, {
    hourly: hourlyCsv([[21, 100, ""], [22, 110, ""]]), hourlyError: true,
  });
  assert.match(document.querySelector(".archive-callout").textContent, /no usable h measurements/);
  assert.equal(document.querySelectorAll(".metric-value")[1].textContent, "—");
});

test("approval time survives navigation, cancellation, reset and a new approval", async (t) => {
  let now = Date.parse("2026-12-11T12:00Z");
  const { document } = await loadApp(t, { now: () => now });
  assert.equal(approvalTime(document), "—");
  navigate(document, "plans");
  assert.ok(document.querySelector('[data-action="approve"]').disabled);
  document.querySelector('[data-action="validate"]').click();
  document.querySelector('[data-action="approve"]').click();
  document.querySelector('[data-action="modal-close"]').click();
  assert.equal(approvalTime(document), "—");

  confirmPlan(document);
  const recorded = approvalTime(document);
  assert.equal(recorded, "12/11/2026, 12:00 UTC");
  now += 10 * 60 * 1000;
  navigate(document, "control");
  document.querySelector('[data-horizon="24"]').click();
  assert.equal(approvalTime(document), recorded);
  navigate(document, "plans");
  document.querySelector('[data-action="plan-reset"]').click();
  assert.ok(document.querySelector('[data-action="approve"]').disabled);
  assert.equal(approvalTime(document), "—");
  confirmPlan(document);
  assert.equal(approvalTime(document), "12/11/2026, 12:10 UTC");
});

for (const [name, rows, expectedPoints] of [
  ["one missing hour", [[18, 100, 200], [19, 110, 210], [21, 130, 230], [22, 140, 240]], 3],
  ["two missing hours", [[17, 90, 190], [18, 100, 200], [21, 130, 230], [22, 140, 240]], 4],
]) {
  test(`estimated chart segments connect to measurements across ${name}`, async (t) => {
    const { document } = await loadApp(t, { hourly: hourlyCsv(rows) });
    const chart = document.querySelector(".chart-svg");
    const measured = [...chart.querySelectorAll("path.chart-line-observed")].map(pathPoints);
    assert.equal(measured.length, 2);
    const before = measured[0].at(-1);
    const after = measured[1][0];
    const estimated = [...chart.querySelectorAll("path.chart-line-estimated")].map(pathPoints);
    const bridge = estimated.find((points) => points[0][0] === before[0] && points.at(-1)[0] === after[0]);
    assert.ok(bridge, "Both sides of the gap must use the estimate style.");
    assert.equal(bridge.length, expectedPoints);
    assert.deepEqual(bridge[0], before);
    assert.deepEqual(bridge.at(-1), after);
    bridge.forEach(([x, y], index) => {
      const fraction = index / (expectedPoints - 1);
      assert.ok(Math.abs(x - (before[0] + fraction * (after[0] - before[0]))) <= 0.11);
      assert.ok(Math.abs(y - (before[1] + fraction * (after[1] - before[1]))) <= 0.11);
    });
    for (const element of chart.querySelectorAll("path")) assert.ok(pathPoints(element).length >= 2);
  });
}

test("monthly charts retain isolated values and separate missing months and sources", async (t) => {
  const { document } = await loadApp(t);
  for (const variable of ["q", "h"]) {
    document.querySelector(`[data-history-variable="${variable}"]`).click();
    const chart = document.querySelector(".history-chart-svg");
    assert.doesNotMatch(chart.outerHTML, /NaN|Infinity|undefined/);
    assert.equal(chart.querySelectorAll("path").length, 3);
    const partial = chart.querySelector("path.history-line-daily.history-line-partial");
    assert.ok(partial, "Edges touching the partial month must retain the partial style.");
    assert.equal(pathPoints(partial).length, 3);
    assert.equal(chart.querySelectorAll("circle.history-line-synthetic").length, 1);
    assert.equal(chart.querySelectorAll("circle.history-line-daily").length, 2);
    assert.equal(chart.querySelectorAll("circle").length, 3);
    const partialPoint = chart.querySelector("circle.history-line-partial title");
    assert.match(partialPoint.textContent, /2006-05 · Partial coverage .* coverage 85%/);
    for (const point of chart.querySelectorAll("circle")) {
      assert.ok(Number(point.getAttribute("r")) > 0);
      assert.ok(Number.isFinite(Number(point.getAttribute("cx"))));
      assert.ok(Number.isFinite(Number(point.getAttribute("cy"))));
    }
    for (const element of chart.querySelectorAll("path")) assert.ok(pathPoints(element).length >= 2);
  }
});

test("monthly variable with no values reports an empty state", async (t) => {
  const history = historyHeader +
    "1950-01,100,,,,synthetic_monthly,synthetic,missing,Synthetic illustration\n" +
    "2005-12,110,,,,synthetic_monthly,synthetic,missing,Synthetic illustration\n";
  const { document } = await loadApp(t, { history });
  document.querySelector('[data-history-variable="h"]').click();
  assert.match(document.querySelector('.history-panel [role="status"]').textContent, /No monthly values/);
  assert.equal(document.querySelector(".history-chart-svg"), null);
});

test("repeated empty asset filters do not leave rows behind", async (t) => {
  const { window, document } = await loadApp(t);
  for (const site of ["devin", "vdg"]) {
    const select = document.querySelector("#site-select");
    select.value = site;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    navigate(document, "assets");
    const tbody = document.querySelector("#assets-table-body");
    const originalCount = tbody.rows.length;
    const search = document.querySelector('[data-search="assets"]');
    const filter = (value) => {
      search.value = value;
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
    };
    for (let iteration = 0; iteration < 3; iteration += 1) {
      filter("does-not-match-any-asset");
      filter("still-no-matching-asset");
      assert.equal(tbody.querySelectorAll(".table-empty").length, 1);
      assert.equal(tbody.rows.length, originalCount + 1);
      filter(site === "devin" ? "Devín" : "Turbine");
      assert.equal(tbody.querySelectorAll(".table-empty").length, 0);
      assert.equal(tbody.rows.length, originalCount);
      assert.equal(tbody.querySelectorAll("[data-asset-row]:not([hidden])").length, site === "devin" ? 1 : 2);
      filter("");
      assert.equal(tbody.querySelectorAll("[data-asset-row]:not([hidden])").length, originalCount);
    }
  }
});

test("a checkout without CSV files reports missing archives and keeps demo navigation usable", async (t) => {
  const { document } = await loadApp(t, { missing: true });
  assert.equal(document.querySelectorAll(".metric-card").length, 4);
  assert.match(document.querySelector(".archive-callout").textContent, /HTTP 404/);
  assert.match(document.querySelector(".history-panel").textContent, /HTTP 404/);
  for (const view of ["assets", "plans", "execution", "diagram"]) {
    navigate(document, view);
    assert.ok(document.querySelector("#app-content h1"));
  }
  confirmPlan(document);
});
