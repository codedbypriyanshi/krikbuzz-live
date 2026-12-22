# Deploying Krikbuzz Live Publicly

The included `Dockerfile` builds a **single production container** that serves:
- The compiled **React (Vite + Tailwind)** mobile-first UI at `/`
- The **REST API** at `/api/*`
- The **native WebSocket hub** at `/ws?matchId=<id>&since=<seq>`
- The always-live **`demo` ball simulator** (persisted to `/app/data/krikbuzz.db`)

Running everything on one origin eliminates CORS issues and guarantees `wss://` works automatically when hosted behind HTTPS.

---

## Option 1: Docker Compose (Local or VPS)

```bash
# 1. Create a root .env file
cp .env.example .env
# Edit .env to set a strong JWT_SECRET, ADMIN_PASSWORD, and optional GEMINI_API_KEY

# 2. Build and start in the background
docker compose up --build -d

# 3. Check health and logs
docker compose ps
docker compose logs -f krikbuzz
```

The app will be live at `http://localhost:4000` (or `http://<your-vps-ip>:4000`).

### Adding Free HTTPS on a VPS (Caddy)
Install Caddy on your VPS and create `/etc/caddy/Caddyfile`:
```text
krikbuzz.yourdomain.com {
    reverse_proxy 127.0.0.1:4000
}
```
Reload with `sudo systemctl reload caddy`. Caddy automatically provisions TLS and proxies WebSocket upgrades (`wss://`).

---

## Option 2: Render (Recommended Free/Fast Demo Hosting)

1. Push this repository to GitHub.
2. In **Render**, click **New → Web Service** and connect the repo.
3. Choose **Environment: Docker** (Render auto-detects the root `Dockerfile`).
4. Set environment variables:
   - `JWT_SECRET`: a random 32+ char string
   - `ADMIN_EMAIL`: `admin@krikbuzz.live`
   - `ADMIN_PASSWORD`: a strong password
   - `BALL_INTERVAL_MS`: `2500`
   - `GEMINI_API_KEY`: your Gemini key (optional; smart fallbacks work without it)
   - `PORT`: `4000`
5. *(Recommended)* Attach a **Persistent Disk** mounted at `/app/data` so SQLite survives redeploys.
6. Deploy — Render gives you a public `https://*.onrender.com` URL with automatic `wss://` support.

> **Note:** On Render's free tier, instances spin down after inactivity. Keep the tab open during judging, or hit `/api/health` once before the demo starts.

---

## Option 3: Railway

1. Push this repository to GitHub.
2. Create a new project in **Railway → Deploy from GitHub repo**.
3. Railway automatically builds using `Dockerfile`.
4. Add a **Volume** mounted at `/app/data`.
5. Set `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BALL_INTERVAL_MS=2500`, and `GEMINI_API_KEY` (optional) in **Variables**.
6. Generate a public domain under **Settings → Networking**.

---

## Option 4: Fly.io

```bash
fly launch --no-deploy
fly volumes create krikbuzz_data --size 1 --region bom
fly secrets set JWT_SECRET="$(openssl rand -hex 24)" ADMIN_EMAIL="admin@krikbuzz.live" ADMIN_PASSWORD="your-strong-password" GEMINI_API_KEY="your-key"
```

Add the volume mount to the generated `fly.toml`:
```toml
[mounts]
  source = "krikbuzz_data"
  destination = "/app/data"
```

Then deploy:
```bash
fly deploy
```

---

## Verify Your Public Deployment

Once deployed, run the included contract verifier directly against your live HTTPS URL (it automatically switches to `wss://` for WebSockets):

```bash
API_BASE=https://your-public-url.example.com \
ADMIN_EMAIL=admin@krikbuzz.live \
ADMIN_PASSWORD=your-strong-password \
npm run test:contract
```

Confirm all 7 checks pass, including `GET /api/health`, live `wss://` ball streaming with increasing `seq`, and the admin-only `401`/`403` guards on `POST /api/matches/demo/simulate`.
