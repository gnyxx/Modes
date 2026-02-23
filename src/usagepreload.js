const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("usageAPI", {
  getInsights: () => ipcRenderer.invoke("get-usage-insights"),
});
