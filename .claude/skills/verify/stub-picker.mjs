// Usage: node stub-picker.mjs <inspect-port> <absolute-pdf-path>
// Makes the desktop app's native "open PDF" dialog return the given file, via the main-process inspector.
const [port, pdf] = process.argv.slice(2);
const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve));
const expression = `(() => { const { dialog } = require("electron"); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(pdf)}] }); return "ok"; })()`;
ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, includeCommandLineAPI: true } }));
const reply = await new Promise((resolve) => ws.addEventListener("message", (m) => resolve(String(m.data))));
ws.close();
if (!reply.includes('"value":"ok"')) { console.error(`stub failed: ${reply}`); process.exit(1); }
console.log(`picker -> ${pdf}`);
