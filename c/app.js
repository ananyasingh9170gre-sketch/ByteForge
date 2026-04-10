const POLL_INTERVAL_MS = 15000;
const STORAGE_KEY = "civiceye-admin-token";

const state = {
  reports: [],
  selectedReport: null,
  adminToken: localStorage.getItem(STORAGE_KEY) || "",
  adminUser: "",
  imageData: "",
  fileName: "",
  mimeType: "",
  aiAnalysis: null,
  pollingHandle: null,
};

const statusClassMap = {
  Submitted: "status-submitted",
  "Under Review": "status-under-review",
  Assigned: "status-assigned",
  "In Progress": "status-in-progress",
  Resolved: "status-resolved",
  Rejected: "status-rejected",
};

const elements = {
  reportForm: document.getElementById("reportForm"),
  imageUpload: document.getElementById("imageUpload"),
  uploadPreview: document.getElementById("uploadPreview"),
  aiResultCard: document.getElementById("aiResultCard"),
  aiDetectedTypeText: document.getElementById("aiDetectedTypeText"),
  aiConfidenceText: document.getElementById("aiConfidenceText"),
  aiSeverityText: document.getElementById("aiSeverityText"),
  aiReviewText: document.getElementById("aiReviewText"),
  aiSummaryText: document.getElementById("aiSummaryText"),
  reportSuccess: document.getElementById("reportSuccess"),
  reportError: document.getElementById("reportError"),
  locateButton: document.getElementById("locateButton"),
  locationMessage: document.getElementById("locationMessage"),
  reanalyzeButton: document.getElementById("reanalyzeButton"),
  lookupForm: document.getElementById("lookupForm"),
  lookupResult: document.getElementById("lookupResult"),
  recentReports: document.getElementById("recentReports"),
  trackingMapPins: document.getElementById("trackingMapPins"),
  heroMapPins: document.getElementById("heroMapPins"),
  heroMetrics: document.getElementById("heroMetrics"),
  heroDetectedType: document.getElementById("heroDetectedType"),
  heroConfidence: document.getElementById("heroConfidence"),
  heroSeverity: document.getElementById("heroSeverity"),
  heroTracker: document.getElementById("heroTracker"),
  pollingStatus: document.getElementById("pollingStatus"),
  loginForm: document.getElementById("loginForm"),
  loginError: document.getElementById("loginError"),
  authPanel: document.getElementById("authPanel"),
  adminPanel: document.getElementById("adminPanel"),
  adminReports: document.getElementById("adminReports"),
  dashboardSummary: document.getElementById("dashboardSummary"),
  adminIdentity: document.getElementById("adminIdentity"),
  logoutButton: document.getElementById("logoutButton"),
};

function formatDate(dateString) {
  return new Date(dateString).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function statusBadge(status) {
  const cls = statusClassMap[status] || "status-submitted";
  return `<span class="status-pill ${cls}">${escapeHtml(status)}</span>`;
}

function setMessage(node, message) {
  node.textContent = message;
  node.classList.toggle("hidden", !message);
}

async function api(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (state.adminToken) {
    headers.Authorization = `Bearer ${state.adminToken}`;
  }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function renderMapPins(container, reports) {
  if (!container) return;
  if (!reports.length) {
    container.innerHTML = "";
    return;
  }

  const latitudes = reports.map((report) => Number(report.latitude) || 0);
  const longitudes = reports.map((report) => Number(report.longitude) || 0);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);

  container.innerHTML = reports.map((report) => {
    const lat = Number(report.latitude) || minLat;
    const lng = Number(report.longitude) || minLng;
    const top = maxLat === minLat ? 50 : 10 + ((maxLat - lat) / (maxLat - minLat)) * 80;
    const left = maxLng === minLng ? 50 : 10 + ((lng - minLng) / (maxLng - minLng)) * 80;
    const statusClass = statusClassMap[report.status] || "status-submitted";
    const cls = `map-pin ${statusClass.replace("status", "map-pin-status")}`;
    const title = `${report.id} - ${report.pollutionType} - ${report.status}`;
    return `<div class="${cls}" style="top:${top}%; left:${left}%;" title="${escapeHtml(title)}"></div>`;
  }).join("");
}

function renderHeroMetrics() {
  const total = state.reports.length;
  const open = state.reports.filter((report) => !["Resolved", "Rejected"].includes(report.status)).length;
  const resolved = state.reports.filter((report) => report.status === "Resolved").length;
  const highRisk = state.reports.filter((report) => ["High", "Critical"].includes(report.severity)).length;
  elements.heroMetrics.innerHTML = `
    <div class="metric-card"><strong>${total}</strong><span>Total reports</span></div>
    <div class="metric-card"><strong>${open}</strong><span>Open cases</span></div>
    <div class="metric-card"><strong>${resolved}</strong><span>Resolved</span></div>
    <div class="metric-card"><strong>${highRisk}</strong><span>High-risk alerts</span></div>
  `;

  const lead = state.reports[0];
  if (lead) {
    elements.heroDetectedType.textContent = lead.aiDetectedType;
    elements.heroConfidence.textContent = `${Math.round((lead.aiConfidence || 0) * 100)}%`;
    elements.heroSeverity.textContent = lead.severity;
    elements.heroTracker.textContent = `${open} open reports`;
  }
}

function renderRecentReports() {
  if (!state.reports.length) {
    elements.recentReports.innerHTML = `<div class="tracking-card"><p>No reports yet. Submit the first alert above.</p></div>`;
    renderMapPins(elements.trackingMapPins, []);
    renderMapPins(elements.heroMapPins, []);
    return;
  }

  elements.recentReports.innerHTML = state.reports.map((report) => `
    <article class="tracking-card">
      <div class="tracking-card-header">
        <div>
          <small>${escapeHtml(report.id)}</small>
          <h5>${escapeHtml(report.pollutionType)}</h5>
        </div>
        ${statusBadge(report.status)}
      </div>
      <p>${escapeHtml(report.addressText)}</p>
      <small>${escapeHtml(report.aiSummary || report.description)}</small>
    </article>
  `).join("");

  renderMapPins(elements.trackingMapPins, state.reports);
  renderMapPins(elements.heroMapPins, state.reports.slice(0, 6));
  renderHeroMetrics();
}

function renderLookupResult(report) {
  if (!report) {
    elements.lookupResult.className = "lookup-result empty-state";
    elements.lookupResult.textContent = "Enter a report ID to see status history, AI analysis, and the latest authority note.";
    return;
  }

  const history = report.statusHistory.map((entry) => `
    <div class="status-history-entry">
      <div>
        <strong>${escapeHtml(entry.status)}</strong>
        <p>${escapeHtml(entry.note || "Status updated.")}</p>
      </div>
      <time>${formatDate(entry.createdAt)}</time>
    </div>
  `).join("");

  elements.lookupResult.className = "lookup-result lookup-report";
  elements.lookupResult.innerHTML = `
    <div class="tracking-card-header">
      <div>
        <small>${escapeHtml(report.id)}</small>
        <h5>${escapeHtml(report.pollutionType)} in ${escapeHtml(report.areaType)}</h5>
      </div>
      ${statusBadge(report.status)}
    </div>
    <div class="lookup-grid">
      <div>
        <small>Address</small>
        <strong>${escapeHtml(report.addressText)}</strong>
      </div>
      <div>
        <small>Assigned authority</small>
        <strong>${escapeHtml(report.assignedAuthority || "Unassigned")}</strong>
      </div>
      <div>
        <small>AI detection</small>
        <strong>${escapeHtml(report.aiDetectedType)} (${Math.round((report.aiConfidence || 0) * 100)}%)</strong>
      </div>
      <div>
        <small>Severity</small>
        <strong>${escapeHtml(report.severity)}</strong>
      </div>
    </div>
    ${report.imageUrl ? `<img class="preview-image" src="${escapeHtml(report.imageUrl)}" alt="Report evidence">` : ""}
    <p>${escapeHtml(report.description)}</p>
    <p><strong>Authority note:</strong> ${escapeHtml(report.resolutionNote || report.internalNote || "No note yet.")}</p>
    <div class="status-history">${history}</div>
  `;
}

function renderAiAnalysis(result) {
  if (!result) {
    elements.aiResultCard.classList.add("hidden");
    return;
  }
  state.aiAnalysis = result;
  elements.aiResultCard.classList.remove("hidden");
  elements.aiDetectedTypeText.textContent = result.detectedType;
  elements.aiConfidenceText.textContent = `${Math.round(result.confidence * 100)}%`;
  elements.aiSeverityText.textContent = result.suggestedSeverity;
  elements.aiReviewText.textContent = result.needsReview ? "Needs manual review" : "Ready to submit";
  elements.aiSummaryText.textContent = result.summary;

  const severitySelect = elements.reportForm.elements.severity;
  if (!severitySelect.value) severitySelect.value = result.suggestedSeverity;

  const pollutionTypeSelect = elements.reportForm.elements.pollutionType;
  if (!pollutionTypeSelect.value || pollutionTypeSelect.value === "Other") {
    pollutionTypeSelect.value = result.detectedType;
  }

  const descriptionField = elements.reportForm.elements.description;
  if (!descriptionField.value.trim()) descriptionField.value = result.summary;
}

function renderUploadPreview(imageData) {
  if (!imageData) {
    elements.uploadPreview.innerHTML = `
      <div class="upload-state">
        <i class="fa-solid fa-cloud-arrow-up"></i>
        <p>Upload a photo to run AI-assisted issue detection.</p>
      </div>
    `;
    return;
  }
  elements.uploadPreview.innerHTML = `<img class="preview-image" src="${imageData}" alt="Report preview">`;
}

async function analyzeCurrentImage() {
  if (!state.imageData) throw new Error("Please upload an image before analysis.");

  const payload = {
    imageData: state.imageData,
    fileName: state.fileName,
    mimeType: state.mimeType,
    areaType: elements.reportForm.elements.areaType.value,
    pollutionType: elements.reportForm.elements.pollutionType.value,
    description: elements.reportForm.elements.description.value,
  };
  const result = await api("/api/reports/analyze-image", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  renderAiAnalysis(result.analysis);
}

async function loadReports() {
  const data = await api("/api/reports");
  state.reports = data.reports;
  renderRecentReports();
  renderDashboardSummary();
  if (state.selectedReport) {
    const latest = state.reports.find((report) => report.id === state.selectedReport.id);
    if (latest) {
      state.selectedReport = latest;
      renderLookupResult(latest);
    }
  }
}

function renderDashboardSummary() {
  const summary = {
    submitted: state.reports.filter((item) => item.status === "Submitted").length,
    review: state.reports.filter((item) => item.status === "Under Review").length,
    progress: state.reports.filter((item) => item.status === "In Progress").length,
    resolved: state.reports.filter((item) => item.status === "Resolved").length,
  };
  elements.dashboardSummary.innerHTML = `
    <div class="summary-card"><span>Submitted</span><strong>${summary.submitted}</strong></div>
    <div class="summary-card"><span>Under Review</span><strong>${summary.review}</strong></div>
    <div class="summary-card"><span>In Progress</span><strong>${summary.progress}</strong></div>
    <div class="summary-card"><span>Resolved</span><strong>${summary.resolved}</strong></div>
  `;
}

function renderAdminReports() {
  if (!state.adminToken) {
    elements.authPanel.classList.remove("hidden");
    elements.adminPanel.classList.add("hidden");
    return;
  }

  elements.authPanel.classList.add("hidden");
  elements.adminPanel.classList.remove("hidden");
  elements.adminIdentity.textContent = state.adminUser || "Authority signed in";

  if (!state.reports.length) {
    elements.adminReports.innerHTML = `<div class="admin-report-card"><p>No reports are available yet.</p></div>`;
    return;
  }

  elements.adminReports.innerHTML = state.reports.map((report) => `
    <article class="admin-report-card" data-report-id="${escapeHtml(report.id)}">
      <div class="admin-card-header">
        <div>
          <small>${escapeHtml(report.id)}</small>
          <h5>${escapeHtml(report.pollutionType)} - ${escapeHtml(report.addressText)}</h5>
        </div>
        <div>
          ${statusBadge(report.status)}
          <p class="admin-meta">${escapeHtml(report.aiDetectedType)} | ${Math.round((report.aiConfidence || 0) * 100)}% confidence</p>
        </div>
      </div>
      ${report.imageUrl ? `<img class="preview-image" src="${escapeHtml(report.imageUrl)}" alt="Evidence for ${escapeHtml(report.id)}">` : ""}
      <p>${escapeHtml(report.description)}</p>
      <div class="admin-form-grid">
        <label>
          <span>Status</span>
          <select name="status">
            ${["Submitted", "Under Review", "Assigned", "In Progress", "Resolved", "Rejected"].map((status) => `
              <option value="${status}" ${report.status === status ? "selected" : ""}>${status}</option>
            `).join("")}
          </select>
        </label>
        <label>
          <span>Assigned authority</span>
          <input type="text" name="assignedAuthority" value="${escapeHtml(report.assignedAuthority || "")}" placeholder="Ward office, sanitation team, inspector">
        </label>
        <label class="field-full">
          <span>Internal note</span>
          <textarea name="internalNote" placeholder="Internal coordination note">${escapeHtml(report.internalNote || "")}</textarea>
        </label>
        <label class="field-full">
          <span>Resolution note</span>
          <textarea name="resolutionNote" placeholder="Public update or final action">${escapeHtml(report.resolutionNote || "")}</textarea>
        </label>
        <div class="field-full">
          <button type="button" class="button button-primary button-small admin-save-button">Save Update</button>
        </div>
      </div>
    </article>
  `).join("");
}

async function bootstrapAdmin() {
  if (!state.adminToken) {
    renderAdminReports();
    return;
  }
  try {
    const data = await api("/api/auth/me");
    state.adminUser = data.user.username;
    renderAdminReports();
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    state.adminToken = "";
    renderAdminReports();
  }
}

function beginPolling() {
  if (state.pollingHandle) clearInterval(state.pollingHandle);
  state.pollingHandle = setInterval(() => {
    loadReports().then(renderAdminReports).catch(() => {
      elements.pollingStatus.textContent = "Auto-refresh paused";
    });
  }, POLL_INTERVAL_MS);
}

async function onImageSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  state.fileName = file.name;
  state.mimeType = file.type || "image/jpeg";
  const reader = new FileReader();
  reader.onload = async () => {
    state.imageData = String(reader.result || "");
    renderUploadPreview(state.imageData);
    try {
      await analyzeCurrentImage();
      setMessage(elements.reportError, "");
    } catch (error) {
      setMessage(elements.reportError, error.message);
    }
  };
  reader.readAsDataURL(file);
}

async function onSubmitReport(event) {
  event.preventDefault();
  elements.reportSuccess.classList.add("hidden");
  setMessage(elements.reportError, "");

  try {
    if (!state.aiAnalysis) await analyzeCurrentImage();

    const formData = new FormData(elements.reportForm);
    const payload = {
      areaType: formData.get("areaType"),
      pollutionType: formData.get("pollutionType"),
      severity: formData.get("severity"),
      contactOptional: formData.get("contactOptional"),
      description: formData.get("description"),
      latitude: Number(formData.get("latitude")),
      longitude: Number(formData.get("longitude")),
      addressText: formData.get("addressText"),
      imageData: state.imageData,
      fileName: state.fileName,
      mimeType: state.mimeType,
      aiAnalysis: state.aiAnalysis,
    };

    const result = await api("/api/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    elements.reportSuccess.classList.remove("hidden");
    elements.reportSuccess.innerHTML = `
      <p class="eyebrow">Report submitted</p>
      <h4>${escapeHtml(result.report.id)}</h4>
      <p>Your report is now live in the public tracker. AI detected <strong>${escapeHtml(result.report.aiDetectedType)}</strong> with ${Math.round((result.report.aiConfidence || 0) * 100)}% confidence.</p>
      <p><strong>Current status:</strong> ${escapeHtml(result.report.status)}. Use the report ID above in the tracking section anytime.</p>
    `;

    elements.reportForm.reset();
    state.imageData = "";
    state.fileName = "";
    state.mimeType = "";
    state.aiAnalysis = null;
    renderAiAnalysis(null);
    renderUploadPreview("");
    elements.locationMessage.textContent = "Location not captured yet.";
    await loadReports();
    renderAdminReports();
  } catch (error) {
    setMessage(elements.reportError, error.message);
  }
}

function onLocate() {
  if (!navigator.geolocation) {
    elements.locationMessage.textContent = "Geolocation is not supported on this device. Enter coordinates manually.";
    return;
  }
  elements.locationMessage.textContent = "Getting your current location...";
  navigator.geolocation.getCurrentPosition(
    (position) => {
      elements.reportForm.elements.latitude.value = position.coords.latitude.toFixed(6);
      elements.reportForm.elements.longitude.value = position.coords.longitude.toFixed(6);
      elements.locationMessage.textContent = "Current location captured. Add a landmark for better authority routing.";
    },
    () => {
      elements.locationMessage.textContent = "Location permission denied. Enter coordinates and address manually.";
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
  );
}

async function onLookup(event) {
  event.preventDefault();
  const reportId = new FormData(elements.lookupForm).get("reportId");
  if (!reportId) {
    renderLookupResult(null);
    return;
  }
  try {
    const data = await api(`/api/reports/${encodeURIComponent(String(reportId).trim())}`);
    state.selectedReport = data.report;
    renderLookupResult(data.report);
  } catch (error) {
    elements.lookupResult.className = "lookup-result empty-state";
    elements.lookupResult.textContent = error.message;
  }
}

async function onLogin(event) {
  event.preventDefault();
  setMessage(elements.loginError, "");
  const formData = new FormData(elements.loginForm);
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: formData.get("username"),
        password: formData.get("password"),
      }),
    });
    state.adminToken = data.token;
    state.adminUser = data.user.username;
    localStorage.setItem(STORAGE_KEY, data.token);
    renderAdminReports();
  } catch (error) {
    setMessage(elements.loginError, error.message);
  }
}

async function onAdminClick(event) {
  const button = event.target.closest(".admin-save-button");
  if (!button) return;
  const card = button.closest(".admin-report-card");
  const reportId = card?.dataset.reportId;
  if (!reportId) return;

  const status = card.querySelector('select[name="status"]').value;
  const assignedAuthority = card.querySelector('input[name="assignedAuthority"]').value;
  const internalNote = card.querySelector('textarea[name="internalNote"]').value;
  const resolutionNote = card.querySelector('textarea[name="resolutionNote"]').value;

  button.disabled = true;
  button.textContent = "Saving...";
  try {
    await api(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status, assignedAuthority, internalNote, resolutionNote }),
    });
    await loadReports();
    renderAdminReports();
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Save Update";
  }
}

function onLogout() {
  state.adminToken = "";
  state.adminUser = "";
  localStorage.removeItem(STORAGE_KEY);
  renderAdminReports();
}

function initNavigationSpy() {
  const links = Array.from(document.querySelectorAll(".nav-link"));
  const sections = Array.from(document.querySelectorAll("header[id], section[id]"));
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const current = `#${entry.target.id}`;
      links.forEach((link) => link.classList.toggle("nav-link-active", link.getAttribute("href") === current));
    });
  }, { threshold: 0.35 });
  sections.forEach((section) => observer.observe(section));
}

async function init() {
  elements.imageUpload.addEventListener("change", onImageSelected);
  elements.reportForm.addEventListener("submit", onSubmitReport);
  elements.locateButton.addEventListener("click", onLocate);
  elements.reanalyzeButton.addEventListener("click", async () => {
    try {
      await analyzeCurrentImage();
    } catch (error) {
      setMessage(elements.reportError, error.message);
    }
  });
  elements.lookupForm.addEventListener("submit", onLookup);
  elements.loginForm.addEventListener("submit", onLogin);
  elements.adminReports.addEventListener("click", onAdminClick);
  elements.logoutButton.addEventListener("click", onLogout);
  initNavigationSpy();

  await loadReports();
  await bootstrapAdmin();
  renderAdminReports();
  beginPolling();
}

init().catch((error) => {
  console.error(error);
  elements.pollingStatus.textContent = "Load failed";
});
