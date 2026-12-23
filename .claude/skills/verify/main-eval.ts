export async function mainEval<T>(inspectPort: number, body: string): Promise<T> {
  const [target] = await (await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener("open", resolve));
  const reply = new Promise<string>((resolve) => ws.addEventListener("message", (m) => resolve(String(m.data))));
  ws.send(
    JSON.stringify({
      id: 1,
      method: "Runtime.evaluate",
      params: { expression: `(async () => { ${body} })()`, includeCommandLineAPI: true, awaitPromise: true, returnByValue: true },
    }),
  );
  const { result } = JSON.parse(await reply);
  ws.close();
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value as T;
}
