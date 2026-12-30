import type { McpServer } from '@modelcontextprotocol/server';
import type { ServerContext } from '../../../ts/types.js';
import { registerUiResources, type AssetReader } from '../../../ts/ui.js';
import type { AlertsConfig } from './config.js';
import { AlertsClient } from './client.js';
import { registerEvents } from './events.js';
import { registerPanelTool } from './panel.js';
import { alertsInstructions, AlertsToolProfile } from './profile.js';
import { registerAlertTools } from './tools.js';
import { alertsPanelView, withAlerts } from './views.js';

// Market alerts on the hosted server. createRuntime builds this once, only when a flag is on;
// app.ts asks it for the profile and instructions, and hands `extend` to buildServer.

export interface Alerts {
    config: AlertsConfig;
    client: AlertsClient;
    views: (read: AssetReader) => AssetReader;
    instructions: string | undefined; // undefined: the tools are off and nothing about them is said
    profile: (acceptContext: () => boolean) => AlertsToolProfile | undefined;
    extend: (server: McpServer, ctx: ServerContext) => void;
}

export function createAlerts (config: AlertsConfig, read: AssetReader, now?: () => number): Alerts {
    const client = new AlertsClient ({ 'baseUrl': config.apiUrl, 'apiKey': config.apiKey, 'timeoutMs': config.timeoutMs, 'maxConcurrent': config.maxConcurrent, now });
    const views = (inner: AssetReader) => withAlerts (inner, { 'button': config.tools, 'internalTest': config.internalTest });
    const view = config.tools ? alertsPanelView (views (read)) : undefined;
    return {
        config,
        client,
        views,
        'instructions': config.tools ? alertsInstructions () : undefined,
        'profile': (acceptContext) => (config.tools ? new AlertsToolProfile (acceptContext) : undefined),
        'extend': (server, ctx) => {
            if (view !== undefined) {
                registerAlertTools (server, ctx, { client, view });
                registerPanelTool (server, client);
                registerUiResources (server, { 'alerts': view } as any, { 'publicCache': true, 'resourceMeta': ctx.ui.resourceMeta });
            }
            if (config.events) {
                registerEvents (server, ctx, client, config.eventsOpenai);
            }
        },
    };
}
