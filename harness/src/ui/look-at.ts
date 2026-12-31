import type { Desk } from '../shared/types';
import { rowsIn, ROW, type ScreenView, type SeenWindow } from '../shared/screen';
import { call } from './store';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const px = (n: number) => `${Math.round(n)} px`;

/** A panel is a page of its own, so it has to say itself how large its content is. */
function askPanel(frame: HTMLIFrameElement) {
  return new Promise<{ height: number; seen: number; width: number; seenWidth: number; blank: boolean; film: boolean; page: boolean } | undefined>((resolve) => {
    const done = (v?: any) => { removeEventListener('message', hear); clearTimeout(timer); resolve(v); };
    const hear = (e: MessageEvent) => { if (e.source === frame.contentWindow && e.data?.type === 'size') done(e.data); };
    const timer = setTimeout(done, 700);
    addEventListener('message', hear);
    frame.contentWindow?.postMessage({ type: 'measure' }, '*');
  });
}

/** How much has to be scrolled to. What only hides its overflow, such as a chart, does so on purpose. */
function overflow(body: HTMLElement) {
  let [down, right] = [0, 0];
  for (const el of [body, ...body.querySelectorAll<HTMLElement>('*')]) {
    if (!el.clientHeight || el.closest('select, textarea, [role=toolbar]') || !/auto|scroll/.test(getComputedStyle(el).overflow)) continue;
    down = Math.max(down, el.scrollHeight - el.clientHeight);
    right = Math.max(right, el.scrollWidth - el.clientWidth);
  }
  return { down, right };
}

async function inspect(el: HTMLElement, desk: Desk, area: DOMRect): Promise<SeenWindow> {
  const id = el.dataset.widget!;
  const body = el.querySelector<HTMLElement>('.body')!;
  const at = el.getBoundingClientRect();
  const problems: string[] = [];
  let { down, right } = overflow(body);
  const frame = body.querySelector('iframe');
  if (frame) {
    let size = await askPanel(frame);
    // A film needs a few seconds for its first picture. Of a page from a website nobody here can tell when it is ready.
    for (let i = 0; i < 10 && size?.film; i++) { await wait(500); size = await askPanel(frame); }
    if (size?.page) await wait(4000);
    if (!size) problems.push('the panel has not loaded');
    else {
      down = Math.max(down, size.height - size.seen);
      right = Math.max(right, size.width - size.seenWidth);
      if (size.blank) problems.push('the panel is blank');
      if (size.film) problems.push('its video has not started yet. It may still be loading, so a black picture does not mean that it is broken');
      if (size.page) problems.push('it shows a page or video from a website, which can take longer to load than this look. If it is black or empty in the picture, do not call it broken: say that you could not see it play');
    }
  }
  if (down > 8) problems.push(`the lowest ${px(down)} of its content are cut off and need scrolling. ${Math.ceil(down / ROW)} more rows would show them`);
  if (right > 8) problems.push(`${px(right)} of its content are cut off on the right`);
  for (const e of body.querySelectorAll<HTMLElement>('.empty, .error')) if (e.textContent?.trim()) problems.push(`it says: ${e.textContent.trim().slice(0, 200)}`);
  if (!frame && !body.textContent?.trim() && !body.querySelector('canvas, svg, img')) problems.push('it is blank');
  const out = at.top >= area.bottom - 4 || at.bottom <= area.top + 4;
  return {
    id, kind: desk.widgets.find((w) => w.id === id)?.kind ?? '', title: el.querySelector('h3')?.textContent ?? '', height: Math.round(body.clientHeight),
    onScreen: out ? 'no' : at.bottom > area.bottom + 4 || at.top < area.top - 4 ? 'part' : 'all', problems,
  };
}

/** Looks at the workspace as it is on the screen now. It never brings another workspace to the front. */
async function view(desk: Desk | undefined, widget?: string): Promise<ScreenView> {
  if (!desk) return { hidden: 'This workspace is gone.' };
  if (!desk.widgets.length) return { hidden: 'This workspace has no windows yet, so there is nothing to look at. A look at the sidebar, the top bar or the chat is not possible: the files you changed were checked when they were saved.' };
  const shown = () => document.querySelector<HTMLElement>('.stage')?.dataset.shows === desk.id;
  const find = () => document.querySelector<HTMLElement>(`main.workspace[data-desk="${CSS.escape(desk.id)}"]`);
  const open = () => document.querySelector('dialog[open]');
  // A new layout needs a moment to appear, and its windows another one to load.
  for (let i = 0; i < 10 && !find(); i++) await wait(200);
  let main = find();
  if (!main) return { hidden: shown() ? 'The windows have not appeared yet.' : 'The user has another workspace on the screen now, so this one cannot be seen.' };
  await wait(1200);
  for (let i = 0; i < 16 && [...main.querySelectorAll('.empty')].some((e) => e.textContent?.trim().endsWith('…')); i++) await wait(250);
  main = find();
  if (!main) return { hidden: 'The user went to another workspace, so this one cannot be seen now.' };
  const one = widget ? main.querySelector<HTMLElement>(`[data-widget="${CSS.escape(widget)}"]`) : undefined;
  if (widget && !one) return { hidden: `There is no window "${widget}" on this workspace now. Its windows: ${desk.widgets.map((w) => `${w.id} (${w.kind})`).join(', ') || 'none'}.` };
  const before = main.scrollTop;
  if (one) one.scrollIntoView({ block: 'nearest' });
  try {
    if (one) await wait(200);
    const area = main.getBoundingClientRect();
    const windows = await Promise.all((one ? [one] : [...main.querySelectorAll<HTMLElement>('[data-widget]')]).map((el) => inspect(el, desk, area)));
    const seen: ScreenView = { rows: rowsIn(main.clientHeight), windows };
    // Settings and other dialogs are none of the AI's business, so there is no picture while one is open.
    if (open()) return { ...seen, noPicture: 'The user has a dialog open in front of the workspace.' };
    const b = (one ?? main).getBoundingClientRect();
    const [x, y] = [Math.max(b.left, area.left), Math.max(b.top, area.top)];
    const picture = await window.harness.picture?.({ x, y, width: Math.min(b.right, area.right) - x, height: Math.min(b.bottom, area.bottom) - y }).catch(() => undefined);
    if (open() || find() !== main) return { ...seen, noPicture: 'The user opened something else at that moment.' };
    return picture ? { ...seen, picture, covered: Boolean(document.querySelector('.toasts .alert')) } : { ...seen, noPicture: 'The app window is closed or minimised.' };
  } finally {
    if (one) main.scrollTop = before;
  }
}

export async function lookAt({ id, desk, widget }: { id: string; desk?: Desk; widget?: string }) {
  const seen = await view(desk, widget).catch((e) => ({ hidden: `It could not be looked at: ${e.message}` }));
  await call('looked', { id, seen });
}
