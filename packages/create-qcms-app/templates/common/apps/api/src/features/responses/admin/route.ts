/**
 * Unflag carries `responses:erase` rather than a read scope, so response-mutating authority stays out of
 * `responses:read` and `responses:export`.
 */

import { createRoute } from "@hono/zod-openapi";

import type { SliceRegistrar } from "../../../app.js";
import type { Deps } from "../../../deps.js";
import { errorResponses, jsonBody, withScopes } from "../../../openapi.js";
import {
  makeEraseBatchHandler,
  makeEraseHandler,
  makeErasureScopeHandler,
  makeTombstoneHandler,
  makeExportHandler,
  makeGetResponseHandler,
  makeListErasuresHandler,
  makeListResponsesHandler,
  makeUnflagHandler,
} from "./handler.js";
import {
  EraseBatchBody,
  EraseBatchResponse,
  EraseBody,
  EraseResponse,
  ErasureScopeResponse,
  ErasuresResponse,
  TombstoneItem,
  ExportQuery,
  FormIdParam,
  FormResponseParams,
  ListErasuresQuery,
  ListResponsesQuery,
  ResponseDetailResponse,
  ResponseListResponse,
  FormSessionParams,
  UnflagResponse,
} from "./schema.js";

const tags = ["responses"];

export const listResponsesRoute = createRoute({
  method: "get",
  path: "/forms/{id}/responses",
  summary: "List submitted responses for a form (paginated, filterable) (admin)",
  tags,
  request: { params: FormIdParam, query: ListResponsesQuery },
  responses: {
    200: {
      description: "A page of submitted responses (erased sessions excluded)",
      content: { "application/json": { schema: ResponseListResponse } },
    },
    ...errorResponses(400, 401),
  },
  ...withScopes("responses:read"),
});

export const getResponseRoute = createRoute({
  method: "get",
  path: "/forms/{id}/responses/{sessionId}",
  summary: "Read one response: locked answers, audit ledger, content hash (admin)",
  tags,
  request: { params: FormResponseParams },
  responses: {
    200: {
      description: "The response detail with its append-only answer ledger",
      content: { "application/json": { schema: ResponseDetailResponse } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:read"),
});

export const exportRoute = createRoute({
  method: "get",
  path: "/forms/{id}/export",
  summary: "Export submitted responses as CSV or JSON (streamed) (admin)",
  tags,
  request: { params: FormIdParam, query: ExportQuery },
  responses: {
    // No body schema: a content-typed response would not permit the raw stream.
    200: {
      description: "The export stream (text/csv or application/json; erased sessions excluded)",
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:export"),
});

export const eraseRoute = createRoute({
  method: "post",
  path: "/forms/{id}/responses/{sessionId}/erase",
  summary: "Erase a session's response (ADR-17); returns the tombstone (idempotent) (admin)",
  tags,
  request: {
    params: FormSessionParams,
    body: jsonBody(EraseBody),
  },
  responses: {
    200: {
      description: "The erasure tombstone (existence without content)",
      content: { "application/json": { schema: EraseResponse } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:erase"),
});

export const eraseBatchRoute = createRoute({
  method: "post",
  path: "/forms/{id}/responses/erase-batch",
  summary: "Erase several sessions' responses in one act; one audit row per response (admin)",
  description:
    "The erasure of each listed session, as the single erase performs it (ADR-17), in one " +
    "transaction: every session is erased or none is. A session id the form does not hold " +
    "in the selected environment refuses the whole act with 404 and erases nothing. Each " +
    "erased response writes its own audit row. An already-erased session is reported with " +
    "`alreadyErased` and changes nothing.",
  tags,
  request: {
    params: FormIdParam,
    body: jsonBody(EraseBatchBody),
  },
  responses: {
    200: {
      description: "One tombstone per listed session, in the order given",
      content: { "application/json": { schema: EraseBatchResponse } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:erase"),
});

export const erasureScopeRoute = createRoute({
  method: "get",
  path: "/forms/{id}/responses/{sessionId}/erasure-scope",
  summary:
    "Which environment an erasure acts in, and where else this subject has something (admin)",
  description:
    "An erasure acts in the selected environment only (ADR-17, Q7). This read says " +
    "which other environments in the live set hold something for the same subject " +
    "identifier, narrowed to the ones the caller may erase in, so the screen can offer " +
    "to repeat the erasure there - each repetition its own confirmed act in its own " +
    "environment. It returns existence and never content, and it erases nothing. Once the " +
    "session is erased in the selected environment it also returns that tombstone, the " +
    "same content-free record the erase act returns, so an eraser reopening the response " +
    "sees it without the installation-wide erasure log.",
  tags,
  request: { params: FormSessionParams },
  responses: {
    200: {
      description: "The selected environment and the other environments to offer",
      content: { "application/json": { schema: ErasureScopeResponse } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:erase"),
});

export const tombstoneRoute = createRoute({
  method: "get",
  path: "/forms/{id}/responses/{sessionId}/tombstone",
  summary: "The erasure tombstone of one response, for anyone who may open it (admin)",
  description:
    "The content-free record an erasure leaves (ADR-17), read through the response read " +
    "cell so that anyone who could open the response sees why it is gone. It reads no " +
    "answer and writes no audit row. 404 while the response is not erased.",
  tags,
  request: { params: FormSessionParams },
  responses: {
    200: {
      description: "The tombstone",
      content: { "application/json": { schema: TombstoneItem } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:read"),
});

export const listErasuresRoute = createRoute({
  method: "get",
  path: "/erasures",
  summary: "List erasure tombstones (compliance evidence) (admin)",
  tags,
  request: { query: ListErasuresQuery },
  responses: {
    200: {
      description: "The erasure tombstones, newest first",
      content: { "application/json": { schema: ErasuresResponse } },
    },
    ...errorResponses(400, 401),
  },
  ...withScopes("responses:read"),
});

export const unflagRoute = createRoute({
  method: "post",
  path: "/forms/{id}/responses/{sessionId}/unflag",
  summary: "Release a withheld (flagged) response's outbox event (admin)",
  tags,
  request: { params: FormSessionParams },
  responses: {
    200: {
      description: "Whether this call released the withheld response.submitted event",
      content: { "application/json": { schema: UnflagResponse } },
    },
    ...errorResponses(400, 401, 404),
  },
  ...withScopes("responses:erase"),
});

/** `registerAdminAuth` must precede this in the admin bucket so its gate runs first. */
export const registerAdminResponses: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(listResponsesRoute, makeListResponsesHandler(deps));
  group.openapi(getResponseRoute, makeGetResponseHandler(deps));
  group.openapi(exportRoute, makeExportHandler(deps));
  group.openapi(eraseRoute, makeEraseHandler(deps));
  group.openapi(eraseBatchRoute, makeEraseBatchHandler(deps));
  group.openapi(erasureScopeRoute, makeErasureScopeHandler(deps));
  group.openapi(tombstoneRoute, makeTombstoneHandler(deps));
  group.openapi(listErasuresRoute, makeListErasuresHandler(deps));
  group.openapi(unflagRoute, makeUnflagHandler(deps));
};
