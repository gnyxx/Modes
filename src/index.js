if (require("electron-squirrel-startup")) process.exit(0);

const {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  Tray,
  Menu,
  powerMonitor,
  shell,
  nativeImage,
} = require("electron");
const { spawn, exec } = require("child_process");
const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3");

let win;
let tray;
let usageWin;
let customizeWin;

// ---- SESSION STATE ----
let currentMode = null;
let sessionStart = null;

// ---- DATABASE ----
// Shared path so dev (npm start) and packaged (login) app use the same DB
let db;
let dbPath;

const DEFAULT_MODES = [
  { id: "coding", displayName: "Coding", icon: "💻", actions: [{ type: "exe", value: "cursor" }, { type: "url", value: "https://open.spotify.com" }] },
  { id: "music", displayName: "Music", icon: "🎵", actions: [{ type: "url", value: "https://open.spotify.com" }] },
  { id: "entertainment", displayName: "Entertainment", icon: "🎬", actions: [{ type: "url", value: "https://www.youtube.com" }] },
  { id: "usage", displayName: "Usage", icon: "📊", actions: [{ type: "usage" }] },
];

let modesConfig = null;
const CONFIG_FILENAME = "modes-config.json";

function getBaseDir() {
  return __dirname.includes("app.asar")
    ? __dirname.replace("app.asar", "app.asar.unpacked")
    : __dirname;
}

function getConfigPath() {
  return path.join(path.dirname(dbPath || path.join(app.getPath("userData"), "Modes", "usage.db")), CONFIG_FILENAME);
}

function loadModesConfig() {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.modes) && parsed.modes.length > 0) {
        modesConfig = parsed;
        return modesConfig;
      }
    }
  } catch (e) {
    console.error("Failed to load modes config:", e);
  }
  modesConfig = { modes: DEFAULT_MODES.map((m) => ({ ...m })) };
  return modesConfig;
}

function saveModesConfig(config) {
  try {
    const configPath = getConfigPath();
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    modesConfig = config;
  } catch (e) {
    console.error("Failed to save modes config:", e);
  }
}

function runAnalyze(onClose) {
  if (!dbPath) {
    onClose?.();
    return;
  }
  const pythonScript = path.join(getBaseDir(), "analytics", "analyze.py");
  const pyCmd = process.platform === "win32" ? "python" : "python3";
  const py = spawn(pyCmd, [pythonScript, dbPath], { stdio: "ignore", windowsHide: true });
  py.on("close", () => {
    if (usageWin && !usageWin.isDestroyed()) usageWin.reload();
    onClose?.();
  });
}

function isSafeExe(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const unsafe = /[;&|`$()<>\\\n\r]|\.\./;
  return !unsafe.test(value);
}

function runModeActions(actions) {
  if (!Array.isArray(actions)) return;
  for (const a of actions) {
    if (a.type === "url" && a.value) {
      shell.openExternal(a.value).catch(() => {});
    } else if (a.type === "exe" && a.value && isSafeExe(a.value)) {
      exec(a.value, () => {});
    }
  }
}

// ---- MAIN WINDOW ----
function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.workArea;
  const dockHeight = 110;

  win = new BrowserWindow({
    width,
    height: dockHeight,
    x,
    y: y + height - dockHeight,
    show: false,
    frame: false,
    resizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: "#00000000",
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  });

  win.loadFile(path.join(__dirname, "index.html"));
  win.on("minimize", (e) => e.preventDefault());
}

// ---- USAGE WINDOW ----
function openUsageWindow() {
  if (usageWin) {
    usageWin.focus();
    return;
  }

  usageWin = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "usagepreload.js"),
      backgroundThrottling: true,
    },
  });

  usageWin.once("ready-to-show", () => usageWin.maximize());
  usageWin.loadFile(path.join(__dirname, "usage.html"));
  usageWin.on("closed", () => (usageWin = null));
}

// ---- CUSTOMIZE WINDOW ----
function openCustomizeWindow() {
  if (customizeWin && !customizeWin.isDestroyed()) {
    customizeWin.focus();
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  customizeWin = new BrowserWindow({
    width: 440,
    height: 520,
    x: workArea.x + Math.round((workArea.width - 440) / 2),
    y: workArea.y + Math.round((workArea.height - 520) / 2),
    resizable: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "customizepreload.js"),
      backgroundThrottling: true,
    },
  });
  customizeWin.loadFile(path.join(__dirname, "customize.html"));
  customizeWin.on("closed", () => (customizeWin = null));
}

// ---- TRAY ----
const TRAY_ICON_FALLBACK = nativeImage.createFromDataURL(
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAABEUlEQVQ4T6WTsQ3CMBCFX0YiYAJYgBUYgRFYgRXYgJQNYAVGYANGYANGYANGIAMi3yM7ji8B5Mip/nd/7+4O/ifJ+wFsgD1wBFbADtgA18z8fgWQ5AOwBw7AFliXpL33fgBsgRWwzMyvkgR4A66BZ2BZkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmvkgR4B66AZ2BRkl7l9wBsgDWwLMmv8gvP8v0DJrNmRgAAAABJRU5ErkJggg=="
);

function createTray() {
  const iconPath = path.join(__dirname, "icon.png");
  const icon = fs.existsSync(iconPath) ? iconPath : TRAY_ICON_FALLBACK;
  tray = new Tray(icon);

  const contextMenu = Menu.buildFromTemplate([
    { label: "Show Dashboard", click: () => win?.showInactive() },
    {
      label: "Hide Dashboard",
      click: () => {
        endSession();
        win?.hide();
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        endSession();
        app.quit();
      },
    },
  ]);

  tray.setToolTip("Modes Dashboard");
  tray.setContextMenu(contextMenu);
}

// ---- SESSION HANDLING ----
function startSession(mode) {
  currentMode = mode;
  sessionStart = Date.now();
}

function endSession() {
  if (!currentMode || !sessionStart) return;

  const endTime = Date.now();
  const duration = endTime - sessionStart;

  db.run(
    `INSERT INTO sessions (mode, start_time, end_time, duration)
     VALUES (?, ?, ?, ?)`,
    [currentMode, sessionStart, endTime, duration]
  );

  currentMode = null;
  sessionStart = null;
}

// ---- MODE ACTIONS ----
ipcMain.on("end-session", () => {
  endSession();
});

ipcMain.on("start-mode", (_, modeId) => {
  if (typeof modeId !== "string") return;
  const config = modesConfig || loadModesConfig();
  const mode = config.modes.find((m) => m.id === modeId);
  if (!mode) return;

  const hasUsageAction = mode.actions?.some((a) => a.type === "usage");

  if (hasUsageAction || modeId === "usage") {
    openUsageWindow();
    runAnalyze();
    return;
  }

  if (currentMode) endSession();
  startSession(modeId);
  runModeActions(mode.actions);
});

// ---- APP LIFECYCLE ----
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}
app.on("second-instance", () => {
  if (win && !win.isDestroyed()) win.showInactive();
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

app.whenReady().then(() => {
  const dbDir = path.join(app.getPath("userData"), "Modes");
  fs.mkdirSync(dbDir, { recursive: true });
  dbPath = path.resolve(path.join(dbDir, "usage.db"));
  db = new sqlite3.Database(dbPath);
  db.run("PRAGMA journal_mode=WAL");
  db.run("PRAGMA synchronous=NORMAL");
  db.run("PRAGMA cache_size=-2000");
  db.run("PRAGMA temp_store=MEMORY");
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      duration INTEGER NOT NULL
    )
  `);

  loadModesConfig();

  ipcMain.handle("get-modes-config", () => loadModesConfig());
  ipcMain.handle("save-modes-config", (_, config) => {
    if (config && Array.isArray(config.modes)) {
      saveModesConfig(config);
      if (win && !win.isDestroyed()) win.webContents.send("refresh-modes");
      return true;
    }
    return false;
  });
  ipcMain.on("open-customize", openCustomizeWindow);

  ipcMain.handle("delete-usage-data", () => {
    return new Promise((resolve) => {
      db.run("DELETE FROM sessions", (err) => {
        if (err) {
          resolve(false);
          return;
        }
        runAnalyze(() => resolve(true));
      });
    });
  });

  app.setLoginItemSettings({
    openAtLogin: true,
    path: process.execPath,
    args: [path.resolve(__dirname, ".")],
  });

  createWindow();
  createTray();

  powerMonitor.on("suspend", endSession);

  ipcMain.handle("get-db-path", () => dbPath || "");

  ipcMain.handle("get-usage-insights", async () => {
    const insightsPath = path.join(getBaseDir(), "analytics", "output", "insights.json");
    try {
      const data = fs.readFileSync(insightsPath, "utf8");
      return JSON.parse(data);
    } catch {
      return { insights: [], mode_data: [], weekday_minutes: [] };
    }
  });

  setTimeout(() => {
    if (win && !win.isDestroyed()) win.showInactive();
  }, 600);
});

