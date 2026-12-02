import { OperationsFormRailSlot } from "../rail-slot";

/** The rail on one form's endpoints and their deliveries. */
export default function OperationsWebhooksRail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <OperationsFormRailSlot params={params} searchParams={searchParams} />;
}
