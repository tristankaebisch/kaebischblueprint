let setDebounceTimers = {};
let restTimerInterval = null;
let restSecondsLeft = 0;

// ==========================================
// FLOATING REST TIMER (AUTO-STARTS ON LOG)
// ==========================================
function startRestTimer(seconds) {
  clearInterval(restTimerInterval);
  restSecondsLeft = seconds || 120;
  var bar = document.getElementById("rest-timer-bar");
  if (bar) bar.classList.add("active");
  updateRestTimerUI();
  restTimerInterval = setInterval(function() {
    restSecondsLeft--;
    updateRestTimerUI();
    if (restSecondsLeft <= 0) {
      clearInterval(restTimerInterval);
      restTimerInterval = null;
      playTimerBeep();
      triggerSaveToast("⏱️ Rest Complete — Hit Next Set!");
    }
  }, 1000);
}

function adjustRestTimer(delta) {
  restSecondsLeft = Math.max(0, restSecondsLeft + delta);
  updateRestTimerUI();
}

function stopRestTimer() {
  clearInterval(restTimerInterval);
  restTimerInterval = null;
  var bar = document.getElementById("rest-timer-bar");
  if (bar) bar.classList.remove("active");
}

function updateRestTimerUI() {
  var disp = document.getElementById("rest-timer-display");
  if (!disp) return;
  var m = Math.floor(restSecondsLeft / 60);
  var s = restSecondsLeft % 60;
  disp.textContent = m + ":" + (s < 10 ? "0" : "") + s;
  disp.style.color = restSecondsLeft <= 10 ? "var(--status-yellow)" : "var(--status-green)";
}

function playTimerBeep() {
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    var osc = ctx.createOscillator();
    osc.type = "sine"; osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.25);
  } catch (e) {}
}

// ==========================================
// RULES GATE & PLATE CALCULATOR
// ==========================================
function getRulesGateKey() { return "kb_rules_ack_" + (activeAthlete.name || "default"); }

function loadTrainingRulesGate() {
  if (isCoachAdminMode) {
    document.getElementById("training-lock-banner").style.display = "none";
    document.getElementById("training-interactive-zone").classList.remove("workout-locked");
    document.getElementById("rules-gate-body").style.display = "none";
    document.getElementById("rules-count-pill").textContent = "6 of 6";
    document.getElementById("rules-count-pill").classList.add("complete");
    document.getElementById("rules-header-title").textContent = "✅ COACH ADMIN MODE — LOGGING UNLOCKED";
    return;
  }
  var cbs = document.querySelectorAll(".train-rule-cb");
  var unlocked = false;
  try { unlocked = localStorage.getItem(getRulesGateKey()) === "6"; } catch (e) {}
  cbs.forEach(function(cb) { cb.checked = unlocked; });
  updateTrainingRulesGate(unlocked);
}

function updateTrainingRulesGate(collapseImmediately) {
  var cbs = [].slice.call(document.querySelectorAll(".train-rule-cb"));
  var checkedCount = cbs.filter(function(c) { return c.checked; }).length;
  var pill = document.getElementById("rules-count-pill");
  var lockBanner = document.getElementById("training-lock-banner");
  var zone = document.getElementById("training-interactive-zone");
  var body = document.getElementById("rules-gate-body");
  var title = document.getElementById("rules-header-title");
  pill.textContent = checkedCount + " of 6";

  if (checkedCount === 6) {
    pill.classList.add("complete");
    lockBanner.style.display = "none";
    zone.classList.remove("workout-locked");
    title.textContent = "✅ 6 OF 6 TRAINING RULES ACKNOWLEDGED (TAP TO REVIEW)";
    if (collapseImmediately) body.style.display = "none";
    try { localStorage.setItem(getRulesGateKey(), "6"); } catch (e) {}
  } else {
    pill.classList.remove("complete");
    lockBanner.style.display = "block";
    zone.classList.add("workout-locked");
    body.style.display = "block";
    title.textContent = "READ BEFORE YOU TRAIN";
    try { localStorage.removeItem(getRulesGateKey()); } catch (e) {}
  }
}

function toggleRulesBody() {
  var body = document.getElementById("rules-gate-body");
  body.style.display = (body.style.display === "none") ? "block" : "none";
}

function openPlateCalcModal() {
  document.getElementById("plate-calc-modal").classList.add("open");
  calculateBarbellPlates();
}

function calculateBarbellPlates() {
  var total = parseFloat(document.getElementById("plate-target-weight").value) || 45;
  var box = document.getElementById("plate-results-box");
  if (total <= 45) {
    box.innerHTML = '<span style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">Empty 45 lb Barbell</span>';
    return;
  }
  var perSide = (total - 45) / 2;
  var plates = [45, 35, 25, 10, 5, 2.5];
  var out = [];
  plates.forEach(function(p) {
    var count = Math.floor((perSide + 0.001) / p);
    if (count > 0) { out.push('<span class="plate-pill">' + count + ' × ' + p + ' lb</span>'); perSide -= count * p; }
  });
  box.innerHTML = out.length ? out.join("") : '<span style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">Empty 45 lb Barbell</span>';
}

// ==========================================
// NORMALIZE, e1RM, VOLUME & RENDER SPLIT
// ==========================================
function calcE1RM(load, reps) {
  var l = parseFloat(load) || 0;
  var r = parseFloat(reps) || 0;
  if (l <= 0 || r <= 0) return 0;
  if (r === 1) return Math.round(l);
  return Math.round(l * (1 + r / 30));
}

function normalizeExerciseWorkingSets(trainingList) {
  (trainingList || []).forEach(function(dayObj) {
    (dayObj.exercises || []).forEach(function(ex) {
      var backoffClean = String(ex.backoff || "").trim();
      ex.hasBackoff = Boolean(backoffClean && !["-", "—", "–", "none", "n/a"].includes(backoffClean.toLowerCase()));
      var rawW = parseInt(ex.working, 10);
      if (isNaN(rawW) || rawW < 1) rawW = 1;
      var repsMatch = String(ex.reps || "").match(/^(\d+)\s*x\s*/i);
      var setCount = repsMatch ? (parseInt(repsMatch[1], 10) || rawW) : rawW;
      ex.workingCount = Math.max(1, Math.min(setCount, 6));

      var loads = String(ex.topLoad || "").split(/\s*\/\s*|\s*,\s*/);
      var reps = String(ex.topReps || "").split(/\s*\/\s*|\s*,\s*/);
      var rirs = String(ex.topRir || "").split(/\s*\/\s*|\s*,\s*/);

      if (!Array.isArray(ex.workingSets) || ex.workingSets.length !== ex.workingCount) {
        ex.workingSets = [];
        for (var s = 0; s < ex.workingCount; s++) {
          ex.workingSets.push({ load: loads[s] || "", reps: reps[s] || "", rir: rirs[s] || "" });
        }
      }
      if (ex.prevLoad === undefined) ex.prevLoad = parseFloat(loads[0]) || 0;
      if (ex.prevReps === undefined) ex.prevReps = parseFloat(reps[0]) || 0;
    });
  });
}

function filterTrainingDay(val) {
  activeAthlete.selectedTrainDayIdx = parseInt(val, 10);
  try { localStorage.setItem("kb_last_train_day_" + (activeAthlete.name || "default"), activeAthlete.selectedTrainDayIdx); } catch (e) {}
  renderWorkoutSplit();
}

function getProgressionBadgeHtml(ex) {
  var firstSet = (ex.workingSets && ex.workingSets[0]) ? ex.workingSets[0] : { load: ex.topLoad, reps: ex.topReps };
  var curLoad = parseFloat(firstSet.load) || parseFloat(ex.topLoad) || 0;
  var curReps = parseFloat(firstSet.reps) || parseFloat(ex.topReps) || 0;
  var baseLoad = parseFloat(ex.prevLoad) || 0;
  var baseReps = parseFloat(ex.prevReps) || 0;

  if (!curLoad || !baseLoad) {
    return (baseLoad || baseReps) ? ('Last wk: ' + (baseLoad || "—") + ' lbs × ' + (baseReps || "—")) : 'Auto-saves';
  }
  if (curLoad > baseLoad || (curLoad === baseLoad && curReps > baseReps)) return '<span class="prog-badge up">▲ Progress</span>';
  if (curLoad === baseLoad && curReps === baseReps) return '<span class="prog-badge same">= Matched</span>';
  return '<span class="prog-badge down">▼ Dropped</span>';
}

function renderWorkoutSplit() {
  var selEl = document.getElementById("training-day-select");
  var daysList = activeAthlete.training || [];
  var countEl = document.getElementById("total-days-count");
  if (countEl) countEl.textContent = daysList.length + " DAYS";

  // Weekly Total Hard Sets KPI
  var totalWeeklySets = 0;
  daysList.forEach(function(d) {
    if (!d.isRest) (d.exercises || []).forEach(function(e) { totalWeeklySets += (parseInt(e.working, 10) || 1); });
  });
  var volEl = document.getElementById("weekly-volume-pill");
  if (volEl) volEl.textContent = totalWeeklySets + " WEEKLY HARD SETS";

  selEl.innerHTML =
    '<option value="-1" ' + (activeAthlete.selectedTrainDayIdx === -1 ? "selected" : "") + '>SHOW ALL DAYS (' + daysList.length + ')</option>' +
    daysList.map(function(d, idx) {
      return '<option value="' + idx + '" ' + (activeAthlete.selectedTrainDayIdx === idx ? "selected" : "") + '>' + escapeHtml(d.day) + '</option>';
    }).join("");

  document.getElementById("workout-split-container").innerHTML = daysList.map(function(dayObj, dIdx) {
    if (activeAthlete.selectedTrainDayIdx !== -1 && activeAthlete.selectedTrainDayIdx !== dIdx) return "";

    var isRestDay =
  Boolean(dayObj && dayObj.isRest) ||
  (dayObj && dayObj.type === "rest") ||
  (dayObj && dayObj.trackLoadReps === false) ||
  /rest\s*&\s*neural\s*recovery/i.test(String((dayObj && dayObj.day) || ""));

if (isRestDay) {
  var athleteSteps =
    (activeAthlete && (activeAthlete.targetSteps || activeAthlete.target_steps)) || "";
  var athleteWater =
    (activeAthlete && (activeAthlete.waterTarget || activeAthlete.water_target)) || "";

  var protocolFocus =
    (dayObj.protocolFocus || dayObj.protocol_focus || "Complete CNS Recovery").trim();
  var dailySteps =
    (dayObj.dailySteps || dayObj.daily_steps || (athleteSteps ? athleteSteps + " Steps" : "10,000 Steps")).toString().trim();
  var cardioSession =
    (dayObj.cardioSession || dayObj.cardio_session || dayObj.cardio || "200 kcal (if scheduled)").toString().trim();
  var baselineHydration =
    (dayObj.baselineHydration || dayObj.baseline_hydration || dayObj.hydration || athleteWater || "128 - 200 oz").toString().trim();
  var sleepTarget =
    (dayObj.sleepTarget || dayObj.sleep_target || "8.0+ Hours").toString().trim();
  var restSplit =
    (dayObj.restDayNutritionSplit || dayObj.rest_day_nutrition_split || dayObj.restSplit || "Rest Day Split").toString().trim();
  var recoveryNotes =
    (dayObj.notes || dayObj.coachingDirectives || dayObj.coaching_directives || "Zero resistance training. Prioritize muscular glycogen replenishment, gastrointestinal rest, and tissue repair.").toString().trim();

  return (
    '<div class="card" style="border-left:4px solid var(--bp-primary);">' +
      '<div class="card-header"><span class="mono-label">' + escapeHtml(dayObj.day) + '</span></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;font-size:12px;margin-bottom:10px;">' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Protocol Focus</div><div style="color:#fff;font-weight:600;">' + escapeHtml(protocolFocus) + '</div></div>' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Daily Steps</div><div style="color:#fff;font-weight:600;">' + escapeHtml(dailySteps) + '</div></div>' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Cardio Session</div><div style="color:#fff;font-weight:600;">' + escapeHtml(cardioSession) + '</div></div>' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Baseline Hydration</div><div style="color:#fff;font-weight:600;">' + escapeHtml(baselineHydration) + '</div></div>' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Sleep Target</div><div style="color:#fff;font-weight:600;">' + escapeHtml(sleepTarget) + '</div></div>' +
        '<div><div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;">Rest Day Nutrition Split</div><div style="color:#fff;font-weight:600;">' + escapeHtml(restSplit) + '</div></div>' +
      '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);line-height:1.5;border-top:1px solid rgba(255,255,255,0.08);padding-top:8px;">' +
        '<div style="color:var(--text-muted);font-size:10px;text-transform:uppercase;margin-bottom:2px;">Coaching Directives &amp; CNS Recovery Notes</div>' +
        '<div style="color:#e5e7eb;">' + escapeHtml(recoveryNotes) + '</div>' +
      '</div>' +
    '</div>'
  );
}

    var exHtml = (dayObj.exercises || []).map(function(ex, eIdx) {
      var backoffClean = String(ex.backoff || "").trim();
      var hasBackoff = Boolean(backoffClean && !["-", "—", "–", "none", "n/a"].includes(backoffClean.toLowerCase()));
      var setCount = Math.max(1, Math.min(Number(ex.workingCount) || 1, 6));
      var roleLabel = hasBackoff ? "TOP + BACK-OFF" : (setCount + " WORKING SET" + (setCount > 1 ? "S" : ""));
      var videoBadge = ex.videoCheck ? '<span class="video-check-pill">📹 FILM SET</span>' : '';
      var demoLink = ex.videoUrl ? '<a href="' + escapeHtml(ex.videoUrl) + '" target="_blank" class="demo-vid-btn">▶ DEMO</a>' : '';

      var firstSet = (ex.workingSets && ex.workingSets[0]) ? ex.workingSets[0] : {};
      var e1rm = calcE1RM(firstSet.load || ex.topLoad, firstSet.reps || ex.topReps);
      var e1rmBadge = e1rm > 0 ? '<span class="e1rm-tag">e1RM: ' + e1rm + ' lb</span>' : '';

      var suggestedBackoff = firstSet.load ? ('~' + Math.round(parseFloat(firstSet.load) * 0.85) + ' lbs') : 'Lbs (-15%)';
      var lastRefText = (ex.prevLoad || ex.prevReps) ? (' · Last wk: ' + (ex.prevLoad || "—") + ' lbs × ' + (ex.prevReps || "—")) : '';
      var cueHtml = ex.cue ? ('<div style="font-size:11px;color:var(--text-muted);margin-bottom:6px;">💡 ' + escapeHtml(ex.cue) + '</div>') : '';

      var workingSetRowsHtml = "";
      for (var s = 0; s < setCount; s++) {
        var sData = (ex.workingSets && ex.workingSets[s]) ? ex.workingSets[s] : { load: "", reps: "", rir: "" };
        var rowLabel = setCount > 1 ? ("WORKING SET " + (s + 1)) : "WORKING/TOP SET";
        workingSetRowsHtml += (
          '<div class="train-set-grid">' +
            '<span style="color:var(--bp-bright);font-weight:700;">' + rowLabel + '</span>' +
            '<input type="number" step="0.5" placeholder="Load (lbs)" id="tl-' + dIdx + '-' + eIdx + '-' + s + '" value="' + escapeHtml(sData.load || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
            '<input type="number" step="1" placeholder="Reps" id="tr-' + dIdx + '-' + eIdx + '-' + s + '" value="' + escapeHtml(sData.reps || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
            '<input type="number" step="0.5" placeholder="RIR" id="trir-' + dIdx + '-' + eIdx + '-' + s + '" value="' + escapeHtml(sData.rir || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
          '</div>'
        );
      }

      var backoffRowHtml = hasBackoff ? (
        '<div class="train-set-grid">' +
          '<span style="color:var(--text-muted);font-weight:600;">BACK-OFF</span>' +
          '<input type="number" step="0.5" placeholder="' + suggestedBackoff + '" id="bl-' + dIdx + '-' + eIdx + '" value="' + escapeHtml(ex.backLoad || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
          '<input type="number" step="1" placeholder="Reps (' + escapeHtml(backoffClean) + ')" id="br-' + dIdx + '-' + eIdx + '" value="' + escapeHtml(ex.backReps || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
          '<input type="number" step="0.5" placeholder="RIR" id="brir-' + dIdx + '-' + eIdx + '" value="' + escapeHtml(ex.backRir || "") + '" oninput="syncSet(' + dIdx + ',' + eIdx + ')">' +
        '</div>'
      ) : '';

      return (
        '<div style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.06);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<div>' +
              '<span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);margin-right:6px;">' + (eIdx + 1) + '.</span>' +
              '<strong style="font-size:14px;color:#fff;font-family:var(--font-display);">' + escapeHtml(ex.name) + '</strong>' +
              '<span class="role-tag">' + roleLabel + '</span>' + e1rmBadge +
              '<button type="button" class="history-btn" data-ex="' + escapeHtml(ex.name) + '" onclick="openLiftHistoryDrawer(this.getAttribute(\'data-ex\'))">🕒 HISTORY</button>' +
              demoLink + videoBadge +
            '</div>' +
            '<span class="ex-save-badge" id="save-status-' + dIdx + '-' + eIdx + '">' + getProgressionBadgeHtml(ex) + '</span>' +
          '</div>' +
          '<div style="font-family:var(--font-mono);font-size:11px;color:var(--status-yellow);margin:4px 0 4px;">' +
            'Target: ' + escapeHtml(ex.working) + ' × ' + escapeHtml(ex.reps) + (hasBackoff ? ' (Back-Off: ' + escapeHtml(backoffClean) + ')' : '') + ' · tempo ' + escapeHtml(ex.tempo || "3-1-0-1") + ' · ' + escapeHtml(ex.rir || "0-2") + ' RIR' + lastRefText +
          '</div>' +
          cueHtml + workingSetRowsHtml + backoffRowHtml +
        '</div>'
      );
    }).join("");

    return '<div class="card"><div class="card-header"><span class="mono-label">' + escapeHtml(dayObj.day) + '</span><button type="button" class="ctrl-btn" style="padding:3px 8px;font-size:10px;" onclick="startRestTimer(120)">⏱️ 2:00 REST</button></div>' + exHtml + '</div>';
  }).join("");
}

function syncSet(dIdx, eIdx) {
  var dayObj = activeAthlete.training[dIdx];
  var ex = dayObj.exercises[eIdx];
  var setCount = Math.max(1, Math.min(Number(ex.workingCount) || 1, 6));
  var updatedSets = [];

  for (var s = 0; s < setCount; s++) {
    var lEl = document.getElementById("tl-" + dIdx + "-" + eIdx + "-" + s);
    var rEl = document.getElementById("tr-" + dIdx + "-" + eIdx + "-" + s);
    var rirEl = document.getElementById("trir-" + dIdx + "-" + eIdx + "-" + s);
    updatedSets.push({ load: lEl ? lEl.value.trim() : "", reps: rEl ? rEl.value.trim() : "", rir: rirEl ? rirEl.value.trim() : "" });
  }

  ex.workingSets = updatedSets;
  ex.topLoad = updatedSets.some(function(x) { return x.load !== ""; }) ? updatedSets.map(function(x) { return x.load; }).join(" / ") : "";
  ex.topReps = updatedSets.some(function(x) { return x.reps !== ""; }) ? updatedSets.map(function(x) { return x.reps; }).join(" / ") : "";
  ex.topRir = updatedSets.some(function(x) { return x.rir !== ""; }) ? updatedSets.map(function(x) { return x.rir; }).join(" / ") : "";

  var blEl = document.getElementById("bl-" + dIdx + "-" + eIdx);
  var brEl = document.getElementById("br-" + dIdx + "-" + eIdx);
  var brirEl = document.getElementById("brir-" + dIdx + "-" + eIdx);
  ex.backLoad = blEl ? blEl.value : "";
  ex.backReps = brEl ? brEl.value : "";
  ex.backRir = brirEl ? brirEl.value : "";

  var curLoad = parseFloat(updatedSets[0] ? updatedSets[0].load : ex.topLoad) || 0;
  var curReps = parseFloat(updatedSets[0] ? updatedSets[0].reps : ex.topReps) || 0;
  var baseLoad = parseFloat(ex.prevLoad) || 0;
  var baseReps = parseFloat(ex.prevReps) || 0;
  if (blEl && curLoad > 0) blEl.placeholder = "~" + Math.round(curLoad * 0.85) + " lbs";

  var statusBadge = document.getElementById("save-status-" + dIdx + "-" + eIdx);
  if (statusBadge) { statusBadge.textContent = "Saving..."; statusBadge.classList.remove("saved", "pr-hit"); }

  var timerKey = dIdx + "_" + eIdx;
  clearTimeout(setDebounceTimers[timerKey]);
  setDebounceTimers[timerKey] = setTimeout(function() {
    callBlueprintBackend("saveTrainingSetToSheet", {
      clientName: activeAthlete.name, dayName: dayObj.day, exerciseName: ex.name, rowIdx: ex.rowIdx,
      workingSets: ex.workingSets, topLoad: ex.topLoad, topReps: ex.topReps, topRir: ex.topRir,
      backLoad: ex.backLoad, backReps: ex.backReps, backRir: ex.backRir
    }, function() {
      var beatWeight = baseLoad > 0 && curLoad > baseLoad;
      var beatReps = baseLoad > 0 && curLoad === baseLoad && curReps > baseReps;
      if (beatWeight || beatReps) {
        var diffMsg = beatWeight ? ("+" + Math.round((curLoad - baseLoad) * 10) / 10 + " lbs") : ("+" + (curReps - baseReps) + " reps");
        if (statusBadge) { statusBadge.innerHTML = '🔥 PR! ' + diffMsg; statusBadge.classList.add("pr-hit"); }
        triggerSaveToast("🔥 PR Hit (" + diffMsg + ") on " + ex.name + "!");
      } else {
        if (statusBadge) {
          var badgeHtml = getProgressionBadgeHtml(ex);
          statusBadge.innerHTML = badgeHtml.indexOf("prog-badge") !== -1 ? (badgeHtml + ' <span style="color:var(--status-green);margin-left:4px;">✓</span>') : "✓ Saved to DB";
          if (badgeHtml.indexOf("prog-badge") === -1) statusBadge.classList.add("saved");
        }
        triggerSaveToast("Saved ✓");
      }
      if (curLoad > 0 && curReps > 0) startRestTimer(120);
    });
  }, 900);
}
// ==========================================
// MID-WORKOUT LIFT HISTORY DRAWER
// ==========================================
let liftHistoryCache = { client: "", logs: [] };

function openLiftHistoryDrawer(exName) {
  var sheet = document.getElementById("lift-history-sheet");
  var titleEl = document.getElementById("lh-title");
  var bodyEl = document.getElementById("lh-body");
  if (!sheet || !titleEl || !bodyEl) return;

  titleEl.textContent = "🕒 " + exName.toUpperCase();
  sheet.classList.add("open");

  if (liftHistoryCache.client === activeAthlete.name && liftHistoryCache.logs.length) {
    renderLiftHistoryRows(exName, liftHistoryCache.logs);
    return;
  }

  bodyEl.innerHTML = '<div style="text-align:center;padding:24px 0;color:var(--text-muted);font-family:var(--font-mono);font-size:11px;">Loading lift history...</div>';
  callBlueprintBackend("getClientHistory", {
    authPin: sessionPinToken || activeAthlete.pin,
    clientName: activeAthlete.name
  }, function(res) {
    if (res && res.success) {
      liftHistoryCache = { client: activeAthlete.name, logs: res.gymLogs || [] };
      renderLiftHistoryRows(exName, liftHistoryCache.logs);
    } else {
      bodyEl.innerHTML = '<div style="text-align:center;padding:20px 0;color:var(--text-muted);font-size:12px;">Could not load history right now.</div>';
    }
  });
}

function renderLiftHistoryRows(exName, allLogs) {
  var bodyEl = document.getElementById("lh-body");
  var matches = (allLogs || []).filter(function(l) {
    return String(l.exerciseName || "").toLowerCase() === String(exName || "").toLowerCase();
  }).slice(0, 6);

  if (!matches.length) {
    bodyEl.innerHTML = '<div style="text-align:center;padding:20px 0;color:var(--text-muted);font-size:12px;">No past sessions logged for <strong>' + escapeHtml(exName) + '</strong> yet. Log today\'s set to start tracking!</div>';
    return;
  }

  var pts = matches.slice().reverse().map(function(l) {
    var ld = parseFloat(String(l.topLoad || "").split("/")[0]) || 0;
    var rp = parseFloat(String(l.topReps || "").split("/")[0]) || 0;
    return { val: calcE1RM(ld, rp), label: (l.loggedAt || "").slice(5, 10) };
  }).filter(function(p) { return p.val > 0; });

  var chartHtml = (pts.length >= 2 && typeof buildSvgLineChart === "function")
    ? '<div class="chart-box" style="margin-bottom:12px;"><div class="mono-label" style="font-size:10px;color:#38BDF8;margin-bottom:6px;">📈 ESTIMATED 1RM TREND (LBS)</div>' + buildSvgLineChart(pts, "#38BDF8", " lb") + '</div>'
    : '';

  var rowsHtml = matches.map(function(l) {
    var ld = parseFloat(String(l.topLoad || "").split("/")[0]) || 0;
    var rp = parseFloat(String(l.topReps || "").split("/")[0]) || 0;
    var e1rm = calcE1RM(ld, rp);
    return (
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--bg-input);border:1px solid var(--border-cad);border-radius:8px;margin-bottom:6px;">' +
        '<div>' +
          '<div style="font-family:var(--font-mono);font-size:11px;color:var(--bp-bright);font-weight:700;">' + escapeHtml((l.loggedAt || "").slice(0, 10)) + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);">' + escapeHtml(l.dayName || "") + '</div>' +
        '</div>' +
        '<div style="text-align:right;font-family:var(--font-mono);">' +
          '<div style="font-size:13px;font-weight:800;color:#fff;">' + escapeHtml(l.topLoad || "—") + ' lbs × ' + escapeHtml(l.topReps || "—") + '</div>' +
          '<div style="font-size:10px;color:var(--status-green);">' + (e1rm > 0 ? ('e1RM: ' + e1rm + ' lb') : '') + (l.backLoad ? (' · BO: ' + escapeHtml(l.backLoad) + '×' + escapeHtml(l.backReps || "—")) : '') + '</div>' +
        '</div>' +
      '</div>'
    );
  }).join("");

  bodyEl.innerHTML = chartHtml + rowsHtml;
}

function closeLiftHistoryDrawer() {
  var sheet = document.getElementById("lift-history-sheet");
  if (sheet) sheet.classList.remove("open");
}
