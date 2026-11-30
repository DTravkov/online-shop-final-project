# Architecture

![Architecture diagram](architecture.png)

| Part | Technology | What it does |
| --- | --- | --- |
| Frontend | React + Vite | Web pages for buyers and sellers, in 3 languages |
| Backend | FastAPI (Python) | REST API with layers: routers → services → repositories |
| Database | PostgreSQL 17 (Neon in production) | Stores all data |
| Cache / keys | Redis 7 | Short-lived Telegram link codes |
| Telegram bot | Node.js + TypeScript | Links chats and sends order notifications |
| Hosting | Vercel | One site: `/` → frontend, `/api` → backend |
| CI/CD | GitHub Actions, Dependabot | Lint, tests and Docker builds on every push; weekly dependency updates |

## How a request goes

1. The user opens the site in a browser.
2. Vercel sends `/api/*` requests to the backend and everything else to the frontend.
3. The frontend calls the REST API with a JWT token.
4. The backend checks the data, runs the business logic and reads / writes PostgreSQL.
5. When an order changes, the backend adds a notification job; the Telegram bot takes it and sends a message.
