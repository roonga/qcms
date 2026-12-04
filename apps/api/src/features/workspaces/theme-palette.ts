import { createRoute } from "@hono/zod-openapi";
import type { RouteHandler } from "@hono/zod-openapi";

import { deriveAppearance, matchFaces } from "@roonga/qcms-core";

import type { SliceRegistrar } from "../../app.js";
import type { Deps } from "../../deps.js";
import { errorResponses, jsonBody, withScopes } from "../../openapi.js";
import type { ApiEnv } from "../../openapi.js";
import { requireOpenWorkspace } from "./resolve.js";
import { ThemePaletteBody, ThemePaletteResponse, WorkspaceIdParam } from "./schema.js";

export const themePaletteRoute = createRoute({
  method: "post",
  path: "/workspaces/{id}/themes/palette",
  summary: "Four readable palettes from colours an author chose (Edit forms)",
  description:
    "Takes hex colours and a registry face, and answers the same strict derive result: the " +
    "four palettes the kernel builds from them, each pair moved where it would be too faint " +
    "to read, and the report of what moved. It makes no outbound fetch, reads no address, " +
    "stores nothing and carries no logo, so it is outside SEC-18 and outside the derive " +
    "flag: it is how a candidate swatch, an adjusted colour and a palette a browser read " +
    "from a screenshot are previewed before the author confirms them.",
  tags: ["workspace themes"],
  request: { params: WorkspaceIdParam, body: jsonBody(ThemePaletteBody) },
  responses: {
    200: {
      description: "Colours and a registry face; no logo and nothing saved",
      content: { "application/json": { schema: ThemePaletteResponse } },
    },
    ...errorResponses(400, 401, 403, 404, 409, 422),
  },
  ...withScopes("forms:write"),
});

export function makeThemePaletteHandler(
  deps: Deps,
): RouteHandler<typeof themePaletteRoute, ApiEnv> {
  return async (c) => {
    const workspaceId = c.req.valid("param").id;
    await requireOpenWorkspace(deps.databases.control, workspaceId);
    const asked = c.req.valid("json");
    const matched = matchFaces(asked.face);
    const derived = deriveAppearance({
      primary: asked.primary,
      ...(asked.secondary === undefined ? {} : { secondary: asked.secondary }),
      ...(asked.text === undefined ? {} : { text: asked.text }),
      ...(asked.background === undefined ? {} : { background: asked.background }),
      ...(asked.face === undefined ? {} : { fontFamily: asked.face }),
      ...(asked.pageTint === undefined ? {} : { pageTint: asked.pageTint }),
    });
    return c.json(
      {
        derived: {
          palettes: derived.palettes,
          face: derived.face,
          faceCandidates: [...matched.candidates],
          faceMatch: matched.kind,
          candidates: [asked.primary],
          pageTint: derived.pageTint,
          logoKey: null,
          corrections: derived.report.corrections.map((correction) => ({
            palette: correction.palette,
            token: correction.token,
            from: correction.from,
            to: correction.to,
          })),
          tintDropped: [...derived.report.tintDropped],
        },
      },
      200,
    );
  };
}

export const registerThemePalette: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(themePaletteRoute, makeThemePaletteHandler(deps));
};
