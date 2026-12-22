const port = process.argv[2];
const targets = await (
  await fetch(`http://127.0.0.1:${port}/json/list`)
).json();
const page = targets.find((target) =>
  target.url.endsWith("renderer/index.html"),
);
if (!page) throw new Error("the app window isn't open");

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve);
  socket.addEventListener("error", reject);
});
const reply = new Promise((resolve) =>
  socket.addEventListener("message", resolve),
);
socket.send(
  JSON.stringify({
    id: 1,
    method: "Runtime.evaluate",
    params: { expression: "document.body.innerText", returnByValue: true },
  }),
);
console.log(JSON.parse((await reply).data).result.result.value);
socket.close();
