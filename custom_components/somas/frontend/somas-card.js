/**
 * The SoMaS dashboard card. Home Assistant serves the SoMaS app itself from this integration,
 * so the card is just a frame onto that copy: no address to enter, nothing else to run.
 *
 * It also passes Home Assistant's current colours, corner radius and layout across to the app
 * whenever the theme changes. The app listens for that message and restyles itself, so the card
 * follows a theme switch, a dark-mode change or a different dashboard theme without a reload.
 */

const SOURCE = "somas-host";
// This script is served from /somas_static/, so the app sits next to it.
const APP_URL = new URL("./app/index.html", import.meta.url);
const FALLBACK_HEIGHT = "640px";

const HA_VARS = {
  background: ["--primary-background-color", "--lovelace-background"],
  card: ["--card-background-color", "--ha-card-background"],
  text: ["--primary-text-color"],
  text2: ["--secondary-text-color"],
  accent: ["--primary-color"],
  accentInk: ["--text-primary-color"],
  line: ["--divider-color"],
};

class SomasCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._frame = null;
    this._hass = null;
    this._options = null;
    this._config = {};
    this._last = "";
    this._origin = APP_URL.origin;

    this._onMessage = (event) => {
      // The app says it is ready; send it the theme straight away.
      if (event.data && event.data.source === "somas" && event.data.type === "ready") {
        this._post(true);
      }
    };
  }

  setConfig(config) {
    this._config = config || {};
    this._mount();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._options && hass && typeof hass.callWS === "function") void this._loadOptions();
    this._post(false);
  }

  async _loadOptions() {
    try {
      this._options = (await this._hass.callWS({ type: "somas/config" })) || {};
    } catch (err) {
      this._options = {};
    }
    this._mount();
    this._post(true);
  }

  connectedCallback() {
    window.addEventListener("message", this._onMessage);
    this._mount();
  }

  disconnectedCallback() {
    window.removeEventListener("message", this._onMessage);
  }

  getCardSize() {
    const px = parseFloat(this._config.height);
    return Number.isFinite(px) ? Math.max(2, Math.ceil(px / 50)) : 12;
  }

  _height() {
    const value = this._config.height;
    if (typeof value === "number" && Number.isFinite(value) && value > 0) return `${value}px`;
    if (typeof value === "string" && value.trim()) return value.trim();
    return FALLBACK_HEIGHT;
  }

  _layout() {
    const fromOptions = this._options && this._options.layout;
    if (fromOptions === "frame" || fromOptions === "full") return fromOptions;
    return this._config.layout === "frame" ? "frame" : "full";
  }

  _mount() {
    if (!this.shadowRoot) return;
    const layout = this._layout();
    const target = new URL(APP_URL);
    target.searchParams.set("embed", "1");
    target.searchParams.set("layout", layout);
    const key = target.href;
    if (this._frame && this._frame.dataset.src === key) {
      if (this._sheet) this._sheet.style.height = this._height();
      return;
    }

    const height = this._height();
    this.shadowRoot.innerHTML =
      "<style>" +
      ":host{display:block}" +
      "ha-card{display:block;overflow:hidden;background:transparent}" +
      "iframe{display:block;width:100%;height:100%;border:0;background:transparent}" +
      "</style>";

    const sheet = document.createElement("ha-card");
    sheet.style.height = height;
    const frame = document.createElement("iframe");
    frame.title = "SoMaS";
    frame.setAttribute("allow", "autoplay; fullscreen; clipboard-write");
    frame.allowFullscreen = true;
    frame.dataset.src = key;
    frame.addEventListener("load", () => this._post(true));
    frame.src = key;
    sheet.appendChild(frame);
    this.shadowRoot.appendChild(sheet);
    this._sheet = sheet;
    this._frame = frame;
    this._last = "";
  }

  _read(names) {
    const roots = [document.querySelector("home-assistant"), document.documentElement].filter(Boolean);
    for (const root of roots) {
      const style = getComputedStyle(root);
      for (const name of names) {
        const value = style.getPropertyValue(name).trim();
        if (value) return value;
      }
    }
    return "";
  }

  _payload() {
    const config = this._options || {};
    const follow = config.follow_theme !== false;
    const hass = this._hass;
    const dark = Boolean(hass && hass.themes && hass.themes.darkMode);

    const payload = {
      source: SOURCE,
      type: "theme",
      family: dark ? "dark" : "light",
      layout: this._layout(),
    };

    if (follow) {
      for (const key of Object.keys(HA_VARS)) {
        const value = this._read(HA_VARS[key]);
        if (value) payload[key] = value;
      }
      // An accent chosen in the options wins over the theme's primary colour.
      if (typeof config.accent === "string" && config.accent.trim()) {
        payload.accent = config.accent.trim();
      }
    } else if (typeof config.accent === "string" && config.accent.trim()) {
      payload.accent = config.accent.trim();
    }

    const radius = Number(config.radius);
    if (Number.isFinite(radius) && radius >= 0) {
      payload.radius = radius;
    } else if (follow) {
      const fromTheme = parseFloat(this._read(["--ha-card-border-radius"]));
      if (Number.isFinite(fromTheme)) payload.radius = fromTheme;
    }

    return payload;
  }

  _post(force) {
    if (!this._frame || !this._frame.contentWindow) return;
    const payload = this._payload();
    const text = JSON.stringify(payload);
    if (!force && text === this._last) return;
    this._last = text;
    try {
      this._frame.contentWindow.postMessage(payload, this._origin);
    } catch (err) {
      // The frame is not ready yet; its load event posts again.
    }
  }
}

if (!customElements.get("somas-card")) {
  customElements.define("somas-card", SomasCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === "somas-card")) {
  window.customCards.push({
    type: "somas-card",
    name: "SoMaS",
    description: "Control Music Assistant from your dashboard.",
    preview: false,
  });
}
