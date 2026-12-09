// ==========================================
// ATHLETE ANALYTICS, VOLUME, PRs & REVIEWS
// ==========================================
let athleteAnalyticsCache = null;

function loadAthleteAnalytics() {
  renderWeeklyCompliance();
  renderMuscleVolumeTracker();

  var feedBox = document.getElementById("athlete-reviews-feed");
  var prBox = document.getElementById("athlete-pr-trophy-box");
  var wtChartBox = document.getElementById("athlete-weight-chart-box");

  if (feedBox) feedBox.innerHTML = '<div style="color:var(--text-muted);font-size:12px;">Syncing coach reviews...</div>';
  if (prBox) prBox.innerHTML = '<div style="color:var(--text-muted);font-size:12px;">Calculating all-time PRs...</div>';

  callBlueprintBackend("getClientHistory", {
    authPin: sessionPinToken || activeAthlete.pin,
    clientName: activeAthlete.name
  }, function(res) {
    if (!res || !res.success) {
      if (feedBox) feedBox.innerHTML = '<div style="color:var(--text-muted);font-size:12px;">No history synced yet.</div>';
      return;
    }
    athleteAnalyticsCache = res;
    renderAthleteWeightChart(res.checkIns || []);
    renderPRTrophyCase(res.gymLogs || []);
    renderCoachReviewFeed(res.checkIns || []);
  });
}

// 1. LIVE WEEKLY COMPLIANCE SCORE (%)
function renderWeeklyCompliance() {
  var rows = activeAthlete.dailyTracker || [];
  var weighIns = rows.filter(function(r) { return parseFloat(r.weight) > 0; }).length;
  var stepTarget = Number(activeAthlete.targetSteps) || 10000;
  var stepsHit = rows.filter(function(r) { return parseInt(r.steps, 10) >= stepTarget * 0.9; }).length;
  var waterGoal = Number(activeAthlete.waterGoalOz) || 128;
  var waterHit = rows.filter(function(r) { return parseFloat(r.water) >= waterGoal * 0.85; }).length;

  var totalEx = 0, loggedEx = 0;
  (activeAthlete.training || []).forEach(function(d) {
    if (d.isRest) return;
    (d.exercises || []).forEach(function(ex) {
      totalEx++;
      if (ex.topLoad && String(ex.topLoad).trim() !== "") loggedEx++;
    });
  });

  var wPct = Math.min(100, Math.round((weighIns / 7) * 100));
  var sPct = Math.min(100, Math.round((stepsHit / 7) * 100));
  var hPct = Math.min(100, Math.round((waterHit / 7) * 100));
  var tPct = totalEx > 0 ? Math.min(100, Math.round((loggedEx / totalEx) * 100)) : 100;
  var overall = Math.round((wPct + sPct + hPct + tPct) / 4);

  var scoreEl = document.getElementById("an-compliance-score");
  var barEl = document.getElementById("an-compliance-bar");
  var breakEl = document.getElementById("an-compliance-breakdown");

  if (scoreEl) {
    scoreEl.textContent = overall + "%";
    scoreEl.style.color = overall >= 80 ? "var(--status-green)" : (overall >= 50 ? "var(--status-yellow)" : "var(--status-red)");
  }
  if (barEl) barEl.style.width = overall + "%";
  if (breakEl) {
    breakEl.innerHTML =
      '<span>Weigh-ins: <strong>' + weighIns + '/7</strong></span>' +
      '<span>Steps: <strong>' + stepsHit + '/7</strong></span>' +
      '<span>Water: <strong>' + waterHit + '/7</strong></span>' +
      '<span>Lifts: <strong>' + loggedEx + '/' + totalEx + '</strong></span>';
  }
}

// 2. MUSCLE GROUP VOLUME TRACKER (HYPERTROPHY LANDMARKS)
function classifyMuscleGroup(exName) {
  var n = String(exName || "").toLowerCase();
  if (/(chest|pec|bench|incline.*press|fly|dip)/i.test(n) && !/rear delt/i.test(n)) return "Chest";
  if (/(lat|row|pull-?up|chin-?up|pulldown|pullover|back|shrug)/i.test(n)) return "Back";
  if (/(squat|leg press|leg ext|hack|lunge|split squat|quad|adduct)/i.test(n)) return "Quads";
  if (/(rdl|romanian|hamstring|leg curl|hip thrust|glute|deadlift)/i.test(n)) return "Hamstrings & Glutes";
  if (/(lateral|delt|shoulder|overhead press|ohp|face pull|upright)/i.test(n)) return "Shoulders";
  if (/(calf|calves)/i.test(n)) return "Calves";
  if (/(curl|bicep|tricep|pushdown|skull|preacher|hammer|arm)/i.test(n)) return "Arms";
  return "Other";
}

function renderMuscleVolumeTracker() {
  var box = document.getElementById("an-muscle-volume-box");
  if (!box) return;

  var tallies = { "Chest": 0, "Back": 0, "Quads": 0, "Hamstrings & Glutes": 0, "Shoulders": 0, "Arms": 0, "Calves": 0 };
  (activeAthlete.training || []).forEach(function(d) {
    if (d.isRest) return;
    (d.exercises || []).forEach(function(ex) {
      var sets = parseInt(ex.working, 10) || 0;
      var grp = classifyMuscleGroup(ex.name);
      if (tallies[grp] !== undefined) tallies[grp] += sets;
    });
  });

  box.innerHTML = Object.keys(tallies).map(function(muscle) {
    var sets = tallies[muscle];
    var pct = Math.min(100, Math.round((sets / 20) * 100));
    var color = sets >= 10 && sets <= 20 ? "var(--status-green)" : (sets > 20 ? "var(--status-yellow)" : "var(--bp-bright)");
    var zoneLabel = sets >= 10 && sets <= 20 ? "OPTIMAL (10-20)" : (sets > 20 ? "HIGH VOL" : (sets > 0 ? "MAINT / LOW" : "0 SETS"));
    return (
      '<div style="margin-bottom:10px;">' +
        '<div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;margin-bottom:4px;">' +
          '<strong style="color:#fff;">' + muscle + '</strong>' +
          '<span style="color:' + color + ';">' + sets + ' sets · ' + zoneLabel + '</span>' +
        '</div>' +
        '<div class="vol-bar-track"><div class="vol-bar-fill" style="width:' + pct + '%;background:' + color + ';"></div></div>' +
      '</div>'
    );
  }).join("");
}

// 3. ATHLETE BODYWEIGHT TRENDLINE
function renderAthleteWeightChart(checkIns) {
  var box = document.getElementById("athlete-weight-chart-box");
  if (!box) return;
  var pts = checkIns.slice().reverse().map(function(c) {
    return { val: parseFloat(c.weight), label: (c.submittedAt || "").slice(5, 10) };
  }).filter(function(p) { return !isNaN(p.val) && p.val > 0; });

  if (typeof buildSvgLineChart === "function") {
    box.innerHTML = buildSvgLineChart(pts, "#10B981", " lb");
  }
}

// 4. ALL-TIME PR TROPHY CASE (HIGHEST e1RM PER LIFT)
function renderPRTrophyCase(gymLogs) {
  var box = document.getElementById("athlete-pr-trophy-box");
  if (!box) return;
  var bestMap = {};

  (gymLogs || []).forEach(function(l) {
    var load = parseFloat(String(l.topLoad || "").split("/")[0]) || 0;
    var reps = parseFloat(String(l.topReps || "").split("/")[0]) || 0;
    var e1rm = calcE1RM(load, reps);
    if (e1rm > 0 && (!bestMap[l.exerciseName] || e1rm > bestMap[l.exerciseName].e1rm)) {
      bestMap[l.exerciseName] = { name: l.exerciseName, load: load, reps: reps, e1rm: e1rm, date: (l.loggedAt || "").slice(0, 10) };
    }
  });

  // Also include current week's logged sets
  (activeAthlete.training || []).forEach(function(d) {
    if (d.isRest) return;
    (d.exercises || []).forEach(function(ex) {
      var load = parseFloat(String(ex.topLoad || "").split("/")[0]) || 0;
      var reps = parseFloat(String(ex.topReps || "").split("/")[0]) || 0;
      var e1rm = calcE1RM(load, reps);
      if (e1rm > 0 && (!bestMap[ex.name] || e1rm > bestMap[ex.name].e1rm)) {
        bestMap[ex.name] = { name: ex.name, load: load, reps: reps, e1rm: e1rm, date: "This Week" };
      }
    });
  });

  var list = Object.values(bestMap).sort(function(a, b) { return b.e1rm - a.e1rm; }).slice(0, 8);
  if (!list.length) {
    box.innerHTML = '<div style="color:var(--text-muted);font-size:12px;text-align:center;padding:10px 0;">Log working sets in Training to unlock your PR Trophy Case.</div>';
    return;
  }

  box.innerHTML = '<div class="trophy-grid">' + list.map(function(pr) {
    return (
      '<div class="trophy-card">' +
        '<div style="font-size:11px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">🏆 ' + escapeHtml(pr.name) + '</div>' +
        '<div style="font-family:var(--font-mono);font-size:16px;font-weight:800;color:var(--status-yellow);margin:3px 0;">' + pr.e1rm + ' lb <span style="font-size:10px;color:var(--text-muted);">e1RM</span></div>' +
        '<div style="font-family:var(--font-mono);font-size:10px;color:var(--bp-bright);">' + pr.load + ' lbs × ' + pr.reps + ' · ' + escapeHtml(pr.date) + '</div>' +
      '</div>'
    );
  }).join("") + '</div>';
}

// 5. IN-APP COACH REVIEW & LOOM VIDEO FEED
function renderCoachReviewFeed(checkIns) {
  var box = document.getElementById("athlete-reviews-feed");
  if (!box) return;

  var reviewed = (checkIns || []).filter(function(c) {
    return c.reviewed || (c.coachFeedback && c.coachFeedback.trim()) || (c.loomUrl && c.loomUrl.trim());
  });

  if (!reviewed.length) {
    box.innerHTML = '<div style="color:var(--text-muted);font-size:12px;text-align:center;padding:12px 0;">Coach Tristan\'s weekly check-in reviews and Loom video breakdowns will appear here.</div>';
    return;
  }

  box.innerHTML = reviewed.map(function(ci) {
    return (
      '<div class="review-feed-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:10px;margin-bottom:6px;">' +
          '<span style="color:var(--status-green);font-weight:800;">✅ COACH REVIEWED · ' + escapeHtml((ci.submittedAt || "").slice(0, 10)) + '</span>' +
          '<span style="color:var(--text-muted);">Wt: ' + escapeHtml(ci.weight || "—") + ' lbs</span>' +
        '</div>' +
        '<div style="font-size:12px;color:#E2E8F0;line-height:1.5;margin-bottom:8px;">' + escapeHtml(ci.coachFeedback || "Great week — stay locked in on current targets.") + '</div>' +
        (ci.loomUrl ? '<a href="' + escapeHtml(ci.loomUrl) + '" target="_blank" class="btn-secondary" style="display:block;text-align:center;text-decoration:none;padding:8px;font-size:11px;">🎥 WATCH COACH LOOM BREAKDOWN →</a>' : '') +
      '</div>'
    );
  }).join("");
}

// 6. COACH MACRO & TDEE CALCULATOR (INSIDE EDIT ATHLETE MODAL)
function calcCoachMacros() {
  var wt = parseFloat(document.getElementById("calc-wt").value) || 180;
  var act = parseFloat(document.getElementById("calc-act").value) || 15;
  var goal = document.getElementById("calc-goal").value || "cut";

  var maint = Math.round(wt * act);
  var targetCal = goal === "cut" ? (maint - 450) : (goal === "bulk" ? (maint + 300) : maint);
  var p = Math.round(wt * 1.1);
  var f = Math.round(wt * 0.32);
  var c = Math.max(50, Math.round((targetCal - (p * 4) - (f * 9)) / 4));

  document.getElementById("cc-p").value = p;
  document.getElementById("cc-c").value = c;
  document.getElementById("cc-f").value = f;
  var resEl = document.getElementById("calc-result-msg");
  if (resEl) {
    resEl.textContent = "Applied: " + targetCal + " kcal (" + p + "P / " + c + "C / " + f + "F) · Est. Maint: " + maint + " kcal";
  }
}
