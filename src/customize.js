let modesConfig = { modes: [] };

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function parseActionsInput(val, isUsage) {
  if (isUsage) return [{ type: "usage" }];
  if (!val || !val.trim()) return [];
  const parts = val.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.map((p) => {
    if (/^https?:\/\//i.test(p)) return { type: "url", value: p };
    return { type: "exe", value: p };
  });
}

function renderModesEditor() {
  const container = document.getElementById("modes-editor");
  if (!container) return;
  container.innerHTML = "";
  for (const m of modesConfig.modes) {
    const card = document.createElement("div");
    card.className = "mode-editor-card";
    const isUsage = m.actions?.some((a) => a.type === "usage");
    const actionsStr = isUsage
      ? "(Usage Analytics)"
      : (m.actions || [])
          .map((a) => {
            if (a.type === "url") return a.value;
            if (a.type === "exe") return a.value;
            return "";
          })
          .filter(Boolean)
          .join(", ") || "(none)";

    card.innerHTML = `
      <div class="mode-editor-header">
        <input type="text" class="mode-icon-input" data-id="${escapeHtml(m.id)}" value="${escapeHtml(m.icon || "•")}" placeholder="Icon" maxlength="4" title="Emoji or character" />
        <input type="text" class="mode-name-input" data-id="${escapeHtml(m.id)}" value="${escapeHtml(m.displayName || m.id)}" placeholder="Mode name" />
      </div>
      <div class="mode-editor-actions">
        <label>Opens:</label>
        <input type="text" class="mode-actions-input" data-id="${escapeHtml(m.id)}" value="${escapeHtml(actionsStr)}" placeholder="URLs or app names, comma-separated" ${isUsage ? "readonly" : ""} title="${isUsage ? "Usage mode opens the analytics window" : ""}" />
      </div>
    `;
    container.appendChild(card);
  }
}

function collectEditedConfig() {
  const modes = modesConfig.modes.map((m) => {
    const nameEl = document.querySelector(`.mode-name-input[data-id="${m.id}"]`);
    const iconEl = document.querySelector(`.mode-icon-input[data-id="${m.id}"]`);
    const actionsEl = document.querySelector(`.mode-actions-input[data-id="${m.id}"]`);
    const displayName = nameEl ? nameEl.value.trim() || m.displayName || m.id : m.displayName || m.id;
    const icon = iconEl ? (iconEl.value.trim() || m.icon || "•") : (m.icon || "•");
    const isUsage = m.actions?.some((a) => a.type === "usage");
    const actionsStr = actionsEl ? actionsEl.value.trim() : "";
    const actions = parseActionsInput(actionsStr, isUsage);
    return { id: m.id, displayName, icon, actions };
  });
  return { modes };
}

async function init() {
  try {
    modesConfig = await window.customizeAPI.getModesConfig();
    renderModesEditor();
    const pathEl = document.getElementById("db-path-info");
    if (pathEl) {
      const p = await window.customizeAPI.getDbPath?.() || "";
      pathEl.textContent = p ? `Data: ${p}` : "";
      pathEl.title = p;
    }
  } catch (e) {
    console.error("Failed to load modes:", e);
  }
}

document.getElementById("save-customize")?.addEventListener("click", async () => {
  const config = collectEditedConfig();
  try {
    await window.customizeAPI.saveModesConfig(config);
    window.close();
  } catch (e) {
    console.error("Failed to save:", e);
  }
});

document.getElementById("delete-data-btn")?.addEventListener("click", async () => {
  if (!confirm("Delete all usage data? This cannot be undone.")) return;
  try {
    await window.customizeAPI.deleteUsageData();
    alert("Usage data has been deleted.");
  } catch (e) {
    console.error("Failed to delete:", e);
  }
});

init();
