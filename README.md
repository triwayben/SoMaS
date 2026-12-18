# SoMaS — a Sonos-style controller for Music Assistant

**SoMaS** is a web app that clones the Sonos controller experience — the current Sonos layout
(floating glass
player bubble with artwork, queue and group volume above a Home / System dock and round Search
button, full-screen Now Playing with artwork-tinted background) — on top of a **Music Assistant**
server. Rooms, groups, sources, inputs, queues, favorites, search and
per-room settings all come live from Music Assistant over its websocket API.

Nothing is proxied through a third-party server: the browser talks straight to your Music Assistant
host, and your token stays in this browser's `localStorage`.

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Production build:

```bash
npm run build        # type-checks, then bundles to dist/
npm run preview
```

## On your phone (same Wi-Fi)

```bash
npm run lan          # build, then serve on 0.0.0.0:4173 - the one to use on the phone
npm run dev:lan      # dev server on 0.0.0.0:5173 with hot reload, for working on it
```

Open the Network address Vite prints (e.g. `http://192.168.1.20:4173/`) on the phone, and add
that exact address to the home screen once. Then just run `npm run lan` whenever you want the app:
the port never changes, so the phone keeps its server address, login and settings, and an app that
is already open reloads itself onto a new build the next time you bring it to the front.

The dev server is reachable by anyone on your network while it runs, so stop it when you are done.

Two things that look like "my changes aren't showing", and how to avoid them:

- **Don't switch ports or addresses.** Login and settings live in browser storage per origin, so
  `:4173` and `:5173` are separate apps with separate logins, and so is a different IP.
- **A home screen icon keeps a snapshot of the page it was created from.** If an icon shows an old
  version after a rebuild, delete it and add it again from the address above.

- On the phone, enter your **Music Assistant** address on the Connect screen using the server's LAN
  name or IP (e.g. `music-assistant.local:8095`, `192.168.1.20:8095`) — `localhost` there would mean
  the phone itself.
- Windows may ask to allow Node.js through the firewall the first time; allow it on private
  networks. If the phone cannot reach the page, that prompt was likely dismissed.

### Add to the home screen

The app ships a web app manifest (`public/manifest.webmanifest`) and icons, so it opens
full-screen without browser chrome once added:

- **iPhone / iPad:** share sheet → *Add to Home Screen* in Safari.
- **Android:** Chrome menu → *Add to Home screen* (a full app install prompt needs HTTPS; over plain
  `http://` on the LAN Chrome installs it as a shortcut instead).

The artwork lives in `assets/app-icon.png` (2048×2048, transparent), with `assets/logo.webp` kept as
the exported copy of the same mark for anything outside the app. Every icon in `public/icons/` is
generated from that master by `node scripts/make-icons.mjs`:

- `icon-128`, `icon-180`, `icon-192`, `icon-512` and `icon-maskable-512` — the mark on its dark tile,
  which is what the app, a home screen and Android's maskable slot use.
- `favicon-64` and `icon-circle-512` — the same, cut to a circle, for a tab or a round app icon.
- `icon-tile-128` and `icon-tile-512` — the mark on a filled slate tile that reaches every edge,
  with the black house outline lifted to white. **This is the pair to point Unraid or any dashboard
  at:** a transparent or pale version reads only as a thin outline, and at tile size that looks like
  a small icon beside other containers' full-bleed artwork.
- `icon-transparent-128` and `icon-transparent-512` — no plate at all, for a surface that supplies
  its own light background. On a dark one only the blue S survives.
- `icon-light-128` and `icon-light-512` — the same transparent mark with its near-black outline
  lifted to white. This is what the app's own header uses on dark themes, where the black outline
  would disappear.

The generated PNGs are committed, so a normal build does not need to run it; replace the master and
rerun the script to change the app's icon everywhere.

## In a container

Every push to `main` builds an image and publishes it to GitHub Container Registry, so nothing has
to be installed on the machine that serves it:

```bash
docker pull ghcr.io/triwayben/somas:latest
docker run -d \
  --name somas \
  --restart unless-stopped \
  -p 8080:80 \
  ghcr.io/triwayben/somas:latest
```

The image is an nginx build of the static bundle and listens on **port 80**, so map whichever host
port you like — `8080` above, as `http://192.168.1.20:8080/`. Two tags are published: `latest` and
the full commit SHA, which is what to pin if you would rather upgrade deliberately. It is built for
**Linux amd64** only (the Actions runner's own platform); on a Raspberry Pi or other arm64 host,
build it locally with `docker build -t somas .` and run that.

The same thing as Compose, in a `docker-compose.yml` next to your other services:

```yaml
services:
  somas:
    image: ghcr.io/triwayben/somas:latest
    container_name: somas
    restart: unless-stopped
    ports:
      - "8080:80"
```

Things worth knowing about how it runs:

- **The container never talks to Music Assistant.** The browser does, directly — the address and
token are entered on the Connect screen and kept in that browser. So the phone or laptop running
SoMaS has to reach Music Assistant, not the container, and there is nothing to configure, no
volumes, no environment variables and no network mode.
- **Port 80 is the only thing it does**, so a reverse proxy or a different host port is all you
  need to pick. There is a built-in healthcheck that gets `/` from inside the container.
- **Updating** is `docker pull ghcr.io/triwayben/somas:latest` and then recreating the container
  (`docker compose up -d` does both). `index.html` and `config.json` are served no-cache while the
  hashed asset files are cached forever, so a reload after an update picks up the new build without
  a hard refresh.
- **Pre-filling the address** needs no rebuild: mount your own settings file over the shipped one
  with `-v /path/to/config.json:/usr/share/nginx/html/config.json:ro`, holding
  `{ "server": "music-assistant.local:8095" }`. `?server=host:port` on the URL also works.
- **`https://`** means terminating TLS in front of the container (reverse proxy), because nginx here
  serves plain HTTP. If the page is on HTTPS, Music Assistant must be too, or the browser blocks the
  websocket as mixed content.

## Guests without giving away the token

A guest phone should not be handed an admin token. `deploy/proxy` is a small service that sits in
front of Music Assistant: the guest's phone talks to the proxy with a **guest key**, the proxy
relays to Music Assistant with the real token, and the token never reaches the browser.

In plain words: your Music Assistant token is the master key, and the proxy is a doorman holding
it. A guest carries only a door key word. The doorman passes through what a guest needs — rooms,
playback, volume, grouping, queues, browsing, artwork — and refuses the rest with a readable
message. The code below carries the doorman's address and the key, so nobody types either.

### Setting it up

1. **Make a token in Music Assistant.** Sign in as the account the proxy should act as, then
   *Settings → Profile → Long-lived access tokens → Create*. Copy it now — Music Assistant shows it
   once. If you want the proxy to hold a guest's token rather than your own, create a user with the
   **Guest** role first (Settings → Users) and make the token while signed in as that user; the
   proxy's allowlist and Music Assistant's own role checks then agree with each other.
2. **Choose a guest key.** Any password you are happy for guests to type. It is not a Music
   Assistant credential — only the proxy knows it, and you can change it by restarting the proxy
   with a different `GUEST_KEY`.
3. **Run the proxy** somewhere that can reach Music Assistant, usually the same NAS:

```bash
docker build -t somas-proxy deploy/proxy
docker run -d \
  --name somas-proxy \
  --restart unless-stopped \
  -p 8090:8090 \
  -v somas-guest:/data \
  -e MA_URL=http://192.168.1.20:8095 \
  -e MA_TOKEN=paste-a-long-lived-token \
  -e GUEST_KEY=choose-a-guest-password \
  somas-proxy
```

Or as a second service beside the app:

```yaml
services:
  somas-proxy:
    build: ./deploy/proxy
    container_name: somas-proxy
    restart: unless-stopped
    ports:
      - "8090:8090"
    volumes:
      # Keeps a key replaced from SoMaS across restarts.
      - somas-guest:/data
    environment:
      MA_URL: "http://192.168.1.20:8095"
      MA_TOKEN: "paste-a-long-lived-token"
      GUEST_KEY: "choose-a-guest-password"
```

4. **Put the proxy's address into SoMaS once.** On your own phone open SoMaS → Settings →
   **Guests** and fill in the proxy's address with its port (`192.168.1.20:8090`, or whatever you
   published) and the guest key. They are remembered per server and per account, so this is a
   one-time job.
5. **Show the guest code.** Same section → **Show guest code**, and let the visitor scan it with
   their camera. SoMaS opens on their phone already signed in as a guest — no address, no key, no
   Connect screen — and lands on the room controls. It is a link, so it works pasted into a message
   too.
6. **Check it worked.** On the guest phone the room grid appears straight away, Settings is
   hidden, and the hearts and *Scan library* are gone. Everything a guest needs still works: rooms,
   playback, volume, grouping, queues, browsing, search and artwork.

If you would rather not use a code, the older way still works: open SoMaS, enter the **proxy's**
address and port on the Connect screen, and put the **guest key** in the token field — not the
Music Assistant address, and not the Music Assistant token.

The code is a link with the key inside it, so treat it like a house key: anyone who scans it can
control the rooms until that key is replaced.

### What guests may change

Settings → **Guests** lists the powers a guest has beyond playing music — grouping rooms, a sleep
timer, switching a room's source, picking a sound mode — each with a switch. They start on, and the
**proxy** enforces them: turning one off refuses that command from every guest phone immediately,
not just in the app's own menus. The list of rules lives in `deploy/proxy/guest-features.json`, which
the app imports as well, so what a guest is shown and what the proxy allows cannot drift apart.

That file is also what the guest help sheet reads: tapping the **Guest** badge on a guest phone asks
the proxy what is switched off right now and says so, so a guest is never told they can group rooms
when the server would refuse.

### Settings follow the account

The proxy also keeps each account's layout — theme, room order, pins, volume step — in
`/data/settings`, one file per Music Assistant account, readable only with that account's own
token. Sign in on a phone that has never seen SoMaS and it asks the proxy for the layout and opens
with it, so nothing has to be scanned or sent.

Which copy wins is decided by time: whoever wrote last wins, and each change is sent a second or
two after it is made. Turning **Follow my account** off in Settings → Layout keeps a device's own
settings to itself. The address used is the guest proxy's — the one entered under Settings →
Guests, or the same machine on port 8090.

How it fits together: the browser holds the layout, the proxy holds a copy per account, and the
file only ever contains layouts — the Music Assistant token never leaves the browser it was entered
on.

### Changing the key later

Settings → **Guests** → **Replace key** makes a new key, tells the proxy to use it, and shows the
code that goes with it. Everyone holding an old code is out: the old key stops working, and any
guest session it opened is closed straight away rather than running to its natural end.

No shell needed for this. The app asks the proxy with your own Music Assistant login, and the proxy
checks with Music Assistant that the token really belongs to an admin before it changes anything —
a guest, or a token that has been revoked, gets a refusal. Settings → Guests also remembers when the
key last changed, so "codes shown before 14:32 no longer work" is answerable without guessing.

The proxy keeps the new key in `/data/guest-key`, the guest switches in `/data/guest-limits.json`, and the per-account layouts in
`/data/settings/`, which is why the setup above mounts a volume there; without one those changes
last until the proxy restarts, and the confirmation says so when that happens.
`GUEST_KEY` is only the starting key for a proxy that has never been given one from SoMaS.

What the proxy forwards, and what it does not:

- **Allowed:** `players/*`, `player_queues/*`, library reads under `music/*`, `providers` and
  `config/providers`, plus `/info` and `/imageproxy` for the banner and covers.
- **Refused**, with a readable error instead of a server rejection: `music/favorites/add_item`,
  `music/favorites/remove_item`, `music/sync`, `players/add_currently_playing_to_favorites`,
  everything outside the list above (`config/*`, user management), and any `auth/*` it does not
  answer itself.
- **Held back:** the real token, which only ever exists in the proxy's environment. A guest who
  opens the browser's network tab sees their own guest key and nothing else.

Worth knowing: the proxy is not a TLS terminator, so `MA_URL` must be `http://` (put a reverse proxy
in front if you need HTTPS); it opens one Music Assistant session per connected guest; and it has a
`/health` endpoint for container health checks. Settings, themes and layouts stay per server and per
account in the browser, so a guest's own changes do not touch yours.

When something does not work, the messages say which piece is wrong:

- **"That guest key is not right"** — the token field holds something other than the `GUEST_KEY`
  value, most often the Music Assistant token by mistake.
- **"Could not reach Music Assistant"** — the proxy cannot open a websocket to `MA_URL` from its own
  machine. `127.0.0.1` there means the proxy's own container, not your NAS: use the NAS address.
- **Page loads but there is no artwork or version** — the browser is reaching the proxy, but the
  proxy's `/imageproxy` and `/info` pass-through failed; check the proxy log for a 502.
- **Nothing connects at all** — the guest is still pointed at Music Assistant's port instead of the
  proxy's, or the page is on `https://` while the proxy only speaks `ws://`.

## Unraid

Unraid builds a container's Docker tile — the icon, and the **WebUI** button that opens the app —
from template fields or from `net.unraid.docker.*` labels, and a container has to be marked as
*managed* before it uses those labels at all. The image carries
`net.unraid.docker.managed=dockerman` and the webui link, so a container started with a plain
`docker run` gets its button on the Docker and Dashboard pages.

### Updating: two images, two jobs

The **app** is published, so a **Force Update** on the container pulls the newest build of
`ghcr.io/triwayben/somas:latest`. Every push to `main` produces a matching image, and its tag list
carries the commit SHA if you want to confirm what is actually running.

The **guest proxy** is not published anywhere — build it where you keep the repo:

```bash
docker build -t somas-proxy deploy/proxy
```

Rebuild it whenever a change touches guests or settings sync. It holds the guest key, the guest
switches and each account's saved layout, so an updated app alone will not gain any of those; keep
its `/data` volume between builds or those three things start over. If you do not run the proxy, the
app works as before and the guest features simply have nowhere to live.

### The icon comes with the image

The image carries `net.unraid.docker.icon`, pointing at the committed artwork in this repository:

```
https://raw.githubusercontent.com/triwayben/SoMaS/main/public/icons/icon-tile-128.png
```

Adding the container is the whole setup — there is no Icon URL to type. The repository is public, so
GitHub serves that file directly, and `public/icons/` stays the single source: replacing the
master and rerunning `node scripts/make-icons.mjs` updates the tile as well as the app.
(`https://cdn.jsdelivr.net/gh/triwayben/SoMaS@main/public/icons/icon-tile-128.png` is the same file
through jsDelivr if GitHub's raw host is ever blocked.)

A public address is required, not a shortcut. Unraid downloads a container's icon **itself, on the
server**, before it knows anything about where the container is. It expands `[IP]` and `[PORT:n]`
in the *WebUI* field, but not in an icon it fetches, so a baked `http://[IP]:[PORT:80]/…` label asks
a host literally called `[IP]` for a picture, gets nothing, and caches the miss. The app's own
`/icons/` files are still served and correct — they are what the browser tab, a home screen and the
manifest use.

The tile version is the one to publish. The transparent variant is 9% opaque pixels at a median
brightness of 75/255, and a light plate vanishes into a pale dashboard, so either leaves a thin
outline that reads as a small icon. `icon-tile-128.png` fills the square with a slate tile, lifts
the black outline to white so it shows on any background, and scales the mark to fit 86% of the box:
the master is framed with generous margins (the mark spans only half the canvas width, and 9% of its
pixels are opaque), so using the file as drawn wastes most of a tile Unraid only draws at 32px.

To keep the picture on your own network instead, point the container's **Icon URL** at
`http://<nas-ip>:<port>/icons/icon-tile-128.png`. That address has to be the NAS's own, and it only
resolves once the container is running.

### If your tile is a question mark

Unraid only reads these labels when a container is **created**, so one made before this label
existed keeps an empty icon until it is recreated; re-applying or force-updating does that. If it is
still a question mark afterwards, from the Unraid terminal:

```bash
# what the container was told
docker inspect somas --format '{{json .Config.Labels}}'

# can the Unraid server itself download the picture?
curl -o /dev/null -s -w "%{http_code} %{content_type}\n" \
  https://raw.githubusercontent.com/triwayben/SoMaS/main/public/icons/icon-tile-128.png
```

The `curl` must print `200 image/png`; `000` or a connection error means the server has no outbound
https, and the LAN **Icon URL** above is the answer. Then delete the cached copies, or Unraid keeps
showing the old picture:
`/var/lib/docker/unraid/images/<container>-icon.png` and
`/var/local/emhttp/plugins/dynamix.docker.manager/images/<container>-icon.png`, and reload the Docker
tab. On Unraid 7.3.x there is a known regression where an icon set by a Compose stack's label is
ignored; setting **Icon URL** on the container itself is the workaround there.

The tile is small, so that file is 128px — the size it draws — with no background so the tile shows
through. `icon-transparent-512.png` is the same mark at full size, and `icon-128.png` is the
dark-tile version for anywhere a transparent mark would disappear.

If you would rather it work with no step at all, publish `public/icons/icon-tile-128.png` at
a fixed public https URL (a gist or a one-file site) and use that in the icon label: a baked label
has to point somewhere reachable, and the address of your NAS is not knowable at build time.

A Compose Manager stack should say `managed=composeman` in its own labels, so Compose owns the
container rather than dockerman, and has to spell the icon out for the same reason:

```yaml
labels:
  net.unraid.docker.managed: composeman
  net.unraid.docker.webui: "http://192.168.1.20:8080/"
  net.unraid.docker.icon: "http://192.168.1.20:8080/icons/icon-tile-128.png"
```

Unraid's Docker tile is small, so the icon is a 128px file at the size the tile draws, filled edge to
edge so it does not look inset beside other containers. The label above is optional:
the image already carries the published icon, and this one only matters if you would rather serve
the picture from your own NAS.

`deploy/unraid/docker-compose.yml` is a ready copy — replace the address with your server's and use
whatever host port you mapped to container port 80. Both URLs must be reachable **from the Unraid
server itself**, so give a LAN address rather than `localhost`, and keep the container running:
the icon and page are served by SoMaS, not hosted elsewhere.

Two ways to set it, depending on how the container was created:

- **Docker Compose Manager:** Stack → Edit → the container's **Icon URL** and **WebUI URL** fields,
  or add the labels above to the stack's YAML. Unraid fills these in when the container is
  recreated, so a stack that already exists may need to be stopped and redeployed.
- **Add Container template:** copy `deploy/unraid/SoMaS.xml` to
  `/boot/config/plugins/dockerMan/templates-user/` on the server, then add the container from that
  template — its `<Icon>` and `<WebUI>` give you the mark and the button with no labels involved.

Unraid caches a container's icon after downloading it, so a changed icon needs the cached copies
removed before the Docker tab fetches it again:
`/var/lib/docker/unraid/images/<container>-icon.png` and
`/var/local/emhttp/plugins/dynamix.docker.manager/images/<container>-icon.png`.

## Connect

### Pre-filling the address

The Connect screen suggests a server so it does not have to be typed on every device:

- `public/config.json` holds a starting address, shipped as
  `{ "server": "music-assistant.local:8095" }`.
  Edit it at deploy time and every
  fresh visit to the app starts with that address filled in. It ships in `dist/` with the build.
- `?server=host:port` on the URL overrides it, handy for testing or a second server.
- A previously saved address always wins over both, so change it once in the field and the app
  remembers it on that device.

1. Open the app. Enter your Music Assistant address, e.g. `music-assistant.local:8095` or
   `192.168.1.20:8095` (add `https://` if your webserver uses TLS), or tap **Find my server** to
   search the network. The search tries the machine serving this page (usually the same NAS or Pi)
   and the usual local names, all on port 8095, by opening the same websocket the app would use —
   a browser cannot enumerate a LAN, so anything on a custom port or another machine still needs
   typing.
2. Paste a token: **Music Assistant → Settings → Profile → Long-lived access tokens → Create**.
   Alternatively switch to *username & password*, which uses `POST /auth/login`.
3. Hit **Connect**, or **Explore the demo system** to browse the full UI with a simulated
   eight-room system and library.

### Sign in with Home Assistant

When the Music Assistant server has its **Home Assistant** plugin connected, the Connect screen
shows **Sign in with Home Assistant** above the token field. It runs Music Assistant's own Home
Assistant login: sign in to Home Assistant once and SoMaS comes back signed in as the Music
Assistant user linked to that Home Assistant account (an existing Music Assistant user with the
same username is linked automatically). There is no token to copy, and the layout follows the
username, so signing in again later keeps it.

- Inside a Home Assistant dashboard (a Webpage card), Home Assistant will not show its login page
  in a frame, so the sign-in opens in a small popup that closes itself. Allow pop-ups if asked.
- If Home Assistant accepts the login but Music Assistant shows *Authentication Failed*, Music
  Assistant's own link to Home Assistant is down: Music Assistant → Settings → Plugins → Home
  Assistant → reload or **Reconfigure**, then try again.

If the page is served over `https://` the browser will block a plain `ws://` connection, so use
HTTPS on both sides or serve this app over HTTP on your LAN.

## What is wired up

| Screen | Music Assistant calls |
| --- | --- |
| Home | `music/recently_played_items`, `music/favorites/library_items`, `music/recommendations`, `music/sources` |
| Search | `music/search` (songs, albums, artists, playlists, stations, podcasts) |
| Browse / library | `music/browse`, `music/<type>/library_items` |
| Album / playlist / artist | `music/albums/album_tracks`, `music/playlists/playlist_tracks`, `music/artists/artist_tracks`, `music/genres/tracks` |
| Now Playing | `player_queues/play_pause`, `next`, `previous`, `seek`, `shuffle`, `repeat` |
| Volume / mute | `players/cmd/volume_set`, `players/cmd/group_volume`, `players/cmd/volume_mute` |
| Grouping | `players/cmd/set_members` |
| Inputs | `players/cmd/select_source` |
| Room settings | `players/cmd/set_option`, `players/cmd/select_sound_mode`, `players/sleep_timer/set` |
| Queue | `player_queues/items`, `player_queues/play_index`, `player_queues/delete_item`, `player_queues/clear` |
| Play anything | `player_queues/play_media` (`play` / `next` / `add`) |
| Favorites | `music/favorites/add_item`, `music/favorites/remove_item` |

Live state is kept in sync from Music Assistant's push events (`player_updated`, `queue_updated`,
`queue_items_updated`, `provider_*`), with automatic reconnect and re-hydration.

## Design notes

- Mobile-first: the Sonos app layout, constrained to a phone-width column, presented as a rounded
  device frame on desktop.
- Dark and light themes (`System` follows the OS).
- The app asks the server who is signed in (`auth/me`) and what that role may do (`auth/scopes`),
  then hides controls that could only fail: a **guest** keeps full player, queue and room-settings
  control but loses the favourites hearts and *Scan library*, because both change the library.
  Servers too old to answer both commands leave everything visible. To try it, open the demo system
  with `?demoRole=guest`.
- Settings belong to a server *and* an account, not to the browser: service order, theme, pinned
  rooms, sort mode, search history and grouping presets are stored per Music Assistant instance and
  per login, so pointing SoMaS at a second server, or signing in as someone else on the same one,
  gives that account its own layout and switching back restores the first one's. Accounts are told
  apart by a short hash, never the token itself. The demo system keeps its own sandbox settings.
  Layouts now follow the **account**: each one is kept on the guest proxy under your Music
  Assistant account, and a phone that signs in adopts it — nothing to scan or send. *Move settings
  to another phone* still exists as a link for the case where the proxy is not running, and the
  text fallback behind it still pastes onto whatever is connected.
- Album art drives the Now Playing backdrop; artwork URLs are resolved through `/imageproxy`,
  retrying with the bearer token when a server requires authentication.
- Artwork falls back to deterministic generated covers, so the UI never shows broken images.
- Demo mode implements the same command interface as the real backend, so every screen and control
  is exercisable offline.

## Deliberate differences from the Sonos app

Sonos-only hardware features are not in Music Assistant's API surface, so they are not faked:
Trueplay tuning, alarms, Sonos Voice, account/billing, firmware updates, and per-speaker EQ
presets beyond the options the player provider exposes (`player.options`). Where Music Assistant
does expose an equivalent (crossfade, loudness, bass/treble, sound modes, sleep timer, inputs) it is
in Room settings.

## Home Assistant

SoMaS can live in Home Assistant's sidebar as a panel, with settings in the UI and colours, corner
shape and layout that follow the Home Assistant theme.

### Install

1. Copy `custom_components/somas` into your Home Assistant `config/custom_components/` folder
   (or add this repository as a HACS custom repository of type *Integration* and install it).
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration → SoMaS**.
4. Enter the address of the SoMaS web app (for example `192.168.1.20:8080`) and a sidebar name.
   The panel appears in the sidebar as soon as the entry is saved.

### Settings

Open the integration's **Configure** button for the panel options:

| Option | What it does |
| --- | --- |
| Name in the sidebar | The label next to the panel icon. |
| Sidebar icon | Any `mdi:` icon name, for example `mdi:speaker-wireless`. |
| Take colours from the Home Assistant theme | On by default. The panel reads the current theme's background, card, text and accent colours and passes them to the app, so switching themes or dark mode restyles it live. |
| Accent colour | Optional `#rrggbb`. Empty follows the theme's primary colour. |
| Corner radius | Pixels for the app's card corners. `-1` follows the theme's card radius. |
| Layout | `full` fills the whole panel; `frame` keeps the phone-shaped frame centred on wide screens. |

These are the only host-side choices: the app's own settings (rooms, order, guest code, theme
picker) stay in the app's Settings screen. When the panel takes colours from Home Assistant, the
app's inline theme override wins over its own theme picker, so pick "Take colours from the Home
Assistant theme" off if you would rather choose a SoMaS theme inside the panel.

### How it works

The integration serves one small JavaScript module (`frontend/somas-panel.js`) and registers a
`panel_custom` panel. That element holds an iframe to the SoMaS address with `?embed=1`, reads the
Home Assistant theme's CSS variables, and posts them to the app as a message. The app applies them
as CSS variables, so the panel follows theme and dark-mode changes without a reload.
