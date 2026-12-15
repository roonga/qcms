import { beforeEach, describe, expect, it, vi } from "vitest";

const SESSION = {
  userId: "u_1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin",
  twoFactorEnabled: true,
  token: "tok_test",
};

const KEY = "a".repeat(64);

let signedIn = true;
let upstream: () => Response;
const calls: string[] = [];

vi.mock("@/lib/server/session", () => ({
  requireAdminSessionForRequest: () =>
    Promise.resolve(signedIn ? SESSION : new Response(null, { status: 303 })),
}));
vi.mock("@/lib/server/api", () => ({
  adminApiFetch: (_session: unknown, path: string) => {
    calls.push(path);
    return Promise.resolve(upstream());
  },
}));

const { GET } = await import("./route.ts");

function get(formId: string, key: string): Promise<Response> {
  return GET(new Request(`https://admin.example.test/forms/${formId}/logos/${key}`), {
    params: Promise.resolve({ formId, key }),
  });
}

function png(headers: Record<string, string> = {}): Response {
  return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
    status: 200,
    headers: { "content-type": "image/png", ...headers },
  });
}

async function observed(res: Response): Promise<unknown> {
  return { status: res.status, body: await res.text(), headers: [...res.headers.entries()].sort() };
}

beforeEach(() => {
  signedIn = true;
  calls.length = 0;
  upstream = () => png();
});

describe("the builder preview's logo route", () => {
  it("serves the API's bytes with its own fixed headers and none of the upstream's", async () => {
    upstream = () =>
      png({ "set-cookie": "x=1", etag: `"${KEY}"`, "cache-control": "public, max-age=86400" });
    const res = await get("frm_intake", KEY);

    expect(res.status).toBe(200);
    expect([...res.headers.entries()].sort()).toEqual([
      ["cache-control", "private, no-store"],
      ["content-type", "image/png"],
      ["x-content-type-options", "nosniff"],
    ]);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    );
    expect(calls).toEqual([`/forms/frm_intake/logos/${KEY}`]);
  });

  it("builds the upstream path from the encoded form id and a checked key", async () => {
    await get("frm_x/../../logos", KEY);
    expect(calls).toEqual([`/forms/frm_x%2F..%2F..%2Flogos/logos/${KEY}`]);
  });

  it("answers one 404 for every refusal, and asks the API nothing it need not", async () => {
    const answers: unknown[] = [];

    signedIn = false;
    answers.push(await observed(await get("frm_intake", KEY)));
    signedIn = true;
    for (const key of ["A".repeat(64), "a".repeat(63), `${KEY}/x`, "not-a-key"]) {
      answers.push(await observed(await get("frm_intake", key)));
    }
    expect(calls).toEqual([]);

    for (const status of [403, 404]) {
      upstream = () => new Response('{"error":{"code":"X"}}', { status });
      answers.push(await observed(await get("frm_intake", KEY)));
    }
    for (const type of ["image/svg+xml", "text/html", ""]) {
      upstream = () => new Response("<svg/>", { status: 200, headers: { "content-type": type } });
      answers.push(await observed(await get("frm_intake", KEY)));
    }

    expect(answers[0]).toMatchObject({ status: 404 });
    for (const answer of answers.slice(1)) expect(answer).toStrictEqual(answers[0]);
  });

  it("passes a JPEG and a WebP through as their own type", async () => {
    for (const type of ["image/jpeg", "image/webp"]) {
      upstream = () => new Response("x", { status: 200, headers: { "content-type": type } });
      expect((await get("frm_intake", KEY)).headers.get("content-type")).toBe(type);
    }
  });
});
