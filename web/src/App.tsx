import { useCallback, useState } from "react";
import ParticleEye from "./components/ParticleEye";
import "./App.css";

function App() {
  const [assembled, setAssembled] = useState(false);
  const [entered, setEntered] = useState(false);

  const handleAssembled = useCallback(() => setAssembled(true), []);
  const handleEnter = useCallback(() => setEntered(true), []);

  return (
    <main
      className={`intro${entered ? " intro--entered" : ""}`}
      onClick={handleEnter}
    >
      <ParticleEye
        className="intro__canvas"
        src="/publiceye.png"
        accent="#5ee0d0"
        onAssembled={handleAssembled}
      />
      <div className="intro__vignette" aria-hidden="true" />

      <div className="intro__overlay">
        <div className={`intro__brand${assembled ? " is-visible" : ""}`}>
          <h1 className="intro__wordmark">
            Public<span>Eye</span>
          </h1>
          <p className="intro__tagline">
            OSINT family friendly — fontes públicas, uso ético
          </p>
        </div>

        <button
          type="button"
          className={`intro__cta${assembled ? " is-visible" : ""}`}
          onClick={handleEnter}
        >
          Iniciar varredura
        </button>
      </div>
    </main>
  );
}

export default App;
