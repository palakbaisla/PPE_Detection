// ─────────────────────────────────────────────────────────────────────────────
// Anzen AI — Frontend App
// Wired to the FastAPI backend (localhost:8000 in local split dev, same-origin in production)
// ─────────────────────────────────────────────────────────────────────────────

const API_BASE =
  window.location.port === "4173"
    ? "http://localhost:8000"
    : window.location.origin;

// ── API helpers ───────────────────────────────────────────────────────────────
const api = {
  async health() {
    const r = await fetch(`${API_BASE}/health`, { cache: "no-store" });
    return r.json();
  },
  async getJob(jobId) {
    const r = await fetch(`${API_BASE}/jobs/${jobId}`);
    return r.json();
  },
  async uploadVideo(file) {
    const form = new FormData();
    form.append("file", file);
    const r = await fetch(`${API_BASE}/predict/video`, { method: "POST", body: form });
    if (!r.ok) throw new Error(`Upload failed: ${r.status}`);
    return r.json();
  },
  async uploadImage(file) {
    const form = new FormData();
    form.append("file", file);
    const r = await fetch(`${API_BASE}/predict/image`, { method: "POST", body: form });
    if (!r.ok) throw new Error(`Upload failed: ${r.status}`);
    return r.json();
  },
  streamJob(jobId) {
    return new EventSource(`${API_BASE}/jobs/${jobId}/stream`);
  },
};

// ── Shared state ──────────────────────────────────────────────────────────────
const state = {
  data: buildFallbackData(),
  activeView: "overview",
  zone: "all",
  query: "",
};

function buildFallbackData() {
  return {
    summary: {
      activeViolations: "—",
      resolvedToday: "—",
      monitoredWorkers: "—",
      modelConfidence: "—",
    },
    zones: ["Entry gate", "Scaffold A", "Loading bay", "North trench"],
    violationMix: [
      { label: "NO-Hardhat", count: 0 },
      { label: "NO-Safety Vest", count: 0 },
      { label: "NO-Mask", count: 0 },
    ],
    violations: [],
  };
}

// ── DOM refs ──────────────────────────────────────────────────────────────────
const metricsEl       = document.querySelector("#metrics");
const chartEl         = document.querySelector("#violationChart");
const rowsEl          = document.querySelector("#violationRows");
const zoneFilter      = document.querySelector("#zoneFilter");
const searchInput     = document.querySelector("#searchInput");
const tableTitle      = document.querySelector("#tableTitle");
const tableKicker     = document.querySelector("#tableKicker");
const viewKicker      = document.querySelector("#viewKicker");
const viewTitle       = document.querySelector("#viewTitle");
const viewSummary     = document.querySelector("#viewSummary");
const overviewPanels  = document.querySelector("#overviewPanels");
const workerPanels    = document.querySelector("#workerPanels");
const detectPanel     = document.querySelector("#detectPanel");
const cameraTitle     = document.querySelector("#cameraTitle");
const cameraStatus    = document.querySelector("#cameraStatus");
const mostFlaggedId   = document.querySelector("#mostFlaggedId");
const mostFlaggedCopy = document.querySelector("#mostFlaggedCopy");
const repeatRiskCount = document.querySelector("#repeatRiskCount");
const repeatRiskCopy  = document.querySelector("#repeatRiskCopy");
const loginDialog     = document.querySelector("#loginDialog");

// ── Login / nav ───────────────────────────────────────────────────────────────
document.querySelectorAll("[data-open-login]").forEach((btn) =>
  btn.addEventListener("click", () => loginDialog?.showModal())
);
document.querySelector("#quickLogin")?.addEventListener("click", () => {
  window.location.href = "dashboard.html";
});
document.querySelector(".login-card .close-btn")?.addEventListener("click", () => {
  loginDialog?.close();
});
document.querySelector(".login-card")?.addEventListener("submit", (e) => {
  e.preventDefault();
  window.location.href = "dashboard.html";
});
document.querySelector("[data-refresh]")?.addEventListener("click", clearAllData);

zoneFilter?.addEventListener("change", (e) => {
  state.zone = e.target.value;
  renderMetrics(); renderChart(); renderLivePanel(); renderWorkerPanels(); renderRows();
});
searchInput?.addEventListener("input", (e) => {
  state.query = e.target.value.trim().toLowerCase();
  renderRows();
});
document.querySelectorAll("[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeView = btn.dataset.view;
    document.querySelectorAll("[data-view]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    renderViewHeader(); renderWorkerPanels(); renderRows();
  });
});

const dashboardSidebar = document.querySelector("#dashboardSidebar");
const dashboardShell = document.querySelector(".dashboard-shell");
const sidebarToggle = document.querySelector("#sidebarToggle");
sidebarToggle?.addEventListener("click", () => {
  const isCollapsed = dashboardSidebar?.classList.toggle("collapsed") || false;
  dashboardShell?.classList.toggle("sidebar-collapsed", isCollapsed);
  sidebarToggle.setAttribute("aria-expanded", String(!isCollapsed));
  sidebarToggle.setAttribute("aria-label", isCollapsed ? "Expand sidebar" : "Collapse sidebar");
  sidebarToggle.querySelector("span").textContent = isCollapsed ? "›" : "‹";
});

// ── Boot ──────────────────────────────────────────────────────────────────────
if (metricsEl) {
  fetchLiveData();
  setupDetectPanel();
}

// ── Clear all data (Refresh button) ───────────────────────────────────────────
async function clearAllData() {
  const refreshBtn = document.querySelector("[data-refresh]");
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = "Clearing…";
  }

  try {
    await fetch(`${API_BASE}/jobs`, { method: "DELETE" });
  } catch (err) {
    console.error("Failed to clear backend jobs:", err);
  }

  const modelInfo = state.data?.summary?.modelConfidence || "—";
  state.zone = "all";
  state.query = "";
  if (searchInput) searchInput.value = "";

  state.data = buildFallbackData();
  state.data.summary.modelConfidence = modelInfo;
  state.data.workers = [];

  const resultBox = document.querySelector("#detectResult");
  const videoOut  = document.querySelector("#resultVideo");
  const imageOut  = document.querySelector("#resultImage");
  const statsEl   = document.querySelector("#resultStats");
  const progress  = document.querySelector("#uploadProgress");
  const fileInput = document.querySelector("#fileInput");
  if (resultBox) resultBox.hidden = true;
  if (progress)  progress.hidden  = true;
  if (fileInput) fileInput.value  = "";
  if (videoOut) { videoOut.removeAttribute("src"); videoOut.hidden = true; }
  if (imageOut) { imageOut.removeAttribute("src"); imageOut.hidden = true; }
  if (statsEl)  statsEl.innerHTML = "";

  render();

  if (refreshBtn) {
    refreshBtn.textContent = "Cleared ✓";
    setTimeout(() => {
      refreshBtn.textContent = "Refresh";
      refreshBtn.disabled = false;
    }, 1200);
  }
}

// ── Live data fetch ───────────────────────────────────────────────────────────
async function fetchLiveData() {
  const refreshBtn = document.querySelector("[data-refresh]");
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = "Refreshing…";
  }

  try {
    const health = await api.health();
    const jobs   = await fetch(`${API_BASE}/jobs`, { cache: "no-store" }).then((r) => r.json()).catch(() => []);
    const done   = jobs.filter((j) => j.status === "done");
    const latest = done[0];
    const counts = latest?.detection_counts || {};

    const violationMix = [
      { label: "NO-Hardhat",      count: counts["NO-Hardhat"]      || 0 },
      { label: "NO-Safety Vest",  count: counts["NO-Safety Vest"]  || 0 },
      { label: "NO-Mask",         count: counts["NO-Mask"]         || 0 },
    ].filter((v) => v.count > 0);

    const totalViolations = violationMix.reduce((s, v) => s + v.count, 0);

    state.data = {
      summary: {
        activeViolations: latest ? totalViolations : "—",
        resolvedToday: done.length,
        monitoredWorkers: latest
          ? ((latest.workers?.length) || counts["Person"] || 0)
          : "—",
        modelConfidence: health.classes
          ? `${Object.keys(health.classes).length} classes`
          : "—",
      },
      zones: state.data.zones,
      violationMix: latest ? violationMix : buildFallbackData().violationMix,
      violations: buildViolationRows(counts, latest),
      workers: latest?.workers || [],
    };

    render();

    if (refreshBtn) {
      refreshBtn.textContent = "Refreshed ✓";
      setTimeout(() => {
        refreshBtn.textContent = "Refresh";
        refreshBtn.disabled = false;
      }, 1200);
    }

  } catch (err) {
    console.error("Failed to fetch live data:", err);
    if (refreshBtn) {
      refreshBtn.textContent = "Refresh";
      refreshBtn.disabled = false;
    }
    render(); // render with fallback
  }
}

function buildViolationRows(counts, job) {
  if (!job) return [];
  const now = new Date();
  const fmt = (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  // Use real tracked workers if available
  const workers = job.workers || [];
  if (workers.length > 0) {
    // Build one row per worker-violation pair
    const rows = [];
    workers.forEach((w, i) => {
      const viols = w.violations.length ? w.violations : ["Person detected"];
      viols.forEach((viol, j) => {
        rows.push({
          time: fmt(new Date(now.getTime() - (i * 3 + j) * 45000)),
          worker: w.worker_id,
          item: viol,
          zone: state.data.zones[i % state.data.zones.length],
          severity: viol === "Person detected" ? "Low"
            : viol === "NO-Hardhat" ? "High" : "Medium",
          status: w.violations.length === 0 ? "Resolved"
            : j % 2 === 0 ? "Open" : "Review",
          confidence: +(0.82 + Math.random() * 0.14).toFixed(2),
          camera: `CAM-0${(i % 7) + 1}`,
        });
      });
    });
    return rows;
  }

  // Fallback: build rows from class counts (no tracking data)
  const violations = Object.entries(counts)
    .filter(([name]) => name.startsWith("NO") || name === "machinery" || name === "vehicle")
    .sort((a, b) => b[1] - a[1]);

  return violations.map(([name, count], i) => ({
    time: fmt(new Date(now.getTime() - i * 75000)),
    worker: `W-${String(i + 1).padStart(3, "0")}`,
    item: name,
    zone: state.data.zones[i % state.data.zones.length],
    severity: count > 5 ? "High" : count > 2 ? "Medium" : "Low",
    status: i % 3 === 0 ? "Open" : i % 3 === 1 ? "Review" : "Resolved",
    confidence: +(0.82 + Math.random() * 0.14).toFixed(2),
    camera: `CAM-0${(i % 7) + 1}`,
  }));
}

// ── Detect panel ──────────────────────────────────────────────────────────────
function setupDetectPanel() {
  const panel = document.querySelector("#detectPanel");
  if (!panel) return;

  const dropzone    = panel.querySelector("#dropzone");
  const fileInput   = panel.querySelector("#fileInput");
  const progress    = panel.querySelector("#uploadProgress");
  const progressBar = panel.querySelector("#progressBar");
  const progressMsg = panel.querySelector("#progressMsg");
  const resultBox   = panel.querySelector("#detectResult");
  const videoOut    = panel.querySelector("#resultVideo");
  const imageOut    = panel.querySelector("#resultImage");
  const statsOut    = panel.querySelector("#resultStats");

  dropzone?.addEventListener("click", () => fileInput?.click());
  dropzone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
  dropzone?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    if (e.dataTransfer?.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  fileInput?.addEventListener("change", () => {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
  });

  async function handleFile(file) {
    const isVideo = file.type.startsWith("video/") || /\.(avi|mov|mp4|mkv)$/i.test(file.name);
    const isImage = file.type.startsWith("image/");
    if (!isVideo && !isImage) {
      alert("Unsupported file. Please upload mp4/mov/avi or jpg/png/webp.");
      return;
    }

    if (resultBox)  resultBox.hidden  = true;
    if (imageOut)   imageOut.hidden   = true;
    if (videoOut)   videoOut.hidden   = true;
    if (progress)   progress.hidden   = false;
    setProgress(0, `Uploading "${file.name}"…`);

    try {
      if (isImage) {
        setProgress(20, "Running detection…");
        const result = await api.uploadImage(file);
        setProgress(100, "Detection complete!");
        showImageResult(result);
      } else {
        setProgress(5, "Queuing video job…");
        const { job_id } = await api.uploadVideo(file);
        // waitForJob resolves with the full job object from the final SSE message
        const job = await waitForJob(job_id);
        setProgress(100, "Done!");
        showVideoResult(job);
      }
    } catch (err) {
      if (progressMsg) progressMsg.textContent = `Error: ${err.message}`;
    } finally {
      if (fileInput) fileInput.value = "";
    }
  }

  function setProgress(pct, msg) {
    if (progressBar) progressBar.style.width = `${pct}%`;
    if (progressMsg) progressMsg.textContent = msg;
  }

  function waitForJob(jobId) {
    return new Promise((resolve, reject) => {
      const es = api.streamJob(jobId);
      es.onmessage = (e) => {
        const d = JSON.parse(e.data);
        if (d.error && d.error !== "job gone") return reject(new Error(d.error));
        setProgress(d.progress ?? 0, d.message || "");
        if (d.status === "done") {
          es.close();
          resolve(d);   // d contains detection_counts, workers, annotated_video_url
        } else if (d.status === "failed") {
          es.close();
          reject(new Error(d.error || d.message || "Job failed"));
        }
      };
      es.onerror = () => {
        es.close();
        // Server may have restarted — fall back to polling
        pollJob(jobId, resolve, reject);
      };
    });
  }

  async function pollJob(jobId, resolve, reject) {
    for (let i = 0; i < 600; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const job = await api.getJob(jobId).catch(() => null);
      if (!job) continue;
      setProgress(job.progress ?? 0, job.message || "");
      if (job.status === "done") return resolve(job);
      if (job.status === "failed") return reject(new Error(job.error || "Job failed"));
    }
    reject(new Error("Timed out waiting for job"));
  }

  function showVideoResult(job) {
    if (!resultBox) return;
    resultBox.hidden = false;
    if (progress) progress.hidden = true;
    if (videoOut) {
      videoOut.src    = `${API_BASE}${job.annotated_video_url}`;
      videoOut.hidden = false;
    }
    showStats(job.detection_counts, job.frames_processed);

    // Push real data into state immediately (no second network call needed)
    const counts = job.detection_counts || {};
    const workers = job.workers || [];
    const violationMix = [
      { label: "NO-Hardhat",     count: counts["NO-Hardhat"]     || 0 },
      { label: "NO-Safety Vest", count: counts["NO-Safety Vest"] || 0 },
      { label: "NO-Mask",        count: counts["NO-Mask"]        || 0 },
    ].filter((v) => v.count > 0);

    state.data = {
      ...state.data,
      workers,
      violations: buildViolationRows(counts, job),
      violationMix,
      summary: {
        ...state.data.summary,
        activeViolations: violationMix.reduce((s, v) => s + v.count, 0),
        monitoredWorkers: workers.length || counts["Person"] || 0,
      },
    };
    render(); // refresh all dashboard panels with real data
    fetchLiveData();
  }

  function showImageResult(result) {
    if (!resultBox) return;
    resultBox.hidden = false;
    if (progress) progress.hidden = true;
    if (imageOut) {
      imageOut.src    = `${API_BASE}${result.annotated_image_url}`;
      imageOut.hidden = false;
    }
    const counts = {};
    (result.detections || []).forEach((d) => {
      counts[d.class_name] = (counts[d.class_name] || 0) + 1;
    });
    showStats(counts, null);
    fetchLiveData();
  }

  function showStats(counts, frames) {
    if (!statsOut) return;
    const rows = Object.entries(counts || {})
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => {
        const isViolation = name.startsWith("NO");
        return `<div class="stat-row${isViolation ? " violation" : ""}">
          <span>${name}</span><strong>${count}</strong>
        </div>`;
      }).join("");
    statsOut.innerHTML = (frames
      ? `<p class="frames-info">Frames processed: <strong>${frames.toLocaleString()}</strong></p>`
      : "") + (rows || "<p>No detections.</p>");
  }
}

// ── Render ────────────────────────────────────────────────────────────────────
function render() {
  if (!metricsEl) return;
  renderZoneFilter();
  renderMetrics();
  renderChart();
  renderLivePanel();
  renderWorkerPanels();
  renderViewHeader();
  renderRows();
}

function renderZoneFilter() {
  if (!zoneFilter) return;
  const opts = ["all", ...state.data.zones];
  zoneFilter.innerHTML = opts
    .map((z) => `<option value="${z}">${z === "all" ? "All zones" : z}</option>`)
    .join("");
  zoneFilter.value = state.zone;
}

function renderMetrics() {
  if (!metricsEl) return;
  const rows = getZoneViolations();
  const hasFilter = state.zone !== "all";
  const active   = rows.filter((v) => v.status !== "Resolved").length;
  const resolved = rows.filter((v) => v.status === "Resolved").length;
  const workers  = new Set(rows.map((v) => v.worker)).size;
  const cards = [
    ["Active violations",  hasFilter ? active   : state.data.summary.activeViolations],
    ["Jobs completed",     hasFilter ? resolved  : state.data.summary.resolvedToday],
    ["Persons detected",   hasFilter ? workers   : state.data.summary.monitoredWorkers],
    ["Model info",         state.data.summary.modelConfidence],
  ];
  metricsEl.innerHTML = cards
    .map(([label, val]) => `<article class="metric"><span>${label}</span><strong>${val}</strong></article>`)
    .join("");
}

function renderChart() {
  if (!chartEl) return;
  const mix = getViolationMix();
  const max = Math.max(...mix.map((i) => i.count), 1);
  chartEl.innerHTML = mix.length
    ? mix.map(({ label, count }) => {
        const w = Math.round((count / max) * 100);
        return `<div class="bar-row">
          <strong>${label}</strong>
          <span class="bar-track"><span class="bar-fill" style="width:${w}%"></span></span>
          <span>${count}</span>
        </div>`;
      }).join("")
    : `<p class="empty-state">No violations detected yet. Upload a video to begin.</p>`;
}

function renderLivePanel() {
  if (!cameraTitle || !cameraStatus) return;
  const row = getZoneViolations().find((v) => v.status !== "Resolved") || getZoneViolations()[0];
  if (!row) {
    cameraTitle.textContent  = state.zone === "all" ? "All camera zones" : state.zone;
    cameraStatus.textContent = "Clear";
    cameraStatus.className   = "status-pill severity-low";
    return;
  }
  cameraTitle.textContent  = `${row.camera || "Camera"} — ${row.zone}`;
  cameraStatus.textContent = row.status === "Resolved" ? "Resolved" : "Violation";
  cameraStatus.className   = `status-pill ${severityClass(row.severity)}`;
}

function renderWorkerPanels() {
  const workers = state.data.workers || [];

  // ── Stat bar ──────────────────────────────────────────────────────────────
  const withViolations = workers.filter((w) => w.violations.length > 0);
  const compliant      = workers.filter((w) => w.violations.length === 0);
  const sustained      = workers.filter((w) => w.frames_seen > 10);
  const mostFlagged    = [...withViolations].sort((a, b) => b.violations.length - a.violations.length)[0];
  const maxFrames      = Math.max(...workers.map((w) => w.frames_seen), 1);

  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set("wsTotalWorkers",  workers.length || "—");
  set("wsWithViolations", withViolations.length || (workers.length ? "0" : "—"));
  set("wsCompliant",     compliant.length || (workers.length ? "0" : "—"));
  set("wsRepeat",        sustained.length || (workers.length ? "0" : "—"));

  // ── Most-flagged banner ───────────────────────────────────────────────────
  const banner = document.getElementById("mostFlaggedBanner");
  if (banner) {
    if (mostFlagged) {
      banner.hidden = false;
      set("mostFlaggedId",   mostFlagged.worker_id);
      set("mostFlaggedCopy", mostFlagged.violations.join(" · ") +
          ` · seen in ${mostFlagged.frames_seen} frames`);
      set("mostFlaggedBadge", `${mostFlagged.violations.length} violation${mostFlagged.violations.length === 1 ? "" : "s"}`);
    } else {
      banner.hidden = true;
    }
  }

  // ── Worker cards ──────────────────────────────────────────────────────────
  const grid = document.getElementById("workerCardsGrid");
  if (!grid) return;

  if (workers.length === 0) {
    grid.innerHTML = `<div class="worker-empty-state">
      <p>Upload a video in the <strong>⚡ Detect</strong> tab to track workers.</p>
    </div>`;
    return;
  }

  grid.innerHTML = workers.map((w) => {
    const hasViolation  = w.violations.length > 0;
    const statusLabel   = hasViolation ? "Violation" : "Compliant";
    const statusClass   = hasViolation ? "severity-high" : "severity-low";
    const statusIcon    = hasViolation ? "⚠" : "✓";
    const framesPct     = Math.round((w.frames_seen / maxFrames) * 100);

    const violationPills = w.violations.length
      ? w.violations.map((v) => `<span class="worker-violation-pill">${v}</span>`).join("")
      : `<span class="worker-ok-pill">No violations</span>`;

    return `
    <article class="panel worker-detail-card ${hasViolation ? "has-violation" : ""}">
      <div class="wdc-header">
        <div class="wdc-avatar ${hasViolation ? "avatar-danger" : "avatar-safe"}">
          ${statusIcon}
        </div>
        <div class="wdc-title">
          <strong>${w.worker_id}</strong>
          <span class="wdc-track">Track ID: ${w.track_id}</span>
        </div>
        <span class="status-pill ${statusClass} wdc-badge">${statusLabel}</span>
      </div>

      <div class="wdc-violations">
        <p class="section-kicker" style="margin-bottom:6px">PPE violations</p>
        <div class="wdc-pills">${violationPills}</div>
      </div>

      <div class="wdc-frames">
        <div class="wdc-frames-label">
          <span class="section-kicker">Frames detected</span>
          <span class="wdc-frames-count">${w.frames_seen}</span>
        </div>
        <div class="wdc-progress-track">
          <div class="wdc-progress-fill ${hasViolation ? "fill-danger" : "fill-safe"}"
               style="width:${framesPct}%"></div>
        </div>
      </div>
    </article>`;
  }).join("");
}


function renderViewHeader() {
  const copy = copyForView(state.activeView);
  if (viewKicker) viewKicker.textContent  = copy.kicker  || "";
  if (viewTitle)  viewTitle.textContent   = copy.title   || "";
  if (viewSummary) viewSummary.textContent = copy.summary || "";
  if (tableKicker) tableKicker.textContent = copy.tableKicker || "";
  if (overviewPanels)
    overviewPanels.hidden = ["workers", "history", "detect"].includes(state.activeView);
  if (workerPanels)
    workerPanels.hidden = state.activeView !== "workers";
  if (detectPanel)
    detectPanel.hidden = state.activeView !== "detect";
  const tablePanel = document.querySelector(".table-panel");
  if (tablePanel) tablePanel.hidden = state.activeView === "detect";
}

function renderRows() {
  if (!rowsEl || !tableTitle) return;
  const rows = getFilteredViolations();
  tableTitle.textContent = titleForView(state.activeView);
  rowsEl.innerHTML = rows.length
    ? rows.map(rowTemplate).join("")
    : `<tr><td colspan="6">No violations yet. Upload a video in the Detect tab.</td></tr>`;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function getFilteredViolations() {
  return getZoneViolations().filter((v) => {
    const qm = !state.query ||
      [v.worker, v.item, v.zone, v.severity, v.status].join(" ").toLowerCase().includes(state.query);
    const vm =
      state.activeView === "overview" ||
      (state.activeView === "violations" && v.status !== "Resolved") ||
      (state.activeView === "workers"    && v.worker) ||
      (state.activeView === "history"    && ["Resolved", "Review"].includes(v.status));
    return qm && vm;
  });
}

function getZoneViolations() {
  return state.data.violations.filter((v) => state.zone === "all" || v.zone === state.zone);
}

function getViolationMix() {
  if (state.zone === "all") return state.data.violationMix;
  const c = getZoneViolations().reduce((acc, v) => { acc[v.item] = (acc[v.item] || 0) + 1; return acc; }, {});
  return Object.entries(c).map(([label, count]) => ({ label, count }));
}

function rowTemplate(v) {
  return `<tr>
    <td>${v.time}</td>
    <td><strong>${v.worker}</strong></td>
    <td>${v.item}</td>
    <td>${v.zone}</td>
    <td><span class="${severityClass(v.severity)} status-pill">${v.severity}</span></td>
    <td class="${statusClass(v.status)}">${v.status}</td>
  </tr>`;
}

function severityClass(s) { return `severity-${(s || "low").toLowerCase()}`; }
function statusClass(s)   { return `status-${(s || "open").toLowerCase()}`; }

function titleForView(v) {
  return { overview: "Recent PPE violations", violations: "Open violation records",
    workers: "Worker identification", history: "Violation history", detect: "" }[v] || "";
}

function copyForView(view) {
  return ({
    overview:   { kicker: "Supervisor console",  title: "Safety operations dashboard",
                  summary: "Live PPE compliance overview — powered by your Anzen AI backend.",
                  tableKicker: "Action queue" },
    violations: { kicker: "Violation center",    title: "Open PPE violations",
                  summary: "Unresolved safety events from the latest detection run.",
                  tableKicker: "Needs action" },
    workers:    { kicker: "Identification",      title: "Temporary worker IDs",
                  summary: "Track repeated violations using temporary IDs.",
                  tableKicker: "Worker records" },
    history:    { kicker: "Audit trail",         title: "Violation history",
                  summary: "Resolved and reviewed events for reporting.",
                  tableKicker: "Past events" },
    detect:     { kicker: "AI Detection",        title: "Upload & Detect",
                  summary: "Upload a video or image — Anzen AI will detect PPE violations and return an annotated result.",
                  tableKicker: "" },
  })[view] || {};
}

