import { OperationsFormRailSlot } from "../../rail-slot";

/**
 * One collected response is not a rail row: the rail marks the form, and the response's own
 * screen keeps the Responses tab selected.
 */
export default function OperationsResponseDetailRail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string; sessionId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <OperationsFormRailSlot params={params} searchParams={searchParams} />;
}
