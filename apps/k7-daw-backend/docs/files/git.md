# The git routes (`/api/files/git/*`)

A workspace under git, its remote, its commits and its merges, answered by `apps/k7-daw-backend/packages/k7-front/src/routes/files/service/native/git.rs` (with `git_sync.rs`, `git_keys.rs` and the forge seam: `git_forge.rs`, `git_forge_routes.rs`, `git_forge_api.rs`, `git_forge_token.rs`, `git_github.rs`, and Forgejo's `git_forgejo.rs`, `git_forgejo_flow.rs`, `git_forgejo_servers.rs`)
over `apps/k7-daw-backend/packages/k7-git` (`../git.md`). The choices of the repository, the transports, LFS and the merge are on that page; this one is the contract.

## The routes

| route | body or query | answer |
|---|---|---|
| `GET /git/state?workspace=` | | `{ mode: "none" \| "local" \| "connected", branch, remote, user, ahead, behind, changed, merge, lastFetch, remoteEmpty?, autosave }`; `autosave` is `{ branch, at, unsent }` once the person's technical branch exists here (`at` in milliseconds, `unsent` while the remote lacks its tip), null before; `lastFetch.at` is in milliseconds since the epoch (the fetch cadence keeps seconds); `remoteEmpty: true` when connected, a fetch worked and `origin/<branch>` does not exist (nobody has pushed), absent otherwise; `merge` is the number of conflicts without a choice, absent when no merge waits; a remote with no branch yet makes `ahead` the number of commits on `HEAD` and `behind` 0 |
| `GET /git/status?workspace=` | | `{ entries: [{ path, change, from?, size, binary, lfs, tooLarge }] }` |
| `GET /git/log?workspace=&limit=&before=` | | `{ commits: [{ id, subject, author, time, device, files_changed }] }` |
| `POST /git/connect` | `{ workspace, url, hostKey? }`; `url` is an ssh address, anything else is 400 `ssh-only` | `{ ok, remote, lfsWarning? }`; the repository is made when there is none, the device's key signs in and the sign-in is proved by a fetch through an anonymous remote before the workspace points at the address |
| `POST /git/clone` | `{ url, name, background?, ...the same }` | `{ ok, name }` once the new workspace is whole; with `background: true`, `{ ok, name, job }` once the remote let the device in, the clone going on as a job (see "Clone" below) |
| `GET /git/clone` | | `{ jobs: [{ name, state: "running" \| "waiting" \| "done" \| "failed", phase: "connect" \| "objects" \| "checkout" \| "files", done, total, attempt, error }] }`: this account's clones, an ended one for 15 s more; `done` and `total` count the phase's own unit (objects, files, bytes), `total` 0 while unknown |
| `POST /git/commit` | `{ workspace, message, exclude? }`; `exclude` names files over 2 GiB to leave out (any other path is `bad-path`), and an unexcluded one is `too-big` | `{ ok, id }` |
| `POST /git/push` | `{ workspace }` | `{ ok }` |
| `POST /git/pull` | `{ workspace, message? }` | `{ ok, state: "up-to-date" \| "fast-forward" \| "merged" \| "conflicts" \| "empty-remote", conflicts? }` |
| `GET /git/merge?workspace=` | | `{ pending, theirs, conflicts: [{ id, path, kind, keyPath?, line?, base, mine, theirs, both, choice }] }` |
| `POST /git/merge/resolve` | `{ workspace, choices: [{ id, choice }] }` | `{ ok, id }` |
| `POST /git/merge/abort` | `{ workspace }` | `{ ok }` |
| `GET` / `POST /git/identity` | `{ name, email }` | `{ name, email, nameSource, emailSource }`, per device, the one identity of Settings (`apps/k7-daw-frontend/docs/settings.md`); a field left empty is answered with a suggestion and its source (`github`, `forgejo`, `git-config`, `system`; `null` for a typed field), from the signed-in forge, the desktop's git config or the system account in that order (`apps/k7-daw-frontend/docs/git.md`, "The commit author"); only typed fields are stored, and a commit with an identity still incomplete after the sources is refused `no-identity` |
| `GET /git/key` | | `{ publicKey, synced }`: the one ed25519 public key as an `authorized_keys` line, made on the first call, and whether its keychain item travels to the person's other Apple devices; on a Mac that kept its own key beside the shared one, `oldKey: { publicKey, hosts }`, `hosts` being the `host:port` that took the old key at their last sign-in since the front started; the private half is never answered |
| `POST /git/forget-old-key` | | `{ ok, forgotten }`: deletes the Mac's old key and nothing else (`../git.md`, "Credentials") |
| `POST /git/forget-host` | `{ host, port? }` | `{ ok, forgotten }` |
| `POST /git/focus` | `{ workspace, front, opened? }` | `{ ok }`: the page says it is in front, which drives the fetch; the page repeats it with each state poll, and a page silent for 10 minutes (two fetch periods) is no longer in front; `front: false` auto-saves the workspace at once |

### Forges: sign in with GitHub or a Forgejo server (`git_forge_routes.rs`)

A forge is one account's server: GitHub, built in, and each Forgejo server the person added. Every route
is `/git/forges/<id>/...`, `<id>` being the forge's host (`github.com`), with its port when it is not the scheme's
(`git.example:3000`); `/git/github/...` is the same route for GitHub under its first name, which the page and the e2e
spec call. The codes below are GitHub's: a forge's own prefix replaces `github` (`forgejo-signout`).

| route | body or query | answer |
|---|---|---|
| `GET /git/forges` | | `{ forges: [{ id, kind: "github" \| "forgejo", name, available, login?, scopes[], synced, url? }] }`, every account this device offers, signed in or not, `url` being a Forgejo server's address, `synced` whether a sign-out (and a Forgejo server's removal) reaches the person's other Apple devices; no network call |
| `GET /git/forges/<id>` (`/git/github`) | | `{ available, login?, scopes[] }`; `available` is false only when the front runs with an empty `K7_GITHUB_CLIENT_ID`, and every other route here but `signout` then answers 404 `github-unavailable`; an id no account has is 404 `unknown-forge`; no network call |
| `POST …/start` | `{ scopes }` | `{ userCode, verificationUri, interval, expiresIn }`; the device code stays in the front |
| `POST …/poll` | | `{ state: "pending" \| "slow_down" \| "expired" \| "denied" \| "ok", interval, login?, keyNote? }`; on `ok` the token is kept, the device's key is uploaded and GitHub's ed25519 host key is trusted for `github.com:22` before the answer; `keyNote` is a sentence when the key could not be added (already used on another account) |
| `GET …/repos` | | `{ repos: [{ fullName, sshUrl, private, pushedAt, k7 }] }`, most recently pushed first, up to ten pages of a hundred; 403 `scope` without `repo`, 401 `github-signout` when GitHub refuses the token (it is dropped) |
| `POST …/repos` | `{ name, private? }` (private by default) | `{ sshUrl, fullName }`; the repository gets the `k7-workspace` topic; a refusal such as a taken name is 422 `invalid` with GitHub's sentence |
| `POST …/signout` | | `{ ok }`; the token goes, from every Apple device where it syncs; the uploaded key stays |

### Forgejo (`git_forgejo.rs`, `git_forgejo_flow.rs`, `git_forgejo_servers.rs`)

A server added without a client id signs in through Forgejo's built-in "Git Credential Manager" client
(`e90ee53c-94e2-48ac-9358-a874fb9e0662`), so nothing is registered on it. Where its admin turned the built-in clients
off, the person registers one OAuth2 application (public, no secret) with the two redirects the probe answers, and gives
k7 its client id. The rows below are Forgejo's where they differ from the table above.

| route | body or query | answer |
|---|---|---|
| `POST /git/forges/probe` | `{ url }` (`https://` when no scheme is typed) | `{ id, url, version, pageSize, lfs, rootUrl, rootAnswers, redirects, scopes }`, read without a token from `/api/v1/version`, `/settings/api` (`max_response_items`), `/settings/repository` (`lfs_disabled`) and the OpenID configuration's `issuer` (the server's ROOT_URL); `redirects` is `["http://127.0.0.1/api/files/git/forge/callback", "rocks.k7.daw://callback"]`, the two to register; nothing is kept; 400 `bad-address`, 502 `offline` or `not-forgejo` |
| `POST /git/forges` | `{ url, clientId?, sshHost?, sshPort? }` (the address's host and 22 by default; no client id is the built-in client) | the probe's answer with `added: true`; the server is kept, replacing one of the same id, and a new client id drops its token |
| `POST …/remove` | | `{ ok }`: the token and the server go, from every Apple device where they sync; the uploaded key stays; GitHub is 400 `built-in` |
| `POST …/start` | `{ redirect?: "app" }` | `{ authorizeUrl, redirect, expiresIn }`: the page opens `authorizeUrl` in the browser; the redirect is `http://127.0.0.1:<the front's port>/` for the built-in client, whatever was asked; for a registered client it is `http://127.0.0.1:<the front's port>/api/files/git/forge/callback`, or `rocks.k7.daw://callback` with `"app"` |
| `GET /git/forge/callback` | `?code&state`, or `?error&error_description&state` | a small HTML page for the browser tab ("Signed in to … : you can close this tab", or the error); the code is exchanged, the token kept and the key uploaded before it answers; an app shell that catches `rocks.k7.daw://callback?…` forwards the same query here, and the front's root sends a built-in client's return on here (a 302 from `routes/last`) |
| `POST …/poll` | | `{ state: "pending" \| "ok" \| "denied" \| "error" \| "expired", login?, scopes?, keyNote?, error? }`: how the callback ended, said once, then `expired` |
| `GET …/repos` | | as GitHub's, in Forgejo's order (by name), `limit` being the server's page size; 401 `forgejo-signout` when the refresh is refused |
| `POST …/repos` | `{ name, private? }` | as GitHub's; 409 `taken` when the name is taken |

### The forge seam (`git_forge.rs`)

| choice | why |
|---|---|
| what differs per forge is data in a `Profile` (id, name, ssh host, keychain entry, REST base and media type, the repository list's first page and page count, the repository scope) plus a few `Forge` methods matched per variant: the sign-in (`start`, `poll`, a `Step` that ends with a token), the granted scopes, the refresh, the host-key policy, the key list's address, the topic on a new and on an existing repository | forges differ there and nowhere else: GitHub has a device flow and publishes its host keys, while a self-hosted Forgejo has neither (an authorization code with PKCE, and the host key asked on the first connect); the keys, repositories and topics are the same calls |
| `Forge` is an enum, one variant and one file per forge (`git_github.rs`), rather than a trait object | the sign-in is async, and a new forge then touches the seam's matches, never another forge's file |
| every route over a forge is shared (`git_forge_routes.rs`): the end of a sign-in, the key, the repository pages over `Link`, creation, the topic after a connect, the sign-out | one place holds the token's rules: read from the keychain per call, never answered, a 401 drops it |
| each device uploads its own key the first time it sees a signed-in account, whichever device signed in: reading `GET /git/forges` starts it on a task of its own, and the repository list and creation wait for it; a per-device marker (keychain host `key-on:<forge id>`, user the key's fingerprint, never a token host so it never syncs) says it is done, a sign-out clears it, a failure is one log line and is retried at the next read | a token that arrived from another Apple device does not say this device's key is on the host, and a Mac that adopts the shared key has a new fingerprint; the marker is keyed by fingerprint, so the next read uploads the key the device signs in with; the answer never waits on a forge |
| the key is looked up by its `SHA256:` fingerprint before it is posted | Forgejo refuses a key already on any account and can filter its list by fingerprint; GitHub's list compares the same way |
| an account's token sits in its own keychain entry; GitHub keeps `github-oauth`, a Forgejo server takes `forge:<id>` | nobody signed in before the seam is signed out by it; on Apple devices these entries sync (`../git.md`, "Credentials") |

### Forgejo's choices

| choice | why |
|---|---|
| the Forgejo servers are a list (id, address, client id, ssh host and port, page size) in the host's roaming store, one key `forge.<id>` per server, copied to the account's own `.k7-forges.json`; off Apple devices the file is the only list (`../roam.md`) | the person adds a server once for all their Apple devices; a client id is no secret, and the two redirects are the same on every device |
| a server is kept only once `/api/v1/version` answered; LFS being off or ROOT_URL not answering is said (`lfs`, `rootAnswers`), not refused | LFS goes over HTTP(S) to ROOT_URL, not over SSH, so a device that cannot reach it syncs no large file; the person may still want the rest |
| an address may be `http://` | a server on the home network often has no certificate; the person typed it |
| the sign-in is an authorization code with PKCE S256 in the browser, scopes `write:user write:repository` asked once | Forgejo has no device flow, requires PKCE of a public client, and refuses a later sign-in that asks other scopes |
| the built-in client unless the person gives a client id; its return is the front's root, on every host | Forgejo enables `git-credential-oauth`, `git-credential-manager`, `tea` and `fj` by default (`[oauth2] DEFAULT_APPLICATIONS`), so a sign-in needs nothing registered; their redirect is `http://127.0.0.1` alone, matched with the port stripped and the path exact, so the return is the root and never the app's scheme; the consent page asks to allow "Git Credential Manager" |
| a registered client's loopback redirect is one exact path on literal `127.0.0.1`, registered without a port; the app's scheme is the second redirect | Forgejo matches the path exactly, takes any port on `127.0.0.1` only (not `localhost` nor `[::1]`); the phone apps return through the scheme, whose query their shell forwards to the callback (`apps/k7-daw-frontend/docs/git.md`), with nothing registered again |
| the callback is answered without k7's session cookie (`apps/k7-daw-backend/packages/k7-front/src/routes/files/hub/proxy.rs` lets that one GET through); the 32-byte `state` the front drew is what ties it to the sign-in, and it is spent on first use | the browser arrives from the server, cross-site, or is the system browser that never held the cookie; the PKCE verifier stays in the front, so a stolen code is worth nothing |
| an access token within a minute of its expiry is refreshed before the call, under a lock per account, and the new refresh token is in the keychain before the new access token is used | a refresh token is single-use: one lost between the exchange and the keychain would leave nothing to refresh with, and two calls refreshing at once would spend the same one twice |
| the entry is read again under the lock before a refresh; after a refusal it is read once more, and a refresh token other than the one spent is tried once; only then is the token dropped, unless the entry moved on meanwhile, and the answer is `forgejo-signout`; a server that cannot be reached answers `offline` and keeps it | on Apple devices the entry is shared, and Forgejo keeps one grant per user and application: another device may have spent the token and kept the next; a reuse ("token was already used") revokes the newest token on Forgejo 17, so the retry saves a sign-in only where the server does not, and the read before the refresh is what avoids the reuse; git never needs the token, only Setup, Connect and Clone do |
| the key is looked up with `?fingerprint=` before it is posted, titled `k7 — <device>`; a taken title is tried once more with the key's short fingerprint beside it; a 422 "has been used" after a miss is "This key belongs to another account on <server>" | Forgejo refuses a key already on any account with the same sentence, and a title is unique per account |
| the topic is `PUT /repos/{o}/{r}/topics/k7-workspace`, on a new repository and after connecting an existing one, silent on 403 | it adds one topic and keeps the others; `topics` is ignored at creation; a collaborator cannot tag |
| a new repository is `{ private: true, auto_init: false, default_branch: "main" }` | the workspace's first push makes its history; Forgejo's `private` defaults to false |
| a Forgejo host key is trusted on first use: the first connect asks the fingerprint question | Forgejo publishes no host keys |

A refusal is `{ error, code }` with the codes of `k7-git`'s errors (`ssh-only`, `unauthorized`, `behind`, `uncommitted`, `unknown-host` with `fingerprint`,
`host-key-changed` with `expected` and `fingerprint`, `no-lfs`, `offline`, `unresolved`, `unparsable`, `merge-moved`, `bad-path`, ...).

## Choices

| choice | why |
|---|---|
| a body carries no secret: the device's own key signs in, and a trusted host key in a body is kept per device and never logged | a workspace folder is copied and shared; its secrets are not |
| a remote that is not an ssh address is refused before any network call, `https://` and `file://` alike, unless the front is started with `K7_GIT_ALLOW_FILE` | HTTPS is not offered: a token typed into a page is a secret one more place; the flag is the tests' and the e2e bed's seam |
| a key refusal (`unauthorized`) on a clone, connect, pull or push whose remote names the ssh host and port of a signed-in forge account uploads the device's key to that account and retries once; with no such account the refusal stands | the background upload that follows `GET /git/forges` races the first git call, and a "key is on the account" marker can be stale (`git_key_retry.rs`) |
| the routes run libgit2 on a blocking thread through `Net::blocking` | the front's runtime is never held by a clone |
| a pull with changes and no `message` is `uncommitted` (409); with one it commits first | "mine" is then always a commit |
| every route answers 403 `device-only` on a server front, a device's own front (`STUDIO_LOCAL_USER`; no médiathèque is needed) only, and a front started with `K7_GIT_ALLOW_FILE`, which is a test bed | a server would keep tokens and keys in a plain file and `connect` could make it call its own loopback services |
| the token is kept in the device's secrets store under its own entry, with GitHub's granted scopes read from `X-OAuth-Scopes`; no route answers it | a token is the person's whole account: it reaches no page, and leaves the device only as an iCloud Keychain item on Apple devices |
| the device flow, the key list and the repositories are called from the front with the front's own HTTPS client; the base addresses are `K7_GITHUB_WEB_URL` and `K7_GITHUB_API_URL`, honoured only when their host is 127.0.0.1, ::1 or localhost (a test's fake) and ignored with one log line otherwise; the client id is k7's registered OAuth App, compiled in, and `K7_GITHUB_CLIENT_ID` overrides it at run only (empty turns the path off), because a variable read at build would rebuild the front | the login endpoints have no CORS, and the client id is public; the variables are the tests' seam |
| only github.com's ed25519 key is trusted, and a different key already listed is never replaced | the trusted list holds one fingerprint per host, the ssh client meets ed25519 first, and `host-key-changed` keeps refusing as for any host |
| connecting an existing github.com repository adds the `k7-workspace` topic after the connection, on a task of its own, and ignores any failure | a repository the person cannot administer must still connect, and the connect never waits on GitHub's REST API |
| a connect or a clone that fails puts the trusted hosts back as they were, and a repository it made is removed | a mistyped address must not replace a connection that works |
| one lock per workspace root is held by connect, clone, commit, push, pull, resolve and abort; a second of them answers 409 `busy` at once, and the background fetch skips its turn without an error or a backoff | two operations over one repository fight over libgit2's ref locks and the merge's landing; the page disables its button, so waiting in line would only queue a double click |
| a merge that waits makes every write to the workspace answer 423 `merge-pending`, through `merge_refusal` (`native/git.rs`): the file routes, a history restore, a project's rename or recycle, a copy into the workspace and an open's repairs are all covered, and arming a take is refused too; reads, compiles, play and disarming are untouched | the engine plays both sides while the person decides |
| `commit` and a `pull` with a `message` answer 409 `merge-pending` while a merge waits, and `Repo::commit` refuses too | a commit moves `HEAD`, after which the waiting merge could only be aborted |
| a commit names a checkpoint of the local history with its subject, and a pull's or a merge's landing is one history entry `pull <short id>` (best effort: a workspace the account does not capture has none) | undoing a pull is one step, not one per file |
| pulled files land through the capture's landing when the account has one and the file is under 64 MiB | the ledger learns each file before the watcher sees it, so a pull is not a storm of edits; the landing takes bytes held in memory |
| the fetch runs at open, every 5 minutes while the page reports it is in front, and when it comes back; after a failure no more than every 30 minutes, said once; the fetching task wakes at once when a fetch is wanted instead of waiting out its 20-s look | cheap, and a train journey must not fill the log; a user who opens a workspace sees what is behind within a state poll, not after the look |

## Clone (`git_clone.rs`)

| choice | why |
|---|---|
| a clone is a job of the front, not of its request: the page that started it may close or reload, and `GET /git/clone` gives it back | a band's repository carries its audio, often gigabytes; a spinner tied to one request lost everything to a closed tab or a phone put away |
| with `background`, the request answers once the remote let the device in, and a refusal before that is the request's own | the host-key question, a refused key and a wrong address are answered in the form that asked, as before the job |
| a failure of the network, after that, is tried again in the same staging folder, after 2, 5, 15, 30 and 60 s (`clone_retry_after`); any other failure ends the job and removes the folder | a resumed fetch asks only what is missing and the large files already in the store are not downloaded again; a full disk or a refused path would fail the same way each time |
| each phase counts in its own unit, and the page says the phase with its count | objects, files and bytes have no common measure before the end: one bar for the whole would stand still, then jump |
| the jobs are listed per account, keyed by the target folder | two accounts on one machine never see each other's clones, and one folder has one clone, which its lock already says |

## Auto-save (`git_autosave.rs`, `git_autosave_task.rs`)

What a round writes is `../git.md`, "Auto-save"; when it runs is decided here.

| choice | why |
|---|---|
| a connected workspace auto-saves 20 s after its last change, at once when the page leaves it (`focus` with `front: false`: the editor closed, the home page, a hidden tab, an app sent to the background, a closed window), and for every workspace when the front stops (bounded to 10 s each) | the person stops typing, goes home or closes the app, and none of these must lose work; the page already says each of them through `focus`, so no shell has an extra signal to send |
| "a change" is the capture's generation moving, else the status as a fingerprint; the 20 s count from the last one, and a snapshot is only tried: the crate refuses an unchanged tree | the capture already sees every write, cheaply; a write that changes nothing ends as no commit |
| the timer is the front's, one task per workspace started by `focus`, ended when the workspace or its remote is gone | it runs whatever page is open and survives the page closing; a phone's backend runs it while the app is in front |
| the other devices' snapshots are taken in after every fetch that worked: at open, at a return to the front, and every 5 minutes in front | the fetch cadence already exists and costs nothing more; a device picks up where another left off when the person opens or returns to the workspace |
| a round holds the workspace's lock only for its local steps and the remote's for the network; a round that finds either taken skips and the task tries again | a Save's commit never waits on a slow push, and a round never blocks the page's own routes |
| a push or a pull that finds the remote's lock held by an auto-save round waits for it, 30 s at most; any other holder is `busy` at once | a Save pressed during a round's push must not end on "not sent"; a double click still never queues |
| a push that failed (offline, refused) is retried 30 s later, then doubling to 30 minutes; the state's `autosave.unsent` says it meanwhile; editing is never refused | a train journey must not fill the log, the snapshots wait as local commits, and the next round that reaches the remote sends them all |
| a Save's commit resets the technical branch in the same lock, and its push starts a round that sends the reset | the branch on the remote follows the Save without waiting for the next edit |
| a round needs the commit identity; without one it snapshots nothing and says why in the log | git needs an author, and Settings is where the person gives one |

