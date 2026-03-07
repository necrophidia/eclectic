"use strict";

// --- Storage ---

function loadList(key) {
  try {
    var data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    return [];
  }
}

function saveList(key, arr) {
  localStorage.setItem(key, JSON.stringify(arr));
}

// --- DOM refs (cached once) ---

var pageCategoryEl = document.getElementById("category_page");
var pageRouletteEl = document.getElementById("roulette_page");
var categoryTogglerEl = document.getElementById("category_new_toggler");
var categoryInputEl = document.getElementById("category_new_input");
var categoryCancelEl = document.getElementById("category_new_cancel");
var categoryListEl = document.getElementById("category_list");
var categoryTextEl = document.getElementById("category_new_text");
var categoryAddBtn = document.getElementById("category_new_button");
var categoryClearBtn = document.getElementById("category_clear_button");
var canvas = document.getElementById("wheelcanvas");
var ctx = canvas.getContext("2d");
var choicesEl = document.getElementById("choices");
var boardsEl = document.getElementById("boards");
var actionPanelEl = document.getElementById("action_panel");
var boardPanelEl = document.getElementById("board_panel");
var actionBoardEl = document.getElementById("action_board");
var fullBoardEl = document.getElementById("full_board");
var nameInputEl = document.getElementById("name");
var headerEl = document.getElementById("header_title");
var resetBtnEl = document.getElementById("reset_btn");
var resetBoardBtnEl = document.getElementById("reset_board_btn");
var addBtnEl = document.getElementById("add_btn");
var spinHintEl = document.getElementById("spin_hint");
var themeToggleEl = document.getElementById("theme_toggle");
var uniqueToggleEl = document.getElementById("unique_toggle");
var categoryEmptyHintEl = document.getElementById("category_empty_hint");
var choicesEmptyHintEl = document.getElementById("choices_empty_hint");
var wheelEmptyHintEl = document.getElementById("wheel_empty_hint");
var uniqueHintEl = document.getElementById("unique_hint");

// --- State ---

var categories = loadList("eclectic_categories");
var selectedCategoryName = "";
var choices = [];
var boards = [];

var currentAngle = 0;
var arc = Math.PI / 6;
var isSpinning = false;
var spinAnimId = null;

var spinStartAngle = 0;
var spinTotalRotation = 0;
var spinDuration = 0;
var spinStartTime = 0;

// --- Offscreen canvas for static rings ---

var ringCanvas = document.createElement("canvas");
var ringCtx = ringCanvas.getContext("2d");
var ringCacheSize = 0;

// --- Helpers ---

var SEGMENT_COLORS = [
  "#7c3aed", "#2563eb", "#0d9488", "#059669",
  "#d97706", "#dc2626", "#db2777", "#9333ea",
];

function colorForIndex(i) {
  return SEGMENT_COLORS[i % SEGMENT_COLORS.length];
}

function classForIndex(i) {
  return "roullete_choice segment-color-" + (i % SEGMENT_COLORS.length);
}

function saveChoices() {
  if (selectedCategoryName) saveList("eclectic_choices_" + selectedCategoryName, choices);
}

function saveBoards() {
  if (selectedCategoryName) saveList("eclectic_boards_" + selectedCategoryName, boards);
}

// Returns choices currently on the wheel
function getWheelChoices() {
  if (!uniqueToggleEl.checked) return choices;
  return choices.filter(function (c) { return boards.indexOf(c) === -1; });
}

function updateArc() {
  var wc = getWheelChoices();
  if (wc.length > 0) {
    arc = Math.PI / (wc.length / 2);
  }
}

// --- Theme ---

function getThemeVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function isDarkTheme() {
  return document.documentElement.getAttribute("data-theme") !== "light";
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeToggleEl.textContent = theme === "light" ? "\u263E" : "\u2600";
  localStorage.setItem("eclectic_theme", theme);
  invalidateRingCache();
  if (getWheelChoices().length > 0) drawCanvas();
}

function toggleTheme() {
  applyTheme(isDarkTheme() ? "light" : "dark");
}

// --- HiDPI canvas setup ---

function setupCanvasSize() {
  var panel = document.getElementById("canvas_panel");
  var cssSize = Math.min(panel.clientWidth, 500);
  var dpr = window.devicePixelRatio || 1;
  canvas.width = cssSize * dpr;
  canvas.height = cssSize * dpr;
  canvas.style.width = cssSize + "px";
  canvas.style.height = cssSize + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  invalidateRingCache();
  if (getWheelChoices().length > 0) drawCanvas();
}

// --- Category rendering ---

function renderCategories() {
  var frag = document.createDocumentFragment();
  categories.forEach(function (name) {
    var li = document.createElement("li");
    li.className = "category_text";

    var btn = document.createElement("button");
    btn.className = "category_text_button";
    btn.textContent = name;
    btn.addEventListener("click", function () { selectCategory(name); });

    var del = document.createElement("button");
    del.className = "delete";
    del.setAttribute("aria-label", "Delete " + name);
    del.addEventListener("click", function () { removeCategory(name); });

    li.appendChild(btn);
    li.appendChild(del);
    frag.appendChild(li);
  });
  categoryListEl.innerHTML = "";
  categoryListEl.appendChild(frag);
  categoryEmptyHintEl.style.display = categories.length === 0 ? "" : "none";
}

function selectCategory(name) {
  selectedCategoryName = name;
  choices = loadList("eclectic_choices_" + name);
  boards = loadList("eclectic_boards_" + name);

  var savedUnique = localStorage.getItem("eclectic_unique_" + name);
  uniqueToggleEl.checked = savedUnique !== "false";

  pageCategoryEl.style.display = "none";
  pageRouletteEl.style.display = "block";
  nameInputEl.focus();

  updateArc();
  renderChoicesList();
  renderRoulettePage();
}

function removeCategory(name) {
  categories = categories.filter(function (c) { return c !== name; });
  saveList("eclectic_categories", categories);
  localStorage.removeItem("eclectic_choices_" + name);
  localStorage.removeItem("eclectic_boards_" + name);
  localStorage.removeItem("eclectic_unique_" + name);
  renderCategories();
}

function addCategory() {
  var name = categoryTextEl.value.trim().substring(0, 100);
  if (!name) return;
  if (categories.indexOf(name) > -1) {
    alert("A list with that name already exists.");
    return;
  }
  categories.push(name);
  saveList("eclectic_categories", categories);
  categoryTextEl.value = "";
  categoryInputEl.style.display = "none";
  categoryTogglerEl.style.display = "";
  renderCategories();
}

function clearCategories() {
  categories.forEach(function (name) {
    localStorage.removeItem("eclectic_choices_" + name);
    localStorage.removeItem("eclectic_boards_" + name);
    localStorage.removeItem("eclectic_unique_" + name);
  });
  categories = [];
  saveList("eclectic_categories", categories);
  renderCategories();
}

// --- Category events ---

categoryTogglerEl.addEventListener("click", function () {
  categoryInputEl.style.display = "block";
  categoryTogglerEl.style.display = "none";
  categoryTextEl.focus();
});

categoryCancelEl.addEventListener("click", function () {
  categoryTextEl.value = "";
  categoryInputEl.style.display = "none";
  categoryTogglerEl.style.display = "";
});

categoryAddBtn.addEventListener("click", addCategory);

categoryTextEl.addEventListener("keydown", function (e) {
  if (e.key === "Enter") addCategory();
});

categoryClearBtn.addEventListener("click", clearCategories);

// --- Canvas drawing ---

function drawRingSegments(targetCtx, cx, cy, outerR, innerR, segments, fillStyle) {
  var segArc = (Math.PI * 2) / segments;
  targetCtx.fillStyle = fillStyle;
  for (var i = 0; i < segments; i++) {
    var a1 = i * segArc;
    var a2 = a1 + segArc;
    targetCtx.beginPath();
    targetCtx.arc(cx, cy, outerR, a1, a2, false);
    targetCtx.arc(cx, cy, innerR, a2, a1, true);
    targetCtx.closePath();
    targetCtx.stroke();
    targetCtx.fill();
  }
}

function invalidateRingCache() {
  ringCacheSize = 0;
}

function getRingCache(cssSize, scale) {
  if (ringCacheSize === cssSize) return ringCanvas;

  var dpr = window.devicePixelRatio || 1;
  ringCanvas.width = cssSize * dpr;
  ringCanvas.height = cssSize * dpr;
  ringCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  var cx = cssSize / 2;
  var cy = cssSize / 2;
  var inRadius = 105 * scale;
  var midRadius = 80 * scale;
  var centerRadius = 40 * scale;

  ringCtx.strokeStyle = getThemeVar("--ring-stroke");
  ringCtx.lineWidth = 1;

  drawRingSegments(ringCtx, cx, cy, inRadius, midRadius, 8, getThemeVar("--ring-outer"));
  drawRingSegments(ringCtx, cx, cy, midRadius, centerRadius, 8, getThemeVar("--ring-mid"));
  drawRingSegments(ringCtx, cx, cy, centerRadius, 0, 8, getThemeVar("--ring-center"));

  ringCacheSize = cssSize;
  return ringCanvas;
}

function drawCanvas() {
  var wheelChoices = getWheelChoices();
  var dpr = window.devicePixelRatio || 1;
  var cssW = canvas.width / dpr;
  var cssH = canvas.height / dpr;
  var cx = cssW / 2;
  var cy = cssH / 2;
  var scale = cssW / 500;

  var maxRadius = 215 * scale;
  var outRadius = 200 * scale;
  var textRadius = 165 * scale;
  var inRadius = 105 * scale;

  ctx.clearRect(0, 0, cssW, cssH);

  var cached = getRingCache(cssW, scale);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cached, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.restore();

  ctx.strokeStyle = getThemeVar("--segment-stroke");
  ctx.lineWidth = 1;
  ctx.font = "bold " + Math.round(13 * scale) + "px Inter, sans-serif";

  // Use the original index in choices for consistent coloring
  for (var i = 0; i < wheelChoices.length; i++) {
    var origIndex = choices.indexOf(wheelChoices[i]);
    var angle = currentAngle + i * arc;

    ctx.fillStyle = colorForIndex(origIndex);
    ctx.beginPath();
    ctx.arc(cx, cy, outRadius, angle, angle + arc, false);
    ctx.arc(cx, cy, inRadius, angle + arc, angle, true);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();

    ctx.save();
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    ctx.shadowBlur = 3;
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.fillStyle = "#ffffff";
    ctx.translate(
      cx + Math.cos(angle + arc / 2) * textRadius,
      cy + Math.sin(angle + arc / 2) * textRadius
    );
    ctx.rotate(angle + arc / 2 + Math.PI / 2);
    var label = String(origIndex + 1);
    ctx.fillText(label, -ctx.measureText(label).width / 2, 0);
    ctx.restore();
  }

  if (wheelChoices.length > 0) {
    var ay = cy + 20 * scale;
    var aw = 5 * scale;
    var ah = 10 * scale;
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(139, 92, 246, 0.6)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(cx - aw, ay - (outRadius + 25 * scale));
    ctx.lineTo(cx + aw, ay - (outRadius + 25 * scale));
    ctx.lineTo(cx + aw, ay - (outRadius - 5 * scale));
    ctx.lineTo(cx + ah, ay - (outRadius - 5 * scale));
    ctx.lineTo(cx,      ay - (outRadius - 14 * scale));
    ctx.lineTo(cx - ah, ay - (outRadius - 5 * scale));
    ctx.lineTo(cx - aw, ay - (outRadius - 5 * scale));
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = getThemeVar("--outer-ring-fill");
    ctx.strokeStyle = getThemeVar("--outer-ring-stroke");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, maxRadius, 0, Math.PI * 2, false);
    ctx.arc(cx, cy, outRadius, 0, Math.PI * 2, true);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
}

// --- DOM rendering ---

function renderChoicesList() {
  var wheelChoices = getWheelChoices();
  var frag = document.createDocumentFragment();
  for (var i = 0; i < choices.length; i++) {
    var isDrawn = uniqueToggleEl.checked && boards.indexOf(choices[i]) > -1;
    var wrapper = document.createElement("div");
    wrapper.id = "choice_" + i;
    if (isDrawn) wrapper.classList.add("choice-drawn");

    var label = document.createElement("div");
    label.className = classForIndex(i);
    label.textContent = (i + 1) + ". " + choices[i];
    wrapper.appendChild(label);

    var removeBtn = document.createElement("button");
    removeBtn.className = "btn_remove";
    removeBtn.setAttribute("aria-label", "Delete choice");
    removeBtn.dataset.index = i;
    removeBtn.addEventListener("click", function () {
      removeOption(parseInt(this.dataset.index, 10));
    });
    wrapper.appendChild(removeBtn);

    frag.appendChild(wrapper);
  }
  choicesEl.innerHTML = "";
  choicesEl.appendChild(frag);
}

function renderBoards() {
  var frag = document.createDocumentFragment();
  boards.forEach(function (name, i) {
    var entry = document.createElement("div");
    entry.className = "board_entry";

    var num = document.createElement("div");
    num.className = "board_number";
    num.textContent = (i + 1) + ". " + name;
    entry.appendChild(num);
    frag.appendChild(entry);
  });
  boardsEl.innerHTML = "";
  boardsEl.appendChild(frag);

  boardPanelEl.className = boards.length > 0 ? "card displayed" : "card hidden";
  actionBoardEl.className = boards.length > 0 ? "displayed" : "hidden";
}

function renderRoulettePage() {
  var wheelChoices = getWheelChoices();
  var hasWheel = wheelChoices.length > 0;
  var hasChoices = choices.length > 0;

  canvas.style.display = hasWheel ? "block" : "none";
  actionPanelEl.className = hasChoices ? "displayed" : "hidden";
  spinHintEl.style.display = hasWheel ? "" : "none";

  var allDrawn = hasChoices && uniqueToggleEl.checked && wheelChoices.length === 0;
  fullBoardEl.className = allDrawn ? "displayed" : "hidden";
  choicesEmptyHintEl.style.display = hasChoices ? "none" : "";
  wheelEmptyHintEl.style.display = hasWheel ? "none" : "";

  if (uniqueToggleEl.checked) {
    uniqueHintEl.textContent = "Each choice can only be picked once. Drawn choices are removed from the wheel.";
  } else {
    uniqueHintEl.textContent = "Choices can repeat. The same option may be picked multiple times.";
  }

  updateArc();
  if (hasWheel) setupCanvasSize();
  renderBoards();
}

// --- Easing ---

function easeOutQuint(t) {
  var t1 = 1 - t;
  return 1 - t1 * t1 * t1 * t1 * t1;
}

// --- Spin animation ---

function spinRoulette(dragDistance) {
  if (isSpinning) return;
  isSpinning = true;
  spinHintEl.style.display = "none";

  var minRotations = 3;
  var extraRotations = dragDistance / 2;
  spinTotalRotation = (minRotations + extraRotations) * Math.PI * 2;
  spinTotalRotation += Math.random() * Math.PI * 2;

  spinDuration = Math.min(6000, 3000 + dragDistance * 200);

  spinStartAngle = currentAngle;
  spinStartTime = performance.now();
  spinAnimId = requestAnimationFrame(animateSpin);
}

function animateSpin(timestamp) {
  var elapsed = timestamp - spinStartTime;
  var progress = Math.min(elapsed / spinDuration, 1);

  var easedProgress = easeOutQuint(progress);
  currentAngle = spinStartAngle + spinTotalRotation * easedProgress;

  drawCanvas();

  if (progress < 1) {
    spinAnimId = requestAnimationFrame(animateSpin);
  } else {
    spinAnimId = null;
    isSpinning = false;
    onSpinComplete();
  }
}

function onSpinComplete() {
  var wheelChoices = getWheelChoices();
  var pointerOffset = ((3 * Math.PI / 2) - currentAngle) % (Math.PI * 2);
  if (pointerOffset < 0) pointerOffset += Math.PI * 2;
  var index = Math.floor(pointerOffset / arc) % wheelChoices.length;

  var picked = wheelChoices[index];

  boards.push(picked);
  saveBoards();
  renderChoicesList();
  renderRoulettePage();

  // Highlight the picked choice in the sidebar
  var pickedOrigIndex = choices.indexOf(picked);
  var allLabels = choicesEl.querySelectorAll(".roullete_choice");
  for (var i = 0; i < allLabels.length; i++) {
    if (i === pickedOrigIndex) {
      allLabels[i].classList.add("selected_choice");
    } else if (!allLabels[i].closest(".choice-drawn")) {
      allLabels[i].style.opacity = "0.3";
      var removeBtn = allLabels[i].nextElementSibling;
      if (removeBtn) removeBtn.style.opacity = "0.3";
    }
  }
}

// --- Choice management ---

function addOption() {
  var val = nameInputEl.value.trim().substring(0, 100);
  if (!val) return;
  if (choices.length >= 200) return;

  choices.push(val);
  nameInputEl.value = "";
  updateArc();
  saveChoices();
  renderChoicesList();
  renderRoulettePage();
  nameInputEl.focus();
}

function removeOption(index) {
  if (choices.length === 0) return;

  var boardIdx = boards.indexOf(choices[index]);
  if (boardIdx > -1) boards.splice(boardIdx, 1);
  choices.splice(index, 1);

  saveChoices();
  saveBoards();

  if (choices.length > 0) {
    updateArc();
    renderChoicesList();
    renderRoulettePage();
  } else {
    resetRoulette();
  }
}

function resetRoulette() {
  canvas.style.display = "none";
  spinHintEl.style.display = "none";
  if (spinAnimId) cancelAnimationFrame(spinAnimId);
  isSpinning = false;
  choices = [];
  saveChoices();
  choicesEl.innerHTML = "";
  actionPanelEl.className = "hidden";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  renderRoulettePage();
}

function resetBoard() {
  boards = [];
  saveBoards();
  renderChoicesList();
  renderRoulettePage();
  spinHintEl.style.display = "";
}

// --- Touch/drag spin ---

(function () {
  function getY(e) {
    return (e.touches && e.touches.length > 0) ? e.touches[0].clientY : e.clientY;
  }

  function onDragStart(e) {
    e.preventDefault();
    if (isSpinning) return;

    var wheelChoices = getWheelChoices();
    if (wheelChoices.length === 0) {
      if (uniqueToggleEl.checked && choices.length > 0) {
        fullBoardEl.className = "displayed";
      }
      return;
    }

    var startY = getY(e);
    var dragDist = 0;

    function onMove(e2) {
      e2.preventDefault();
      dragDist = Math.abs(getY(e2) - startY);
    }

    function onEnd() {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onEnd);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);

      if (dragDist > 10) {
        spinRoulette(dragDist / 40);
      }
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onEnd);
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
  }

  canvas.addEventListener("mousedown", onDragStart);
  canvas.addEventListener("touchstart", onDragStart, { passive: false });
})();

// --- Canvas sizing ---

var resizeTimer;
function resizeCanvas() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(setupCanvasSize, 100);
}

window.addEventListener("resize", resizeCanvas);

// --- Init ---

document.addEventListener("DOMContentLoaded", function () {
  var savedTheme = localStorage.getItem("eclectic_theme") || "light";
  applyTheme(savedTheme);
  themeToggleEl.addEventListener("click", toggleTheme);

  canvas.style.display = "none";
  spinHintEl.style.display = "none";
  renderCategories();

  nameInputEl.addEventListener("keydown", function (e) {
    if (e.key === "Enter") addOption();
  });

  headerEl.addEventListener("click", function () {
    location.reload();
  });

  resetBtnEl.addEventListener("click", resetRoulette);
  resetBoardBtnEl.addEventListener("click", resetBoard);
  addBtnEl.addEventListener("click", addOption);

  uniqueToggleEl.addEventListener("change", function () {
    if (selectedCategoryName) {
      localStorage.setItem("eclectic_unique_" + selectedCategoryName, uniqueToggleEl.checked);
    }
    updateArc();
    renderChoicesList();
    renderRoulettePage();
  });

  setupCanvasSize();
});
