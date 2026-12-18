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
const DEFAULT_HEIGHT = "640px";
const CARD_TYPE = "somas-card";

const HA_VARS = {
  background: ["--primary-background-color", "--lovelace-background"],
  card: ["--card-background-color", "--ha-card-background"],
  text: ["--primary-text-color"],
  text2: ["--secondary-text-color"],
  accent: ["--primary-color"],
  accentInk: ["--text-primary-color"],
  line: ["--divider-color"],
};

const STYLES = `
  :host { display: block; }
  ha-card {
    display: block;
    overflow: hidden;
    background: transparent;
    border-radius: var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px));
  }
  .somas-wrap {
    position: relative;
    width: 100%;
    overflow: hidden;
    background: var(--ha-card-background, var(--card-background-color, #111));
  }
  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    background: transparent;
    opacity: 0;
    transition: opacity 0.25s ease;
  }
  iframe.somas-ready { opacity: 1; }
  .somas-loader {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--secondary-text-color, #9aa0a6);
    font: 500 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    pointer-events: none;
    transition: opacity 0.25s ease;
  }
  .somas-loader.somas-hidden { opacity: 0; }
  .somas-spinner {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, currentColor 28%, transparent);
    border-top-color: var(--primary-color, currentColor);
    animation: somas-spin 0.8s linear infinite;
  }
  @keyframes somas-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    iframe, .somas-loader { transition: none; }
    .somas-spinner { animation-duration: 1.6s; }
  }
`;

class SomasCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._frame = null;
    this._sheet = null;
    this._wrap = null;
    this._loader = null;
    this._hass = null;
    this._options = null;
    this._config = {};
    this._last = "";
    this._loaded = false;
    this._origin = APP_URL.origin;
    this._ma = null;
    this._maAsked = false;

    this._onMessage = (event) => {
      // The app says it is ready; send it the theme straight away.
      if (event.data && event.data.source === "somas" && event.data.type === "ready") {
        // The frame is on the same Home Assistant origin, so a Music Assistant sign-in it has
        // already saved can be shared with the integration and sent straight back.
        this._captureCredentials();
        this._post(true);
      }
    };
  }

  static getConfigElement() {
    return document.createElement("somas-card-editor");
  }

  static getStubConfig() {
    return { height: DEFAULT_HEIGHT };
  }

  setConfig(config) {
    this._config = config || {};
    this._build();
    this._apply();
  }

  set hass(hass) {
    this._hass = hass;
    if (hass && typeof hass.callWS === "function") {
      if (!this._options) void this._loadOptions();
      if (!this._ma) void this._loadCredentials();
    }
    this._post(false);
  }

  get hass() {
    return this._hass;
  }

  async _loadOptions() {
    try {
      this._options = (await this._hass.callWS({ type: "somas/config" })) || {};
    } catch (err) {
      this._options = {};
    }
    this._apply();
    this._post(true);
  }

  async _loadCredentials() {
    if (this._maAsked) return;
    this._maAsked = true;
    try {
      const answer = await this._hass.callWS({ type: "somas/ma_credentials" });
      if (answer && answer.server && answer.token) {
        const server = String(answer.server);
        const token = String(answer.token);
        if (!this._ma || this._ma.server !== server || this._ma.token !== token) {
          this._ma = { server, token };
          this._post(true);
        }
      }
    } catch (err) {
      // Try again on a later hass update; music_assistant may still be loading.
      this._maAsked = false;
    }
  }

  _captureCredentials() {
    let server = "";
    let token = "";
    try {
      server = localStorage.getItem("somas.server") || "";
      token = localStorage.getItem("somas.token") || "";
    } catch (err) {
      return;
    }
    if (!server || !token) return;
    if (this._ma && this._ma.server === server && this._ma.token === token) return;
    this._ma = { server, token };
    this._post(true);
    if (this._hass && typeof this._hass.callWS === "function") {
      void this._hass
        .callWS({ type: "somas/ma_credentials/save", server, token })
        .catch(() => {});
    }
  }

  connectedCallback() {
    window.addEventListener("message", this._onMessage);
    this._build();
    this._apply();
    // Home Assistant builds cards before adding them to the page. The frame can finish loading
    // while detached, and then its load event never reaches us; check the frame again shortly.
    window.setTimeout(() => this._onFrameLoad(), 150);
    window.setTimeout(() => this._onFrameLoad(), 800);
  }

  disconnectedCallback() {
    window.removeEventListener("message", this._onMessage);
    if (!this._frame) return;
    // Blank the frame so it stops working in the background, and clear the marker so the next
    // connectedCallback loads it again. Home Assistant moves the card when edit mode ends.
    delete this._frame.dataset.src;
    this._frame.src = "about:blank";
    this._loaded = false;
    this._last = "";
    this._frame.classList.remove("somas-ready");
    if (this._loader) {
      this._loader.classList.remove("somas-hidden");
      this._loader.removeAttribute("aria-hidden");
    }
  }

  getCardSize() {
    const px = parseFloat(this._config.height);
    return Number.isFinite(px) ? Math.max(2, Math.ceil(px / 50)) : 12;
  }

  _height() {
    const value = this._config.height;
    let candidate = "";
    if (typeof value === "number" && Number.isFinite(value) && value > 0) candidate = `${value}px`;
    else if (typeof value === "string" && value.trim()) candidate = value.trim();
    if (!candidate) return DEFAULT_HEIGHT;
    if (typeof CSS !== "undefined" && !CSS.supports("height", candidate)) return DEFAULT_HEIGHT;
    return candidate;
  }

  _layout() {
    const fromOptions = this._options && this._options.layout;
    if (fromOptions === "frame" || fromOptions === "full") return fromOptions;
    return this._config.layout === "frame" ? "frame" : "full";
  }

  _build() {
    if (!this.shadowRoot || this._sheet) return;

    const style = document.createElement("style");
    style.textContent = STYLES;

    const sheet = document.createElement("ha-card");
    const wrap = document.createElement("div");
    wrap.className = "somas-wrap";

    const loader = document.createElement("div");
    loader.className = "somas-loader";
    const spinner = document.createElement("span");
    spinner.className = "somas-spinner";
    const label = document.createElement("span");
    label.textContent = "Loading SoMaS…";
    loader.append(spinner, label);

    const frame = document.createElement("iframe");
    frame.title = "SoMaS";
    frame.setAttribute("allow", "autoplay; fullscreen; clipboard-write");
    frame.allowFullscreen = true;
    frame.addEventListener("load", () => this._onFrameLoad());

    wrap.append(loader, frame);
    sheet.appendChild(wrap);
    this.shadowRoot.append(style, sheet);

    this._sheet = sheet;
    this._wrap = wrap;
    this._loader = loader;
    this._frame = frame;
  }

  _apply() {
    if (!this.shadowRoot || !this._sheet || !this._frame) return;
    const height = this._height();
    this._wrap.style.height = height;

    const layout = this._layout();
    const target = new URL(APP_URL);
    target.searchParams.set("embed", "1");
    target.searchParams.set("layout", layout);
    const key = target.href;

    if (this._frame.dataset.src === key) return;
    this._loaded = false;
    this._frame.classList.remove("somas-ready");
    this._loader.classList.remove("somas-hidden");
    this._loader.removeAttribute("aria-hidden");
    this._frame.dataset.src = key;
    this._frame.src = key;
    this._last = "";
  }

  _onFrameLoad() {
    const frame = this._frame;
    if (!frame || !frame.dataset.src || !frame.isConnected) return;
    // Ignore the load of the blank page; only reveal the card once the app itself is loaded.
    let loaded = frame.src;
    try {
      loaded = frame.contentWindow.location.href;
    } catch (err) {
      // Fall back to the frame's src when the location cannot be read.
    }
    if (loaded === "about:blank" || loaded !== frame.dataset.src) return;
    this._loaded = true;
    frame.classList.add("somas-ready");
    if (this._loader) {
      this._loader.classList.add("somas-hidden");
      this._loader.setAttribute("aria-hidden", "true");
    }
    this._post(true);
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

    if (this._ma) {
      payload.maServer = this._ma.server;
      payload.maToken = this._ma.token;
    }

    if (follow) {
      for (const key of Object.keys(HA_VARS)) {
        const value = this._read(HA_VARS[key]);
        if (value) payload[key] = value;
      }
    }
    // An accent chosen in the options wins over the theme's primary colour.
    if (typeof config.accent === "string" && config.accent.trim()) {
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

class SomasCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
  }

  setConfig(config) {
    this._config = config || {};
    if (!this._built) this._build();
    const height = this._config.height;
    this._input.value =
      typeof height === "string" ? height : Number.isFinite(height) ? `${height}px` : "";
  }

  _build() {
    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; }
      label {
        display: flex;
        flex-direction: column;
        gap: 6px;
        color: var(--primary-text-color, #e1e1e1);
        font: 500 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      }
      small { color: var(--secondary-text-color, #9aa0a6); font-weight: 400; }
      input {
        box-sizing: border-box;
        width: 100%;
        padding: 10px 12px;
        border-radius: var(--ha-input-border-radius, 8px);
        border: 1px solid var(--divider-color, #444);
        background: var(--card-background-color, #1c1c1c);
        color: var(--primary-text-color, #fff);
        font: inherit;
      }
      input:focus { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 1px; }
    `;

    const label = document.createElement("label");
    const title = document.createElement("span");
    title.textContent = "Card height";
    const hint = document.createElement("small");
    hint.textContent = "A CSS length, for example 640px or 70vh.";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = DEFAULT_HEIGHT;
    input.addEventListener("change", () => {
      const value = input.value.trim();
      const next = { ...this._config };
      if (value) next.height = value;
      else delete next.height;
      this._config = next;
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: next },
          bubbles: true,
          composed: true,
        })
      );
    });

    label.append(title, hint, input);
    this.shadowRoot.append(style, label);
    this._input = input;
    this._built = true;
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, SomasCard);
}
if (!customElements.get(`${CARD_TYPE}-editor`)) {
  customElements.define(`${CARD_TYPE}-editor`, SomasCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "SoMaS",
    description: "Control Music Assistant from your dashboard.",
    preview: false,
    documentationURL: "https://github.com/triwayben/SoMaS",
  });
}
