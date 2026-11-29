import { useCallback, useEffect, useMemo, useState } from "react";
import ParticleEye from "./components/ParticleEye";
import Terminal from "./components/Terminal";
import "./App.css";

const FEATURES = [
  "Domínio",
  "DNS / CT",
  "IP / Geo",
  "Geocode",
  "CEP",
  "CNPJ",
  "FIPE",
  "Clima",
  "Cripto",
];

const WORD = "PublicEye";
const ACCENT_START = "Public".length;

function App() {
  const [assembled, setAssembled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#menu",
  );
  const [typed, setTyped] = useState(0);

  const features = useMemo(() => FEATURES, []);

  const handleAssembled = useCallback(() => setAssembled(true), []);
  const handleEnter = useCallback(() => setMenuOpen(true), []);

  // Efeito de digitação depois que o ícone se monta.
  useEffect(() => {
    if (!assembled || typed >= WORD.length) return;
    const id = window.setTimeout(
      () => setTyped((t) => Math.min(WORD.length, t + 1)),
      130,
    );
    return () => window.clearTimeout(id);
  }, [assembled, typed]);

  const shown = WORD.slice(0, typed);
  const head = shown.slice(0, ACCENT_START);
  const tail = shown.slice(ACCENT_START);
  const doneTyping = typed >= WORD.length;

  return (
    <main
      className={`intro${menuOpen ? " intro--menu" : ""}`}
      onClick={handleEnter}
    >
      <ParticleEye
        className="intro__canvas"
        src="/publiceye.png"
        accent="#5ee0d0"
        sphere={menuOpen}
        onAssembled={handleAssembled}
      />
      <div className="intro__vignette" aria-hidden="true" />

      <div
        className={`intro__overlay${menuOpen ? " intro__overlay--hidden" : ""}`}
      >
        <div className={`intro__typed${assembled ? " is-visible" : ""}`}>
          <h1 className="intro__wordmark" aria-label={WORD}>
            <span aria-hidden="true">{head}</span>
            <span className="intro__ink--accent" aria-hidden="true">
              {tail}
            </span>
            <span
              className={`intro__caret${doneTyping ? " is-blinking" : ""}`}
              aria-hidden="true"
            />
          </h1>
        </div>
      </div>

      <Terminal features={features} visible={menuOpen} />
    </main>
  );
}

export default App;