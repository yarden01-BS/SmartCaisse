# SmartCaisse local server (fingerprint agent)

The **local server** is a small Python process that runs on the PC connected to
the fingerprint reader. It is not an HTTP server: it opens a **persistent
WebSocket connection to the remote backend** and waits for biometric commands.

```text
Admin / Cashier UI  ──HTTP REST──▶  FastAPI backend  ──WebSocket──▶  local agent  ──USB──▶  BioMini 2
                                   (statuses, DB)                  (capture / 1:1 match)
```

There is **no backend → agent polling**. The agent is the initiator, so it works
behind NAT/firewalls as long as it can reach the backend URL.

- The backend owns the business statuses (`finger_pending`, `enrolling`,
  `validated`, `failed`, `cancelled`).
- The agent only captures a fingerprint, compares it when asked, and returns a
  correlated result. It never writes to the database and never stores templates.
- `mock` and `real` readers implement the same
  `biometrics.contract.FingerprintReader` interface: the protocol and the
  backend do not change when you switch modes.

> **Real mode is Windows-only.** The Suprema BioMini 2 SDK uses
> `ctypes.windll` and requires **32-bit Python**. Mock mode works on any OS and
> needs no hardware at all.

---

## 1. Quick start (mock mode, no hardware)

### 1.1 Configuration

There is one `.env` for the whole project at the repository root. If you do not
have one yet:

```bash
# From the repository root
cp .env.example .env          # Windows: Copy-Item .env.example .env
```

Check these values in the root `.env`:

```ini
AGENT_API_KEY='dev-local-agent-key'   # must match the backend value
BACKEND_URL=http://localhost:8000
FINGERPRINT_MODE=mock
FINGERPRINT_MOCK_SCENARIO=success
```

`AGENT_API_KEY` is mandatory. If it is empty or wrong, the agent exits with a
clear message (the backend closes the WebSocket with code `4401`).

### 1.2 Install dependencies

```bash
cd server
uv sync
```

`uv` creates `server/.venv` automatically. Use `uv run` for every command below;
do not use `pip install`.

### 1.3 Start the backend first

From `backend/`:

```bash
uv run alembic upgrade head
uv run uvicorn src.main:app --host 127.0.0.1 --port 8000
```

API docs: <http://localhost:8000/docs>

### 1.4 Start the local agent

From `server/`:

```bash
uv run python src/ws_agent.py
```

Expected output:

```text
INFO smartcaisse.agent: Agent 2.0.0 starting (mode=mock) -> ws://localhost:8000/agent/ws
INFO smartcaisse.agent: Fingerprint reader: MockFingerprintReader (SIMULATED scenario=success)
INFO smartcaisse.agent: Connected to backend
```

If the backend is not up yet, the agent retries automatically with exponential
backoff (`1s → 30s`). Press `Ctrl+C` to stop it.

### 1.5 Optional: start the frontend

From `frontend/`:

```bash
pnpm dev
```

UI: <http://localhost:5173>

---

## 2. Repository layout

```text
server/
├── .env                        # (root) shared backend + agent configuration
├── UFScanner.dll               # Suprema scanner SDK (real mode)
├── UFMatcher.dll               # Suprema matcher SDK (real mode)
├── src/
│   ├── ws_agent.py             # ENTRY POINT for the local server
│   ├── biometrics/
│   │   ├── contract.py         # shared FingerprintReader interface + errors
│   │   ├── factory.py          # selects mock or real from FINGERPRINT_MODE
│   │   ├── mock_reader.py      # deterministic reader, no hardware
│   │   └── real_reader.py      # BioMini 2 via references/enroll.py + references/checker.py
│   └── references/             # original Suprema scripts (user WIP preserved)
│       ├── enroll.py           # SDK setup + template extraction
│       ├── checker.py          # 1:1 verification (UFM_Verify)
│       └── test.py             # standalone capture → empreinte_test.bmp
└── tests/
    └── test_biometrics.py      # contract parity, mock scenarios, commands, logs
```

The real reader deliberately reuses the existing `references/enroll.py` and
`references/checker.py` logic; the biometric algorithm is not reimplemented.

---

## 3. Configuration reference

All variables live in the **root `.env`**. The agent loads them with
`python-dotenv`.

| Variable | Description | Default |
|---|---|---|
| `AGENT_API_KEY` | Shared secret sent as `X-Agent-Key`; must match the backend | *(required)* |
| `BACKEND_URL` | Backend base URL, used to derive the WebSocket URL | `http://localhost:8000` |
| `AGENT_WS_URL` | Full WebSocket URL; overrides `BACKEND_URL` derivation | derived: `ws://…/agent/ws` or `wss://…/agent/ws` |
| `FINGERPRINT_MODE` | `mock` or `real` | `mock` |
| `FINGERPRINT_MOCK_SCENARIO` | Simulated behavior (see below) | `success` |
| `FINGERPRINT_MOCK_DELAY_MS` | Artificial capture delay in ms | `0` |
| `AGENT_HEARTBEAT_INTERVAL_SECONDS` | Interval of JSON `ping` messages | `30` |
| `AGENT_RECONNECT_MIN_SECONDS` | Initial reconnect delay | `1` |
| `AGENT_RECONNECT_MAX_SECONDS` | Maximum reconnect delay | `30` |
| `UFSCANNER_DLL` | Scanner SDK path (real mode) | `./UFScanner.dll` |
| `UFMATCHER_DLL` | Matcher SDK path (real mode) | `./UFMatcher.dll` |
| `LOG_LEVEL` | Python logging level (`INFO`, `DEBUG`, …) | `INFO` |

Notes:

- `https://` in `BACKEND_URL` automatically becomes `wss://` (use that in
  production).
- Relative DLL paths are resolved from the **current working directory**, so
  always run the agent from `server/` (or use absolute paths).
- `TEMPLATE_KEY` is used **only by the backend**. The backend decrypts the
  stored template and sends it inside the `verify` command; the agent receives
  it in memory and never persists it.

### Mock scenarios

| Scenario | Enrollment | Verification |
|---|---|---|
| `success` | returns a template | matches |
| `no_match` | returns a template | does **not** match |
| `no_finger` | raises “no finger” | raises “no finger” |
| `timeout` | raises a timeout | raises a timeout |
| `error` | raises a reader error | raises a reader error |

Use `FINGERPRINT_MOCK_DELAY_MS=1500` to see the pending state in the UI.

---

## 4. Switch to real fingerprint detection

### 4.1 Prerequisites

1. Windows PC with the **BioMini 2 reader** and its official driver installed.
2. The SDK DLLs available. This repository already ships
   `server/UFScanner.dll` and `server/UFMatcher.dll` (plus the Suprema support
   DLLs in the same folder).
3. A **32-bit Python** interpreter to load the DLLs. The agent venv already
   uses one; to recreate it from scratch:

   ```bash
   cd server
   uv python install cpython-3.12-windows-x86
   uv sync
   uv run python -c "import struct; print(struct.calcsize('P') * 8)"   # prints 32
   ```

4. Stop the agent if it is running (`Ctrl+C`).

### 4.2 Configure the DLL paths

In the root `.env`:

```ini
UFSCANNER_DLL=./UFScanner.dll
UFMATCHER_DLL=./UFMatcher.dll
```

The defaults already point to the DLLs in `server/`. If you installed the SDK
elsewhere, use absolute paths (forward slashes are safest in `.env`):

```ini
UFSCANNER_DLL=C:/Suprema/SDK/UFScanner.dll
UFMATCHER_DLL=C:/Suprema/SDK/UFMatcher.dll
```

### 4.3 Enable real mode

Change one line in the root `.env`:

```ini
FINGERPRINT_MODE=real
```

No backend code or database migration is needed. The WebSocket command/result
protocol is identical in both modes.

### 4.4 Restart the agent

From `server/`:

```bash
uv run python src/ws_agent.py
```

Confirm the startup lines say **real hardware**, not a simulation:

```text
INFO smartcaisse.agent: Fingerprint reader: RealFingerprintReader (REAL hardware via SDK)
INFO smartcaisse.agent: Connected to backend
```

### 4.5 Re-enroll beneficiaries (important)

Templates captured in mock mode are fake (`smartcaisse-mock-template`). A real
reader cannot match them, so **every beneficiary must be enrolled again with
the real sensor** before verification will succeed.

1. Open <http://localhost:8000/docs> and call `POST /auth/login` with your
   admin account (seeded demo: `admin@smartcaisse.com` / `password123`).
2. Copy the `access_token` and click **Authorize** in Swagger, or send
   `Authorization: Bearer <token>` manually.
3. For each beneficiary, call:

   ```http
   POST /beneficiaries/{id}/start-enrollment
   ```

4. Put a finger on the sensor. The agent log must show:

   ```text
   INFO smartcaisse.agent: <id> [enroll] TEMPLATE CAPTURED (reader=RealFingerprintReader, template=NNN bytes) in 0.XXXs
   INFO smartcaisse.agent: Result <id> sent to backend: success
   ```

5. Confirm with `GET /beneficiaries/{id}` that `finger_status` became
   `validated`.

New beneficiaries created in real mode also need step 3: the admin creation
form currently only creates the record (`finger_pending`); the frontend does
not call the enrollment endpoint yet.

### 4.6 Test a real verification

Create an order and a transaction from the cashier UI (or via the API). The
backend decrypts the beneficiary template and sends it to the agent. Expected
log:

```text
INFO smartcaisse.agent: <id> [verify] FINGERPRINT MATCH (reader=RealFingerprintReader, reference=NNN bytes) in 0.XXXs
INFO smartcaisse.agent: Result <id> sent to backend: success
```

If the finger does not match:

```text
WARNING smartcaisse.agent: <id> [verify] FINGERPRINT NO MATCH (reader=RealFingerprintReader, reference=NNN bytes) in 0.XXXs
```

The backend increments `verification_attempts`; after 3 failed matches the
transaction becomes `cancelled`. A `no_finger`, timeout or SDK error becomes
`failed`.

### 4.7 Optional standalone hardware check

To test the sensor without the backend (writes `empreinte_test.bmp` in the
current folder):

```bash
cd server
uv run python src/references/test.py
```

### 4.8 Switching back to mock

Set `FINGERPRINT_MODE=mock` in the root `.env` and restart the agent. Real
templates stay in the database; the mock reader ignores the reference content,
so verification will simulate a match again.

---

## 5. What the logs mean

Every operation is traced from reception to result:

```text
INFO  smartcaisse.agent: Agent 2.0.0 starting (mode=mock) -> ws://localhost:8000/agent/ws
INFO  smartcaisse.agent: Fingerprint reader: MockFingerprintReader (SIMULATED scenario=success)
INFO  smartcaisse.agent: Connected to backend
INFO  smartcaisse.agent: Command abc-123 received: verify
INFO  smartcaisse.agent: abc-123 [verify] FINGERPRINT MATCH (reader=MockFingerprintReader, reference=25 bytes) in 0.001s
INFO  smartcaisse.agent: Result abc-123 sent to backend: success
```

| Log line | Meaning |
|---|---|
| `SIMULATED scenario=…` | Mock mode: **no real fingerprint was read** |
| `REAL hardware via SDK` | Real Suprema reader class was selected |
| `TEMPLATE CAPTURED` | A template was returned by `capture_template()` |
| `FINGERPRINT MATCH` | `verify()` returned `True` (1:1 comparison succeeded) |
| `FINGERPRINT NO MATCH` | `verify()` returned `False` |
| `NO FINGER` / `READER TIMEOUT` | Capture problem reported by the reader |
| `READER UNAVAILABLE` / `READER ERROR` | SDK/DLL problem (check paths and driver) |
| `Result … sent to backend` | The status the backend will apply |
| `Operation … cancelled; result discarded` | Backend cancelled the request before the result arrived |
| `Reconnecting in …s` | Connection lost; exponential backoff in progress |

Template and reference values are logged as **sizes only**, never as raw bytes.

---

## 6. WebSocket protocol (reference)

### Backend → agent

```json
{"type": "command", "request_id": "...", "operation": "enroll",
 "resource": {"kind": "beneficiary", "id": 5}, "timeout_ms": 120000, "payload": {}}
```

```json
{"type": "command", "request_id": "...", "operation": "verify",
 "resource": {"kind": "transaction", "id": 9}, "timeout_ms": 120000,
 "payload": {"reference_template": "<base64>"}}
```

```json
{"type": "cancel", "request_id": "..."}
{"type": "ping", "ts": 12.5}
```

### Agent → backend

```json
{"type": "hello", "agent_version": "2.0.0", "mode": "mock"}
{"type": "result", "request_id": "...", "status": "success",
 "data": {"template": "<base64>"}}
{"type": "result", "request_id": "...", "status": "no_match"}
{"type": "result", "request_id": "...", "status": "no_finger",
 "error": {"code": "capture_failed", "message": "..."}}
{"type": "pong", "ts": 12.5}
```

Result statuses: `success`, `no_match`, `no_finger`, `timeout`, `error`.
`cancelled` is a backend-side status (the agent discards the late result).
Error codes include `no_reader`, `reader_error`, `capture_failed`, `timeout`,
`invalid_request`, `cancelled`, `internal_error`, `agent_disconnected`.

`request_id` correlates each result with exactly one command. Duplicate,
obsolete and unknown results are ignored by the backend. Only one physical
operation is allowed at a time.

---

## 7. Status lifecycle (backend side)

| Status | Meaning |
|---|---|
| `finger_pending` | No biometric operation started yet |
| `enrolling` | Command sent to the agent; waiting for capture/match |
| `validated` | Enrollment captured a template, or verification matched |
| `failed` | Reader error, timeout, disconnect, no finger, or expired operation |
| `cancelled` | Cancelled by the user, or 3 failed verification attempts |

Useful endpoints while testing:

- `GET /beneficiaries/{id}` — beneficiary status (admin token)
- `GET /transactions/{id}` — transaction status (cashier token)
- `POST /beneficiaries/{id}/start-enrollment` — start enrollment (admin token)
- `POST /beneficiaries/{id}/cancel-enrollment` — cancel enrollment (admin token)

---

## 8. Tests

From `server/`:

```bash
uv run python -m unittest discover -s tests -v
```

The suite checks:

- both readers implement the same contract;
- the factory honors `FINGERPRINT_MODE` and the DLL path variables;
- the original SDK modules are importable from `src/references/`;
- all five mock scenarios;
- command execution (`enroll`, `verify`, invalid commands) and the
  MATCH / NO MATCH / error logs.

---

## 9. Troubleshooting

| Symptom | Check |
|---|---|
| `AGENT_API_KEY est vide` | Fill `AGENT_API_KEY` in the **root** `.env` |
| `fermeture 4401` / invalid key | Backend and agent keys must be identical; restart the agent |
| `Connection refused`, then reconnect loop | Backend not started or wrong `BACKEND_URL` |
| `Fingerprint reader: … SIMULATED …` in real mode | `FINGERPRINT_MODE` is still `mock`, or the root `.env` was edited without restarting |
| `DLL introuvable` | Wrong `UFSCANNER_DLL`/`UFMATCHER_DLL`, or agent not run from `server/` |
| `Aucun lecteur BioMini détecté` | Driver not installed / USB reader unplugged |
| `UFS_Init a échoué` | DLL mismatch, missing support DLLs, or 64-bit Python instead of 32-bit |
| `NO FINGER` repeatedly | Finger placement/sensor issue; try `src/references/test.py` |
| `FINGERPRINT NO MATCH` with real reader | Beneficiary was enrolled in mock mode; re-enroll it (§4.5) |
| Operation stuck in `enrolling` | Backend was restarted mid-operation; the next operation lazily marks stale rows `failed` |

---

## 10. Limitations

- Real mode requires Windows + 32-bit Python + the Suprema driver.
- Only one fingerprint operation can run at a time.
- The backend operation manager is **in memory**: it supports a single backend
  worker. With multiple workers, a shared store (Redis/RabbitMQ) would be
  required — this is not implemented.
- The frontend still shows the old simulated-fingerprint button; wiring the
  one-action validate flow and status polling is a separate task.
- The agent never writes to the database and never persists templates.
