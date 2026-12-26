// One headless Chrome, driven over its DevTools socket.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export async function openChrome({ width, height }) {
  if (!existsSync(CHROME))
    throw new Error("Chrome isn't there: set CHROME_PATH");
  const profile = mkdtempSync(path.join(tmpdir(), "screens-chrome-"));
  const child = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; !existsSync(portFile); i++) {
    if (i > 600) throw new Error("Chrome didn't start");
    await sleep(100);
  }
  await sleep(100);
  const [port, route] = readFileSync(portFile, "utf8").split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${route}`);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });

  let last = 0;
  const waiting = new Map();
  const errors = new Map();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") {
      const { exception, text } = m.params.exceptionDetails;
      errors.get(m.sessionId)?.push(exception?.description ?? text);
    }
    const call = waiting.get(m.id);
    if (!call) return;
    waiting.delete(m.id);
    if (m.error) call.fail(new Error(m.error.message));
    else call.done(m.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      last += 1;
      waiting.set(last, { done, fail });
      socket.send(JSON.stringify({ id: last, method, params, sessionId }));
    });

  return {
    /** A tab that keeps its size: resizing one per picture can tear it. */
    async newTab() {
      const { targetId } = await send("Target.createTarget", {
        url: "about:blank",
      });
      const { sessionId } = await send("Target.attachToTarget", {
        targetId,
        flatten: true,
      });
      const run = (method, params) => send(method, params, sessionId);
      await run("Runtime.enable");
      await run("Emulation.setTimezoneOverride", {
        timezoneId: "Europe/London",
      });
      await run("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: false,
      });
      const evaluate = async (expression) => {
        const { result, exceptionDetails } = await run("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        if (exceptionDetails)
          throw new Error(
            exceptionDetails.exception?.description ?? exceptionDetails.text,
          );
        return result.value;
      };
      return {
        evaluate,
        /** Opens `url` and waits for its scene to draw. */
        async open(url) {
          errors.set(sessionId, []);
          const seen = () => errors.get(sessionId).join("\n");
          await evaluate("window.__ready = undefined; window.__old = true");
          await run("Page.navigate", { url });
          for (let i = 0; ; i++) {
            const state = await evaluate(
              "window.__old ? undefined : window.__ready",
            ).catch(() => undefined);
            if (state === true) break;
            if (state === false) throw new Error(`no such scene: ${url}`);
            if (i > 200)
              throw new Error(`${url} never drew: ${seen() || "no error"}`);
            await sleep(50);
          }
          if (seen()) throw new Error(`${url}: ${seen()}`);
        },
        async screenshot() {
          const { data } = await run("Page.captureScreenshot", {
            format: "png",
          });
          return Buffer.from(data, "base64");
        },
      };
    },
    close() {
      socket.close();
      child.kill();
    },
  };
}
