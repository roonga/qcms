---
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-core": minor
"@roonga/qcms-ui": minor
---

Give a `number` question a decimal-place scale (task 124, the decimals Note on ADR-32).

`constraints.decimalPlaces` is 1 to 6 places, optional and absent rather than defaulted:
`0` is refused because `integer: true` stays the one spelling of a whole number, and parse
refuses the two together (`DECIMAL_PLACES_WITH_INTEGER`) and refuses a `min` or `max`
finer than the scale (`BOUND_EXCEEDS_DECIMAL_PLACES`), the HTML step base being `min` when
present. `validateAnswer` fails with `TOO_MANY_DECIMAL_PLACES` on the test
`Number(value.toFixed(n)) === value`; multiplying by a power of ten is wrong on doubles and
is not used. The check refuses and never repairs, and above about 2^46 it cannot refuse at
all, no finer value being representable there.

Storage does not move: a value stays a finite IEEE double and a stored `12.5` is exported
as `12.5`. `decimalPlaces` joins the canonical validation-message key set, after `integer`,
so an author can word the refusal.

The compiler emits the scale as `step` (`0.01` for two places), an existing prop of the
strict `NumberField` schema, and compiles no `formatOptions`. The renderer derives
`maximumFractionDigits` from `step`, so a scaled field shows its own places instead of the
`Intl.NumberFormat` default of three, and states a maximum rather than a minimum, so a
value shows as typed rather than padded. The no-JS `<input type="number">` carries the same
`step`.
