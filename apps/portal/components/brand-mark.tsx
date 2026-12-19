"use client";

import { useAppearance } from "@/components/appearance-context";

/**
 * The logo, the brand name where there is one, and the form name. No compiled step
 * carries the form title any more, so on a flow page this is the page heading
 * (issue #1571, Code Owner).
 */
export function BrandMark({ formNameIsHeading = false }: { readonly formNameIsHeading?: boolean }) {
  const state = useAppearance();
  if (state === null) return null;
  const { brandName, formName, titleBrand, brandLogoSrc } = state;
  const FormName = formNameIsHeading ? "h1" : "span";
  return (
    <span className="qcms-brand" data-testid="brand-mark">
      {brandLogoSrc === undefined ? null : (
        <img className="qcms-brand__logo" src={brandLogoSrc} alt="" />
      )}
      {brandName === undefined ? null : (
        <span className="qcms-brand__name" data-testid="brand-name">
          {brandName}
        </span>
      )}
      {formName === undefined ? null : (
        <FormName
          className={brandName === undefined ? "qcms-brand__name" : "qcms-brand__form"}
          data-testid="form-name"
        >
          {formName}
        </FormName>
      )}
      {brandName === undefined && formName === undefined ? (
        <span className="qcms-brand__name">{titleBrand}</span>
      ) : null}
    </span>
  );
}
