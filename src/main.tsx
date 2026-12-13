import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { storedLocale } from "./context/I18nContext";
import { loadLocale } from "./i18n/messages";
// Self-hosted fonts; each file carries Latin and Devanagari subsets, loaded only when used.
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/500.css";
import "@fontsource/mukta/600.css";
import "@fontsource/mukta/700.css";
import "@fontsource/martel/400.css";
import "@fontsource/martel/700.css";
import "@fontsource/martel/800.css";
import "./index.css";
import { initMonitoring } from "./lib/monitoring";
import { handleStaleChunks } from "./lib/staleChunks";
import { registerServiceWorker } from "./lib/serviceWorker";
import { initInstallPrompt } from "./lib/installPrompt";

initMonitoring();
handleStaleChunks();
registerServiceWorker();
initInstallPrompt();
// Someone who chose Hindi or Marathi gets that wording before the first paint instead of a flash of English.
// If it cannot load (offline on a first visit), the app starts in English and switches when it arrives.
const render = () => createRoot(document.getElementById("root")!).render(<App />);
const locale = storedLocale();
if (locale === "en") render();
else loadLocale(locale).then(render, render);
