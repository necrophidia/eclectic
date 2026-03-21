"use strict";

// --- Storage ---

function loadList(key) {
  try {
    const data = localStorage.getItem(key);
    const parsed = data ? JSON.parse(data) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveList(key, arr) {
  localStorage.setItem(key, JSON.stringify(arr));
}

// --- DOM refs (cached once) ---

const pageCategoryEl = document.getElementById("category_page");
const pageRouletteEl = document.getElementById("roulette_page");
const categoryTogglerEl = document.getElementById("category_new_toggler");
const categoryInputEl = document.getElementById("category_new_input");
const categoryCancelEl = document.getElementById("category_new_cancel");
const categoryListEl = document.getElementById("category_list");
const categoryTextEl = document.getElementById("category_new_text");
const categoryAddBtn = document.getElementById("category_new_button");
const categoryClearBtn = document.getElementById("category_clear_button");
const canvas = document.getElementById("wheelcanvas");
const ctx = canvas.getContext("2d");
const choicesEl = document.getElementById("choices");
const boardsEl = document.getElementById("boards");
const actionPanelEl = document.getElementById("action_panel");
const boardPanelEl = document.getElementById("board_panel");
const actionBoardEl = document.getElementById("action_board");
const fullBoardEl = document.getElementById("full_board");
const nameInputEl = document.getElementById("name");
const headerEl = document.getElementById("header_title");
const resetBtnEl = document.getElementById("reset_btn");
const resetBoardBtnEl = document.getElementById("reset_board_btn");
const addBtnEl = document.getElementById("add_btn");
const spinHintEl = document.getElementById("spin_hint");
const themeToggleEl = document.getElementById("theme_toggle");
const uniqueToggleEl = document.getElementById("unique_toggle");
const categoryEmptyHintEl = document.getElementById("category_empty_hint");
const choicesEmptyHintEl = document.getElementById("choices_empty_hint");
const wheelEmptyHintEl = document.getElementById("wheel_empty_hint");
const uniqueHintEl = document.getElementById("unique_hint");

// --- State ---

let categories = loadList("eclectic_categories");
let selectedCategoryName = "";
let choices = [];
let boards = [];

let currentAngle = 0;
let arc = Math.PI / 6;
let isSpinning = false;
let spinAnimId = null;

let spinStartAngle = 0;
let spinTotalRotation = 0;
let spinDuration = 0;
let spinStartTime = 0;

// --- Offscreen canvas for static rings ---

const ringCanvas = document.createElement("canvas");
const ringCtx = ringCanvas.getContext("2d");
let ringCacheSize = 0;

// --- Constants ---

const SEGMENT_COLORS = [
  "#7c3aed", "#2563eb", "#0d9488", "#059669",
  "#d97706", "#dc2626", "#db2777", "#9333ea",
];

const WHEEL = {
  MAX_RADIUS: 215,
  OUTER_RADIUS: 200,
  TEXT_RADIUS: 165,
  INNER_RADIUS: 105,
  MID_RADIUS: 80,
  CENTER_RADIUS: 40,
  BASE_SIZE: 500,
  RING_SEGMENTS: 8,
  FONT_SIZE: 13,
  POINTER_WIDTH: 5,
  POINTER_HEIGHT: 10,
  POINTER_OVERSHOOT: 25,
  POINTER_INSET: 5,
  POINTER_TIP: 14,
  POINTER_OFFSET_Y: 20,
};

// --- Helpers ---

function colorForIndex(i) {
  return SEGMENT_COLORS[i % SEGMENT_COLORS.length];
}

function classForIndex(i) {
  return "roulette_choice segment-color-" + (i % SEGMENT_COLORS.length);
}

function saveChoices() {
  if (selectedCategoryName) saveList("eclectic_choices_" + selectedCategoryName, choices);
}

function saveBoards() {
  if (selectedCategoryName) saveList("eclectic_boards_" + selectedCategoryName, boards);
}

function getWheelChoices() {
  if (!uniqueToggleEl.checked) return choices;
  const drawn = new Set(boards);
  return choices.filter(c => !drawn.has(c));
}

function updateArc() {
  const wc = getWheelChoices();
  if (wc.length > 0) {
    arc = (2 * Math.PI) / wc.length;
  }
}

// --- Toast notification ---

function showToast(message) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("toast-visible");
  setTimeout(() => toast.classList.remove("toast-visible"), 2500);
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
  const panel = document.getElementById("canvas_panel");
  const cssSize = Math.min(panel.clientWidth, WHEEL.BASE_SIZE);
  const dpr = window.devicePixelRatio || 1;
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
  const frag = document.createDocumentFragment();
  categories.forEach(name => {
    const li = document.createElement("li");
    li.className = "category_text";

    const btn = document.createElement("button");
    btn.className = "category_text_button";
    btn.textContent = name;
    btn.addEventListener("click", () => selectCategory(name));

    const del = document.createElement("button");
    del.className = "delete";
    del.setAttribute("aria-label", "Delete " + name);
    del.addEventListener("click", () => removeCategory(name));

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

  const savedUnique = localStorage.getItem("eclectic_unique_" + name);
  uniqueToggleEl.checked = savedUnique !== "false";

  pageCategoryEl.style.display = "none";
  pageRouletteEl.style.display = "block";
  nameInputEl.focus();

  updateArc();
  renderChoicesList();
  renderRoulettePage();
}

function removeCategory(name) {
  categories = categories.filter(c => c !== name);
  saveList("eclectic_categories", categories);
  localStorage.removeItem("eclectic_choices_" + name);
  localStorage.removeItem("eclectic_boards_" + name);
  localStorage.removeItem("eclectic_unique_" + name);
  renderCategories();
}

function addCategory() {
  const name = categoryTextEl.value.trim().substring(0, 100);
  if (!name) return;
  if (categories.indexOf(name) > -1) {
    showToast("A list with that name already exists.");
    return;
  }
  if (categories.length >= 50) {
    showToast("Maximum of 50 lists reached.");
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
  categories.forEach(name => {
    localStorage.removeItem("eclectic_choices_" + name);
    localStorage.removeItem("eclectic_boards_" + name);
    localStorage.removeItem("eclectic_unique_" + name);
  });
  categories = [];
  saveList("eclectic_categories", categories);
  renderCategories();
}

// --- Category events ---

categoryTogglerEl.addEventListener("click", () => {
  categoryInputEl.style.display = "block";
  categoryTogglerEl.style.display = "none";
  categoryTextEl.focus();
});

categoryCancelEl.addEventListener("click", () => {
  categoryTextEl.value = "";
  categoryInputEl.style.display = "none";
  categoryTogglerEl.style.display = "";
});

categoryAddBtn.addEventListener("click", addCategory);

categoryTextEl.addEventListener("keydown", e => {
  if (e.key === "Enter") addCategory();
});

categoryClearBtn.addEventListener("click", clearCategories);

// --- Canvas drawing ---

function drawRingSegments(targetCtx, cx, cy, outerR, innerR, segments, fillStyle) {
  const segArc = (Math.PI * 2) / segments;
  targetCtx.fillStyle = fillStyle;
  for (let i = 0; i < segments; i++) {
    const a1 = i * segArc;
    const a2 = a1 + segArc;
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

  const dpr = window.devicePixelRatio || 1;
  ringCanvas.width = cssSize * dpr;
  ringCanvas.height = cssSize * dpr;
  ringCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cx = cssSize / 2;
  const cy = cssSize / 2;
  const inRadius = WHEEL.INNER_RADIUS * scale;
  const midRadius = WHEEL.MID_RADIUS * scale;
  const centerRadius = WHEEL.CENTER_RADIUS * scale;

  ringCtx.strokeStyle = getThemeVar("--ring-stroke");
  ringCtx.lineWidth = 1;

  drawRingSegments(ringCtx, cx, cy, inRadius, midRadius, WHEEL.RING_SEGMENTS, getThemeVar("--ring-outer"));
  drawRingSegments(ringCtx, cx, cy, midRadius, centerRadius, WHEEL.RING_SEGMENTS, getThemeVar("--ring-mid"));
  drawRingSegments(ringCtx, cx, cy, centerRadius, 0, WHEEL.RING_SEGMENTS, getThemeVar("--ring-center"));

  ringCacheSize = cssSize;
  return ringCanvas;
}

function drawCanvas() {
  const wheelChoices = getWheelChoices();
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.width / dpr;
  const cssH = canvas.height / dpr;
  const cx = cssW / 2;
  const cy = cssH / 2;
  const scale = cssW / WHEEL.BASE_SIZE;

  const maxRadius = WHEEL.MAX_RADIUS * scale;
  const outRadius = WHEEL.OUTER_RADIUS * scale;
  const textRadius = WHEEL.TEXT_RADIUS * scale;
  const inRadius = WHEEL.INNER_RADIUS * scale;

  ctx.clearRect(0, 0, cssW, cssH);

  const cached = getRingCache(cssW, scale);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cached, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.restore();

  ctx.strokeStyle = getThemeVar("--segment-stroke");
  ctx.lineWidth = 1;
  ctx.font = "bold " + Math.round(WHEEL.FONT_SIZE * scale) + "px Inter, sans-serif";

  for (let i = 0; i < wheelChoices.length; i++) {
    const origIndex = choices.indexOf(wheelChoices[i]);
    const angle = currentAngle + i * arc;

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
    const label = String(origIndex + 1);
    ctx.fillText(label, -ctx.measureText(label).width / 2, 0);
    ctx.restore();
  }

  if (wheelChoices.length > 0) {
    const pw = WHEEL.POINTER_WIDTH * scale;
    const ph = WHEEL.POINTER_HEIGHT * scale;
    const pOver = WHEEL.POINTER_OVERSHOOT * scale;
    const pIn = WHEEL.POINTER_INSET * scale;
    const pTip = WHEEL.POINTER_TIP * scale;
    const pOff = WHEEL.POINTER_OFFSET_Y * scale;
    const ay = cy + pOff;

    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(139, 92, 246, 0.6)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(cx - pw, ay - (outRadius + pOver));
    ctx.lineTo(cx + pw, ay - (outRadius + pOver));
    ctx.lineTo(cx + pw, ay - (outRadius - pIn));
    ctx.lineTo(cx + ph, ay - (outRadius - pIn));
    ctx.lineTo(cx,      ay - (outRadius - pTip));
    ctx.lineTo(cx - ph, ay - (outRadius - pIn));
    ctx.lineTo(cx - pw, ay - (outRadius - pIn));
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
  const wheelChoices = getWheelChoices();
  const frag = document.createDocumentFragment();
  for (let i = 0; i < choices.length; i++) {
    const isDrawn = uniqueToggleEl.checked && boards.indexOf(choices[i]) > -1;
    const wrapper = document.createElement("div");
    wrapper.id = "choice_" + i;
    if (isDrawn) wrapper.classList.add("choice-drawn");

    const label = document.createElement("div");
    label.className = classForIndex(i);
    label.textContent = (i + 1) + ". " + choices[i];
    wrapper.appendChild(label);

    const removeBtn = document.createElement("button");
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
  const frag = document.createDocumentFragment();
  boards.forEach((name, i) => {
    const entry = document.createElement("div");
    entry.className = "board_entry";

    const num = document.createElement("div");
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
  const wheelChoices = getWheelChoices();
  const hasWheel = wheelChoices.length > 0;
  const hasChoices = choices.length > 0;

  canvas.style.display = hasWheel ? "block" : "none";
  actionPanelEl.className = hasChoices ? "displayed" : "hidden";
  spinHintEl.style.display = hasWheel ? "" : "none";

  const allDrawn = hasChoices && uniqueToggleEl.checked && wheelChoices.length === 0;
  fullBoardEl.className = allDrawn ? "displayed" : "hidden";
  choicesEmptyHintEl.style.display = hasChoices ? "none" : "";
  wheelEmptyHintEl.style.display = hasWheel ? "none" : "";

  uniqueHintEl.textContent = uniqueToggleEl.checked
    ? "Each choice can only be picked once. Drawn choices are removed from the wheel."
    : "Choices can repeat. The same option may be picked multiple times.";

  updateArc();
  if (hasWheel) setupCanvasSize();
  renderBoards();
}

// --- Easing ---

function easeOutQuint(t) {
  const t1 = 1 - t;
  return 1 - t1 * t1 * t1 * t1 * t1;
}

// --- Spin animation ---

function spinRoulette(dragDistance) {
  if (isSpinning) return;
  isSpinning = true;
  spinHintEl.style.display = "none";

  const minRotations = 3;
  const extraRotations = dragDistance / 2;
  spinTotalRotation = (minRotations + extraRotations) * Math.PI * 2;
  spinTotalRotation += Math.random() * Math.PI * 2;

  spinDuration = Math.min(6000, 3000 + dragDistance * 200);

  spinStartAngle = currentAngle;
  spinStartTime = performance.now();
  spinAnimId = requestAnimationFrame(animateSpin);
}

function animateSpin(timestamp) {
  const elapsed = timestamp - spinStartTime;
  const progress = Math.min(elapsed / spinDuration, 1);

  currentAngle = spinStartAngle + spinTotalRotation * easeOutQuint(progress);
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
  const wheelChoices = getWheelChoices();
  let pointerOffset = ((3 * Math.PI / 2) - currentAngle) % (Math.PI * 2);
  if (pointerOffset < 0) pointerOffset += Math.PI * 2;
  const index = Math.floor(pointerOffset / arc) % wheelChoices.length;

  const picked = wheelChoices[index];

  boards.push(picked);
  saveBoards();
  renderChoicesList();
  renderRoulettePage();

  // Highlight the picked choice in the sidebar
  const pickedOrigIndex = choices.indexOf(picked);
  const allLabels = choicesEl.querySelectorAll(".roulette_choice");
  for (let i = 0; i < allLabels.length; i++) {
    if (i === pickedOrigIndex) {
      allLabels[i].classList.add("selected_choice");
    } else if (!allLabels[i].closest(".choice-drawn")) {
      allLabels[i].style.opacity = "0.3";
      const removeBtn = allLabels[i].nextElementSibling;
      if (removeBtn) removeBtn.style.opacity = "0.3";
    }
  }
}

// --- Choice management ---

function addOption() {
  const val = nameInputEl.value.trim().substring(0, 100);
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

  const boardIdx = boards.indexOf(choices[index]);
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

    const wheelChoices = getWheelChoices();
    if (wheelChoices.length === 0) {
      if (uniqueToggleEl.checked && choices.length > 0) {
        fullBoardEl.className = "displayed";
      }
      return;
    }

    const startY = getY(e);
    let dragDist = 0;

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

let resizeTimer;
function resizeCanvas() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(setupCanvasSize, 100);
}

window.addEventListener("resize", resizeCanvas);

// --- Init ---

document.addEventListener("DOMContentLoaded", () => {
  const savedTheme = localStorage.getItem("eclectic_theme") || "light";
  applyTheme(savedTheme);
  themeToggleEl.addEventListener("click", toggleTheme);

  canvas.style.display = "none";
  spinHintEl.style.display = "none";
  renderCategories();

  nameInputEl.addEventListener("keydown", e => {
    if (e.key === "Enter") addOption();
  });

  headerEl.addEventListener("click", () => location.reload());

  resetBtnEl.addEventListener("click", resetRoulette);
  resetBoardBtnEl.addEventListener("click", resetBoard);
  addBtnEl.addEventListener("click", addOption);

  uniqueToggleEl.addEventListener("change", () => {
    if (selectedCategoryName) {
      localStorage.setItem("eclectic_unique_" + selectedCategoryName, uniqueToggleEl.checked);
    }
    updateArc();
    renderChoicesList();
    renderRoulettePage();
  });

  setupCanvasSize();
});
