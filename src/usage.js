(function () {
  const ts = Date.now();
  const base = "analytics/output";
  const chartIds = ["bar", "pie", "trend", "weekday"];
  const chartFiles = ["usage_bar", "usage_pie", "usage_trend", "usage_weekday"];

  function formatDuration(minutes) {
    if (minutes == null || isNaN(minutes) || minutes < 0) return "0 sec";
    const totalSec = Math.round(minutes * 60);
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const parts = [];
    if (hours > 0) parts.push(hours + " hr");
    if (mins > 0 || hours > 0) parts.push(mins + " min");
    if (secs > 0 || (hours === 0 && mins === 0)) parts.push(secs + " sec");
    return parts.join(" ");
  }

  chartIds.forEach((id, i) => {
    const img = document.getElementById(id);
    if (!img) return;
    img.onerror = function () {
      const card = img.closest(".chart-card");
      if (card) card.style.display = "none";
    };
    img.src = `${base}/${chartFiles[i]}.png?${ts}`;
  });

  async function loadInsights() {
    const insightsEl = document.getElementById("insights");
    const statsEl = document.getElementById("stats-row");

    if (!window.usageAPI || typeof window.usageAPI.getInsights !== "function") {
      insightsEl.innerHTML = "<p class='empty-state'>Loading insights…</p>";
      return;
    }

    const data = await window.usageAPI.getInsights();

    if (data.mode_data && data.mode_data.length > 0) {
      const totalMin = data.mode_data.reduce((s, m) => s + m.minutes, 0);
      const topMode = data.mode_data.reduce(
        (a, b) => (a.minutes > b.minutes ? a : b),
        data.mode_data[0]
      );
      const totalSessions = data.total_sessions ?? 0;
      statsEl.innerHTML =
        '<div class="stat-card"><div class="value">' +
        formatDuration(totalMin) +
        '</div><div class="label">Total time</div></div>' +
        '<div class="stat-card"><div class="value">' +
        totalSessions +
        '</div><div class="label">Sessions</div></div>' +
        '<div class="stat-card"><div class="value">' +
        (topMode ? topMode.mode.charAt(0).toUpperCase() + topMode.mode.slice(1) : "—") +
        '</div><div class="label">Top mode</div></div>';
    } else {
      statsEl.innerHTML =
        '<div class="stat-card"><div class="value">0 sec</div><div class="label">Total time</div></div>';
    }

    const insights = data.insights || [];
    if (insights.length === 0) {
      insightsEl.innerHTML =
        '<div class="insight-card" data-type="info">' +
        '<div class="insight-head"><span class="title">Get started</span><span class="insight-type">Info</span></div>' +
        '<p class="text">Start using modes to see personalized AI insights here. ' +
        'Click <strong>Coding</strong>, <strong>Music</strong>, or <strong>Entertainment</strong> on the dashboard.</p></div>';
    } else {
      const typeLabel = function (t) {
        return (t && t.charAt(0).toUpperCase() + t.slice(1)) || "Info";
      };
      insightsEl.innerHTML = insights
        .map(function (i) {
          const type = i.type || "info";
          const title = i.title || "";
          const text = (i.text || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
          return (
            '<div class="insight-card" data-type="' +
            type +
            '">' +
            '<div class="insight-head"><span class="title">' +
            title +
            '</span><span class="insight-type">' +
            typeLabel(type) +
            '</span></div><p class="text">' +
            text +
            "</p></div>"
          );
        })
        .join("");
    }
  }

  loadInsights();
})();
