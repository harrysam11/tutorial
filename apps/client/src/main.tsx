import React from "react";
import { createRoot } from "react-dom/client";
import App from "../App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("SamFXBook root element is missing.");
createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {
      // The journal remains usable online; the app reports offline-cache limitations.
    });
  });
}