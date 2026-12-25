# Baited: first Cloudflare pilot

Prepared on 29 October 2026 and activated under the owner’s authorization on 30 October. [The deployment receipt](./ACTIVE-PILOT.md) says what runs now, and [operator control](./OPERATOR-CONTROL.md) how to stop it. The PC server and tunnel stay stopped.

## The smallest useful test

Start with one of the listed streamers: sign into Studio, connect chat, enable local Moonshine and start a round. A different Twitch account sees the secret card in the native Extension and sends clues through normal Twitch chat. Studio shows those clues and the detected catch for a 15-second review window before automatic confirmation. OBS shows the public result. Run this acceptance sequence before expanding the pilot further.

The built-in deck plays by default. Since 2 November 2026 the owner has put Card Maker word packs in scope: a signed-in streamer can save up to 10 packs and 100 cards and deal a pack to the next round. Studio checks card images in the streamer's browser, and the channel's room stores them. Server-side scanning, R2, D1 and Containers stay out of scope. Assets are static; the room, its card packs and the control state live in SQLite Durable Objects.

The configured hostname is `pilot-baited.maff.app`. Existing `dev-play-baited.maff.app`, `play-baited.maff.app` and landing domains were not moved by this activation. Choosing a different pilot hostname means updating the public origin, exact host/origin allowlists, Extension build values and OAuth callback together.

## Limits that can be changed together

See [`wrangler.pilot.jsonc`](./wrangler.pilot.jsonc). Admission settings fail closed when invalid. The bot budget instead defaults to 15 when invalid or zero and clamps values above 18.

| Configuration | Active value | Meaning |
| --- | --- | --- |
| `EDGE_ADMISSION` | `open` | Who may sign in. `open` admits any Twitch channel and treats the logins below as reserved places. `allowlist` admits only those logins. See [Opening to any channel](#opening-to-any-channel). |
| `EDGE_CHANNEL_LOGIN_ALLOWLIST` | `komediruzecki7,lakeeko,yahwehwastaken` | Reserved places for three channels; in allowlist mode, the only channels admitted. OAuth must prove the identity. A browser-supplied channel name grants nothing. |
| `EDGE_MAX_CHANNELS` | `3` | Allowlist mode: the most channels that may register, up to 10. Open mode uses it only when `EDGE_MAX_LIVE_CHANNELS` is unset, but it has to cover the list above in both modes, or the pilot can't be closed again. |
| `EDGE_MAX_LIVE_CHANNELS` | `25` | Open mode: live places for channels with chat on, up to 50. Listed channels connect even when they are taken. Unset is the same as `EDGE_MAX_CHANNELS`. At 25 to 30 live games Baity reaches Twitch's message limit. |
| `EDGE_MONTHLY_STREAM_HOURS` | `290` | Open mode: connected hours per calendar month (UTC), added up across all channels. When they are used up, games wait for the next month. Unset is no limit. 290 hours of mixed play cost about $10. |
| `EDGE_CHANNEL_MONTHLY_HOURS` | `40` | Open mode: how many of those hours one channel can use, so a few channels can't use them up for everyone. Listed channels aren't held to it, and a channel that deletes its data starts again at zero; the hours of both still count above. Unset is no limit. |
| `EDGE_CARD_IMAGES` | `listed` | Who may add card images of their own. `listed` is the channels on the list plus those the operator allows; everyone else plays with words. `all` (the default) is every channel. |
| `EDGE_MAX_PARTICIPANTS` | `100` | Distinct chat identities admitted to each round. A 101st identity remains in normal Twitch chat but is ignored by the game. Pilot implementation will not accept a value above 100. |
| `EDGE_MAX_VIEWER_SOCKETS` | `500` | Concurrent viewer connections per channel; separate from participants. 500 is also the most the code accepts, because that is what was measured. |
| `EDGE_CHAT_EVENTS_PER_MINUTE` | `600` | Chat messages per channel and minute that reach the game, up to 1,200. The rest stays ordinary Twitch chat. Deletions and commands from the streamer and moderators always pass. |
| `EDGE_BOT_MESSAGES_PER_30_SECONDS` | `15` | Global shared bot budget, configurable from 1 to 18. Not per channel. |
| `EDGE_STUDIO_IDLE_MINUTES` | `15` default | Stop Twitch subscriptions after Studio stops refreshing its authenticated session. Supports 5–60 minutes. Explicit reconnection is required afterward. |
| `EDGE_BOT_OWNER_LOGIN` | `komediruzecki7` | Only this signed-in operator may initiate the Baity account authorization flow. |
| `EDGE_PILOT_ENABLED` | `true`, with durable operator switch enabled | Master configuration gate. The operator switch cannot override false. A later persisted operator stop blocks gameplay while this flag is true. |
| `EDGE_OPERATOR_INITIAL_ENABLED` | `false` | Seed a durable stop on first operator rollout. Does not overwrite an existing operator decision. |
| `limits.cpu_ms` | `1000` | Per-invocation CPU guard, also applicable to the Durable Objects; not a monthly spending cap. |

Room controls and explicit state refreshes each have a 120/minute budget per role and identity. Viewer joins allow 12/minute per identity, counted in memory; Studio/OBS joins allow 120/minute. Viewer traffic cannot consume the Studio's buckets. Viewer sockets are capped at four per identity. Studio and OBS share eight reserved connection slots. The pilot requires viewers to sign into Twitch; identity sharing is not required. Brief tab visibility changes keep the socket; five minutes hidden releases it.

Incoming frames and commands are limited to 8 KiB; viewer clients accept outgoing snapshots up to 64 KiB. A viewer may send four frames/second; ordinary Studio frames allow 16/second. The exact active microphone owner has a separate audio token bucket with a 48-frame burst allowance and 16/second refill, so a brief valid backlog can catch up. Every audio frame still passes sample-clock checks; exhausting that bucket closes with retryable code 1013. Invalid viewer commands close that connection before entering the mutation queue. The gateway additionally allows 600 dynamic requests/minute/IP and 10 OAuth initiations/minute/IP using Cloudflare's approximate, per-location rate limiter. Verify that namespace IDs `2026102901` and `2026102902` are unique in the deployment account before activation. These are abuse controls, not exact global quotas.

The 1,000 ms CPU allowance leaves headroom for room persistence and audience fanout; it is a ceiling, not reserved compute or a measured requirement. The earlier 50 ms setting was too aggressive without a worst-case provider profile. Cloudflare applies this setting to Durable Object invocations too. [Cloudflare limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

The active microphone has a 30-second lease renewed every 10 seconds and is bound to the exact Studio tab. A new round pauses if no audio timing arrives within five seconds, or if progress subsequently stops for 2.5 seconds. Late frames from a paused or finished round are ignored. Renewals return state in their response; there is no follow-up polling GET.

The owner authorized `komediruzecki7` and `lakeeko` before activation and added Paolo (`yahwehwastaken`) on 2 November 2026. Any change to the list needs the owner's authorization.

Adding a channel is a small config change: add the exact login, raise `EDGE_MAX_CHANNELS` with it in either mode (10 at most), review it, and redeploy configuration. Open mode alone would take as many names as there are live places, but with more names than `EDGE_MAX_CHANNELS` allowlist mode answers everyone with an error, listed channels too. A list that is too long fails validation; it does not select the first names. In allowlist mode, existing cookies do not grant a removed channel continued admission. Before removing a channel, disconnect its Twitch subscriptions and end its active test; do not rely on an allowlist edit alone as cleanup.

### Opening to any channel

The settings in this repository open the pilot. The deploy that carries them is the opening, and it needs the owner's decision; [`ACTIVE-PILOT.md`](./ACTIVE-PILOT.md) records what runs. The owner agreed the limits on 23 December 2026: 25 live channels, 290 hours a month, 500 viewers a channel, and words only for new channels.

- **Places.** A channel takes a live place when it turns chat on, and its first sign-in does that by itself. It gives the place back when it turns chat off, when Studio has been closed for `EDGE_STUDIO_IDLE_MINUTES`, or after an hour without a round. When every place is taken, sign-in, Studio and Cards still work; chat waits and Studio says why. Reconnecting takes the next free place without a new sign-in.
- **Reserved places.** Logins on `EDGE_CHANNEL_LOGIN_ALLOWLIST` connect even when every place is taken or the month's hours are used, and keep chat on without playing. A channel waiting for Twitch's reviewer belongs on it. Their time still counts toward everyone's hours. Keep the list within `EDGE_MAX_CHANNELS`.
- **Hours.** Control adds up connected time, for each channel and across all of them. When a channel's own hours or everyone's are used up, chat connects again in the next month.
- **Hourly check.** Every hour Control looks at each connected channel and turns chat off if hours are used up or no round started for an hour. A running game can therefore go on for up to an hour past the limit, and an open Studio tab stops counting after at most two. Studio says why, and after an unused hour "Reconnect chat" is enough. A room that doesn't answer keeps its chat until the next check.
- **Sign-ins.** An account holds five Studio sessions; a sixth ends its oldest. At most 1,000 sessions and 1,000 registered channels exist at once. A full registry makes room by forgetting the channel unused for longest, after at least 90 days: its packs and scores stay, and it gets a new OBS link when it returns.
- **Card images.** With `EDGE_CARD_IMAGES=listed`, a channel outside the list plays with words only, and Studio says so where the image tools would be. [The operator can allow its images](./OPERATOR-CONTROL.md#card-images).
- **Wording.** The sign-in page says "Open to invited Twitch channels for now" only while admission is `allowlist`, and only then can someone meet the invite page. Until Twitch lists the Extension, Studio, the website's home page and its setup guide also say that seeing the card takes test access. Those sentences go in one change on the day Twitch lists it.
- **Refusals.** Not invited, blocked, full and a sign-in cancelled on Twitch each show their own page.
- **Channels without Studio.** The gateway answers their Extension panels itself, and a round-image link for them is a 404. Neither creates a room. A panel that was open before the streamer's first sign-in joins on its own: the gateway looks again after one minute, then half as often each time, down to every 15 minutes.
- **Blocking.** See [`OPERATOR-CONTROL.md`](./OPERATOR-CONTROL.md#blocking-a-channel).
- **The website.** Its home page and setup guide say that any channel can sign in, and go live with their own release on the same day, after the deploy.
- **Closing it again.** [Stop the pilot](./OPERATOR-CONTROL.md#stop-and-enable-behavior), wait until no subscription removal is pending, deploy with `EDGE_ADMISSION=allowlist`, then enable it. The stop ends every session and removes every chat subscription, so a channel off the list is left with neither. Its packs and scores stay stored. In the same change, take back what says that any channel can sign in: the website, which needs its own release, the three READMEs and the app's getting-started guide, with the checks in `tests/pilot-policy.test.ts` here and the website's `test/public-wording.test.mjs`. If 100 or more channels have registered by then, a newly listed one is refused as full until one of them has gone unused for 90 days.

These limits bound admitted work, not the number of requests strangers can send to a public hostname. The gateway rate limiter is an additional abuse guard, not a guaranteed invoice ceiling. Twitch video viewers and Baited participants are different populations.

## Credentials and permissions

[`pilot-secrets.env.tmpl`](./pilot-secrets.env.tmpl) contains references only. The `dev / baited-edge-pilot` item now contains three independently generated keys, verified through Proton injection on 29 October 2026. Keep these stable across ordinary deployments. Inject directly into the provider’s secret-binding command; never write injected values to an env file, terminal output or Git.

| Binding | Purpose |
| --- | --- |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | Identify the OAuth application and exchange/refresh Twitch grants. |
| `TWITCH_EXTENSION_SECRET_B64` | Verify Twitch-signed visitor identities for the Extension. Existing Extension shared secret. |
| `TWITCH_EVENTSUB_SECRET` | Separate high-entropy secret for verifying Twitch webhook signatures. |
| `EDGE_TOKEN_ENCRYPTION_KEY_B64` | Dedicated 32-byte random key, standard base64, for stored OAuth credentials. |
| `EDGE_PILOT_SECRET_B64` | Independent 32-byte random key, standard base64, for short-lived Studio/OBS credentials. |
| `EDGE_OPERATOR_KEY` | Dedicated server-to-server Stop/Enable/status credential; stored through Proton. Never sent to the browser or the Extension. |

The streamer grant requests `user:read:chat`, `user:bot` and `channel:bot` for the app-token chat subscription and bot permission path. The bot account grants `user:write:chat` and `user:bot`. Granting `channel:bot` is not granting moderator status. Viewers use Twitch’s Extension authorization; they do not need the streamer’s OAuth grant.

Studio cookies are Secure, HttpOnly and SameSite=Lax with a 12-hour lifetime. State-changing control endpoints require the session and CSRF token. Socket capabilities last at most five minutes and begin renewing after about three minutes. Transient refresh failures retry while the old credential remains valid; hard expiry clears access before reconnection. OBS can recover unattended with a fresh valid capability. A Studio socket loss stops speech and requires the streamer to enable the microphone again; recovery never silently rearms it. OBS uses a public-display capability in the URL fragment, exchanged through POST; it cannot read the live secret. Credentials and raw audio are not logged.

Broadcaster role protection stops accidental peeking with the broadcaster’s known account. It cannot stop a streamer using another account, watching a friend’s screen or receiving the word in ordinary Twitch chat. This is a social game, not a cryptographic guarantee against its own host.

## Build and review for later updates

### Deployed runtime: catch confirmation and microphone transcript

The deployed runtime confirms a detected Moonshine catch automatically after 15 seconds, using a server-owned deadline that survives a restart. Studio can reject a misheard catch during that window, confirm it sooner, or reverse a confirmed win afterward. The pending announcement expires with the review window. Studio also offers an opt-in transcript on any authenticated hosted origin; it remains bounded and local to the current tab. The separately prepared native Extension update adjusts result wording and separates streak markers from their numbers.

The runtime was deployed while stopped on 31 October; the new native ZIP has not been uploaded. A game Worker deployment updates Studio/backend behavior, while a separately uploaded Twitch ZIP updates native Extension copy and spacing. Neither happens on a PR push. See [the chat-delivery investigation](./CHAT-DELIVERY-REPAIR-2026-10-30.md) for the incoming-command repair and retest procedure. Do not interrupt an active test to apply a later update without coordinating it.

The same deployed update adds [microphone recovery](../app/docs/microphone-recovery.md): bounded checks, visible interruption messages, explicit retry after a lost capture, and current-owner audio lease refresh when background timers slow down. The audio-gap pause and exact session/tab/round ownership checks remain enforced. No microphone code can keep a sleeping PC recording. The next owner test still needs Firefox/Windows hardware acceptance.

1. Review the completed irch Opus staff review and repair confirmation, plus the final regression/CI results. Keep the PR draft if a blocking issue remains. See [REVIEW-DISPOSITION.md](./REVIEW-DISPOSITION.md).
2. Let the existing PR checks validate the application, Extension, landing, review-host and edge package. The new edge checks also build the selected static pilot assets.
3. Build the pilot frontend with `pnpm --filter @baited/edge-game build:pilot-assets`.
4. Build a separately named native Extension ZIP with `EXTENSION_TRANSPORT=edge` and the exact pilot API/Studio origin. [`pilot-extension.env.tmpl`](./pilot-extension.env.tmpl) supplies the public configuration and the Proton reference for the public Extension client ID. A ZIP built with fixture values is not upload-ready. Pass `--version` explicitly to `packages/app/scripts/build-extension.mjs` (the script defaults to 0.0.1), plus distinct `--out-dir` and `--zip` paths. Match the owner-selected Twitch version; the currently prepared pilot ZIP is labeled 0.0.3.
5. Review the actual Cloudflare account’s remaining included usage. The published allowances are shared with other projects, and the $5 plan is not a spending cap. Cloudflare has separate spending limits for Workers and for Durable Objects (see [`ARCHITECTURE-AND-COSTS.md`](./ARCHITECTURE-AND-COSTS.md#spending-limits)).
6. Record the hostname, account, commit, test window, invited channels and stop procedure. The first activation is complete; changes to its scope or additional public routes need a separate owner decision.

No workflow deploys this game Worker. A later merge can still trigger the existing development landing/Card Lab workflow; that does not update the game backend. The active config uses one exact custom domain, with `workers_dev: false`, `preview_urls: false` and synthetic auth disabled. A local build or PR merge is not a deployment instruction.

## Completed activation and next owner steps

1. Complete: the existing paid Workers account contains the active Worker, its two SQLite Durable Object namespaces and static assets. No R2 bucket, D1 database or Container was needed for this deck-only pilot.
2. Complete: the original six secret bindings remain on the Worker, with a seventh dedicated operator key added through Proton. Keep these keys stable; do not regenerate them for an ordinary deployment.
3. The exact Worker custom domain is `pilot-baited.maff.app`. The pilot is reopened for the owner's checks. Fixture and synthetic staging flags, workers.dev and preview URLs remain disabled. Use the latest deployment receipt when checking its state.
4. Complete: the OAuth callback `https://pilot-baited.maff.app/auth/twitch/callback` and exact HTTPS/WSS pilot connections were saved in Twitch. The Worker permits the actual Twitch-hosted Extension origin. No wildcard origins were added.
5. Complete: the edge pilot ZIP is uploaded to Twitch version 0.0.3, returned to Hosted Test, and its MD5 matches `e0c01f07740576980001c31635e5164b`. The version was not submitted for review. Each test streamer still needs to install/activate that version on their own channel and select the panel or video-overlay placement.
6. The 31 October shutdown removed the exact pilot callback subscriptions and left other callbacks untouched. After an authorized re-enable, recheck if another environment reconnects. Then visit Studio over HTTPS. Sign in as `komediruzecki7` or `lakeeko`, approve the listed scopes, connect Twitch chat and verify the connection status. Only `komediruzecki7` can initiate the optional Baity authorization flow, using the configured bot account.
7. Replace the OBS source URL with the URL copied from this pilot Studio. Do not reuse the former PC server’s capability URL.
8. Enable the microphone and wait for Moonshine readiness. A different account on Twitch's **Testing Account Allowlist**, such as Paolo, opens Baited on the testing streamer's channel. In the Twitch iOS app, open **Extensions → Baited → Accept test extension**, then keep the Extension view open. The general channel-Extension notice alone is not enough. Follow the [mobile viewer steps](./ACTIVE-PILOT.md#viewer-setup-in-the-twitch-ios-app), which the owner confirmed on iOS on 30 October 2026. Begin one round and run the checks below before expanding the pilot.

No submission for Twitch review, production tag or public launch is part of this pilot.

## First live acceptance test

| Check | Pass condition |
| --- | --- |
| OAuth | Correct account signs in; a channel off the list is admitted in open mode and denied in allowlist mode; wrong/replayed OAuth state fails. |
| Secret separation | Viewer sees word and clues; broadcaster Extension, Studio and OBS do not see them during the round. |
| Real clues | A second account’s Twitch chat clue arrives once in Studio. Deleting a clue or timing out its author removes the hint. |
| Real Moonshine | Recognition runs in the browser; spoken target produces a 15-second catch review. Speak across the buzzer, try a sentence longer than ten seconds, then keep Studio hidden for six minutes while playing. |
| Result | Automatic/early confirmation, rejection and reversal update Studio, viewer and OBS consistently. |
| Interruption | Closing/disconnecting the microphone pauses the round; no false escaped win is awarded. Reload Studio mid-round: remaining time is preserved and the mic needs manual re-enabling. Try one short network interruption. |
| Reconnect | Refresh viewer/OBS and restore the current state; expired credentials cannot retain access. Leave OBS running unattended for at least 30 minutes across credential renewals. |
| Baity | Enabled announcements arrive without duplicate floods; off means no new queued announcements. |
| Stop | Disconnect chat and confirm Twitch subscription removal; close Studio and confirm the idle path separately. |
| Device | Native Twitch desktop, iPhone/tablet and the installed OBS Browser Source are checked with real accounts. |

Local fixture results do not establish these live outcomes. The first run is a functional test, not a load or cost benchmark. Do not launch a synthetic provider load generator under the current authorization.

## Storage, privacy and stopping

Room state includes the current round, bounded hint/review history, scores and command/event replay receipts. Control stores encrypted Twitch credentials, sessions, channel registration, bounded delivery retries and bot metadata. It deletes a channel's Twitch tokens once the streamer is signed out and chat is off. Audio is not sent; short final speech text can be used in catch/review state. Built-in artwork is static and public; the selected live word remains role-restricted.

Disconnecting ends ingestion; it does not erase stored state.

**Delete my data** in Stream setup (`POST /api/account/delete`) signs the channel out everywhere, stops its chat, revokes its Twitch token and empties its room: rounds, scores, settings, card packs, images and receipts. Its registration goes a few seconds later, once Twitch has dropped the chat subscriptions. The decision is stored first, so a step that fails is retried until it works. Until then a new sign-in gets the "unavailable" page. After that the channel starts from nothing, with a new OBS link.

Three things can outlast a deletion:

- The operator's decisions: a block, and a refusal of images.
- In the emptied room, a marker with the number of the last connection. It keeps out requests that were already on their way.
- Cloudflare's recovery copies. A Durable Object can be restored to any point in the past 30 days, and [its documentation](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) does not say that deleting ends that.

To end an ordinary test: finish/pause the round, disable the microphone, choose Disconnect chat, confirm subscription removal, sign out and remove the pilot OBS source. Failed Twitch DELETE requests remain in a durable retry queue; the UI must not claim removal before confirmation.

Use the local Report Viewer Stop control. It persists a global stop, revokes sessions and pending OAuth, closes Room sockets, releases microphone leases, abandons unfinished rounds without awarding them, drops queued bot work and retries Twitch subscription removal. A completed stop has no gameplay alarms; saved history and preferences remain. Enable requires cleanup to finish and does not restart chat, microphone capture or a round. See the exact contract, failure behavior and safe two-phase first installation in [OPERATOR-CONTROL.md](./OPERATOR-CONTROL.md).

For emergency containment, the master flag is still available. `EDGE_PILOT_ENABLED=false` blocks gateway admission but also stops Control cleanup alarms; it alone does not erase namespaces or instantly terminate existing sockets. Remove the exact Twitch subscriptions separately and verify removal. The completed operator rollout kept the master flag false until Room stop acknowledgements were verified, then restored the master configuration with the durable operator switch still off. Never treat a source flag as live-state proof.

Delete cloud data/resources only with an exact, approved retention decision. Do not wipe Control state while keeping Room state: connection revisions belong to the same deployment history and must be restored consistently.

Stop the test immediately if a live secret appears in a Studio/OBS/broadcaster frame, another channel’s state becomes visible, microphone pauses repeat on a stable connection, webhooks repeatedly return 503, a pilot subscription cannot be removed, or usage rises unexpectedly. Before first connection, verify account-level logging does not capture authorization headers and configure billing notifications; neither a notification nor the pilot limits is a hard spending cap.

## Follow-ups after a successful pilot

Measure actual Cloudflare request, duration and SQLite-write totals during normal use before increasing admission. Then address backup, operational alerts, hot-room fanout and sustained failure/load evidence. Custom card images require the separate trusted image scanning, approval and removal design; they must not be enabled by merely adding an R2 binding.
