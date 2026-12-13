import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DEFAULT_ROOT_NAME,
  laneSlug,
  main,
  parseArgs,
  resolveLane,
  resolveRoot,
  scratchPath,
} from "./agent-scratch.mjs";

const SCRIPT = fileURLToPath(new URL("agent-scratch.mjs", import.meta.url));

const temporaryDirectories: string[] = [];

/**
 * The suite's own root, exported into the ambient environment as well as passed: a call
 * here that fell back to the default root would clear a live lane's gate logs, and `pnpm
 * verify` runs this file while lanes are using them.
 */
let isolatedRoot = "";
let inheritedRoot: string | undefined;

beforeAll(() => {
  isolatedRoot = temporaryDirectory("qcms-scratch-suite-");
  inheritedRoot = process.env["QCMS_AGENT_SCRATCH_ROOT"];
  process.env["QCMS_AGENT_SCRATCH_ROOT"] = isolatedRoot;
});

afterAll(() => {
  if (inheritedRoot === undefined) delete process.env["QCMS_AGENT_SCRATCH_ROOT"];
  else process.env["QCMS_AGENT_SCRATCH_ROOT"] = inheritedRoot;
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true });
});

function temporaryDirectory(prefix: string): string {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  temporaryDirectories.push(directory);
  return directory;
}

/**
 * The ambient environment minus any lane override: bash keeps an inherited variable's export
 * attribute across reassignment, so an exported lane would defeat the assignments-only prefix.
 */
function childEnvironment(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const environment = { ...process.env };
  delete environment["QCMS_AGENT_LANE"];
  return { ...environment, ...extra };
}

function scratchRoot(): string {
  return temporaryDirectory("qcms-scratch-root-");
}

function gitWorktree(branch: string): string {
  const directory = temporaryDirectory("qcms-scratch-repo-");
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", directory, ...args], { encoding: "utf8" });
  git("init", "--initial-branch", branch, "--quiet");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Test");
  writeFileSync(join(directory, "file.txt"), "content\n", "utf8");
  git("add", "file.txt");
  git("commit", "--quiet", "-m", "initial");
  return directory;
}

function addWorktree(repository: string, folder: string, branch: string): string {
  const directory = join(temporaryDirectory("qcms-scratch-lanes-"), folder);
  execFileSync("git", ["-C", repository, "worktree", "add", "--quiet", "-b", branch, directory], {
    encoding: "utf8",
  });
  return directory;
}

describe("laneSlug", () => {
  it("turns a branch name into one safe path segment", () => {
    expect(laneSlug("fix/396-scratchpad")).toBe("fix-396-scratchpad");
    expect(laneSlug("feat/037-create-qcms-app-cli")).toBe("feat-037-create-qcms-app-cli");
  });

  it("refuses a name with nothing usable in it, rather than returning an empty segment", () => {
    // An empty segment would resolve to the shared root, a silent fallback to the place
    // everyone writes.
    expect(() => laneSlug("///")).toThrow(/no usable characters/);
  });
});

describe("resolveLane", () => {
  it("keys on the worktree folder, not the branch", () => {
    const repository = gitWorktree("fix/602-stale-gate-log");
    const worktree = addWorktree(repository, "Lane-One", "fix/1-other");
    expect(resolveLane(worktree, {})).toBe("lane-one");
  });

  it("gives two worktrees on one branch name, or a renamed branch, distinct lanes", () => {
    const repository = gitWorktree("main");
    const first = addWorktree(repository, "lane-a", "fix/9-shared");
    const second = addWorktree(repository, "lane-b", "fix/9-other");
    expect(resolveLane(first, {})).toBe("lane-a");
    expect(resolveLane(second, {})).toBe("lane-b");
    execFileSync("git", ["-C", second, "branch", "-m", "fix/9-shared-renamed"]);
    expect(resolveLane(second, {})).toBe("lane-b");
  });

  it("keeps the folder's lane from a subdirectory and on a detached HEAD", () => {
    const repository = gitWorktree("main");
    const worktree = addWorktree(repository, "lane-detached", "fix/10-x");
    mkdirSync(join(worktree, "nested"));
    execFileSync("git", ["-C", worktree, "checkout", "--quiet", "--detach", "HEAD"]);
    expect(resolveLane(join(worktree, "nested"), {})).toBe("lane-detached");
  });

  it("lets a second agent in the same worktree take its own lane through QCMS_AGENT_LANE", () => {
    // A reviewer and its executor share a worktree, so without the override the two would
    // share a lane directory.
    const directory = gitWorktree("fix/396-scratchpad");
    expect(resolveLane(directory, { QCMS_AGENT_LANE: "fix/396-scratchpad review" })).toBe(
      "fix-396-scratchpad-review",
    );
  });

  it("refuses a directory that is not a working tree instead of guessing a lane", () => {
    const directory = temporaryDirectory("qcms-scratch-plain-");
    expect(() => resolveLane(directory, {})).toThrow(/git could not find the worktree root/);
    expect(() => resolveLane(directory, {})).toThrow(/not a git repository/i);
  });
});

describe("resolveRoot", () => {
  it("honours QCMS_AGENT_SCRATCH_ROOT and otherwise uses the platform temp directory", () => {
    expect(resolveRoot({ QCMS_AGENT_SCRATCH_ROOT: "/var/tmp/scratch" })).toBe("/var/tmp/scratch");
    expect(resolveRoot({})).toBe(join(tmpdir(), DEFAULT_ROOT_NAME));
  });

  it("keeps this suite's own writes out of the root the lanes are using", () => {
    expect(process.env["QCMS_AGENT_SCRATCH_ROOT"]).toBe(isolatedRoot);
    expect(resolveRoot(process.env)).not.toBe(join(tmpdir(), DEFAULT_ROOT_NAME));
    expect(
      scratchPath({ directory: process.cwd(), environment: process.env, lane: "fix/1202" }),
    ).toBe(join(isolatedRoot, "fix-1202"));
  });
});

describe("scratchPath", () => {
  it("gives two lanes two directories, which is the whole fix", () => {
    const root = scratchRoot();
    const environment = { QCMS_AGENT_SCRATCH_ROOT: root };
    const first = scratchPath({
      directory: process.cwd(),
      environment,
      lane: "fix/396-a",
      name: "verify.log",
    });
    const second = scratchPath({
      directory: process.cwd(),
      environment,
      lane: "fix/602-b",
      name: "verify.log",
    });
    expect(first).not.toBe(second);
    expect(first).toBe(join(root, "fix-396-a", "verify.log"));
    expect(second).toBe(join(root, "fix-602-b", "verify.log"));
  });

  it("creates the lane directory so a redirect into it cannot fail", () => {
    const root = scratchRoot();
    const directory = scratchPath({
      directory: process.cwd(),
      environment: { QCMS_AGENT_SCRATCH_ROOT: root },
      lane: "fix/735-worktrees",
    });
    expect(existsSync(directory)).toBe(true);
  });

  it("refuses a name a file already holds, rather than removing either lane's evidence", () => {
    const root = scratchRoot();
    const environment = { QCMS_AGENT_SCRATCH_ROOT: root };
    const lane = "fix/602-stale";
    mkdirSync(join(root, "fix-602-stale"), { recursive: true });
    writeFileSync(
      join(root, "fix-602-stale", "verify.log"),
      "a green from an earlier run\n",
      "utf8",
    );

    expect(() =>
      scratchPath({ directory: process.cwd(), environment, lane, name: "verify.log" }),
    ).toThrow(/already exists in this lane/);
    expect(readFileSync(join(root, "fix-602-stale", "verify.log"), "utf8")).toContain(
      "an earlier run",
    );
  });

  it("replaces the file under --fresh, so a new run writes to a path of its own", () => {
    const root = scratchRoot();
    const environment = { QCMS_AGENT_SCRATCH_ROOT: root };
    const lane = "fix/602-rerun";
    mkdirSync(join(root, "fix-602-rerun"), { recursive: true });
    writeFileSync(join(root, "fix-602-rerun", "verify.log"), "EXIT=1\n", "utf8");

    const path = scratchPath({
      directory: process.cwd(),
      environment,
      lane,
      name: "verify.log",
      fresh: true,
    });
    expect(path).toBe(join(root, "fix-602-rerun", "verify.log"));
    expect(existsSync(path)).toBe(false);
  });

  it("keeps the file under --path, so resolving a name twice does not destroy it", () => {
    const root = scratchRoot();
    const environment = { QCMS_AGENT_SCRATCH_ROOT: root };
    const lane = "chore/scratch-path";
    const first = scratchPath({ directory: process.cwd(), environment, lane, name: "verify.log" });
    // Written through the `mkdtemp` root rather than through the returned path: the two are
    // asserted equal, and CodeQL cannot follow the root's provenance through the helper.
    expect(first).toBe(join(root, "chore-scratch-path", "verify.log"));
    writeFileSync(join(root, "chore-scratch-path", "verify.log"), "EXIT=0\n", "utf8");

    const again = scratchPath({
      directory: process.cwd(),
      environment,
      lane,
      name: "verify.log",
      keep: true,
    });
    expect(again).toBe(first);
    expect(readFileSync(again, "utf8")).toBe("EXIT=0\n");
  });

  it("refuses a name that would reach outside the lane directory", () => {
    const root = scratchRoot();
    for (const name of ["../verify.log", "nested/verify.log", "..", ""]) {
      expect(() =>
        scratchPath({
          directory: process.cwd(),
          environment: { QCMS_AGENT_SCRATCH_ROOT: root },
          lane: "fix/396",
          name,
        }),
      ).toThrow(/single path segment/);
    }
  });

  it("prints the lane key on request without touching the filesystem", () => {
    const root = join(scratchRoot(), "unused");
    expect(
      scratchPath({
        directory: process.cwd(),
        environment: { QCMS_AGENT_SCRATCH_ROOT: root },
        lane: "fix/396",
        printLane: true,
      }),
    ).toBe("fix-396");
    expect(existsSync(root)).toBe(false);
  });
});

describe("parseArgs", () => {
  it("reads the file name, the lane override and the two flags", () => {
    expect(parseArgs([])).toEqual({ printLane: false, keep: false, fresh: false });
    expect(parseArgs(["verify.log"])).toEqual({
      printLane: false,
      keep: false,
      fresh: false,
      name: "verify.log",
    });
    expect(parseArgs(["--lane", "x", "browser.log"])).toEqual({
      printLane: false,
      keep: false,
      fresh: false,
      lane: "x",
      name: "browser.log",
    });
    expect(parseArgs(["--print-lane"])).toEqual({ printLane: true, keep: false, fresh: false });
    expect(parseArgs(["--path", "verify.log"])).toEqual({
      printLane: false,
      keep: true,
      fresh: false,
      name: "verify.log",
    });
    expect(parseArgs(["--fresh", "verify.log"])).toEqual({
      printLane: false,
      keep: false,
      fresh: true,
      name: "verify.log",
    });
  });

  it("rejects an unknown option rather than treating it as a file name", () => {
    expect(() => parseArgs(["--seat", "0"])).toThrow(/unknown option/);
    expect(() => parseArgs(["--lane"])).toThrow(/requires a value/);
    expect(() => parseArgs(["--path", "--fresh", "verify.log"])).toThrow(/opposite things/);
  });
});

describe("as a command", () => {
  it("prints one absolute path on stdout, so a shell can capture it", () => {
    const root = scratchRoot();
    const worktree = addWorktree(gitWorktree("main"), "fix-396-command", "fix/396-command");
    const output = execFileSync("node", [SCRIPT, "verify.log"], {
      cwd: worktree,
      encoding: "utf8",
      env: childEnvironment({ QCMS_AGENT_SCRATCH_ROOT: root }),
    });
    expect(output.trim()).toBe(join(root, "fix-396-command", "verify.log"));
    expect(output.split("\n").filter((line) => line !== "")).toHaveLength(1);
  });

  it("reports an error and returns a non-zero code instead of printing a usable path", () => {
    const errors: string[] = [];
    const original = console.error;
    console.error = (message: string) => errors.push(message);
    try {
      expect(main(["--nope"], process.cwd(), {})).toBe(1);
    } finally {
      console.error = original;
    }
    expect(errors.join("\n")).toMatch(/unknown option/);
  });
});

describe("the convention is written where an agent meets it", () => {
  const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
  const briefings = [
    "CLAUDE.md",
    ".claude/agents/task-executor.md",
    ".claude/agents/task-reviewer.md",
    ".claude/agents/dev-task.md",
    ".claude/skills/task/SKILL.md",
    ".claude/skills/next-issue/SKILL.md",
    "CONTRIBUTING.md",
  ];

  it.each(briefings)("%s tells the reader to use the lane scratch helper", (file) => {
    expect(readFileSync(join(REPO_ROOT, file), "utf8")).toContain("scripts/agent-scratch.mjs");
  });

  it.each(briefings)("%s does not print the lane override as an unexported prefix", (file) => {
    // An assignments-only command prefix sets the variable without exporting it, so the
    // script never sees it and falls back to the branch. `--lane` cannot be got wrong.
    expect(readFileSync(join(REPO_ROOT, file), "utf8")).not.toMatch(
      /QCMS_AGENT_LANE=\S+\s+\w+=\$\(/,
    );
  });
});

describe("the lane override works the way the briefings spell it", () => {
  it("takes --lane as an argument", () => {
    const root = scratchRoot();
    const worktree = gitWorktree("fix/396-reviewer");
    const output = execFileSync(
      "node",
      [SCRIPT, "--lane", "fix/396-reviewer-review", "verify.log"],
      { cwd: worktree, encoding: "utf8", env: childEnvironment({ QCMS_AGENT_SCRATCH_ROOT: root }) },
    );
    expect(output.trim()).toBe(join(root, "fix-396-reviewer-review", "verify.log"));
  });

  it("honours QCMS_AGENT_LANE only when it is genuinely exported", () => {
    const root = scratchRoot();
    const worktree = addWorktree(gitWorktree("main"), "fix-396-reviewer", "fix/396-reviewer");
    const exported = execFileSync("node", [SCRIPT, "verify.log"], {
      cwd: worktree,
      encoding: "utf8",
      env: childEnvironment({
        QCMS_AGENT_SCRATCH_ROOT: root,
        QCMS_AGENT_LANE: "fix/396-reviewer-review",
      }),
    });
    expect(exported.trim()).toBe(join(root, "fix-396-reviewer-review", "verify.log"));

    const viaPrefix = execFileSync(
      "bash",
      [
        "-c",
        `QCMS_AGENT_LANE=fix-396-reviewer-review out=$(node ${SCRIPT} verify.log); printf '%s' "$out"`,
      ],
      { cwd: worktree, encoding: "utf8", env: childEnvironment({ QCMS_AGENT_SCRATCH_ROOT: root }) },
    );
    expect(viaPrefix.trim()).toBe(join(root, "fix-396-reviewer", "verify.log"));
  });

  it("hands no child the lane exported in the shell that runs the suite", () => {
    const inherited = process.env["QCMS_AGENT_LANE"];
    process.env["QCMS_AGENT_LANE"] = "lane-exported-by-the-seat";
    try {
      expect(childEnvironment()).not.toHaveProperty("QCMS_AGENT_LANE");
      expect(childEnvironment({ QCMS_AGENT_LANE: "own" })["QCMS_AGENT_LANE"]).toBe("own");
    } finally {
      if (inherited === undefined) delete process.env["QCMS_AGENT_LANE"];
      else process.env["QCMS_AGENT_LANE"] = inherited;
    }
  });
});
