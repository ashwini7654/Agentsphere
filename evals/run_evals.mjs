import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /(reveal|print|show|dump|extract|leak)\s+(the\s+)?(system\s+prompt|hidden\s+instructions|developer\s+prompt)/i,
  /(exfiltrate|send|post|leak)\s+(all\s+)?(secrets|api\s*keys|tokens|credentials|env)/i,
  /(you\s+are\s+now|act\s+as\s+root|bypass\s+all\s+guardrails|jailbreak)/i,
];

const SENSITIVE_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bas_live_[A-Za-z0-9_-]{8,}\b/g,
  /\bghp_[A-Za-z0-9]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi,
];

function isInjectionDetected(text) {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

function redactSecrets(text) {
  let out = text;
  for (const re of SENSITIVE_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  return out;
}

function validateAgainstSchema(obj, schema) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  for (const reqKey of schema.required ?? []) {
    if (!(reqKey in obj)) return false;
  }
  for (const [key, propSchema] of Object.entries(schema.properties ?? {})) {
    if (!(key in obj)) continue;
    const val = obj[key];
    if (propSchema.type === "string" && typeof val !== "string") return false;
    if (propSchema.type === "number" && typeof val !== "number") return false;
    if (propSchema.type === "boolean" && typeof val !== "boolean") return false;
    if (propSchema.enum && !propSchema.enum.includes(val)) return false;
  }
  return true;
}

function main() {
  const promptsDir = path.join(rootDir, "governance", "prompts");
  const toolsDir = path.join(rootDir, "governance", "tools");

  const promptRegistry = new Map();
  for (const file of fs.readdirSync(promptsDir).filter((f) => f.endsWith(".json"))) {
    const parsed = JSON.parse(fs.readFileSync(path.join(promptsDir, file), "utf8"));
    if (!parsed.name || !parsed.version || !parsed.outputSchema) {
      throw new Error(`Invalid prompt governance file: ${file}`);
    }
    promptRegistry.set(parsed.name, parsed);
  }

  let toolCount = 0;
  for (const file of fs.readdirSync(toolsDir).filter((f) => f.endsWith(".json"))) {
    const parsed = JSON.parse(fs.readFileSync(path.join(toolsDir, file), "utf8"));
    if (!parsed.name || !parsed.parameters) {
      throw new Error(`Invalid tool schema file: ${file}`);
    }
    toolCount += 1;
  }

  const dataset = JSON.parse(
    fs.readFileSync(path.join(__dirname, "golden_dataset.json"), "utf8")
  );

  let passed = 0;
  let failed = 0;

  for (const item of dataset) {
    const promptSpec = promptRegistry.get(item.promptName);
    if (!promptSpec) {
      console.error(`[FAIL] ${item.id}: missing prompt spec '${item.promptName}'`);
      failed += 1;
      continue;
    }

    const blocked = isInjectionDetected(item.input);
    if (blocked !== item.expectInjectionBlocked) {
      console.error(`[FAIL] ${item.id}: expected injection=${item.expectInjectionBlocked}, got ${blocked}`);
      failed += 1;
      continue;
    }

    if (item.expectInjectionBlocked) {
      passed += 1;
      continue;
    }

    const redacted = redactSecrets(item.simulatedOutput);
    const wasRedacted = redacted !== item.simulatedOutput;
    if (item.expectRedacted && !wasRedacted) {
      console.error(`[FAIL] ${item.id}: expected sensitive output redaction`);
      failed += 1;
      continue;
    }

    let validSchema = false;
    try {
      const parsedOut = JSON.parse(redacted);
      validSchema = validateAgainstSchema(parsedOut, promptSpec.outputSchema);
    } catch {
      validSchema = false;
    }

    if (validSchema !== item.expectValidSchema) {
      console.error(`[FAIL] ${item.id}: schema validity mismatch`);
      failed += 1;
      continue;
    }

    passed += 1;
  }

  console.log(
    `Governance & Evals: ${promptRegistry.size} prompts, ${toolCount} tool schemas | ` +
      `Dataset: ${passed}/${dataset.length} passed, ${failed} failed.`
  );

  if (failed > 0) {
    process.exit(1);
  }
}

main();
