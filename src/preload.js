const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_CHANNELS = ["start-mode", "end-session", "open-customize"];

contextBridge.exposeInMainWorld("electron", {
  send: (channel, data) => {
    if (ALLOWED_CHANNELS.includes(channel)) {
      ipcRenderer.send(channel, data);
    }
  },
  getModesConfig: () => ipcRenderer.invoke("get-modes-config"),
  onRefreshModes: (cb) => ipcRenderer.on("refresh-modes", () => cb()),
});
