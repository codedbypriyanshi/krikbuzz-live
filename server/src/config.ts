import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: Number(process.env.PORT ?? 4000),
  dbPath: process.env.DB_PATH ?? "./data/krikbuzz.db",
  jwtSecret: process.env.JWT_SECRET ?? "krikbuzz-dev-secret-change-me",
  adminEmail: process.env.ADMIN_EMAIL ?? "admin@krikbuzz.live",
  adminPassword: process.env.ADMIN_PASSWORD ?? "admin123",
  ballIntervalMs: Math.min(Number(process.env.BALL_INTERVAL_MS ?? 2500), 2900),
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
};
