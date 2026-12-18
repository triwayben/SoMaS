/**
 * The SoMaS sidebar panel: a single iframe onto the SoMaS web app, plus a bridge that passes
 * Home Assistant's current colours, corner radius and layout across to it whenever the theme
 * changes. The app listens for that message and restyles itself, so the panel follows a theme
 * switch, a dark-mode change or a different dashboard theme without a reload.
 */

const SOURCE = "somas-host";

const HA_VARS = {
  background: ["--primary-background-color", "--lovelace-background"],
  card: ["--card-background-color", "--ha-card-background"],
  text: ["--primary-text-color"],
  text2: ["--secondary-text-color"],
  accent: ["--primary-color"],
  accentInk: ["--text-primary-color"],
  line: ["--divider-color"],
};

class SomasPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._frame = null;
    this._hass = null;
    this._panel = null;
    this._config = {};
    this._last = "";
    this._origin = "*";

    this._onMessage = (event) => {
      // The app says it is ready; send it the theme straight away.
      if (event.data && event.data.source === "somas" && event.data.type === "ready") {
        this._post(true);
      }
    };
  }

  set panel(panel) {
    this._panel = panel;
    this._config = (panel && panel.config) || {};
    this._mount();
  }

  set hass(hass) {
    this._hass = hass;
    this._post(false);
  }

  connectedCallback() {
    window.addEventListener("message", this._onMessage);
    this._mount();
  }

  disconnectedCallback() {
    window.removeEventListener("message", this._onMessage);
  }

  _mount() {
    const url = this._config && this._config.url;
    if (!url || !this.shadowRoot) return;

    let target;
    try {
      target = new URL(url);
    } catch (err) {
      return;
    }
    const layout = this._config.layout === "frame" ? "frame" : "full";
    if (this._frame && this._frame.dataset.src === target.href + "|" + layout) return;

    target.searchParams.set("embed", "1");
    target.searchParams.set("layout", layout);
    this._origin = target.origin;

    this.shadowRoot.innerHTML =
      "<style>" +
      ":host{display:block;width:100%;height:100%;min-height:100%}" +
      "iframe{display:block;width:100%;height:100%;border:0;background:transparent}" +
      "</style>";
    const frame = document.createElement("iframe");
    frame.title = "SoMaS";
    frame.setAttribute("allow", "autoplay; fullscreen; clipboard-write");
    frame.allowFullscreen = true;
    frame.dataset.src = target.href + "|" + layout;
    frame.addEventListener("load", () => this._post(true));
    frame.src = target.href;
    this.shadowRoot.appendChild(frame);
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
    const config = this._config || {};
    const follow = config.follow_theme !== false;
    const hass = this._hass;
    const dark = Boolean(hass && hass.themes && hass.themes.darkMode);

    const payload = {
      source: SOURCE,
      type: "theme",
      family: dark ? "dark" : "light",
      layout: config.layout === "frame" ? "frame" : "full",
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

if (!customElements.get("somas-panel")) {
  customElements.define("somas-panel", SomasPanel);
}
