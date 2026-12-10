import { AccountRail } from "@/components/shell/account-rail";
import { requireAdminSession } from "@/lib/server/session";

export default async function SettingsRail() {
  await requireAdminSession();
  return <AccountRail current="account" />;
}
