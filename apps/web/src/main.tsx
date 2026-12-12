import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <main className="grid min-h-dvh place-items-center bg-stone-950 text-stone-100">
      <h1 className="text-5xl font-medium tracking-tight">Forma</h1>
    </main>
  </StrictMode>,
);
