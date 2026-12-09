let coachEditTraining = [];
let coachEditMeals = [];
let coachEditSupps = [];
let clientHubData = { checkIns: [], gymLogs: [] };
let clientHubTab = "checkins";
let selectedChartExercise = "";
let photoCompareLeftIdx = 0;
let photoCompareRightIdx = 0;
let photoCompareAngle = "front";
let coachTemplatesCache = [];
let activeAdminIndex = 0;
let directorySearchQuery = "";
let directoryFilterMode = "all";

// ==========================================
// CLIENT METRICS, DIRECTORY & COACH TOOLS
// ==========================================
function getClientRosterMetrics(c) {
  var rows = c.dailyTracker || [];
  var weights = rows.map(function(r) { return parseFloat(r.weight); }).filter(function(v) { return !isNaN(v); });
  var stepsArr = rows.map(function(r) { return parseInt(r.steps, 10); }).filter(function(v) { return !isNaN(v) && v > 0; });
  var avgW = weights.length ? ((weights.reduce(function(a, b) { return a + b; }, 0) / weights.length).toFixed(1) + " lbs") : "No weigh-ins";
  var avgSteps = stepsArr.length ? Math.round(stepsArr.reduce(function(a, b) { return a + b; }, 0) / stepsArr.length) : 0;

  var isPending = !c.lastCheckIn || c.lastCheckIn === "Pending" || c.lastCheckIn === "Never";
  var flags = [];
  if (isPending) flags.push("Check-In Pending");
  if (weights.length < 3) flags.push(weights.length + "/7 Weigh-Ins");
  if (avgSteps > 0 && avgSteps < (Number(c.targetSteps) || 10000) * 0.85) flags.push("Steps Low");

  return {
    avgW: avgW,
    weightsCount: weights.length,
    avgSteps: avgSteps,
    isPending: isPending,
    flags: flags,
    needsAttention: flags.length > 0
  };
}

function updateCoachTopBarUI(idx) {
  var c = adminMasterRoster[idx];
  if (!c) return;
  var m = getClientRosterMetrics(c);
  var nameEl = document.getElementById("coach-active-client-name");
  var subEl = document.getElementById("coach-active-client-sub");
  var dotEl = document.getElementById("coach-active-dot");

  if (nameEl) nameEl.textContent = c.name + " (" + adminMasterRoster.length + ")";
  if (subEl) subEl.textContent = (c.phase || "Active Block") + " · PIN " + (c.pin || "—");
  if (dotEl) {
    dotEl.className = "status-dot " + (m.isPending ? "red" : (m.needsAttention ? "yellow" : "green"));
  }
}

function activateCoachAdminPortal(rosterList) {
  adminMasterRoster = rosterList || [];
  if (!adminMasterRoster.length) return;
  isCoachAdminMode = true;
  activeAdminIndex = 0;

  var bar = document.getElementById("coach-admin-bar");
  if (bar) bar.style.display = "block";
  var oldOverview = document.getElementById("admin-roster-overview");
  if (oldOverview) oldOverview.style.display = "none";

  var sel = document.getElementById("admin-client-select");
  if (sel) {
    sel.innerHTML = adminMasterRoster.map(function(c, idx) {
      return '<option value="' + idx + '">' + escapeHtml(c.name) + ' (PIN: ' + escapeHtml(c.pin || "—") + ')</option>';
    }).join("");
  }

  updateCoachTopBarUI(0);
  openPortalFor(adminMasterRoster[0], adminMasterRoster[0].pin);
}

function openClientDirectorySheet() {
  var sheet = document.getElementById("client-directory-sheet");
  if (!sheet) return;
  renderClientDirectory();
  sheet.classList.add("open");
}

function closeClientDirectorySheet() {
  var sheet = document.getElementById("client-directory-sheet");
  if (sheet) sheet.classList.remove("open");
}

function setDirectorySearch(val) {
  directorySearchQuery = String(val || "").trim().toLowerCase();
  renderClientDirectory();
}

function setDirectoryFilter(mode) {
  directoryFilterMode = mode || "all";
  ["all", "attention", "pending", "ontrack"].forEach(function(k) {
    var btn = document.getElementById("dir-pill-" + k);
    if (btn) btn.classList.toggle("active", k === directoryFilterMode);
  });
  renderClientDirectory();
}

function renderClientDirectory() {
  var listEl = document.getElementById("dir-client-list");
  if (!listEl) return;

  var enriched = adminMasterRoster.map(function(c, idx) {
    return { client: c, idx: idx, m: getClientRosterMetrics(c) };
  });

  var counts = {
    all: enriched.length,
    attention: enriched.filter(function(x) { return x.m.needsAttention; }).length,
    pending: enriched.filter(function(x) { return x.m.isPending; }).length,
    ontrack: enriched.filter(function(x) { return !x.m.needsAttention; }).length
  };

  Object.keys(counts).forEach(function(k) {
    var el = document.getElementById("dir-count-" + k);
    if (el) el.textContent = counts[k];
  });

  var filtered = enriched.filter(function(item) {
    if (directoryFilterMode === "attention" && !item.m.needsAttention) return false;
    if (directoryFilterMode === "pending" && !item.m.isPending) return false;
    if (directoryFilterMode === "ontrack" && item.m.needsAttention) return false;

    if (directorySearchQuery) {
      var hay = [item.client.name, item.client.phase, item.client.pin].join(" ").toLowerCase();
      if (hay.indexOf(directorySearchQuery) === -1) return false;
    }
    return true;
  });

  filtered.sort(function(a, b) {
    if (a.m.flags.length !== b.m.flags.length) return b.m.flags.length - a.m.flags.length;
    return String(a.client.name || "").localeCompare(String(b.client.name || ""));
  });

  if (!filtered.length) {
    listEl.innerHTML = '<div style="text-align:center;padding:24px 0;color:var(--text-muted);font-family:var(--font-mono);font-size:11px;">No athletes match this filter.</div>';
    return;
  }

  listEl.innerHTML = filtered.map(function(item) {
    var c = item.client;
    var m = item.m;
    var isSelected = item.idx === activeAdminIndex;
    var dotClass = m.isPending ? "red" : (m.needsAttention ? "yellow" : "green");
    var badgeHtml = m.flags.length
      ? '<span class="dir-tag warn">' + escapeHtml(m.flags[0]) + (m.flags.length > 1 ? " +" + (m.flags.length - 1) : "") + '</span>'
      : '<span class="dir-tag ok">On Track</span>';

    return (
      '<div class="dir-row ' + (isSelected ? "active" : "") + '" onclick="switchAdminActiveClient(' + item.idx + ')">' +
        '<div class="dir-row-main">' +
          '<div class="dir-row-top">' +
            '<span class="status-dot ' + dotClass + '"></span>' +
            '<span class="dir-row-name">' + escapeHtml(c.name) + '</span>' +
          '</div>' +
          '<div class="dir-row-meta">' + escapeHtml(c.phase || "Active Block") + ' · ' + c.targetProtein + 'P/' + c.targetCarbs + 'C/' + c.targetFats + 'F · PIN ' + escapeHtml(c.pin || "—") + '</div>' +
        '</div>' +
        '<div class="dir-row-right">' +
          '<div style="color:#fff;font-weight:700;">' + escapeHtml(m.avgW) + '</div>' +
          badgeHtml +
        '</div>' +
      '</div>'
    );
  }).join("");
}

function openCoachToolsSheet() {
  var sheet = document.getElementById("coach-tools-sheet");
  if (!sheet) return;
  var sub = document.getElementById("ctools-active-name");
  if (sub && activeAthlete) sub.textContent = "Editing: " + activeAthlete.name;
  sheet.classList.add("open");
}

function closeCoachToolsSheet() {
  var sheet = document.getElementById("coach-tools-sheet");
  if (sheet) sheet.classList.remove("open");
}

function runCoachTool(fn) {
  closeCoachToolsSheet();
  if (typeof fn === "function") fn();
}

function renderAdminRosterCards(activeIdx) {
  activeAdminIndex = activeIdx || 0;
  updateCoachTopBarUI(activeAdminIndex);
  renderClientDirectory();
}

function switchAdminActiveClient(idxVal) {
  var idx = parseInt(idxVal, 10) || 0;
  var targetClient = adminMasterRoster[idx];
  if (!targetClient) return;
  activeAdminIndex = idx;

  var sel = document.getElementById("admin-client-select");
  if (sel) sel.value = idx;

  updateCoachTopBarUI(idx);
  closeClientDirectorySheet();
  openPortalFor(targetClient, targetClient.pin);
  triggerSaveToast("Viewing: " + targetClient.name);
}

function toggleAdminRosterGrid() {
  openClientDirectorySheet();
}

// ==========================================
// ADD / EDIT CLIENT & 1-CLICK RESET WEEK
// ==========================================
function openCoachClientModal(mode) {
  document.getElementById("cc-mode").value = mode;
  document.getElementById("cc-error").textContent = "";
  if (mode === "edit") {
    document.getElementById("cc-modal-title").textContent = "✏️ EDIT ATHLETE: " + activeAthlete.name.toUpperCase();
    document.getElementById("cc-orig-name").value = activeAthlete.name;
    document.getElementById("cc-name").value = activeAthlete.name;
    document.getElementById("cc-pin").value = activeAthlete.pin || "";
    document.getElementById("cc-phase").value = activeAthlete.phase || "Lean Hypertrophy";
    document.getElementById("cc-steps").value = activeAthlete.targetSteps || 10000;
    document.getElementById("cc-p").value = activeAthlete.targetProtein || 220;
    document.getElementById("cc-c").value = activeAthlete.targetCarbs || 320;
    document.getElementById("cc-f").value = activeAthlete.targetFats || 60;
    document.getElementById("cc-water").value = activeAthlete.waterTarget || "120 - 200 oz";
    document.getElementById("cc-directive").value = activeAthlete.coachDirective || "";
  } else {
    document.getElementById("cc-modal-title").textContent = "👑 ADD NEW ATHLETE";
    document.getElementById("cc-orig-name").value = "";
    document.getElementById("cc-name").value = "";
    document.getElementById("cc-pin").value = String(Math.floor(1000 + Math.random() * 9000));
    document.getElementById("cc-phase").value = "Lean Hypertrophy";
    document.getElementById("cc-steps").value = 10000;
    document.getElementById("cc-p").value = 200;
    document.getElementById("cc-c").value = 280;
    document.getElementById("cc-f").value = 60;
    document.getElementById("cc-water").value = "120 - 200 oz";
    document.getElementById("cc-directive").value = "Execute every working set to true 0–1 RIR with strict tempo, hit 10,000 steps daily, and keep hydration at 128–200 oz.";
  }
  document.getElementById("coach-client-modal").classList.add("open");
}

function saveCoachClientModal() {
  var mode = document.getElementById("cc-mode").value;
  var name = document.getElementById("cc-name").value.trim();
  var pin = document.getElementById("cc-pin").value.trim();
  var errEl = document.getElementById("cc-error");
  var btn = document.getElementById("cc-save-btn");
  if (!name || pin.length !== 4) { errEl.textContent = "Enter a full name and a 4-digit PIN."; return; }
  errEl.textContent = ""; btn.textContent = "SAVING..."; btn.disabled = true;

  callBlueprintBackend("upsertClient", {
    authPin: sessionPinToken, mode: mode, originalName: document.getElementById("cc-orig-name").value,
    name: name, pin: pin, phase: document.getElementById("cc-phase").value.trim(),
    targetSteps: document.getElementById("cc-steps").value, targetProtein: document.getElementById("cc-p").value,
    targetCarbs: document.getElementById("cc-c").value, targetFats: document.getElementById("cc-f").value,
    waterTarget: document.getElementById("cc-water").value.trim(), coachDirective: document.getElementById("cc-directive").value.trim()
  }, function(res) {
    btn.textContent = "SAVE ATHLETE"; btn.disabled = false;
    if (res && res.success) {
      document.getElementById("coach-client-modal").classList.remove("open");
      triggerSaveToast(mode === "create" ? "✓ Athlete Created!" : "✓ Athlete Updated!");
      refreshLiveSheetData();
    } else {
      errEl.textContent = (res && res.message) ? res.message : "Could not save athlete.";
    }
  }, function() { btn.textContent = "SAVE ATHLETE"; btn.disabled = false; errEl.textContent = "Network error."; });
}

function resetClientWeeklyTracker() {
  if (!confirm("Reset " + activeAthlete.name + "'s 7-day weight/steps/water tracker for the new week?")) return;
  callBlueprintBackend("resetWeeklyTracker", { authPin: sessionPinToken, clientName: activeAthlete.name }, function(res) {
    if (res && res.success) {
      activeAthlete.dailyTracker = JSON.parse(JSON.stringify(DEFAULT_TRACKER));
      dailyWaterOz = 0;
      try { localStorage.removeItem(getWaterStorageKey()); } catch (e) {}
      updateWaterUI(); renderDailyTracker();
      triggerSaveToast("🧹 7-Day Tracker Reset!");
    }
  });
}

// ==========================================
// TRAINING SPLIT EDITOR (WITH VIDEO URL)
// ==========================================
function openCoachTrainingEditor() {
  coachEditTraining = JSON.parse(JSON.stringify(activeAthlete.training || []));
  document.getElementById("ct-title").textContent = "🏋️ EDIT SPLIT: " + activeAthlete.name.toUpperCase();
  renderCoachTrainingEditor();
  document.getElementById("coach-training-modal").classList.add("open");
}

function renderCoachTrainingEditor() {
  var box = document.getElementById("ct-days-list");
  if (!coachEditTraining.length) { box.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:12px 0;">No days yet. Click + ADD DAY above.</div>'; return; }
  box.innerHTML = coachEditTraining.map(function(d, dIdx) {
    var exRows = (d.exercises || []).map(function(ex, eIdx) {
      return (
        '<div style="background:var(--bg-input);padding:6px;border-radius:6px;margin-top:6px;">' +
          '<div style="display:grid;grid-template-columns:1.8fr 50px 75px 70px 28px;gap:5px;align-items:center;">' +
            '<input type="text" value="' + escapeHtml(ex.name) + '" placeholder="Exercise" oninput="coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].name=this.value" style="padding:6px;font-size:12px;">' +
            '<input type="number" value="' + escapeHtml(ex.working || 2) + '" placeholder="Sets" oninput="coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].working=this.value;coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].workingCount=Number(this.value)||1" style="padding:6px;font-size:12px;text-align:center;">' +
            '<input type="text" value="' + escapeHtml(ex.reps || "8-12") + '" placeholder="Reps" oninput="coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].reps=this.value" style="padding:6px;font-size:12px;">' +
            '<input type="text" value="' + escapeHtml(ex.backoff || "-") + '" placeholder="Back-off" oninput="coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].backoff=this.value" style="padding:6px;font-size:12px;">' +
            '<button type="button" class="ctrl-btn" style="padding:5px;color:var(--status-red);" onclick="coachEditTraining[' + dIdx + '].exercises.splice(' + eIdx + ',1);renderCoachTrainingEditor();">✕</button>' +
          '</div>' +
          '<input type="url" value="' + escapeHtml(ex.videoUrl || "") + '" placeholder="Optional Demo Video URL (YouTube/TikTok)..." oninput="coachEditTraining[' + dIdx + '].exercises[' + eIdx + '].videoUrl=this.value" style="padding:5px 8px;font-size:11px;margin-top:5px;">' +
        '</div>'
      );
    }).join("");
    return (
      '<div class="q-card" style="margin-bottom:10px;">' +
        '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">' +
          '<input type="text" value="' + escapeHtml(d.day) + '" oninput="coachEditTraining[' + dIdx + '].day=this.value" style="padding:6px 8px;font-size:13px;font-weight:700;">' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-green);" onclick="addCoachExercise(' + dIdx + ')">+ EX</button>' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-red);" onclick="coachEditTraining.splice(' + dIdx + ',1);renderCoachTrainingEditor();">DEL</button>' +
        '</div>' + exRows + '</div>'
    );
  }).join("");
}

function addCoachTrainDay() {
  coachEditTraining.push({ day: "DAY " + (coachEditTraining.length + 1) + " WORKOUT", isRest: false, exercises: [{ rowIdx: Date.now(), name: "New Exercise", feeder: "1-2", working: "2", workingCount: 2, reps: "8-12", backoff: "-", rir: "0-2", tempo: "3-1-0-1", videoCheck: false, cue: "", videoUrl: "" }] });
  renderCoachTrainingEditor();
}

function addCoachExercise(dIdx) {
  coachEditTraining[dIdx].isRest = false;
  coachEditTraining[dIdx].exercises = coachEditTraining[dIdx].exercises || [];
  coachEditTraining[dIdx].exercises.push({ rowIdx: Date.now(), name: "", feeder: "1-2", working: "2", workingCount: 2, reps: "8-12", backoff: "-", rir: "0-2", tempo: "3-1-0-1", videoCheck: false, cue: "", videoUrl: "" });
  renderCoachTrainingEditor();
}

function saveCoachTrainingEditor() {
  var btn = document.getElementById("ct-save-btn");
  btn.textContent = "SAVING..."; btn.disabled = true;
  callBlueprintBackend("saveClientPlans", { authPin: sessionPinToken, clientName: activeAthlete.name, training: coachEditTraining }, function(res) {
    btn.textContent = "SAVE TRAINING SPLIT"; btn.disabled = false;
    if (res && res.success) {
      activeAthlete.training = coachEditTraining;
      normalizeExerciseWorkingSets(activeAthlete.training);
      renderWorkoutSplit();
      document.getElementById("coach-training-modal").classList.remove("open");
      triggerSaveToast("✓ Training Split Saved!");
    }
  });
}

// ==========================================
// MEAL PLAN EDITOR (DROPDOWN FOOD DB)
// ==========================================
function openCoachMealsEditor() {
  coachEditMeals = JSON.parse(JSON.stringify(activeAthlete.meals || []));
  document.getElementById("cm-title").textContent = "🍽️ EDIT MEALS: " + activeAthlete.name.toUpperCase();
  renderCoachMealsEditor();
  document.getElementById("coach-meals-modal").classList.add("open");
}

function renderCoachMealsEditor() {
  var box = document.getElementById("cm-meals-list");
  if (!coachEditMeals.length) { box.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:12px 0;">No meals yet. Click + ADD MEAL above.</div>'; return; }
  var db = activeAthlete.foodDb || { protein: [], carb: [], fat: [] };
  box.innerHTML = coachEditMeals.map(function(m, mIdx) {
    var itemRows = (m.items || []).map(function(it, iIdx) {
      var catKey = it.cat || "protein";
      var foodList = db[catKey] || [];
      var hasMatch = foodList.some(function(f) { return f.name === it.food; });
      var optionsHtml = '<option value="">-- Select ' + catKey.toUpperCase() + ' --</option>' +
        (!hasMatch && it.food ? '<option value="' + escapeHtml(it.food) + '" selected>' + escapeHtml(it.food) + '</option>' : '') +
        foodList.map(function(f) { return '<option value="' + escapeHtml(f.name) + '" ' + (f.name === it.food ? "selected" : "") + '>' + escapeHtml(f.name) + ' (' + escapeHtml(f.serving) + ')</option>'; }).join("");
      return (
        '<div style="display:grid;grid-template-columns:85px 1.6fr 75px 30px;gap:5px;margin-top:6px;align-items:center;">' +
          '<select onchange="coachEditMeals[' + mIdx + '].items[' + iIdx + '].cat=this.value;coachEditMeals[' + mIdx + '].items[' + iIdx + '].food=\'\';renderCoachMealsEditor();" style="padding:6px;font-size:11px;">' +
            '<option value="protein" ' + (catKey === "protein" ? "selected" : "") + '>Protein</option>' +
            '<option value="carb" ' + (catKey === "carb" ? "selected" : "") + '>Carb</option>' +
            '<option value="fat" ' + (catKey === "fat" ? "selected" : "") + '>Fat</option>' +
          '</select>' +
          '<select onchange="selectCoachMealFood(' + mIdx + ',' + iIdx + ',this.value)" style="padding:6px;font-size:12px;">' + optionsHtml + '</select>' +
          '<input type="number" value="' + escapeHtml(it.grams || 0) + '" placeholder="Qty" oninput="coachEditMeals[' + mIdx + '].items[' + iIdx + '].grams=Number(this.value)||0" style="padding:6px;font-size:12px;text-align:right;">' +
          '<button type="button" class="ctrl-btn" style="padding:5px;color:var(--status-red);" onclick="coachEditMeals[' + mIdx + '].items.splice(' + iIdx + ',1);renderCoachMealsEditor();">✕</button>' +
        '</div>'
      );
    }).join("");
    return (
      '<div class="q-card" style="margin-bottom:10px;">' +
        '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">' +
          '<input type="text" value="' + escapeHtml(m.title) + '" oninput="coachEditMeals[' + mIdx + '].title=this.value" style="padding:6px 8px;font-size:13px;font-weight:700;">' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-green);" onclick="addCoachMealItem(' + mIdx + ')">+ FOOD</button>' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-red);" onclick="coachEditMeals.splice(' + mIdx + ',1);renderCoachMealsEditor();">DEL</button>' +
        '</div>' + itemRows + '</div>'
    );
  }).join("");
}

function selectCoachMealFood(mIdx, iIdx, foodName) {
  var it = coachEditMeals[mIdx].items[iIdx];
  it.food = foodName;
  var list = (activeAthlete.foodDb && activeAthlete.foodDb[it.cat || "protein"]) || [];
  var fObj = list.find(function(f) { return f.name === foodName; });
  if (fObj) {
    it.grams = parseFloat(fObj.serving) || 100;
    it.unit = String(fObj.serving || "g").replace(/[0-9.\s]+/g, "") || "g";
    renderCoachMealsEditor();
  }
}

function addCoachMealBlock() {
  coachEditMeals.push({ title: "MEAL " + (coachEditMeals.length + 1), items: [{ rowIdx: Date.now(), cat: "protein", food: "", grams: 150, unit: "g" }] });
  renderCoachMealsEditor();
}

function addCoachMealItem(mIdx) {
  coachEditMeals[mIdx].items = coachEditMeals[mIdx].items || [];
  coachEditMeals[mIdx].items.push({ rowIdx: Date.now() + mIdx, cat: "carb", food: "", grams: 100, unit: "g" });
  renderCoachMealsEditor();
}

function saveCoachMealsEditor() {
  var btn = document.getElementById("cm-save-btn");
  btn.textContent = "SAVING..."; btn.disabled = true;
  callBlueprintBackend("saveClientPlans", { authPin: sessionPinToken, clientName: activeAthlete.name, meals: coachEditMeals }, function(res) {
    btn.textContent = "SAVE MEAL PLAN"; btn.disabled = false;
    if (res && res.success) {
      activeAthlete.meals = coachEditMeals;
      renderMeals();
      document.getElementById("coach-meals-modal").classList.remove("open");
      triggerSaveToast("✓ Meal Plan Saved!");
    }
  });
}

// ==========================================
// SUPPLEMENT EDITOR (FULL PROTOCOL CATALOG)
// ==========================================
var KB_ALL_SUPPS_CATALOG = [
  {
    title: "SECTION 1: DAILY HEALTH & MICRONUTRIENTS",
    items: [
      { name: "Vitamin D3 (5,000 IU)", timing: "Morning (AM) w/ Meal", purpose: "Immune function, bone density, calcium transport & hormonal baseline" },
      { name: "Life Extension Two-Per-Day", timing: "Morning (AM) w/ Meal", purpose: "Comprehensive methylated B-vitamin & micronutrient foundation" },
      { name: "Omega-3 Fish Oil", timing: "Split (2 AM / 2 PM) w/ Meals", purpose: "Cardiovascular health, triglyceride reduction, joint lubrication & inflammation" },
      { name: "Liposomal or Buffered Vitamin C (500mg)", timing: "500mg AM / 500mg PM", purpose: "Adrenal support & antioxidant defense" },
      { name: "Chelated Zinc Picolinate", timing: "With Meal 2 or Meal 3", purpose: "Testosterone support, thyroid conversion & immune resilience" },
      { name: "Boron Glycinate (6-9mg)", timing: "Morning (AM) w/ Meal", purpose: "Lowers SHBG to optimize free testosterone & bone mineral density" },
      { name: "Curcumin Phytosome", timing: "With Meal 1 & Meal 3", purpose: "Potent systemic & joint anti-inflammatory (use outside training window)" },
      { name: "Cissus Quadrangularis", timing: "Morning (AM) w/ Meal", purpose: "Tendon, ligament & connective tissue recovery under heavy loads" }
    ]
  },
  {
    title: "SECTION 2: ORGAN, LIPID & RENAL SUPPORT",
    items: [
      { name: "Citrus Bergamot (500-1,000mg)", timing: "Morning (AM) & Evening (PM) w/ Meals", purpose: "Optimizes HDL/LDL cholesterol ratio, apoB & endothelial health" },
      { name: "Ubiquinol CoQ10 (100-200mg)", timing: "Morning (AM) w/ Fat-Containing Meal", purpose: "Mitochondrial ATP production & myocardial/cardiac output" },
      { name: "Astragalus Root Extract", timing: "Split (1g AM / 1g PM)", purpose: "Renal filtration support (improves eGFR & lowers serum creatinine)" },
      { name: "N-Acetyl Cysteine (NAC) (600-1,200mg)", timing: "600mg (AM) Fasted or w/ Meal", purpose: "Glutathione precursor for hepatic/liver detoxification & lung health" },
      { name: "TUDCA - Tauroursodeoxycholic Acid", timing: "With Meal 2 or Meal 3", purpose: "Bile flow optimization, liver enzyme reduction & hepatic cell protection" },
      { name: "Nattokinase (4,000-8,000 FU)", timing: "Fasted AM or Before Bed", purpose: "Fibrinolytic blood viscosity support, hematocrit & blood pressure control" },
      { name: "Red Yeast Rice (1,200-2,400mg)", timing: "Evening (PM) w/ Meal", purpose: "Additional lipid & LDL-C lowering support (pair with CoQ10)" },
      { name: "Hawthorn Berry / Celery Seed Extract", timing: "Morning (AM)", purpose: "Endothelial vasodilation & resting blood pressure management" }
    ]
  },
  {
    title: "SECTION 3: FASTED AM GUT ELIXIR & DIGESTION",
    items: [
      { name: "Pure Organic Aloe Vera Juice (1-2 oz)", timing: "Fasted AM (15-30 min Pre-Meal 1)", purpose: "Soothes gastric mucosal barrier & reduces upper GI irritation" },
      { name: "L-Glutamine Powder (5-10g)", timing: "Fasted AM in 24-32 oz Water", purpose: "Primary fuel for intestinal enterocytes & tight-junction gut integrity" },
      { name: "Zinc Carnosine (75mg)", timing: "Fasted AM", purpose: "Repairs gastric lining & prevents bloating during high-food phases" },
      { name: "Digestive Enzymes (Protease, Lipase, Amylase)", timing: "With Largest Meals (Meals 2-4)", purpose: "Accelerates macronutrient breakdown & eliminates post-meal distension" },
      { name: "Organic Apple Cider Vinegar (1 tbsp in water)", timing: "Fasted AM & Before High-Carb Meals", purpose: "Stimulates endogenous stomach acid (HCl) & improves insulin sensitivity" },
      { name: "Betaine HCl + Pepsin", timing: "Mid-Meal w/ High-Protein Meals", purpose: "Supports gastric acidity for complete protein proteolysis" },
      { name: "Probiotic / Saccharomyces Boulardii", timing: "Morning (AM) w/ Meal 1", purpose: "Supports healthier bowel motility & gut-immune axis" },
      { name: "Psyllium Husk Fiber Powder", timing: "Evening (PM) w/ 16oz Water", purpose: "Supports regularity, satiety & LDL cholesterol binding" }
    ]
  },
  {
    title: "SECTION 4: PRE / INTRA-WORKOUT PERFORMANCE",
    items: [
      { name: "Pure L-Citrulline (6-8g)", timing: "20-30 min Pre-Workout", purpose: "Maximal nitric oxide vasodilation, nutrient delivery & cell volumization" },
      { name: "L-Tyrosine (1.5-2g)", timing: "20-30 min Pre-Workout", purpose: "Dopamine/acetylcholine synthesis for laser neural mind-muscle focus" },
      { name: "Redmond Real Salt / Electrolytes", timing: "20-30 min Pre-Workout", purpose: "Intracellular plasma volume expansion, pump retention & cramp prevention" },
      { name: "Creatine Monohydrate (5g)", timing: "Post-Workout or Daily AM", purpose: "Saturates intramuscular phosphocreatine stores for ATP resynthesis" },
      { name: "Full-Spectrum EAAs (10-15g)", timing: "Sip Intra-Workout", purpose: "Stimulates MPS, spares glycogen & blunts intra-session cortisol" },
      { name: "Liquid Glycerol / HydroMax", timing: "30 min Pre-Workout", purpose: "Hyper-hydrates muscle bellies for skin-splitting pumps & leverage" },
      { name: "Alpha-GPC (300-600mg) + Huperzine A (100-200mcg)", timing: "20-30 min Pre-Workout", purpose: "Enhances cholinergic drive & motor-unit recruitment on heavy top sets" },
      { name: "L-Carnitine L-Tartrate (3-4g)", timing: "Pre-Workout / Fasted Cardio", purpose: "Supports androgen receptor density & mitochondrial fatty-acid oxidation" }
    ]
  },
  {
    title: "SECTION 5: GDA, SLEEP & RECOVERY",
    items: [
      { name: "Magnesium Bisglycinate (400mg)", timing: "Evening (PM) 60 min Before Bed", purpose: "Parasympathetic nervous system down-regulation, muscle relaxation & sleep" },
      { name: "Ashwagandha KSM-66 (600mg)", timing: "Evening (PM) w/ Meal", purpose: "Blunts evening serum cortisol & accelerates sympathetic CNS recovery" },
      { name: "Berberine HCl (500mg)", timing: "15 min Before 2 High-Carb Meals", purpose: "AMPK activation & GLUT4 glucose partitioning into skeletal muscle" },
      { name: "L-Theanine (200-400mg)", timing: "30-45 min Before Bed", purpose: "Alpha-wave brain relaxation, core body temp drop & deep slow-wave sleep" },
      { name: "Extended-Release Melatonin (1-3mg)", timing: "30 min Before Bed", purpose: "Circadian rhythm entrainment & sleep onset latency reduction" }
    ]
  }
];

function addCatalogSuppToEditor() {
  var sel = document.getElementById("kb-supp-quick-select");
  if (!sel || !sel.value) return;
  var parts = sel.value.split("||");
  var secTitle = (parts[0] || "SECTION 1: DAILY HEALTH & MICRONUTRIENTS").trim();
  var name = (parts[1] || "").trim();
  var timing = (parts[2] || "").trim();
  var purpose = (parts[3] || "").trim();
  if (!name) return;

  if (!Array.isArray(coachEditSupps)) coachEditSupps = [];

  var targetSec = null;
  for (var i = 0; i < coachEditSupps.length; i++) {
    if (((coachEditSupps[i] && coachEditSupps[i].title) || "").trim().toLowerCase() === secTitle.toLowerCase()) {
      targetSec = coachEditSupps[i];
      break;
    }
  }
  if (!targetSec) {
    targetSec = { title: secTitle, items: [] };
    coachEditSupps.push(targetSec);
  }
  if (!Array.isArray(targetSec.items)) targetSec.items = [];

  targetSec.items.push({ name: name, timing: timing, purpose: purpose });
  renderCoachSuppsEditor();
}

function loadAllCatalogSuppsToEditor() {
  if (!confirm("Load the full supplement catalog into this editor? You can remove any items you don't want before saving.")) return;
  coachEditSupps = JSON.parse(JSON.stringify(KB_ALL_SUPPS_CATALOG));
  renderCoachSuppsEditor();
}

function renderSuppQuickAddBar() {
  var box = document.getElementById("cs-sections-list");
  if (!box || !box.parentElement) return;

  var existingBar = document.getElementById("kb-supp-quick-bar");
  if (existingBar) existingBar.remove();

  var optionsHtml = ['<option value="">+ Add supplement from protocol list...</option>'];
  KB_ALL_SUPPS_CATALOG.forEach(function(sec) {
    (sec.items || []).forEach(function(it) {
      var val = [sec.title || "", it.name || "", it.timing || "", it.purpose || ""].join("||");
      optionsHtml.push(
        '<option value="' + escapeHtml(val) + '">' +
          escapeHtml(it.name) + " — " + escapeHtml(it.timing) +
        "</option>"
      );
    });
  });

  var bar = document.createElement("div");
  bar.id = "kb-supp-quick-bar";
  bar.style.cssText = "display:flex;gap:6px;align-items:center;margin-bottom:10px;flex-wrap:wrap;";
  bar.innerHTML =
    '<select id="kb-supp-quick-select" style="flex:1;min-width:200px;padding:7px 8px;font-size:12px;">' +
      optionsHtml.join("") +
    "</select>" +
    '<div style="display:flex;gap:6px;">' +
      '<button type="button" class="ctrl-btn" onclick="addCatalogSuppToEditor()" style="padding:7px 12px;font-size:11px;color:var(--status-green);border-color:var(--status-green);">+ ADD</button>' +
      '<button type="button" class="ctrl-btn" onclick="loadAllCatalogSuppsToEditor()" style="padding:7px 10px;font-size:11px;color:#38BDF8;border-color:#38BDF8;">LOAD ALL</button>' +
    "</div>";

  box.parentElement.insertBefore(bar, box);
}

function openCoachSuppsEditor() {
  var existing = [];
  try {
    existing = JSON.parse(JSON.stringify((activeAthlete && activeAthlete.supplements) || []));
  } catch (e) {
    existing = [];
  }

  var hasValidSections = Array.isArray(existing) && existing.length > 0 && existing[0] && Array.isArray(existing[0].items);
  coachEditSupps = hasValidSections ? existing : JSON.parse(JSON.stringify(KB_ALL_SUPPS_CATALOG));

  var titleEl = document.getElementById("cs-title");
  if (titleEl && activeAthlete && activeAthlete.name) {
    titleEl.textContent = "💊 EDIT SUPPS: " + activeAthlete.name.toUpperCase();
  }
  renderCoachSuppsEditor();
  var modalEl = document.getElementById("coach-supps-modal");
  if (modalEl) {
    modalEl.classList.add("open");
  }
}

function renderCoachSuppsEditor() {
  var box = document.getElementById("cs-sections-list");
  if (!box) return;
  renderSuppQuickAddBar();

  if (!Array.isArray(coachEditSupps) || !coachEditSupps.length) {
    box.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:12px 0;">No sections yet. Use the dropdown above, click LOAD ALL, or click + SECTION.</div>';
    return;
  }

  box.innerHTML = coachEditSupps.map(function(sec, sIdx) {
    var itemRows = (sec.items || []).map(function(it, iIdx) {
      return (
        '<div style="display:grid;grid-template-columns:1.2fr 1fr 1.2fr 30px;gap:5px;margin-top:6px;align-items:center;">' +
          '<input type="text" value="' + escapeHtml(it.name || "") + '" placeholder="Supplement & Dose" oninput="coachEditSupps[' + sIdx + '].items[' + iIdx + '].name=this.value" style="padding:6px;font-size:12px;">' +
          '<input type="text" value="' + escapeHtml(it.timing || "") + '" placeholder="Timing" oninput="coachEditSupps[' + sIdx + '].items[' + iIdx + '].timing=this.value" style="padding:6px;font-size:12px;">' +
          '<input type="text" value="' + escapeHtml(it.purpose || "") + '" placeholder="Purpose" oninput="coachEditSupps[' + sIdx + '].items[' + iIdx + '].purpose=this.value" style="padding:6px;font-size:12px;">' +
          '<button type="button" class="ctrl-btn" style="padding:5px;color:var(--status-red);" onclick="coachEditSupps[' + sIdx + '].items.splice(' + iIdx + ',1);renderCoachSuppsEditor();">✕</button>' +
        "</div>"
      );
    }).join("");

    return (
      '<div class="q-card" style="margin-bottom:10px;">' +
        '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">' +
          '<input type="text" value="' + escapeHtml(sec.title || "") + '" oninput="coachEditSupps[' + sIdx + '].title=this.value" style="padding:6px 8px;font-size:13px;font-weight:700;flex:1;">' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-green);" onclick="addCoachSuppItem(' + sIdx + ')">+ SUPP</button>' +
          '<button type="button" class="ctrl-btn" style="padding:5px 8px;font-size:10px;color:var(--status-red);" onclick="coachEditSupps.splice(' + sIdx + ',1);renderCoachSuppsEditor();">DEL</button>' +
        "</div>" +
        itemRows +
      "</div>"
    );
  }).join("");
}

function addCoachSuppSection() {
  coachEditSupps.push({ title: "DAILY HEALTH & PERFORMANCE", items: [{ name: "Creatine Monohydrate (5g)", timing: "Daily", purpose: "ATP & Performance" }] });
  renderCoachSuppsEditor();
}

function addCoachSuppItem(sIdx) {
  coachEditSupps[sIdx].items = coachEditSupps[sIdx].items || [];
  coachEditSupps[sIdx].items.push({ name: "", timing: "Morning", purpose: "" });
  renderCoachSuppsEditor();
}

function saveCoachSuppsEditor() {
  var btn = document.getElementById("cs-save-btn");
  btn.textContent = "SAVING..."; btn.disabled = true;
  callBlueprintBackend("saveClientPlans", { authPin: sessionPinToken, clientName: activeAthlete.name, supplements: coachEditSupps }, function(res) {
    btn.textContent = "SAVE SUPPS"; btn.disabled = false;
    if (res && res.success) {
      activeAthlete.supplements = coachEditSupps;
      renderSupplements();
      document.getElementById("coach-supps-modal").classList.remove("open");
      triggerSaveToast("✓ Supplements Saved!");
    }
  });
}

// ==========================================
// SUNDAY REVIEW QUEUE (INBOX)
// ==========================================
function openReviewQueueModal() {
  document.getElementById("rq-body").innerHTML = "Loading Sunday Review Queue...";
  document.getElementById("review-queue-modal").classList.add("open");
  callBlueprintBackend("getReviewQueue", { authPin: sessionPinToken }, function(res) {
    if (!res || !res.success) { document.getElementById("rq-body").innerHTML = "Could not load queue."; return; }
    var unrev = res.unreviewed || [];
    var missing = res.missingThisWeek || [];

    var missingHtml = missing.length
      ? '<div class="q-card" style="border-left:3px solid var(--status-red);"><strong style="color:#FCA5A5;font-family:var(--font-mono);font-size:11px;">⚠️ MISSING CHECK-IN THIS WEEK (' + missing.length + '):</strong><div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;">' +
          missing.map(function(m) { return '<span class="plate-pill" style="border-color:var(--status-red);font-size:11px;">' + escapeHtml(m.name) + '</span>'; }).join("") +
        '</div></div>'
      : '<div class="q-card" style="border-left:3px solid var(--status-green);color:var(--status-green);font-family:var(--font-mono);font-size:11px;">✅ All active athletes have checked in this week!</div>';

    var unrevHtml = unrev.length
      ? unrev.map(function(ci) {
          var p = ci.payload || {};
          return (
            '<div class="q-card" style="border-left:3px solid var(--status-yellow);">' +
              '<div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;margin-bottom:6px;">' +
                '<strong style="color:#fff;">' + escapeHtml(ci.clientName) + ' · ' + escapeHtml(ci.submittedAt) + '</strong>' +
                '<span style="color:var(--status-green);">' + escapeHtml(ci.weight || "—") + ' lbs</span>' +
              '</div>' +
              '<div style="font-size:11px;color:var(--bp-bright);font-family:var(--font-mono);margin-bottom:6px;">Nut: ' + escapeHtml(p.nutritionRate || "—") + '/5 · Trn: ' + escapeHtml(p.trainingRate || "—") + '/5 · Sleep: ' + escapeHtml(p.sleepHours || "—") + 'h</div>' +
              (p.bigWin ? '<div style="margin-bottom:4px;"><strong>Win:</strong> ' + escapeHtml(p.bigWin) + '</div>' : '') +
              (p.coachNotes ? '<div style="margin-bottom:6px;"><strong>Notes:</strong> ' + escapeHtml(p.coachNotes) + '</div>' : '') +
              '<input type="text" id="rq-fb-' + ci.id + '" placeholder="Write coach directive / feedback..." style="padding:7px;font-size:12px;margin-bottom:6px;">' +
              '<input type="url" id="rq-loom-' + ci.id + '" placeholder="Optional Loom video link..." style="padding:7px;font-size:12px;margin-bottom:6px;">' +
              '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;">' +
                '<label style="font-size:11px;display:flex;align-items:center;gap:5px;"><input type="checkbox" id="rq-dir-' + ci.id + '" checked style="width:16px;height:16px;"> Push feedback to Weekly Directive</label>' +
                '<button type="button" class="ctrl-btn active" onclick="markCheckInReviewed(\'' + ci.id + '\')">✓ MARK REVIEWED</button>' +
              '</div>' +
            '</div>'
          );
        }).join("")
      : '<div style="text-align:center;padding:16px 0;color:var(--status-green);font-family:var(--font-mono);">🎉 Inbox Zero — All check-ins reviewed!</div>';

    document.getElementById("rq-body").innerHTML = missingHtml + unrevHtml;
  });
}

function markCheckInReviewed(ciId) {
  var fb = (document.getElementById("rq-fb-" + ciId) || {}).value || "";
  var loom = (document.getElementById("rq-loom-" + ciId) || {}).value || "";
  var pushDir = (document.getElementById("rq-dir-" + ciId) || {}).checked || false;
  callBlueprintBackend("reviewCheckIn", { authPin: sessionPinToken, checkinId: ciId, feedback: fb, loomUrl: loom, updateDirective: pushDir }, function(res) {
    if (res && res.success) { triggerSaveToast("✓ Marked Reviewed!"); openReviewQueueModal(); }
  });
}

// ==========================================
// COACH TEMPLATE LIBRARY
// ==========================================
function openTemplatesModal() {
  document.getElementById("tpl-list").innerHTML = "Loading templates...";
  document.getElementById("templates-modal").classList.add("open");
  callBlueprintBackend("getTemplates", { authPin: sessionPinToken }, function(res) {
    coachTemplatesCache = (res && res.templates) ? res.templates : [];
    renderTemplatesList();
  });
}

function saveCurrentAsTemplate(type) {
  var name = prompt("Name this " + type.toUpperCase() + " template (e.g. '5-Day PPL/UL' or '2800 kcal Cut'):");
  if (!name || !name.trim()) return;
  var data = type === "training" ? activeAthlete.training : (type === "meals" ? activeAthlete.meals : activeAthlete.supplements);
  callBlueprintBackend("saveTemplate", { authPin: sessionPinToken, type: type, name: name.trim(), description: "Saved from " + activeAthlete.name, data: data }, function(res) {
    if (res && res.success) { triggerSaveToast("📚 Template Saved!"); openTemplatesModal(); }
  });
}

function renderTemplatesList() {
  var box = document.getElementById("tpl-list");
  if (!coachTemplatesCache.length) {
    box.innerHTML = '<div style="text-align:center;padding:16px 0;color:var(--text-muted);">No templates saved yet. Use the buttons above to save ' + escapeHtml(activeAthlete.name) + '\'s current split, meals, or supps as a reusable template.</div>';
    return;
  }
  box.innerHTML = coachTemplatesCache.map(function(t, idx) {
    return (
      '<div class="q-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
        '<div>' +
          '<span class="role-tag" style="margin-left:0;margin-right:6px;">' + escapeHtml(t.type.toUpperCase()) + '</span>' +
          '<strong style="color:#fff;">' + escapeHtml(t.name) + '</strong>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + escapeHtml(t.description || "") + ' · ' + escapeHtml(t.createdAt) + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="ctrl-btn active" style="padding:5px 8px;font-size:10px;" onclick="applyTemplateToClient(' + idx + ')">APPLY TO ' + escapeHtml(activeAthlete.name.split(" ")[0].toUpperCase()) + '</button>' +
          '<button type="button" class="ctrl-btn" style="padding:5px 7px;color:var(--status-red);" onclick="deleteCoachTemplate(\'' + t.id + '\')">🗑️</button>' +
        '</div>' +
      '</div>'
    );
  }).join("");
}

function applyTemplateToClient(idx) {
  var t = coachTemplatesCache[idx];
  if (!t || !confirm("Apply '" + t.name + "' to " + activeAthlete.name + "? This will replace their current " + t.type + ".")) return;
  var payload = { authPin: sessionPinToken, clientName: activeAthlete.name };
  payload[t.type] = t.data;
  callBlueprintBackend("saveClientPlans", payload, function(res) {
    if (res && res.success) {
      if (t.type === "training") { activeAthlete.training = JSON.parse(JSON.stringify(t.data)); normalizeExerciseWorkingSets(activeAthlete.training); renderWorkoutSplit(); }
      if (t.type === "meals") { activeAthlete.meals = JSON.parse(JSON.stringify(t.data)); renderMeals(); }
      if (t.type === "supplements") { activeAthlete.supplements = JSON.parse(JSON.stringify(t.data)); renderSupplements(); }
      document.getElementById("templates-modal").classList.remove("open");
      triggerSaveToast("✓ Applied '" + t.name + "' to " + activeAthlete.name + "!");
    }
  });
}

function deleteCoachTemplate(id) {
  if (!confirm("Delete this template?")) return;
  callBlueprintBackend("deleteTemplate", { authPin: sessionPinToken, id: id }, function() { openTemplatesModal(); });
}

// ==========================================
// CLIENT HUB (CHECK-INS, LOGS, CHARTS, PHOTO COMPARE)
// ==========================================
function openClientHubModal() {
  document.getElementById("ch-title").textContent = "📂 " + activeAthlete.name.toUpperCase() + " — CLIENT HUB";
  document.getElementById("ch-body").innerHTML = "Loading " + escapeHtml(activeAthlete.name) + "'s database records...";
  document.getElementById("client-hub-modal").classList.add("open");

  callBlueprintBackend("getClientHistory", { authPin: sessionPinToken, clientName: activeAthlete.name }, function(res) {
    if (res && res.success) {
      clientHubData = { checkIns: res.checkIns || [], gymLogs: res.gymLogs || [] };
      photoCompareLeftIdx = Math.max(0, clientHubData.checkIns.length - 1);
      photoCompareRightIdx = 0;
      renderClientHubBody();
    } else {
      document.getElementById("ch-body").innerHTML = "Could not load client history.";
    }
  });
}

function switchClientHubTab(subTab) {
  clientHubTab = subTab;
  ["ci", "logs", "charts", "photos", "intake"].forEach(function(k) {
    var btn = document.getElementById("ch-tab-" + k);
    if (!btn) return;
    var map = { ci: "checkins", logs: "logs", charts: "charts", photos: "photos", intake: "intake" };
    btn.classList.toggle("active", map[k] === subTab);
  });

  var bodyEl = document.getElementById("ch-body");
  if (!bodyEl) return;

  if (subTab === "intake") {
    renderHubIntakeTab(bodyEl);
    return;
  }

  if (typeof renderClientHubSubTab === "function") {
    renderClientHubSubTab(subTab, bodyEl);
  } else {
    renderClientHubBody();
  }
}

function renderHubIntakeTab(bodyEl) {
  bodyEl.innerHTML = '<div style="text-align:center;padding:18px 0;color:var(--text-muted);font-family:var(--font-mono);font-size:11px;">Loading intake application...</div>';
  callBlueprintBackend("getIntakeApplication", {
    authPin: sessionPinToken || activeAthlete.pin,
    clientName: activeAthlete.name
  }, function(res) {
    if (!res || !res.success || !res.application) {
      bodyEl.innerHTML = '<div style="text-align:center;padding:18px 0;color:var(--text-muted);font-size:12px;">No intake form submission on file for <strong>' + escapeHtml(activeAthlete.name) + '</strong>.</div>';
      return;
    }
    var app = res.application;
    var p = app.payload || {};
    var rows = [
      ["Submitted", app.submittedAt || "—"],
      ["Phone / WhatsApp", p.phone || "—"],
      ["Instagram", p.instagram || "—"],
      ["Lifting Experience", p.liftingExperience || "—"],
      ["16-Week Focus", p.focus || "—"],
      ["Training Facility", p.facility || "—"],
      ["Tracking & Filming Commitment", p.commitment || "—"],
      ["Financial Readiness", p.investment || "—"],
      ["Start Timeline", p.startTimeline || "—"],
      ["Biggest Struggle", p.struggle || "—"]
    ];
    bodyEl.innerHTML = rows.map(function(pair) {
      return (
        '<div style="padding:9px 12px;background:var(--bg-input);border:1px solid var(--border-cad);border-radius:8px;margin-bottom:6px;">' +
          '<div class="mono-label" style="font-size:9px;color:var(--bp-bright);margin-bottom:3px;">' + escapeHtml(pair[0]) + '</div>' +
          '<div style="font-size:12px;color:#fff;white-space:pre-wrap;">' + escapeHtml(pair[1]) + '</div>' +
        '</div>'
      );
    }).join("");
  });
}

function deleteClientHubCheckIn(checkinId) {
  if (!confirm("Delete this check-in permanently?")) return;
  callBlueprintBackend("deleteCheckIn", { authPin: sessionPinToken, checkinId: checkinId }, function(res) {
    if (res && res.success) {
      clientHubData.checkIns = clientHubData.checkIns.filter(function(c) { return String(c.id) !== String(checkinId); });
      renderClientHubBody(); triggerSaveToast("🗑️ Check-In Deleted");
    }
  });
}

function buildSvgLineChart(points, colorHex, unitLabel) {
  if (!points || points.length < 2) return '<div style="padding:18px 0;text-align:center;color:var(--text-muted);font-family:var(--font-mono);font-size:11px;">Log at least 2 entries to plot trend line.</div>';
  var w = 560, h = 150, padX = 36, padY = 24;
  var vals = points.map(function(p) { return p.val; });
  var minV = Math.min.apply(null, vals), maxV = Math.max.apply(null, vals);
  if (minV === maxV) { minV -= 5; maxV += 5; }
  var coords = points.map(function(pt, i) {
    return { x: padX + (i / (points.length - 1)) * (w - padX * 2), y: (h - padY) - ((pt.val - minV) / (maxV - minV)) * (h - padY * 2), val: pt.val, label: pt.label };
  });
  var poly = coords.map(function(c) { return c.x.toFixed(1) + "," + c.y.toFixed(1); }).join(" ");
  var dots = coords.map(function(c, i) {
    var show = (i === 0 || i === coords.length - 1 || coords.length <= 8);
    return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="4" fill="' + colorHex + '" stroke="#0B0F19" stroke-width="1.5"/>' +
      (show ? '<text x="' + c.x.toFixed(1) + '" y="' + (c.y - 8).toFixed(1) + '" fill="#fff" font-family="JetBrains Mono" font-size="10" font-weight="700" text-anchor="middle">' + c.val + unitLabel + '</text>' : '') +
      (show ? '<text x="' + c.x.toFixed(1) + '" y="' + (h - 5) + '" fill="#94A3B8" font-family="JetBrains Mono" font-size="9" text-anchor="middle">' + escapeHtml(c.label) + '</text>' : '');
  }).join("");
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;"><line x1="' + padX + '" y1="' + (h - padY) + '" x2="' + (w - padX) + '" y2="' + (h - padY) + '" stroke="#2D3559" stroke-width="1"/><polyline fill="none" stroke="' + colorHex + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + poly + '"/>' + dots + '</svg>';
}

function renderClientHubBody() {
  var box = document.getElementById("ch-body");
  if (clientHubTab === "checkins") {
    if (!clientHubData.checkIns.length) { box.innerHTML = '<div style="padding:14px 0;text-align:center;">No weekly check-ins yet.</div>'; return; }
    box.innerHTML = clientHubData.checkIns.map(function(ci) {
      var p = ci.payload || {};
      return (
        '<div class="q-card" style="border-left:3px solid var(--status-green);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:11px;margin-bottom:6px;gap:8px;">' +
            '<strong style="color:#fff;">📅 ' + escapeHtml(ci.submittedAt) + '</strong>' +
            '<div style="display:flex;align-items:center;gap:8px;"><span style="color:var(--status-green);">Weight: ' + escapeHtml(ci.weight || "—") + ' lbs</span>' +
            '<button type="button" class="ctrl-btn" style="padding:2px 7px;font-size:10px;border-color:var(--status-red);color:#FCA5A5;" onclick="deleteClientHubCheckIn(\'' + escapeHtml(ci.id) + '\')">🗑️</button></div>' +
          '</div>' +
          '<div style="font-family:var(--font-mono);font-size:10px;color:var(--bp-bright);margin-bottom:6px;">Nut: ' + escapeHtml(p.nutritionRate || "—") + '/5 · Trn: ' + escapeHtml(p.trainingRate || "—") + '/5 · Sleep: ' + escapeHtml(p.sleepHours || "—") + 'h (' + escapeHtml(p.sleepRate || "—") + '/5) · Energy: ' + escapeHtml(p.energyRate || "—") + '/5</div>' +
          (p.bigWin ? '<div style="margin-bottom:4px;"><strong style="color:#fff;">Win:</strong> ' + escapeHtml(p.bigWin) + '</div>' : '') +
          (p.trainingBreakdownAns ? '<div style="margin-bottom:4px;"><strong style="color:#fff;">Training:</strong> ' + escapeHtml(p.trainingBreakdownAns) + '</div>' : '') +
          (p.coachNotes ? '<div><strong style="color:#fff;">Notes:</strong> ' + escapeHtml(p.coachNotes) + '</div>' : '') +
        '</div>'
      );
    }).join("");
  } else if (clientHubTab === "logs") {
    if (!clientHubData.gymLogs.length) { box.innerHTML = '<div style="padding:14px 0;text-align:center;">No lifts logged yet.</div>'; return; }
    box.innerHTML = clientHubData.gymLogs.map(function(l) {
      return (
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:var(--bg-elevated);border:1px solid var(--border-cad);border-radius:8px;margin-bottom:6px;">' +
          '<div><strong style="color:#fff;font-size:12px;">' + escapeHtml(l.exerciseName) + '</strong><div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);">' + escapeHtml(l.loggedAt) + ' · ' + escapeHtml(l.dayName) + '</div></div>' +
          '<div style="text-align:right;font-family:var(--font-mono);font-size:11px;"><div style="color:var(--status-green);font-weight:700;">' + escapeHtml(l.topLoad || "—") + ' lbs × ' + escapeHtml(l.topReps || "—") + '</div>' +
          (l.backLoad ? '<div style="color:var(--text-muted);font-size:10px;">Back-off: ' + escapeHtml(l.backLoad) + ' × ' + escapeHtml(l.backReps || "—") + '</div>' : '') + '</div>' +
        '</div>'
      );
    }).join("");
  } else if (clientHubTab === "charts") {
    var weightPts = clientHubData.checkIns.slice().reverse().map(function(c) { return { val: parseFloat(c.weight), label: (c.submittedAt || "").slice(5, 10) }; }).filter(function(p) { return !isNaN(p.val) && p.val > 0; });
    var exNames = [];
    clientHubData.gymLogs.forEach(function(l) { if (l.exerciseName && exNames.indexOf(l.exerciseName) === -1) exNames.push(l.exerciseName); });
    if (!selectedChartExercise || exNames.indexOf(selectedChartExercise) === -1) selectedChartExercise = exNames[0] || "";
    var liftPts = clientHubData.gymLogs.filter(function(l) { return l.exerciseName === selectedChartExercise; }).slice().reverse().map(function(l) { return { val: parseFloat(String(l.topLoad || "").split("/")[0]), label: (l.loggedAt || "").slice(5, 10) }; }).filter(function(p) { return !isNaN(p.val) && p.val > 0; });
    var exSelectHtml = exNames.length ? '<select onchange="selectedChartExercise=this.value;renderClientHubBody();" style="padding:5px 8px;font-size:12px;max-width:240px;">' + exNames.map(function(n) { return '<option value="' + escapeHtml(n) + '" ' + (n === selectedChartExercise ? "selected" : "") + '>' + escapeHtml(n) + '</option>'; }).join("") + '</select>' : '';
    box.innerHTML =
      '<div class="chart-box"><div style="display:flex;justify-content:space-between;margin-bottom:8px;"><span class="mono-label" style="color:var(--status-green);">⚖️ CHECK-IN WEIGHT TREND (LBS)</span><span style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted);">' + weightPts.length + ' PTS</span></div>' + buildSvgLineChart(weightPts, "#10B981", " lb") + '</div>' +
      '<div class="chart-box"><div style="display:flex;justify-content:space-between;margin-bottom:8px;gap:8px;flex-wrap:wrap;"><span class="mono-label" style="color:#38BDF8;">📈 TOP-SET LOAD PROGRESSION</span>' + exSelectHtml + '</div>' + buildSvgLineChart(liftPts, "#38BDF8", " lb") + '</div>';
  } else {
    var withPhotos = clientHubData.checkIns.filter(function(c) {
      var arr = (c.photoUrls && c.photoUrls.length) ? c.photoUrls : ((c.payload && c.payload.photoUrls) || []);
      return arr.length > 0;
    });
    if (!withPhotos.length) {
      box.innerHTML = '<div style="text-align:center;padding:20px 0;color:var(--text-muted);">No in-app check-in photos uploaded yet for ' + escapeHtml(activeAthlete.name) + '. Photos uploaded in the Weekly Check-In tab will appear here for side-by-side comparison.</div>';
      return;
    }
    if (photoCompareLeftIdx >= withPhotos.length) photoCompareLeftIdx = withPhotos.length - 1;
    if (photoCompareRightIdx >= withPhotos.length) photoCompareRightIdx = 0;

    var opts = withPhotos.map(function(c, i) { return '<option value="' + i + '">' + escapeHtml(c.submittedAt.slice(0, 10)) + ' (' + escapeHtml(c.weight || "—") + ' lb)</option>'; }).join("");
    function getPhotoUrl(ci, ang) {
      var arr = (ci.photoUrls && ci.photoUrls.length) ? ci.photoUrls : ((ci.payload && ci.payload.photoUrls) || []);
      var found = arr.find(function(x) { return x.angle === ang; }) || arr[0];
      return found ? found.url : "";
    }
    var leftUrl = getPhotoUrl(withPhotos[photoCompareLeftIdx], photoCompareAngle);
    var rightUrl = getPhotoUrl(withPhotos[photoCompareRightIdx], photoCompareAngle);

    box.innerHTML =
      '<div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">' +
        ["front", "back", "left", "right"].map(function(a) {
          return '<button type="button" class="ctrl-btn ' + (photoCompareAngle === a ? "active" : "") + '" onclick="photoCompareAngle=\'' + a + '\';renderClientHubBody();">' + a.toUpperCase() + '</button>';
        }).join("") +
      '</div>' +
      '<div class="compare-grid">' +
        '<div class="compare-card"><select onchange="photoCompareLeftIdx=Number(this.value);renderClientHubBody();" style="padding:5px;font-size:11px;">' + opts.replace('value="' + photoCompareLeftIdx + '"', 'value="' + photoCompareLeftIdx + '" selected') + '</select>' +
          (leftUrl ? '<img src="' + escapeHtml(leftUrl) + '" alt="Before">' : '<div style="padding:40px 0;">No photo</div>') + '</div>' +
        '<div class="compare-card"><select onchange="photoCompareRightIdx=Number(this.value);renderClientHubBody();" style="padding:5px;font-size:11px;">' + opts.replace('value="' + photoCompareRightIdx + '"', 'value="' + photoCompareRightIdx + '" selected') + '</select>' +
          (rightUrl ? '<img src="' + escapeHtml(rightUrl) + '" alt="After">' : '<div style="padding:40px 0;">No photo</div>') + '</div>' +
      '</div>';
  }
}

// ==========================================
// DELETE SELECTED CLIENT
// ==========================================
function deleteSelectedClient() {
  var current = (typeof activeAthlete !== "undefined" && activeAthlete) ? activeAthlete : null;
  if (!current || !current.name) {
    alert("No active client selected to delete.");
    return;
  }

  var targetName = String(current.name).trim();
  if (!confirm('Permanently delete client "' + targetName + '" and their portal data?')) return;

  var adminPin =
    (typeof sessionPinToken !== "undefined" && sessionPinToken) ||
    (typeof window.coachPin !== "undefined" && window.coachPin) ||
    (document.getElementById("pin-field") && document.getElementById("pin-field").value) ||
    "";

  if (!adminPin) {
    alert("Missing coach session PIN. Lock and unlock with your coach PIN first.");
    return;
  }

  callBlueprintBackend("deleteClient", {
    authPin: adminPin,
    clientName: targetName
  }, function(res) {
    console.log("deleteClient response:", res);
    if (!res || !res.success) {
      alert((res && res.message) || "Could not delete client.");
      return;
    }

    if (Array.isArray(window.adminMasterRoster)) {
      window.adminMasterRoster = window.adminMasterRoster.filter(function(c) {
        return String((c && c.name) || "").trim().toLowerCase() !== targetName.toLowerCase();
      });
    }

    if (typeof refreshLiveSheetData === "function") {
      refreshLiveSheetData();
    } else if (typeof renderAdminRosterCards === "function") {
      renderAdminRosterCards(0);
    }

    if (typeof triggerSaveToast === "function") {
      triggerSaveToast("🗑️ Deleted " + targetName);
    } else {
      alert("Deleted " + targetName);
    }
  });
}
