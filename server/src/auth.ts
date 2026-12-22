import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { db, mapUser } from "./db.js";
import type { PublicUser } from "./types.js";

export interface AuthRequest extends Request {
  user?: PublicUser;
}

interface JwtPayload {
  sub: number;
  email: string;
  role: string;
}

export function signToken(user: PublicUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    config.jwtSecret,
    { expiresIn: "7d" }
  );
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim();
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing Bearer token" });
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as unknown as JwtPayload;
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
    if (!row) {
      res.status(401).json({ error: "User not found" });
      return;
    }
    req.user = mapUser(row);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== "admin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  });
}
