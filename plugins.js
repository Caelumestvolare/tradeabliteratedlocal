// A plugin is {name, help, run(args, ctx)}. Plugins run only when you type /name.
const sym = s => { s = (s || 'BTC-USD').toUpperCase(); if (!/^[A-Z0-9]+-USD$/.test(s)) throw Error('Use a pair like BTC-USD'); return s; };
const show = x => '```json\n' + JSON.stringify(x, null, 2) + '\n```';
async function order(side, [s, qty], ctx) {
  const symbol = sym(s);
  if (!(Number(qty) > 0)) throw Error(`Usage: /${side} BTC-USD 0.0001`);
  const quote = await ctx.rh('/quote?symbol=' + symbol);
  if (!confirm(`REAL MARKET ORDER\n${side.toUpperCase()} ${qty} ${symbol}\n\n${JSON.stringify(quote.results?.[0], null, 1)}\n\nPlace it?`)) return 'Order cancelled.';
  try { return show(await ctx.rh('/order', { id: crypto.randomUUID(), side, symbol, qty })); }
  catch (e) { return `${e.message}\nIf this was a network error, check Robinhood before trying again: the order may have gone through.`; }
}
export default [
  { name: 'rhquote', help: '/rhquote BTC-USD', run: async ([s], ctx) => show(await ctx.rh('/quote?symbol=' + sym(s))) },
  { name: 'holdings', help: '/holdings', run: async (_, ctx) => show(await ctx.rh('/holdings')) },
  { name: 'buy', help: '/buy BTC-USD 0.0001', run: (a, ctx) => order('buy', a, ctx) },
  { name: 'sell', help: '/sell BTC-USD 0.0001', run: (a, ctx) => order('sell', a, ctx) },
  { name: 'quote', help: '/quote BTC-USD', run: async ([s], ctx) => { const q = (await ctx.get(`https://api.coinbase.com/v2/prices/${sym(s)}/spot`)).data; return `${q.base}: ${q.amount} ${q.currency} (Coinbase spot)`; } },
  { name: 'watch', help: '/watch BTC-USD (every 5s; /watch off)', run: ([s], ctx) => ctx.watch(s === 'off' ? null : sym(s)) },
  { name: 'py', help: '/py print(2**10)', run: (_, ctx) => ctx.python(ctx.raw) },
];
