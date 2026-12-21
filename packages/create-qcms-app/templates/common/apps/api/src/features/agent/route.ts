import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";

import type { SliceRegistrar } from "../../app.js";
import type { Deps } from "../../deps.js";
import { errorResponses, jsonBody, withScopes, type ApiEnv } from "../../openapi.js";
import { clientAddress } from "../../client-address.js";
import { rateLimit } from "../../rate-limit.js";
import { FormIdParam } from "../forms/schema.js";
import {
  makeAcceptProposalHandler,
  makeAgentChangesHandler,
  makeAssistHandler,
  makeHeldCardHandler,
  makeScreenAssistHandler,
} from "./handler.js";
import {
  AcceptProposalBody,
  AcceptProposalResponse,
  AgentChangesResponse,
  AssistBody,
  HeldCardBody,
  ScreenAssistBody,
} from "./schema.js";

const tags = ["forms"];

export const assistRoute = createRoute({
  method: "post",
  path: "/forms/{id}/draft/assist",
  summary: "Ask the draft assistant for a proposal; streams progress as SSE (admin, flag-gated)",
  description:
    "One agent turn over the form's current draft. The response is a `text/event-stream` of " +
    "assist events; the terminal `proposal` event carries the proposed draft, any proposed new " +
    "questions, a rationale, and the advisory publish issues the server computed for it. " +
    "The agent can never publish: accepting a proposal stores a draft and unpublished question " +
    "drafts, and a human publishes them.",
  tags,
  request: {
    params: FormIdParam,
    body: jsonBody(AssistBody),
  },
  responses: {
    // No content schema: the handler returns a raw SSE Response.
    200: { description: "Server-sent event stream of assist events" },
    ...errorResponses(400, 401, 404, 409, 429),
  },
  ...withScopes("forms:write"),
});

/**
 * Its own route rather than a field on the draft save: accept needs `questions:write`,
 * and the gated mount keeps a second question-creation path out of a default build.
 */
export const acceptProposalRoute = createRoute({
  method: "post",
  path: "/forms/{id}/draft/assist/accept",
  summary:
    "Accept an agent proposal: save the draft and create its new questions (admin, flag-gated)",
  description:
    "Requires the single-use `x-qcms-agent-accept` token the proposing turn minted for its " +
    "apply-draft step, bound to the caller, the form and the proposal, for ten minutes; a " +
    "missing, forged, foreign, expired or replayed token is refused with nothing written. " +
    "Stores the accepted draft with agent provenance, writes one `control.agent_actions` row " +
    "for the accept, and materialises the proposal's new " +
    "question definitions as UNPUBLISHED question drafts in the library, in one transaction. " +
    "Each definition passes the same kernel and authoring-boundary validation " +
    "`POST /admin/questions` applies; a refused definition fails the whole accept and nothing " +
    "is written. Publishing the created drafts stays a separate human act (ADR-25).",
  tags,
  request: {
    params: FormIdParam,
    body: jsonBody(AcceptProposalBody),
  },
  responses: {
    200: {
      description: "The saved draft, its advisory issues, and the question drafts created",
      content: { "application/json": { schema: AcceptProposalResponse } },
    },
    ...errorResponses(400, 401, 403, 404, 409, 422),
  },
  ...withScopes("forms:write", "questions:write"),
});

/**
 * The turn for a screen with no form in its route. The browser sends a screen id and the
 * route's own ids and never context content: the API builds the screen's facts itself,
 * under the caller's own grants, from a strict schema that carries no respondent answer.
 */
export const screenAssistRoute = createRoute({
  method: "post",
  path: "/assist",
  summary: "Ask the assistant about one admin screen; streams progress as SSE (admin, flag-gated)",
  description:
    "One agent turn on the screen the body names. The screen's registry row decides which " +
    "context is built and which read tools the turn may use; the context builder checks the " +
    "screen's own authorisation cell before it reads anything. The response is a " +
    "`text/event-stream` of assist events.",
  tags,
  request: {
    body: jsonBody(ScreenAssistBody),
  },
  responses: {
    // No content schema: the handler returns a raw SSE Response.
    200: { description: "Server-sent event stream of assist events" },
    ...errorResponses(400, 401, 403, 404, 429),
  },
  ...withScopes("forms:read"),
});

export const heldCardRoute = createRoute({
  method: "post",
  path: "/forms/{id}/draft/proposed/card",
  summary: "Mint the card that saves a held proposal to the question library (admin, flag-gated)",
  description:
    "Reads the builder's held proposal and the hold token a turn signed over it, bound to the " +
    "caller and the form. Repeats every propose-time check against the library and the draft as " +
    "they stand, then returns an ordinary plan card with a ten-minute proposal token and one " +
    "draft edit token per placement. It runs nothing and writes nothing: the library writes run " +
    "only from Confirm on that card, through the `question.*` routes.",
  tags,
  request: {
    params: FormIdParam,
    body: jsonBody(HeldCardBody),
  },
  responses: {
    // No content schema: the card is the `plan` event's own shape, which the admin already reads.
    200: { description: "The plan card and the placements' edit tokens; nothing has run" },
    ...errorResponses(400, 401, 403, 404, 409, 429),
  },
  ...withScopes("forms:write"),
});

/** Mounted whatever the flag, so the wizard reads one shape; with the flag off no new change is recorded. */
export const agentChangesRoute = createRoute({
  method: "get",
  path: "/forms/{id}/draft/agent-changes",
  summary: "What the agent changed in the draft since the last publish (admin)",
  description:
    "The cumulative agent change since the last human-reviewed revision, which is the " +
    "newest published version: that version and the open draft for the publish wizard to " +
    "diff, and one entry per recorded agent change, naming by id the draft elements it " +
    "touched (null for a row recorded without them). Read from `control.agent_actions` " +
    "alone, never from the draft row's `agentAssisted` flag.",
  tags,
  request: { params: FormIdParam },
  responses: {
    200: {
      description: "The diff base, the draft and the agent changes recorded since",
      content: { "application/json": { schema: AgentChangesResponse } },
    },
    ...errorResponses(400, 401, 403, 404),
  },
  ...withScopes("forms:read"),
});

export const registerAgentChanges: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(agentChangesRoute, makeAgentChangesHandler(deps));
};

/**
 * One key across every assist route (Q19), so ten turns a minute is the caller's whole
 * budget rather than one budget per route.
 */
function assistLimiter(deps: Deps) {
  const { windowMs, max } = deps.config.rateLimit.agentAssist;
  return rateLimit({
    store: deps.rateLimitStore,
    windowMs,
    max,
    keyFor: (c) => {
      // The address fallback keeps the key total when a principal is missing.
      const principal = (c as Context<ApiEnv>).get("adminPrincipal");
      return `rl:agent-assist:${principal?.userId ?? clientAddress(c)}`;
    },
  });
}

export const registerFormsAssist: SliceRegistrar = (group, deps: Deps): void => {
  if (deps.config.agent.provider === "none") return;
  // Hono matches a `use` path exactly unless it ends in `*`, so this bounds turns and
  // deliberately not accepts, which make no upstream provider call. One limiter instance
  // on both turn routes is what makes the per-principal key shared rather than parallel.
  const limiter = assistLimiter(deps);
  group.use("/forms/:id/draft/assist", limiter);
  group.use("/assist", limiter);
  // It makes no provider call, but it mints a proposal token outside a turn, so it spends the turn budget.
  group.use("/forms/:id/draft/proposed/card", limiter);
  group.openapi(assistRoute, makeAssistHandler(deps));
  group.openapi(screenAssistRoute, makeScreenAssistHandler(deps));
  group.openapi(acceptProposalRoute, makeAcceptProposalHandler(deps));
  group.openapi(heldCardRoute, makeHeldCardHandler(deps));
};
