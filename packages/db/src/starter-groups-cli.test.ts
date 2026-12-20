import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Outcome {
  readonly exitCode: number | string | undefined;
  readonly stderr: string;
}

async function runCli(argv: readonly string[], databaseUrl: string | undefined): Promise<Outcome> {
  const savedArgv = process.argv;
  const savedUrl = process.env.DATABASE_URL;
  const savedExit = process.exitCode;
  let stderr = "";
  const write = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
  process.argv = ["node", "starter-groups-cli.js", ...argv];
  if (databaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = databaseUrl;
  process.exitCode = undefined;
  try {
    vi.resetModules();
    await import("./starter-groups-cli.js");
    return { exitCode: process.exitCode, stderr };
  } finally {
    write.mockRestore();
    process.argv = savedArgv;
    if (savedUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedUrl;
    process.exitCode = savedExit;
  }
}

describe("qcms-db-starter-groups", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("prints the usage and exits 2 on any argument", async () => {
    const outcome = await runCli(["--help"], "postgres://unused.invalid/db");
    expect(outcome.exitCode).toBe(2);
    expect(outcome.stderr).toContain("Usage:");
    expect(outcome.stderr).toContain("qcms-db-starter-groups");
  });

  it("exits 1 when DATABASE_URL is missing", async () => {
    const outcome = await runCli([], undefined);
    expect(outcome.exitCode).toBe(1);
    expect(outcome.stderr).toContain("DATABASE_URL is required");
  });

  it("exits 1 when DATABASE_URL is blank", async () => {
    const outcome = await runCli([], "  ");
    expect(outcome.exitCode).toBe(1);
  });
});
