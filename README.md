# SmartCaisse

Application de gestion des subventions accordées aux employés dans la cantine de l'entreprise.

## Présentation

SmartCaisse permet de gérer les bénéficiaires, de calculer la part prise en charge par l'entreprise et d'enregistrer les transactions de subvention. Le backend expose une API FastAPI sécurisée et le frontend React consomme cette API.

## Objectifs

- Gérer les comptes des bénéficiaires (employés).
- Calculer la part de l'entreprise dans la subvention des employés.
- Sécuriser les transactions monétaires (authentification par jetons, puis empreinte digitale).

## Stack technique

- **Backend** : Python, FastAPI, SQLAlchemy, PostgreSQL, Docker, `uv`.
- **Frontend** : React, JavaScript, Tailwind CSS.

## Lancer le projet

### Démarrage en une commande (recommandé)

```powershell
# Depuis la racine du dépôt SmartCaisse/ (Windows / PowerShell)

# 1. Configuration initiale — une seule fois
Copy-Item .env.example .env

# 2. Tout démarrer d'un seul coup
.\dev.ps1

# 3. Tout arrêter / redémarrer
.\dev.ps1 -Stop
.\dev.ps1 -Restart
```

`dev.ps1` enchaîne automatiquement : vérification du `.env` (une clé `AGENT_API_KEY` de développement est générée si elle est vide), `docker compose up -d`, attente du healthcheck PostgreSQL, `uv sync`, `alembic upgrade head`, seed si la base est neuve, puis ouvre trois fenêtres : backend, frontend et agent biométrique (mode `real` par défaut).

| Service | Adresse |
|---|---|
| Interface React | `http://localhost:5173` |
| API FastAPI / Swagger | `http://localhost:8000` · `http://localhost:8000/docs` |
| Agent biométrique | WebSocket `ws://localhost:8000/agent/ws` |

Le lecteur physique est utilisé par défaut (`FINGERPRINT_MODE=real`). Le mode `mock` est réservé aux tests sans matériel : il ne valide aucune empreinte réelle et ne doit pas être utilisé pour la caisse (voir [server/README.md](./server/README.md)).

### Installation détaillée (pas à pas)

Chaque bloc ci-dessous précise le dossier depuis lequel exécuter les commandes. Les chemins partent de la racine du dépôt `SmartCaisse/`.

### 1. Configuration — depuis la racine du dépôt

```bash
cp .env.example .env
# Windows PowerShell : Copy-Item .env.example .env
```

Le fichier `.env` à la racine est le **seul** fichier de configuration du projet : il est utilisé par Docker Compose, le backend et l'agent biométrique (`server/`). Ne le commettez jamais.

### 2. PostgreSQL — depuis la racine du dépôt

```bash
docker compose -f backend/compose.yml up -d
docker compose -f backend/compose.yml ps
```

### 3. Backend — depuis le dossier `backend/`

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run python -m src.seed        # une seule fois sur une base neuve
uv run uvicorn src.main:app --reload
```

API : `http://localhost:8000` · Swagger : `http://localhost:8000/docs`

### 4. Frontend — depuis le dossier `frontend/` (second terminal)

```bash
cd frontend
pnpm install
pnpm dev
```

Application : `http://localhost:5173`

### 5. Agent biométrique — depuis le dossier `server/` (troisième terminal)

Le mode `real` (lecteur Suprema BioMini 2, défaut) nécessite Windows et un Python 32 bits.
Le mode `mock` ne demande ni lecteur ni DLL et fonctionne sur tous les systèmes, mais **ne doit jamais servir à valider de vraies transactions**.

```bash
cd server
uv sync

# Mode réel (défaut) : le capteur doit être branché
uv run python src/ws_agent.py
```

Pour un test sans matériel uniquement, définir `FINGERPRINT_MODE=mock` dans le `.env`
racine. Pour le lecteur physique, installer le Python 32 bits : `uv python install cpython-3.12-windows-x86`.

Pour tester le lecteur seul : `uv run python src/references/test.py` depuis `server/`.

La configuration détaillée, les tests et les autres commandes sont décrits dans la documentation dédiée :

- [Backend](./backend/README.md)
- [Frontend](./frontend/README.md)
- [Agent biométrique](./server/README.md)

## Structure

La structure détaillée de chaque application est maintenue dans son propre README :

- [Structure du backend](./backend/README.md#structure-du-projet)
- [Structure du frontend](./frontend/README.md#structure-du-projet)
- [Structure de l'agent biométrique](./server/README.md#2-repository-layout)

## Documentation

- [Backend](./backend/README.md) — installation, authentification, administration des bénéficiaires, parcours caissier et rapports.
- [Frontend](./frontend/README.md) — installation, dépendances, connexion de test et structure.
- [Agent biométrique](./server/README.md) — modes mock/réel, configuration, protocole WebSocket et dépannage.

## Contribuer

Respectez les règles décrites dans [AGENTS.md](./AGENTS.md) et [backend/AGENTS.md](./backend/AGENTS.md). Utilisez des messages de commit Convention Commits et ne commettez jamais le fichier `.env` ni les secrets.

## Licence

À définir par l'équipe.
