const MAX_HISTORY = 10;

// ---------------- Elements ----------------
const eyedropperBtn = document.getElementById("eyedropperBtn");
const statusMsg = document.getElementById("statusMsg");
const brandSwatch = document.getElementById("brandSwatch");
const previewSwatch = document.getElementById("previewSwatch");
const hexValue = document.getElementById("hexValue");
const rgbValue = document.getElementById("rgbValue");
const hslValue = document.getElementById("hslValue");
const historyGrid = document.getElementById("historyGrid");
const historyCount = document.getElementById("historyCount");
const exportBtn = document.getElementById("exportBtn");
const clearBtn = document.getElementById("clearBtn");
const toast = document.getElementById("toast");

let currentColor = null; // { hex, rgb, hsl }
let history = [];

// ---------------- Color conversions ----------------
function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const bigint = parseInt(clean, 16);
  return {
    r: (bigint >> 16) & 255,
    g: (bigint >> 8) & 255,
    b: bigint & 255,
  };
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h,
    s,
    l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function buildColorData(hex) {
  const cleanHex = hex.toUpperCase();
  const { r, g, b } = hexToRgb(cleanHex);
  const { h, s, l } = rgbToHsl(r, g, b);
  return {
    hex: cleanHex,
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${h}, ${s}%, ${l}%)`,
    time: new Date().toISOString(),
  };
}

// ---------------- UI update ----------------
function updateCurrentColorUI(color) {
  currentColor = color;
  previewSwatch.style.backgroundColor = color.hex;
  brandSwatch.style.background = color.hex;
  hexValue.textContent = color.hex;
  rgbValue.textContent = color.rgb;
  hslValue.textContent = color.hsl;
}

function renderHistory() {
  historyCount.textContent = `${history.length} / ${MAX_HISTORY}`;

  if (!history.length) {
    historyGrid.innerHTML = `<div class="history-empty">No colors picked yet</div>`;
    return;
  }

  historyGrid.innerHTML = "";
  for (const color of history) {
    const swatch = document.createElement("div");
    swatch.className = "history-swatch";
    swatch.style.backgroundColor = color.hex;
    swatch.title = `${color.hex} · ${color.rgb} · ${color.hsl}\nClick to copy HEX`;
    swatch.addEventListener("click", () => {
      writeClipboard(color.hex);
      updateCurrentColorUI(color);
      showToast(`Copied ${color.hex}`);
    });
    historyGrid.appendChild(swatch);
  }
}

// ---------------- Storage ----------------
async function loadHistory() {
  const { colorHistory = [] } = await chrome.storage.local.get("colorHistory");
  history = colorHistory;
  renderHistory();
  if (history.length) updateCurrentColorUI(history[0]);
}

async function saveHistory() {
  await chrome.storage.local.set({ colorHistory: history });
}

async function addToHistory(color) {
  // de-dupe: drop older entry with same hex, then push to front
  history = history.filter((c) => c.hex !== color.hex);
  history.unshift(color);
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  await saveHistory();
  renderHistory();
}

// ---------------- Clipboard ----------------
async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch (e2) {
      return false;
    }
  }
}

// ---------------- Eyedropper ----------------
async function pickColor() {
  if (!("EyeDropper" in window)) {
    statusMsg.textContent = "EyeDropper isn't supported in this browser (needs Chrome/Edge 95+).";
    statusMsg.classList.add("error");
    return;
  }

  statusMsg.classList.remove("error");
  statusMsg.textContent = "Click anywhere on the page to sample a color…";
  eyedropperBtn.disabled = true;

  try {
    const eyeDropper = new EyeDropper();
    const result = await eyeDropper.open();
    const color = buildColorData(result.sRGBHex);

    updateCurrentColorUI(color);
    await addToHistory(color);

    // Copy all three formats together so HEX, RGB, and HSL are all on the clipboard at once
    const combined = `HEX: ${color.hex}\nRGB: ${color.rgb}\nHSL: ${color.hsl}`;
    const copied = await writeClipboard(combined);

    statusMsg.textContent = copied
      ? "Copied HEX, RGB & HSL to clipboard."
      : "Picked, but clipboard copy was blocked — use a Copy button below.";
    showToast(`Picked ${color.hex}`);
  } catch (e) {
    // AbortError happens if the user presses Escape — not a real error
    if (e.name !== "AbortError") {
      statusMsg.textContent = "Couldn't sample a color. Try again.";
      statusMsg.classList.add("error");
    } else {
      statusMsg.textContent = "";
    }
  } finally {
    eyedropperBtn.disabled = false;
  }
}

eyedropperBtn.addEventListener("click", pickColor);

// ---------------- Individual format copy buttons ----------------
document.querySelectorAll(".copy-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!currentColor) return;
    const format = btn.dataset.format;
    writeClipboard(currentColor[format]);
    showToast(`Copied ${format.toUpperCase()}`);
  });
});

// ---------------- Export / Clear ----------------
exportBtn.addEventListener("click", () => {
  if (!history.length) {
    showToast("No colors to export yet");
    return;
  }

  const blob = new Blob([JSON.stringify(history, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `color-history-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);

  showToast("Exported colors.json");
});

clearBtn.addEventListener("click", async () => {
  if (!history.length) return;
  history = [];
  await saveHistory();
  renderHistory();
  showToast("History cleared");
});

// ---------------- Toast ----------------
let toastTimer = null;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1600);
}

// ---------------- Init ----------------
loadHistory();
