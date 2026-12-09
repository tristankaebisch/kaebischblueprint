let trackerDebounceTimers = {};
let waterSyncTimer = null;
let pendingCheckInPhotos = { front: null, back: null, left: null, right: null };

// ==========================================
// WATER & DAILY TRACKER
// ==========================================
function getWaterStorageKey() {
  var today = new Date().toISOString().slice(0, 10);
  return "kb_water_" + (activeAthlete.name || "default") + "_" + today;
}

function loadPersistentWater() {
  var stored = 0;
  try { stored = parseFloat(localStorage.getItem(getWaterStorageKey())) || 0; } catch (e) { stored = 0; }
  dailyWaterOz = stored || Number(activeAthlete.waterLoggedOz) || 0;
  updateWaterUI();
}

function addWaterOz(delta) {
  if (delta < 0) dailyWaterOz = 0;
  else dailyWaterOz += delta;
  saveAndSyncWater(dailyWaterOz);
}

function previewWaterInput(rawVal) {
  var num = parseFloat(String(rawVal || "").replace(/[^0-9.]/g, ""));
  if (!isNaN(num) && num >= 0) { dailyWaterOz = num; updateWaterUI(true); }
}

function setExactWaterOz(rawVal) {
  var num = parseFloat(String(rawVal || "").replace(/[^0-9.]/g, ""));
  dailyWaterOz = (!isNaN(num) && num >= 0) ? num : 0;
  saveAndSyncWater(dailyWaterOz);
}

function saveAndSyncWater(ozVal) {
  dailyWaterOz = ozVal;
  try { localStorage.setItem(getWaterStorageKey(), dailyWaterOz); } catch (e) {}
  updateWaterUI();

  var rows = activeAthlete.dailyTracker || [];
  var dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var todayIdx = rows.findIndex(function(r) { return r.day === dayNames[new Date().getDay()]; });
  if (todayIdx === -1 && rows.length) todayIdx = 0;
  if (todayIdx > -1) {
    rows[todayIdx].water = dailyWaterOz ? String(dailyWaterOz) : "";
    var rowInput = document.getElementById("trk-wt-oz-" + todayIdx);
    if (rowInput) rowInput.value = rows[todayIdx].water;
  }

  clearTimeout(waterSyncTimer);
  waterSyncTimer = setTimeout(function() {
    callBlueprintBackend("saveWaterToSheet", {
      clientName: activeAthlete.name,
      rowIdx: (todayIdx > -1 && rows[todayIdx]) ? rows[todayIdx].rowIdx : 26,
      water: dailyWaterOz
    }, function() { triggerSaveToast("💧 " + dailyWaterOz + " oz Synced to DB ✓"); });
  }, 650);
}

function updateWaterUI(skipInputUpdate) {
  var goalOz = Number(activeAthlete.waterGoalOz) || 128;
  document.getElementById("water-oz-val").textContent = dailyWaterOz;
  var lbl = document.getElementById("water-target-label");
  if (lbl) lbl.textContent = "/ " + goalOz + " oz Prescribed (" + (activeAthlete.waterTarget || "120 - 200 oz") + ")";
  document.getElementById("water-bar-fill").style.width = Math.min(100, Math.round((dailyWaterOz / goalOz) * 100)) + "%";

  if (!skipInputUpdate) {
    var customInp = document.getElementById("water-custom-input");
    if (customInp) customInp.value = dailyWaterOz > 0 ? dailyWaterOz : "";
    var presetSel = document.getElementById("water-preset-select");
    if (presetSel) {
      var matchOpt = [].slice.call(presetSel.options).some(function(o) { return o.value === String(dailyWaterOz); });
      presetSel.value = matchOpt ? String(dailyWaterOz) : "";
    }
  }
  document.querySelectorAll(".water-preset-btn").forEach(function(btn) {
    btn.classList.toggle("active", btn.textContent.indexOf(String(dailyWaterOz) + " oz") === 0);
  });
}

function renderDailyTracker() {
  var rows = activeAthlete.dailyTracker || DEFAULT_TRACKER;
  document.getElementById("daily-rows-container").innerHTML = rows.map(function(rObj, idx) {
    return (
      '<div style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.06);">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
          '<strong style="font-family:var(--font-display);font-size:13px;color:var(--bp-bright);">' + escapeHtml(rObj.day) + (rObj.date ? ' <span style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);">(' + escapeHtml(rObj.date) + ')</span>' : '') + '</strong>' +
          '<span class="ex-save-badge" id="trk-save-' + idx + '">' + ((rObj.weight || rObj.steps || rObj.water) ? 'Synced ✓' : '') + '</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:6px;">' +
          '<input type="number" step="0.1" class="wt-inp" id="trk-wt-' + idx + '" value="' + escapeHtml(rObj.weight || "") + '" placeholder="Weight (lbs)" oninput="syncDailyTrackerRow(' + idx + ')">' +
          '<input type="number" class="step-inp" id="trk-st-' + idx + '" value="' + escapeHtml(rObj.steps || "") + '" placeholder="Steps" oninput="syncDailyTrackerRow(' + idx + ')">' +
          '<input type="number" class="cardio-inp" id="trk-cd-' + idx + '" value="' + escapeHtml(rObj.cardio || "") + '" placeholder="Cardio kcal" oninput="syncDailyTrackerRow(' + idx + ')">' +
          '<input type="text" inputmode="decimal" list="water-oz-options" class="water-inp" id="trk-wt-oz-' + idx + '" value="' + escapeHtml(rObj.water || "") + '" placeholder="Water (oz)" oninput="syncDailyTrackerRow(' + idx + ')" onchange="syncDailyTrackerRow(' + idx + ')">' +
        '</div>' +
      '</div>'
    );
  }).join("");
  recalcTracker();
}

function syncDailyTrackerRow(idx) {
  var rows = activeAthlete.dailyTracker || DEFAULT_TRACKER;
  var rObj = rows[idx];
  rObj.weight = document.getElementById("trk-wt-" + idx).value;
  rObj.steps = document.getElementById("trk-st-" + idx).value;
  rObj.cardio = document.getElementById("trk-cd-" + idx).value;
  var wEl = document.getElementById("trk-wt-oz-" + idx);
  rObj.water = wEl ? wEl.value.replace(/[^0-9.]/g, "") : "";
  if (rObj.water) { dailyWaterOz = parseFloat(rObj.water) || dailyWaterOz; updateWaterUI(); }
  recalcTracker();

  var badge = document.getElementById("trk-save-" + idx);
  if (badge) { badge.textContent = "Saving..."; badge.classList.remove("saved"); }
  clearTimeout(trackerDebounceTimers[idx]);
  trackerDebounceTimers[idx] = setTimeout(function() {
    callBlueprintBackend("saveDailyTrackerToSheet", {
      clientName: activeAthlete.name, rowIdx: rObj.rowIdx || (26 + idx),
      weight: rObj.weight, steps: rObj.steps, cardio: rObj.cardio, water: rObj.water
    }, function() {
      if (badge) { badge.textContent = "✓ Saved"; badge.classList.add("saved"); }
      triggerSaveToast();
    });
  }, 900);
}

function recalcTracker() {
  var weights = [].slice.call(document.querySelectorAll(".wt-inp")).map(function(i) { return parseFloat(i.value); }).filter(function(v) { return !isNaN(v); });
  var steps = [].slice.call(document.querySelectorAll(".step-inp")).map(function(i) { return parseInt(i.value, 10); }).filter(function(v) { return !isNaN(v); });
  if (weights.length) {
    document.getElementById("kpi-weight").textContent = (weights.reduce(function(a, b) { return a + b; }, 0) / weights.length).toFixed(1) + " lbs";
    document.getElementById("kpi-weighins").textContent = weights.length + " / 7 weigh-ins";
  } else {
    document.getElementById("kpi-weight").textContent = "—";
    document.getElementById("kpi-weighins").textContent = "0 / 7 weigh-ins";
  }
  if (steps.length) {
    var avgS = Math.round(steps.reduce(function(a, b) { return a + b; }, 0) / steps.length);
    document.getElementById("kpi-steps").textContent = avgS.toLocaleString();
    document.getElementById("kpi-miles").textContent = (avgS * 0.00047348).toFixed(2) + " Est. Miles · Goal " + activeAthlete.targetSteps.toLocaleString();
  } else {
    document.getElementById("kpi-steps").textContent = "—";
  }
}

// ==========================================
// WEEKLY CHECK-IN & IN-APP PHOTO UPLOADS
// ==========================================
function updateSundayCountdownBadge() {
  try {
    var now = new Date();
    var nextSun = new Date(now);
    nextSun.setDate(now.getDate() + ((7 - now.getDay()) % 7));
    nextSun.setHours(12, 0, 0, 0);
    if (now > nextSun) nextSun.setDate(nextSun.getDate() + 7);
    var diffHrs = Math.max(1, Math.round((nextSun - now) / 3600000));
    var label = diffHrs >= 24 ? ("⏳ DUE IN " + Math.floor(diffHrs / 24) + "D " + (diffHrs % 24) + "H (SUN 12PM CT)") : ("⏳ DUE IN " + diffHrs + " HRS (SUN 12PM CT)");
    var pill = document.getElementById("checkin-countdown-pill");
    if (pill && pill.textContent.indexOf("SUBMITTED") === -1) pill.textContent = label;
  } catch (e) {}
}

function setRating(inputId, val, btn) {
  document.getElementById(inputId).value = val;
  btn.parentElement.querySelectorAll(".rate-btn").forEach(function(b) { b.classList.remove("active"); });
  btn.classList.add("active");
  saveCheckInDraft();
}

function getCheckInDraftKey() { return "kb_ci_draft_" + (activeAthlete.name || "default"); }

function saveCheckInDraft() {
  try {
    var ids = ["ci-weight","ci-nut-rate","ci-nut-ans","ci-trn-rate","ci-trn-ans","ci-hng-rate","ci-hng-ans","ci-bloat-ans","ci-sleep-hrs","ci-slp-rate","ci-slp-ans","ci-water-ans","ci-focus-ans","ci-perf-ans","ci-breakdown-ans","ci-rec-ans","ci-vol-ans","ci-mot-rate","ci-mot-ans","ci-joint-ans","ci-eng-rate","ci-eng-ans","ci-bg","ci-bp","ci-win-ans","ci-notes-ans"];
    var draft = {};
    ids.forEach(function(id) { var el = document.getElementById(id); if (el) draft[id] = el.value; });
    localStorage.setItem(getCheckInDraftKey(), JSON.stringify(draft));
  } catch (e) {}
}

function loadCheckInDraftAndAutoWeight() {
  try {
    var raw = localStorage.getItem(getCheckInDraftKey());
    if (raw) {
      var draft = JSON.parse(raw);
      Object.keys(draft).forEach(function(id) { var el = document.getElementById(id); if (el && draft[id] !== undefined && draft[id] !== "") el.value = draft[id]; });
    }
    var wtEl = document.getElementById("ci-weight");
    if (wtEl && !wtEl.value) {
      var rows = activeAthlete.dailyTracker || [];
      for (var i = rows.length - 1; i >= 0; i--) { if (rows[i].weight) { wtEl.value = rows[i].weight; break; } }
    }
  } catch (e) {}
}

function handleCheckInPhotoSelect(angle, inputEl) {
  if (!inputEl.files || !inputEl.files[0]) return;
  pendingCheckInPhotos[angle] = inputEl.files[0];
  var preview = document.getElementById("ci-preview-" + angle);
  if (preview) {
    preview.src = URL.createObjectURL(inputEl.files[0]);
    preview.style.display = "block";
  }
  triggerSaveToast("📸 " + angle.toUpperCase() + " photo ready");
}

async function handleCheckInSubmit() {
  var submitBtn = document.getElementById("ci-submit-btn");
  if (submitBtn) { submitBtn.textContent = "⏳ UPLOADING PHOTOS & SAVING..."; submitBtn.disabled = true; }

  var uploadedPhotos = [];
  var angles = ["front", "back", "left", "right"];
  for (var i = 0; i < angles.length; i++) {
    var ang = angles[i];
    if (pendingCheckInPhotos[ang]) {
      try {
        var url = await uploadCheckInPhotoFile(pendingCheckInPhotos[ang], ang);
        uploadedPhotos.push({ angle: ang, url: url });
      } catch (e) { console.error("Photo upload failed for " + ang, e); }
    }
  }

  var payload = {
    clientName: activeAthlete.name,
    weight: document.getElementById("ci-weight").value,
    nutritionRate: document.getElementById("ci-nut-rate").value,
    nutritionAns: document.getElementById("ci-nut-ans").value,
    trainingRate: document.getElementById("ci-trn-rate").value,
    trainingAns: document.getElementById("ci-trn-ans").value,
    hungerRate: document.getElementById("ci-hng-rate").value,
    hungerAns: document.getElementById("ci-hng-ans").value,
    bloatingAns: document.getElementById("ci-bloat-ans").value,
    sleepHours: document.getElementById("ci-sleep-hrs").value,
    sleepRate: document.getElementById("ci-slp-rate").value,
    sleepAns: document.getElementById("ci-slp-ans").value,
    waterAns: document.getElementById("ci-water-ans").value,
    focusPumpsAns: document.getElementById("ci-focus-ans").value,
    gymPerfAns: document.getElementById("ci-perf-ans").value,
    trainingBreakdownAns: document.getElementById("ci-breakdown-ans").value,
    recoveryAns: document.getElementById("ci-rec-ans").value,
    volumeNeedsAns: document.getElementById("ci-vol-ans").value,
    motivationRate: document.getElementById("ci-mot-rate").value,
    motivationAns: document.getElementById("ci-mot-ans").value,
    jointPainAns: document.getElementById("ci-joint-ans").value,
    energyRate: document.getElementById("ci-eng-rate").value,
    energyAns: document.getElementById("ci-eng-ans").value,
    bloodSugar: document.getElementById("ci-bg").value,
    bloodPressure: document.getElementById("ci-bp").value,
    bigWin: document.getElementById("ci-win-ans").value,
    coachNotes: document.getElementById("ci-notes-ans").value,
    photoUrls: uploadedPhotos
  };

  try { localStorage.removeItem(getCheckInDraftKey()); } catch (e) {}
  pendingCheckInPhotos = { front: null, back: null, left: null, right: null };

  if (submitBtn) { submitBtn.textContent = "SUBMIT WEEKLY CHECK-IN & OPEN WHATSAPP →"; submitBtn.disabled = false; }

  var pill = document.getElementById("checkin-countdown-pill");
  if (pill) {
    pill.textContent = "✅ SUBMITTED THIS WEEK";
    pill.style.background = "rgba(16, 185, 129, 0.16)";
    pill.style.color = "var(--status-green)";
    pill.style.borderColor = "var(--status-green)";
  }

  var waMsg = encodeURIComponent(
    "Kaebisch Blueprint Check-In (" + activeAthlete.name + "):\n" +
    "Current Weight: " + payload.weight + " lbs | Nutrition: " + payload.nutritionRate + "/5 | Training: " + payload.trainingRate + "/5\n" +
    "Big Win: " + payload.bigWin + "\n" +
    (uploadedPhotos.length ? ("Uploaded " + uploadedPhotos.length + " physique photos directly in the portal! ") : "") +
    "Attaching 4-6 training videos now!"
  );
  document.getElementById("wa-handoff-link").href = "https://wa.me/16085015750?text=" + waMsg;
  document.getElementById("whatsapp-modal").classList.add("open");

  callBlueprintBackend("submitWeeklyCheckIn", payload);
}

function closeModal() { document.getElementById("whatsapp-modal").classList.remove("open"); }
