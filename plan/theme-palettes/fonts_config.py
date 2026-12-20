# -*- coding: utf-8 -*-
"""
Shared font registry - the single source of truth for fetch_fonts.py and build.py.
key must be a CSS-class-safe token (used as :root.font-<key> and the <select> value).
weights: which static weights to embed. Accessibility fonts get 400+700 (weight
matters for legibility); every other group gets 400 only to keep file size sane.
fallback: the shared tail the family falls back to, always ending in a CSS generic.
'src': 'google' -> fonts.gstatic.com via css2; 'opendyslexic' -> official OFL repo.
"""

# Three shared tails and no fourth. Each ends in a CSS generic, so a reader's own
# per-script preference answers last; two entries are positional, 'system-ui' never
# first (it resolves from the OS locale and short-circuits non-Latin text) and the
# emoji faces after the generic, being consulted per glyph.
SANS = ('ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", '
        '"Noto Sans", "Liberation Sans", Arial, sans-serif, "Apple Color Emoji", '
        '"Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"')
SERIF = 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif'
MONO = ('ui-monospace, SFMono-Regular, "SF Mono", Menlo, "Cascadia Code", "Roboto Mono", '
        'Consolas, "Liberation Mono", monospace')

FONTS = [
    # --- Accessibility (regular + bold) ---
    dict(key="atkinson",     family="Atkinson Hyperlegible", weights=[400, 700], group="Accessibility",  license="OFL-1.1",    src="google", fallback=SANS,
         note="designed for low vision"),
    dict(key="lexend",       family="Lexend",                weights=[400, 700], group="Accessibility",  license="OFL-1.1",    src="google", fallback=SANS,
         note="tuned for reading proficiency"),
    dict(key="opendyslexic", family="OpenDyslexic",          weights=[400, 700], group="Accessibility",  license="OFL-1.1",    src="opendyslexic", fallback=SANS,
         note="weighted letterforms for dyslexia"),
    # --- Popular (regular only) ---
    dict(key="inter",        family="Inter",       weights=[400], group="Popular", license="OFL-1.1",   src="google", fallback=SANS, note=""),
    # Upstream ships Roboto at ofl/roboto in google/fonts under OFL-1.1, and the
    # Apache-2.0 grant still covers copies in circulation: either grant may apply, so
    # a redistribution carries both texts.
    dict(key="roboto",       family="Roboto",      weights=[400], group="Popular", license="OFL-1.1 OR Apache-2.0", src="google", fallback=SANS, note=""),
    dict(key="opensans",     family="Open Sans",   weights=[400], group="Popular", license="OFL-1.1",   src="google", fallback=SANS, note=""),
    dict(key="lato",         family="Lato",        weights=[400], group="Popular", license="OFL-1.1",   src="google", fallback=SANS, note=""),
    dict(key="poppins",      family="Poppins",     weights=[400], group="Popular", license="OFL-1.1",   src="google", fallback=SANS, note=""),
    dict(key="montserrat",   family="Montserrat",  weights=[400], group="Popular", license="OFL-1.1",   src="google", fallback=SANS, note=""),
    # --- Playful & Kids (regular only) ---
    dict(key="andika",       family="Andika",       weights=[400], group="Playful & Kids", license="OFL-1.1", src="google", fallback=SANS, note="SIL, early-reader literacy"),
    dict(key="fredoka",      family="Fredoka",      weights=[400], group="Playful & Kids", license="OFL-1.1", src="google", fallback=SANS, note="rounded, friendly"),
    dict(key="baloo2",       family="Baloo 2",      weights=[400], group="Playful & Kids", license="OFL-1.1", src="google", fallback=SANS, note="chunky, playful"),
    dict(key="comicneue",    family="Comic Neue",   weights=[400], group="Playful & Kids", license="OFL-1.1", src="google", fallback=SANS, note="open Comic-Sans alternative"),
    dict(key="patrickhand",  family="Patrick Hand", weights=[400], group="Playful & Kids", license="OFL-1.1", src="google", fallback=SANS, note="casual handwriting"),
    # --- Traditional & Corporate (regular only) ---
    dict(key="merriweather",     family="Merriweather",     weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SERIF, note="professional serif"),
    dict(key="lora",             family="Lora",             weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SERIF, note="balanced serif"),
    dict(key="ptserif",          family="PT Serif",         weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SERIF, note="traditional serif"),
    dict(key="librebaskerville", family="Libre Baskerville", weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SERIF, note="formal Baskerville serif"),
    dict(key="ibmplexserif",     family="IBM Plex Serif",   weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SERIF, note="corporate serif"),
    dict(key="publicsans",       family="Public Sans",      weights=[400], group="Traditional & Corporate", license="OFL-1.1", src="google", fallback=SANS, note="US gov design-system neutral sans"),
    # --- Monospace (regular only) ---
    dict(key="jetbrainsmono", family="JetBrains Mono", weights=[400], group="Monospace", license="OFL-1.1", src="google", fallback=MONO,
         note="tall x-height, unambiguous 0/O and 1/l"),
    dict(key="geistmono",     family="Geist Mono",     weights=[400], group="Monospace", license="OFL-1.1", src="google", fallback=MONO,
         note="compact geometric monospace"),
]

# display order of optgroups
GROUP_ORDER = ["Accessibility", "Popular", "Playful & Kids", "Traditional & Corporate", "Monospace"]

def by_key(k):
    for f in FONTS:
        if f["key"] == k:
            return f
    return None
