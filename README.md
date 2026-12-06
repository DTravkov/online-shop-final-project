# Mint Market

| | |
| --- | --- |
| **Lecture time** | Monday 16:00–19:00 |
| **Group** | Group 5 — Online Shop |
| **Team number** | 5 |
| **Project name** | Mint Market (online shop) |
| **Live demo** | https://online-shop-final-project.vercel.app |

## Team

| Student ID | GitHub username | My contribution |
| --- | --- | --- |
| 24B032067 | [DTravkov](https://github.com/DTravkov) | Team lead, backend and database architecture |
| 23B030390 | [AkezhanSagandykov](https://github.com/AkezhanSagandykov) | Backend development |
| 24B031889 | [LallumPalma](https://github.com/LallumPalma) | Frontend development (React) |
| 24B032055 | [V7qqq](https://github.com/V7qqq) | CI/CD and deployment (GitHub Actions, Dependabot, Vercel) |
| 24B031958 | [FLAWWWWW](https://github.com/FLAWWWWW) | Manual and automated QA (tests) |

## What the system does

Mint Market is a simple online marketplace. Many sellers sell their products in one place,
and buyers can buy from several shops in one order.

- **Buyers** search the catalog, add products to the cart, pay from their balance,
  track each order and leave reviews for shops.
- **Sellers** add and edit products, upload up to 6 photos per product (otherwise the
  product shows a default picture), change prices and stock, and update the delivery
  status of their part of an order.
- **Admin** can see analytics, all orders and payment statuses ONLY through the API (frontend UI will be added in future).
- **Telegram bot** sends order updates to buyers and sellers.

The interface is in Russian, Kazakh and English. Prices are in tenge (KZT).
Payments are a simulation with test money.

**Tech stack:** React + Vite (frontend), FastAPI / Python (backend), PostgreSQL (data),
Redis, Node.js + TypeScript (Telegram bot), Docker, GitHub Actions, Vercel.

![Architecture](docs/architecture.png)

## How to run

**You need:** Docker (Docker Desktop or Docker Engine, any recent version) and Git.

```sh
git clone https://github.com/DTravkov/online-shop-final-project.git
cd online-shop-final-project
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
docker compose up --build
```

Then open:

| What | Address |
| --- | --- |
| Website | http://localhost:5173 |
| API docs (Swagger) | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |

To run with the Telegram bot, fill the `TELEGRAM_*` values in `.env` and start:

```sh
docker compose --profile telegram up --build
```

To stop: `docker compose down`. To delete all data and start clean: `docker compose down --volumes`.

**Demo accounts**

- Buyer or seller: register a new account on the website (it takes a few seconds).
  Open **Balance** to add free test money.
- Admin: the demo admin from `.env.example` is created on first start.
  Use it in Swagger (`/docs` → **Authorize**). These are local demo values only —
  change them before any real deployment.

You can also use the live version without installing anything:
https://online-shop-final-project.vercel.app

## Demo components

| Component | Status | What works | Code |
| --- | --- | --- | --- |
| 5+ functions | ✅ Works | Buyer and seller accounts, cart and checkout, balance and payments, order statuses per seller, shop reviews, Telegram alerts | [backend/app/service](backend/app/service), [front/src/pages](front/src/pages) |
| Multi-language | ✅ Works | Russian, Kazakh and English, switch in the header | [front/src/i18n.js](front/src/i18n.js) |
| Search | ✅ Works | Search bar in the catalog, plus filters (in stock, seller) and sorting by price or name | [CatalogPage.jsx](front/src/pages/CatalogPage.jsx), [catalog.py](backend/app/api/catalog.py) |
| Admin panel | ⚠️ Partly | Admin API is ready: analytics, orders, payment status, table management. No admin page in the UI yet | [admin.py](backend/app/api/admin.py) |

## Documents

| Document | File |
| --- | --- |
| Aim and objectives | [docs/aim-and-objectives.md](docs/aim-and-objectives.md) |
| Competitor analysis | [docs/competitor-analysis.md](docs/competitor-analysis.md) |
| SWOT | [docs/swot.md](docs/swot.md) |
| Use-case diagram | [docs/use-case-diagram.md](docs/use-case-diagram.md) |
| ER diagram | [docs/er-diagram.md](docs/er-diagram.md) |
| Architecture | [docs/architecture.md](docs/architecture.md) |
| Technical guide (API, business rules, development) | [docs/technical-guide.md](docs/technical-guide.md) |
| AI usage | [AI_USAGE.md](AI_USAGE.md) |

## Project structure

```text
backend/        FastAPI backend: api/ → service/ → repository/ → PostgreSQL
front/          React + Vite frontend (pages, components, translations)
telegram-bot/   Telegram bot (Node.js + TypeScript)
docs/           Project documents and diagrams
.github/        CI pipeline and Dependabot
compose.yaml    Local start with Docker
vercel.json     Deploy settings for Vercel
.env.example    Example settings (no real secrets)
```

## Checks

Every push and pull request runs GitHub Actions CI: Ruff lint, backend tests with
PostgreSQL and Redis, frontend tests and build, Telegram bot tests and Docker image builds.
Dependabot checks dependency updates every week.
