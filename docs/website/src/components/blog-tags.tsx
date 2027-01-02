import type { ComponentType } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeftRight,
  BellRing,
  ChartPie,
  ClipboardCheck,
  Crosshair,
  FileClock,
  FlaskRound,
  Globe,
  Layers,
  LayoutGrid,
  ScrollText,
  Signature,
  Workflow,
  Zap,
  BookOpen,
  Bot,
  ChartCandlestick,
  ChartLine,
  Dices,
  FlaskConical,
  Gauge,
  GraduationCap,
  History,
  Languages,
  Lightbulb,
  Megaphone,
  Network,
  Percent,
  Radio,
  ReceiptText,
  Scale,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Terminal,
  Timer,
  TriangleAlert,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  SiAndroid,
  SiApple,
  SiBinance,
  SiGo,
  SiModelcontextprotocol,
  SiKucoin,
  SiOkx,
  SiPhp,
  SiPython,
  SiRust,
  SiTypescript,
} from 'react-icons/si';
import { cn } from '@/lib/cn';

type TagIcon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
type TagKind = 'language' | 'exchange' | 'announcement' | 'topic';

interface TagMeta {
  label: string;
  icon: TagIcon;
  kind: TagKind;
}

// Frontmatter tag slug → how it is shown. A tag missing from this table still
// renders (generic icon, label derived from the slug), so new tags never break a post.
const TAGS: Record<string, TagMeta> = {
  // programming languages
  python: { label: 'Python', icon: SiPython, kind: 'language' },
  typescript: { label: 'TypeScript', icon: SiTypescript, kind: 'language' },
  go: { label: 'Go', icon: SiGo, kind: 'language' },
  rust: { label: 'Rust', icon: SiRust, kind: 'language' },
  php: { label: 'PHP', icon: SiPhp, kind: 'language' },
  // exchanges
  binance: { label: 'Binance', icon: SiBinance, kind: 'exchange' },
  okx: { label: 'OKX', icon: SiOkx, kind: 'exchange' },
  bybit: { label: 'Bybit', icon: Store, kind: 'exchange' },
  hyperliquid: { label: 'Hyperliquid', icon: Store, kind: 'exchange' },
  kucoin: { label: 'KuCoin', icon: SiKucoin, kind: 'exchange' },
  gate: { label: 'Gate', icon: Store, kind: 'exchange' },
  bitget: { label: 'Bitget', icon: Store, kind: 'exchange' },
  // post types
  announcements: { label: 'Announcements', icon: Megaphone, kind: 'announcement' },
  tutorials: { label: 'Tutorials', icon: GraduationCap, kind: 'topic' },
  engineering: { label: 'Engineering', icon: Wrench, kind: 'topic' },
  'best-practices': { label: 'Best practices', icon: Lightbulb, kind: 'topic' },
  comparisons: { label: 'Comparisons', icon: Scale, kind: 'topic' },
  experiments: { label: 'Experiments', icon: FlaskConical, kind: 'topic' },
  // subjects
  terminal: { label: 'Terminal', icon: Terminal, kind: 'topic' },
  android: { label: 'Android', icon: SiAndroid, kind: 'topic' },
  ios: { label: 'iOS', icon: SiApple, kind: 'topic' },
  mcp: { label: 'MCP', icon: SiModelcontextprotocol, kind: 'topic' },
  ai: { label: 'AI', icon: Sparkles, kind: 'topic' },
  'ai-agents': { label: 'AI agents', icon: Bot, kind: 'topic' },
  orders: { label: 'Orders', icon: ReceiptText, kind: 'topic' },
  'order-books': { label: 'Order books', icon: BookOpen, kind: 'topic' },
  'market-data': { label: 'Market data', icon: ChartLine, kind: 'topic' },
  ohlcv: { label: 'OHLCV', icon: ChartCandlestick, kind: 'topic' },
  websockets: { label: 'WebSockets', icon: Radio, kind: 'topic' },
  arbitrage: { label: 'Arbitrage', icon: ArrowLeftRight, kind: 'topic' },
  strategies: { label: 'Strategies', icon: Lightbulb, kind: 'topic' },
  'market-making': { label: 'Market making', icon: Store, kind: 'topic' },
  backtesting: { label: 'Backtesting', icon: History, kind: 'topic' },
  portfolio: { label: 'Portfolio', icon: Wallet, kind: 'topic' },
  balances: { label: 'Balances', icon: Wallet, kind: 'topic' },
  funding: { label: 'Funding', icon: Percent, kind: 'topic' },
  'prediction-markets': { label: 'Prediction markets', icon: Dices, kind: 'topic' },
  security: { label: 'Security', icon: ShieldCheck, kind: 'topic' },
  'error-handling': { label: 'Error handling', icon: TriangleAlert, kind: 'topic' },
  performance: { label: 'Performance', icon: Gauge, kind: 'topic' },
  benchmark: { label: 'Benchmark', icon: Timer, kind: 'topic' },
  transpiler: { label: 'Transpiler', icon: Languages, kind: 'topic' },
  ecosystem: { label: 'Ecosystem', icon: Network, kind: 'topic' },
  derivatives: { label: 'Derivatives', icon: Layers, kind: 'topic' },
  positions: { label: 'Positions', icon: Crosshair, kind: 'topic' },
  trades: { label: 'Trades', icon: ScrollText, kind: 'topic' },
  markets: { label: 'Markets', icon: LayoutGrid, kind: 'topic' },
  indicators: { label: 'Indicators', icon: Activity, kind: 'topic' },
  analytics: { label: 'Analytics', icon: ChartPie, kind: 'topic' },
  alerts: { label: 'Alerts', icon: BellRing, kind: 'topic' },
  automation: { label: 'Automation', icon: Workflow, kind: 'topic' },
  'account-history': { label: 'Account history', icon: FileClock, kind: 'topic' },
  'rest-api': { label: 'REST API', icon: Globe, kind: 'topic' },
  async: { label: 'Async', icon: Zap, kind: 'topic' },
  signing: { label: 'Signing', icon: Signature, kind: 'topic' },
  testing: { label: 'Testing', icon: ClipboardCheck, kind: 'topic' },
  testnet: { label: 'Testnet', icon: FlaskRound, kind: 'topic' },
  'demo-trading': { label: 'Demo trading', icon: FlaskRound, kind: 'topic' },
};

export const TAG_CHIP_CLASS =
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium';

export const TAG_KIND_CLASSES: Record<TagKind, string> = {
  language: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  exchange: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  announcement: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  topic: 'border-fd-border bg-fd-muted text-fd-muted-foreground',
};

export function tagMeta(tag: string): TagMeta {
  const known = TAGS[tag.toLowerCase()];
  if (known) return known;
  const words = tag.replace(/[-_]+/g, ' ').trim();
  return { label: words.charAt(0).toUpperCase() + words.slice(1), icon: Tag, kind: 'topic' };
}

// Tag chips shown on the blog index cards, under a post's title and on topic pages.
// With `linked`, each chip goes to its topic page (/blog/<tag>); the index cards leave
// it off because the whole card is already a link.
export function BlogTags({ tags, className, linked = false }: {
  tags: string[];
  className?: string;
  // link each chip to its topic page (/blog/<tag>); leave off inside a card that is itself a link
  linked?: boolean;
}) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="Tags" className={cn('flex flex-wrap gap-2', className)}>
      {tags.map((tag) => {
        const { label, icon: Icon, kind } = tagMeta(tag);
        const chip = cn(TAG_CHIP_CLASS, TAG_KIND_CLASSES[kind]);
        return linked ? (
          <li key={tag}>
            <Link href={`/blog/${tag}`} className={cn(chip, 'transition-colors hover:border-fd-primary')}>
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {label}
            </Link>
          </li>
        ) : (
          <li key={tag} className={chip}>
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {label}
          </li>
        );
      })}
    </ul>
  );
}
