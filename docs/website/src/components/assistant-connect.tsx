'use client';

// Homepage block: use CCXT inside an AI assistant. Plugins first (github.com/ccxt/ccxt-plugins:
// the hosted server plus its usage skill), the bare MCP URL where a host has no plugins (ChatGPT
// web, Cursor, VS Code, ...). The hosted server (https://mcp.ccxt.com/mcp) is public market
// data only; the last line links to the local server for accounts and trading.
// Docs: wiki/MCP.md (/docs/mcp).

import { useState } from 'react';
import Link from 'next/link';
import { BotIcon } from 'lucide-react';
import { CommandLine } from '@/components/install-commands';
import { CcxtMark } from '@/components/ccxt-mark';
import homeStrings from '@/lib/i18n-home.json';

export const MCP_URL = 'https://mcp.ccxt.com/mcp';
const MARKETPLACE = 'ccxt/ccxt-plugins';
// claude.ai's documented prefill link: opens "Add custom connector" with the name and URL
// filled in; nothing is added until the user confirms
const CLAUDE_ADD = 'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=CCXT&connectorUrl=' + encodeURIComponent(MCP_URL);
// Cursor's and VS Code's install links: open the editor's "add MCP server" prompt with CCXT
// filled in. The same links as the buttons in the ccxt/ccxt-plugins README.
const CURSOR_ADD = 'https://cursor.com/install-mcp?name=CCXT&config=' + encodeURIComponent(btoa(JSON.stringify({ url: MCP_URL })));
const VSCODE_ADD = 'https://vscode.dev/redirect?url=' + encodeURIComponent('vscode:mcp/install?' + encodeURIComponent(JSON.stringify({ name: 'CCXT', type: 'http', url: MCP_URL })));

// one-click buttons above the tabs; cta is the analytics id (data-docs-cta)
const ONE_CLICK: { cta: string; label: Key; href: string }[] = [
  { cta: 'oneclick_claude', label: 'mcpAddClaude', href: CLAUDE_ADD },
  { cta: 'oneclick_cursor', label: 'mcpAddCursor', href: CURSOR_ADD },
  { cta: 'oneclick_vscode', label: 'mcpAddVscode', href: VSCODE_ADD },
];

const FALLBACK = {
  mcpTitle: 'Use CCXT in Claude and ChatGPT',
  mcpSubtitle: 'Live prices, order books and interactive charts in your AI assistant. Nothing runs on your computer, no API key.',
  mcpAddClaude: 'Add to Claude',
  mcpAddCursor: 'Add to Cursor',
  mcpAddVscode: 'Add to VS Code',
  mcpOneClickHint: 'Opens the app with CCXT filled in; you confirm there. For the plugin with skills, or another app, pick it below.',
  mcpTabClaude: 'Claude',
  mcpTabClaudeCode: 'Claude Code',
  mcpTabChatgpt: 'ChatGPT',
  mcpTabCodex: 'Codex & ChatGPT desktop',
  mcpTabOther: 'Other',
  mcpClaudeSteps: 'Customize > Plugins > Add > Add marketplace, enter this, then add CCXT:',
  mcpClaudeConnector: 'Or add it as a connector (every plan)',
  mcpClaudeCodeHint: 'Adds the server and a skill that tells Claude how to use it. Needs Claude Code 2.1.292+; on older versions, run claude plugin marketplace add ccxt/ccxt-plugins, then claude plugin install ccxt@ccxt.',
  mcpChatgptSteps: 'Plugins > + > Add custom MCP server, paste this URL, choose No authentication.',
  mcpCodexHint: 'Then restart the ChatGPT desktop app.',
  mcpOtherSteps: 'Cursor, VS Code, Gemini CLI and any host that adds a remote MCP server (Streamable HTTP, no auth):',
  mcpSteps: 'Step by step',
  mcpTrading: 'Read-only public data. For balances and trading, run the local server with your own keys:',
  mcpTradingLink: 'local setup',
};

type Key = keyof typeof FALLBACK;

const TABS: { id: string; label: Key; anchor: string }[] = [
  { id: 'claude', label: 'mcpTabClaude', anchor: 'claude-web-and-desktop' },
  { id: 'claude-code', label: 'mcpTabClaudeCode', anchor: 'claude-code-hosted' },
  { id: 'chatgpt', label: 'mcpTabChatgpt', anchor: 'chatgpt-web' },
  { id: 'codex', label: 'mcpTabCodex', anchor: 'chatgpt-desktop-app-codex-cli-and-the-codex-ide-extension' },
  { id: 'other', label: 'mcpTabOther', anchor: 'other-hosts' },
];

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-2.5 pt-2 pb-1 text-xs text-fd-muted-foreground">{children}</p>;
}

export function AssistantConnect({ lang = 'en', prefix = '' }: { lang?: string; prefix?: string }) {
  const [active, setActive] = useState(0);
  const s = (homeStrings as Record<string, Partial<typeof FALLBACK>>)[lang] ?? {};
  const t = (k: Key) => s[k] ?? FALLBACK[k];
  const tab = TABS[active];
  return (
    <section className="mt-20 w-full max-w-2xl">
      <h2 className="text-center text-2xl font-semibold tracking-tight">{t('mcpTitle')}</h2>
      <p className="mt-2 text-center text-sm text-fd-muted-foreground">{t('mcpSubtitle')}</p>
      <div data-docs-section="assistant_one_click" className="mt-6 flex flex-wrap justify-center gap-2">
        {ONE_CLICK.map((b) => (
          <a
            key={b.cta}
            href={b.href}
            target="_blank"
            rel="noreferrer"
            data-docs-cta={b.cta}
            className="inline-flex items-center gap-2 rounded-lg border bg-fd-card px-3.5 py-2 text-sm font-medium transition-colors hover:border-fd-primary/50 hover:bg-fd-accent"
          >
            <CcxtMark aria-hidden className="size-4 shrink-0" />
            {t(b.label)}
          </a>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-fd-muted-foreground">{t('mcpOneClickHint')}</p>
      {/* data-docs-*: fixed ids for the analytics events, see src/instrumentation-client.ts */}
      <div data-docs-section="assistant" className="mt-4 rounded-lg border bg-fd-card p-1.5">
        <div
          aria-label="Assistant"
          className="flex items-center gap-1 overflow-x-auto px-1 pt-0.5 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <BotIcon className="mx-1 size-3.5 shrink-0 text-fd-primary" />
          {TABS.map((x, i) => (
            <button
              key={x.id}
              type="button"
              data-docs-tab={x.id}
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                i === active ? 'bg-fd-accent text-fd-foreground' : 'text-fd-muted-foreground hover:text-fd-foreground'
              }`}
            >
              {t(x.label)}
            </button>
          ))}
        </div>
        {tab.id === 'claude' && (
          <>
            <Hint>{t('mcpClaudeSteps')}</Hint>
            <CommandLine cmd={MARKETPLACE} prompt="" item="claude_marketplace" />
          </>
        )}
        {tab.id === 'claude-code' && (
          <>
            <CommandLine cmd={`claude plugin install ccxt --marketplace ${MARKETPLACE}`} item="claude_code_plugin" />
            <Hint>{t('mcpClaudeCodeHint')}</Hint>
          </>
        )}
        {tab.id === 'chatgpt' && (
          <>
            <Hint>{t('mcpChatgptSteps')}</Hint>
            <CommandLine cmd={MCP_URL} prompt="" item="chatgpt_mcp_url" />
          </>
        )}
        {tab.id === 'codex' && (
          <>
            <CommandLine cmd={`codex plugin marketplace add ${MARKETPLACE}`} item="codex_marketplace" />
            <div className="mt-1.5">
              <CommandLine cmd="codex plugin add ccxt@ccxt" item="codex_plugin" />
            </div>
            <Hint>{t('mcpCodexHint')}</Hint>
          </>
        )}
        {tab.id === 'other' && (
          <>
            <Hint>{t('mcpOtherSteps')}</Hint>
            <CommandLine cmd={MCP_URL} prompt="" item="other_mcp_url" />
          </>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2.5 pt-2 pb-1 text-xs">
          {tab.id === 'claude' && (
            <a href={CLAUDE_ADD} target="_blank" rel="noreferrer" data-docs-cta="claude_add_connector" className="font-medium text-fd-primary underline-offset-2 hover:underline">
              {t('mcpClaudeConnector')}
            </a>
          )}
          <Link
            href={`${prefix}/docs/mcp#${tab.anchor}`}
            data-docs-cta="assistant_steps"
            data-docs-item={tab.id}
            className="text-fd-muted-foreground underline decoration-dotted underline-offset-2 hover:text-fd-foreground"
          >
            {t('mcpSteps')}
          </Link>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-fd-muted-foreground">
        {t('mcpTrading')}{' '}
        <Link href={`${prefix}/docs/mcp#local-server`} data-docs-cta="assistant_local_setup" className="underline decoration-dotted underline-offset-2 hover:text-fd-foreground">
          {t('mcpTradingLink')}
        </Link>
      </p>
    </section>
  );
}
