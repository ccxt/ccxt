import { createRequire } from 'node:module';

// A browser page that plays an AI app: it holds a view in a sandboxed frame, answers its
// messages the way that app does, and passes its tool calls to a real hosted server.

export type HostKind =
    | 'claude' // MCP Apps bridge with messages
    | 'chatgpt' // the bridge plus window.openai; messages go through sendFollowUpMessage
    | 'chatgpt-old' // window.openai only
    | 'silent' // the bridge, but ui/message is never answered
    | 'refusing' // the person does not allow the message
    | 'no-meta'; // drops the _meta of every tool result

export interface HostOptions {
    kind: HostKind;
    theme?: 'light' | 'dark';
    width?: number;
    touch?: boolean;
    call: (name: string, args: any) => Promise<any>; // the whole tool result
}

// undefined where no browser is installed: the tests that need one are skipped
export function findPlaywright (): any {
    try {
        return createRequire (import.meta.url) ('playwright');
    } catch (e) {
        return undefined;
    }
}

function openaiShim (result: any, args: any, theme: string, bridge: boolean): string {
    const json = (value: any) => JSON.stringify (value ?? null).replace (/</g, '\\u003c');
    return `<script>(function () {
        var waiting = {}; var next = 1;
        function ask (what, value) { return new Promise (function (resolve, reject) { var id = 'shim-' + next++; waiting[id] = [ resolve, reject ]; parent.postMessage ({ shim: what, id: id, value: value }, '*'); }); }
        addEventListener ('message', function (event) { var entry = event.data && waiting[event.data.shimId]; if (entry) { event.data.error ? entry[1] (new Error (event.data.error)) : entry[0] (event.data.value); } });
        window.openai = { theme: ${json (theme)}, toolInput: ${json (args)}, toolOutput: ${json (result.structuredContent)}, toolResponseMetadata: ${json (result._meta)},
            callTool: function (name, args) { return ask ('call', { name: name, args: args }); },
            sendFollowUpMessage: function (value) { return ask ('message', value.prompt); } };
        ${bridge ? '' : 'window.__noBridge = true;'}
    }) ();</script>`;
}

export interface OpenView {
    page: any;
    frame: any; // the view's frame
    messages: string[]; // what reached the chat
    calls: { name: string, args: any }[];
    errors: string[];
    setNow: (result: any) => Promise<void>; // delivers another tool result
    close: () => Promise<void>;
}

export async function openView (browser: any, html: string, args: any, result: any, options: HostOptions): Promise<OpenView> {
    const { kind, theme = 'light', width = 760 } = options;
    const context = await browser.newContext ({ 'viewport': { width, 'height': 900 }, 'deviceScaleFactor': 2, 'hasTouch': options.touch === true, 'isMobile': options.touch === true, 'colorScheme': theme, 'locale': 'en-US', 'timezoneId': 'UTC' });
    const page = await context.newPage ();
    const messages: string[] = [];
    const calls: { name: string, args: any }[] = [];
    const errors: string[] = [];
    page.on ('pageerror', (error: any) => errors.push (String (error)));
    page.on ('console', (message: any) => {
        if (message.type () === 'error') {
            errors.push (message.text ());
        }
    });
    await page.exposeFunction ('nodeCall', async (name: string, callArgs: any) => {
        calls.push ({ name, 'args': callArgs });
        const answer = await options.call (name, callArgs);
        return (kind === 'no-meta') ? { ...answer, '_meta': undefined } : answer;
    });
    await page.exposeFunction ('nodeMessage', (text: string) => {
        messages.push (text);
    });
    const chatgpt = kind === 'chatgpt' || kind === 'chatgpt-old';
    const shown = (kind === 'no-meta') ? { ...result, '_meta': undefined } : result;
    const document = chatgpt ? html.replace ('<head>', () => '<head>' + openaiShim (shown, args, theme, kind === 'chatgpt')) : html;
    const back = (theme === 'dark') ? '#1b1b1a' : '#f4f3ee';
    await page.setContent (`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;padding:14px;background:${back}"><iframe id="view" sandbox="allow-scripts" style="width:100%;height:400px;border:1px solid ${(theme === 'dark') ? '#333' : '#ddd'};border-radius:12px;display:block;box-sizing:border-box"></iframe></body>`);
    // tsx names the functions it compiles with a helper that a page does not have
    await page.evaluate ('window.__name = (value) => value');
    await page.evaluate (({ document, kind, theme, args, shown }: any) => {
        const view = window.document.getElementById ('view') as any;
        const w = window as any;
        const post = (message: any) => view.contentWindow.postMessage (message, '*');
        const capabilities: any = { 'openLinks': {}, 'serverTools': {} };
        if (kind !== 'chatgpt' && kind !== 'silent') {
            capabilities.message = {};
        }
        w.deliver = (result: any) => post ({ 'jsonrpc': '2.0', 'method': 'ui/notifications/tool-result', 'params': result });
        window.addEventListener ('message', async (event: any) => {
            const message = event.data;
            if (message.shim !== undefined) {
                if (message.shim === 'message') {
                    await w.nodeMessage (message.value);
                    post ({ 'shimId': message.id, 'value': {} });
                } else {
                    post ({ 'shimId': message.id, 'value': await w.nodeCall (message.value.name, message.value.args) });
                }
                return;
            }
            if (kind === 'chatgpt-old') {
                return;
            }
            const answer = (result: any) => post ({ 'jsonrpc': '2.0', 'id': message.id, result });
            if (message.method === 'ui/initialize') {
                answer ({ 'protocolVersion': '2026-01-26', 'hostInfo': { 'name': kind, 'version': '1' }, 'hostCapabilities': capabilities, 'hostContext': { theme, 'locale': 'en-US', 'timeZone': 'UTC' } });
            } else if (message.method === 'ui/notifications/initialized') {
                post ({ 'jsonrpc': '2.0', 'method': 'ui/notifications/tool-input', 'params': { 'arguments': args } });
                w.deliver (shown);
            } else if (message.method === 'ui/notifications/size-changed') {
                view.style.height = message.params.height + 'px';
            } else if (message.method === 'tools/call') {
                answer (await w.nodeCall (message.params.name, message.params.arguments));
            } else if (message.method === 'ui/message') {
                if (kind === 'refusing') {
                    answer ({ 'isError': true });
                } else if (kind === 'chatgpt') {
                    post ({ 'jsonrpc': '2.0', 'id': message.id, 'error': { 'code': -32601, 'message': 'method not found' } });
                } else if (kind !== 'silent') {
                    await w.nodeMessage (message.params.content[0].text);
                    answer ({});
                }
            }
        });
        view.srcdoc = document;
    }, { document, kind, theme, args, shown });
    const frame = await (await page.waitForSelector ('#view')).contentFrame ();
    return {
        page,
        frame,
        messages,
        calls,
        errors,
        'setNow': (next) => page.evaluate ((value: any) => (window as any).deliver (value), next),
        'close': () => context.close (),
    };
}
