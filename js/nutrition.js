let currentScannedFood = null;
let liveVideoStream = null;
let liveVideoLoopTimer = null;

function getActiveMacroTargets() {
  var p = activeAthlete.targetProtein || 220;
  var c = activeAthlete.dayMode === "RD" ? Math.round((activeAthlete.targetCarbs || 320) * 0.8) : (activeAthlete.targetCarbs || 320);
  var f = activeAthlete.targetFats || 65;
  var cal = (p * 4) + (c * 4) + (f * 9);
  return { p: p, c: c, f: f, cal: cal };
}

function setNutritionDayMode(mode) {
  activeAthlete.dayMode = mode;
  document.getElementById("btn-mode-td").classList.toggle("active", mode === "TD");
  document.getElementById("btn-mode-rd").classList.toggle("active", mode === "RD");
  recalcMacros();
  renderDailyCalorieLog();
}

function renderMeals() {
  var db = activeAthlete.foodDb;
  var container = document.getElementById("meals-container");

  container.innerHTML = (activeAthlete.meals || []).map(function(meal, mIdx) {
    var visibleItems = (meal.items || []).filter(function(it) { return it.food || it.grams > 0; });
    if (!visibleItems.length) visibleItems = meal.items || [];

    var itemsHtml = visibleItems.map(function(item) {
      var iIdx = meal.items.indexOf(item);
      var list = db[item.cat] || db.protein || [];
      var options = '<option value="">-- Select Food --</option>' + list.map(function(f) {
        return '<option value="' + escapeHtml(f.name) + '" ' + (f.name === item.food ? "selected" : "") + '>' + escapeHtml(f.name) + '</option>';
      }).join("");

      var foodObj = list.find(function(x) { return x.name === item.food; });
      var ip = 0, ic = 0, ifat = 0, ical = 0;
      if (foodObj && item.grams > 0) {
        var baseG = parseFloat(foodObj.serving) || 100;
        var ratio = item.grams / baseG;
        ip = Math.round(foodObj.p * ratio * 10) / 10;
        ic = Math.round(foodObj.c * ratio * 10) / 10;
        ifat = Math.round(foodObj.f * ratio * 10) / 10;
        ical = Math.round(foodObj.cal * ratio);
      } else if (item.cal || item.p) {
        ip = item.p || 0; ic = item.c || 0; ifat = item.f || 0; ical = item.cal || 0;
      }

      var unitText = (foodObj && foodObj.serving) ? (String(foodObj.serving).replace(/[0-9.\s]+/g, "") || "g") : (item.unit || "g");

      return (
        '<div class="meal-row-wrap">' +
          '<div class="meal-item">' +
            '<select onchange="swapFood(' + mIdx + ', ' + iIdx + ', this.value)">' + options + '</select>' +
            '<input type="number" step="1" style="text-align:right;" value="' + (item.grams || 0) + '" onchange="updateMealGrams(' + mIdx + ', ' + iIdx + ', this.value)">' +
            '<div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);text-align:center;">' + escapeHtml(unitText) + '</div>' +
          '</div>' +
          '<div class="item-macro-strip">' +
            '<span style="color:var(--status-yellow);font-weight:700;">' + ical + ' kcal</span>' +
            '<span>Protein: <strong style="color:#fff;">' + ip + 'g</strong></span>' +
            '<span>Carbs: <strong style="color:#fff;">' + ic + 'g</strong></span>' +
            '<span>Fat: <strong style="color:#fff;">' + ifat + 'g</strong></span>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="card">' +
        '<div class="card-header">' +
          '<span class="mono-label">' + escapeHtml(meal.title) + '</span>' +
          '<button type="button" class="ctrl-btn" style="padding:4px 8px;font-size:10px;" onclick="openCustomFoodModal(' + mIdx + ')">+ CUSTOM FOOD</button>' +
        '</div>' +
        itemsHtml +
      '</div>'
    );
  }).join("");
  recalcMacros();
}

function copyFullMealPlanToDailyLog() {
  var db = activeAthlete.foodDb;
  dailyCalorieLog = [];

  (activeAthlete.meals || []).forEach(function(meal) {
    (meal.items || []).forEach(function(item) {
      if (!item.food || !item.grams) return;
      var list = db[item.cat] || [];
      var foodObj = list.find(function(x) { return x.name === item.food; });
      var ip = 0, ic = 0, ifat = 0, ical = 0, srv = "100g";
      if (foodObj) {
        srv = foodObj.serving || "100g";
        var baseG = parseFloat(srv) || 100;
        var ratio = item.grams / baseG;
        ip = Math.round(foodObj.p * ratio * 10) / 10;
        ic = Math.round(foodObj.c * ratio * 10) / 10;
        ifat = Math.round(foodObj.f * ratio * 10) / 10;
        ical = Math.round(foodObj.cal * ratio);
      } else {
        ip = item.p || 0; ic = item.c || 0; ifat = item.f || 0; ical = item.cal || 0;
      }
      dailyCalorieLog.push({
        meal: meal.title.indexOf("INTRA") !== -1 ? "INTRA-WORKOUT NUTRITION (SIP DURING FIRST HALF OF SESSION)" : meal.title,
        name: item.food, cat: item.cat || "protein", qty: item.grams, serving: srv,
        cal: ical, p: ip, c: ic, f: ifat
      });
    });
  });

  savePersistentDailyLog();
  renderDailyCalorieLog();
  triggerSaveToast("✓ Full Meal Plan Logged!");
}

function openCustomFoodModal(mIdx) {
  document.getElementById("cf-meal-idx").value = mIdx;
  document.getElementById("cf-name").value = "";
  document.getElementById("cf-qty").value = 100;
  document.getElementById("cf-p").value = 0;
  document.getElementById("cf-c").value = 0;
  document.getElementById("cf-f").value = 0;
  document.getElementById("cf-cal").value = 0;
  document.getElementById("custom-food-modal").classList.add("open");
}

function saveCustomFoodToMeal() {
  var mIdx = parseInt(document.getElementById("cf-meal-idx").value, 10);
  var name = document.getElementById("cf-name").value.trim();
  if (!name) return;

  var cat = document.getElementById("cf-cat").value;
  var qty = parseFloat(document.getElementById("cf-qty").value) || 100;
  var p = parseFloat(document.getElementById("cf-p").value) || 0;
  var c = parseFloat(document.getElementById("cf-c").value) || 0;
  var f = parseFloat(document.getElementById("cf-f").value) || 0;
  var cal = parseFloat(document.getElementById("cf-cal").value) || Math.round((p * 4) + (c * 4) + (f * 9));

  var newDbItem = { name: name, serving: qty + "g", cal: cal, p: p, c: c, f: f };
  activeAthlete.foodDb[cat].unshift(newDbItem);

  var meal = activeAthlete.meals[mIdx];
  var emptySlot = meal.items.find(function(it) { return !it.food || it.grams === 0; });
  if (emptySlot) {
    emptySlot.cat = cat; emptySlot.food = name; emptySlot.grams = qty;
    emptySlot.p = p; emptySlot.c = c; emptySlot.f = f; emptySlot.cal = cal;
    syncMealItemToBackend(emptySlot);
  } else {
    meal.items.push({ cat: cat, slotLabel: "Custom", food: name, grams: qty, unit: "g", p: p, c: c, f: f, cal: cal });
  }

  document.getElementById("custom-food-modal").classList.remove("open");
  renderMeals();
  populateScannerDropdown();
  triggerSaveToast();
}

function swapFood(mIdx, iIdx, newFoodName) {
  var db = activeAthlete.foodDb;
  var item = activeAthlete.meals[mIdx].items[iIdx];
  var list = db[item.cat] || [];
  var oldFood = list.find(function(f) { return f.name === item.food; });
  var newFood = list.find(function(f) { return f.name === newFoodName; });

  if (oldFood && newFood && item.grams > 0) {
    var oldServingG = parseFloat(oldFood.serving) || 100;
    var newServingG = parseFloat(newFood.serving) || 100;
    var macroKey = item.cat === "protein" ? "p" : (item.cat === "carb" ? "c" : "f");
    var oldPerG = (oldFood[macroKey] || 1) / oldServingG;
    var newPerG = (newFood[macroKey] || 1) / newServingG;
    var targetMacro = item.grams * oldPerG;
    item.food = newFoodName;
    item.grams = Math.round(targetMacro / newPerG);
  } else {
    item.food = newFoodName;
    if (newFood && !item.grams) item.grams = parseFloat(newFood.serving) || 100;
  }
  if (newFood && newFood.serving) {
    item.unit = String(newFood.serving).replace(/[0-9.\s]+/g, "") || "g";
  }
  syncMealItemToBackend(item);
  renderMeals();
  triggerSaveToast();
}

function updateMealGrams(mIdx, iIdx, newGrams) {
  var item = activeAthlete.meals[mIdx].items[iIdx];
  item.grams = parseFloat(newGrams) || 0;
  syncMealItemToBackend(item);
  renderMeals();
  triggerSaveToast();
}

function syncMealItemToBackend(item) {
  var db = activeAthlete.foodDb;
  var list = db[item.cat] || [];
  var foodObj = list.find(function(x) { return x.name === item.food; });
  var p = 0, c = 0, f = 0, cal = 0, servings = 1;
  if (foodObj) {
    var baseG = parseFloat(foodObj.serving) || 100;
    servings = Math.round((item.grams / baseG) * 100) / 100;
    p = Math.round(foodObj.p * servings * 10) / 10;
    c = Math.round(foodObj.c * servings * 10) / 10;
    f = Math.round(foodObj.f * servings * 10) / 10;
    cal = Math.round(foodObj.cal * servings);
  }
  if (item.rowIdx) {
    callBlueprintBackend("saveMealItemToSheet", {
      clientName: activeAthlete.name, rowIdx: item.rowIdx, food: item.food,
      grams: item.grams, unit: item.unit || "g", servings: servings, p: p, c: c, f: f, cal: cal
    });
  }
}

function recalcMacros() {
  var db = activeAthlete.foodDb;
  var p = 0, c = 0, f = 0, cal = 0;

  (activeAthlete.meals || []).forEach(function(meal) {
    (meal.items || []).forEach(function(item) {
      if (!item.food || !item.grams) return;
      var list = db[item.cat] || [];
      var foodObj = list.find(function(x) { return x.name === item.food; });
      if (foodObj) {
        var baseG = parseFloat(foodObj.serving) || 100;
        var ratio = item.grams / baseG;
        p += foodObj.p * ratio; c += foodObj.c * ratio; f += foodObj.f * ratio; cal += foodObj.cal * ratio;
      } else if (item.p || item.c || item.f) {
        p += item.p; c += item.c; f += item.f; cal += item.cal;
      }
    });
  });

  var targets = getActiveMacroTargets();
  document.getElementById("tot-p").textContent = Math.round(p) + "g";
  document.getElementById("tot-c").textContent = Math.round(c) + "g";
  document.getElementById("tot-f").textContent = Math.round(f) + "g";
  document.getElementById("tot-cal").textContent = Math.round(cal).toLocaleString();
  document.getElementById("target-p-sub").textContent = "Goal: " + targets.p + "g";
  document.getElementById("target-c-sub").textContent = "Goal: " + targets.c + "g";
  document.getElementById("target-f-sub").textContent = "Goal: " + targets.f + "g";
  document.getElementById("target-cal-sub").textContent = "Goal: " + targets.cal.toLocaleString();
}

// ==========================================
// FOOD SCANNER & DAILY CALORIE LOG
// ==========================================
function getDailyLogStorageKey() {
  var today = new Date().toISOString().slice(0, 10);
  return "kb_log_" + (activeAthlete.name || "default") + "_" + today;
}
function savePersistentDailyLog() { try { localStorage.setItem(getDailyLogStorageKey(), JSON.stringify(dailyCalorieLog)); } catch (e) {} }
function loadPersistentDailyLog() {
  try { var raw = localStorage.getItem(getDailyLogStorageKey()); dailyCalorieLog = raw ? JSON.parse(raw) : []; }
  catch (e) { dailyCalorieLog = []; }
}

function getAllDatabaseFoods() {
  var db = activeAthlete.foodDb;
  var pList = (db.protein || []).map(function(x) { return Object.assign({}, x, { cat: "protein" }); });
  var cList = (db.carb || []).map(function(x) { return Object.assign({}, x, { cat: "carb" }); });
  var fList = (db.fat || []).map(function(x) { return Object.assign({}, x, { cat: "fat" }); });
  return [].concat(pList, cList, fList);
}

function populateScannerDropdown() {
  var catFilter = document.getElementById("scan-cat-filter").value;
  var query = (document.getElementById("scan-search-input").value || "").toLowerCase().trim();
  var allFoods = getAllDatabaseFoods();
  var pool = catFilter === "all" ? allFoods : allFoods.filter(function(f) { return f.cat === catFilter; });
  if (query) pool = pool.filter(function(f) { return f.name.toLowerCase().indexOf(query) > -1; });

  var sel = document.getElementById("scanner-food-select");
  if (!pool.length) { sel.innerHTML = '<option value="">No matching foods found</option>'; return; }
  sel.innerHTML = pool.map(function(f) {
    return '<option value="' + escapeHtml(f.name) + '">' + escapeHtml(f.name) + ' (' + escapeHtml(f.serving) + ')</option>';
  }).join("");
  if (pool[0]) document.getElementById("scanner-qty").value = parseFloat(pool[0].serving) || 100;
  calculateScannedFood();
}

function calculateScannedFood() {
  var selName = document.getElementById("scanner-food-select").value;
  var qty = parseFloat(document.getElementById("scanner-qty").value) || 0;
  var foodObj = getAllDatabaseFoods().find(function(f) { return f.name === selName; }) || currentScannedFood;
  if (!foodObj) return;
  currentScannedFood = foodObj;

  var baseG = parseFloat(foodObj.serving) || 100;
  var isUnit = /(unit|cake|slice|strip|stick|pack|bagel|muffin)/i.test(foodObj.serving || "");
  document.getElementById("scan-unit-label").textContent = isUnit ? "units / pieces" : "grams / ml";
  var ratio = qty / baseG;

  document.getElementById("scan-preview-name").textContent = foodObj.name;
  document.getElementById("scan-preview-serving").textContent = "Base Serving: " + foodObj.serving;
  document.getElementById("scan-cal").textContent = Math.round(foodObj.cal * ratio);
  document.getElementById("scan-p").textContent = (Math.round(foodObj.p * ratio * 10) / 10) + "g";
  document.getElementById("scan-c").textContent = (Math.round(foodObj.c * ratio * 10) / 10) + "g";
  document.getElementById("scan-f").textContent = (Math.round(foodObj.f * ratio * 10) / 10) + "g";
}

function addFoodToDailyLog(syncToPlan) {
  if (!currentScannedFood) return;
  var targetMeal = document.getElementById("scan-target-meal").value;
  var qty = parseFloat(document.getElementById("scanner-qty").value) || 0;
  var baseG = parseFloat(currentScannedFood.serving) || 100;
  var ratio = qty / baseG;

  var entry = {
    meal: targetMeal, name: currentScannedFood.name, cat: currentScannedFood.cat || "protein",
    qty: qty, serving: currentScannedFood.serving,
    cal: Math.round(currentScannedFood.cal * ratio),
    p: Math.round(currentScannedFood.p * ratio * 10) / 10,
    c: Math.round(currentScannedFood.c * ratio * 10) / 10,
    f: Math.round(currentScannedFood.f * ratio * 10) / 10
  };
  dailyCalorieLog.push(entry);
  savePersistentDailyLog();
  renderDailyCalorieLog();

  if (syncToPlan) {
    var mealBlock = (activeAthlete.meals || []).find(function(m) {
      return m.title.toUpperCase().indexOf(targetMeal.toUpperCase()) !== -1;
    });
    if (mealBlock) {
      var targetSlot = mealBlock.items.find(function(it) { return (!it.food || it.grams === 0) && it.cat === entry.cat; }) ||
                       mealBlock.items.find(function(it) { return !it.food || it.grams === 0; }) || mealBlock.items[0];
      if (targetSlot) {
        targetSlot.food = entry.name; targetSlot.grams = entry.qty;
        targetSlot.p = entry.p; targetSlot.c = entry.c; targetSlot.f = entry.f; targetSlot.cal = entry.cal;
        syncMealItemToBackend(targetSlot);
        renderMeals();
      }
    }
  }
  triggerSaveToast();
}

function renderDailyCalorieLog() {
  var listEl = document.getElementById("logged-foods-list");
  var targets = getActiveMacroTargets();

  if (!dailyCalorieLog.length) {
    listEl.innerHTML = "No foods logged yet today.";
    document.getElementById("log-tot-cal").textContent = "0";
    document.getElementById("log-tot-p").textContent = "0g";
    document.getElementById("log-tot-c").textContent = "0g";
    document.getElementById("log-tot-f").textContent = "0g";
    document.getElementById("rem-cal-sub").textContent = "Left: " + targets.cal.toLocaleString();
    document.getElementById("rem-p-sub").textContent = "Left: " + targets.p + "g";
    document.getElementById("rem-c-sub").textContent = "Left: " + targets.c + "g";
    document.getElementById("rem-f-sub").textContent = "Left: " + targets.f + "g";
    return;
  }

  var totCal = 0, totP = 0, totC = 0, totF = 0;
  var mealOrder = ["MEAL 1", "MEAL 2", "MEAL 3", "MEAL 4", "INTRA-WORKOUT NUTRITION (SIP DURING FIRST HALF OF SESSION)", "MEAL 5", "EXTRA / SNACK"];
  var groupedHtml = "";

  mealOrder.forEach(function(mTitle) {
    var itemsInMeal = dailyCalorieLog.map(function(it, idx) { return { item: it, idx: idx }; }).filter(function(x) { return x.item.meal === mTitle; });
    if (!itemsInMeal.length) return;
    var mCal = 0, mP = 0, mC = 0, mF = 0;
    var rowsHtml = itemsInMeal.map(function(entryObj) {
      var item = entryObj.item;
      totCal += item.cal; totP += item.p; totC += item.c; totF += item.f;
      mCal += item.cal; mP += item.p; mC += item.c; mF += item.f;
      return (
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.05);text-align:left;">' +
          '<div><strong style="color:#fff;font-size:13px;">' + escapeHtml(item.name) + '</strong><div style="font-size:11px;color:var(--text-muted);">Qty: ' + escapeHtml(item.qty) + ' (Base: ' + escapeHtml(item.serving) + ')</div></div>' +
          '<div style="display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:11px;">' +
            '<span><strong style="color:var(--status-yellow);">' + item.cal + ' kcal</strong> · ' + Math.round(item.p) + 'P / ' + Math.round(item.c) + 'C / ' + Math.round(item.f) + 'F</span>' +
            '<button type="button" class="ctrl-btn" style="padding:2px 6px;color:var(--status-red);" onclick="removeLoggedFood(' + entryObj.idx + ')">✕</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    groupedHtml += (
      '<div style="background:var(--bg-elevated);border:1px solid var(--border-cad);border-radius:8px;padding:10px 12px;margin-bottom:10px;text-align:left;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-cad);padding-bottom:6px;margin-bottom:6px;">' +
          '<span class="mono-label">' + escapeHtml(mTitle) + '</span>' +
          '<span style="font-family:var(--font-mono);font-size:11px;color:var(--bp-bright);">' + Math.round(mCal) + ' kcal · ' + Math.round(mP) + 'P / ' + Math.round(mC) + 'C / ' + Math.round(mF) + 'F</span>' +
        '</div>' + rowsHtml + '</div>'
    );
  });

  listEl.innerHTML = groupedHtml;
  document.getElementById("log-tot-cal").textContent = Math.round(totCal).toLocaleString();
  document.getElementById("log-tot-p").textContent = Math.round(totP) + "g";
  document.getElementById("log-tot-c").textContent = Math.round(totC) + "g";
  document.getElementById("log-tot-f").textContent = Math.round(totF) + "g";
  document.getElementById("rem-cal-sub").textContent = "Left: " + Math.round(targets.cal - totCal).toLocaleString();
  document.getElementById("rem-p-sub").textContent = "Left: " + Math.round(targets.p - totP) + "g";
  document.getElementById("rem-c-sub").textContent = "Left: " + Math.round(targets.c - totC) + "g";
  document.getElementById("rem-f-sub").textContent = "Left: " + Math.round(targets.f - totF) + "g";
}

function removeLoggedFood(idx) { dailyCalorieLog.splice(idx, 1); savePersistentDailyLog(); renderDailyCalorieLog(); }
function clearDailyCalorieLog() { dailyCalorieLog = []; savePersistentDailyLog(); renderDailyCalorieLog(); }

// ==========================================
// BARCODE CAMERA & OPENFOODFACTS LOOKUP
// ==========================================
function stopLiveVideoCamera() {
  clearInterval(liveVideoLoopTimer); liveVideoLoopTimer = null;
  if (liveVideoStream) { liveVideoStream.getTracks().forEach(function(t) { t.stop(); }); liveVideoStream = null; }
  var box = document.getElementById("live-video-scanner-box");
  var btn = document.getElementById("live-cam-btn");
  if (box) box.style.display = "none";
  if (btn) btn.textContent = "🎥 LIVE SCAN";
}

async function toggleLiveVideoBarcodeScanner() {
  var box = document.getElementById("live-video-scanner-box");
  var videoEl = document.getElementById("live-video-el");
  var btn = document.getElementById("live-cam-btn");
  var statusEl = document.getElementById("barcode-status");
  if (liveVideoStream) { stopLiveVideoCamera(); statusEl.textContent = ""; return; }

  try {
    box.style.display = "block"; btn.textContent = "✕ STOP";
    statusEl.style.color = "var(--bp-bright)"; statusEl.textContent = "Point red line across barcode...";
    liveVideoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    videoEl.srcObject = liveVideoStream; await videoEl.play();

    var DetectorClass = window.BarcodeDetector || (typeof barcodeDetectorPolyfill !== "undefined" ? (barcodeDetectorPolyfill.BarcodeDetector || barcodeDetectorPolyfill.BarcodeDetectorPolyfill || barcodeDetectorPolyfill.default) : null);
    var detector = DetectorClass ? new DetectorClass({ formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128"] }) : null;
    var frameCanvas = document.createElement("canvas");
    var frameCtx = frameCanvas.getContext("2d");

    liveVideoLoopTimer = setInterval(async function() {
      if (!liveVideoStream || videoEl.readyState < 2 || !detector) return;
      frameCanvas.width = videoEl.videoWidth || 640; frameCanvas.height = videoEl.videoHeight || 480;
      frameCtx.drawImage(videoEl, 0, 0, frameCanvas.width, frameCanvas.height);
      try {
        var codes = await detector.detect(frameCanvas);
        if (codes && codes.length > 0 && codes[0].rawValue) { stopLiveVideoCamera(); onBarcodeSuccess(codes[0].rawValue); }
      } catch (e) {}
    }, 220);
  } catch (err) {
    stopLiveVideoCamera();
    statusEl.style.color = "var(--status-yellow)"; statusEl.textContent = "Allow camera access in Safari or tap 📷 PHOTO / LABEL.";
  }
}

async function handleNativeBarcodePhoto(inputEl) {
  if (!inputEl.files || !inputEl.files.length) return;
  var statusEl = document.getElementById("barcode-status");
  statusEl.style.color = "var(--bp-bright)"; statusEl.textContent = "⏳ Scanning barcode...";
  var objectUrl = URL.createObjectURL(inputEl.files[0]);
  document.getElementById("scan-photo-preview").src = objectUrl;
  document.getElementById("scan-photo-preview-wrap").style.display = "block";

  var img = new Image();
  img.onload = async function() {
    var c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    var DetectorClass = window.BarcodeDetector || (typeof barcodeDetectorPolyfill !== "undefined" ? (barcodeDetectorPolyfill.BarcodeDetector || barcodeDetectorPolyfill.default) : null);
    if (DetectorClass) {
      try {
        var det = new DetectorClass({ formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128"] });
        var res = await det.detect(c);
        if (res && res.length && res[0].rawValue) { URL.revokeObjectURL(objectUrl); inputEl.value = ""; onBarcodeSuccess(res[0].rawValue); return; }
      } catch (e) {}
    }
    URL.revokeObjectURL(objectUrl); inputEl.value = "";
    statusEl.style.color = "var(--status-yellow)"; statusEl.textContent = "Try 🎥 LIVE SCAN or type the brand name above.";
  };
  img.src = objectUrl;
}

function onBarcodeSuccess(code) { document.getElementById("manual-barcode-input").value = code; lookupBarcodeNutrition(code); }

function lookupManualBarcode() {
  var rawInput = (document.getElementById("manual-barcode-input").value || "").trim();
  if (!rawInput) return;
  var digitsOnly = rawInput.replace(/\D/g, "");
  if (digitsOnly.length >= 8) { lookupBarcodeNutrition(digitsOnly); return; }

  var statusEl = document.getElementById("barcode-status");
  statusEl.style.color = "var(--bp-bright)"; statusEl.textContent = "🔍 Searching '" + rawInput + "'...";
  callBlueprintBackend("searchBrandedFoodServerSide", { searchTerm: rawInput }, function(res) {
    if (res && res.success && res.items && res.items.length) {
      res.items.forEach(function(it) {
        var domCat = (it.p >= it.c && it.p >= it.f) ? "protein" : (it.c >= it.f ? "carb" : "fat");
        it.cat = domCat; activeAthlete.foodDb[domCat].unshift(it);
      });
      applyScannedItemToUI(res.items[0]);
    } else {
      statusEl.style.color = "var(--status-yellow)"; statusEl.textContent = "No match found — select from Blueprint dropdown below.";
    }
  });
}

function applyScannedItemToUI(scannedItem) {
  var statusEl = document.getElementById("barcode-status");
  var domCat = (Number(scannedItem.p) >= Number(scannedItem.c) && Number(scannedItem.p) >= Number(scannedItem.f)) ? "protein" : (Number(scannedItem.c) >= Number(scannedItem.f) ? "carb" : "fat");
  scannedItem.cat = domCat;
  activeAthlete.foodDb[domCat].unshift(scannedItem);
  currentScannedFood = scannedItem;
  document.getElementById("scan-cat-filter").value = "all";
  document.getElementById("scan-search-input").value = "";
  populateScannerDropdown();
  document.getElementById("scanner-food-select").value = scannedItem.name;
  document.getElementById("scanner-qty").value = 100;
  calculateScannedFood();
  statusEl.style.color = "var(--status-green)";
  statusEl.textContent = "✓ Loaded: " + scannedItem.name + " (" + scannedItem.cal + " kcal)";
}

function lookupBarcodeNutrition(barcode) {
  var statusEl = document.getElementById("barcode-status");
  var cleanCode = String(barcode || "").replace(/\D/g, "").trim();
  statusEl.style.color = "var(--bp-bright)"; statusEl.textContent = "✓ Barcode " + cleanCode + " read! Looking up macros...";
  fetch("https://world.openfoodfacts.org/api/v0/product/" + encodeURIComponent(cleanCode) + ".json")
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (data && data.status === 1 && data.product) {
        var prod = data.product, nut = prod.nutriments || {};
        var pVal = Number(nut.proteins_100g !== undefined ? nut.proteins_100g : (nut.proteins_serving || 0));
        var cVal = Number(nut.carbohydrates_100g !== undefined ? nut.carbohydrates_100g : (nut.carbohydrates_serving || 0));
        var fVal = Number(nut.fat_100g !== undefined ? nut.fat_100g : (nut.fat_serving || 0));
        var calVal = Number(nut["energy-kcal_100g"] !== undefined ? nut["energy-kcal_100g"] : Math.round((pVal * 4) + (cVal * 4) + (fVal * 9)));
        applyScannedItemToUI({
          name: (prod.brands ? prod.brands.split(",")[0] + " - " : "") + (prod.product_name || "Scanned Food"),
          serving: "100g", cal: Math.round(calVal), p: Math.round(pVal * 10) / 10, c: Math.round(cVal * 10) / 10, f: Math.round(fVal * 10) / 10
        });
      } else {
        statusEl.style.color = "var(--status-yellow)"; statusEl.textContent = "Barcode not in public registry — type brand name above!";
      }
    });
}

// ==========================================
// SUPPLEMENTS
// ==========================================
function renderSupplements() {
  var suppSections = activeAthlete.supplements || [];
  if (!suppSections.length) {
    document.getElementById("supplements-container").innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);font-size:12px;">No supplements assigned yet.</div>';
    updateSuppComplianceCount(true);
    return;
  }
  document.getElementById("supplements-container").innerHTML = suppSections.map(function(sec) {
    var itemsHtml = (sec.items || []).map(function(s) {
      return (
        '<label style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.05);cursor:pointer;">' +
          '<div><strong style="font-size:13px;color:#fff;font-family:var(--font-display);">' + escapeHtml(s.name) + '</strong>' +
          '<div style="font-size:11px;color:var(--bp-bright);font-family:var(--font-mono);margin-top:2px;">' + escapeHtml(s.timing) + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:1px;">' + escapeHtml(s.purpose) + '</div></div>' +
          '<input type="checkbox" class="supp-daily-cb" checked style="width:20px;height:20px;margin-top:4px;accent-color:var(--status-green);box-shadow:none;" onchange="updateSuppComplianceCount()">' +
        '</label>'
      );
    }).join("");
    return '<div class="card"><div class="card-header"><span class="mono-label">' + escapeHtml(sec.title) + '</span></div>' + itemsHtml + '</div>';
  }).join("");
  updateSuppComplianceCount(true);
}

function updateSuppComplianceCount(silent) {
  var cbs = [].slice.call(document.querySelectorAll(".supp-daily-cb"));
  var checked = cbs.filter(function(c) { return c.checked; }).length;
  var pill = document.getElementById("supp-compliance-pill");
  if (pill) pill.textContent = checked + " / " + cbs.length + " TAKEN TODAY";
  if (!silent) triggerSaveToast("Supplement Checked ✓");
}
