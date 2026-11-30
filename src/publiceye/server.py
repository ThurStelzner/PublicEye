"""Ponte HTTP local entre o terminal web e a CLI do PublicEye.

O frontend roda no Vite e não consegue executar a CLI diretamente. Este
servidor (somente stdlib, sem dependências novas) escuta em 127.0.0.1 e
executa `python -m publiceye <args>` em um subprocesso, devolvendo a saída
em JSON. Bind local, allowlist de comandos e sem shell.

Uso:
    python -m publiceye.server
    PUBLICEEYE_WEB_PORT=8765 python -m publiceye.server
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from publiceye import __version__

ROOT = Path(__file__).resolve().parents[2]
HOST = os.environ.get("PUBLICEEYE_WEB_HOST", "127.0.0.1")
PORT = int(os.environ.get("PUBLICEEYE_WEB_PORT", "8765"))
TIMEOUT_S = float(os.environ.get("PUBLICEEYE_WEB_TIMEOUT", "180"))
MAX_BODY = 64 * 1024
MAX_ARGS = 32
MAX_ARG_LEN = 512
MAX_OUTPUT = 400_000

COMMANDS = {
    "version",
    "providers",
    "scan",
    "cep",
    "cnpj",
    "weather",
    "coin",
    "geocode",
    "fipe",
    "camara",
    "cache",
}
BOOLEAN_FLAGS = {"--help", "-h", "--no-cache", "--json", "--reverse", "-r", "--all", "--"}
VALUE_FLAGS = {
    "--cache-ttl",
    "--provider",
    "-p",
    "--type",
    "--ano",
    "-a",
    "--tipo",
    "--id",
    "--uf",
    "--partido",
}
# A ponte web não grava arquivos no host; use a CLI para salvar relatórios.
BLOCKED_FLAGS = {"--output", "-o", "--cache-dir"}


class BadRequest(Exception):
    """Entrada inválida vinda do navegador."""


def _flag_name(token: str) -> str:
    if token.startswith("--") and "=" in token:
        return token.partition("=")[0]
    return token


def _allowed_token(token: str) -> bool:
    name = _flag_name(token)
    if name in BLOCKED_FLAGS:
        return False
    if token in BOOLEAN_FLAGS or token in VALUE_FLAGS:
        return True
    if token.startswith("--") and "=" in token:
        _, _, value = token.partition("=")
        return name in VALUE_FLAGS and bool(value)
    # Coordenada negativa, ex.: -23.55,-46.63.
    if len(token) > 1 and token[0] == "-" and token[1].isdigit():
        return True
    return not token.startswith("-")


def _allowed_origin(origin: str | None) -> bool:
    if not origin:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in {"http", "https"} and parsed.hostname in {
        "localhost",
        "127.0.0.1",
        "::1",
    }


def _first_command(args: list[str]) -> str | None:
    index = 0
    while index < len(args):
        token = args[index]
        if token.startswith("--") and "=" in token:
            index += 1
            continue
        if token in BOOLEAN_FLAGS:
            index += 1
            continue
        if token in VALUE_FLAGS:
            index += 2
            continue
        if token.startswith("-"):
            return None
        return token
    return None


def _validate(payload: Any) -> list[str]:
    if not isinstance(payload, dict):
        raise BadRequest("corpo deve ser um objeto JSON")
    raw = payload.get("args")
    if not isinstance(raw, list) or not raw:
        raise BadRequest("envie 'args' com o comando")
    if len(raw) > MAX_ARGS:
        raise BadRequest(f"no máximo {MAX_ARGS} argumentos")
    args: list[str] = []
    for item in raw:
        if not isinstance(item, str):
            raise BadRequest("args deve conter apenas strings")
        token = item.strip()
        if not token:
            raise BadRequest("argumento vazio")
        if len(token) > MAX_ARG_LEN:
            raise BadRequest("argumento longo demais")
        if any(char in token for char in "\r\n\x00"):
            raise BadRequest("argumento com caractere inválido")
        if _flag_name(token) in BLOCKED_FLAGS:
            raise BadRequest(
                "a ponte web não grava arquivos; use --json aqui ou a CLI no terminal"
            )
        if token.startswith("-") and not _allowed_token(token):
            raise BadRequest(f"flag desconhecida: {token}")
        args.append(token)
    if args in (["--help"], ["-h"]):
        return args
    command = _first_command(args)
    if command not in COMMANDS:
        raise BadRequest(
            "comando desconhecido; use um de: " + ", ".join(sorted(COMMANDS))
        )
    return args


def _run(args: list[str]) -> dict[str, Any]:
    env = os.environ.copy()
    env["NO_COLOR"] = "1"
    env["TERM"] = "dumb"
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    env.setdefault("COLUMNS", "80")
    src = str(ROOT / "src")
    existing = env.get("PYTHONPATH")
    env["PYTHONPATH"] = src if not existing else src + os.pathsep + existing
    try:
        proc = subprocess.run(
            [sys.executable, "-m", "publiceye", *args],
            cwd=str(ROOT),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        return {
            "ok": False,
            "code": 124,
            "output": f"Tempo esgotado depois de {TIMEOUT_S:.0f}s.",
        }
    output = (proc.stdout + proc.stderr).strip()
    if len(output) > MAX_OUTPUT:
        output = output[:MAX_OUTPUT] + "\n... (saída truncada)"
    return {"ok": proc.returncode == 0, "code": proc.returncode, "output": output}


class WebServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(
            exc, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)
        ):
            return
        super().handle_error(request, client_address)


class Handler(BaseHTTPRequestHandler):
    server_version = "PublicEyeWeb/0.1"
    protocol_version = "HTTP/1.1"

    # Silencia o log padrão (uma linha por requisição).
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _send(
        self, status: int, payload: dict[str, Any], origin: str | None = None
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def _reject_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not _allowed_origin(origin):
            self._send(403, {"ok": False, "error": "origem não permitida"})
            return True
        return False

    def do_OPTIONS(self) -> None:  # noqa: N802
        if self._reject_origin():
            return
        origin = self.headers.get("Origin")
        self.send_response(204)
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self._reject_origin():
            return
        origin = self.headers.get("Origin")
        if self.path.rstrip("/") == "/api/health":
            self._send(
                200,
                {
                    "ok": True,
                    "service": "publiceye-web",
                    "version": __version__,
                },
                origin,
            )
            return
        self._send(404, {"ok": False, "error": "rota não encontrada"}, origin)

    def do_POST(self) -> None:  # noqa: N802
        if self._reject_origin():
            return
        origin = self.headers.get("Origin")
        if self.path.rstrip("/") != "/api/exec":
            self._send(404, {"ok": False, "error": "rota não encontrada"}, origin)
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._send(400, {"ok": False, "error": "corpo inválido"}, origin)
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send(400, {"ok": False, "error": "JSON inválido"}, origin)
            return
        try:
            args = _validate(payload)
        except BadRequest as exc:
            self._send(400, {"ok": False, "error": str(exc)}, origin)
            return
        self._send(200, _run(args), origin)


def main() -> None:
    try:
        httpd = WebServer((HOST, PORT), Handler)
    except OSError as exc:
        raise SystemExit(f"Não consegui escutar em {HOST}:{PORT}: {exc}") from exc
    print(f"PublicEye web bridge: http://{HOST}:{PORT} (Ctrl+C para parar)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
