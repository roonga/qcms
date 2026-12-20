import { describe, expect, it } from "vitest";

import { DEFAULT_RESPONSE_SNIPPET_RETENTION_MS } from "@roonga/qcms-db";

import {
  challengeEnforceable,
  ConfigError,
  isLocalAgentEndpoint,
  loadConfig,
  MIN_SECRET_LENGTH,
  turnstileSiteKeyDeprecationWarning,
} from "./config.js";
import { calendarDate, type Clock } from "./clock.js";
import { synthSecret, validEnv } from "./test-support.js";

describe("loadConfig - presence and shape (SEC-7, SEC-8)", () => {
  it("accepts a complete environment and parses mount + keys + flags", () => {
    const config = loadConfig(validEnv({ QCMS_MOUNT: "public,internal" }));
    expect(config.mount).toEqual({
      public: true,
      internal: true,
      admin: false,
      environments: [],
    });
    expect(config.keys.link).toHaveLength(1);
    expect(config.keys.internal).toHaveLength(1);
    expect(config.flags.challengeProvider).toBe("none");
    expect(config.flags.adminTwoFactor).toBe("required");
    expect(config.challenge.provider).toBe("none");
  });

  it("QCMS_MOUNT=all mounts every surface, non-prod respondent surfaces included", () => {
    expect(loadConfig(validEnv({ QCMS_MOUNT: "all" })).mount).toEqual({
      public: true,
      internal: true,
      admin: true,
      environments: ["test"],
    });
  });

  it("mounts one named non-prod environment's respondent surface and no other", () => {
    // Reuses the harness URL: a literal would carry a port, and ports are derived (R8).
    const mount = loadConfig(
      validEnv({
        QCMS_MOUNT: "public,admin,dev",
        QCMS_ENVIRONMENTS: "dev,test,prod",
        QCMS_DATABASE_URL_DEV: validEnv().QCMS_DATABASE_URL_TEST,
      }),
    ).mount;
    expect(mount).toEqual({
      public: true,
      internal: false,
      admin: true,
      environments: ["dev"],
    });
  });

  it("refuses `prod` as a mount token, naming the surface that mounts it", () => {
    let thrown: ConfigError | undefined;
    try {
      loadConfig(validEnv({ QCMS_MOUNT: "prod,admin" }));
    } catch (err) {
      thrown = err as ConfigError;
    }
    expect(thrown?.message).toContain("prod");
    expect(thrown?.message).toContain("public");
  });

  it("refuses an environment the configuration does not name", () => {
    let thrown: ConfigError | undefined;
    try {
      loadConfig(validEnv({ QCMS_MOUNT: "public,staging" }));
    } catch (err) {
      thrown = err as ConfigError;
    }
    expect(thrown?.message).toContain("staging");
  });

  it("throws a readable ConfigError naming DATABASE_URL when it is missing", () => {
    let thrown: unknown;
    try {
      loadConfig(validEnv({ DATABASE_URL: undefined }));
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ConfigError);
    expect((thrown as ConfigError).message).toContain("DATABASE_URL");
    expect((thrown as ConfigError).message).toMatch(/required/i);
  });

  it("collects every problem in one throw", () => {
    let thrown: ConfigError | undefined;
    try {
      loadConfig({});
    } catch (err) {
      thrown = err as ConfigError;
    }
    expect(thrown).toBeInstanceOf(ConfigError);
    const message = thrown!.message;
    for (const name of [
      "DATABASE_URL",
      "QCMS_MOUNT",
      "QCMS_LINK_KEYS",
      "QCMS_SESSION_KEYS",
      "QCMS_INTERNAL_TOKEN",
      "QCMS_APP_KEY",
    ]) {
      expect(message).toContain(name);
    }
  });

  it("rejects secret material below the minimum length", () => {
    const short = "x".repeat(MIN_SECRET_LENGTH - 1);
    expect(() => loadConfig(validEnv({ QCMS_INTERNAL_TOKEN: short }))).toThrow(ConfigError);
  });

  it("parses a rotation list (first signs, all verify)", () => {
    const a = synthSecret();
    const b = synthSecret();
    const config = loadConfig(validEnv({ QCMS_INTERNAL_TOKEN: `${a}, ${b}` }));
    expect(config.keys.internal).toEqual([a, b]);
  });
});

describe("loadConfig - portal base URL and webhook targets (task 024)", () => {
  it("parses the portal base URL and defaults the SSRF override to false", () => {
    const config = loadConfig(validEnv());
    expect(config.portalBaseUrl).toBe("https://forms.example.test");
    expect(config.webhooks.allowPrivateTargets).toBe(false);
  });

  it("requires QCMS_PORTAL_BASE_URL", () => {
    expect(() => loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: undefined }))).toThrow(ConfigError);
  });

  it("rejects a portal base URL that is not an absolute http(s) URL", () => {
    expect(() => loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: "not-a-url" }))).toThrow(ConfigError);
    expect(() => loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: "ftp://x.example" }))).toThrow(
      ConfigError,
    );
  });

  // better-auth compares a trusted origin by string equality against
  // `new URL(url).origin`, which never carries a trailing slash.
  it.each([
    ["https://forms.example.test/", "https://forms.example.test"],
    ["https://forms.example.test///", "https://forms.example.test"],
    ["  https://forms.example.test/  ", "https://forms.example.test"],
  ])("normalizes the portal base URL %s away from its trailing slash", (raw, expected) => {
    const parsed = loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: raw })).portalBaseUrl;
    expect(parsed).toBe(expected);
    expect(parsed).toBe(new URL(parsed).origin);
  });

  it.each([
    ["https://admin.example.test/", "https://admin.example.test"],
    ["https://admin.example.test///", "https://admin.example.test"],
    ["  https://admin.example.test/  ", "https://admin.example.test"],
  ])(
    "normalizes the admin base URL %s, which better-auth compares by equality",
    (raw, expected) => {
      const parsed = loadConfig(validEnv({ QCMS_ADMIN_BASE_URL: raw })).adminAuth.baseUrl;
      expect(parsed).toBe(expected);
      expect(parsed).toBe(new URL(parsed).origin);
    },
  );

  it("leaves a base URL that carries a path alone, slash or no slash", () => {
    // `origin` is deliberately not asserted: a path-prefixed deployment keeps its path.
    expect(
      loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: "https://x.example/forms" })).portalBaseUrl,
    ).toBe("https://x.example/forms");
    expect(
      loadConfig(validEnv({ QCMS_PORTAL_BASE_URL: "https://x.example/forms/" })).portalBaseUrl,
    ).toBe("https://x.example/forms");
  });

  it("reads the webhook SSRF override flag", () => {
    expect(
      loadConfig(validEnv({ QCMS_WEBHOOK_ALLOW_PRIVATE: "true" })).webhooks.allowPrivateTargets,
    ).toBe(true);
    expect(() => loadConfig(validEnv({ QCMS_WEBHOOK_ALLOW_PRIVATE: "maybe" }))).toThrow(
      ConfigError,
    );
  });

  it("defaults the delivery timeout (10s) and batch size (20), and reads overrides", () => {
    const defaults = loadConfig(validEnv()).webhooks;
    expect(defaults.deliveryTimeoutMs).toBe(10_000);
    expect(defaults.deliveryBatchSize).toBe(20);

    const overridden = loadConfig(
      validEnv({ QCMS_WEBHOOK_TIMEOUT_MS: "3000", QCMS_WEBHOOK_BATCH_SIZE: "5" }),
    ).webhooks;
    expect(overridden.deliveryTimeoutMs).toBe(3000);
    expect(overridden.deliveryBatchSize).toBe(5);
  });

  it("rejects a delivery batch size below 1", () => {
    expect(() => loadConfig(validEnv({ QCMS_WEBHOOK_BATCH_SIZE: "0" }))).toThrow(ConfigError);
  });
});

describe("SEC-8 redaction - errors never echo secret values", () => {
  it("names the offending var but never prints any secret value", () => {
    const secrets = {
      QCMS_LINK_KEYS: synthSecret(),
      QCMS_SESSION_KEYS: synthSecret(),
      QCMS_INTERNAL_TOKEN: synthSecret(),
      QCMS_APP_KEY: synthSecret(),
    };
    let message = "";
    try {
      loadConfig(validEnv({ ...secrets, DATABASE_URL: undefined }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("DATABASE_URL");
    for (const value of Object.values(secrets)) {
      expect(message).not.toContain(value);
    }
  });

  it("a too-short secret is reported by name and length, never by value", () => {
    const shortSecret = "s".repeat(MIN_SECRET_LENGTH - 5);
    let message = "";
    try {
      loadConfig(validEnv({ QCMS_APP_KEY: shortSecret }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_APP_KEY");
    expect(message).not.toContain(shortSecret);
  });

  it("a malformed QCMS_ADMIN_AUTH_SECRETS entry is reported by position, never by value", () => {
    // better-auth's own `parseSecretsEnv` quotes the offending entry back, and that
    // entry is a secret, which is why this parser exists.
    const good = synthSecret();
    const noSeparator = synthSecret();
    const badVersion = synthSecret();
    const duplicate = synthSecret();
    const tooShort = "s".repeat(MIN_SECRET_LENGTH - 5);
    let message = "";
    try {
      loadConfig(
        validEnv({
          QCMS_ADMIN_AUTH_SECRETS: [
            `3:${good}`,
            noSeparator,
            `x:${badVersion}`,
            `3:${duplicate}`,
            `2:${tooShort}`,
          ].join(","),
          DATABASE_URL: undefined,
        }),
      );
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_ADMIN_AUTH_SECRETS");
    for (const value of [good, noSeparator, badVersion, duplicate, tooShort]) {
      expect(message).not.toContain(value);
    }
  });
});

describe("QCMS_ADMIN_AUTH_SECRETS - versioned auth-secret rotation (issue #319)", () => {
  it("defaults to one version-1 entry holding QCMS_ADMIN_AUTH_SECRET", () => {
    const secret = synthSecret();
    const config = loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRET: secret }));
    expect(config.adminAuth.secret).toBe(secret);
    expect(config.adminAuth.secrets).toEqual([{ version: 1, value: secret }]);
  });

  it("parses a rotation list, first entry current, older versions kept for reading", () => {
    const next = synthSecret();
    const previous = synthSecret();
    const config = loadConfig(
      validEnv({
        QCMS_ADMIN_AUTH_SECRET: previous,
        QCMS_ADMIN_AUTH_SECRETS: ` 2:${next} , 1:${previous} `,
      }),
    );
    expect(config.adminAuth.secrets).toEqual([
      { version: 2, value: next },
      { version: 1, value: previous },
    ]);
    // better-auth keeps `secret` as the fallback for pre-envelope ciphertext.
    expect(config.adminAuth.secret).toBe(previous);
  });

  it("refuses a repeated version rather than silently preferring one", () => {
    expect(() =>
      loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRETS: `1:${synthSecret()},1:${synthSecret()}` })),
    ).toThrow(ConfigError);
  });

  it("refuses a list that is not newest-first, by version and never by value", () => {
    // better-auth encrypts under the FIRST entry, so a misordered list silently keeps
    // writing under the old key and nothing downstream reports which version wrote it.
    const older = synthSecret();
    const newer = synthSecret();
    let message = "";
    try {
      loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRETS: `1:${older},2:${newer}` }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_ADMIN_AUTH_SECRETS");
    expect(message).toContain("descending version order");
    expect(message).not.toContain(older);
    expect(message).not.toContain(newer);
  });

  it("accepts a descending list with a gap, so a skipped version number is not an error", () => {
    const newest = synthSecret();
    const oldest = synthSecret();
    const config = loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRETS: `5:${newest},1:${oldest}` }));
    expect(config.adminAuth.secrets).toEqual([
      { version: 5, value: newest },
      { version: 1, value: oldest },
    ]);
  });

  it("refuses a version that is not a non-negative integer", () => {
    expect(() => loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRETS: `-1:${synthSecret()}` }))).toThrow(
      ConfigError,
    );
  });

  it("holds every entry to the same length floor as the single-secret form", () => {
    expect(() =>
      loadConfig(validEnv({ QCMS_ADMIN_AUTH_SECRETS: `1:${"s".repeat(MIN_SECRET_LENGTH - 1)}` })),
    ).toThrow(ConfigError);
  });
});

describe("feature-flag registry (ADR-24)", () => {
  it("default challenge provider is none and requires no Turnstile secrets", () => {
    const config = loadConfig(validEnv());
    expect(config.flags.challengeProvider).toBe("none");
    expect(config.challenge).toEqual({ provider: "none" });
  });

  it("rejects an unknown QCMS_FLAG_* env at boot", () => {
    let message = "";
    try {
      loadConfig(validEnv({ QCMS_FLAG_MADE_UP: "1" }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_FLAG_MADE_UP");
    expect(message).toMatch(/not a known feature flag/i);
  });

  it("rejects a malformed flag value", () => {
    expect(() => loadConfig(validEnv({ QCMS_FLAG_CHALLENGE_PROVIDER: "recaptcha" }))).toThrow(
      ConfigError,
    );
  });

  it("QCMS_FLAG_CHALLENGE_PROVIDER=turnstile without secrets fails fast", () => {
    let message = "";
    try {
      loadConfig(validEnv({ QCMS_FLAG_CHALLENGE_PROVIDER: "turnstile" }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_TURNSTILE_SITE_KEY");
    expect(message).toContain("TURNSTILE_SECRET_KEY");
  });

  it("turnstile with both secrets present parses the challenge config", () => {
    const config = loadConfig(
      validEnv({
        QCMS_FLAG_CHALLENGE_PROVIDER: "turnstile",
        QCMS_TURNSTILE_SITE_KEY: "site-key",
        TURNSTILE_SECRET_KEY: "secret-key",
      }),
    );
    expect(config.flags.challengeProvider).toBe("turnstile");
    expect(config.challenge).toEqual({
      provider: "turnstile",
      turnstile: { siteKey: "site-key", secretKey: "secret-key" },
    });
  });

  describe("the deprecated TURNSTILE_SITE_KEY spelling", () => {
    const turnstile = (overrides: Record<string, string>) =>
      validEnv({
        QCMS_FLAG_CHALLENGE_PROVIDER: "turnstile",
        TURNSTILE_SECRET_KEY: "secret-key",
        ...overrides,
      });

    it("still configures the challenge, so an existing deployment keeps working", () => {
      const config = loadConfig(turnstile({ TURNSTILE_SITE_KEY: "old-key" }));
      expect(config.challenge).toEqual({
        provider: "turnstile",
        turnstile: { siteKey: "old-key", secretKey: "secret-key" },
      });
    });

    it("loses to the canonical name when both are set", () => {
      const config = loadConfig(
        turnstile({ TURNSTILE_SITE_KEY: "old-key", QCMS_TURNSTILE_SITE_KEY: "new-key" }),
      );
      expect(config.challenge).toEqual({
        provider: "turnstile",
        turnstile: { siteKey: "new-key", secretKey: "secret-key" },
      });
    });

    it("is ignored when blank, so an emptied line does not read as configured", () => {
      let message = "";
      try {
        loadConfig(turnstile({ TURNSTILE_SITE_KEY: "   ", QCMS_TURNSTILE_SITE_KEY: "" }));
      } catch (err) {
        message = (err as ConfigError).message;
      }
      expect(message).toContain("QCMS_TURNSTILE_SITE_KEY is required");
    });

    it("warns at boot, naming the deprecation and never the value (SEC-8)", () => {
      const warning = turnstileSiteKeyDeprecationWarning({ TURNSTILE_SITE_KEY: "old-key" });
      expect(warning).toBeDefined();
      expect(warning).toContain("TURNSTILE_SITE_KEY is deprecated");
      expect(warning).toContain("QCMS_TURNSTILE_SITE_KEY");
      expect(warning).not.toContain("old-key");
    });

    it("says which value is in force when both are set and they disagree", () => {
      const agreeing = turnstileSiteKeyDeprecationWarning({
        TURNSTILE_SITE_KEY: "same",
        QCMS_TURNSTILE_SITE_KEY: "same",
      });
      const disagreeing = turnstileSiteKeyDeprecationWarning({
        TURNSTILE_SITE_KEY: "old",
        QCMS_TURNSTILE_SITE_KEY: "new",
      });
      expect(agreeing).toContain("same value");
      expect(disagreeing).toContain("DIFFERENT value");
    });

    it("says nothing when the deprecated spelling is absent or blank", () => {
      expect(turnstileSiteKeyDeprecationWarning({})).toBeUndefined();
      expect(turnstileSiteKeyDeprecationWarning({ TURNSTILE_SITE_KEY: "  " })).toBeUndefined();
      expect(
        turnstileSiteKeyDeprecationWarning({ QCMS_TURNSTILE_SITE_KEY: "new-key" }),
      ).toBeUndefined();
    });
  });

  it("derives challengeEnforceable from the provider, without exposing it", () => {
    expect(challengeEnforceable(loadConfig(validEnv()).flags)).toBe(false);
    expect(
      challengeEnforceable(
        loadConfig(
          validEnv({
            QCMS_FLAG_CHALLENGE_PROVIDER: "turnstile",
            QCMS_TURNSTILE_SITE_KEY: "site-key",
            TURNSTILE_SECRET_KEY: "secret-key",
          }),
        ).flags,
      ),
    ).toBe(true);
  });

  it("QCMS_ADMIN_2FA folds into the registry (not QCMS_FLAG_ prefixed)", () => {
    expect(loadConfig(validEnv({ QCMS_ADMIN_2FA: "optional" })).flags.adminTwoFactor).toBe(
      "optional",
    );
    expect(() => loadConfig(validEnv({ QCMS_ADMIN_2FA: "sometimes" }))).toThrow(ConfigError);
  });
});

describe("draft assistant configuration (041)", () => {
  const KEY = "sk-not-a-real-provider-key-0000";

  it("defaults to none and needs no provider key to boot", () => {
    const config = loadConfig(validEnv());
    expect(config.flags.agentAuthoring).toBe("none");
    expect(config.agent).toEqual({ provider: "none" });
  });

  it("fails fast when a provider is named without QCMS_AGENT_API_KEY", () => {
    let message = "";
    try {
      loadConfig(
        validEnv({ QCMS_FLAG_AGENT_AUTHORING: "anthropic", QCMS_AGENT_MODEL: "some-model" }),
      );
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_AGENT_API_KEY");
    expect(message).toContain("anthropic");
  });

  it("fails fast when a provider is named without QCMS_AGENT_MODEL", () => {
    let message = "";
    try {
      loadConfig(validEnv({ QCMS_FLAG_AGENT_AUTHORING: "anthropic", QCMS_AGENT_API_KEY: KEY }));
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).toContain("QCMS_AGENT_MODEL");
  });

  it("never echoes the provider key in a boot failure (SEC-8)", () => {
    let message = "";
    try {
      loadConfig(
        validEnv({ QCMS_FLAG_AGENT_AUTHORING: "openai-compatible", QCMS_AGENT_API_KEY: KEY }),
      );
    } catch (err) {
      message = (err as ConfigError).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain(KEY);
    expect(message).toContain("QCMS_AGENT_BASE_URL");
  });

  it("parses a fully configured provider", () => {
    const config = loadConfig(
      validEnv({
        QCMS_FLAG_AGENT_AUTHORING: "anthropic",
        QCMS_AGENT_MODEL: "some-model",
        QCMS_AGENT_API_KEY: KEY,
        QCMS_AGENT_MAX_STEPS: "4",
      }),
    );
    expect(config.agent).toEqual({
      provider: "anthropic",
      model: "some-model",
      apiKey: KEY,
      baseUrl: undefined,
      maxSteps: 4,
      thinking: "off",
    });
  });

  describe("QCMS_AGENT_THINKING", () => {
    function agentEnv(extra: Record<string, string> = {}) {
      return validEnv({
        QCMS_FLAG_AGENT_AUTHORING: "anthropic",
        QCMS_AGENT_MODEL: "some-model",
        QCMS_AGENT_API_KEY: KEY,
        ...extra,
      });
    }

    it("defaults to off when unset", () => {
      const config = loadConfig(agentEnv());
      expect(config.agent).toMatchObject({ thinking: "off" });
    });

    it("takes summary", () => {
      const config = loadConfig(agentEnv({ QCMS_AGENT_THINKING: "summary" }));
      expect(config.agent).toMatchObject({ thinking: "summary" });
    });

    it("treats an empty value as unset rather than as an error", () => {
      const config = loadConfig(agentEnv({ QCMS_AGENT_THINKING: "   " }));
      expect(config.agent).toMatchObject({ thinking: "off" });
    });

    it("stops boot on any other value, naming the variable and echoing no value", () => {
      let thrown: unknown;
      try {
        loadConfig(agentEnv({ QCMS_AGENT_THINKING: "verbose-please" }));
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ConfigError);
      const message = thrown instanceof Error ? thrown.message : "";
      expect(message).toContain("QCMS_AGENT_THINKING");
      expect(message).toContain("off");
      expect(message).toContain("summary");
      expect(message).not.toContain("verbose-please");
    });

    it("is not required, and not read, when no provider is configured", () => {
      const config = loadConfig(validEnv({ QCMS_AGENT_THINKING: "nonsense" }));
      expect(config.agent).toEqual({ provider: "none" });
    });
  });

  it("relaxes the key requirement only for a local endpoint", () => {
    const local = loadConfig(
      validEnv({
        QCMS_FLAG_AGENT_AUTHORING: "openai-compatible",
        QCMS_AGENT_MODEL: "llama3.1",
        QCMS_AGENT_BASE_URL: "http://localhost:11434/v1",
      }),
    );
    expect(local.agent).toMatchObject({ provider: "openai-compatible", apiKey: "" });

    expect(() =>
      loadConfig(
        validEnv({
          QCMS_FLAG_AGENT_AUTHORING: "openai-compatible",
          QCMS_AGENT_MODEL: "llama3.1",
          QCMS_AGENT_BASE_URL: "https://models.example.com/v1",
        }),
      ),
    ).toThrow(ConfigError);
  });

  it("treats private-network and .local hosts as local", () => {
    for (const base of [
      "http://127.0.0.1:8000/v1",
      "http://192.168.1.40:8000/v1",
      "http://10.1.2.3:8000/v1",
      "http://172.20.0.5:8000/v1",
      "http://ollama.local:11434/v1",
      "http://host.docker.internal:11434/v1",
    ]) {
      expect(isLocalAgentEndpoint(base), base).toBe(true);
    }
    for (const base of [
      "https://api.example.com/v1",
      "http://172.32.0.1/v1",
      "http://9.9.9.9/v1",
      "not-a-url",
    ]) {
      expect(isLocalAgentEndpoint(base), base).toBe(false);
    }
  });

  it("rejects an unknown provider id", () => {
    expect(() => loadConfig(validEnv({ QCMS_FLAG_AGENT_AUTHORING: "skynet" }))).toThrow(
      ConfigError,
    );
  });

  it("the fake provider needs neither key nor model", () => {
    const config = loadConfig(validEnv({ QCMS_FLAG_AGENT_AUTHORING: "fake" }));
    expect(config.agent).toMatchObject({ provider: "fake", apiKey: "" });
  });
});

// `0` is a supported policy for this knob, so it has no shared duration floor.
describe("QCMS_DELIVERY_SNIPPET_TTL_MS (issue #304)", () => {
  it("defaults to the 7 days @roonga/qcms-db documents", () => {
    expect(loadConfig(validEnv()).ttl.deliveryResponseSnippetMs).toBe(
      DEFAULT_RESPONSE_SNIPPET_RETENTION_MS,
    );
    expect(DEFAULT_RESPONSE_SNIPPET_RETENTION_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("accepts an explicit window", () => {
    const config = loadConfig(validEnv({ QCMS_DELIVERY_SNIPPET_TTL_MS: "3600000" }));
    expect(config.ttl.deliveryResponseSnippetMs).toBe(3_600_000);
  });

  it("accepts 0 - remove it at the next sweep, the strict-minimisation setting", () => {
    expect(
      loadConfig(validEnv({ QCMS_DELIVERY_SNIPPET_TTL_MS: "0" })).ttl.deliveryResponseSnippetMs,
    ).toBe(0);
  });

  it("refuses a negative window, which would push the horizon into the future", () => {
    expect(() => loadConfig(validEnv({ QCMS_DELIVERY_SNIPPET_TTL_MS: "-1" }))).toThrow(ConfigError);
  });

  it("refuses a non-numeric window rather than falling back to the default", () => {
    expect(() => loadConfig(validEnv({ QCMS_DELIVERY_SNIPPET_TTL_MS: "7d" }))).toThrow(ConfigError);
  });
});

describe("QCMS_ADMIN_PASSWORD_BREACH_CHECK (SEC-1, issue #178)", () => {
  // Deleted rather than taken from `validEnv()`, which sets it false so the suite does
  // not depend on api.pwnedpasswords.com.
  it("defaults to ON when the variable is absent", () => {
    const env = validEnv();
    delete env.QCMS_ADMIN_PASSWORD_BREACH_CHECK;
    expect(loadConfig(env).adminAuth.breachedPasswordCheck).toBe(true);
  });

  it("is honoured when set false, which is the offline-deployment knob", () => {
    const config = loadConfig(validEnv({ QCMS_ADMIN_PASSWORD_BREACH_CHECK: "false" }));
    expect(config.adminAuth.breachedPasswordCheck).toBe(false);
  });

  it("stays on when set true explicitly", () => {
    const config = loadConfig(validEnv({ QCMS_ADMIN_PASSWORD_BREACH_CHECK: "true" }));
    expect(config.adminAuth.breachedPasswordCheck).toBe(true);
  });

  it("refuses an uninterpretable value rather than guessing at it", () => {
    expect(() => loadConfig(validEnv({ QCMS_ADMIN_PASSWORD_BREACH_CHECK: "maybe" }))).toThrow(
      ConfigError,
    );
  });
});

describe("QCMS_ADMIN_SIGNIN_THROTTLE (SEC-1, issue #390)", () => {
  // Deleted rather than taken from `validEnv()`, which sets it false so a suite driving
  // repeated sign-ins does not read a 429 as its own failure.
  it("defaults to ON when the variable is absent", () => {
    const env = validEnv();
    delete env.QCMS_ADMIN_SIGNIN_THROTTLE;
    expect(loadConfig(env).adminAuth.signInThrottle).toBe(true);
  });

  it("is not moved by NODE_ENV, which is the defect this variable exists to remove", () => {
    for (const nodeEnv of ["development", "production", "test", ""]) {
      const env = validEnv({ NODE_ENV: nodeEnv });
      delete env.QCMS_ADMIN_SIGNIN_THROTTLE;
      expect(loadConfig(env).adminAuth.signInThrottle).toBe(true);
    }
  });

  it("is honoured when set false, which is the development escape hatch", () => {
    const config = loadConfig(validEnv({ QCMS_ADMIN_SIGNIN_THROTTLE: "false" }));
    expect(config.adminAuth.signInThrottle).toBe(false);
  });

  it("stays on when set true explicitly", () => {
    const config = loadConfig(validEnv({ QCMS_ADMIN_SIGNIN_THROTTLE: "true" }));
    expect(config.adminAuth.signInThrottle).toBe(true);
  });

  it("refuses an uninterpretable value rather than guessing at it", () => {
    expect(() => loadConfig(validEnv({ QCMS_ADMIN_SIGNIN_THROTTLE: "maybe" }))).toThrow(
      ConfigError,
    );
  });
});

describe("loadConfig - theme derive (SEC-18 S1, S2, S3, W3)", () => {
  it("defaults its own flag on, whatever the agent flag says, with no egress narrowing", () => {
    const config = loadConfig(validEnv());
    expect(config.flags.agentAuthoring).toBe("none");
    expect(config.flags.themeDerive).toBe("on");
    expect(loadConfig(validEnv({ QCMS_FLAG_THEME_DERIVE: "" })).flags.themeDerive).toBe("on");
    expect(config.themeDerive).toStrictEqual({ allowedHosts: [], proxy: undefined });
    expect(config.rateLimit.themeDerivePerUser).toStrictEqual({ windowMs: 600_000, max: 10 });
    expect(config.rateLimit.themeDerivePerWorkspace).toStrictEqual({
      windowMs: 3_600_000,
      max: 30,
    });
  });

  it("turns off only on `off`", () => {
    const config = loadConfig(
      validEnv({ QCMS_FLAG_AGENT_AUTHORING: "fake", QCMS_FLAG_THEME_DERIVE: "off" }),
    );
    expect(config.flags.themeDerive).toBe("off");
    expect(config.flags.agentAuthoring).toBe("fake");
  });

  it("reads the flag, an allowlist and a CONNECT proxy", () => {
    const config = loadConfig(
      validEnv({
        QCMS_FLAG_THEME_DERIVE: "on",
        QCMS_THEME_DERIVE_ALLOWED_HOSTS: " Brand.Example , www.other.example ",
        QCMS_THEME_DERIVE_PROXY: "http://egress.internal:3128",
      }),
    );
    expect(config.flags.themeDerive).toBe("on");
    expect(config.themeDerive.allowedHosts).toStrictEqual(["brand.example", "www.other.example"]);
    expect(config.themeDerive.proxy).toStrictEqual({ host: "egress.internal", port: 3128 });
  });

  it("refuses an invalid flag value, an allowlist entry that is not a host, and a proxy with credentials", () => {
    for (const [name, value] of [
      ["QCMS_FLAG_THEME_DERIVE", "yes"],
      ["QCMS_THEME_DERIVE_ALLOWED_HOSTS", "https://brand.example/"],
      ["QCMS_THEME_DERIVE_ALLOWED_HOSTS", "10.0.0.1"],
      ["QCMS_THEME_DERIVE_PROXY", "http://user:secret@egress.internal:3128"],
      ["QCMS_THEME_DERIVE_PROXY", "https://egress.internal:3128"],
    ] as const) {
      let error: unknown;
      try {
        loadConfig(validEnv({ [name]: value }));
      } catch (err: unknown) {
        error = err;
      }
      expect(error, `${name}=${value}`).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).issues.join("\n")).toContain(name);
      expect((error as ConfigError).message).not.toContain("secret@");
    }
  });

  it("is never widened by the webhook private-target switch", () => {
    const config = loadConfig(
      validEnv({ QCMS_FLAG_THEME_DERIVE: "on", QCMS_WEBHOOK_ALLOW_PRIVATE: "true" }),
    );
    expect(config.webhooks.allowPrivateTargets).toBe(true);
    expect(Object.keys(config.themeDerive).sort()).toStrictEqual(["allowedHosts", "proxy"]);
  });
});

describe("QCMS_TIME_ZONE - the one input to the server's calendar day (ADR-45)", () => {
  const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) });

  it("defaults to UTC, so a deployment that sets nothing still has a defined day", () => {
    expect(loadConfig(validEnv({})).timeZone).toBe("UTC");
    expect(loadConfig(validEnv({ QCMS_TIME_ZONE: "   " })).timeZone).toBe("UTC");
  });

  it("takes an IANA zone id and trims it", () => {
    expect(loadConfig(validEnv({ QCMS_TIME_ZONE: " Australia/Sydney " })).timeZone).toBe(
      "Australia/Sydney",
    );
  });

  it("refuses a zone the runtime cannot resolve, naming the variable and not the value", () => {
    const value = "Mars/Olympus_Mons";
    let error: unknown;
    try {
      loadConfig(validEnv({ QCMS_TIME_ZONE: value }));
    } catch (err: unknown) {
      error = err;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const issues = (error as ConfigError).issues.join("\n");
    expect(issues).toContain("QCMS_TIME_ZONE");
    expect(issues).not.toContain(value);
  });

  it("refuses an offset spelling the runtime does not resolve", () => {
    expect(() => loadConfig(validEnv({ QCMS_TIME_ZONE: "GMT+10" }))).toThrow(ConfigError);
    expect(() => loadConfig(validEnv({ QCMS_TIME_ZONE: "UTC+5" }))).toThrow(ConfigError);
  });

  it("takes a bracketed offset, which the runtime does resolve, daylight saving aside", () => {
    // Asking the runtime is the whole check, so what it accepts is accepted: a fixed
    // offset gives a defined day, it just never shifts with a zone's summer time.
    expect(loadConfig(validEnv({ QCMS_TIME_ZONE: "+05:30" })).timeZone).toBe("+05:30");
    expect(calendarDate(fixedClock("2026-12-04T20:00:00Z"), "+05:30")).toBe("2026-12-05");
  });
});
