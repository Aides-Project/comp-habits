# Habits

Habits uses a local Aides dataset for scheduled targets and check-ins. Requires Aides 0.8.0 or newer. Select a separate dataset in each Area. No credentials, files, network, models or third-party services are required.

A plan applies on its inclusive start date and on selected weekdays (Monday 1 to Sunday 7). Each version has an inclusive effective day and optional inclusive end. Each habit uses its own fixed time zone. A trip does not move its dates. The report counts scheduled days through today, including an unfinished today, but only breaks a streak once the day has closed. Off days, paused and archived intervals never count. The calendar covers 90 previous and 30 upcoming days around the requested date.

## Data and compatibility

Dataset habits v1 has a records collection. Each habit owns a history of plan segments. A day's ID joins the habit ID and its civil date with a dot. Dataset revisions pin reads. Version conflicts and incomplete reads must be resolved before reporting success. Remove access by disabling the Area, revoking the binding or uninstalling. Aides keeps your records after removal. Use its dataset controls to export, back up and manage retention. There is no migration for this initial release. Future upgrades must validate a copy and preserve the previous readable dataset until the replacement is verified.

## Development

Use Node 24.12+ and a compatible checkout of Aides-Project/components. Set AIDES_COMPONENT_CLI to its absolute cli/index.mts path. Production installation requires the signed official catalog. Only use a disposable debug host and synthetic data for local archives.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect component
node "$AIDES_COMPONENT_CLI" validate component
node "$AIDES_COMPONENT_CLI" locales component
node "$AIDES_COMPONENT_CLI" test component
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

The runner has no Intl. Run node tools/zones.mjs with a reviewed Node ICU release to update the bundled IANA offset tables for 2020–2040. They convert the host instant to a civil day only when away from the host context zone. Review changed offsets and run the travel tests before shipping. The matching host zone uses its own civil day. Unknown zones and out-of-range conversions stop rather than guessing.

## Chat

Enable Check in with the connector and select the same dataset as the page. Try “I walked two more kilometres today” or “Mark Friday complete and show my streak.” Ask the Agent to reread after approval. Each operation prepares a single batch at the observed revision, with exact day record versions. Never submit raw records or retry an uncertain increment. Resolve conflicts by refreshing and reviewing again. A check meets the target, set replaces the count, and undo restores the previous value once. Pause and archive take effect today without deleting history. Editing the schedule affects tomorrow or a later start date. Restore an archived plan by resuming it.

## Page and widget

Use New habit to set the start date, IANA zone and weekdays. Select all seven for a daily plan. For a counter enter a whole-number target and unit. Leave the ISO end date blank to continue indefinitely. Select a remaining item to meet its target. Under All habits select a row to enter a specific count, undo or backfill on a scheduled date, change the schedule, pause, resume or archive. Review the staged day and proposed change, save, and confirm the refreshed row and receipt. The widget shows outstanding items only. Its title opens the linked page in the same binding. It never submits a write.

Enable reminders only by choice. To receive them, set up the due record rule for records on the receiving device in Aides. Keep previews off for privacy, set the budget, and grant system notifications. Every approved save with reminders enabled schedules the next 14 calendar days, starting today or the later start date. Check in or save the plan to extend the window. Pausing, archiving or turning reminders off cancels pending slots. The host uses the habit's saved local time, skips missing civil times and takes the first repeated time. Re-enable an exhausted rule explicitly.

English is the source and fallback. Simplified Chinese is included. The host handles appearance, fonts, offline and permission states. Automatic views never call a model. Per-operation limits apply to large datasets. A query reads at most 500 rows per page, seven pages of check-ins and one page of habits within the runner budget. A partial read fails instead of reporting a truncated rate. Export and retain a backup before reorganizing a large collection. Each plan stores up to 128 segments. Review host approval limits before large changes.

For reproducible checks, use the tested tools checkout and a clean build. Test the declared operation contracts with the first command. The second requires an explicit absolute AIDES_DEBUG_SERVER path to a disposable debug AidesServer with sibling AidesComponentRunner. It creates and removes a temporary workspace, pairs synthetic devices and uses the next minute for a private reminder. No model, external account or system notification display is involved.

~~~sh
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node test/isolated.mts dist/habits-1.0.0.zip
~~~
