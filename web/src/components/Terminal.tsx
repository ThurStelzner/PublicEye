type TerminalProps = {
  features: string[];
  visible: boolean;
  onSelect?: (feature: string) => void;
};

export default function Terminal({ features, visible, onSelect }: TerminalProps) {
  return (
    <section
      className={`terminal${visible ? " terminal--visible" : ""}`}
      aria-hidden={!visible}
    >
      <div className="terminal__window" role="dialog" aria-label="Menu do PublicEye">
        <header className="terminal__bar">
          <span className="terminal__lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="terminal__title">publiceye@osint: ~/scan</span>
        </header>

        <div className="terminal__body">
          <p className="terminal__line terminal__line--dim">
            PublicEye v0.1.0 — fontes públicas &amp; uso ético
          </p>
          <p className="terminal__line">
            <span className="terminal__user">publiceye@osint</span>
            <span className="terminal__sep">:~$</span>
            scan --source
          </p>

          <ul className="terminal__list">
            {features.map((feature, index) => (
              <li
                key={feature}
                className="terminal__item"
                style={{ animationDelay: `${0.12 + index * 0.06}s` }}
              >
                <button
                  type="button"
                  className="terminal__cmd"
                  onClick={() => onSelect?.(feature)}
                >
                  <span className="terminal__prompt" aria-hidden="true">
                    &gt;
                  </span>
                  <span className="terminal__name">{feature.toLowerCase()}</span>
                  <span className="terminal__leader" aria-hidden="true" />
                  <span className="terminal__hint">--run</span>
                </button>
              </li>
            ))}
          </ul>

          <p className="terminal__line terminal__caret-line">
            <span className="terminal__user">publiceye@osint</span>
            <span className="terminal__sep">:~$</span>
            <span className="terminal__caret" aria-hidden="true" />
          </p>
        </div>
      </div>
    </section>
  );
}