# Connected readings

A question can use live data without creating an app. Asking to keep a reading creates a dashboard in the normal app library. The definition stores bindings, including any place or goal the household chose. It supports pinning, editing, duplication, undo and reload. Readings stay in memory.

## Try it

Install the [Android launcher](android.md) and open Forma. Set up the conversational provider as usual. Try these requests individually.

- What's the weather in Brisbane?
- Put the temperature and tomorrow's chance of rain on Home.
- Show Brisbane's hourly temperature between 5 and 7 am tomorrow.

For personal running data, use **Settings → Connect COROS** on the emulator or tablet. Authorise the account and return to Forma. Everyone who uses the local installation can see readings from this account. Disconnect in Settings before switching users.

- How far have I run this month?
- Pin my running distance this week with a goal of 40 km.
- Add last week's distance and tomorrow's Brisbane forecast.

The Android plugin opens the system sign-in page and receives the OAuth callback on a short-lived, device-local loopback port. Return to Forma after authorising access. Android Keystore protects the encrypted grant in app-private storage excluded from backups. Only dates and distances pass into the UI. Disconnect clears the local grant and requests revocation from COROS.

Running includes outdoor, indoor, trail and track runs. Period boundaries use the device calendar with Monday as the start of the week. COROS activity dates follow the account timezone. They may differ around midnight. The adapter parses MCP text, rejects incomplete results and refuses to total a response at the 200-record limit.

## Add a source

1. Implement a read-only adapter that returns rows with stable string and number fields. Keep authentication, service URLs, pagination and response parsing inside the adapter. Report errors explicitly. An empty result means a successful query with no rows.
2. Register a `Source` in [connectors.ts](../apps/web/src/connectors.ts). Declare its exact parameters, fields, units, refresh interval and privacy. Validate parameter values before fetching. Add account controls to the connections list if needed. Only register sources the platform supports.
3. Test through [Sources](../apps/web/src/dataSources.ts) with representative rows. The [meter test](../apps/web/src/dataSources.test.ts) and [grouping test](../packages/runtime/src/dashboard.test.ts) illustrate an unrelated source. Add Android instrumentation coverage for authentication or other new interactions.

The assistant receives the source catalogue, saved bindings and recent requests. It can choose `query` or `dashboard` and supply up to twelve bindings. Each binding selects a source, parameters, field, aggregation, optional grouping field, label and optional goal. A meter could sum energy by room or show a monthly total against a target using exactly the same operations. No new prompt branch, widget component or runtime schema change is needed for another tabular source.

The client validates bindings against the registry, computes results locally and excludes fetched values from conversation history. Private answers appear on screen with a generic spoken acknowledgement. The model cannot supply an endpoint, executable code or credentials. This framework supports read-only summaries. Adding a service still requires a trusted adapter.

## Freshness

Visible dashboards check for updates every minute and on return to the foreground. Matching queries share a request and snapshot. Weather expires after 15 minutes and running data after five. A manual refresh updates all mounted views of those readings. A failed refresh labels cached public readings as stale and clears failed private readings. Reloading requires fresh access to the source. There is no background sync guarantee while the device sleeps.

Run `pnpm check` and `pnpm test:e2e`. Set `FORMA_LIVE_WEATHER=1` for the optional Brisbane service test. The native OAuth test uses a simulated service and a real loopback callback. The device test checks the packaged launcher and native connection status without signing in.
