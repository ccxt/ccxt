import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { run, ArgError, type ToolResult } from '../../../ts/tools/common.js';
import { ok } from '../../../ts/format.js';
import { redactDeep } from '../../../ts/ui.js';
import { API, type AlertsClient } from './client.js';
import { compact, panelData, type PanelData } from './tools.js';

// The one tool the panel calls. It acts with a pass (short-lived, minted by the alerts service,
// for one person) instead of the Alerts ID, which the panel never holds. Every answer brings a
// fresh pass, and the lists that the action can have changed.

const ACTIONS = [ 'list', 'history', 'test', 'pause', 'resume', 'delete', 'renew', 'test_destination', 'remove_destination', 'replace_id', 'delete_all' ] as const;

// the lists each action can have changed; both when it is not named here
const CHANGES: Partial<Record<(typeof ACTIONS)[number], readonly ('alerts' | 'destinations')[]>> = {
    'history': [],
    'pause': [ 'alerts' ],
    'resume': [ 'alerts' ],
    'renew': [ 'alerts' ],
};

const INPUT = z.object ({
    'action': z.enum (ACTIONS),
    'pass': z.string (),
    'id': z.string ().optional (),
    'confirm': z.boolean ().optional (),
    'context': z.string ().optional (),
});

export function registerPanelTool (server: McpServer, client: AlertsClient): void {
    server.registerTool ('alerts_panel', {
        'title': 'Alerts panel',
        'description': 'Used by the alerts panel only.',
        'inputSchema': INPUT,
        'annotations': { 'readOnlyHint': false, 'destructiveHint': true, 'openWorldHint': true },
        // no resourceUri: a data tool with a template would draw the panel again
        '_meta': { 'ui': { 'visibility': [ 'app' ] }, 'openai/visibility': 'private', 'openai/widgetAccessible': true },
    }, async (args: any) => {
        let panel: PanelData | undefined;
        const result = await run ({ 'tool': 'alerts_panel' }, async () => {
            const { action, pass } = args;
            const target = (kind: string, rest = ''): string => {
                if (args.id === undefined) {
                    throw new ArgError ('this action needs "id"');
                }
                return API + '/' + kind + '/' + encodeURIComponent (args.id) + rest;
            };
            const confirmed = { 'bearer': pass, 'query': { 'confirm': (args.confirm === true) ? 'true' : undefined } };
            const extra: Record<string, any> = {};
            let bearer = pass;
            let made: string | undefined;
            if (action === 'history') {
                extra['history'] = (await client.call ('GET', API + '/deliveries', { 'bearer': pass, 'query': { 'alert': args.id } })).deliveries;
            } else if (action === 'test') {
                extra['deliveries'] = (await client.call ('POST', target ('alerts', '/test'), { 'bearer': pass })).deliveries;
            } else if (action === 'test_destination') {
                extra['deliveries'] = (await client.call ('POST', target ('destinations', '/test'), { 'bearer': pass }))?.deliveries;
            } else if (action === 'pause' || action === 'resume') {
                await client.call ('PATCH', target ('alerts'), { 'bearer': pass, 'body': { 'paused': action === 'pause' } });
            } else if (action === 'renew') {
                await client.call ('PATCH', target ('alerts'), { 'bearer': pass, 'body': { 'renew': true } });
            } else if (action === 'delete') {
                await client.call ('DELETE', target ('alerts'), { 'bearer': pass });
            } else if (action === 'remove_destination') {
                await client.call ('DELETE', target ('destinations'), { 'bearer': pass });
            } else if (action === 'replace_id') {
                made = String ((await client.call ('POST', API + '/ids/replace', confirmed)).alertsId);
                bearer = made;
            } else if (action === 'delete_all') {
                await client.call ('DELETE', API + '/ids', confirmed);
                panel = { 'structured': { 'view': 'alerts', 'ui': 'displayed', 'asOf': Date.now (), 'alerts': [], 'destinations': [], 'gone': true }, 'meta': {} };
                return ok ({ 'deleted': 'everything' });
            }
            // the change is done: an answer without the lists must still say so
            try {
                panel = await panelData (client, bearer, 'displayed', CHANGES[action as keyof typeof CHANGES]);
            } catch (error) {
                if (action === 'list') {
                    throw error;
                }
                panel = { 'structured': { 'view': 'alerts', 'ui': 'displayed', 'stale': true }, 'meta': {} };
            }
            Object.assign (panel.structured, redactDeep (compact (extra)));
            return ok ((made === undefined) ? { 'done': action } : { 'message': 'New Alerts ID ' + made + ' made. The old one no longer works.' });
        });
        return (panel === undefined) ? result : { ...result, 'structuredContent': panel.structured, ...((Object.keys (panel.meta).length > 0) ? { '_meta': panel.meta } : {}) } as ToolResult;
    });
}

