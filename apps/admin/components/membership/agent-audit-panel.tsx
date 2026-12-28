import { Alert } from "@/components/kit";
import { OperatorDateTime } from "@/components/operator-time";
import { t, tPlural } from "@/lib/i18n/en";
import {
  agentActionPlans,
  agentActLabel,
  agentFormLabel,
  agentScreenLabel,
  agentStepDetail,
  type AgentAuditNames,
} from "@/lib/membership/audit-wording";
import type { AgentAuditPage } from "@/lib/membership/types";

const COLUMNS = 7;

/* Audit human-confirmed acts using non-content facts only; never include answers, secrets, or authored
   text. */
export function AgentAuditPanel({
  audit,
  message,
  names,
}: {
  readonly audit: AgentAuditPage | undefined;
  readonly message: string | undefined;
  /** This workspace's groups and members, so a row's one id reads as the thing it named. */
  readonly names: AgentAuditNames;
}) {
  const plans = audit === undefined ? [] : agentActionPlans(audit.rows);
  return (
    <section
      aria-label={t("membership.audit.tab.assistant")}
      className="flex min-w-0 flex-col gap-3"
      data-testid="qcms-assistant-audit"
    >
      <p className="text-sm text-(--color-text-muted)">{t("membership.agentAudit.intro")}</p>

      {audit === undefined && (
        <Alert variant="error">
          {t("membership.agentAudit.loadFailed", { message: message ?? "" })}
        </Alert>
      )}

      {audit !== undefined &&
        (audit.rows.length === 0 ? (
          <p className="text-sm text-(--color-text-muted)">{t("membership.agentAudit.none")}</p>
        ) : (
          <>
            <p className="text-sm text-(--color-text-muted)">
              {t("membership.agentAudit.confirmedOnly")}
            </p>
            <p className="text-xs text-(--color-text-muted)">
              {tPlural(
                "membership.agentAudit.total.one",
                "membership.agentAudit.total.other",
                audit.total,
              )}
            </p>
            <div className="qcms-table qcms-table--wide min-w-0">
              <table>
                <caption className="qcms-visually-hidden">
                  {t("membership.agentAudit.table")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("membership.agentAudit.columnWhen")}</th>
                    <th scope="col">{t("membership.agentAudit.columnActor")}</th>
                    <th scope="col">{t("membership.agentAudit.columnKind")}</th>
                    <th scope="col">{t("membership.agentAudit.columnDetail")}</th>
                    <th scope="col">{t("membership.agentAudit.columnScreen")}</th>
                    <th scope="col">{t("membership.agentAudit.columnEnvironment")}</th>
                    <th scope="col">{t("membership.agentAudit.columnForm")}</th>
                  </tr>
                </thead>
                {plans.map((plan) => (
                  <tbody key={plan.proposalId} data-proposal={plan.proposalId}>
                    <tr>
                      <th scope="rowgroup" colSpan={COLUMNS} data-testid="qcms-agent-audit-plan">
                        {plan.heading}
                      </th>
                    </tr>
                    {plan.steps.map((row) => {
                      const detail = agentStepDetail(row.kind, row.detail, names);
                      const onForm =
                        agentFormLabel(row.formId, names) ?? t("membership.agentAudit.empty");
                      return (
                        <tr key={row.id}>
                          <td>
                            <OperatorDateTime iso={row.confirmedAt} />
                          </td>
                          <td>
                            {row.actorEmail ??
                              t("membership.agentAudit.unknownActor", { actor: row.actor })}
                          </td>
                          <td>{agentActLabel(row.kind)}</td>
                          <td>
                            {detail === undefined
                              ? t("membership.agentAudit.empty")
                              : t("membership.agentAudit.detail", {
                                  label: detail.label,
                                  value: detail.value,
                                })}
                          </td>
                          <td>{agentScreenLabel(row.screen)}</td>
                          <td>{row.environment ?? t("membership.agentAudit.empty")}</td>
                          <td>{onForm}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </>
        ))}
    </section>
  );
}
