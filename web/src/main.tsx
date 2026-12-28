import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./lib/install";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LayerProvider } from "@astryxdesign/core/Layer";
import "@astryxdesign/theme-neutral/fonts.css";
import "./theme/shopkeep.css";
import { App } from "./App";
import { UiProvider } from "./lib/app";
import { Appearance } from "./lib/appearance";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Appearance>
      <LayerProvider>
        <UiProvider>
          <App />
        </UiProvider>
      </LayerProvider>
    </Appearance>
  </StrictMode>,
);
