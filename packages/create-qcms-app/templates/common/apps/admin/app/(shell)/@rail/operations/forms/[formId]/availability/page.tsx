import { OperationsFormRailSlot } from "../rail-slot";

/** The rail on one form's availability. */
export default function OperationsAvailabilityRail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <OperationsFormRailSlot params={params} searchParams={searchParams} />;
}
