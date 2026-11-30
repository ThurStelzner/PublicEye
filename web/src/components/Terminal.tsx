import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

type TerminalProps = {
  features: string[];
  visible: boolean;
  onSelect?: (feature: string) => void;
};

type LineKind = "cmd" | "out" | "err" | "info";

type Line = {
  id: number;
  kind: LineKind;
  text: string;
};

type ExecResponse = {
  ok?: boolean;
  output?: string;
  error?: string;
};

/** Comando sugerido ao clicar num botão do menu inicial. */
const FEATURE_COMMANDS: Record<string, string> = {
  "Domínio": "scan example.com",
  "DNS / CT": "scan example.com -p dns",
  "IP / Geo": "scan 8.8.8.8",
  "Geocode": 'geocode "Avenida Paulista, São Paulo"',
  "CEP": "cep 01310-100",
  "CNPJ": "cnpj 11.222.333/0001-81",
  "FIPE": "fipe Fiat Uno --ano 2019",
  "Clima": 'weather "São Paulo"',
  "Cripto": "coin bitcoin",
};

const HELP = `PublicEye — comandos disponíveis

  providers                    lista as fontes (providers)
  scan <alvo> [-p fonte]       coleta em domínio, IP, CEP, CNPJ, local...
  cep <cep>                    endereço de um CEP (ViaCEP)
  cnpj <cnpj>                  dados públicos de uma empresa (BrasilAPI)
  weather <local|lat,lon>      clima atual (Open-Meteo)
  coin <moeda>                 cotação de criptomoeda (CoinGecko)
  geocode <local> [--reverse]  geocodificação direta/reversa (Nominatim)
  fipe <marca> <modelo>        preço de veículo (Tabela FIPE)
  camara [nome] [--uf SP]      mandato de deputado federal (Câmara)
  cache info | cache clear     cache de respostas HTTP
  version                      versão do PublicEye
  help                         mostra esta ajuda
  cls                          limpa a tela e volta ao menu de botões

Flags globais: --no-cache, --cache-ttl <segundos>
Saída: --json, -o <arquivo> (arquivo só pela CLI no sistema)

Exemplos:
  scan example.com -p dns
  scan 8.8.8.8 -p geoip
  cep 01310-100
  coin bitcoin
  cls`;

const KNOWN_PREFIXES = new Set(["publiceye", "publiceye.exe", "./publiceye"]);

function tokenize(source: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let hasContent = false;
  let escape = false;

  for (const char of source) {
    if (escape) {
      current += char;
      hasContent = true;
      escape = false;
      continue;
    }
    if (quote) {
      if (char === "\\" && quote === '"') {
        escape = true;
      } else if (char === quote) {
        quote = null;
      } else {
        current += char;
        hasContent = true;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      hasContent = true;
      continue;
    }
    if (/\s/.test(char)) {
      if (hasContent) {
        tokens.push(current);
        current = "";
        hasContent = false;
      }
      continue;
    }
    current += char;
    hasContent = true;
  }
  if (hasContent) tokens.push(current);
  return tokens;
}

export default function Terminal({ features, visible, onSelect }: TerminalProps) {
  const [lines, setLines] = useState<Line[]>([]);
  const [consoleMode, setConsoleMode] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const nextId = useRef(1);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const windowRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const historyRef = useRef<string[]>([]);
  const historyPos = useRef(0);
  const typeTimer = useRef<number | null>(null);

  // Altura travada na primeira carga (tamanho do menu) para o terminal não
  // encolher/crescer quando um comando estiver carregando.
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);

  const stopTyping = useCallback(() => {
    if (typeTimer.current !== null) {
      window.clearInterval(typeTimer.current);
      typeTimer.current = null;
    }
  }, []);

  // Limpa o timer ao desmontar.
  useEffect(() => stopTyping, [stopTyping]);

  const append = useCallback((kind: LineKind, text: string) => {
    setLines((prev) => [...prev, { id: nextId.current++, kind, text }]);
  }, []);

  useEffect(() => {
    if (visible) inputRef.current?.focus();
  }, [visible]);

  // Trava a altura no tamanho natural da primeira carga (o menu) — uma única
  // vez, para nunca mais mudar depois.
  useLayoutEffect(() => {
    if (!visible || consoleMode || lockedHeight !== null) return;
    const el = windowRef.current;
    if (el && el.offsetHeight > 0) setLockedHeight(el.offsetHeight);
  }, [visible, consoleMode, lockedHeight]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = consoleMode ? body.scrollHeight : 0;
  }, [lines, busy, consoleMode]);

  const run = useCallback(
    async (args: string[]) => {
      setBusy(true);
      try {
        const res = await fetch("/api/exec", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ args }),
        });
        const data = (await res.json().catch(() => null)) as ExecResponse | null;
        if (!res.ok || !data) {
          if (res.status === 502 || res.status === 504) {
            append(
              "err",
              "Ponte local offline (HTTP 502). Rode `npm run api` em web/ — ou reinicie `npm run dev`, que agora sobe a ponte junto — e tente de novo.",
            );
            return;
          }
          append("err", data?.error ?? `Falha na ponte local (HTTP ${res.status}).`);
          return;
        }
        if (data.output) {
          append(data.ok ? "out" : "err", data.output);
        } else if (!data.ok) {
          append("err", "O comando terminou com erro.");
        }
      } catch {
        append(
          "err",
          "Servidor local offline. Rode `npm run api` em web/ (ou `uv run --no-sync python -m publiceye.server` na raiz) e tente de novo.",
        );
      } finally {
        setBusy(false);
      }
    },
    [append],
  );

  const resetToMenu = useCallback(() => {
    stopTyping();
    setLines([]);
    setConsoleMode(false);
    setValue("");
    historyPos.current = historyRef.current.length;
    inputRef.current?.focus();
  }, [stopTyping]);

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy) return;

      stopTyping();
      const raw = value.trim();
      setValue("");
      if (!raw) return;

      const history = historyRef.current;
      if (history[history.length - 1] !== raw) history.push(raw);
      historyPos.current = history.length;

      const tokens = tokenize(raw);
      if (tokens.length === 0) return;
      const head = tokens[0].toLowerCase();

      if (head === "cls" || head === "clear") {
        resetToMenu();
        return;
      }

      if (head === "help" || head === "?" || head === "--help" || head === "-h") {
        setConsoleMode(true);
        append("cmd", raw);
        append("info", HELP);
        return;
      }

      let args = tokens;
      if (KNOWN_PREFIXES.has(head)) args = tokens.slice(1);
      if (args.length === 0) {
        setConsoleMode(true);
        append("cmd", raw);
        append(
          "err",
          "Use `publiceye <comando>` — digite `help` para ver os comandos.",
        );
        return;
      }

      setConsoleMode(true);
      append("cmd", raw);
      void run(args);
    },
    [append, busy, resetToMenu, run, stopTyping, value],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "ArrowUp") {
        event.preventDefault();
        const history = historyRef.current;
        if (history.length === 0) return;
        historyPos.current = Math.max(0, historyPos.current - 1);
        setValue(history[historyPos.current] ?? "");
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const history = historyRef.current;
        if (historyPos.current >= history.length) {
          historyPos.current = history.length;
          setValue("");
          return;
        }
        historyPos.current += 1;
        setValue(history[historyPos.current] ?? "");
        return;
      }
      if (event.key.toLowerCase() === "l" && event.ctrlKey) {
        event.preventDefault();
        resetToMenu();
      }
    },
    [resetToMenu],
  );

  const pickFeature = useCallback(
    (feature: string) => {
      const command = FEATURE_COMMANDS[feature];
      stopTyping();
      if (command) {
        // Efeito de digitação: escreve o comando rapidamente, carácter por carácter.
        setValue("");
        let index = 0;
        typeTimer.current = window.setInterval(() => {
          index += 1;
          setValue(command.slice(0, index));
          if (index >= command.length) stopTyping();
        }, 18);
      }
      inputRef.current?.focus();
      onSelect?.(feature);
    },
    [onSelect, stopTyping],
  );

  return (
    <section
      className={`terminal${visible ? " terminal--visible" : ""}`}
      aria-hidden={!visible}
      inert={!visible}
    >
      <div
        className="terminal__window"
        ref={windowRef}
        style={
          lockedHeight
            ? { height: lockedHeight, maxHeight: lockedHeight }
            : undefined
        }
        role="dialog"
        aria-label="Terminal do PublicEye"
      >
        <header className="terminal__bar">
          <span className="terminal__lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="terminal__title">publiceye@osint: ~/scan</span>
        </header>

        <div className="terminal__body" ref={bodyRef}>
          {consoleMode ? (
            <div className="terminal__log">
              {lines.map((line) =>
                line.kind === "cmd" ? (
                  <p key={line.id} className="terminal__line terminal__line--cmd">
                    <span className="terminal__user">publiceye@osint</span>
                    <span className="terminal__sep">:~$</span>
                    {line.text}
                  </p>
                ) : (
                  <pre
                    key={line.id}
                    className={`terminal__output${
                      line.kind === "err" ? " terminal__output--err" : ""
                    }${line.kind === "info" ? " terminal__output--info" : ""}`}
                  >
                    {line.text}
                  </pre>
                ),
              )}
              {busy ? (
                <p className="terminal__line terminal__line--dim terminal__busy">
                  executando…
                </p>
              ) : null}
            </div>
          ) : (
            <>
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
                      onClick={() => pickFeature(feature)}
                    >
                      <span className="terminal__prompt" aria-hidden="true">
                        &gt;
                      </span>
                      <span className="terminal__name">{feature.toLowerCase()}</span>
                      <span className="terminal__leader" aria-hidden="true" />
                      <span className="terminal__hint">--fill</span>
                    </button>
                  </li>
                ))}
              </ul>

              <p className="terminal__hint-line">
                Digite --help para todos os comandos ou use cls para voltar a
                este menu.
              </p>
            </>
          )}
        </div>

        <form className="terminal__prompt-line" onSubmit={handleSubmit}>
          <span className="terminal__user">publiceye@osint</span>
          <span className="terminal__sep">:~$</span>
          <input
            ref={inputRef}
            className="terminal__input"
            value={value}
            onChange={(event) => {
              stopTyping();
              setValue(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder={busy ? "aguarde…" : ""}
            aria-label="Comando do PublicEye"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </form>
      </div>
    </section>
  );
}
