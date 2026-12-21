import { afterEach, describe, expect, it, vi } from "vitest";

import { TURNSTILE_ORIGIN } from "../turnstile";
import { buildCsp, buildStyleReportOnlyCsp } from "./csp";

const PRODUCTION =
  "default-src 'self'; " +
  "base-uri 'self'; " +
  "form-action 'self'; " +
  "frame-ancestors 'none'; " +
  "object-src 'none'; " +
  "img-src 'self' data:; " +
  "style-src 'self' 'unsafe-inline'; " +
  "script-src 'self' 'nonce-abc123'; " +
  "connect-src 'self'; " +
  "frame-src 'none'";

describe("content security policy", () => {
  it("is byte-identical to the production policy outside development", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(buildCsp("none", "abc123")).toBe(PRODUCTION);
  });

  it("reports the target style policy, the same in both modes", () => {
    for (const mode of ["production", "development"]) {
      vi.stubEnv("NODE_ENV", mode);

      expect(buildStyleReportOnlyCsp("abc123")).toBe(
        "style-src 'self' 'nonce-abc123'; style-src-attr 'unsafe-inline'",
      );
    }
  });

  it("names no challenge origin when the provider is none", () => {
    const csp = buildCsp("none", "abc123");
    expect(csp).not.toContain(TURNSTILE_ORIGIN);
    expect(csp).not.toContain("cloudflare");
    expect(csp).toContain("frame-src 'none'");
  });

  it("admits the Turnstile origin only when the provider is turnstile", () => {
    const csp = buildCsp("turnstile", "abc123");
    expect(csp).toContain(`script-src 'self' 'nonce-abc123' ${TURNSTILE_ORIGIN}`);
    expect(csp).toContain(`frame-src ${TURNSTILE_ORIGIN}`);
    expect(csp).toContain(`connect-src 'self' ${TURNSTILE_ORIGIN}`);
  });

  it("authorizes inline scripts by nonce, never by 'unsafe-inline'", () => {
    const csp = buildCsp("none", "nonce-value");
    expect(csp).toContain("'nonce-nonce-value'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it("adds 'unsafe-eval' under next dev, and nothing else moves", () => {
    vi.stubEnv("NODE_ENV", "production");
    const production = buildCsp("none", "abc123");
    vi.stubEnv("NODE_ENV", "development");

    expect(buildCsp("none", "abc123")).toBe(
      production.replace(
        "script-src 'self' 'nonce-abc123'",
        "script-src 'self' 'nonce-abc123' 'unsafe-eval'",
      ),
    );
    expect(production).not.toContain("'unsafe-eval'");
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});
