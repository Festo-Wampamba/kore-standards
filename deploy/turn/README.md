# Phase 8.5 staging TURN operations

The separate Dokploy Compose service `turn-staging` uses the pinned coturn image in
[compose.yml](compose.yml). The staging web service uses direct ICE with TURN fallback via
[web.override.yml](web.override.yml). Keep Clerk active and public ZITADEL signup closed.

## Installation and renewal

- Use a DNS-only IPv4 A record for `turn-staging.korestandard.com` matching the VPS.
  Do not configure an HTTP proxy, AAAA or a Dokploy web domain for TURN.
  Reserve UDP and TCP 3478, TCP 5349 and UDP 32000–32063, mapped one to one.
  Verify provider and host firewalls, Docker forwarding and outbound UDP separately.
  The relay range is below this host's ephemeral range (32768–60999).
- The VPS operator directory is `~/kore-turn-staging`, mode 0700. The service runs as
  UID/GID 1000. Keep `web.env` and both PEM files mode 0600. Store only
  `KORE_TURN_SECRET=<64 random hex characters>` in that environment file.
  Generate once with a secure random generator. Never print it, paste it into
  Compose commands or use a NEXT_PUBLIC variable. The startup script writes the
  coturn secret to tmpfs. Rotate both services together outside interviews.
- Copy the config and Compose file there. For the Dokploy controller, render
  the three relative volume sources as absolute VPS paths in `relay.yml` in
  the relay's Dokploy project directory, outside its generated `code` directory.
  The raw Compose source uses a top-level `include` list with this absolute
  `relay.yml` path. The controller can see its own project directory but cannot
  read an include in the operator home. Verify the resulting Compose service hash
  and the deployment log. The dashboard's initial success toast only queues work.
- The initial Let's Encrypt certificate expires 28 March 2027. **Manual renewal**
  is required. Start in February. From the operator directory run
  `certbot certonly --manual --preferred-challenges dns --config-dir "$PWD/acme" --work-dir "$PWD/work" --logs-dir "$PWD/log" -d turn-staging.korestandard.com`.
  Verify the requested TXT value on authoritative DNS, finish issuance, remove only
  that challenge, then copy the renewed fullchain.pem and privkey.pem from
  `acme/live/turn-staging.korestandard.com/` to `tls/` with mode 0600.
  Restart coturn outside calls and verify the served chain, hostname and expiry.
- The pilot limits are 0.5 CPU, 192 MiB RAM without swap, 32 allocations total
  and six per temporary user. Parallel transport gathering consumes several
  allocations per participant. Check 486 errors, data transfer, memory and
  packet loss before increasing concurrency. The limits do not establish call capacity.

## VPS forwarding and staging web configuration

The shared VPS passes new Docker ingress through DOCKER-USER and
ufw-user-forward. Published ports alone did not permit forwarding. Only allow
the four port/protocol combinations from eth0 to the dedicated coturn bridge
and container IPv4 address. The staging rules are saved in UFW. To restore them after a
network change, run `bash ~/kore-turn-staging/persist-ufw.sh` as the
operator on this VPS to save the UFW routes with sudo. Check that
four rules are listed. Do not reload UFW just to test this on the shared host.
Review and remove obsolete routes if the Docker bridge or container IP changes.
Repeat the public browser test after any network recreation.

For the older managed checkout only, include the staging override as the
second Compose file during web updates. It reads the protected web.env on the
VPS. A plain Dokploy redeploy can discard this override. When switching to
the current tracked Compose file, configure its TURN environment variables
directly and check for an empty environment value overriding env_file.
Recheck the container settings without printing secrets.

## Release gate and rollback

1. From a machine outside the VPS with no tunnel, run
   `openssl s_client -connect turn-staging.korestandard.com:5349 -servername turn-staging.korestandard.com -verify_hostname turn-staging.korestandard.com -verify_return_error </dev/null`.
   Run `node scripts/turn-pilot.mjs` on the operator workstation with Chrome,
   Playwright available to Node, and the staging SSH alias authenticated.
   Add `--web` after activation to use the running web image’s credential helper. SSH issues test credentials only. Chrome connects directly to public DNS.
   The test uses simulated devices and prints only transport, media status and
   error codes. It checks a direct control, two relayed peers and a single relayed
   peer facing an external peer to exercise the public UDP range. A TLS audio-only
   call must negotiate fresh ICE credentials and resume two-way audio. A nonzero
   exit blocks activation. A single call samples the range, not every port.
   For each transport separately require a selected relay pair and increasing
   inbound audio packets and decoded video frames on both sides. Reject expired
   and incorrect credentials. A TLS handshake alone does not establish a call.
2. After ingress passes, supply the same secret to the web service using protected
   Dokploy environment configuration. Set `KORE_TURN_URL` to
   `turn:turn-staging.korestandard.com:3478?transport=udp,turn:turn-staging.korestandard.com:3478?transport=tcp,turns:turn-staging.korestandard.com:5349?transport=tcp`.
   Check the managed checkout first. The old managed Compose file lacks these
   mappings. Keep the current web image and existing identity environment.
   Never dump expanded Compose configuration or raw WebRTC reports into logs.
3. To disable relay discovery, clear the two web settings and recreate only web.
   Existing credentials can still allocate until their expiry. Stop coturn for
   immediate shutdown. The pre-change staging image is tagged
   `kore-staging:before-turn85`. To roll back, restore the previous web image tag
   and recreate only web with `--no-deps --no-build`. Confirm readiness, sign-in,
   admin denial and a synthetic booking. This change has no database migration.

## MTN and Airtel Uganda rehearsal

Use a synthetic confirmed 30-minute Kampala booking. Sign in as the scheduling
recruiter and candidate on separate phones. Disable Wi-Fi and VPN. Start with
MTN as recruiter and Airtel as candidate, then reverse roles. Repeat with one
phone on Wi-Fi. Use headphones and obtain permission before enabling media.

- Check early denial, access five minutes before start, unrelated employer denial,
  and the written-only option. Exchange a fictional UGX task and answer.
- Try normal ICE and a relay-only test harness. Read the selected candidate pair
  via WebRTC stats, not the list of gathered candidates. Record only carrier,
  device/browser versions, EAT time, candidate types, relay transport, setup and
  reconnect times, and whether audio and video flow in both directions.
- Deny camera permission, mute and unmute, leave and rejoin, interrupt data briefly,
  and switch networks. Verify camera/mic release on exit. Test cancellation and
  expiry in separate bookings. Verify room denial at the end and scheduled cleanup.
- Keep test evidence free of recordings, IP addresses, SDP, participant identifiers
  and credentials. A local or tunnel pass does not count as mobile acceptance.
