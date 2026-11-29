/**
 * The workspace the open screen belongs to, as a screen about one workspace or one form reports
 * it. The top bar was rendered from the remembered cookie, so the switcher reads this to name
 * the screen's workspace without asking the server to render the page again.
 */

let routeWorkspace: string | undefined;
const listeners = new Set<() => void>();

export function setRouteWorkspace(workspaceId: string): void {
  if (routeWorkspace === workspaceId) return;
  routeWorkspace = workspaceId;
  for (const listener of listeners) listener();
}

export function subscribeRouteWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function routeWorkspaceSnapshot(): string | undefined {
  return routeWorkspace;
}

export function serverRouteWorkspace(): string | undefined {
  return undefined;
}
