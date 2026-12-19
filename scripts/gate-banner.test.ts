import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  EXIT_USAGE,
  UNKNOWN_HOST,
  bannerLine,
  elapsed,
  hostLine,
  main,
  parseArguments,
} from "./gate-banner.mjs";

const REPO_ROOT = new URL("../", import.meta.url);

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, REPO_ROOT)), "utf8");

const manifestScripts = (): Record<string, string> => {
  const parsed: unknown = JSON.parse(read("package.json"));
  const scripts = (parsed as { scripts?: Record<string, string> }).scripts;
  return scripts ?? {};
};

describe("parsing the wrapper's own arguments", () => {
  it("splits the label from the command at the separator", () => {
    expect(parseArguments(["pnpm", "verify", "--", "pnpm", "verify:gates"])).toEqual({
      label: "pnpm verify",
      command: "pnpm",
      commandArgs: ["verify:gates"],
    });
  });

  it("keeps the command's own flags", () => {
    expect(parseArguments(["forced", "--", "turbo", "run", "test", "--force"])).toEqual({
      label: "forced",
      command: "turbo",
      commandArgs: ["run", "test", "--force"],
    });
  });

  it.each([
    [["pnpm", "verify"], "no `--`"],
    [["--", "pnpm", "verify"], "no label"],
    [["pnpm verify", "--"], "no command"],
  ])("refuses %j", (args, reason) => {
    const parsed = parseArguments(args);
    expect(parsed).toHaveProperty("usage");
    expect("usage" in parsed ? parsed.usage : "").toContain(reason);
  });
});

describe("the banner line", () => {
  it("names the gate and the phase", () => {
    expect(bannerLine({ label: "pnpm verify", phase: "start" })).toBe("gate pnpm verify: start");
  });

  it("carries the verdict on the finishing line", () => {
    expect(bannerLine({ label: "pnpm verify", phase: "finish", detail: "12m03s, exit 1" })).toBe(
      "gate pnpm verify: finish (12m03s, exit 1)",
    );
  });
});

describe("rendering how long the gate took", () => {
  it.each([
    [0, "0s"],
    [1_400, "1s"],
    [59_000, "59s"],
    [60_000, "1m00s"],
    [723_000, "12m03s"],
  ])("renders %ims as %s", (milliseconds, rendered) => {
    expect(elapsed(milliseconds)).toBe(rendered);
  });
});

describe("the host snapshot the banner prints", () => {
  it("reads the snapshot and reports load, the census and what it cost, each possibly unknown", async () => {
    const line = await hostLine();
    expect(line).not.toBe(UNKNOWN_HOST);
    expect(line.startsWith("host:")).toBe(true);
    expect(line).toMatch(/load (?:\d|unknown)/);
    expect(line).toMatch(/docker (?:\d+ running|unknown)/);
  });

  it("never throws, whatever the host answers", async () => {
    await expect(hostLine()).resolves.toBeTypeOf("string");
  });
});

describe("wrapping a command", () => {
  const lines = async (args: readonly string[]): Promise<{ code: number; out: string[] }> => {
    const out: string[] = [];
    const code = await main(args, (line) => out.push(line));
    return { code, out };
  };

  it("brackets a passing command with a start and a finish banner", async () => {
    const { code, out } = await lines(["probe", "--", process.execPath, "-e", "console.log('ok')"]);
    expect(code).toBe(0);
    expect(out[0]).toBe("gate probe: start");
    expect(out.at(-2)).toMatch(/^gate probe: finish \(\d+s, exit 0\)$/);
  });

  it("returns the command's own exit code and still prints the finish banner", async () => {
    const { code, out } = await lines(["probe", "--", process.execPath, "-e", "process.exit(3)"]);
    expect(code).toBe(3);
    expect(out.at(-2)).toContain("exit 3");
  });

  it.skipIf(process.platform === "win32")(
    "exits 128 plus the signal number when the command dies by a signal, and names it",
    async () => {
      const { code, out } = await lines([
        "probe",
        "--",
        process.execPath,
        "-e",
        "process.kill(process.pid, 'SIGTERM')",
      ]);
      expect(code).toBe(143);
      expect(out.at(-2)).toContain("killed by SIGTERM");
    },
  );

  it("prints a host line under each banner", async () => {
    const { out } = await lines(["probe", "--", process.execPath, "-e", ""]);
    expect(out).toHaveLength(4);
    for (const index of [1, 3]) expect(out[index]).toMatch(/^ {2}host:/);
  });

  it("refuses bad usage without running anything", async () => {
    const { code, out } = await lines(["probe"]);
    expect(code).toBe(EXIT_USAGE);
    expect(out.join("\n")).toContain("Usage: node scripts/gate-banner.mjs");
  });
});

describe("the gates that call the wrapper", () => {
  it("wraps `pnpm verify` and leaves its chain in verify:gates", () => {
    const scripts = manifestScripts();
    expect(scripts["verify"]).toContain("scripts/gate-banner.mjs");
    expect(scripts["verify"]).toContain("pnpm verify:gates");
    expect(scripts["verify:gates"]).toContain("pnpm check:all");
  });

  it("wraps the forced turbo run", () => {
    const scripts = manifestScripts();
    expect(scripts["test:forced"]).toContain("scripts/gate-banner.mjs");
    expect(scripts["test:forced"]).toContain("turbo run test --force");
  });
});
