import type { Heartbeat } from '../shared/types';

export const HEARTBEAT: Heartbeat = { minutes: 240, from: '08:00', to: '22:00' };
/** The AI answers with this when there is nothing worth the user's time. */
export const QUIET = 'NOTHING_NEW';
const DAY = 20 * 3_600_000;

const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** From 22:00 to 06:00 goes over midnight. The same time twice means always. */
export function inHours(h: Heartbeat, now: Date) {
  const [from, to, at] = [minuteOf(h.from), minuteOf(h.to), now.getHours() * 60 + now.getMinutes()];
  return from === to || (from < to ? at >= from && at < to : at >= from || at < to);
}

/** `last` is the last check-in or the last thing the user wrote, whichever is later: nobody needs a ping while they are here. */
/** With something open it goes on through the night. */
export const isDue = (h: Heartbeat, last: number, now: number, open = false) => h.minutes > 0 && now - last >= h.minutes * 60_000 && (open || inHours(h, new Date(now)));

export function checkInText(facts: string[], lastPing: number, now: number, night = false) {
  return `Check-in. The clock woke you, nobody wrote. Since the last check-in:
${facts.map((f) => `- ${f}`).join('\n')}

1. Look at open positions, resting orders and strategies, and at anything the user asked you to look after. Use tools where the facts above are not enough. Fix what you were already asked to manage. Do not open a new trade unless the user told you to trade that account by yourself.
2. If a trade, strategy or backtest has finished and taught you something that will hold next time, save it with remember.
3. End with a message to the user of at most three short sentences. It goes out as a notification, so it has to make sense alone. Say what changed and what needs them, with exact numbers. If nothing is running, one concrete thing you saw in the markets they care about, or one question about what they want next, is worth sending.
${night ? `It is outside the hours the user wants to hear from you. Write only if something open needs them now. Otherwise answer with exactly ${QUIET} and nothing else.` : now - lastPing > DAY ? 'You have not written to them for a day, so write something this time.' : `If nothing has changed that is worth interrupting them for, answer with exactly ${QUIET} and nothing else.`}`;
}

/** What the AI gets when the app saw something happen to an open order or position. */
export const eventText = (facts: string[]) => `Something happened to what is open. The app noticed it, nobody wrote:
${facts.map((f) => `- ${f}`).join('\n')}

1. Read the account with portfolio, and the market if the price matters. Then decide by the plan you and the user agreed on: move or cancel orders, add a missing stop, take profit, or leave it. Do not open a new trade unless the user told you to trade that account by yourself. If a running strategy manages it, leave the trading to the strategy unless something is wrong.
2. Every position that is left needs a stop, and orders whose reason is gone should be canceled. Set or renew watches at the prices where you would act next.
3. If a trade is finished and taught you something that will hold next time, save it with remember.
4. End with a message to the user of at most three short sentences: what happened, what you did, and what needs them. It goes out as a notification, so it has to make sense alone. If you did nothing and it does not matter to them, answer with exactly ${QUIET} and nothing else.`;
