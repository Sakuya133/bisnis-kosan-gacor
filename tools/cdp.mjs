// Minimal Chrome DevTools Protocol driver (tanpa npm). Dipakai oleh tools/*.mjs
// untuk menjalankan app di Chrome headless: kumpulkan console/error, evaluasi JS,
// kirim input keyboard, dan ambil screenshot.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// vsync: true = frame dipacu 60 Hz seperti jendela sungguhan (bawaan: tanpa vsync, frame berurutan secepat mungkin).
// extraArgs: flag Chrome tambahan (mis. '--force-device-scale-factor=1.25').
export async function launchChrome({ port = 9333, width = 1280, height = 720, gpu = true, chrome = 'google-chrome', profileDir, vsync = false, extraArgs = [] } = {}) {
    const userDir = profileDir || mkdtempSync(join(tmpdir(), 'kos-chrome-'));
    const args = [
        '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
        `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check',
        '--hide-scrollbars', '--mute-audio',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    ];
    if (!vsync) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
    args.push(...extraArgs);
    if (gpu) args.push('--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan');
    else args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    const proc = spawn(chrome, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    let wsUrl = null;
    for (let i = 0; i < 100 && !wsUrl; i++) {
        await sleep(100);
        try {
            const r = await fetch(`http://127.0.0.1:${port}/json/version`);
            wsUrl = (await r.json()).webSocketDebuggerUrl;
        } catch { /* belum siap */ }
    }
    if (!wsUrl) { proc.kill('SIGKILL'); throw new Error('Chrome tidak bisa diluncurkan:\n' + stderr.slice(-2000)); }
    const browser = await connect(wsUrl);
    browser.proc = proc;
    browser.close = async () => {
        try { await browser.send('Browser.close'); } catch { /* abaikan */ }
        await sleep(300);
        try { proc.kill('SIGKILL'); } catch { /* abaikan */ }
        if (!profileDir) { try { rmSync(userDir, { recursive: true, force: true }); } catch { /* abaikan */ } }
    };
    browser.newPage = async () => {
        const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
        return makePage(browser, sessionId, { width, height });
    };
    return browser;
}

async function connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message + (msg.error.data ? ' ' + msg.error.data : '')));
            else resolve(msg.result);
        } else if (msg.method) {
            for (const l of listeners) l(msg);
        }
    };
    return {
        ws,
        send(method, params = {}, sessionId) {
            const mid = ++id;
            ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
            return new Promise((resolve, reject) => pending.set(mid, { resolve, reject }));
        },
        on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
}

const KEYS = {
    KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68], KeyE: ['e', 69], KeyR: ['r', 82],
    KeyV: ['v', 86], KeyL: ['l', 76], KeyG: ['g', 71], KeyM: ['m', 77], ShiftLeft: ['Shift', 16], Escape: ['Escape', 27],
    F3: ['F3', 114], F4: ['F4', 115], Digit1: ['1', 49], Digit2: ['2', 50], Digit3: ['3', 51], Digit4: ['4', 52],
    Space: [' ', 32], Enter: ['Enter', 13],
};

function makePage(browser, sessionId, viewport) {
    const send = (m, p) => browser.send(m, p, sessionId);
    const logs = [];
    const listeners = [];
    browser.on((msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method) for (const fn of listeners) fn(msg);      // event CDP mentah (mis. Debugger.paused)
        if (msg.method === 'Runtime.consoleAPICalled') {
            const text = msg.params.args.map((a) => a.value !== undefined ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value)) : (a.description || a.type)).join(' ');
            logs.push({ type: msg.params.type, text });
        } else if (msg.method === 'Runtime.exceptionThrown') {
            const d = msg.params.exceptionDetails;
            logs.push({ type: 'exception', text: (d.exception && d.exception.description) || d.text });
        } else if (msg.method === 'Log.entryAdded') {
            const e = msg.params.entry;
            logs.push({ type: 'log-' + e.level, text: `${e.text}${e.url ? ' ' + e.url : ''}` });
        }
    });
    const page = {
        logs,
        send,
        onEvent(fn) { listeners.push(fn); },
        async init() {
            await send('Runtime.enable');
            await send('Log.enable');
            await send('Page.enable');
            await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
        },
        async goto(url) { await send('Page.navigate', { url }); },
        async eval(expression, { awaitPromise = true } = {}) {
            const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
            if (r.exceptionDetails) throw new Error('eval gagal: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
            return r.result.value;
        },
        async waitFor(expression, timeoutMs = 60000, intervalMs = 250) {
            const t0 = Date.now();
            while (Date.now() - t0 < timeoutMs) {
                try { const v = await page.eval(expression); if (v) return v; } catch { /* belum siap */ }
                await sleep(intervalMs);
            }
            throw new Error(`timeout menunggu: ${expression}`);
        },
        async key(code, { down = true, up = true } = {}) {
            const [key, kc] = KEYS[code] || [code, 0];
            const base = { code, key, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc };
            if (down) await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: key.length === 1 ? key : undefined });
            if (up) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
        },
        async click(x, y) {
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        },
        async move(x, y) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); },
        async screenshot(path) {
            const { data } = await send('Page.captureScreenshot', { format: 'png' });
            writeFileSync(path, Buffer.from(data, 'base64'));
            return path;
        },
        errors() { return logs.filter((l) => l.type === 'error' || l.type === 'exception' || l.type === 'log-error'); },
        logs() { return logs.slice(); },
        sleep,
    };
    return page;
}

export { sleep };
