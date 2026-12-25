# BrokerIQ

AI-assisted CRM and sales coach for Egyptian real-estate brokerages (graduation project).

| Folder | What it is |
| --- | --- |
| `backend/` | NestJS + Prisma + PostgreSQL API (multi-tenant with row-level security). Swagger at `/api/docs`. |
| `team-leader/` | React web app for brokers and team leaders, connected to the API (role from login). |
| `ml/m1-fastapi/` | M1 message-understanding service (FastAPI), called by the backend. |
| `frontend/` | The original broker-only design build on mock data (kept for reference). |
| `docs/` | Designs, plans, the [lead scoring plan](docs/scoring/plan.md), [decision records](docs/adr/README.md) and **[DEMO.md](docs/DEMO.md)** — how to run everything and show it is connected. |
