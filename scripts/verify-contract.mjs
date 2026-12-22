import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { WebSocket } = require("../server/node_modules/ws");

const BASE = process.env.API_BASE ?? "http://localhost:4000";
const WS_BASE = BASE.replace(/^http/, "ws");

async function jsonFetch(path, opts = {}) {
  const resp = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers ?? {}) },
  });
  const body = await resp.json().catch(() => ({}));
  return { status: resp.status, body };
}

async function run() {
  console.log("1. GET /api/health");
  const health = await jsonFetch("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ok");

  console.log("2. POST /api/auth/signup & /api/auth/login");
  const email = `fan_${Date.now()}@test.local`;
  const signup = await jsonFetch("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password: "password123", name: "Test Fan" }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.body.token);
  assert.equal(signup.body.user.email, email);

  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password: "password123" }),
  });
  assert.equal(login.status, 200);
  const fanToken = login.body.token;

  console.log("3. GET /api/matches & GET /api/matches/demo/balls?since=0");
  const matches = await jsonFetch("/api/matches");
  assert.equal(matches.status, 200);
  assert.ok(matches.body.matches.some((m) => m.id === "demo"));

  const ballsRes = await jsonFetch("/api/matches/demo/balls?since=0");
  assert.equal(ballsRes.status, 200);
  assert.ok(Array.isArray(ballsRes.body.balls));
  const lastSeq = ballsRes.body.balls.at(-1)?.seq ?? 0;

  console.log("4. WS /ws?matchId=demo&since=" + lastSeq + " (waiting for 2 live balls <= 7s)");
  const received = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${lastSeq}`);
    const list = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Timed out waiting for 2 balls (got ${list.length})`));
    }, 7500);

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "ball") {
        assert.ok(Number.isInteger(msg.seq), "seq must be integer");
        if (list.length > 0) {
          assert.ok(msg.seq > list.at(-1).seq, "seq must strictly increase");
        }
        list.push(msg);
        if (list.length >= 2) {
          clearTimeout(timer);
          ws.close();
          resolve(list);
        }
      }
    });
    ws.on("error", reject);
  });
  console.log(`   Received live balls seq=${received.map((b) => b.seq).join(", ")}`);

  console.log("5. POST /api/matches/demo/predictions & GET /leaderboard");
  const pred = await jsonFetch("/api/matches/demo/predictions", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 4, bucket: "6-10" }),
  });
  assert.equal(pred.status, 201);

  const lb = await jsonFetch("/api/matches/demo/leaderboard");
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.body.leaderboard));

  console.log("6. POST /api/matches/demo/chat & POST /api/matches/demo/ask");
  const chat = await jsonFetch("/api/matches/demo/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: "What a shot! India looking strong!" }),
  });
  assert.equal(chat.status, 201);

  const ask = await jsonFetch("/api/matches/demo/ask", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ question: "What is the current score and run rate?" }),
  });
  assert.equal(ask.status, 200);
  assert.ok(typeof ask.body.answer === "string" && ask.body.answer.length > 0);

  console.log("7. POST /api/matches/demo/simulate admin-only guard");
  const simNoAuth = await jsonFetch("/api/matches/demo/simulate", { method: "POST" });
  assert.equal(simNoAuth.status, 401);

  const simFan = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
  });
  assert.equal(simFan.status, 403);

  const adminLogin = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: process.env.ADMIN_EMAIL ?? "admin@krikbuzz.live",
      password: process.env.ADMIN_PASSWORD ?? "admin123",
    }),
  });
  assert.equal(adminLogin.status, 200);

  const simAdmin = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminLogin.body.token}` },
  });
  assert.equal(simAdmin.status, 200);
  assert.ok(simAdmin.body.ball?.seq > 0);

  console.log("\nALL CONTRACT CHECKS PASSED!");
}

run().catch((err) => {
  console.error("Contract verification failed:", err);
  process.exit(1);
});