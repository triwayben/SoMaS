# SoMaS for Home Assistant

This is the Home Assistant part of SoMaS. It puts the SoMaS web app in Home Assistant's
sidebar as a panel, with settings in the UI and colours, corner shape and layout that follow the
Home Assistant theme.

It belongs with the SoMaS app, but it is its own piece: it has its own files, outside the app's
`src/` folder. It is kept at the top of the repository in `custom_components/somas` because HACS
only looks for an integration there.

## What is in this folder

| File | What it does |
| --- | --- |
| `__init__.py` | Sets up the integration: serves the panel script, adds the sidebar panel, reloads when options change. |
| `config_flow.py` | The screens for adding the integration and changing its options. |
| `const.py` | Shared names and default values. |
| `manifest.json` | Tells Home Assistant what the integration is and what it needs. |
| `frontend/somas-panel.js` | The sidebar panel element. It holds the app in a frame and passes the Home Assistant theme to it. |
| `translations/en.json` | The words shown in the setup screens. |

Two files sit beside it, one step up in the repository: `hacs.json` (what HACS reads, and it must
stay at the top), and the app side of the colour bridge, `src/lib/hostTheme.ts`, which
`src/main.tsx` starts and the end of `src/styles.css` styles.

## Install

1. Copy `custom_components/somas` into your Home Assistant `config/custom_components/` folder
   (or add this repository as a HACS custom repository of type *Integration* and install it).
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration → SoMaS**.
4. Enter the address of the SoMaS web app (for example `192.168.1.20:8080`) and a sidebar name.
   The panel appears in the sidebar as soon as the entry is saved.

## Settings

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

## How it works

The integration serves one small JavaScript module (`frontend/somas-panel.js`) and registers a
`panel_custom` panel. That element holds an iframe to the SoMaS address with `?embed=1`, reads the
Home Assistant theme's CSS variables, and posts them to the app as a message. The app applies them
as CSS variables, so the panel follows theme and dark-mode changes without a reload.
