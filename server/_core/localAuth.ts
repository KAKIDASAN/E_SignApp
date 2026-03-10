/**
 * Local Authentication Routes
 * Handles email+password login for admin-created users.
 * No public registration — only admins can create users.
 */
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import bcrypt from "bcryptjs";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

export function registerLocalAuthRoutes(app: Express) {
  /**
   * POST /api/auth/login
   * Body: { email: string; password: string }
   * Returns: { success: true, user: {...} } or 401
   */
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }
    try {
      const user = await db.getUserByEmail(email.trim().toLowerCase());
      if (!user) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
      const authRecord = await db.getLocalAuthByUserId(user.id);
      if (!authRecord) {
        res.status(401).json({ error: "This account does not use password login" });
        return;
      }
      const valid = await bcrypt.compare(password, authRecord.passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
      // Create JWT session using existing SDK
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || "",
        expiresInMs: ONE_YEAR_MS,
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      // Update lastSignedIn
      await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });
      res.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          rbacRole: user.rbacRole,
          designation: user.designation,
          department: user.department,
          permissions: user.permissions ?? [],
          role: user.role,
        },
      });
    } catch (error) {
      console.error("[LocalAuth] Login failed", error);
      res.status(500).json({ error: "Login failed" });
    }
  });

  /**
   * POST /api/auth/logout
   * Clears the session cookie
   */
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    res.json({ success: true });
  });
}
