import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { initDb } from "./db.js";
import { apiRouter } from "./routes.js";
import { startDemoSimulator, stopDemoSimulator } from "./simulator.js";
import { wsHub } from "./wsHub.js";

initDb();

const app = express();
app.use(cors());
app.use(express.json());
app.use("/api", apiRouter);

// Serve built React frontend in production / Docker
const staticDir = process.env.STATIC_DIR
  ? path.resolve(process.env.STATIC_DIR)
  : path.resolve(process.cwd(), "../client/dist");

if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/ws")) {
      return next();
    }
    res.sendFile(path.join(staticDir, "index.html"));
  });
  console.log(`[krikbuzz] Serving static frontend from ${staticDir}`);
}

const server = http.createServer(app);
wsHub.attach(server);

server.listen(config.port, "0.0.0.0", () => {
  console.log(`[krikbuzz] API & WS listening on http://0.0.0.0:${config.port}`);
  console.log(`[krikbuzz] Admin login: ${config.adminEmail} / ${config.adminPassword}`);
  startDemoSimulator();
});

process.on("SIGINT", () => {
  stopDemoSimulator();
  wsHub.close();
  server.close(() => process.exit(0));
});

process.on("SIGTERM", () => {
  stopDemoSimulator();
  wsHub.close();
  server.close(() => process.exit(0));
});
