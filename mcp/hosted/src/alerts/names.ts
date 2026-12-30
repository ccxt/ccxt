// The tools ALERTS_TOOLS=on adds. They are kept out of TOOL_ACCESS and HOSTED_TOOLS, so the
// local server never has them and the hosted list without the flag stays what it was.
export const ALERT_TOOLS: ReadonlySet<string> = new Set ([
    'preview_alert',
    'create_alert',
    'show_alerts',
    'update_alert',
    'delete_alert',
    'test_alert',
    'add_alert_destination',
    'remove_alert_destination',
    'get_alert_events',
    // called by the panel only, hidden from the model where the host supports it
    'alerts_panel',
]);
