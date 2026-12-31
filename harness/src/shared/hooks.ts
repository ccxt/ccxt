/** Built into the app, and listed in Settings so that people know it is there. */
export const ALWAYS_ON = [
  { name: 'Order limits', when: 'Before every order', does: 'Checks your limits, allowed markets and the halt switch, and asks you where the account says so.' },
  { name: 'Watch open trades', when: 'While something is open', does: 'Wakes the AI on fills, cancels and big moves. The size of a big move is in Memory and check-ins.' },
  { name: 'Missing stop', when: 'Two minutes after a trade opens', does: 'Looks for a stop. If there is none, the AI is woken for its own trades, and you are told about yours.' },
  { name: 'Trade log', when: 'After every fill', does: 'Adds a line to logs/trades.csv, which opens in Excel.' },
  { name: 'Daily log', when: 'At midnight', does: 'Adds the value of your accounts, the change, orders and fees to logs/days.csv.' },
];
