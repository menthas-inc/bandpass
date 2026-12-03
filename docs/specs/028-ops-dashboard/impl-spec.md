# 028 The operator's page, hosted, impl-spec

## Surfaces and tracks

Server only. No extension surface, no host page.

## Host page dependencies

None: nothing here reads or calls bandcamp.com.

## Data and sync

Nothing is stored. The page reads two things the server already makes: the night's report (`nightReport`, what `GET /night` gives the operator's key) and the crawl's state (`Crawl.state()`). Never on the page or in its fetches: a fan id, a name, a title, an address, a key, a job's params.

Two settings, both Railway variables:

| Variable | What |
| --- | --- |
| `BANDPASS_OPS_PASSWORD` | `scrypt$<salt hex>$<hash hex>`: the password's hash, made by `node server/ops.mjs hash` from stdin. Never the password |
| `BANDPASS_OPS_SECRET` | 32 characters or more, random: signs the cookie |

The password itself is in `~/.config/bandpass/ops.password` on the Mac (mode 600) and in the person's head or password manager.

## Permissions

None: the extension is untouched.

## The parts

- **`server/ops.mjs`**: `hashPassword`, the `Ops` class (`signIn(password, client)` → a cookie value or null, hashed with `crypto.scrypt` on the thread pool; ten wrong a minute an address, 120 checks a minute in all; `valid(cookieHeader)`; the cookie is `<expiry ms>.<HMAC-SHA256 of the expiry and the password's hash>`, compared in constant time). The address is the one the edge names (`X-Real-IP`), else the connection's: a caller who can forge it only moves their own count, the static files' loader, and the security headers every `/ops` answer carries: a content policy of `default-src 'none'` with scripts, styles, fonts and fetches from the page's own origin only, no framing, no referrer, no sniffing, no store.
- **`server/main.mjs`**: the `/ops` routes, in the one route table.

  | Route | Needs | Does |
  | --- | --- | --- |
  | `GET /ops` | the cookie, else a redirect to the sign-in | the page |
  | `GET /ops/login` | | the sign-in page |
  | `GET /ops/app.js`, `/ops/app.css`, `/ops/login.js`, `/ops/fonts/*` | | static, nothing secret in them |
  | `POST /ops/api/login` | | `{ password }` → the cookie, or 401, or 429 |
  | `POST /ops/api/logout` | | clears the cookie |
  | `GET /ops/api/summary` | the cookie | `{ now, night, crawl }` |
  | `POST /ops/api/crawl` | the cookie, and an `Origin` that is this server's when one is sent | `{ action: "pause" | "resume" }`, nothing else |

- **`server/ops/`**: `index.html`, `login.html`, `app.js`, `app.css`, `login.js`, and the two font files (copies of `public/fonts/`: the server's image holds `server/` alone).
- **The page** builds everything with DOM nodes and `textContent` (SEC-1); its charts are SVG it draws itself, one series each in ink or ochre, a hover line with the night's figures, and a table behind each chart. No library, nothing loaded from elsewhere (BP-5's spirit).

## Failure modes

| What | What the person sees |
| --- | --- |
| The server restarts | the next fetch fails: "The server did not answer at HH:MM; trying again", the last figures kept and greyed |
| The cookie has expired | the fetch is a 401: the page goes to the sign-in |
| The crawl is off | the crawl section says so; the rest is as usual |
| No night has run on this code yet | each part says what is missing |

## Reuse and skips

| Piece | Rung |
| --- | --- |
| The figures | already in this codebase: `nightReport`, `Crawl.state()` |
| Routes, limits, log line | already in this codebase: `ROUTES`, `Minute`, `Raw` |
| Password hash, cookie signature | platform: `crypto.scryptSync`, `createHmac`, `timingSafeEqual` |
| The page | new code: one HTML file, one script, one stylesheet |

Left out: sessions in a table (the cookie is its own proof), usernames, a charting library, a build step, dark mode.

## Constitution check

SEC-1: no secret in source; the password is never stored, the hash and the secret are variables; everything drawn is text. SEC-2: the cookie is the server's own signature and opens `/ops` alone. BP-3: nothing of a session. BP-6: counts, times, sizes and outcomes only (a test reads the summary for anything shaped like a fan). BP-9: the brand's tokens; an entry in `design/decisions.md`.
