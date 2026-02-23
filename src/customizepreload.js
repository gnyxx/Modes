const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("customizeAPI", {
  getModesConfig: () => ipcRenderer.invoke("get-modes-config"),
  saveModesConfig: (config) => ipcRenderer.invoke("save-modes-config", config),
  deleteUsageData: () => ipcRenderer.invoke("delete-usage-data"),
  getDbPath: () => ipcRenderer.invoke("get-db-path"),
});
