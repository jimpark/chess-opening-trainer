import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applySkin, savedSkin } from "./ui/skins";

applySkin(savedSkin());

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
