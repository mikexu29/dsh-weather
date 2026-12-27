# Changelog

All notable changes to `dsh-weather` are documented here.

## 0.5.0 — 2026-12-27

### Added

- Config and settings option `temperatureUnit`: `celsius` (default) or `fahrenheit`. It applies to the sidebar widget, `/weather` block, tool report, conversation card, and both providers.
- Unit conversion happens only at report output; cached and upstream data stay in Celsius, so switching units does not trigger new upstream requests.
- Compact sidebar row now shows today's low/high with current temperature in parentheses, e.g. `-5 ~ 3℃ (-2.7℃)`, followed by a coloured air-quality grade.
- AQI grading: 优/良 green (0–100), 轻度/中度污染 yellow (101–200), 重度/严重污染 red (>200); missing AQI (Open-Meteo) shows a neutral `—`.
- Expanded widget stats also show the coloured AQI grade.

### Changed

- Temperature displays use `℃` / `℉` consistently; code-block table temperature column widened for Fahrenheit decimals.
- The `/weather` compact cards use tight ranges when needed; headers and byte alignment remain tested.
- Tests cover unit conversion, cached no-refetch on unit switch, both rendering paths in Fahrenheit, AQI thresholds and null AQI.

## 0.4.2 — 2026-12-27

### Changed

- The bottom-left weather widget now defaults to a single compact row showing location, current condition and temperature. Clicking the row expands the full detail card (humidity/wind/AQI, today and next three days); clicking the location header or the `▴` collapse button returns to the row. The refresh button remains separate and does not toggle expansion.
- Loading state uses the same compact-row placeholder to avoid a layout jump.
- Added `aria-expanded`, descriptive labels and visible focus styles for the summary/toggle controls.
- Client tests cover the default collapsed row and the expanded detail tree; rendered with real React 18 for both states.

## 0.4.1 — 2026-12-27

### Fixed

- Removed the bare runtime import of `@deepseek-ai/schemastery` from `lib/config.js`. With a plugin loaded directly from a local directory, Node resolves bare imports from the source directory and could not find the host-bundled copy after restart, causing `ERR_MODULE_NOT_FOUND` and the plugin failing to activate.
- Vendored the MIT-licensed Schemastery 3.21.0 and Cosmokit 1.11.0 sources under `lib/vendor/` (import rewritten to `./cosmokit.js`); `Config` remains a native Schemastery graph, so DSH settings and `configForms` keep working.
- Verified by a cold `import('./lib/index.js')` directly from the source directory without loader hooks, and by `cordis_inspect Config` reporting `status: schema` with all four volatile fields.

## 0.4.0 — 2026-12-27

### Added

- Configurable weather source: **China Weather Network** or **Open-Meteo** (`provider`). The settings page switches source; `/weather`, the `weather` tool, the widget and the HTTP API all use the selected source.
- Open-Meteo adapter: geocoding, 16-day forecast, WMO code localisation, wind direction/speed mapping, and CC BY 4.0 attribution.
- Shared upstream guard (`lib/upstream-guard.js`): global and per-origin concurrency caps, per-origin pacing, bounded queue with timeout, immediate circuit break for 429/503 with `Retry-After`, exponential cooldown, single probe recovery, and stale-cache fallback with a warning.
- City-search single-flight: concurrent searches for the same keyword share one upstream request.
- Bounded LRU cache (1000 entries) with 6-hour stale report fallback and 12-hour location fallback; cache keys are isolated by provider.
- `/weather` code block redesigned: current-condition hero row, today summary, three-day mini cards matching the sidebar widget, remaining 12 days in a table, source attribution and disclaimer.
- `NOTICE.md` with copyright and teaching/research-only disclaimer; same notice appears in settings and in `/weather`/tool output.
- Guard tests and Open-Meteo fixtures/tests.

### Changed

- `weather` tool and `/weather` command descriptions mention both providers; report includes `provider`, `sourceUrl`, and provider-specific `timezone`.
- Client labels no longer hard-code China Weather Network; tool/widget timestamps follow the report timezone.
- When the user selects a city while Open-Meteo is active, the stored location is the city name (not a 9-digit China Weather Network code); switching an existing 9-digit location to Open-Meteo migrates it to the resolved city name when available.
- `package.json` version 0.4.0; `NOTICE.md` added to package files.

### Security / reliability

- The guard is deliberately **not** a network-layer DDoS defence; it protects upstream providers from load caused by this plugin through shared caching, single-flight, pacing and circuit breaking. See README.

## 0.3.0 — 2026-12-27

### Breaking changes

- Weather data source switched from Open-Meteo to **China Weather Network** (weather.com.cn). Coordinates are still accepted but are reverse-geocoded to a China Weather Network city code.

### Added

- `/weather` command now returns a complete widget-style code block (boxed, aligned for monospace), including current conditions, today, and the next 15 days.
- Persistent bottom-left weather widget (registered in `sidebar.footer.action`, in flow above the DSH console button so it never covers sidebar sessions) showing current location, today's weather, and the next three days.
- `conversation.chat.commandview` renderer for the `weather` command (displays the full widget block without collapsing).
- Host HTTP routes: `/dsh-weather/api/widget` and `/dsh-weather/api/cities`.
- Settings page: city search via China Weather Network, widget toggle, refresh interval.
- Plugin display metadata: `locale/en.json`, `locale/zh.json`, `icon.svg`, `LICENSE`, `CHANGELOG.md`.
- Market-ready package structure with fixed-fixture tests (`node --test "test/*.test.mjs"`).

### Changed

- Report structure aligned with China Weather Network fields (`weatherText`, `tempMax`, `tempMin`, `windDirection`, `windLevel`, `updatedAt`, …).
- Tool card redesigned for the new report (no precipitation chart or UV / sunrise data, which China Weather Network pages do not expose in the parsed pages).
- Config schema now uses volatile fields: `location`, `showWidget`, `refreshMinutes`.
- `engines.dsh` now declares `^0.4.0-rc.1`.

### Removed

- Open-Meteo client (`lib/openmeteo.js`), WMO weather codes (`lib/wmo.js`), and the old orchestration module (`lib/weather.js`).
