# Vendored dependencies

These files are bundled with `dsh-weather` so the Host entry has no bare import of
`@deepseek-ai/schemastery` when the plugin is installed from a local directory.

| File | Package | Version | License | Modification |
| --- | --- | --- | --- | --- |
| `schemastery.mjs` | `@deepseek-ai/schemastery` | 3.21.0 | MIT | `@deepseek-ai/cosmokit` import rewritten to `./cosmokit.js` |
| `cosmokit.js` | `@deepseek-ai/cosmokit` | 1.11.0 | MIT | None |
| `LICENSE.schemastery` | — | — | MIT | Original license text |
| `LICENSE.cosmokit` | — | — | MIT | Original license text |

The DSH runtime still supplies React to the client bundle; only this small Host
configuration-schema dependency is vendored.
