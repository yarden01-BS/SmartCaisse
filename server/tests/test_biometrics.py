"""Tests du lecteur simulé et de l'exécution des commandes de l'agent."""

import asyncio
import base64
import json
import sys
import time
import unittest
from importlib.util import find_spec
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from colorama import Fore, Style

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from biometrics.contract import (  # noqa: E402
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderTimeoutError,
    ReaderUnavailableError,
)
from biometrics.image_features import (  # noqa: E402
    HAUTEUR,
    LARGEUR,
    comparer_signatures,
    extraire_signature,
)
from biometrics.factory import create_reader  # noqa: E402
from biometrics.mock_reader import MockFingerprintReader  # noqa: E402
from biometrics.real_reader import RealFingerprintReader  # noqa: E402
from ws_agent import (  # noqa: E402
    _execute,
    _operation_timeout_seconds,
    _run_command,
    _settings,
)
from test_image_features import ecrire_bmp_grayscale  # noqa: E402


class ContractParityTests(unittest.TestCase):
    def test_both_readers_implement_the_contract(self) -> None:
        for reader in (MockFingerprintReader(), RealFingerprintReader()):
            self.assertIsInstance(reader, FingerprintReader)
            self.assertTrue(callable(reader.capture_template))
            self.assertTrue(callable(reader.verify))

    def test_factory_selects_mode(self) -> None:
        self.assertIsInstance(create_reader("mock"), MockFingerprintReader)
        self.assertIsInstance(create_reader("real"), RealFingerprintReader)
        with self.assertRaises(ValueError):
            create_reader("unknown")

    def test_sdk_scripts_are_importable_from_references_package(self) -> None:
        self.assertIsNotNone(find_spec("references.enroll"))
        self.assertIsNotNone(find_spec("references.checker"))

    def test_agent_uses_real_reader_by_default(self) -> None:
        with patch.dict("os.environ", {"AGENT_API_KEY": "test-key"}, clear=True):
            self.assertEqual(_settings()["mode"], "real")

    def test_agent_defaults_to_a_forty_five_second_deadline(self) -> None:
        with patch.dict("os.environ", {}, clear=True):
            self.assertEqual(_operation_timeout_seconds(), 45.0)

    def test_factory_uses_configured_dll_paths(self) -> None:
        with patch.dict(
            "os.environ",
            {
                "UFSCANNER_DLL": r"C:\sdk\UFScanner.dll",
                "UFMATCHER_DLL": r"C:\sdk\UFMatcher.dll",
            },
        ):
            reader = create_reader("real")
        self.assertIsInstance(reader, RealFingerprintReader)
        self.assertEqual(reader.scanner_dll, r"C:\sdk\UFScanner.dll")
        self.assertEqual(reader.matcher_dll, r"C:\sdk\UFMatcher.dll")


class MockScenarioTests(unittest.TestCase):
    def test_success(self) -> None:
        reader = MockFingerprintReader("success")
        self.assertTrue(reader.capture_template())
        self.assertTrue(reader.verify(b"reference"))

    def test_no_match(self) -> None:
        reader = MockFingerprintReader("no_match")
        self.assertFalse(reader.verify(b"reference"))

    def test_no_finger(self) -> None:
        reader = MockFingerprintReader("no_finger")
        with self.assertRaises(NoFingerError):
            reader.capture_template()

    def test_timeout(self) -> None:
        reader = MockFingerprintReader("timeout")
        with self.assertRaises(ReaderTimeoutError):
            reader.capture_template()

    def test_error(self) -> None:
        reader = MockFingerprintReader("error")
        with self.assertRaises(FingerprintError):
            reader.capture_template()


class ExecuteCommandTests(unittest.TestCase):
    def test_enroll_success(self) -> None:
        result = _execute(
            MockFingerprintReader("success"),
            {"request_id": "r1", "operation": "enroll"},
        )
        self.assertEqual(result["status"], "success")
        self.assertTrue(base64.b64decode(result["data"]["template"]))

    def test_verify_success(self) -> None:
        result = _execute(
            MockFingerprintReader("success"),
            {
                "request_id": "r2",
                "operation": "verify",
                "payload": {
                    "reference_template": base64.b64encode(b"ref").decode("ascii")
                },
            },
        )
        self.assertEqual(result["status"], "success")

    def test_verify_no_match(self) -> None:
        result = _execute(
            MockFingerprintReader("no_match"),
            {
                "request_id": "r3",
                "operation": "verify",
                "payload": {
                    "reference_template": base64.b64encode(b"ref").decode("ascii")
                },
            },
        )
        self.assertEqual(result["status"], "no_match")

    def test_verify_match_is_logged(self) -> None:
        with self.assertLogs("smartcaisse.agent", level="INFO") as logs:
            _execute(
                MockFingerprintReader("success"),
                {
                    "request_id": "r8",
                    "operation": "verify",
                    "payload": {
                        "reference_template": base64.b64encode(b"ref").decode("ascii")
                    },
                },
            )
        self.assertTrue(any("FINGERPRINT MATCH" in line for line in logs.output))
        self.assertTrue(any("MockFingerprintReader" in line for line in logs.output))

    def test_verify_no_match_is_logged(self) -> None:
        with self.assertLogs("smartcaisse.agent", level="WARNING") as logs:
            _execute(
                MockFingerprintReader("no_match"),
                {
                    "request_id": "r9",
                    "operation": "verify",
                    "payload": {
                        "reference_template": base64.b64encode(b"ref").decode("ascii")
                    },
                },
            )
        self.assertTrue(any("FINGERPRINT NO MATCH" in line for line in logs.output))

    def test_verify_missing_reference(self) -> None:
        result = _execute(
            MockFingerprintReader("success"),
            {"request_id": "r4", "operation": "verify"},
        )
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"]["code"], "invalid_request")

    def test_unknown_operation(self) -> None:
        result = _execute(
            MockFingerprintReader("success"),
            {"request_id": "r5", "operation": "delete"},
        )
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"]["code"], "invalid_request")

    def test_no_finger_is_reported(self) -> None:
        result = _execute(
            MockFingerprintReader("no_finger"),
            {"request_id": "r6", "operation": "enroll"},
        )
        self.assertEqual(result["status"], "no_finger")
        self.assertEqual(result["error"]["code"], "capture_failed")

    def test_reader_error_is_reported(self) -> None:
        result = _execute(
            MockFingerprintReader("error"),
            {"request_id": "r7", "operation": "enroll"},
        )
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"]["code"], "reader_error")


class FakeWebSocket:
    """Double minimal du WebSocket côté agent."""

    def __init__(self) -> None:
        self.sent: list[dict[str, object]] = []

    async def send(self, payload: str) -> None:
        self.sent.append(json.loads(payload))


class RunCommandTests(unittest.IsolatedAsyncioTestCase):
    async def test_deadline_sends_a_timeout_result(self) -> None:
        websocket = FakeWebSocket()

        def slow_capture(*_args: object) -> dict[str, object]:
            time.sleep(0.05)
            return {"type": "result", "status": "success"}

        with patch("ws_agent._execute", side_effect=slow_capture):
            await _run_command(
                websocket,
                SimpleNamespace(),
                {"request_id": "r-timeout", "operation": "enroll", "timeout_ms": 10},
                asyncio.Event(),
            )

        self.assertEqual(len(websocket.sent), 1)
        self.assertEqual(websocket.sent[0]["status"], "timeout")
        self.assertEqual(websocket.sent[0]["error"]["code"], "timeout")

    async def test_cancelled_operation_discards_its_result(self) -> None:
        websocket = FakeWebSocket()
        cancel_event = asyncio.Event()
        cancel_event.set()

        with patch(
            "ws_agent._execute",
            return_value={"type": "result", "status": "success"},
        ):
            await _run_command(
                websocket,
                SimpleNamespace(),
                {"request_id": "r-cancel", "operation": "enroll", "timeout_ms": 1000},
                cancel_event,
            )

        self.assertEqual(websocket.sent, [])

    async def test_enrolled_user_is_logged_in_color(self) -> None:
        websocket = FakeWebSocket()
        message = {
            "request_id": "r-enrolled",
            "operation": "enroll",
            "resource": {"kind": "beneficiary", "id": 9},
            "payload": {"first_name": "Jane", "last_name": "Doe"},
            "timeout_ms": 1000,
        }
        result = {
            "type": "result",
            "request_id": "r-enrolled",
            "status": "success",
            "data": {"template": "eA=="},
        }
        with (
            patch("ws_agent._execute", return_value=result),
            self.assertLogs("smartcaisse.agent", level="INFO") as logs,
        ):
            await _run_command(
                websocket, SimpleNamespace(), message, asyncio.Event()
            )

        sortie = "\n".join(logs.output)
        self.assertIn("ENROLLMENT CONFIRMED", sortie)
        self.assertIn("Jane Doe (#9)", sortie)
        self.assertIn(Fore.GREEN, sortie)
        self.assertIn(Style.BRIGHT, sortie)
        self.assertEqual(websocket.sent[0]["status"], "success")

    async def test_enrolled_user_falls_back_to_id(self) -> None:
        websocket = FakeWebSocket()
        message = {
            "request_id": "r-enrolled-2",
            "operation": "enroll",
            "resource": {"kind": "beneficiary", "id": 12},
            "timeout_ms": 1000,
        }
        with (
            patch(
                "ws_agent._execute",
                return_value={"type": "result", "status": "success"},
            ),
            self.assertLogs("smartcaisse.agent", level="INFO") as logs,
        ):
            await _run_command(
                websocket, SimpleNamespace(), message, asyncio.Event()
            )

        self.assertTrue(any("#12" in line for line in logs.output))


LARGEUR_CAPTURE = 24
HAUTEUR_CAPTURE = 32
PIXELS_CAPTURE = [
    (x * 7 + y * 11) % 256
    for y in range(HAUTEUR_CAPTURE)
    for x in range(LARGEUR_CAPTURE)
]
PIXELS_AUTRES = [
    (x * 19 + y * 5 + 100) % 256
    for y in range(HAUTEUR_CAPTURE)
    for x in range(LARGEUR_CAPTURE)
]


def signature_pour(pixels: list[int]) -> bytes:
    """Produit une signature réelle à partir d'une image BMP 8 bits."""
    import tempfile

    with tempfile.TemporaryDirectory() as dossier:
        chemin = Path(dossier) / "capture.bmp"
        ecrire_bmp_grayscale(chemin, pixels, LARGEUR_CAPTURE, HAUTEUR_CAPTURE)
        return extraire_signature(chemin)


class FakeScanner:
    """Double du SDK scanner, sans DLL ni matériel."""

    def __init__(
        self,
        init_code: int = 0,
        count: int = 1,
        save_code: int = 0,
        pixels: list[int] | None = None,
    ) -> None:
        self.init_code = init_code
        self.count = count
        self.save_code = save_code
        self.pixels = pixels if pixels is not None else PIXELS_CAPTURE
        self.calls: list[str] = []

    def UFS_Init(self) -> int:
        self.calls.append("UFS_Init")
        return self.init_code

    def UFS_Update(self) -> int:
        self.calls.append("UFS_Update")
        return 0

    def UFS_GetScannerNumber(self, out: object) -> int:
        self.calls.append("UFS_GetScannerNumber")
        out._obj.value = self.count  # type: ignore[attr-defined]
        return 0

    def UFS_GetScannerHandle(self, index: int, out: object) -> int:
        self.calls.append("UFS_GetScannerHandle")
        out._obj.value = 1  # type: ignore[attr-defined]
        return 0

    def UFS_SaveCaptureImageBufferToBMP(self, handle: object, chemin: bytes) -> int:
        self.calls.append("UFS_SaveCaptureImageBufferToBMP")
        if self.save_code != 0:
            return self.save_code
        ecrire_bmp_grayscale(
            Path(chemin.decode("utf-8")),
            self.pixels,
            LARGEUR_CAPTURE,
            HAUTEUR_CAPTURE,
        )
        return 0

    def UFS_Uninit(self) -> int:
        self.calls.append("UFS_Uninit")
        return 0


class FakeMatcher:
    """Double du SDK matcher, avec une réponse 1:1 contrôlable."""

    def __init__(self, match_value: int = 1, verify_code: int = 0) -> None:
        self.match_value = match_value
        self.verify_code = verify_code
        self.calls: list[str] = []

    def UFM_Create(self, out: object) -> int:
        self.calls.append("UFM_Create")
        out._obj.value = 1  # type: ignore[attr-defined]
        return 0

    def UFM_Verify(
        self,
        handle: object,
        live: object,
        live_size: int,
        reference: object,
        reference_size: int,
        result: object,
    ) -> int:
        self.calls.append("UFM_Verify")
        if self.verify_code == 0:
            result._obj.value = self.match_value  # type: ignore[attr-defined]
        return self.verify_code

    def UFM_Delete(self, handle: object) -> int:
        self.calls.append("UFM_Delete")
        return 0


def references_modules(
    scanner: FakeScanner,
    matcher: FakeMatcher,
    *,
    capture_ok: bool = True,
    template: str | None = None,
) -> dict[str, object]:
    checker = SimpleNamespace(
        charger_sdk=lambda scanner_path, matcher_path: (scanner, matcher),
        afficher_erreur=lambda sdk, fn, step, code: None,
        charger_template_depuis_bdd=lambda repo, user_id: (b"reference", 8),
        capturer_avec_reessai=lambda sdk, handle: capture_ok,
        MAX_TEMPLATE_SIZE=1024,
    )
    def capturer(sdk: FakeScanner, handle: object) -> None:
        if not capture_ok:
            raise RuntimeError("capture failed after 20 tentatives")
        sdk.calls.append("capturer_avec_reessai")

    enroll = SimpleNamespace(
        charger_sdk=lambda path: scanner,
        capturer_avec_reessai=capturer,
        extraire_template_token=lambda sdk, handle, fichier_bmp=None: template
        or base64.b64encode(b"real-template").decode("ascii"),
    )
    package = SimpleNamespace(checker=checker, enroll=enroll)
    return {
        "references": package,
        "references.checker": checker,
        "references.enroll": enroll,
    }


class RealReaderTests(unittest.TestCase):
    """Le lecteur réel ne valide que sur une image réellement capturée."""

    def test_verify_success_requires_matching_image_signature(self) -> None:
        reference = signature_pour(PIXELS_CAPTURE)
        scanner, matcher = FakeScanner(), FakeMatcher()
        with patch.dict(sys.modules, references_modules(scanner, matcher)):
            self.assertTrue(RealFingerprintReader().verify(reference))
        self.assertIn("UFS_SaveCaptureImageBufferToBMP", scanner.calls)
        self.assertIn("UFS_Uninit", scanner.calls)

    def test_verify_mismatch_returns_false(self) -> None:
        reference = signature_pour(PIXELS_AUTRES)
        scanner, matcher = FakeScanner(), FakeMatcher()
        with patch.dict(sys.modules, references_modules(scanner, matcher)):
            self.assertFalse(RealFingerprintReader().verify(reference))

    def test_capture_failure_is_not_reported_as_no_match(self) -> None:
        scanner, matcher = FakeScanner(), FakeMatcher()
        modules = references_modules(scanner, matcher, capture_ok=False)
        with patch.dict(sys.modules, modules):
            with self.assertRaises(NoFingerError):
                RealFingerprintReader().verify(b"reference")

    def test_image_extraction_error_is_not_reported_as_no_match(self) -> None:
        scanner, matcher = FakeScanner(save_code=-2), FakeMatcher()
        with patch.dict(sys.modules, references_modules(scanner, matcher)):
            with self.assertRaises(FingerprintError):
                RealFingerprintReader().verify(b"reference")

    def test_missing_reader_is_reported_as_unavailable(self) -> None:
        scanner, matcher = FakeScanner(init_code=-1), FakeMatcher()
        with patch.dict(sys.modules, references_modules(scanner, matcher)):
            with self.assertRaises(ReaderUnavailableError):
                RealFingerprintReader().verify(b"reference")

    def test_enroll_uses_reference_sdk_sequence(self) -> None:
        scanner, matcher = FakeScanner(), FakeMatcher()
        with patch.dict(sys.modules, references_modules(scanner, matcher)):
            template = RealFingerprintReader().capture_template()
        self.assertEqual(len(template), LARGEUR * HAUTEUR)
        self.assertTrue(comparer_signatures(template, template))
        for step in (
            "UFS_Init",
            "UFS_Update",
            "UFS_GetScannerNumber",
            "UFS_GetScannerHandle",
            "UFS_SaveCaptureImageBufferToBMP",
            "UFS_Uninit",
        ):
            self.assertIn(step, scanner.calls)


if __name__ == "__main__":
    unittest.main()
