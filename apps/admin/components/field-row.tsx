import type { ComponentProps, ReactNode } from "react";

/** Fields side by side in equal cells, with the acts on them at their own width. */
export function FieldRow({
  actions,
  className,
  children,
  ...rest
}: ComponentProps<"div"> & { readonly actions?: ReactNode }) {
  return (
    <div
      {...rest}
      className={className === undefined ? "qcms-fieldrow" : `qcms-fieldrow ${className}`}
    >
      <div className="qcms-fieldrow__fields">{children}</div>
      {actions !== undefined && <div className="qcms-fieldrow__actions">{actions}</div>}
    </div>
  );
}
