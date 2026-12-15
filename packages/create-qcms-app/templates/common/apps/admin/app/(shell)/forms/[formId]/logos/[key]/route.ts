import { getFormLogo } from "@/lib/server/form-logo";
import { requireAdminSessionForRequest } from "@/lib/server/session";

/** One answer for a signed-out caller and every refusal, so the route says nothing about which keys exist. */
function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * The builder preview's logo, served from the admin's own origin so `img-src 'self'` holds.
 * `no-store`, so no copy outlives the grant the API checked.
 */
export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ formId: string; key: string }> },
): Promise<Response> {
  const session = await requireAdminSessionForRequest();
  if (session instanceof Response) return notFound();

  const { formId, key } = await context.params;
  const logo = await getFormLogo(session, formId, key);
  if (logo === undefined) return notFound();

  return new Response(logo.body, {
    status: 200,
    headers: {
      "content-type": logo.contentType,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
