# The session token

A device has one user and the front listens on its loopback port, so a session does not say who someone is.
It says one thing: the page holds this install's token. That keeps any other website the person has open from
calling the loopback API with the person's own browser.

## The choices

| choice | why |
|---|---|
| one random token per install, 32 bytes as hex, drawn at the first start and kept in `session-token` under the auth folder (`STUDIO_AUTH_DIR`, else `<mediatek>/.auth`), mode 0600 where the OS has modes | a token that outlives a restart keeps the page's cookie valid; the owner alone may read it |
| `K7_SESSION_TOKEN` names the token instead, for a bed or a test | the suites hold the token without reading a file of the instance |
| the page presents it as the cookie `k7.sid`: `HttpOnly`, `SameSite=Strict`, `Path=/`, never `Secure` | no script of the page reads it, a request another site starts does not carry it, and a device's page is http on loopback |
| the token is compared in constant time, and an empty token matches nothing | a front started with no token answers no session |
| `GET /auth/me` hands the token over when the request holds none, and answers `{ user }` either way, unless the host set a launch secret | the page asks it first (`AuthGate`), so a dev session, a bed and a test get the cookie with no host-specific step |
| a device's host (the desktop app, the phones) draws a **launch secret** per launch and hands it to the front as `K7_LAUNCH_SECRET`; then `/auth/me` answers 401 to a request without the cookie, and the cookie comes from `GET /auth/launch` alone | any process of the machine reaches loopback and names a loopback `Host`, so a bare `/auth/me` handed it the whole backend: on Android, any app |
| the host opens its window, and the desktop app the browser, on a launch link it signs: `t` (milliseconds), `n` (a random nonce) and `m`, the hex HMAC-SHA256 of `k7-launch:<t>:<n>` under the secret; the front takes a link once, within two minutes, and lands on `next`, a path of its own | the secret stays in the host and the front; a link left in the browser's history is spent, and a link to another site is never followed |
| the phones' functional builds (Android's `e2e` build, an iOS run naming `K7_STUDIO_PORT`) set no launch secret | their suites take the cookie from `/auth/me` as the beds do |
| the launch secret is not handed to the supervisor nor the engine; the front tells them `STUDIO_ENGINE_PAIR_LOOPBACK=1` instead | neither has a use for the secret, and the engine must not trust a loopback socket the front would refuse (`apps/k7-daw-backend/packages/k7-runtime-server/docs/pairing.md`) |
| that answer is refused with 403 when the browser says `Sec-Fetch-Site: cross-site`, and every route is behind `web::guard` first: a loopback peer, a loopback `Host`, then the Origin and cross-site refusals | a page on another site, or a rebound name, is given no cookie and reads no answer |
| the one user is `session::local_user()`, `dev@example.com`, whatever the cookie | nothing else names an account on a device |
| there is no sign-out and no revocation | one user on one machine has nothing to end; deleting `session-token` and restarting issues a new token |
| the page asks the file hub's hello only after `/auth/me` answered (`appMain.tsx`) | the hello needs the cookie, which the first `/auth/me` hands over |

## What this does not stop

A process of the machine that can read the auth folder holds the token; that folder is the owner's alone. Without a
launch secret (a dev session, a bed, a test), any process that reaches loopback still asks `/auth/me` and gets
the token, and drives the engine's loopback port, which pairs only under a launch secret (`apps/k7-daw-backend/packages/k7-runtime-server/docs/pairing.md`).
