# Habits

## Overview

Use Habits to track a routine in your Aides workspace. You can check off a
habit like stretching or work toward a count like walking three kilometres.
The **Remaining today** widget shows what you still have left to do.

## Features

- Schedule a habit every day or on selected weekdays. Each habit keeps its
  original time zone when you travel. The start and optional end dates both
  count if they fall on scheduled days.
- Review your completion rate and streak. An unfinished target counts toward
  today's completion rate, but your streak lasts until the day ends. Rest
  days and periods when a habit is paused or archived are excluded.
- Browse the calendar from 90 days before the selected date to 30 days after
  it. Correct past check-ins on scheduled days or undo the last change.
- Change the schedule from tomorrow or a later start date. Pause or archive
  a habit today and use **Resume** to bring it back with its history intact.

## Getting started

1. Install Habits from the official signed catalog in Aides. Add it to an
   Area and select a separate Habits dataset for that Area.
2. Open **Habits** and choose **New habit**. Enter a name, start date and
   time zone such as `Asia/Shanghai`. Pick the weekdays, or all seven for a
   daily habit. Leave the end date blank for an ongoing plan.
3. Choose **Check off** or **Count**. For a count, enter a whole-number
   daily target and a unit. Choose **Review new habit**, check the details
   and select **Save reviewed change**.
4. Select a remaining item on the Habits page to meet its target, or choose
   a row under **All habits** to record a specific amount. Review the date
   and proposed change before saving. Check the receipt and refreshed row.

The widget is read-only. Select its title to open the page for the same
dataset. To log progress in Chat, enable **Check in** with the Habits
connector and choose the same dataset.

Ask “How far have I walked today?” to see a progress card from the
authorized Habits overview. The card shows a snapshot for the habit’s local
date. Open Habits for current values. In Chat, check the proposed date,
time zone and new total before approving a change. If midnight has passed,
confirm which day to log. Opening a card never checks you in.

## Examples

- Set a daily **Walk** target of 3 km. With no distance logged yet, choose
  **Add** and enter 2. After you save, the widget shows 1 km left. If you
  entered the wrong distance, **Set total** replaces that day's count.
- Schedule **Stretch** on Monday, Wednesday and Friday. If you completed
  all three days, your three-day streak carries through the weekend and
  stays intact while you still have time to check in on Monday.
- In Chat, try “I walked two more kilometres today” or “Mark Friday complete
  for Stretch and show my streak.” Confirm the habit and date, then ask
  Aides to reread the result after approval.

## Requirements

Use Aides 0.8.3 or later with Chat summary support. The page and widget
work without a model, network connection to an external service, or
separate account. Chat requires a configured model. English is the default
and fallback language. Simplified Chinese is also available.

When your habit and host use different time zones, conversions cover
2020–2040. Aides stops if it cannot resolve a date or read the full result.
For large collections, narrow the selection and export a backup before
reorganizing records.

## Permissions

Allow the Habits connector to read the selected workspace dataset and to
create or update records for approved changes. No external credentials or
file access are required. If another device changed a record, refresh and
review the proposal again. If a response is lost, check the original receipt
and current count before doing anything else. Repeating an increment can
count it twice.

Reminders are optional. Choose **Set reminders** and a local time. On the
receiving device, allow system notifications and set up a private due-record
rule for the Habits records in Aides. Set a budget and keep previews off for
privacy. Re-enable the rule if its budget runs out.

Each approved save with reminders enabled schedules due days in a 14-day
window starting today or on the later start date. Check in or save the plan
again to extend it. Aides skips times that do not exist during a clock change
and uses the first occurrence of a repeated time. Pausing, archiving or
turning reminders off cancels pending reminders.

Disable the Area, revoke the binding or uninstall Habits to remove access.
Aides retains the records. Use its dataset controls for export, backups and
retention.

## Development

Use Node.js 24.12 or later and a revision of
[Aides components](https://github.com/Aides-Project/components) that supports
Chat summaries. The current workflow pin predates this feature. Set `AIDES_COMPONENT_CLI` to the absolute path of its
`cli/index.mts`. Run these commands from a clean checkout.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect component
node "$AIDES_COMPONENT_CLI" validate component
node "$AIDES_COMPONENT_CLI" locales component
node "$AIDES_COMPONENT_CLI" test component
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

GitHub Releases document changes. Official installations use the signed
catalog. Use local archives only with synthetic data on a disposable debug
host. For the optional smoke test, set `AIDES_DEBUG_SERVER` to the absolute
path of a debug AidesServer with AidesComponentRunner beside it.

~~~sh
node test/isolated.mts dist/habits-1.1.0.zip
~~~

The test creates and removes a temporary workspace, pairs synthetic devices
and schedules a private reminder for the next minute. It uses no model or
external account and does not display a system notification.

### Data and compatibility

The `habits` v1 dataset has a `records` collection. Each habit stores up to
128 plan segments. Each segment has an inclusive effective date and uses
weekdays 1 through 7, starting with Monday. A day key joins the habit ID
and civil date with a dot. Chat and the page prepare one batch at the
observed revision with exact day record versions. Never submit raw records.

Pin all reads to one revision. Budget one page of habits and up to seven
pages of check-ins at 500 rows per page. Reject partial totals and resolve
version conflicts before reporting success. Review host approval limits
before large changes. Version 1 needs no migration. Future migrations must
validate a copy and retain the previous readable dataset until verification
succeeds.

The runner lacks `Intl`. To update the bundled IANA offsets, run
`node tools/zones.mjs` with a reviewed Node ICU release. Review changed
offsets and run the travel tests before shipping. A matching host zone uses
the host's civil day directly. Unknown zones and out-of-range conversions
fail explicitly.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md) and
[development checklist](AGENTS.md). Include a synthetic regression case,
permission and compatibility changes, and the verified package digest.
Keep generated archives out of Git. Record user-visible changes in the
[changelog](CHANGELOG.md).

## License

[MIT](LICENSE). Keep the copyright and permission notice in copies.
