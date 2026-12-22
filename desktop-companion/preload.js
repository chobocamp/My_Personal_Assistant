const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("companion", {
  openChat: () => ipcRenderer.send("open-chat"),
  movePet: (deltaX, deltaY) => ipcRenderer.send("move-pet", deltaX, deltaY),
  quit: () => ipcRenderer.send("quit-app"),
  onState: callback => ipcRenderer.on("buddy-state", (_event, state) => callback(state))
});
