const SUPABASE_URL = "https://ttbcqftjreyauodvrtsg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_yzaiDZZdppLF2De2lKw1sQ_sykbHzLI";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

function escapeHtml(str) {
  return String(str === undefined || str === null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Generate iPhone Home Screen App Icon
(function generateAppleTouchIcon() {
  try {
    var c = document.createElement("canvas");
    c.width = 180; c.height = 180;
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#0B0F19"; ctx.fillRect(0, 0, 180, 180);
    ctx.strokeStyle = "#263154"; ctx.lineWidth = 1;
    for (var g = 24; g <= 156; g += 12) {
      ctx.beginPath(); ctx.moveTo(g, 24); ctx.lineTo(g, 156); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(24, g); ctx.lineTo(156, g); ctx.stroke();
    }
    ctx.strokeStyle = "#6370A8"; ctx.lineWidth = 6; ctx.strokeRect(20, 20, 140, 140);
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(54, 46, 17, 88);
    ctx.strokeStyle = "#6E7BB4"; ctx.lineWidth = 17; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(80, 90); ctx.lineTo(126, 52); ctx.moveTo(80, 90); ctx.lineTo(126, 128); ctx.stroke();
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(80, 90, 7, 0, Math.PI * 2); ctx.fill();
    var appleTouch = document.createElement("link");
    appleTouch.rel = "apple-touch-icon"; appleTouch.href = c.toDataURL("image/png");
    document.head.appendChild(appleTouch);
  } catch (e) {}
})();

// Global App State
let sessionPinToken = "";
let adminMasterRoster = [];
let isCoachAdminMode = false;
let dailyCalorieLog = [];
let dailyWaterOz = 0;

const DEFAULT_FOOD_DB = { protein: [], carb: [], fat: [] };
const DEFAULT_TRACKER = [
  { rowIdx: 26, day: "Monday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 27, day: "Tuesday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 28, day: "Wednesday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 29, day: "Thursday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 30, day: "Friday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 31, day: "Saturday", weight: "", steps: "", cardio: "", water: "" },
  { rowIdx: 32, day: "Sunday", weight: "", steps: "", cardio: "", water: "" }
];

let activeAthlete = {
  name: "Athlete", pin: "", phase: "Lean Hypertrophy",
  targetSteps: 10000, targetProtein: 220, targetCarbs: 320, targetFats: 60,
  waterTarget: "120 - 200 oz", waterGoalOz: 128, waterLoggedOz: 0,
  coachDirective: "Execute every working set to true 0-1 RIR with strict tempo, hit 10,000 steps daily, and keep hydration at 128-200 oz.",
  dayMode: "TD", selectedTrainDayIdx: -1,
  foodDb: DEFAULT_FOOD_DB, meals: [], training: [],
  dailyTracker: DEFAULT_TRACKER, supplements: []
};

// Offline Queue
function enqueueOfflineAction(action, payload) {
  var queueable = ["saveTrainingSetToSheet", "saveDailyTrackerToSheet", "saveWaterToSheet", "saveMealItemToSheet", "submitWeeklyCheckIn"];
  if (queueable.indexOf(action) === -1) return;
  try {
    var q = JSON.parse(localStorage.getItem("kb_offline_queue") || "[]");
    q.push({ action: action, payload: payload, ts: Date.now() });
    localStorage.setItem("kb_offline_queue", JSON.stringify(q));
    triggerSaveToast("⚡ Saved Offline — Will Auto-Sync");
  } catch (e) {}
}

function flushOfflineQueue() {
  try {
    var q = JSON.parse(localStorage.getItem("kb_offline_queue") || "[]");
    if (!q.length) return;
    localStorage.removeItem("kb_offline_queue");
    q.forEach(function(item) {
      callBlueprintBackend(item.action, item.payload, function() {
        triggerSaveToast("✓ Offline Logs Synced to DB!");
      });
    });
  } catch (e) {}
}
window.addEventListener("online", flushOfflineQueue);

// Supabase RPC Bridge
async function callBlueprintBackend(action, payload, onSuccess, onFailure) {
  var p = payload || {};
  var authPin = p.authPin || sessionPinToken || activeAthlete.pin || "";
  try {
    var res, r;
    if (action === "authenticateClient") {
      r = await sb.rpc("kb_authenticate", { p_pin: String(p.pin || ""), p_last_name: String(p.lastName || "") });
    } else if (action === "saveTrainingSetToSheet") {
      r = await sb.rpc("kb_save_training_set", {
        p_auth_pin: authPin, p_client_name: p.clientName, p_day_name: p.dayName || "",
        p_exercise_name: p.exerciseName || "", p_working_sets: p.workingSets || [],
        p_top_load: String(p.topLoad || ""), p_top_reps: String(p.topReps || ""), p_top_rir: String(p.topRir || ""),
        p_back_load: String(p.backLoad || ""), p_back_reps: String(p.backReps || ""), p_back_rir: String(p.backRir || "")
      });
    } else if (action === "saveDailyTrackerToSheet") {
      r = await sb.rpc("kb_save_daily_tracker", {
        p_auth_pin: authPin, p_client_name: p.clientName, p_row_idx: Number(p.rowIdx) || 26,
        p_weight: String(p.weight || ""), p_steps: String(p.steps || ""), p_cardio: String(p.cardio || ""), p_water: String(p.water || "")
      });
    } else if (action === "saveWaterToSheet") {
      r = await sb.rpc("kb_save_water", { p_auth_pin: authPin, p_client_name: p.clientName, p_row_idx: Number(p.rowIdx) || 26, p_water: Number(p.water) || 0 });
    } else if (action === "saveMealItemToSheet") {
      r = await sb.rpc("kb_save_meal_item", {
        p_auth_pin: authPin, p_client_name: p.clientName, p_row_idx: Number(p.rowIdx) || 0,
        p_food: String(p.food || ""), p_grams: Number(p.grams) || 0, p_unit: String(p.unit || "g"),
        p_p: Number(p.p) || 0, p_c: Number(p.c) || 0, p_f: Number(p.f) || 0, p_cal: Number(p.cal) || 0
      });
    } else if (action === "submitWeeklyCheckIn") {
      r = await sb.rpc("kb_submit_checkin", { p_auth_pin: authPin, p_payload: p });
    } else if (action === "upsertClient") {
      r = await sb.rpc("kb_upsert_client", {
        p_auth_pin: authPin, p_mode: p.mode, p_original_name: p.originalName || "", p_name: p.name, p_pin: p.pin,
        p_phase: p.phase, p_target_steps: Number(p.targetSteps) || 10000, p_target_protein: Number(p.targetProtein) || 200,
        p_target_carbs: Number(p.targetCarbs) || 250, p_target_fats: Number(p.targetFats) || 60,
        p_water_target: p.waterTarget || "120 - 200 oz", p_coach_directive: p.coachDirective || ""
      });
    } else if (action === "saveClientPlans") {
      r = await sb.rpc("kb_save_client_plans", {
        p_auth_pin: authPin, p_client_name: p.clientName,
        p_meals: p.meals || null, p_training: p.training || null, p_supplements: p.supplements || null
      });
    } else if (action === "getClientHistory") {
      r = await sb.rpc("kb_get_client_history", { p_auth_pin: authPin, p_client_name: p.clientName });
      } else if (action === "getIntakeApplication") {
      r = await sb.rpc("kb_get_intake_application", { p_auth_pin: authPin, p_client_name: p.clientName });
    } else if (action === "resetWeeklyTracker") {
      r = await sb.rpc("kb_reset_weekly_tracker", { p_auth_pin: authPin, p_client_name: p.clientName });
    } else if (action === "deleteCheckIn") {
      r = await sb.rpc("kb_delete_checkin", { p_auth_pin: authPin, p_checkin_id: String(p.checkinId || "") });
      } else if (action === "deleteClient") {
      r = await sb.rpc("kb_delete_client", { p_auth_pin: authPin, p_client_name: p.clientName });
    } else if (action === "getTemplates") {
      r = await sb.rpc("kb_get_templates", { p_auth_pin: authPin });
    } else if (action === "saveTemplate") {
      r = await sb.rpc("kb_save_template", { p_auth_pin: authPin, p_type: p.type, p_name: p.name, p_description: p.description || "", p_data: p.data || [] });
    } else if (action === "deleteTemplate") {
      r = await sb.rpc("kb_delete_template", { p_auth_pin: authPin, p_id: String(p.id || "") });
    } else if (action === "getReviewQueue") {
      r = await sb.rpc("kb_get_review_queue", { p_auth_pin: authPin });
    } else if (action === "reviewCheckIn") {
      r = await sb.rpc("kb_review_checkin", {
        p_auth_pin: authPin, p_checkin_id: String(p.checkinId || ""),
        p_feedback: String(p.feedback || ""), p_loom_url: String(p.loomUrl || ""),
        p_update_directive: Boolean(p.updateDirective)
      });
    } else if (action === "searchBrandedFoodServerSide") {
      var q = encodeURIComponent(p.searchTerm || "");
      var resp = await fetch("https://world.openfoodfacts.org/cgi/search.pl?search_terms=" + q + "&search_simple=1&action=process&json=1&page_size=8");
      var data = await resp.json();
      var items = (data.products || []).filter(function(x) { return x.product_name || x.generic_name; }).map(function(prod) {
        var nut = prod.nutriments || {};
        var pVal = Number(nut.proteins_100g || nut.proteins_serving || 0);
        var cVal = Number(nut.carbohydrates_100g || nut.carbohydrates_serving || 0);
        var fVal = Number(nut.fat_100g || nut.fat_serving || 0);
        var calVal = Number(nut["energy-kcal_100g"] || nut["energy-kcal_serving"] || Math.round((pVal * 4) + (cVal * 4) + (fVal * 9)));
        return {
          name: (prod.brands ? prod.brands.split(",")[0].trim() + " " : "") + (prod.product_name || prod.generic_name).trim(),
          serving: "100g", cal: Math.round(calVal),
          p: Math.round(pVal * 10) / 10, c: Math.round(cVal * 10) / 10, f: Math.round(fVal * 10) / 10
        };
      });
      res = { success: items.length > 0, items: items };
      if (onSuccess) onSuccess(res);
      return;
    }

    if (r && r.error) throw r.error;
    res = r ? r.data : { success: false };
    if (onSuccess) onSuccess(res);
  } catch (err) {
    console.error("Supabase bridge error:", err);
    enqueueOfflineAction(action, p);
    if (onFailure) onFailure(err);
  }
}

// Photo Upload to Supabase Storage
async function uploadCheckInPhotoFile(file, angleLabel) {
  var safeClient = (activeAthlete.name || "athlete").toLowerCase().replace(/[^a-z0-9]/g, "_");
  var ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  var filePath = safeClient + "/" + Date.now() + "_" + angleLabel + "." + ext;
  var up = await sb.storage.from("checkin-photos").upload(filePath, file, { upsert: true });
  if (up.error) throw up.error;
  var pub = sb.storage.from("checkin-photos").getPublicUrl(filePath);
  return pub.data.publicUrl;
}

// Auth & Navigation Helpers
function initDeviceBindingUI() {
  try {
    var boundName = localStorage.getItem("kb_bound_lastname");
    if (boundName) {
      document.getElementById("lastname-field").value = boundName;
      document.getElementById("lastname-wrap").style.display = "none";
      document.getElementById("login-subtitle").textContent = "🔒 PAIRED: " + boundName.toUpperCase();
      document.getElementById("switch-athlete-link").style.display = "block";
    }
  } catch (e) {}
  if (typeof updateSundayCountdownBadge === "function") updateSundayCountdownBadge();
}
window.addEventListener("DOMContentLoaded", initDeviceBindingUI);

function resetDeviceBinding() {
  try { localStorage.removeItem("kb_bound_lastname"); } catch (e) {}
  document.getElementById("lastname-field").value = "";
  document.getElementById("lastname-wrap").style.display = "block";
  document.getElementById("login-subtitle").textContent = "🔒 ATHLETE SECURITY GATE";
  document.getElementById("switch-athlete-link").style.display = "none";
}

function tapKey(digit) {
  var field = document.getElementById("pin-field");
  if (field.value.length < 4) { field.value += digit; document.getElementById("pin-error").textContent = ""; }
  if (field.value.length === 4) processPin(field.value);
}
function clearKey() { document.getElementById("pin-field").value = ""; document.getElementById("pin-error").textContent = ""; resetDeviceBinding(); }
function checkAutoUnlock(val) { if (val && val.length === 4) processPin(val); }
function handlePinKeydown(e) { if (e && e.key === "Enter") { e.preventDefault(); handlePinFormSubmit(); } }
function handlePinFormSubmit() { processPin(document.getElementById("pin-field").value.trim()); }

function processPin(entered) {
  if (!entered) return;
  sessionPinToken = entered;
  var nameWrapVisible = document.getElementById("lastname-wrap").style.display !== "none";
  var enteredLastName = nameWrapVisible ? (document.getElementById("lastname-field").value || "").trim() : "";

  document.getElementById("pin-error").style.color = "var(--bp-bright)";
  document.getElementById("pin-error").textContent = "UNLOCKING...";
  callBlueprintBackend("authenticateClient", { pin: entered, lastName: enteredLastName }, function(res) {
    if (res && res.success && res.isAdmin && res.roster && res.roster.length) {
      isCoachAdminMode = true;
      activateCoachAdminPortal(res.roster);
      triggerSaveToast("👑 Coach Admin Unlocked (" + res.roster.length + " Clients)");
    } else if (res && res.success && res.client) {
      isCoachAdminMode = false;
      document.getElementById("coach-admin-bar").style.display = "none";
      document.getElementById("admin-roster-overview").style.display = "none";
      bindDeviceToLastName(res.client.name);
      openPortalFor(res.client, entered);
    } else {
      document.getElementById("pin-error").style.color = "var(--status-red)";
      document.getElementById("pin-error").textContent = (res && res.message) ? res.message.toUpperCase() : "INVALID PASSCODE";
      document.getElementById("pin-field").value = "";
    }
  }, function() {
    document.getElementById("pin-error").style.color = "var(--status-red)";
    document.getElementById("pin-error").textContent = "NETWORK TIMEOUT — TAP ENT AGAIN";
    document.getElementById("pin-field").value = "";
  });
}

function bindDeviceToLastName(fullName) {
  try {
    var parts = (fullName || "").trim().split(" ");
    localStorage.setItem("kb_bound_lastname", parts[parts.length - 1] || fullName);
    initDeviceBindingUI();
  } catch (e) {}
}

function refreshLiveSheetData() {
  var btn = document.getElementById("live-sync-btn");
  var pinToUse = sessionPinToken || activeAthlete.pin;
  if (!pinToUse) return;
  if (btn) btn.textContent = "⏳...";
  flushOfflineQueue();
  callBlueprintBackend("authenticateClient", { pin: pinToUse, lastName: "" }, function(res) {
    if (btn) btn.textContent = "↻ SYNC";
    if (res && res.success && res.isAdmin && res.roster) {
      var curName = activeAthlete.name;
      activateCoachAdminPortal(res.roster);
      var matchIdx = res.roster.findIndex(function(x) { return x.name === curName; });
      if (matchIdx > 0) switchAdminActiveClient(matchIdx);
      triggerSaveToast("👑 Live Roster Synced!");
    } else if (res && res.success && res.client) {
      openPortalFor(res.client, pinToUse);
      triggerSaveToast("✓ Latest Coach Plan Synced!");
    }
  }, function() { if (btn) btn.textContent = "↻ SYNC"; });
}

function populateOverviewMetadata() {
  document.getElementById("header-athlete-meta").textContent = activeAthlete.name + " // " + activeAthlete.phase;
  document.getElementById("coach-directive-text").textContent = activeAthlete.coachDirective;
  document.getElementById("hero-phase-banner").textContent = "COACHING PROGRAM · " + (activeAthlete.phase || "LEAN HYPERTROPHY").toUpperCase();
  document.getElementById("ov-client-name").textContent = activeAthlete.name;
  document.getElementById("ov-phase-name").textContent = activeAthlete.phase;
  document.getElementById("ov-macro-summary").textContent = activeAthlete.targetProtein + "g P · " + activeAthlete.targetCarbs + "g C · " + activeAthlete.targetFats + "g F";
  document.getElementById("ov-steps-summary").textContent = activeAthlete.targetSteps.toLocaleString() + " Daily Steps · " + (activeAthlete.waterTarget || "128–200 oz") + " Water";
}

function openPortalFor(client, usedPin) {
  var savedDayIdx = -1;
  try {
    var rawDay = localStorage.getItem("kb_last_train_day_" + (client.name || "default"));
    if (rawDay !== null) savedDayIdx = parseInt(rawDay, 10);
    if (isNaN(savedDayIdx)) savedDayIdx = -1;
  } catch (e) {}

  activeAthlete = {
    name: client.name || "Athlete", pin: usedPin || client.pin || "",
    phase: client.phase || "Lean Hypertrophy",
    targetSteps: client.targetSteps || 10000, targetProtein: client.targetProtein || 220,
    targetCarbs: client.targetCarbs || 320, targetFats: client.targetFats || 65,
    waterTarget: client.waterTarget || "120 - 200 oz", waterGoalOz: client.waterGoalOz || 128,
    waterLoggedOz: client.waterLoggedOz || 0,
    coachDirective: client.coachDirective || "Execute every working set to true 0–1 RIR with strict tempo, hit 10,000 steps daily, and keep hydration at 128–200 oz.",
    dayMode: "TD", selectedTrainDayIdx: savedDayIdx,
    foodDb: (client.foodDb && client.foodDb.protein && client.foodDb.protein.length) ? client.foodDb : DEFAULT_FOOD_DB,
    meals: (client.meals && client.meals.length) ? client.meals : [],
    training: (client.training && client.training.length) ? client.training : [],
    dailyTracker: (client.dailyTracker && client.dailyTracker.length) ? client.dailyTracker : JSON.parse(JSON.stringify(DEFAULT_TRACKER)),
    supplements: (client.supplements && client.supplements.length) ? client.supplements : []
  };
  if (activeAthlete.selectedTrainDayIdx >= activeAthlete.training.length) activeAthlete.selectedTrainDayIdx = -1;

  normalizeExerciseWorkingSets(activeAthlete.training);
  document.getElementById("login-view").style.display = "none";
  document.getElementById("portal-view").style.display = "block";
  populateOverviewMetadata();
  loadTrainingRulesGate();
  loadPersistentDailyLog();
  loadPersistentWater();
  renderWorkoutSplit();
  renderMeals();
  populateScannerDropdown();
  renderDailyCalorieLog();
  renderDailyTracker();
  renderSupplements();
  loadCheckInDraftAndAutoWeight();
  flushOfflineQueue();
}

function lockPortal() {
  if (typeof stopLiveVideoCamera === "function") stopLiveVideoCamera();
  stopRestTimer();
  sessionPinToken = ""; isCoachAdminMode = false;
  document.getElementById("pin-field").value = "";
  document.getElementById("portal-view").style.display = "none";
  document.getElementById("login-view").style.display = "flex";
}

function jumpToTab(tabId) {
  var btn = document.querySelector('#nav-pills .pill[data-tab="' + tabId + '"]');
  if (btn) switchPortalTab(tabId, btn);
}

function switchPortalTab(tabId, btn) {
  if (tabId !== "scanner" && typeof stopLiveVideoCamera === "function") stopLiveVideoCamera();
  document.querySelectorAll("#nav-pills .pill").forEach(function(p) {
    p.classList.toggle("active", p.getAttribute("data-tab") === tabId);
  });
  document.querySelectorAll(".bottom-nav-bar .bnav-item").forEach(function(b) {
    b.classList.toggle("active", b.getAttribute("data-btab") === tabId);
  });
  document.querySelectorAll(".tab-view").forEach(function(v) {
    v.classList.toggle("active", v.id === "tab-" + tabId);
  });
  if (tabId === "checkin") loadCheckInDraftAndAutoWeight();
  if (tabId === "progress" && typeof loadAthleteAnalytics === "function") loadAthleteAnalytics();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function triggerSaveToast(customMsg) {
  var toast = document.getElementById("save-toast");
  toast.textContent = customMsg || "Synced ✓";
  toast.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(function() { toast.classList.remove("show"); }, 2200);
}
