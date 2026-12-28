"use client";

import { useAppearance } from "@/components/appearance-context";

/**
 * The logo, the brand name where there is one, and the form name. On a flow page this
 * is the page heading: no step draws the form title (`withoutLegacyFormTitle`).
 */
export function BrandMark({ formNameIsHeading = false }: { readonly formNameIsHeading?: boolean }) {
  const state = useAppearance();
  if (state === null) return null;
  const { brandName, formName, formLanguage, titleBrand, brandLogoSrc } = state;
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
          {...formLanguage}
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
