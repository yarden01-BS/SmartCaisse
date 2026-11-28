"""Tests du lecteur simulé et de l'exécution des commandes de l'agent."""

import base64
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from biometrics.contract import (  # noqa: E402
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderTimeoutError,
)
from biometrics.factory import create_reader  # noqa: E402
from biometrics.mock_reader import MockFingerprintReader  # noqa: E402
from biometrics.real_reader import RealFingerprintReader  # noqa: E402
from ws_agent import _execute  # noqa: E402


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


if __name__ == "__main__":
    unittest.main()
