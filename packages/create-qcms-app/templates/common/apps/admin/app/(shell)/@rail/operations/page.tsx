import { OperationsAreaRail } from "./area-rail";

export default function OperationsRailSlot({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <OperationsAreaRail searchParams={searchParams} />;
}
