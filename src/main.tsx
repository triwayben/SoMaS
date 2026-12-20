// First, so every key is under its SoMaS name before any screen reads it.
import "./lib/legacyStorage";
import { createRoot } from "react-dom/client";
import App from "./App";
import { installHostBridge } from "./lib/hostTheme";
import { watchForUpdates } from "./lib/updates";
import "./styles.css";
import "./styles-card-embed.css";

// Before the first render, so an embedded page starts in the host's layout and colours.
installHostBridge();

const container = document.getElementById("root");
if (!container) throw new Error("Root container missing");

createRoot(container).render(<App />);

// A home-screen app can sit on an old build for days; pick up a new one on wake.
watchForUpdates();
