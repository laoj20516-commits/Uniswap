import type { NextFunction, Request, Response } from "express";
import { timingSafeEqualString } from "./eip712.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      isInternalService?: boolean;
    }
  }
}

/**
 * Relayer / execution paths: require INTERNAL_API_KEY.
 * Accept `Authorization: Bearer <key>` or `x-internal-api-key`.
 */
export function requireInternalApiKey(expectedKey: string | undefined) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!expectedKey || expectedKey.length < 16) {
      res.status(503).json({ error: "Internal API key not configured" });
      return;
    }
    const bearer = req.header("authorization");
    const fromBearer =
      typeof bearer === "string" && bearer.startsWith("Bearer ")
        ? bearer.slice("Bearer ".length).trim()
        : undefined;
    const fromHeader = req.header("x-internal-api-key")?.trim();
    const presented = fromBearer ?? fromHeader ?? "";
    if (!timingSafeEqualString(presented, expectedKey)) {
      res.status(401).json({ error: "Unauthorized: internal service key required" });
      return;
    }
    req.isInternalService = true;
    next();
  };
}
