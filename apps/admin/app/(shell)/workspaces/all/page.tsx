import { redirect } from "next/navigation";

import { WORKSPACES_LIST_PATH } from "@/lib/site/workspaces";

/** The list is a Site configuration screen; this address is kept so old links still land on it. */
export default function AllWorkspacesPage(): never {
  redirect(WORKSPACES_LIST_PATH);
}
