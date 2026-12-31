# LocalDesk setup

## 1. Web app (GitHub Pages)
Upload everything here to the repository. Then open Settings > Pages, choose
"Deploy from a branch", branch main, folder /docs, and save.
Address: https://caelumestvolare.github.io/tradeabliteratedlocal/
Private repositories need a paid GitHub plan for Pages. The site itself is public.

## 2. Bridge (US Robinhood Crypto accounts)
1. Cloudflare dashboard > Workers & Pages > create a Hello World Worker.
2. Edit code, replace everything with `bridge/worker.js`, deploy.
3. Settings > Variables and Secrets:
   - Secrets: RH_API_KEY, RH_PRIVATE_KEY (base64), PASSCODE (24+ random characters)
   - Text: ALLOWED_ORIGIN = https://caelumestvolare.github.io (no path, no trailing slash), MAX_ORDER_USD = 25
4. Get the Robinhood key from Robinhood web, crypto settings.
Never paste keys into chat, the web app or the code.

## 3. Connect and test
Enter the Worker address and passcode in the sidebar. Try /rhquote BTC-USD, then /holdings.

## 4. Trading (only after step 3 works)
Add the text variable ALLOW_TRADING = 1. Orders are real; there is no paper mode.
The dollar limit applies per order and is an estimate. It is not a daily limit.
Delete ALLOW_TRADING to switch trading off. If a passcode or key leaks, revoke the
Robinhood key first.
