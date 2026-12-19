import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import {
  EXIT_RUNNER_VANISHED,
  EXIT_STILL_RUNNING,
  EXIT_USAGE,
} from "./verify-browser-detached.mjs";
import { RUN_FILES, runnerScript, startVerify, waitForVerify } from "./verify-detached.mjs";

const roots: string[] = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function lane(): NodeJS.ProcessEnv {
  const root = mkdtempSync(join(tmpdir(), "verify-detached-"));
  roots.push(root);
  return { ...process.env, QCMS_AGENT_SCRATCH_ROOT: root, QCMS_AGENT_LANE: "verify-detached-test" };
}

const quiet = () => undefined;

describe.skipIf(process.platform === "win32")("verify:detached and verify:wait", () => {
  it("reports the command's own exit code once it finishes", async () => {
    const started = startVerify({
      environment: lane(),
      command: "echo checking; exit 3",
      out: quiet,
    });
    expect(started.code).toBe(0);

    const lines: string[] = [];
    const code = await waitForVerify({
      directory: started.directory ?? "",
      sliceSeconds: 30,
      pollMs: 50,
      out: (line) => lines.push(line),
    });

    expect(code).toBe(3);
    expect(lines).toContain("checking");
    expect(lines.at(-1)).toBe("EXIT=3");
  });

  it("exits 75 when the slice ends first, then the verdict on a later call", async () => {
    const started = startVerify({ environment: lane(), command: "sleep 2; exit 0", out: quiet });
    const directory = started.directory ?? "";

    expect(await waitForVerify({ directory, sliceSeconds: 1, pollMs: 50, out: quiet })).toBe(
      EXIT_STILL_RUNNING,
    );
    expect(await waitForVerify({ directory, sliceSeconds: 30, pollMs: 50, out: quiet })).toBe(0);
  });

  it("refuses a second start while a run is live", () => {
    const environment = lane();
    startVerify({ environment, command: "sleep 2", out: quiet });
    expect(startVerify({ environment, command: "true", out: quiet }).code).toBe(EXIT_USAGE);
  });

  it("calls a runner that died without an rc a kill, not a verdict", async () => {
    const root = mkdtempSync(join(tmpdir(), "verify-detached-dead-"));
    roots.push(root);
    writeFileSync(join(root, RUN_FILES.pid), "999999999\n");

    expect(await waitForVerify({ directory: root, sliceSeconds: 5, pollMs: 50, out: quiet })).toBe(
      EXIT_RUNNER_VANISHED,
    );
  });
});

describe("runnerScript", () => {
  it("quotes paths and renames the rc into place", () => {
    const script = runnerScript({
      command: "pnpm verify",
      log: "/tmp/a b/log",
      rc: "/tmp/it's/rc",
    });
    expect(script).toContain("(pnpm verify) > '/tmp/a b/log' 2>&1");
    expect(script).toContain("mv '/tmp/it'\\''s/rc.tmp' '/tmp/it'\\''s/rc'");
  });

  it("refuses native Windows", () => {
    expect(startVerify({ platform: "win32", out: quiet }).code).toBe(EXIT_USAGE);
  });
});
