import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UpdateState } from '../shared/release';
import type { Snapshot } from '../shared/types';
import { lookAt } from './look-at';

declare global {
  interface Window {
    harness: {
      platform: string;
      call(method: string, args?: unknown): Promise<any>;
      panel(desk: string, method: string, args?: unknown): Promise<any>;
      vault(): Promise<{ persistent: boolean; problem?: string; unlocking?: boolean; bare?: boolean }>;
      update(action?: 'check' | 'auto' | 'restart', value?: unknown): Promise<UpdateState>;
      /** A JPEG of part of this window, in base64. Undefined while the window is hidden. The phone has none. */
      picture?(area: { x: number; y: number; width: number; height: number }): Promise<string | undefined>;
      openData(what?: string): Promise<void>;
      on(listener: (event: string, payload: any) => void): void;
    };
  }
}

/** Any part of the window can open Settings at a page. */
export const isMac = window.harness.platform === 'darwin';
export const openSettings = (tab: string) => void window.dispatchEvent(new CustomEvent('settings', { detail: tab }));

/** Puts the start of a message in the chat box, for the user to finish. */
export const compose = (text: string) => void window.dispatchEvent(new CustomEvent('compose', { detail: text }));

export interface State extends Snapshot {
  /** Text the AI is writing right now, by desk. */
  drafts: Record<string, { id: string; text: string } | undefined>;
  engineError?: string;
}

let state: State | undefined;
const watchers = new Set<() => void>();
const feeds = new Map<string, { value?: any; listeners: Set<(v: any) => void> }>();
const metricListeners = new Map<string, Set<(values: Record<string, number>, time: number) => void>>();

const set = (patch: Partial<State>) => {
  if (!state) return;
  state = { ...state, ...patch };
  watchers.forEach((w) => w());
};

export const call = async (method: string, args?: unknown) => {
  try {
    return await window.harness.call(method, args);
  } catch (e: any) {
    throw new Error(String(e.message).replace(/^Error invoking remote method '\w+': (Error: )?/, ''));
  }
};

export async function load() {
  for (let i = 0; ; i++) {
    try {
      const snapshot: Snapshot = await call('snapshot');
      state = { ...snapshot, drafts: {} };
      watchers.forEach((w) => w());
      for (const topic of feeds.keys()) void call('subscribe', { topic });
      return;
    } catch (e) {
      if (i > 50) throw e;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

window.harness.on((event, payload) => {
  if (event === 'update') return void window.dispatchEvent(new CustomEvent('update', { detail: payload }));
  if (event === 'ready') return void (state && load()); // the engine restarted
  if (event === 'data') {
    const feed = feeds.get(payload.topic);
    if (feed) {
      feed.value = payload.value;
      feed.listeners.forEach((l) => l(payload.value));
    }
    return;
  }
  if (event === 'metric') return metricListeners.get(payload.id)?.forEach((l) => l(payload.values, payload.time));
  if (!state) return;
  if (event === 'look') return void lookAt({ ...payload, desk: state.desks.find((d) => d.id === payload.deskId) });
  if (event === 'chat') {
    const { deskId, item } = payload;
    const desks = state.desks.map((d) => {
      if (d.id !== deskId) return d;
      const at = d.chat.findIndex((c) => c.id === item.id);
      return { ...d, chat: at < 0 ? [...d.chat, item] : d.chat.map((c, i) => (i === at ? item : c)) };
    });
    return set({ desks, drafts: { ...state.drafts, [deskId]: undefined } });
  }
  if (event === 'delta') {
    const old = state.drafts[payload.deskId];
    return set({ drafts: { ...state.drafts, [payload.deskId]: { id: payload.id, text: (old?.id === payload.id ? old!.text : '') + payload.delta } } });
  }
  if (event === 'desks') {
    const chats = new Map(state.desks.map((d) => [d.id, d.chat]));
    const drafts = { ...state.drafts };
    for (const d of payload) if (d.state !== 'working') drafts[d.id] = undefined;
    return set({ desks: payload.map((d: any) => ({ ...d, chat: chats.get(d.id) ?? [] })), drafts });
  }
  if (event === 'notice') return set({ notices: [...state.notices, payload].slice(-100) });
  if (event === 'equity') return set({ equity: [...state.equity, payload] });
  if (event in state) set({ [event]: payload } as Partial<State>);
});

export function useUpdate() {
  const [state, setState] = useState<UpdateState>();
  useEffect(() => {
    void window.harness.update().then(setState);
    const heard = (e: Event) => setState((e as CustomEvent).detail);
    window.addEventListener('update', heard);
    return () => window.removeEventListener('update', heard);
  }, []);
  return state;
}

export const useStore = () => useSyncExternalStore((w) => (watchers.add(w), () => watchers.delete(w)), () => state);
export const useApp = () => useStore()!;

export function listen(topic: string, listener: (v: any) => void) {
  let feed = feeds.get(topic);
  if (!feed) {
    feed = { listeners: new Set() };
    feeds.set(topic, feed);
    void call('subscribe', { topic }).catch(() => {});
  }
  feed.listeners.add(listener);
  if (feed.value !== undefined) listener(feed.value);
  return () => {
    feed.listeners.delete(listener);
    if (feed.listeners.size) return;
    feeds.delete(topic);
    void call('unsubscribe', { topic }).catch(() => {});
  };
}

export function useFeed<T>(topic: string): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    setValue(undefined);
    return listen(topic, setValue);
  }, [topic]);
  return value;
}

export function onMetric(id: string, listener: (values: Record<string, number>, time: number) => void) {
  const set = metricListeners.get(id) ?? new Set();
  metricListeners.set(id, set.add(listener));
  return () => void set.delete(listener);
}

/** Call an engine method now and then every `ms`. */
export function usePoll<T>(method: string, args: unknown, ms: number): { value?: T; error?: string } {
  const [result, setResult] = useState<{ value?: T; error?: string }>({});
  const key = JSON.stringify(args);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const value = await call(method, JSON.parse(key));
        if (live) setResult({ value });
      } catch (e: any) {
        if (live) setResult((r) => ({ ...r, error: e.message }));
      }
      if (live) timer = setTimeout(run, ms);
    };
    void run();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [method, key, ms]);
  return result;
}

export function useAction() {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (e: any) {
      if (alive.current) setError(e.message);
      return false;
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return { run, error, busy };
}
