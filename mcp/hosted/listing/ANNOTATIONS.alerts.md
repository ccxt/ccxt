# Annotations of the alert tools

The same table as [ANNOTATIONS.md](ANNOTATIONS.md), for the tools that `ALERTS_TOOLS=on` adds. `test/alerts/tools.test.ts` fails when it and the server disagree.

| Tool | RO | D | OW | Justification |
|---|---|---|---|---|
| `preview_alert` | true | false | true | Checks a rule and returns its sentence and the current value. Saves nothing. Open-world: the value comes from a third-party exchange. |
| `create_alert` | false | false | true | Saves one new alert; never changes or removes another. Open-world: it can send messages to the person's own destinations later. |
| `show_alerts` | true | false | false | Reads the person's own alerts and destinations. |
| `update_alert` | false | true | true | Overwrites fields of one alert, which can stop it. Open-world: a new rule is checked against a third-party exchange. |
| `delete_alert` | false | true | false | Deletes one alert for good. |
| `test_alert` | false | false | true | Sends a message marked as a test to the person's own destinations. |
| `add_alert_destination` | false | false | true | Adds one destination. Open-world: a webhook is contacted once to confirm it. |
| `remove_alert_destination` | false | true | false | Removes one destination. |
| `get_alert_events` | true | false | false | Reads which of the person's alerts fired, and when. |
| `alerts_panel` | false | true | true | App-only (hidden from the model): the buttons of the alerts panel. It can delete, after a question in the panel. |
