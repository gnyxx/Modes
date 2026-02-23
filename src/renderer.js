let modesConfig = { modes: [] };

async function loadAndRenderModes() {
  try {
    modesConfig = await window.electron.getModesConfig();
    renderModeButtons();
  } catch (e) {
    console.error("Failed to load modes:", e);
  }
}

function renderModeButtons() {
  const container = document.getElementById("mode-buttons");
  if (!container) return;
  container.innerHTML = "";
  for (const m of modesConfig.modes) {
    const btn = document.createElement("button");
    btn.dataset.mode = m.id;
    btn.textContent = `${m.icon || "•"} ${m.displayName || m.id}`;
    btn.addEventListener("click", () => {
      window.electron.send("start-mode", m.id);
    });
    container.appendChild(btn);
  }
}

document.getElementById("customize-btn")?.addEventListener("click", () => {
  window.electron.send("open-customize");
});

window.electron.onRefreshModes(() => loadAndRenderModes());

document.getElementById("end-session")?.addEventListener("click", () => {
  window.electron.send("end-session");
});

loadAndRenderModes();
