import { SiteRail } from "@/components/site/site-rail";
import { loadSiteScreen, offersSharedLibrary } from "@/components/site/site-screen";

export default async function SiteAuditRailSlot() {
  const screen = await loadSiteScreen();
  if (screen.kind === "denied") return null;
  return <SiteRail current="siteAudit" offersLibrary={await offersSharedLibrary(screen.session)} />;
}
