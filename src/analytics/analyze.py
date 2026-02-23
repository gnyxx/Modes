import os
import sys
import sqlite3
import json
import random
from datetime import datetime, timedelta
from pathlib import Path

random.seed()  # different each run

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import matplotlib.dates as mdates
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False

if len(sys.argv) >= 2:
    db_path = Path(sys.argv[1]).resolve()
else:
    # Default for manual runs - must match Electron app.getPath("userData") + "Modes"
    # userData = %APPDATA%/<appname>; package.json name is "dashboard-app"
    app_data = Path(os.environ.get("APPDATA", "."))
    db_path = (app_data / "dashboard-app" / "Modes" / "usage.db").resolve()
OUT = Path(__file__).parent / "output"
OUT.mkdir(exist_ok=True)

# Dark theme colors
BG = "#0f172a"
FG = "#e2e8f0"
ACCENT = "#38bdf8"
ACCENT2 = "#818cf8"
GRID = "#334155"
MODES_COLORS = {"coding": "#38bdf8", "music": "#a78bfa", "entertainment": "#34d399", "usage": "#94a3b8"}

CHART_W, CHART_H = 8, 5  # Consistent dimensions


def format_duration(minutes):
    """Format minutes as 'X hr Y min Z sec' or 'X min Y sec' or 'X sec'."""
    if minutes is None or minutes < 0:
        return "0 sec"
    total_sec = round(minutes * 60)
    hours = total_sec // 3600
    mins = (total_sec % 3600) // 60
    secs = total_sec % 60
    parts = []
    if hours > 0:
        parts.append(f"{hours} hr")
    if mins > 0 or hours > 0:
        parts.append(f"{mins} min")
    if secs > 0 or (hours == 0 and mins == 0):
        parts.append(f"{secs} sec")
    return " ".join(parts)


def style_axes(ax):
    ax.set_facecolor(BG)
    ax.tick_params(colors=FG, labelsize=10)
    for spine in ax.spines.values():
        spine.set_color(GRID)
    ax.xaxis.label.set_color(FG)
    ax.yaxis.label.set_color(FG)
    ax.title.set_color(FG)
    ax.grid(True, alpha=0.25, color=GRID, linestyle="--")
    ax.set_axisbelow(True)

def make_figure(w=CHART_W, h=CHART_H):
    fig, ax = plt.subplots(figsize=(w, h), facecolor=BG)
    fig.subplots_adjust(left=0.12, right=0.96, top=0.88, bottom=0.14)
    return fig, ax

conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
cursor = conn.cursor()

# Mode totals
cursor.execute("""
SELECT mode, SUM(duration) / 60000.0 as minutes
FROM sessions
GROUP BY mode
""")
mode_data = [dict(row) for row in cursor.fetchall()]

# Daily totals for last 14 days
cursor.execute("""
SELECT date(start_time / 1000, 'unixepoch', 'localtime') as day, 
       SUM(duration) / 60000.0 as minutes
FROM sessions
WHERE start_time >= ?
GROUP BY day
ORDER BY day
""", [(datetime.now() - timedelta(days=14)).timestamp() * 1000])
daily_data = cursor.fetchall()

# Weekday distribution
cursor.execute("""
SELECT strftime('%w', start_time / 1000, 'unixepoch', 'localtime') as dow,
       SUM(duration) / 60000.0 as minutes
FROM sessions
GROUP BY dow
ORDER BY dow
""")
weekday_data = cursor.fetchall()
WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
weekday_minutes = [0] * 7
for row in weekday_data:
    idx = int(row[0])
    weekday_minutes[idx] = row[1]

# Session stats
cursor.execute("""
SELECT mode, COUNT(*) as count, AVG(duration) / 60000.0 as avg_min
FROM sessions
GROUP BY mode
""")
session_stats = {row[0]: {"count": row[1], "avg_min": round(row[2], 1)} for row in cursor.fetchall()}

conn.close()

# Build insights - multiple phrasings per type, shuffled for variety
TOP_MODE_PHRASES = [
    ("Top mode", "You spend most of your time in **{mode}** mode — {pct:.0f}% of your total usage ({dur})."),
    ("Your favorite", "**{mode}** dominates at {pct:.0f}% — that's {dur} of your tracked time."),
    ("Lead mode", "**{mode}** is in the lead with {pct:.0f}% of usage ({dur})."),
]
DEEP_FOCUS_PHRASES = [
    ("Deep focus", "Your **{mode}** sessions average {dur} — great for sustained focus. You've had {count} sessions."),
    ("Flow state", "**{mode}** sessions run ~{dur} on average ({count} sessions) — nice focus depth."),
    ("Sustained work", "You stay in **{mode}** for {dur} on average. {count} sessions so far."),
]
FREQUENT_SESSIONS_PHRASES = [
    ("Frequent sessions", "You switch into **{mode}** often ({count} sessions). Consider batching to reduce context switching."),
    ("Quick switches", "**{mode}** gets hit {count} times — you might benefit from batching similar tasks."),
    ("Busy mode", "{count} sessions in **{mode}** — lots of context switching."),
]
BUSIEST_DAY_PHRASES = [
    ("Busiest day", "**{day}** is your most active day, with {dur} across all modes."),
    ("Peak day", "**{day}** wins — {dur} of usage that day."),
    ("Top weekday", "Most activity lands on **{day}** ({dur})."),
]
USAGE_UP_PHRASES = [
    ("Usage up", "Your usage increased **{change:.0f}%** this week vs last — you're getting more done."),
    ("Ramping up", "**+{change:.0f}%** more usage this week. Momentum building."),
    ("Growth", "Usage is up **{change:.0f}%** compared to last week."),
]
USAGE_DOWN_PHRASES = [
    ("Lighter week", "Usage is down **{change:.0f}%** this week. Consider whether you want to ramp up focus time."),
    ("Quieter week", "**{change:.0f}%** less usage than last week."),
    ("Dialed back", "This week saw {change:.0f}% less time tracked vs last."),
]
TOTAL_PHRASES = [
    ("Total time", "You've tracked **{dur}** across all modes. Keep building those habits."),
    ("All modes", "Total tracked: **{dur}**. Every bit counts."),
    ("Summary", "**{dur}** in total across your modes."),
]
NO_DATA_PHRASES = [
    ("No data yet", "Start using modes to see your usage analytics here. Click Coding, Music, or Entertainment to begin tracking."),
    ("Get started", "Click a mode on the dashboard to start tracking. Your insights will appear here."),
]

insights = []
if not mode_data:
    t, txt = random.choice(NO_DATA_PHRASES)
    insights.append({"type": "info", "title": t, "text": txt})
else:
    modes = [d["mode"] for d in mode_data]
    minutes = [d["minutes"] for d in mode_data]
    total_min = sum(minutes)
    top_mode = modes[minutes.index(max(minutes))]
    top_pct = round(100 * max(minutes) / total_min, 0)
    top_dur = format_duration(max(minutes))

    t, txt = random.choice(TOP_MODE_PHRASES)
    insights.append({"type": "highlight", "title": t, "text": txt.format(mode=top_mode, pct=top_pct, dur=top_dur)})

    if session_stats:
        for mode, stats in session_stats.items():
            avg = stats["avg_min"]
            count = stats["count"]
            dur = format_duration(avg)
            if avg > 30:
                t, txt = random.choice(DEEP_FOCUS_PHRASES)
                insights.append({"type": "tip", "title": t, "text": txt.format(mode=mode, dur=dur, count=count)})
            elif count >= 5:
                t, txt = random.choice(FREQUENT_SESSIONS_PHRASES)
                insights.append({"type": "tip", "title": t, "text": txt.format(mode=mode, count=count)})

    if any(weekday_minutes):
        busiest_idx = weekday_minutes.index(max(weekday_minutes))
        busiest_day = WEEKDAYS[busiest_idx]
        dur = format_duration(max(weekday_minutes))
        t, txt = random.choice(BUSIEST_DAY_PHRASES)
        insights.append({"type": "insight", "title": t, "text": txt.format(day=busiest_day, dur=dur)})

    if len(daily_data) >= 7:
        recent = sum(m for _, m in daily_data[-7:])
        older = sum(m for _, m in daily_data[:-7][-7:]) if len(daily_data) >= 14 else 0
        if older > 0:
            change = ((recent - older) / older) * 100
            if change > 15:
                t, txt = random.choice(USAGE_UP_PHRASES)
                insights.append({"type": "positive", "title": t, "text": txt.format(change=change)})
            elif change < -15:
                t, txt = random.choice(USAGE_DOWN_PHRASES)
                insights.append({"type": "tip", "title": t, "text": txt.format(change=abs(change))})

    t, txt = random.choice(TOTAL_PHRASES)
    insights.append({"type": "summary", "title": t, "text": txt.format(dur=format_duration(total_min))})

    random.shuffle(insights)

total_sessions = sum(s["count"] for s in session_stats.values()) if session_stats else 0
with open(OUT / "insights.json", "w") as f:
    json.dump({
        "insights": insights,
        "mode_data": mode_data,
        "weekday_minutes": weekday_minutes,
        "total_sessions": total_sessions,
    }, f, indent=2)

if not HAS_MATPLOTLIB:
    for name in ("usage_bar.png", "usage_pie.png", "usage_trend.png", "usage_weekday.png"):
        try:
            (OUT / name).unlink()
        except FileNotFoundError:
            pass
    sys.exit(0)

# When no mode_data: generate empty placeholder charts so all 4 always show
if not mode_data:
    plt.style.use("dark_background")
    plt.rcParams["font.size"] = 10
    for name in ("usage_bar", "usage_pie", "usage_trend", "usage_weekday"):
        fig, ax = make_figure(8, 4.5)
        ax.text(0.5, 0.5, "No usage data yet", ha="center", va="center", color=FG, fontsize=14)
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis("off")
        plt.savefig(OUT / f"{name}.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
        plt.close()
    sys.exit(0)

modes = [d["mode"] for d in mode_data]
minutes = [d["minutes"] for d in mode_data]
colors = [MODES_COLORS.get(m, ACCENT) for m in modes]

# 1. Bar chart
plt.style.use("dark_background")
plt.rcParams["font.size"] = 10
fig, ax = make_figure(8, 4.5)
x_pos = range(len(modes))
bars = ax.bar(x_pos, minutes, width=0.6, color=colors, edgecolor=GRID, linewidth=1)
ax.set_xticks(x_pos)
ax.set_xticklabels([m.capitalize() for m in modes])
ax.set_ylabel("Minutes", color=FG, fontsize=11)
ax.set_ylim(bottom=0)
ax.set_title("Time per mode", fontsize=13, fontweight="bold", pad=8)
style_axes(ax)
for bar in bars:
    h = bar.get_height()
    if h > 0:
        ax.annotate(format_duration(h), xy=(bar.get_x() + bar.get_width() / 2, h),
                    ha="center", va="bottom", color=FG, fontsize=9)
plt.savefig(OUT / "usage_bar.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
plt.close()

# 2. Pie chart - all modes, larger explode on small slices to prevent clustering
fig, ax = plt.subplots(figsize=(6, 5), facecolor=BG)
fig.subplots_adjust(left=0.05, right=0.95, top=0.85, bottom=0.05)
total_min_pie = sum(minutes)
pcts = [100 * m / total_min_pie for m in minutes] if total_min_pie > 0 else [0] * len(minutes)
explode = [0.12 if p < 10 else 0.03 for p in pcts]  # push small slices out
wedges, texts = ax.pie(
    minutes,
    labels=None,
    autopct=None,
    colors=colors,
    explode=explode,
    startangle=90,
    wedgeprops=dict(width=0.55, edgecolor=BG, linewidth=2),
    textprops={"color": FG, "fontsize": 10},
)
legend_labels = [f"{m.capitalize()} ({100 * mn / total_min_pie:.0f}%)" for m, mn in zip(modes, minutes)]
ax.legend(wedges, legend_labels, loc="center left", bbox_to_anchor=(1, 0.5),
          frameon=False, labelcolor=FG, fontsize=10)
ax.set_title("Mode distribution", fontsize=13, fontweight="bold", pad=8)
plt.savefig(OUT / "usage_pie.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
plt.close()

# 3. Daily usage - line + area (same size as chart 1)
if daily_data:
    days = [row[0] for row in daily_data]
    day_minutes = [row[1] for row in daily_data]
    x = [datetime.strptime(d, "%Y-%m-%d") for d in days]
    fig, ax = make_figure(8, 4.5)
    ax.fill_between(x, day_minutes, alpha=0.25, color=ACCENT)
    ax.plot(x, day_minutes, color=ACCENT, linewidth=2, marker="o", markersize=4)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%m/%d"))
    ax.xaxis.set_major_locator(mdates.DayLocator(interval=max(1, len(x) // 7)))
    ax.set_ylim(bottom=0)
    ax.set_ylabel("Minutes", color=FG, fontsize=10)
    ax.set_title("Daily usage (last 14 days)", fontsize=13, fontweight="bold", pad=8)
    plt.xticks(rotation=25)
    style_axes(ax)
    plt.savefig(OUT / "usage_trend.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
    plt.close()
else:
    fig, ax = make_figure(8, 4.5)
    ax.text(0.5, 0.5, "No daily data yet", ha="center", va="center", color=FG, fontsize=14)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    plt.savefig(OUT / "usage_trend.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
    plt.close()

# 4. Weekday - vertical bar (same size as chart 1)
if any(weekday_minutes):
    fig, ax = make_figure(8, 4.5)
    bar_colors = [ACCENT2 if m > 0 else GRID for m in weekday_minutes]
    bars = ax.bar(WEEKDAYS, weekday_minutes, width=0.6, color=bar_colors, edgecolor=GRID, linewidth=1)
    ax.set_ylim(bottom=0)
    ax.set_ylabel("Minutes", color=FG, fontsize=10)
    ax.set_title("Usage by day of week", fontsize=13, fontweight="bold", pad=8)
    style_axes(ax)
    for bar in bars:
        h = bar.get_height()
        if h > 0:
            ax.annotate(format_duration(h), xy=(bar.get_x() + bar.get_width() / 2, h),
                        ha="center", va="bottom", color=FG, fontsize=9)
    plt.savefig(OUT / "usage_weekday.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
    plt.close()
else:
    fig, ax = make_figure(8, 4.5)
    ax.text(0.5, 0.5, "No weekday data yet", ha="center", va="center", color=FG, fontsize=14)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    plt.savefig(OUT / "usage_weekday.png", facecolor=BG, edgecolor="none", bbox_inches="tight", dpi=150)
    plt.close()
