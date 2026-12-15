import { createRoute } from "@hono/zod-openapi";
import { z } from "@hono/zod-openapi";

import type { SliceRegistrar } from "../../app.js";
import type { Deps } from "../../deps.js";
import { errorResponses, withScopes } from "../../openapi.js";
import {
  makeServeFormLogoHandler,
  makeServeLogoHandler,
  makeTakeDownLogoHandler,
} from "./handler.js";

export const LogoKeyParam = z.object({
  key: z.string().openapi({ param: { name: "key", in: "path" }, example: "a".repeat(64) }),
});

export const LogoTakedownResponse = z
  .object({
    logoKey: z.string().openapi({ example: "a".repeat(64) }),
    /** Themes whose `logoKey` named these bytes and now name none. */
    themesCleared: z.number().int().nonnegative().openapi({ example: 1 }),
  })
  .openapi("LogoTakedownResponse");

export const serveLogoRoute = createRoute({
  method: "get",
  path: "/logos/{key}",
  summary: "Serve a stored raster logo by its content key (no session)",
  description:
    "Answers an unauthenticated respondent through the portal, which serves the bytes " +
    "from its own origin so SEC-9's `img-src 'self'` holds. The key is the SHA-256 of the " +
    "bytes, so the content is immutable and the address unguessable. Only a PNG, JPEG or " +
    "WebP already in the immutable logo store is served, with the type it was sniffed as " +
    "at upload and `X-Content-Type-Options: nosniff`. Anything else, a malformed key " +
    "included, is the same 404: the route is no oracle for which keys exist.",
  tags: ["responses"],
  request: { params: LogoKeyParam },
  responses: {
    // No body schema: a content-typed response would not permit the raw bytes.
    200: { description: "The logo bytes, with their stored content type" },
    ...errorResponses(404),
  },
  ...withScopes("responses:read"),
});

export const FormLogoParams = z.object({
  id: z
    .string()
    .openapi({ param: { name: "id", in: "path" }, example: "frm_01J0000000000000000000000" }),
  key: z.string().openapi({ param: { name: "key", in: "path" }, example: "a".repeat(64) }),
});

export const serveFormLogoRoute = createRoute({
  method: "get",
  path: "/forms/{id}/logos/{key}",
  summary: "Serve a logo bound to this form, for the builder preview",
  description:
    "Read forms in the form's workspace. Serves the stored bytes only where the key is " +
    "the form's draft logo, one of its versions' logos or the logo of a theme in the " +
    "form's own workspace; a key bound only elsewhere, an unbound or taken-down key and a " +
    "malformed one are the same 404. `Cache-Control: private, no-store`, so no copy " +
    "outlives the grant. The admin app serves the bytes from its own origin, so its " +
    "`img-src 'self'` holds.",
  tags: ["forms"],
  request: { params: FormLogoParams },
  responses: {
    200: { description: "The logo bytes, with their stored content type" },
    ...errorResponses(401, 403, 404),
  },
  ...withScopes("forms:read"),
});

export const takeDownLogoRoute = createRoute({
  method: "delete",
  path: "/logos/{key}",
  summary: "Take a stored logo down (Site administrator)",
  description:
    "Site administrator only, and no workspace grant reaches it: the bytes are stored " +
    "site-wide and a takedown removes them for every workspace at once. The key is " +
    "cleared off every theme that named it and the bytes are deleted, so a draft, a " +
    "version or a theme still holding the key is served the same 404 an unknown key is. " +
    "One `logo` row goes to the site audit, mirrored into each workspace whose themes " +
    "lost it. The digest is recorded, so the same image may never be uploaded again.",
  tags: ["workspaces"],
  request: { params: LogoKeyParam },
  responses: {
    200: {
      description: "The key that is gone, and how many themes stopped naming it",
      content: { "application/json": { schema: LogoTakedownResponse } },
    },
    ...errorResponses(401, 403, 404, 409),
  },
  ...withScopes("forms:write"),
});

export const registerLogos: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(serveLogoRoute, makeServeLogoHandler(deps));
};

/** The admin half, mounted on the admin surface alone. */
export const registerAdminLogos: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(serveFormLogoRoute, makeServeFormLogoHandler(deps));
  group.openapi(takeDownLogoRoute, makeTakeDownLogoHandler(deps));
};
