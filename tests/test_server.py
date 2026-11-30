"""Testes da ponte HTTP local usada pelo terminal web."""

from __future__ import annotations

import pytest

from publiceye.server import BadRequest, _allowed_origin, _validate


def test_validate_accepts_commands_and_flags() -> None:
    args = ["scan", "example.com", "-p", "dns", "--json"]
    assert _validate({"args": args}) == args
    assert _validate({"args": ["--no-cache", "version"]}) == [
        "--no-cache",
        "version",
    ]
    assert _validate({"args": ["cache", "info"]}) == ["cache", "info"]
    assert _validate({"args": ["geocode", "--reverse", "-23.55,-46.63"]}) == [
        "geocode",
        "--reverse",
        "-23.55,-46.63",
    ]
    assert _validate({"args": ["--help"]}) == ["--help"]


def test_validate_allows_negative_coordinates_without_reverse() -> None:
    args = ["weather", "-23.55,-46.63"]
    assert _validate({"args": args}) == args


@pytest.mark.parametrize(
    "args",
    [
        ["rm", "-rf", "/"],
        ["comando-que-nao-existe"],
        ["scan", "example.com", "--flag-inventada"],
        ["scan", "example.com", "-o", "saida.json"],
        ["scan", "example.com", "--output=saida.json"],
        ["scan", "example.com", "--cache-dir=outro"],
        ["scan", "example.com\nrm"],
        ["scan", ""],
    ],
)
def test_validate_rejects_unsafe_or_unknown_args(args: list[str]) -> None:
    with pytest.raises(BadRequest):
        _validate({"args": args})


@pytest.mark.parametrize(
    "payload",
    [None, [], {}, {"args": "scan"}, {"args": [1]}, {"args": []}],
)
def test_validate_rejects_bad_payload(payload: object) -> None:
    with pytest.raises(BadRequest):
        _validate(payload)


@pytest.mark.parametrize(
    "origin",
    [
        None,
        "http://localhost:5173",
        "https://127.0.0.1:4173",
        "http://[::1]:5173",
    ],
)
def test_origin_allowed(origin: str | None) -> None:
    assert _allowed_origin(origin)


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.example",
        "http://localhost.evil.example",
        "file://localhost",
    ],
)
def test_origin_rejected(origin: str) -> None:
    assert not _allowed_origin(origin)
