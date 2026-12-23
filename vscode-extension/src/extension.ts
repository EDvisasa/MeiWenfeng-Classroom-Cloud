import * as vscode from 'vscode';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';

let backendProcess: ChildProcess | null = null;
let ownedBackend = false;
let outputChannel: vscode.OutputChannel | null = null;

let lastActiveEditorPath = '';
let lastCursorLine = 0;
let lastCursorChar = 0;
let lastSelectionStartLine = 0;
let lastSelectionEndLine = 0;
let lastSelectedText = '';

function updateSelectionState(editor: vscode.TextEditor) {
    lastActiveEditorPath = editor.document.uri.fsPath;
    const sel = editor.selection;
    lastCursorLine = sel.active.line + 1;
    lastCursorChar = sel.active.character;
    lastSelectionStartLine = sel.start.line + 1;
    lastSelectionEndLine = sel.end.line + 1;
    lastSelectedText = editor.document.getText(sel);
}

function getConfig() {
    const cfg = vscode.workspace.getConfiguration('meiWenfeng');
    const port = Number(cfg.get<number>('backendPort', 12701)) || 12701;
    const devServerUrl = (cfg.get<string>('devServerUrl', '') || '').trim();
    const configuredRoot = (cfg.get<string>('projectRoot', '') || '').trim();
    return { port, devServerUrl, configuredRoot };
}

function resolveProjectRoot(extensionPath: string): string {
    const { configuredRoot } = getConfig();
    if (configuredRoot && fs.existsSync(path.join(configuredRoot, 'backend', 'main.py'))) {
        return configuredRoot;
    }
    const parentCandidate = path.resolve(extensionPath, '..');
    if (fs.existsSync(path.join(parentCandidate, 'backend', 'main.py'))) {
        return parentCandidate;
    }
    return configuredRoot || parentCandidate;
}

function resolvePythonExecutable(projectRoot: string): string {
    const winVenv = path.join(projectRoot, '.venv', 'Scripts', 'python.exe');
    if (fs.existsSync(winVenv)) return winVenv;
    const unixVenv = path.join(projectRoot, '.venv', 'bin', 'python');
    if (fs.existsSync(unixVenv)) return unixVenv;
    return process.platform === 'win32' ? 'python' : 'python3';
}

function pingBackendHealth(port: number, timeoutMs = 1200): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.get(
            {
                hostname: '127.0.0.1',
                port,
                path: '/api/health',
                timeout: timeoutMs,
            },
            (res) => {
                res.resume();
                resolve(res.statusCode === 200);
            }
        );
        req.on('error', () => resolve(false));
        req.on('timeout', () => {
            req.destroy();
            resolve(false);
        });
    });
}

async function waitForBackend(port: number, maxWaitMs = 25000): Promise<boolean> {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
        if (await pingBackendHealth(port, 1000)) {
            return true;
        }
        await new Promise((r) => setTimeout(r, 450));
    }
    return false;
}

async function ensureBackendRunning(extensionPath: string): Promise<{ ok: boolean; port: number; error?: string }> {
    const { port } = getConfig();
    if (await pingBackendHealth(port)) {
        return { ok: true, port };
    }

    const projectRoot = resolveProjectRoot(extensionPath);
    if (!fs.existsSync(path.join(projectRoot, 'backend', 'main.py'))) {
        return {
            ok: false,
            port,
            error: `未找到随身课堂后端目录：${projectRoot}。请在 VS Code 设置中配置 meiWenfeng.projectRoot。`,
        };
    }

    if (!backendProcess || backendProcess.killed) {
        const pythonExe = resolvePythonExecutable(projectRoot);
        const env = {
            ...process.env,
            PYTHONUTF8: '1',
            HF_HUB_DISABLE_TELEMETRY: '1',
            PORT: String(port),
            RELOAD: '0',
            NO_PROXY: process.env.NO_PROXY ? `${process.env.NO_PROXY},127.0.0.1,localhost,::1` : '127.0.0.1,localhost,::1',
            no_proxy: process.env.no_proxy ? `${process.env.no_proxy},127.0.0.1,localhost,::1` : '127.0.0.1,localhost,::1',
        };
        outputChannel?.appendLine(`[Launcher] Starting backend: ${pythonExe} -m backend.main (cwd=${projectRoot}, port=${port})`);
        backendProcess = spawn(pythonExe, ['-m', 'backend.main'], {
            cwd: projectRoot,
            env,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        ownedBackend = true;

        backendProcess.stdout?.on('data', (d) => outputChannel?.append(d.toString()));
        backendProcess.stderr?.on('data', (d) => outputChannel?.append(d.toString()));
        backendProcess.on('exit', (code) => {
            outputChannel?.appendLine(`[Launcher] Backend process exited with code ${code}`);
            backendProcess = null;
            ownedBackend = false;
        });
    }

    const ready = await waitForBackend(port, 25000);
    if (!ready) {
        return {
            ok: false,
            port,
            error: `随身课堂后端在 ${port} 端口启动超时，请查看输出面板 "MeiWenfeng Classroom" 日志。`,
        };
    }
    return { ok: true, port };
}

function stopOwnedBackend() {
    if (backendProcess && ownedBackend) {
        try {
            backendProcess.kill();
        } catch {
            // ignore
        }
        backendProcess = null;
        ownedBackend = false;
    }
}

function buildTargetUrl(port: number): string {
    const { devServerUrl } = getConfig();
    if (devServerUrl) {
        const sep = devServerUrl.includes('?') ? '&' : '?';
        return `${devServerUrl}${sep}env=vscode`;
    }
    return `http://127.0.0.1:${port}/?env=vscode`;
}

function buildLoadingHtml(message: string, isError = false): string {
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
    background: ${isError ? '#ef4444' : 'var(--vscode-progressBar-background, #4b6cb7)'};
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

function buildIframeHtml(targetUrl: string): string {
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

function wireWebviewMessageHandler(webview: vscode.Webview) {
    webview.onDidReceiveMessage(async (data) => {
        if (!data || !data.type) return;
        switch (data.type) {
            case 'openExplainer': {
                const filePath = data.filePath;
                try {
                    if (filePath.endsWith('.html')) {
                        const panel = vscode.window.createWebviewPanel(
                            'explainerPreview',
                            'Interactive Explainer',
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
                    vscode.window.showErrorMessage('无法打开文件: ' + filePath);
                }
                break;
            }
            case 'applyWorkspaceEdit': {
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
                vscode.window.showInformationMessage('随身课堂已应用代码修改（支持 Ctrl+Z 撤销）');
                break;
            }
            case 'runTerminalCommand': {
                const { command } = data;
                let terminal = vscode.window.terminals.find((t) => t.name === 'MeiWenfeng Bash');
                if (!terminal) {
                    terminal = vscode.window.createTerminal('MeiWenfeng Bash');
                }
                terminal.show();
                terminal.sendText(command);
                break;
            }
            case 'webviewReady': {
                if (lastActiveEditorPath) {
                    webview.postMessage({
                        type: 'activeFileChanged',
                        filePath: lastActiveEditorPath,
                        cursorLine: lastCursorLine,
                        cursorCharacter: lastCursorChar,
                        selectionStartLine: lastSelectionStartLine,
                        selectionEndLine: lastSelectionEndLine,
                        selectedText: lastSelectedText,
                    });
                }
                break;
            }
            case 'openVirtualDocument': {
                try {
                    const doc = await vscode.workspace.openTextDocument({
                        content: data.content,
                        language: data.language || 'plaintext',
                    });
                    await vscode.window.showTextDocument(doc, { preview: false });
                } catch {
                    vscode.window.showErrorMessage('无法打开虚拟文档');
                }
                break;
            }
        }
    });
}

class ClassroomPanelManager {
    public static currentPanel: vscode.WebviewPanel | undefined;

    public static async openOrReveal(context: vscode.ExtensionContext) {
        if (this.currentPanel) {
            this.currentPanel.reveal(vscode.ViewColumn.Beside);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'mei-wenfeng-classroom-panel',
            '随身课堂',
            { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [context.extensionUri],
            }
        );
        panel.iconPath = {
        light: vscode.Uri.joinPath(context.extensionUri, 'resources', 'icon-light.svg'),
        dark: vscode.Uri.joinPath(context.extensionUri, 'resources', 'icon-dark.svg'),
    };
        this.currentPanel = panel;

        panel.onDidDispose(() => {
            this.currentPanel = undefined;
        });

        wireWebviewMessageHandler(panel.webview);
        panel.webview.html = buildLoadingHtml('正在静默连接随身课堂本地引擎，请稍候...');

        const status = await ensureBackendRunning(context.extensionPath);
        if (!this.currentPanel) return;
        if (!status.ok) {
            panel.webview.html = buildLoadingHtml(status.error || '后端启动失败', true);
            return;
        }
        panel.webview.html = buildIframeHtml(buildTargetUrl(status.port));
    }

    public static postToAll(message: unknown, sidebarProvider?: SidebarProvider) {
        if (this.currentPanel) {
            this.currentPanel.webview.postMessage(message);
        }
        if (sidebarProvider?.view) {
            sidebarProvider.view.webview.postMessage(message);
        }
    }
}

class SidebarProvider implements vscode.WebviewViewProvider {
    public view?: vscode.WebviewView;

    constructor(private readonly _context: vscode.ExtensionContext) {}

    public async resolveWebviewView(webviewView: vscode.WebviewView) {
        this.view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._context.extensionUri],
        };

        wireWebviewMessageHandler(webviewView.webview);
        webviewView.webview.html = buildLoadingHtml('正在静默连接随身课堂本地引擎，请稍候...');

        const status = await ensureBackendRunning(this._context.extensionPath);
        if (!status.ok) {
            webviewView.webview.html = buildLoadingHtml(status.error || '后端启动失败', true);
            return;
        }
        webviewView.webview.html = buildIframeHtml(buildTargetUrl(status.port));
    }
}

export function activate(context: vscode.ExtensionContext) {
    outputChannel = vscode.window.createOutputChannel('MeiWenfeng Classroom');
    context.subscriptions.push(outputChannel);

    const sidebarProvider = new SidebarProvider(context);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('mei-wenfeng-sidebar', sidebarProvider, {
            webviewOptions: { retainContextWhenHidden: true },
        })
    );

    // 编辑器右上角图标 & 快捷键 Ctrl+Shift+M -> 在右侧分屏 (ViewColumn.Beside) 打开
    context.subscriptions.push(
        vscode.commands.registerCommand('mei-wenfeng.openClassroom', () => {
            ClassroomPanelManager.openOrReveal(context);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('mei-wenfeng.restartBackend', async () => {
            stopOwnedBackend();
            const res = await ensureBackendRunning(context.extensionPath);
            if (res.ok) {
                vscode.window.showInformationMessage(`随身课堂后端已在端口 ${res.port} 就绪`);
                if (ClassroomPanelManager.currentPanel) {
                    ClassroomPanelManager.currentPanel.webview.html = buildIframeHtml(buildTargetUrl(res.port));
                }
            } else {
                vscode.window.showErrorMessage(res.error || '重启后端失败');
            }
        })
    );

    if (vscode.window.activeTextEditor) {
        updateSelectionState(vscode.window.activeTextEditor);
    }

    context.subscriptions.push(
        vscode.window.onDidChangeActiveTextEditor((editor) => {
            if (!editor) return;
            updateSelectionState(editor);
            ClassroomPanelManager.postToAll(
                {
                    type: 'activeFileChanged',
                    filePath: lastActiveEditorPath,
                    cursorLine: lastCursorLine,
                    cursorCharacter: lastCursorChar,
                    selectionStartLine: lastSelectionStartLine,
                    selectionEndLine: lastSelectionEndLine,
                    selectedText: lastSelectedText,
                },
                sidebarProvider
            );
        })
    );

    context.subscriptions.push(
        vscode.window.onDidChangeTextEditorSelection((event) => {
            if (!event.textEditor) return;
            updateSelectionState(event.textEditor);
            ClassroomPanelManager.postToAll(
                {
                    type: 'cursorMoved',
                    filePath: lastActiveEditorPath,
                    cursorLine: lastCursorLine,
                    cursorCharacter: lastCursorChar,
                    selectionStartLine: lastSelectionStartLine,
                    selectionEndLine: lastSelectionEndLine,
                    selectedText: lastSelectedText,
                },
                sidebarProvider
            );
        })
    );
}

export function deactivate() {
    stopOwnedBackend();
}
