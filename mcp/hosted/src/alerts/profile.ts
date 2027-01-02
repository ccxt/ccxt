import { z } from 'zod';
import type { AccessClass } from '../../../ts/tools/access.js';
import { HostedToolProfile, HOSTED_INSTRUCTIONS, HOSTED_TOOLS } from '../profile.js';
import { ALERT_TOOLS } from './names.js';

export class AlertsToolProfile extends HostedToolProfile {
    classify (tool: string): AccessClass | undefined {
        return ALERT_TOOLS.has (tool) ? 'alerts' : undefined;
    }

    allows (tool: string, access: AccessClass): boolean {
        return access === 'alerts' || super.allows (tool, access);
    }

    // many models fill every optional argument in, with "" when they have nothing to say: that is
    // the same as leaving it out. The listed schema stays as it is
    adjust (tool: string, config: any): any {
        const adjusted = super.adjust (tool, config);
        if (!ALERT_TOOLS.has (tool)) {
            return adjusted;
        }
        const optional = new Set (Object.entries<z.ZodType> (adjusted.inputSchema.shape).filter (([ , item ]) => item.safeParse (undefined).success).map (([ key ]) => key));
        const given = (args: unknown) => ((args === null || typeof args !== 'object') ? args : Object.fromEntries (Object.entries (args).filter (([ key, value ]) => !(optional.has (key) && typeof value === 'string' && value.trim () === ''))));
        return { ...adjusted, 'inputSchema': z.preprocess (given, adjusted.inputSchema) };
    }

    status (): Record<string, any> {
        return { 'profile': 'hosted', 'tools': [ ...Object.keys (HOSTED_TOOLS), ...ALERT_TOOLS ] };
    }
}

// The whole text stays below 4,096 bytes: Claude Code cuts off what comes after, and there it is the rule about API keys.
// each [from, to] must match exactly once, like the description edits of the hosted profile
const EDITS: readonly (readonly [ string, string ])[] = [
    [ 'CCXT market data (hosted, read-only): public prices, order books, candles and trades from major crypto exchanges.', 'CCXT market data and alerts: prices, order books, candles and trades from major exchanges.' ],
    [ 'call show_chart, show_orderbook, show_tickers or show_table. No trading', 'call show_chart, show_orderbook, show_tickers or show_table. Alerts: preview_alert, create_alert. No trading' ],
    [ '\n\nTrading and account requests', `
- Alerts watch a price, a % move or a funding rate and send a message to Telegram, a webhook, Discord, Slack or a Claude task. Call preview_alert, show its sentence and the current value, and save with create_alert after a yes. The Alerts ID (al_...) is an alert-management code for all alerts of one person, shown in full only when it is made; every alert tool takes it as alertsId. Keep it; a new chat needs it again. For "why has it not fired", read status in show_alerts. An alert is a message, never an order.

Trading and account requests` ],
    [ 'this server has no accounts and no tool here does them, so do not just decline. Say this connector is read-only public data, then', 'this server has no accounts and no tool here does them, so do not just decline. Say this connector has market data and alerts only, then' ],
];

export function alertsInstructions (): string {
    return EDITS.reduce ((text, [ from, to ]) => {
        if (text.split (from).length !== 2) {
            throw new Error ('alerts instructions: HOSTED_INSTRUCTIONS no longer contains ' + JSON.stringify (from) + ' exactly once');
        }
        return text.replace (from, () => to);
    }, HOSTED_INSTRUCTIONS);
}
