/**
 * Lets SoMaS run inside another page — the Home Assistant panel — and take its colours, corner
 * shape and layout from whatever is around it. The host page posts a small message with the
 * values it read from its own theme; nothing here trusts the sender beyond "is this a colour",
 * because the only effect is restyling this page.
 */

export interface HostTheme {
  source: "somas-host";
  type: "theme";
  family?: "light" | "dark";
  background?: string;
  card?: string;
  text?: string;
  text2?: string;
  accent?: string;
  accentInk?: string;
  line?: string;
  /** Corner radius in pixels, or null to keep the app's own. */
  radius?: number | null;
  layout?: "full" | "frame";
  /** Music Assistant server and token the Home Assistant integration already uses. */
  maServer?: string;
  maToken?: string;
}

export interface HostCredentials {
  server: string;
  token: string;
}

let hostCredentials: HostCredentials | null = null;
const credentialListeners = new Set<(credentials: HostCredentials) => void>();

/** The Music Assistant credentials the hosting card last sent, if any. */
export function getHostCredentials(): HostCredentials | null {
  return hostCredentials;
}

/** Calls the handler when the hosting card sends Music Assistant credentials. */
export function onHostCredentials(handler: (credentials: HostCredentials) => void): () => void {
  credentialListeners.add(handler);
  return () => {
    credentialListeners.delete(handler);
  };
}

function readCredentials(payload: unknown): HostCredentials | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Partial<HostTheme>;
  if (data.source !== "somas-host" || data.type !== "theme") return null;
  if (typeof data.maServer !== "string" || typeof data.maToken !== "string") return null;
  const server = data.maServer.trim();
  const token = data.maToken.trim();
  return server && token ? { server, token } : null;
}

/** Message field name → the CSS variable it fills. */
const COLOURS: Array<[keyof HostTheme, string]> = [
  ["background", "--bg"],
  ["card", "--card"],
  ["text", "--text"],
  ["text2", "--text-2"],
  ["accent", "--accent"],
  ["accentInk", "--accent-ink"],
  ["line", "--line"],
];

function isColour(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 80) return false;
  return typeof CSS !== "undefined" && CSS.supports("color", trimmed);
}

/** Applies one host theme message. Returns false when the message is not one. */
export function applyHostTheme(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const data = payload as Partial<HostTheme>;
  if (data.source !== "somas-host" || data.type !== "theme") return false;

  const root = document.documentElement;
  const style = root.style;
  let coloured = false;

  for (const [field, cssVar] of COLOURS) {
    const value = data[field];
    if (isColour(value)) {
      style.setProperty(cssVar, value.trim());
      coloured = true;
    }
  }

  // Surfaces the host does not name are mixed from the ones it does, so the app keeps its
  // contrast instead of needing a full palette from every theme.
  if (coloured) {
    if (isColour(data.card)) {
      style.setProperty("--bg-elev", "var(--card)");
      style.setProperty("--card-2", "color-mix(in srgb, var(--card) 86%, var(--text))");
      style.setProperty("--bar-bg", "color-mix(in srgb, var(--bg) 86%, transparent)");
      style.setProperty("--glass", "color-mix(in srgb, var(--card) 60%, transparent)");
      style.setProperty("--glass-strong", "color-mix(in srgb, var(--card) 82%, transparent)");
      style.setProperty("--glass-line", "var(--line)");
    }
  }

  if (typeof data.radius === "number" && Number.isFinite(data.radius) && data.radius >= 0 && data.radius <= 40) {
    style.setProperty("--radius-card", `${Math.round(data.radius)}px`);
  }

  if (data.family === "light" || data.family === "dark") {
    root.dataset.family = data.family;
    root.style.colorScheme = data.family;
  }

  if (data.layout === "full" || data.layout === "frame") {
    root.dataset.embedLayout = data.layout;
  }

  root.dataset.embed = "1";
  return true;
}

/**
 * Called once at start-up. Reads the launch address for embedding, listens for theme messages
 * from the parent page, and tells the parent when the app is ready to be styled.
 */
export function installHostBridge(): void {
  const params = new URLSearchParams(window.location.search);
  if (params.get("embed") === "1") {
    const root = document.documentElement;
    root.dataset.embed = "1";
    root.dataset.embedLayout = params.get("layout") === "frame" ? "frame" : "full";
    if (window.parent !== window) {
      window.parent.postMessage({ source: "somas", type: "ready" }, "*");
    }
  }

  window.addEventListener("message", (event) => {
    applyHostTheme(event.data);
    const credentials = readCredentials(event.data);
    if (credentials) {
      hostCredentials = credentials;
      for (const listener of credentialListeners) listener(credentials);
    }
  });
}
