"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { useAppearance } from "@/components/appearance-context";

/**
 * Where a no-JS preference post returns to: this page, with the environment's prefix put
 * back, since the router's own path carries none (Q21).
 */
export function useReturnTo(): string {
  const basePath = useAppearance()?.basePath ?? "";
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const prefixed =
    basePath === "" || pathname === basePath || pathname.startsWith(`${basePath}/`)
      ? pathname
      : `${basePath}${pathname}`;
  return search === "" ? prefixed : `${prefixed}?${search}`;
}
