---
"@roonga/qcms-db": minor
---

Add `qcms-db-environment update <name>`, which changes an existing environment's per-environment settings.

- It takes the settings flags `create` takes, parsed the same way, and runs under the migration credential only. A challenge provider other than `none` or `turnstile` is refused.
- `--reset <setting>[,<setting>...]` puts a setting back to the installation-wide value.
- Each changed value writes one SEC-15 `setting` row (`setting=environment.<setting> value=<v>`) to every active workspace's access audit, with actor `system`; an unchanged value writes none.
- `updateEnvironment`, `EnvironmentSettingsUpdate` and `ENVIRONMENT_CHALLENGE_PROVIDERS` are exported.
