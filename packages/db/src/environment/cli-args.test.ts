import { describe, expect, it } from "vitest";

import { parseArgs } from "./cli-args.js";

function parsed(argv: string[]) {
  const result = parseArgs(argv);
  if (!result.ok) throw new Error(`refused: ${result.refusal}`);
  return result.args;
}

function refusal(argv: string[]): string {
  const result = parseArgs(argv);
  if (result.ok) throw new Error("expected a refusal");
  return result.refusal;
}

describe("create", () => {
  it("takes a name alone", () => {
    expect(parsed(["create", "dev"])).toEqual({ action: "create", name: "dev" });
  });

  it("takes the password and the three per-environment settings (Q11)", () => {
    expect(
      parsed([
        "create",
        "dev",
        "--password",
        "secret",
        "--challenge-provider",
        "turnstile",
        "--delivery-snippet-ttl-ms",
        "0",
        "--outbox-payload-ttl-ms",
        "86400000",
      ]),
    ).toEqual({
      action: "create",
      name: "dev",
      password: "secret",
      challengeProvider: "turnstile",
      deliverySnippetTtlMs: 0,
      outboxPayloadTtlMs: 86_400_000,
    });
  });

  it("leaves an omitted setting absent rather than defaulting it", () => {
    const args = parsed(["create", "dev", "--challenge-provider", "none"]);
    expect(args.deliverySnippetTtlMs).toBeUndefined();
    expect(args.outboxPayloadTtlMs).toBeUndefined();
  });

  it("refuses a duration that is not a whole number of milliseconds", () => {
    for (const bad of ["1.5", "-1", "1e3", "soon", ""]) {
      expect(refusal(["create", "dev", "--delivery-snippet-ttl-ms", bad]), bad).toMatch(
        /whole number of milliseconds/,
      );
    }
  });

  it("refuses a flag with no value, and an unknown flag", () => {
    expect(refusal(["create", "dev", "--password"])).toMatch(/--password needs a value/);
    expect(refusal(["create", "dev", "--retention"])).toMatch(/unknown argument --retention/);
  });

  it("refuses a missing name", () => {
    expect(refusal(["create"])).toMatch(/Usage/);
    expect(refusal(["create", "--password", "x"])).toMatch(/Usage/);
  });
});

describe("update", () => {
  it("takes a name and the settings flags create takes, parsed the same way", () => {
    expect(
      parsed([
        "update",
        "test",
        "--challenge-provider",
        "turnstile",
        "--delivery-snippet-ttl-ms",
        "0",
        "--outbox-payload-ttl-ms",
        "86400000",
      ]),
    ).toEqual({
      action: "update",
      name: "test",
      challengeProvider: "turnstile",
      deliverySnippetTtlMs: 0,
      outboxPayloadTtlMs: 86_400_000,
    });
    for (const bad of ["1.5", "-1", "1e3", "ten"]) {
      expect(refusal(["update", "test", "--outbox-payload-ttl-ms", bad]), bad).toMatch(
        /needs a whole number of milliseconds/,
      );
    }
  });

  it("refuses an update with no setting, a password, or no name", () => {
    expect(refusal(["update", "test"])).toMatch(
      /at least one per-environment settings flag or --reset/,
    );
    expect(refusal(["update", "test", "--password", "x", "--outbox-payload-ttl-ms", "0"])).toMatch(
      /update takes no --password/,
    );
    expect(refusal(["update"])).toMatch(/Usage/);
    expect(refusal(["update", "test", "--workspace", "w", "--outbox-payload-ttl-ms", "0"])).toMatch(
      /takes no --workspace/,
    );
  });

  it("puts named settings back to the installation-wide value with --reset", () => {
    expect(
      parsed(["update", "test", "--reset", "challenge-provider,outbox-payload-ttl-ms"]),
    ).toEqual({
      action: "update",
      name: "test",
      reset: ["challengeProvider", "outboxPayloadTtlMs"],
    });
    expect(
      parsed(["update", "test", "--reset", "challenge-provider", "--outbox-payload-ttl-ms", "0"]),
    ).toEqual({
      action: "update",
      name: "test",
      reset: ["challengeProvider"],
      outboxPayloadTtlMs: 0,
    });
  });

  it("refuses an unknown --reset name, a setting both set and reset, and --reset off update", () => {
    expect(refusal(["update", "test", "--reset", "session-ttl"])).toMatch(/--reset names/);
    expect(
      refusal([
        "update",
        "test",
        "--reset",
        "outbox-payload-ttl-ms",
        "--outbox-payload-ttl-ms",
        "0",
      ]),
    ).toMatch(/cannot both set and --reset outboxPayloadTtlMs/);
    expect(refusal(["create", "dev", "--reset", "challenge-provider"])).toMatch(
      /only update takes --reset/,
    );
  });

  it("refuses a challenge provider the respondent path does not recognise", () => {
    expect(parsed(["update", "test", "--challenge-provider", "none"])).toMatchObject({
      challengeProvider: "none",
    });
    expect(refusal(["update", "test", "--challenge-provider", "hcaptcha"])).toMatch(
      /--challenge-provider is none or turnstile, not "hcaptcha"/,
    );
  });

  it("leaves create's parsing of the provider name unchanged", () => {
    expect(parsed(["create", "dev", "--challenge-provider", "hcaptcha"])).toMatchObject({
      challengeProvider: "hcaptcha",
    });
  });
});

describe("drop", () => {
  it("takes a name and nothing else", () => {
    expect(parsed(["drop", "dev"])).toEqual({ action: "drop", name: "dev" });
    expect(refusal(["drop", "dev", "--password", "x"])).toMatch(/drop takes no --password/);
  });

  it("refuses the settings flags, which are written at create and update", () => {
    expect(refusal(["drop", "dev", "--outbox-payload-ttl-ms", "0"])).toMatch(
      /takes none of the per-environment settings flags/,
    );
  });
});

describe("reporting", () => {
  it("takes no positional name", () => {
    expect(parsed(["reporting"])).toEqual({ action: "reporting", name: "" });
  });

  it("takes the pair and the credential together", () => {
    expect(
      parsed(["reporting", "--workspace", "home", "--environment", "prod", "--password", "secret"]),
    ).toEqual({
      action: "reporting",
      name: "",
      workspace: "home",
      environment: "prod",
      password: "secret",
    });
  });

  it("refuses a partial one-pair form", () => {
    expect(refusal(["reporting", "--password", "secret"])).toMatch(/together or none of them/);
    expect(refusal(["reporting", "--workspace", "home"])).toMatch(/together or none of them/);
  });

  it("refuses the settings flags, which belong to create", () => {
    expect(refusal(["reporting", "--challenge-provider", "none"])).toMatch(
      /takes none of the per-environment settings flags/,
    );
  });
});

describe("the subcommand itself", () => {
  it("refuses anything that is not one of the three", () => {
    expect(refusal(["rename", "dev"])).toMatch(/Usage/);
    expect(refusal([])).toMatch(/Usage/);
  });

  it("refuses --workspace and --environment on create and drop", () => {
    expect(refusal(["create", "dev", "--workspace", "home"])).toMatch(
      /create takes no --workspace or --environment/,
    );
  });
});
