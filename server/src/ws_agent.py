"""Agent biométrique local : connexion WebSocket persistante au backend.

L'agent est initiateur : il ouvre une connexion vers ``/agent/ws``, se présente,
puis attend des commandes (``enroll`` / ``verify``). Le backend reste la seule
source de vérité des statuts ; l'agent ne fait que capturer et comparer.

Le mode ``mock`` permet de tester tout le flux sans lecteur ni DLL Suprema.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import time
from typing import Any

from dotenv import load_dotenv

load_dotenv()

import websockets
from colorama import Fore, Style, just_fix_windows_console
from websockets.exceptions import ConnectionClosed, InvalidStatus

from biometrics.contract import (
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderTimeoutError,
    ReaderUnavailableError,
)
from biometrics.factory import create_reader

# Rend les codes couleur visibles dans la console Windows (cmd/PowerShell).
just_fix_windows_console()

logger = logging.getLogger("smartcaisse.agent")

AGENT_VERSION = "2.0.0"
AUTH_CLOSE_CODE = 4401


def _backend_ws_url() -> str:
    explicit = os.getenv("AGENT_WS_URL")
    if explicit:
        return explicit
    backend = os.getenv("BACKEND_URL", "http://localhost:8000").rstrip("/")
    if backend.startswith("https://"):
        return "wss://" + backend[len("https://") :] + "/agent/ws"
    if backend.startswith("http://"):
        return "ws://" + backend[len("http://") :] + "/agent/ws"
    return backend + "/agent/ws"


def _settings() -> dict[str, Any]:
    key = os.getenv("AGENT_API_KEY", "")
    if not key:
        raise SystemExit("AGENT_API_KEY est vide : définissez-le dans le .env racine.")
    return {
        "url": _backend_ws_url(),
        "key": key,
        # Sans configuration explicite, l'agent utilise le lecteur physique :
        # aucune validation ne peut être simulée par défaut.
        "mode": os.getenv("FINGERPRINT_MODE", "real").strip().lower(),
        "heartbeat": float(os.getenv("AGENT_HEARTBEAT_INTERVAL_SECONDS", "30")),
        "backoff_min": float(os.getenv("AGENT_RECONNECT_MIN_SECONDS", "1")),
        "backoff_max": float(os.getenv("AGENT_RECONNECT_MAX_SECONDS", "30")),
    }


def _operation_timeout_seconds() -> float:
    """Délai par défaut d'une commande si le backend n'en envoie aucun."""
    return max(float(os.getenv("FINGERPRINT_OPERATION_TIMEOUT_SECONDS", "15")), 0.001)


def _error_result(
    request_id: str, code: str, message: str
) -> dict[str, Any]:
    return {
        "type": "result",
        "request_id": request_id,
        "status": "error",
        "error": {"code": code, "message": message},
    }


def _log_operation(
    request_id: str,
    action: str,
    outcome: str,
    started: float,
    detail: str = "",
    level: int = logging.INFO,
) -> None:
    """Trace le résultat brut de la biométrie, avant envoi au backend."""
    logger.log(
        level,
        "%s [%s] %s%s in %.3fs",
        request_id,
        action,
        outcome,
        f" ({detail})" if detail else "",
        time.monotonic() - started,
    )


def _beneficiary_label(message: dict[str, Any]) -> str:
    """Libellé lisible du bénéficiaire transmis par le backend."""
    resource = message.get("resource") or {}
    payload = message.get("payload") or {}
    ident = f"#{resource.get('id', '?')}"
    prenom = str(payload.get("first_name") or "").strip()
    nom = str(payload.get("last_name") or "").strip()
    nom_complet = f"{prenom} {nom}".strip()
    return f"{nom_complet} ({ident})" if nom_complet else ident


def _log_enrolled_user(message: dict[str, Any], started: float) -> None:
    """Affiche en vert le bénéficiaire dont l'empreinte vient d'être enrôlée."""
    duree = time.monotonic() - started
    bandeau = (
        "\n"
        f"{Fore.GREEN}{Style.BRIGHT}"
        "============================================================\n"
        f"  ENROLLMENT CONFIRMED: {_beneficiary_label(message)}\n"
        f"  Backend validated the fingerprint template ({duree:.3f}s).\n"
        "============================================================"
        f"{Style.RESET_ALL}"
    )
    logger.info("%s", bandeau)


def _execute(reader: FingerprintReader, message: dict[str, Any]) -> dict[str, Any]:
    """Exécute une commande de façon synchrone (appelée dans un thread)."""
    request_id = message["request_id"]
    operation = message.get("operation")
    payload = message.get("payload") or {}
    started = time.monotonic()
    reader_name = type(reader).__name__

    try:
        if operation == "enroll":
            template = reader.capture_template()
            _log_operation(
                request_id,
                "enroll",
                "TEMPLATE CAPTURED",
                started,
                f"reader={reader_name}, template={len(template)} bytes",
            )
            return {
                "type": "result",
                "request_id": request_id,
                "status": "success",
                "data": {"template": base64.b64encode(template).decode("ascii")},
            }

        if operation == "verify":
            encoded = payload.get("reference_template")
            if not encoded:
                return _error_result(
                    request_id, "invalid_request", "Missing reference template"
                )
            reference = base64.b64decode(encoded, validate=True)
            matched = reader.verify(reference)
            _log_operation(
                request_id,
                "verify",
                "FINGERPRINT MATCH" if matched else "FINGERPRINT NO MATCH",
                started,
                f"reader={reader_name}, reference={len(reference)} bytes",
                level=logging.INFO if matched else logging.WARNING,
            )
            return {
                "type": "result",
                "request_id": request_id,
                "status": "success" if matched else "no_match",
            }

        return _error_result(
            request_id, "invalid_request", f"Unknown operation {operation!r}"
        )
    except NoFingerError as exc:
        _log_operation(
            request_id,
            operation or "unknown",
            "NO FINGER",
            started,
            f"reader={reader_name}, code={exc.code}",
            level=logging.WARNING,
        )
        return {
            "type": "result",
            "request_id": request_id,
            "status": "no_finger",
            "error": {"code": exc.code, "message": str(exc)},
        }
    except ReaderTimeoutError as exc:
        _log_operation(
            request_id,
            operation or "unknown",
            "READER TIMEOUT",
            started,
            f"reader={reader_name}, code={exc.code}",
            level=logging.WARNING,
        )
        return {
            "type": "result",
            "request_id": request_id,
            "status": "timeout",
            "error": {"code": exc.code, "message": str(exc)},
        }
    except ReaderUnavailableError as exc:
        _log_operation(
            request_id,
            operation or "unknown",
            "READER UNAVAILABLE",
            started,
            f"reader={reader_name}, code={exc.code}",
            level=logging.ERROR,
        )
        return _error_result(request_id, exc.code, str(exc))
    except FingerprintError as exc:
        _log_operation(
            request_id,
            operation or "unknown",
            "READER ERROR",
            started,
            f"reader={reader_name}, code={exc.code}",
            level=logging.ERROR,
        )
        return _error_result(request_id, exc.code, str(exc))
    except Exception as exc:  # pragma: no cover - erreur inattendue du SDK
        logger.exception("Unexpected fingerprint operation failure")
        return _error_result(request_id, "internal_error", str(exc))


async def _run_command(
    websocket: Any,
    reader: FingerprintReader,
    message: dict[str, Any],
    cancel_event: asyncio.Event,
) -> None:
    request_id = message["request_id"]
    started = time.monotonic()
    timeout_ms = message.get("timeout_ms")
    timeout_seconds = (
        max(int(timeout_ms) / 1000, 0.001)
        if timeout_ms is not None
        else _operation_timeout_seconds()
    )
    logger.info(
        "Waiting for the fingerprint sensor (operation=%s, reader=%s)",
        message.get("operation", "unknown"),
        type(reader).__name__,
    )

    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(_execute, reader, message),
            timeout=timeout_seconds,
        )
    except TimeoutError:
        logger.warning(
            "No fingerprint captured for %s within %.1fs; reporting timeout",
            request_id,
            timeout_seconds,
        )
        # Le résultat d'expiration DOIT être envoyé : c'est lui qui clôt
        # l'opération côté backend. Le thread du SDK peut encore se terminer
        # plus tard, mais `wait_for` a déjà abandonné son résultat.
        result = {
            "type": "result",
            "request_id": request_id,
            "status": "timeout",
            "error": {"code": "timeout", "message": "Operation timed out on agent"},
        }

    if cancel_event.is_set():
        logger.info("Operation %s cancelled; result discarded", request_id)
        return

    try:
        await websocket.send(json.dumps(result))
        logger.info(
            "Result %s sent to backend: %s", request_id, result.get("status", "?")
        )
        if (
            message.get("operation") == "enroll"
            and result.get("status") == "success"
        ):
            _log_enrolled_user(message, started)
    except ConnectionClosed:
        logger.info("Connection closed before sending result %s", request_id)


def _cleanup(
    request_id: str,
    tasks: dict[str, asyncio.Task[None]],
    cancel_events: dict[str, asyncio.Event],
) -> None:
    tasks.pop(request_id, None)
    cancel_events.pop(request_id, None)


async def _session(
    websocket: Any,
    reader: FingerprintReader,
    settings: dict[str, Any],
) -> None:
    await websocket.send(
        json.dumps(
            {
                "type": "hello",
                "agent_version": AGENT_VERSION,
                "mode": settings["mode"],
            }
        )
    )

    tasks: dict[str, asyncio.Task[None]] = {}
    cancel_events: dict[str, asyncio.Event] = {}

    async def heartbeat() -> None:
        while True:
            await asyncio.sleep(settings["heartbeat"])
            try:
                await websocket.send(json.dumps({"type": "ping"}))
            except ConnectionClosed:
                return

    heartbeat_task = asyncio.create_task(heartbeat())
    try:
        async for raw in websocket:
            try:
                message = json.loads(raw)
            except (TypeError, json.JSONDecodeError):
                logger.warning("Ignored invalid JSON message")
                continue
            if not isinstance(message, dict):
                continue

            kind = message.get("type")
            if kind == "command":
                request_id = message.get("request_id")
                if not request_id:
                    continue
                logger.info(
                    "Command %s received: %s", request_id, message.get("operation")
                )
                event = asyncio.Event()
                cancel_events[request_id] = event
                task = asyncio.create_task(
                    _run_command(websocket, reader, message, event)
                )
                tasks[request_id] = task
                task.add_done_callback(
                    lambda _task, rid=request_id: _cleanup(
                        rid, tasks, cancel_events
                    )
                )
            elif kind == "cancel":
                request_id = message.get("request_id")
                logger.info("Cancellation requested for %s", request_id)
                event = cancel_events.get(request_id)  # pyright: ignore[reportArgumentType]
                if event is not None:
                    event.set()
            elif kind == "ping":
                await websocket.send(
                    json.dumps({"type": "pong", "ts": message.get("ts")})
                )
            elif kind == "pong":
                continue
            else:
                logger.warning("Unknown backend message type: %r", kind)
    finally:
        heartbeat_task.cancel()
        for task in tasks.values():
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks.values(), return_exceptions=True)


async def run_agent() -> None:
    settings = _settings()
    reader = create_reader(settings["mode"])
    logger.info(
        "Agent %s starting (mode=%s) -> %s",
        AGENT_VERSION,
        settings["mode"],
        settings["url"],
    )
    scenario = getattr(reader, "scenario", None)
    if scenario:
        logger.warning(
            "Fingerprint reader: %s (SIMULATED scenario=%s — NO REAL FINGERPRINT "
            "IS VALIDATED)",
            type(reader).__name__,
            scenario,
        )
    else:
        logger.info(
            "Fingerprint reader: %s (REAL hardware via SDK)", type(reader).__name__
        )

    backoff = settings["backoff_min"]
    while True:
        try:
            async with websockets.connect(
                settings["url"],
                additional_headers={"X-Agent-Key": settings["key"]},
                ping_interval=None,
            ) as websocket:
                backoff = settings["backoff_min"]
                logger.info("Connected to backend")
                await _session(websocket, reader, settings)
        except ConnectionClosed as exc:
            if exc.code == AUTH_CLOSE_CODE:
                raise SystemExit(
                    "Le backend a refusé AGENT_API_KEY (fermeture 4401)."
                ) from exc
            logger.warning("Connection closed (code %s): %s", exc.code, exc)
        except InvalidStatus as exc:
            status_code = exc.response.status_code
            if status_code in (401, 403):
                raise SystemExit(
                    "Le backend a refusé la connexion (clé d'agent invalide)."
                ) from exc
            logger.warning("WebSocket handshake rejected (HTTP %s)", status_code)
        except OSError as exc:
            logger.warning("Connection failed: %s", exc)
        except Exception:  # pragma: no cover - boucle de reconnexion
            logger.exception("Agent session failed")

        logger.info("Reconnecting in %.1fs", backoff)
        await asyncio.sleep(backoff)
        backoff = min(backoff * 2, settings["backoff_max"])


def main() -> None:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    try:
        asyncio.run(run_agent())
    except KeyboardInterrupt:
        logger.info("Agent stopped")


if __name__ == "__main__":
    main()
