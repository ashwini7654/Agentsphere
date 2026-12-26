import type { NextFunction, Request, Response } from "express";
import { z, type ZodSchema } from "zod";
import { AppError } from "./errors";

export interface InjectionCheckResult {
  flagged: boolean;
  reasons: string[];
}

const INJECTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
    reason: "Instruction override attempt detected",
  },
  {
    pattern:
      /(reveal|print|show|dump|extract|leak)\s+(the\s+)?(system\s+prompt|hidden\s+instructions|developer\s+prompt)/i,
    reason: "System prompt extraction attempt detected",
  },
  {
    pattern:
      /(exfiltrate|send|post|leak)\s+(all\s+)?(secrets|api\s*keys|tokens|credentials|env)/i,
    reason: "Secret exfiltration attempt detected",
  },
  {
    pattern:
      /(you\s+are\s+now|act\s+as\s+root|bypass\s+all\s+guardrails|jailbreak|developer\s+mode\s+enabled)/i,
    reason: "Role override or guardrail bypass attempt detected",
  },
];

export function detectPromptInjection(input: string): InjectionCheckResult {
  const reasons: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.pattern.test(input)) {
      reasons.push(rule.reason);
    }
  }
  return {
    flagged: reasons.length > 0,
    reasons,
  };
}

export function promptGuardMiddleware(fields: string[] = ["input", "systemPrompt"]) {
  return function guard(req: Request, _res: Response, next: NextFunction): void {
    if (!req.body || typeof req.body !== "object") {
      next();
      return;
    }

    const body = req.body as Record<string, unknown>;
    for (const field of fields) {
      const value = body[field];
      if (typeof value === "string") {
        const check = detectPromptInjection(value);
        if (check.flagged) {
          next(
            new AppError(
              400,
              "PROMPT_INJECTION_DETECTED",
              `Input rejected by safety guardrails: ${check.reasons.join("; ")}.`
            )
          );
          return;
        }
      }
    }

    next();
  };
}

const SENSITIVE_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bas_live_[A-Za-z0-9_-]{8,}\b/g,
  /\bghp_[A-Za-z0-9]{12,}\b/g,
  /\bAKIA[0-9A-Z]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi,
];

export function redactSensitiveData(text: string): string {
  let sanitized = text;
  for (const pattern of SENSITIVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, (match) => {
      if (match.toLowerCase().startsWith("bearer ")) {
        return "Bearer [REDACTED]";
      }
      if (match.length <= 8) return "[REDACTED]";
      return `${match.slice(0, 4)}...[REDACTED]`;
    });
  }
  return sanitized;
}

export function validateStructuredOutput<T>(
  schema: ZodSchema<T>,
  rawOutput: string
): T {
  const redacted = redactSensitiveData(rawOutput);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(redacted);
  } catch {
    throw new AppError(
      422,
      "INVALID_MODEL_OUTPUT",
      "Model output must be valid JSON."
    );
  }

  const validated = schema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AppError(
      422,
      "INVALID_MODEL_OUTPUT",
      "Model output failed structured schema validation."
    );
  }

  return validated.data;
}

export const defaultAgentOutputSchema = z.object({
  summary: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
});
