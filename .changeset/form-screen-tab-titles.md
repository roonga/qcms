---
"create-qcms-app": patch
---

Keep the admin signed in while it is being used, and name the form in its tab titles (issue #1419).

- The scaffolded API exempts `/get-session` from better-auth's generic allowance. The BFF
  reads it once per render, and one shared bucket of a hundred reads with no ten-second gap
  refused the next one. The sign-in, two-factor and change-password rules are untouched.
- The scaffolded admin reads only better-auth's own absence answers, 200 with a null body
  and the mount's 401, as a sign-out. A throttled or failing read throws instead.
- Form screen tab titles name the form: the Forms area its draft title, else its slug;
  Operations its slug, as each area's rail and trail already do. A refused form read keeps
  the route id, and the name costs no upstream call.
