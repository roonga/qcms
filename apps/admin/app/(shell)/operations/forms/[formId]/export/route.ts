import type { NextRequest } from "next/server";

import type { ExportFilterField } from "@/lib/ops/export";
import {
  EXPORT_ENVIRONMENT_NOTICE,
  EXPORT_ENVIRONMENT_PARAM,
  EXPORT_UNCONFIRMED_NOTICE,
  exportExtension,
  exportFilename,
  parseExportFilters,
} from "@/lib/ops/export";
import { confirmEnvironment } from "@/lib/environment";
import { formContextHref } from "@/lib/ops/form-contexts";
import { requestEnvironment } from "@/lib/server/api";
import { exportResponses } from "@/lib/server/responses";
import { requireAdminSessionForRequest } from "@/lib/server/session";

/* Forward export bytes unbuffered: answers must not enter React payloads or logs, and BOM/CRLF bytes must
   survive. */
export async function GET(
  request: NextRequest,
  context: { readonly params: Promise<{ formId: string }> },
): Promise<Response> {
  const session = await requireAdminSessionForRequest();
  if (session instanceof Response) return session;

  const { formId } = await context.params;
  const query = request.nextUrl.searchParams;
  // A GET acts in the cookie's environment, so a switch in another tab must not export from a different one.
  const shown = query.get(EXPORT_ENVIRONMENT_PARAM) || undefined;
  const current = await requestEnvironment(session);
  const environment = confirmEnvironment(shown, current);
  if (!environment.ok) {
    const notice =
      shown === undefined || current.status === "unknown"
        ? EXPORT_UNCONFIRMED_NOTICE
        : EXPORT_ENVIRONMENT_NOTICE;
    // Relative, so a proxy that rewrites Host cannot turn it into the internal origin.
    return new Response(null, {
      status: 303,
      headers: { location: `${formContextHref(formId, "responses")}?notice=${notice}` },
    });
  }
  const format = query.get("format") === "json" ? "json" : "csv";
  // Projection is not a narrowing filter; an invalid value can safely use the API default.
  const shape = query.get("shape") === "wide" ? "wide" : "long";

  const parsed = parseExportFilters(query);
  if (!parsed.ok) return invalidFilters(parsed.invalid, parsed.zone);

  const upstream = await exportResponses(session, formId, { format, shape, ...parsed.filters });

  if (!upstream.ok) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: contentHeaders(upstream),
    });
  }

  const headers = contentHeaders(upstream);
  // Choose the extension from the response: long CSV exports with repeating groups arrive as ZIP archives.
  headers.set(
    "content-disposition",
    `attachment; filename="${exportFilename(
      formId,
      environment.environment,
      { format, shape, version: parsed.filters.version ?? "", from: "", to: "" },
      exportExtension(format, upstream.headers.get("content-type")),
    )}"`,
  );
  return new Response(upstream.body, { status: 200, headers });
}

/* Match the upstream error envelope and language; no rendered surface exists here to localize separately. */
function invalidFilters(invalid: readonly ExportFilterField[], zone: string): Response {
  const body = {
    error: {
      code: "INVALID_QUERY",
      message: `Nothing was exported. ${invalid.map((field) => expectedShape(field, zone)).join(" ")}`,
      details: { invalid },
    },
  };
  return new Response(JSON.stringify(body), {
    status: 400,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function expectedShape(field: ExportFilterField, zone: string): string {
  if (field === "version") return "version must be a positive whole number.";
  if (zone !== "UTC") {
    const edge = field === "from" ? "begins" : "ends";
    return `${field} must be a whole day in ${zone} (YYYY-MM-DD), or the instant that day ${edge} there.`;
  }
  const edge =
    field === "from"
      ? "the instant it begins (YYYY-MM-DDT00:00:00.000Z)"
      : "the instant it ends (YYYY-MM-DDT23:59:59.999Z)";
  return `${field} must be a whole UTC day (YYYY-MM-DD), or ${edge}.`;
}

function contentHeaders(upstream: Response): Headers {
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType !== null) headers.set("content-type", contentType);
  const contentLength = upstream.headers.get("content-length");
  if (contentLength !== null) headers.set("content-length", contentLength);
  return headers;
}
