const { app, BrowserWindow, ipcMain, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

let petWindow;
let chatWindow;
let isQuitting = false;
const urlFile = path.join(__dirname, "assistant-url.txt");

function assistantUrl() {
  try {
    const value = fs.readFileSync(urlFile, "utf8").split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith("#")) || "";
    const url = new URL(value);
    if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return url.href;
  } catch (_) {}
  return "";
}

function makePet() {
  petWindow = new BrowserWindow({
    width: 150, height: 172, useContentSize: true,
    frame: false, transparent: true, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, hasShadow: false,
    backgroundColor: "#00000000",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  petWindow.setAlwaysOnTop(true, "screen-saver");
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWindow.loadFile(path.join(__dirname, "pet.html"));
}

function makeChat() {
  if (chatWindow && !chatWindow.isDestroyed()) { chatWindow.show(); chatWindow.focus(); return; }
  const target = assistantUrl();
  chatWindow = new BrowserWindow({
    width: 460, height: 760, minWidth: 360, minHeight: 520,
    title: "오늘, 비서", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  let poll;
  chatWindow.webContents.on("did-finish-load", () => {
    clearInterval(poll);
    poll = setInterval(async () => {
      if (!chatWindow || chatWindow.isDestroyed() || !petWindow || petWindow.isDestroyed()) return;
      try {
        const state = await chatWindow.webContents.executeJavaScript(`(() => {
          const state = document.body.dataset.state;
          if (['idle', 'listening', 'thinking', 'speaking'].includes(state)) return state;
          return 'idle';
        })()`);
        petWindow.webContents.send("buddy-state", state);
      } catch (_) {}
    }, 300);
  });
  chatWindow.on("close", event => {
    if (isQuitting) return;
    event.preventDefault();
    chatWindow.hide();
  });
  chatWindow.on("closed", () => { clearInterval(poll); chatWindow = null; if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send("buddy-state", "idle"); });
  if (target) chatWindow.loadURL(target);
  else chatWindow.loadFile(path.join(__dirname, "setup.html"));
}

ipcMain.on("open-chat", makeChat);
ipcMain.on("move-pet", (_event, deltaX, deltaY) => {
  if (!petWindow || petWindow.isDestroyed()) return;
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
  const [x, y] = petWindow.getPosition();
  petWindow.setPosition(x + Math.round(deltaX), y + Math.round(deltaY));
});
ipcMain.on("quit-app", () => app.quit());
app.on("before-quit", () => { isQuitting = true; });

app.whenReady().then(() => {
  // Let the assistant page use speech input after the user enables it in the page.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission !== "media") return callback(false);
    const allowed = assistantUrl();
    callback(Boolean(allowed && webContents.getURL().startsWith(allowed)));
  });
  makePet();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) makePet(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
