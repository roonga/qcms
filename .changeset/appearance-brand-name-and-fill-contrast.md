---
"@roonga/qcms-core": minor
---

Carry a brand name on an appearance, and stop measuring a brand fill against the page
(Code Owner, issue #1571).

`Appearance` gains an optional `brandName`, 1 to 60 characters, so a form can name the
organisation the respondent page is for in place of the deployment's own name, which still
stands in where a form sets none. It is
validated by the same schema as the rest of the look, frozen with the version, and
carried through a theme apply, an import, a version freeze and the assistant's appearance
edit, which preserves it and never offers it: the wording is the author's.

`primary` against `background` and `primary` against `surface` leave `NON_TEXT_PAIRS`. A
brand fill no longer has to reach 3:1 against the page or a card, so `deriveAppearance`
keeps a dark accent an author declares instead of lightening it and flipping its label to
black. The label on the fill is unchanged and still has to reach 4.5:1, 7:1 in high
contrast, so a button a respondent can read is still guaranteed; what is no longer
guaranteed is that the button stands out from the page, which the Code Owner accepts as
the author's call. Controls that depend on a visible edge moved to `--color-focus-ring`,
which is still measured.

Two shipped themes carried palettes derived under the old rule and are re-derived from
the same accents: harbor dark and plum dark and dark high contrast keep the accent they
declare and read white on it.
