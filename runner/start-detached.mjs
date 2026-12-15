// Launcher for the `testpilot-runner://` protocol handler (see
// registerProtocolHandler in server.mjs). Windows runs this when the user
// presses "Start server" in the app — so the one command (npm start) is
// only needed the FIRST time, to write the registry entry.
//
// Behavior: if an agent is already serving on the port, say so; otherwise
// spawn one fully detached — it must outlive this launcher. The window is
// never silent: every path prints what happened. Success auto-closes after
// a short beat (nothing to read beyond the confirmation); failure keeps the
// window open until ENTER so the reason can actually be read.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT || 9090);
const here = path.dirname(fileURLToPath(import.meta.url));

const say = (msg) => console.log(`[TestPilot] ${msg}`);
// Success auto-closes after a beat — long enough to read one line.
const closeSoon = () => new Promise((r) => setTimeout(r, 2500));
// Failure keeps the window open: the reason must be readable, so only an
// explicit ENTER (or a generous timeout in case stdin is not attached) ends it.
const waitEnter = async () => {
  say("Press ENTER to close this window…");
  if (process.stdin.isTTY) {
    await new Promise((r) => process.stdin.once("data", r));
  } else {
    await new Promise((r) => setTimeout(r, 15000));
  }
  process.exit(1);
};

let running = false;
try {
  const res = await fetch(`http://localhost:${PORT}/health`, { signal: AbortSignal.timeout(1500) });
  running = res.ok;
} catch {
  running = false; // nothing on the port — we're the ones who start it
}

if (running) {
  say(`Server is already running on localhost:${PORT} — nothing to start.`);
  await closeSoon();
  process.exit(0);
}

say("Starting server…");
const child = spawn(process.execPath, ["server.mjs"], {
  cwd: here,
  detached: true, // survives this launcher's exit
  stdio: "ignore", // the child logs nowhere; this window carries the status
  env: process.env
});
child.unref();

// Give the health endpoint a moment before reporting, so the app's 3s
// liveness probe catches the fresh agent on its very next tick.
const deadline = Date.now() + 4000;
let up = false;
while (Date.now() < deadline) {
  try {
    const res = await fetch(`http://localhost:${PORT}/health`, { signal: AbortSignal.timeout(1000) });
    if (res.ok) { up = true; break; }
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 300));
}

if (up) {
  say(`Server started in the background (localhost:${PORT}) — this window closes in a moment.`);
  await closeSoon();
  process.exit(0);
}

say("The server did not come up within 4 seconds.");
say("Chromium may still be downloading on a first run — try again shortly,");
say("or run `npx -y testpilot-runner@latest` in a terminal to see the full error.");
await waitEnter();
