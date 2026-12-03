import { SiteRail } from "@/components/site/site-rail";
import { loadSiteScreen, offersSharedLibrary } from "@/components/site/site-screen";

export default async function WorkspacesListRailSlot() {
  const screen = await loadSiteScreen();
  if (screen.kind === "denied") return null;
  return (
    <SiteRail current="workspaces" offersLibrary={await offersSharedLibrary(screen.session)} />
  );
}
