import { redirect } from "next/navigation";

import { NEW_WORKSPACE_PATH } from "@/lib/site/workspaces";

/** New workspace is a Site configuration screen; this address is kept so old links still land on it. */
export default function NewWorkspacePage(): never {
  redirect(NEW_WORKSPACE_PATH);
}
