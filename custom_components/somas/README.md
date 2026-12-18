# SoMaS for Home Assistant

This is the Home Assistant part of SoMaS. It adds SoMaS to a dashboard as a card, with settings in
the UI and colours, corner shape and layout that follow the Home Assistant theme.

It is self-contained: the built SoMaS app is inside this folder, and Home Assistant serves it. You
do not need the SoMaS container, and there is no address to enter. You still need your Music
Assistant server, and you sign in to it on the Connect screen inside the card, as in the app.

It belongs with the SoMaS app, but it is its own piece. It is kept at the top of the repository in
`custom_components/somas` because HACS only looks for an integration there.

## What is in this folder

| File | What it does |
| --- | --- |
| `__init__.py` | Sets up the integration: serves the app and the card script, answers the card's settings request, and removes the old sidebar panel an earlier version used. |
| `config_flow.py` | The screens for adding the integration and changing its options. |
| `const.py` | Shared names and default values. |
| `manifest.json` | Tells Home Assistant what the integration is and what it needs. |
| `frontend/somas-card.js` | The dashboard card. It holds the app in a frame and passes the Home Assistant theme to it. |
| `frontend/app/` | The built SoMaS web app that Home Assistant serves. Made by `npm run build:ha` in the repository root. |
| `translations/en.json` | The words shown in the setup screens. |

`hacs.json` sits one step up in the repository (what HACS reads, and it must stay at the top).
The app side of the colour bridge is `src/lib/hostTheme.ts`, which `src/main.tsx` starts and the
end of `src/styles.css` styles.

## Install

1. Add this repository to HACS as a custom repository of type *Integration* (HACS → three-dot menu
   → **Custom repositories**), or copy `custom_components/somas` into your Home Assistant
   `config/custom_components/` folder.
2. Download and install **SoMaS** in HACS (or copy the folder), then restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration → SoMaS**.
4. Click **Submit**. There is nothing to fill in: the app comes with the integration, and the old
   sidebar entry is removed.

## Add the card to a dashboard

1. Reload the Home Assistant page once after the integration is set up. This loads the card
   script in a tab that was already open.
2. Open the dashboard, click the pencil icon, then **Add card**.
3. Search for **SoMaS** and click it. The card is added.
4. Click **Done**, then the tick to save.

In YAML the card is:

```yaml
type: custom:somas-card
height: 640px   # optional; a number of pixels or any CSS length, default 640px
```

The card fills the height you give it. On a phone, a height of about `70vh` works well. You can
change the height later in the card's visual editor (the pencil on the card).

If **SoMaS** is not in the card list, check **Settings → Dashboards → three-dot menu →
Resources** for `/somas_static/somas-card.js?v=…`, then reload the page again.

## Settings

Open the integration's **Configure** button on **Settings → Devices & services → SoMaS** for the
card options:

| Option | What it does |
| --- | --- |
| Take colours from the Home Assistant theme | On by default. The card reads the current theme's background, card, text and accent colours and passes them to the app, so switching themes or dark mode restyles it live. |
| Accent colour | Optional `#rrggbb`. Empty follows the theme's primary colour. |
| Corner radius | Pixels for the app's card corners. `-1` follows the theme's card radius. |
| Layout | `full` fills the card; `frame` keeps the phone-shaped frame centred on wide screens. |

These are the only host-side choices: the app's own settings (rooms, order, guest code, theme
picker) stay in the app's Settings screen. When the card takes colours from Home Assistant, the
app's inline theme override wins over its own theme picker, so pick "Take colours from the Home
Assistant theme" off if you would rather choose a SoMaS theme inside the card.

## How it works

The integration serves `frontend/` under `/somas_static` and registers `somas-card.js` as both a
Lovelace resource (so dashboards wait for it before they render) and an extra frontend module (the
fallback for YAML-mode dashboards). Both URLs carry the integration version, so an update fetches
the new card. The card holds an iframe onto `/somas_static/app/index.html` with `?embed=1`, reads
the Home Assistant theme's CSS variables, asks the integration for its options over the Home
Assistant websocket, and posts both to the app as a message. The app applies them as CSS
variables, so the card follows theme and dark-mode changes without a reload. Removing the
integration removes the stored Lovelace resource.

## Updating the app copy

The app inside `frontend/app/` is a build of the files in `src/`. After a change to the app, run
this in the repository root and commit the result:

```bash
npm run build:ha
```
