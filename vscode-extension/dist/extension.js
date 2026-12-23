"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"));
var import_child_process = require("child_process");
var fs = __toESM(require("fs"));
var http = __toESM(require("http"));
var path = __toESM(require("path"));
var backendProcess = null;
var ownedBackend = false;
var outputChannel = null;
var lastActiveEditorPath = "";
var lastCursorLine = 0;
var lastCursorChar = 0;
var lastSelectionStartLine = 0;
var lastSelectionEndLine = 0;
var lastSelectedText = "";
function updateSelectionState(editor) {
  lastActiveEditorPath = editor.document.uri.fsPath;
  const sel = editor.selection;
  lastCursorLine = sel.active.line + 1;
  lastCursorChar = sel.active.character;
  lastSelectionStartLine = sel.start.line + 1;
  lastSelectionEndLine = sel.end.line + 1;
  lastSelectedText = editor.document.getText(sel);
}
function getConfig() {
  const cfg = vscode.workspace.getConfiguration("meiWenfeng");
  const port = Number(cfg.get("backendPort", 12701)) || 12701;
  const devServerUrl = (cfg.get("devServerUrl", "") || "").trim();
  const configuredRoot = (cfg.get("projectRoot", "") || "").trim();
  return { port, devServerUrl, configuredRoot };
}
function resolveProjectRoot(extensionPath) {
  const { configuredRoot } = getConfig();
  if (configuredRoot && fs.existsSync(path.join(configuredRoot, "backend", "main.py"))) {
    return configuredRoot;
  }
  const parentCandidate = path.resolve(extensionPath, "..");
  if (fs.existsSync(path.join(parentCandidate, "backend", "main.py"))) {
    return parentCandidate;
  }
  return configuredRoot || parentCandidate;
}
function resolvePythonExecutable(projectRoot) {
  const winVenv = path.join(projectRoot, ".venv", "Scripts", "python.exe");
  if (fs.existsSync(winVenv))
    return winVenv;
  const unixVenv = path.join(projectRoot, ".venv", "bin", "python");
  if (fs.existsSync(unixVenv))
    return unixVenv;
  return process.platform === "win32" ? "python" : "python3";
}
function pingBackendHealth(port, timeoutMs = 1200) {
  return new Promise((resolve2) => {
    const req = http.get(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/health",
        timeout: timeoutMs
      },
      (res) => {
        res.resume();
        resolve2(res.statusCode === 200);
      }
    );
    req.on("error", () => resolve2(false));
    req.on("timeout", () => {
      req.destroy();
      resolve2(false);
    });
  });
}
async function waitForBackend(port, maxWaitMs = 25e3) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (await pingBackendHealth(port, 1e3)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 450));
  }
  return false;
}
async function ensureBackendRunning(extensionPath) {
  const { port } = getConfig();
  if (await pingBackendHealth(port)) {
    return { ok: true, port };
  }
  const projectRoot = resolveProjectRoot(extensionPath);
  if (!fs.existsSync(path.join(projectRoot, "backend", "main.py"))) {
    return {
      ok: false,
      port,
      error: `\u672A\u627E\u5230\u968F\u8EAB\u8BFE\u5802\u540E\u7AEF\u76EE\u5F55\uFF1A${projectRoot}\u3002\u8BF7\u5728 VS Code \u8BBE\u7F6E\u4E2D\u914D\u7F6E meiWenfeng.projectRoot\u3002`
    };
  }
  if (!backendProcess || backendProcess.killed) {
    const pythonExe = resolvePythonExecutable(projectRoot);
    const env = {
      ...process.env,
      PYTHONUTF8: "1",
      HF_HUB_DISABLE_TELEMETRY: "1",
      PORT: String(port),
      RELOAD: "0",
      NO_PROXY: process.env.NO_PROXY ? `${process.env.NO_PROXY},127.0.0.1,localhost,::1` : "127.0.0.1,localhost,::1",
      no_proxy: process.env.no_proxy ? `${process.env.no_proxy},127.0.0.1,localhost,::1` : "127.0.0.1,localhost,::1"
    };
    outputChannel?.appendLine(`[Launcher] Starting backend: ${pythonExe} -m backend.main (cwd=${projectRoot}, port=${port})`);
    backendProcess = (0, import_child_process.spawn)(pythonExe, ["-m", "backend.main"], {
      cwd: projectRoot,
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    ownedBackend = true;
    backendProcess.stdout?.on("data", (d) => outputChannel?.append(d.toString()));
    backendProcess.stderr?.on("data", (d) => outputChannel?.append(d.toString()));
    backendProcess.on("exit", (code) => {
      outputChannel?.appendLine(`[Launcher] Backend process exited with code ${code}`);
      backendProcess = null;
      ownedBackend = false;
    });
  }
  const ready = await waitForBackend(port, 25e3);
  if (!ready) {
    return {
      ok: false,
      port,
      error: `\u968F\u8EAB\u8BFE\u5802\u540E\u7AEF\u5728 ${port} \u7AEF\u53E3\u542F\u52A8\u8D85\u65F6\uFF0C\u8BF7\u67E5\u770B\u8F93\u51FA\u9762\u677F "MeiWenfeng Classroom" \u65E5\u5FD7\u3002`
    };
  }
  return { ok: true, port };
}
function stopOwnedBackend() {
  if (backendProcess && ownedBackend) {
    try {
      backendProcess.kill();
    } catch {
    }
    backendProcess = null;
    ownedBackend = false;
  }
}
function buildTargetUrl(port) {
  const { devServerUrl } = getConfig();
  if (devServerUrl) {
    const sep = devServerUrl.includes("?") ? "&" : "?";
    return `${devServerUrl}${sep}env=vscode`;
  }
  return `http://127.0.0.1:${port}/?env=vscode`;
}
function buildLoadingHtml(message, isError = false) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  body, html {
    margin: 0; padding: 0; width: 100%; height: 100vh;
    display: flex; align-items: center; justify-content: center;
    background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-foreground, #cccccc);
    font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    font-size: 13px;
  }
  .box { text-align: center; max-width: 340px; padding: 24px; line-height: 1.7; }
  .dot {
    width: 10px; height: 10px; border-radius: 50%; margin: 0 auto 12px;
    background: ${isError ? "#ef4444" : "var(--vscode-progressBar-background, #4b6cb7)"};
  }
</style>
</head>
<body>
  <div class="box">
    <div class="dot"></div>
    <div>${message}</div>
  </div>
</body>
</html>`;
}
function buildIframeHtml(targetUrl) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  body, html { margin: 0; padding: 0; width: 100%; height: 100vh; overflow: hidden; background: var(--vscode-editor-background, #ffffff); }
  iframe { width: 100%; height: 100%; border: none; display: block; }
</style>
</head>
<body>
  <iframe id="react-frame" src="${targetUrl}" allow="clipboard-read; clipboard-write"></iframe>
  <script>
    const vscode = acquireVsCodeApi();
    const iframe = document.getElementById('react-frame');

    window.addEventListener('message', (event) => {
      if (event.source === iframe.contentWindow) {
        vscode.postMessage(event.data);
      } else if (iframe.contentWindow) {
        iframe.contentWindow.postMessage(event.data, '*');
      }
    });
  </script>
</body>
</html>`;
}
function wireWebviewMessageHandler(webview) {
  webview.onDidReceiveMessage(async (data) => {
    if (!data || !data.type)
      return;
    switch (data.type) {
      case "openExplainer": {
        const filePath = data.filePath;
        try {
          if (filePath.endsWith(".html")) {
            const panel = vscode.window.createWebviewPanel(
              "explainerPreview",
              "Interactive Explainer",
              vscode.ViewColumn.One,
              { enableScripts: true }
            );
            const htmlContent = await vscode.workspace.fs.readFile(vscode.Uri.file(filePath));
            panel.webview.html = htmlContent.toString();
          } else {
            const doc = await vscode.workspace.openTextDocument(filePath);
            await vscode.window.showTextDocument(doc, { preview: false, viewColumn: vscode.ViewColumn.One });
          }
        } catch {
          vscode.window.showErrorMessage("\u65E0\u6CD5\u6253\u5F00\u6587\u4EF6: " + filePath);
        }
        break;
      }
      case "applyWorkspaceEdit": {
        const { filePath, edits } = data;
        const uri = vscode.Uri.file(filePath);
        const workspaceEdit = new vscode.WorkspaceEdit();
        for (const edit of edits) {
          const range = new vscode.Range(
            new vscode.Position(edit.range.startLine - 1, edit.range.startChar),
            new vscode.Position(edit.range.endLine - 1, edit.range.endChar)
          );
          workspaceEdit.replace(uri, range, edit.newText);
        }
        await vscode.workspace.applyEdit(workspaceEdit);
        vscode.window.showInformationMessage("\u968F\u8EAB\u8BFE\u5802\u5DF2\u5E94\u7528\u4EE3\u7801\u4FEE\u6539\uFF08\u652F\u6301 Ctrl+Z \u64A4\u9500\uFF09");
        break;
      }
      case "runTerminalCommand": {
        const { command } = data;
        let terminal = vscode.window.terminals.find((t) => t.name === "MeiWenfeng Bash");
        if (!terminal) {
          terminal = vscode.window.createTerminal("MeiWenfeng Bash");
        }
        terminal.show();
        terminal.sendText(command);
        break;
      }
      case "webviewReady": {
        if (lastActiveEditorPath) {
          webview.postMessage({
            type: "activeFileChanged",
            filePath: lastActiveEditorPath,
            cursorLine: lastCursorLine,
            cursorCharacter: lastCursorChar,
            selectionStartLine: lastSelectionStartLine,
            selectionEndLine: lastSelectionEndLine,
            selectedText: lastSelectedText
          });
        }
        break;
      }
      case "openVirtualDocument": {
        try {
          const doc = await vscode.workspace.openTextDocument({
            content: data.content,
            language: data.language || "plaintext"
          });
          await vscode.window.showTextDocument(doc, { preview: false });
        } catch {
          vscode.window.showErrorMessage("\u65E0\u6CD5\u6253\u5F00\u865A\u62DF\u6587\u6863");
        }
        break;
      }
    }
  });
}
var ClassroomPanelManager = class {
  static async openOrReveal(context) {
    if (this.currentPanel) {
      this.currentPanel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "mei-wenfeng-classroom-panel",
      "\u968F\u8EAB\u8BFE\u5802",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [context.extensionUri]
      }
    );
    panel.iconPath = {
      light: vscode.Uri.joinPath(context.extensionUri, "resources", "icon-light.svg"),
      dark: vscode.Uri.joinPath(context.extensionUri, "resources", "icon-dark.svg")
    };
    this.currentPanel = panel;
    panel.onDidDispose(() => {
      this.currentPanel = void 0;
    });
    wireWebviewMessageHandler(panel.webview);
    panel.webview.html = buildLoadingHtml("\u6B63\u5728\u9759\u9ED8\u8FDE\u63A5\u968F\u8EAB\u8BFE\u5802\u672C\u5730\u5F15\u64CE\uFF0C\u8BF7\u7A0D\u5019...");
    const status = await ensureBackendRunning(context.extensionPath);
    if (!this.currentPanel)
      return;
    if (!status.ok) {
      panel.webview.html = buildLoadingHtml(status.error || "\u540E\u7AEF\u542F\u52A8\u5931\u8D25", true);
      return;
    }
    panel.webview.html = buildIframeHtml(buildTargetUrl(status.port));
  }
  static postToAll(message, sidebarProvider) {
    if (this.currentPanel) {
      this.currentPanel.webview.postMessage(message);
    }
    if (sidebarProvider?.view) {
      sidebarProvider.view.webview.postMessage(message);
    }
  }
};
var SidebarProvider = class {
  constructor(_context) {
    this._context = _context;
  }
  async resolveWebviewView(webviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._context.extensionUri]
    };
    wireWebviewMessageHandler(webviewView.webview);
    webviewView.webview.html = buildLoadingHtml("\u6B63\u5728\u9759\u9ED8\u8FDE\u63A5\u968F\u8EAB\u8BFE\u5802\u672C\u5730\u5F15\u64CE\uFF0C\u8BF7\u7A0D\u5019...");
    const status = await ensureBackendRunning(this._context.extensionPath);
    if (!status.ok) {
      webviewView.webview.html = buildLoadingHtml(status.error || "\u540E\u7AEF\u542F\u52A8\u5931\u8D25", true);
      return;
    }
    webviewView.webview.html = buildIframeHtml(buildTargetUrl(status.port));
  }
};
function activate(context) {
  outputChannel = vscode.window.createOutputChannel("MeiWenfeng Classroom");
  context.subscriptions.push(outputChannel);
  const sidebarProvider = new SidebarProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("mei-wenfeng-sidebar", sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("mei-wenfeng.openClassroom", () => {
      ClassroomPanelManager.openOrReveal(context);
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("mei-wenfeng.restartBackend", async () => {
      stopOwnedBackend();
      const res = await ensureBackendRunning(context.extensionPath);
      if (res.ok) {
        vscode.window.showInformationMessage(`\u968F\u8EAB\u8BFE\u5802\u540E\u7AEF\u5DF2\u5728\u7AEF\u53E3 ${res.port} \u5C31\u7EEA`);
        if (ClassroomPanelManager.currentPanel) {
          ClassroomPanelManager.currentPanel.webview.html = buildIframeHtml(buildTargetUrl(res.port));
        }
      } else {
        vscode.window.showErrorMessage(res.error || "\u91CD\u542F\u540E\u7AEF\u5931\u8D25");
      }
    })
  );
  if (vscode.window.activeTextEditor) {
    updateSelectionState(vscode.window.activeTextEditor);
  }
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!editor)
        return;
      updateSelectionState(editor);
      ClassroomPanelManager.postToAll(
        {
          type: "activeFileChanged",
          filePath: lastActiveEditorPath,
          cursorLine: lastCursorLine,
          cursorCharacter: lastCursorChar,
          selectionStartLine: lastSelectionStartLine,
          selectionEndLine: lastSelectionEndLine,
          selectedText: lastSelectedText
        },
        sidebarProvider
      );
    })
  );
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (!event.textEditor)
        return;
      updateSelectionState(event.textEditor);
      ClassroomPanelManager.postToAll(
        {
          type: "cursorMoved",
          filePath: lastActiveEditorPath,
          cursorLine: lastCursorLine,
          cursorCharacter: lastCursorChar,
          selectionStartLine: lastSelectionStartLine,
          selectionEndLine: lastSelectionEndLine,
          selectedText: lastSelectedText
        },
        sidebarProvider
      );
    })
  );
}
function deactivate() {
  stopOwnedBackend();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
