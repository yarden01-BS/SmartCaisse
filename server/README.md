# Serveur local SmartCaisse (agent d'empreintes digitales)

Le **serveur local** est un petit processus Python qui s'exécute sur le PC
connecté au lecteur d'empreintes digitales. Ce n'est pas un serveur HTTP : il
ouvre une **connexion WebSocket persistante vers le backend distant** et attend
des commandes biométriques.

```text
UI Admin / Caissier  ──HTTP REST──▶  Backend FastAPI  ──WebSocket──▶  agent local  ──USB──▶  BioMini 2
                                    (statuts, BDD)                  (capture / correspondance 1:1)
```

Il n'y a **aucun polling backend → agent**. L'agent est l'initiateur, il
fonctionne donc derrière un NAT/pare-feu tant qu'il peut atteindre l'URL du
backend.

- Le backend est responsable des statuts métier (`finger_pending`, `enrolling`,
  `validated`, `failed`, `cancelled`).
- L'agent capture uniquement une empreinte, la compare lorsqu'on le lui
  demande, puis renvoie un résultat corrélé. Il n'écrit jamais dans la base de
  données et ne stocke jamais les gabarits.
- Les lecteurs `mock` et `real` implémentent la même interface
  `biometrics.contract.FingerprintReader` : le protocole et le backend ne
  changent pas lorsque vous changez de mode.

> **Le mode réel est réservé à Windows.** Le SDK Suprema BioMini 2 utilise
> `ctypes.windll` et nécessite **Python 32 bits**. Le mode mock fonctionne sur
> tous les OS et ne nécessite aucun matériel.

---

## 1. Démarrage rapide (mode mock, tests sans matériel uniquement)

> **Le mode `mock` ne lit aucun capteur.** Il ne doit jamais être utilisé pour
> valider de vraies transactions ou de vrais bénéficiaires. Pour la caisse,
> laissez `FINGERPRINT_MODE=real` (défaut).

### 1.1 Configuration

Il y a un seul `.env` pour tout le projet à la racine du dépôt. Si vous n'en
avez pas encore :

```bash
# Depuis la racine du dépôt
cp .env.example .env          # Windows : Copy-Item .env.example .env
```

Vérifiez ces valeurs dans le `.env` racine :

```ini
AGENT_API_KEY='dev-local-agent-key'   # doit correspondre à la valeur du backend
BACKEND_URL=http://localhost:8000
FINGERPRINT_MODE=mock
FINGERPRINT_MOCK_SCENARIO=success
```

`AGENT_API_KEY` est obligatoire. S'il est vide ou incorrect, l'agent se ferme
avec un message explicite (le backend ferme le WebSocket avec le code `4401`).

### 1.2 Installer les dépendances

```bash
cd server
uv sync
```

`uv` crée automatiquement `server/.venv`. Utilisez `uv run` pour toutes les
commandes ci-dessous ; n'utilisez pas `pip install`.

### 1.3 Démarrer le backend en premier

Depuis `backend/` :

```bash
uv run alembic upgrade head
uv run uvicorn src.main:app --host 127.0.0.1 --port 8000
```

Documentation API : <http://localhost:8000/docs>

### 1.4 Démarrer l'agent local

Depuis `server/` :

```bash
uv run python src/ws_agent.py
```

Sortie attendue :

```text
INFO smartcaisse.agent: Agent 2.0.0 starting (mode=mock) -> ws://localhost:8000/agent/ws
INFO smartcaisse.agent: Fingerprint reader: MockFingerprintReader (SIMULATED scenario=success)
INFO smartcaisse.agent: Connected to backend
```

Si le backend n'est pas encore démarré, l'agent réessaie automatiquement avec un
backoff exponentiel (`1s → 30s`). Appuyez sur `Ctrl+C` pour l'arrêter.

### 1.5 Optionnel : démarrer le frontend

Depuis `frontend/` :

```bash
pnpm dev
```

Interface : <http://localhost:5173>

---

## 2. Structure du dépôt

```text
server/
├── .env                        # (racine) configuration partagée backend + agent
├── UFScanner.dll               # SDK scanner Suprema (mode réel)
├── UFMatcher.dll               # SDK matcher Suprema (mode réel)
├── src/
│   ├── ws_agent.py             # POINT D'ENTRÉE du serveur local
│   ├── biometrics/
│   │   ├── contract.py         # interface FingerprintReader partagée + erreurs
│   │   ├── factory.py          # sélectionne mock ou real selon FINGERPRINT_MODE
│   │   ├── mock_reader.py      # lecteur déterministe, sans matériel
│   │   └── real_reader.py      # BioMini 2 via references/enroll.py + references/checker.py
│   └── references/             # scripts Suprema originaux (travail en cours préservé)
│       ├── enroll.py           # configuration SDK + extraction de gabarit
│       ├── checker.py          # vérification 1:1 (UFM_Verify)
│       └── test.py             # capture autonome → empreinte_test.bmp
└── tests/
    └── test_biometrics.py      # parité du contrat, scénarios mock, commandes, logs
```

Le lecteur réel réutilise volontairement la logique existante de
`references/enroll.py` et `references/checker.py` ; l'algorithme biométrique
n'est pas réimplémenté.

---

## 3. Référence de configuration

Toutes les variables se trouvent dans le **`.env` racine**. L'agent les charge
avec `python-dotenv`.

| Variable | Description | Valeur par défaut |
|---|---|---|
| `AGENT_API_KEY` | Secret partagé envoyé comme `X-Agent-Key` ; doit correspondre au backend | *(obligatoire)* |
| `BACKEND_URL` | URL de base du backend, utilisée pour déduire l'URL WebSocket | `http://localhost:8000` |
| `AGENT_WS_URL` | URL WebSocket complète ; remplace la déduction depuis `BACKEND_URL` | déduite : `ws://…/agent/ws` ou `wss://…/agent/ws` |
| `FINGERPRINT_MODE` | `real` (capteur) ou `mock` (tests uniquement) | `real` |
| `FINGERPRINT_MOCK_SCENARIO` | Comportement simulé (voir ci-dessous) | `success` |
| `FINGERPRINT_MOCK_DELAY_MS` | Délai de capture artificiel en ms | `0` |
| `AGENT_HEARTBEAT_INTERVAL_SECONDS` | Intervalle des messages JSON `ping` | `30` |
| `AGENT_RECONNECT_MIN_SECONDS` | Délai initial de reconnexion | `1` |
| `AGENT_RECONNECT_MAX_SECONDS` | Délai maximal de reconnexion | `30` |
| `UFSCANNER_DLL` | Chemin du SDK scanner (mode réel) | `./UFScanner.dll` |
| `UFMATCHER_DLL` | Chemin du SDK matcher (mode réel) | `./UFMatcher.dll` |
| `LOG_LEVEL` | Niveau de log Python (`INFO`, `DEBUG`, …) | `INFO` |

Notes :

- `https://` dans `BACKEND_URL` devient automatiquement `wss://` (à utiliser en
  production).
- Les chemins relatifs des DLL sont résolus depuis le **répertoire de travail
  courant**, donc lancez toujours l'agent depuis `server/` (ou utilisez des
  chemins absolus).
- `TEMPLATE_KEY` est utilisé **uniquement par le backend**. Le backend déchiffre
  le gabarit stocké et l'envoie dans la commande `verify` ; l'agent le reçoit en
  mémoire et ne le persiste jamais.

### Scénarios mock

| Scénario | Enrôlement | Vérification |
|---|---|---|
| `success` | renvoie un gabarit | correspond |
| `no_match` | renvoie un gabarit | ne correspond **pas** |
| `no_finger` | lève une erreur « pas de doigt » | lève une erreur « pas de doigt » |
| `timeout` | lève un délai dépassé | lève un délai dépassé |
| `error` | lève une erreur de lecteur | lève une erreur de lecteur |

Utilisez `FINGERPRINT_MOCK_DELAY_MS=1500` pour voir l'état d'attente dans
l'interface.

---

## 4. Passer à la détection réelle d'empreintes

### 4.1 Prérequis

1. Un PC Windows avec le **lecteur BioMini 2** et son pilote officiel installé.
2. Les DLL du SDK disponibles. Ce dépôt fournit déjà `server/UFScanner.dll` et
   `server/UFMatcher.dll` (ainsi que les DLL de support Suprema dans le même
   dossier).
3. Un interpréteur **Python 32 bits** pour charger les DLL. Le venv de l'agent
   en utilise déjà un ; pour le recréer depuis zéro :

   ```bash
   cd server
   uv python install cpython-3.12-windows-x86
   uv sync
   uv run python -c "import struct; print(struct.calcsize('P') * 8)"   # affiche 32
   ```

4. Arrêtez l'agent s'il est en cours d'exécution (`Ctrl+C`).

### 4.2 Configurer les chemins des DLL

Dans le `.env` racine :

```ini
UFSCANNER_DLL=./UFScanner.dll
UFMATCHER_DLL=./UFMatcher.dll
```

Les valeurs par défaut pointent déjà vers les DLL dans `server/`. Si vous avez
installé le SDK ailleurs, utilisez des chemins absolus (les slashs `/` sont les
plus sûrs dans un `.env`) :

```ini
UFSCANNER_DLL=C:/Suprema/SDK/UFScanner.dll
UFMATCHER_DLL=C:/Suprema/SDK/UFMatcher.dll
```

### 4.3 Activer le mode réel

Modifiez une seule ligne dans le `.env` racine :

```ini
FINGERPRINT_MODE=real
```

Aucun changement de code backend ni migration de base de données n'est
nécessaire. Le protocole de commandes/résultats WebSocket est identique dans les
deux modes.

### 4.4 Redémarrer l'agent

Depuis `server/` :

```bash
uv run python src/ws_agent.py
```

Vérifiez que les lignes de démarrage indiquent **du matériel réel**, pas une
simulation :

```text
INFO smartcaisse.agent: Fingerprint reader: RealFingerprintReader (REAL hardware via SDK)
INFO smartcaisse.agent: Connected to backend
```

### 4.5 Réenrôler les bénéficiaires (important)

Les gabarits capturés en mode mock sont factices
(`smartcaisse-mock-template`). Un lecteur réel ne peut pas les faire
correspondre, donc **chaque bénéficiaire doit être enrôlé à nouveau avec le
capteur réel** avant que la vérification ne réussisse.

1. Ouvrez <http://localhost:8000/docs> et appelez `POST /auth/login` avec votre
   compte administrateur (démo seedée : `admin@smartcaisse.com` /
   `password123`).
2. Copiez le `access_token` et cliquez sur **Authorize** dans Swagger, ou
   envoyez `Authorization: Bearer <token>` manuellement.
3. Pour chaque bénéficiaire, appelez :

   ```http
   POST /beneficiaries/{id}/start-enrollment
   ```

4. Placez un doigt sur le capteur. Le log de l'agent doit afficher :

   ```text
   INFO smartcaisse.agent: <id> [enroll] TEMPLATE CAPTURED (reader=RealFingerprintReader, template=NNN bytes) in 0.XXXs
   INFO smartcaisse.agent: Result <id> sent to backend: success
   INFO smartcaisse.agent:
   ============================================================
     ENROLLMENT CONFIRMED: Jane Doe (#9)
     Backend validated the fingerprint template (0.412s).
   ============================================================
   ```

   Ce dernier bloc est affiché en vert dans la console grâce à `colorama`,
   avec le nom du bénéficiaire envoyé par le backend (ou `#id` si le nom est
   absent). Sans réussite confirmée, aucun bloc vert n'apparaît.

5. Vérifiez avec `GET /beneficiaries/{id}` que `finger_status` est passé à
   `validated`.

Les nouveaux bénéficiaires créés en mode réel restent `finger_pending` et
apparaissent dans la section admin « Bénéficiaires en attente ». Le bouton
« Enrôler l’empreinte » (ou « Réessayer l’enrôlement » après un échec) lance
l'étape 3 sans ressaisir leurs informations. Sans réponse du capteur dans les
45 secondes, le backend marque l'enrôlement `failed` ; aucun gabarit n'est
enregistré et le bénéficiaire n'apparaît pas chez le caissier.

### 4.6 Tester une vérification réelle

Créez une commande et une transaction depuis l'interface caissier (ou via
l'API). Le backend déchiffre le gabarit du bénéficiaire et l'envoie à l'agent.
Log attendu :

```text
INFO smartcaisse.agent: <id> [verify] FINGERPRINT MATCH (reader=RealFingerprintReader, reference=NNN bytes) in 0.XXXs
INFO smartcaisse.agent: Result <id> sent to backend: success
```

Si le doigt ne correspond pas :

```text
WARNING smartcaisse.agent: <id> [verify] FINGERPRINT NO MATCH (reader=RealFingerprintReader, reference=NNN bytes) in 0.XXXs
```

Le backend incrémente `verification_attempts` ; après 3 correspondances
échouées, la transaction devient `cancelled`. Un `no_finger`, un timeout ou une
erreur SDK devient `failed`.

### 4.7 Vérification matérielle autonome optionnelle

Pour tester le capteur sans le backend (écrit `empreinte_test.bmp` dans le
dossier courant) :

```bash
cd server
uv run python src/references/test.py
```

### 4.8 Revenir au mode mock

Mettez `FINGERPRINT_MODE=mock` dans le `.env` racine et redémarrez l'agent. Les
gabarits réels restent en base de données ; le lecteur mock ignore le contenu de
la référence, donc la vérification simulera à nouveau une correspondance.
**Ne gardez pas ce mode pour la caisse** : les validations ne reposeraient sur
aucune lecture physique. Les enrôlements créés en mode mock doivent être
refaits en mode réel (§4.5).

---

## 5. Signification des logs

Chaque opération est tracée de la réception au résultat :

```text
INFO  smartcaisse.agent: Agent 2.0.0 starting (mode=mock) -> ws://localhost:8000/agent/ws
INFO  smartcaisse.agent: Fingerprint reader: MockFingerprintReader (SIMULATED scenario=success)
INFO  smartcaisse.agent: Connected to backend
INFO  smartcaisse.agent: Command abc-123 received: verify
INFO  smartcaisse.agent: abc-123 [verify] FINGERPRINT MATCH (reader=MockFingerprintReader, reference=25 bytes) in 0.001s
INFO  smartcaisse.agent: Result abc-123 sent to backend: success
```

| Ligne de log | Signification |
|---|---|
| `SIMULATED scenario=…` | Mode mock : **aucune empreinte réelle n'a été lue** |
| `REAL hardware via SDK` | La classe du lecteur Suprema réel a été sélectionnée |
| `TEMPLATE CAPTURED` | Un gabarit a été renvoyé par `capture_template()` |
| `FINGERPRINT MATCH` | `verify()` a renvoyé `True` (comparaison 1:1 réussie) |
| `FINGERPRINT NO MATCH` | `verify()` a renvoyé `False` |
| `NO FINGER` / `READER TIMEOUT` | Problème de capture signalé par le lecteur |
| `READER UNAVAILABLE` / `READER ERROR` | Problème SDK/DLL (vérifiez les chemins et le pilote) |
| `Result … sent to backend` | Le statut que le backend appliquera |
| `Operation … cancelled; result discarded` | Le backend a annulé la demande avant l'arrivée du résultat |
| `Reconnecting in …s` | Connexion perdue ; backoff exponentiel en cours |

Les valeurs des gabarits et références sont journalisées comme **tailles
uniquement**, jamais comme octets bruts.

---

## 6. Protocole WebSocket (référence)

### Backend → agent

```json
{"type": "command", "request_id": "...", "operation": "enroll",
 "resource": {"kind": "beneficiary", "id": 5}, "timeout_ms": 15000, "payload": {}}
```

```json
{"type": "command", "request_id": "...", "operation": "verify",
 "resource": {"kind": "transaction", "id": 9}, "timeout_ms": 15000,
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

Statuts de résultat : `success`, `no_match`, `no_finger`, `timeout`, `error`.
`cancelled` est un statut côté backend (l'agent ignore le résultat tardif).
Les codes d'erreur incluent `no_reader`, `reader_error`, `capture_failed`,
`timeout`, `invalid_request`, `cancelled`, `internal_error`,
`agent_disconnected`.

`request_id` corrèle chaque résultat à exactement une commande. Les résultats
dupliqués, obsolètes et inconnus sont ignorés par le backend. Une seule
opération physique est autorisée à la fois.

---

## 7. Cycle de vie des statuts (côté backend)

| Statut | Signification |
|---|---|
| `finger_pending` | Aucune opération biométrique démarrée |
| `enrolling` | Commande envoyée à l'agent ; en attente de capture/correspondance |
| `validated` | L'enrôlement a capturé un gabarit, ou la vérification a correspondu |
| `failed` | Erreur lecteur, timeout, déconnexion, pas de doigt, ou opération expirée |
| `cancelled` | Annulée par l'utilisateur, ou 3 tentatives de vérification échouées |

Endpoints utiles pendant les tests :

- `GET /beneficiaries/{id}` — statut du bénéficiaire (jeton admin)
- `GET /transactions/{id}` — statut de la transaction (jeton caissier)
- `POST /beneficiaries/{id}/start-enrollment` — démarrer l'enrôlement (jeton admin)
- `POST /beneficiaries/{id}/cancel-enrollment` — annuler l'enrôlement (jeton admin)

---

## 8. Tests

Depuis `server/` :

```bash
uv run python -m unittest discover -s tests -v
```

La suite vérifie :

- les deux lecteurs implémentent le même contrat ;
- la factory respecte `FINGERPRINT_MODE` et les variables de chemin des DLL ;
- les modules SDK originaux sont importables depuis `src/references/` ;
- les cinq scénarios mock ;
- l'exécution des commandes (`enroll`, `verify`, commandes invalides) et les logs
  MATCH / NO MATCH / erreur.

---

## 9. Dépannage

| Symptôme | Vérification |
|---|---|
| `AGENT_API_KEY est vide` | Remplissez `AGENT_API_KEY` dans le `.env` **racine** |
| `fermeture 4401` / clé invalide | Les clés backend et agent doivent être identiques ; redémarrez l'agent |
| `Connection refused`, puis boucle de reconnexion | Backend non démarré ou mauvais `BACKEND_URL` |
| `Fingerprint reader: … SIMULATED …` en mode réel | `FINGERPRINT_MODE` est toujours `mock`, ou le `.env` racine a été modifié sans redémarrage |
| `DLL introuvable` | Mauvais `UFSCANNER_DLL`/`UFMATCHER_DLL`, ou agent non lancé depuis `server/` |
| `Aucun lecteur BioMini détecté` | Pilote non installé / lecteur USB débranché |
| `UFS_Init a échoué` | DLL incompatible, DLL de support manquantes, ou Python 64 bits au lieu de 32 bits |
| `NO FINGER` répété | Problème de positionnement du doigt/capteur ; essayez `src/references/test.py` |
| `FINGERPRINT NO MATCH` avec un lecteur réel | Le bénéficiaire a été enrôlé en mode mock ; réenrôlez-le (§4.5) |
| Opération bloquée en `enrolling` | Le backend a redémarré pendant l'opération ; la prochaine opération marque paresseusement les lignes obsolètes `failed`. Vérifiez aussi que l'agent envoie bien le résultat `timeout` après 45 s |

---

## 10. Limitations

- Le mode réel nécessite Windows + Python 32 bits + le pilote Suprema.
- Une seule opération d'empreinte peut s'exécuter à la fois.
- Le gestionnaire d'opérations backend est **en mémoire** : il supporte un seul
  worker backend. Avec plusieurs workers, un store partagé (Redis/RabbitMQ)
  serait nécessaire — ce n'est pas implémenté.
- Le frontend attend explicitement le statut renvoyé par le backend
  (`enrolling` → `validated` / `failed` / `cancelled`) ; il n'existe plus de
  validation simulée par minuteur.
- L'agent n'écrit jamais dans la base de données et ne persiste jamais les
  gabarits.