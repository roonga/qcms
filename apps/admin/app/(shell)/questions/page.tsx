import Link from "next/link";
import type { Metadata } from "next";

import { HeadingMarker } from "@/components/agent/heading-marker";
import { EmptyState } from "@/components/empty-state";
import { ListPager } from "@/components/list-pager";
import { Alert } from "@/components/kit";
import { QuestionsTable } from "@/components/questions/questions-table";
import { t, tPlural } from "@/lib/i18n/en";
import { clampedPage } from "@/lib/ops/paging";
import { pageMetadata } from "@/lib/page-title";
import { optionalProp } from "@/lib/questions/errors";
import { questionsPageHref, readQuestionListFilters } from "@/lib/questions/list-filters";
import { listQuestions } from "@/lib/server/questions";
import { requireAdminSession } from "@/lib/server/session";
import { currentWorkspaceId } from "@/lib/server/workspace-context";

/* The API exposes no updated timestamp; show the actual created date rather than inventing one. */

export function generateMetadata(): Metadata {
  return pageMetadata(t("questions.title"));
}

export default async function QuestionsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const filters = readQuestionListFilters(await searchParams);
  const { status, type, search, isFiltered } = filters;

  const request = {
    ...optionalProp("status", status),
    ...optionalProp("type", type),
    ...optionalProp("workspaceId", await currentWorkspaceId(session)),
    search,
  };
  const firstRead = await listQuestions(session, { ...request, page: filters.page });
  // A page past the end shows the last page; the total is known only after the first read.
  const clamp = firstRead.ok
    ? clampedPage(filters.page, firstRead.data.total, firstRead.data.pageSize)
    : undefined;
  const listed =
    clamp === undefined ? firstRead : await listQuestions(session, { ...request, page: clamp });
  const result = listed.ok ? { ok: true as const, data: listed.data.questions } : listed;

  return (
    <div className="flex flex-col gap-6">
      <div className="qcms-page-actionbar">
        <h1 className="sr-only">{t("questions.title")}</h1>
        {/* Offer creation once: the unfiltered empty panel owns it, while a filtered-empty list keeps the header
   action. */}
        {!(result.ok && result.data.length === 0 && !isFiltered) && (
          <HeadingMarker control="questions.create">
            <Link href="/questions/new" className="qcms-button-link">
              {t("questions.new")}
            </Link>
          </HeadingMarker>
        )}
      </div>

      {!result.ok && (
        <Alert variant="error">
          {t("questions.error.listFailed", { message: result.message })}
        </Alert>
      )}

      {result.ok &&
        result.data.length === 0 &&
        (isFiltered ? (
          <EmptyState
            heading={t("questions.empty.filtered")}
            testId="qcms-questions-empty"
            action={
              <Link href="/questions" className="qcms-button-link">
                {t("questions.filter.clear")}
              </Link>
            }
          />
        ) : (
          <EmptyState
            heading={t("questions.empty.title")}
            body={t("questions.empty.body")}
            testId="qcms-questions-empty"
            action={
              <Link href="/questions/new" className="qcms-button-link">
                {t("questions.new")}
              </Link>
            }
          />
        ))}

      {listed.ok && listed.data.questions.length > 0 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-(--color-text-muted)" data-testid="qcms-questions-total">
            {tPlural("questions.total.one", "questions.total.other", listed.data.total)}
          </p>
          <QuestionsTable rows={listed.data.questions} />
          <ListPager
            page={listed.data.page}
            pageSize={listed.data.pageSize}
            total={listed.data.total}
            label={t("questions.paging")}
            href={(target) => questionsPageHref(filters, target)}
            testId="qcms-questions-paging"
          />
        </div>
      )}
    </div>
  );
}
