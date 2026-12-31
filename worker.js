// LocalDesk Robinhood bridge. Secrets: RH_API_KEY, RH_PRIVATE_KEY, PASSCODE
// Variables: ALLOWED_ORIGIN, ALLOW_TRADING ("1" to enable), MAX_ORDER_USD
const enc = new TextEncoder();
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));

async function samePasscode(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

async function robinhood(env, method, path, body = '') {
  // Wrap the 32-byte Ed25519 seed in the PKCS#8 header WebCrypto expects
  const der = new Uint8Array([...bytes('MC4CAQAwBQYDK2VwBCIEIA=='), ...bytes(env.RH_PRIVATE_KEY).slice(0, 32)]);
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await crypto.subtle.sign('Ed25519', key, enc.encode(env.RH_API_KEY + ts + path + method + body));
  const r = await fetch('https://trading.robinhood.com' + path, {
    method, body: body || undefined,
    headers: { 'x-api-key': env.RH_API_KEY, 'x-timestamp': ts, 'x-signature': b64(sig), 'Content-Type': 'application/json; charset=utf-8' },
  });
  return { status: r.status, data: await r.json().catch(() => ({ error: 'Unreadable reply from Robinhood' })) };
}

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || 'null',
      'Access-Control-Allow-Headers': 'Content-Type, X-Passcode',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    const reply = (data, status = 200) => Response.json(data, { status, headers: cors });
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.PASSCODE || env.PASSCODE.length < 24) return reply({ error: 'Set a PASSCODE of 24+ characters' }, 500);
    if (!(await samePasscode(request.headers.get('X-Passcode') || '', env.PASSCODE))) return reply({ error: 'Wrong passcode' }, 401);

    try {
      const url = new URL(request.url);
      const symbol = url.searchParams.get('symbol') || '';
      const quote = s => robinhood(env, 'GET', `/api/v1/crypto/marketdata/best_bid_ask/?symbol=${s}`);
      const valid = s => /^[A-Z0-9]+-USD$/.test(s);
      const send = r => reply(r.data, r.status);

      if (request.method === 'GET' && url.pathname === '/quote' && valid(symbol)) return send(await quote(symbol));
      if (request.method === 'GET' && url.pathname === '/holdings') return send(await robinhood(env, 'GET', '/api/v1/crypto/trading/holdings/'));
      if (request.method === 'POST' && url.pathname === '/order') {
        if (env.ALLOW_TRADING !== '1') return reply({ error: 'Trading is off' }, 403);
        const { id, side, symbol: s, qty } = await request.json();
        if (!['buy', 'sell'].includes(side) || !valid(s) || !/^\d+(\.\d+)?$/.test(qty) || !(Number(qty) > 0) || !id)
          return reply({ error: 'Invalid order' }, 400);
        // Size cap, estimated from the current quote. If there is no price, refuse.
        const q = (await quote(s)).data.results?.[0];
        const price = Number(q?.ask_inclusive_of_buy_spread ?? q?.price);
        const max = Number(env.MAX_ORDER_USD || 25);
        if (!(price > 0) || !(price * Number(qty) <= max)) return reply({ error: `Refused: over the $${max} limit or no price` }, 403);
        const body = JSON.stringify({ client_order_id: id, side, type: 'market', symbol: s, market_order_config: { asset_quantity: qty } });
        return send(await robinhood(env, 'POST', '/api/v1/crypto/trading/orders/', body));
      }
      return reply({ error: 'Unknown route' }, 404);
    } catch (e) {
      console.error(JSON.stringify({ error: e.message }));
      return reply({ error: 'Bridge error: ' + e.message }, 500);
    }
  },
};
