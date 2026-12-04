import { OperationsFormRailSlot } from "../../rail-slot";

/**
 * One collected response is not a rail row: the rail marks the Forms row, and the response's own
 * screen keeps the Responses tab selected.
 */
export default function OperationsResponseDetailRail({
  params,
}: {
  readonly params: Promise<{ formId: string; sessionId: string }>;
}) {
  return <OperationsFormRailSlot params={params} />;
}
