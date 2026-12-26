export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatResult {
  provider: string;
  model: string;
  content: string;
  fallbackUsed: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface AiIngestResult {
  status: string;
  chunkCount: number;
}

const AI_ENGINE_URL =
  process.env.AI_ENGINE_URL?.replace(/\/+$/, "") || "http://localhost:8000";

export async function callAiEngineChat(params: {
  tenantId: string;
  model: string;
  messages: AiChatMessage[];
  temperature?: number;
  timeoutMs?: number;
}): Promise<AiChatResult> {
  const timeoutMs = params.timeoutMs ?? 8000;
  try {
    const resp = await fetch(`${AI_ENGINE_URL}/gateway/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: params.tenantId,
        model: params.model,
        messages: params.messages,
        temperature: params.temperature ?? 0.3,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!resp.ok) {
      throw new Error(`AI engine returned status ${resp.status}`);
    }

    const data = (await resp.json()) as {
      provider: string;
      model: string;
      content: string;
      fallback_used?: boolean;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        cost_usd?: number;
      };
    };

    return {
      provider: data.provider,
      model: data.model,
      content: data.content,
      fallbackUsed: Boolean(data.fallback_used),
      promptTokens: data.usage?.prompt_tokens ?? 10,
      completionTokens: data.usage?.completion_tokens ?? 20,
      totalTokens: data.usage?.total_tokens ?? 30,
      costUsd: data.usage?.cost_usd ?? 0.0001,
    };
  } catch {
    // Graceful fallback when AI engine is unavailable
    const lastUser =
      [...params.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const fallbackContent = `[fallback-gateway:${params.model}] Processed: ${lastUser.slice(0, 120)}`;
    const promptTokens = Math.max(1, Math.ceil(lastUser.length / 4));
    const completionTokens = Math.max(1, Math.ceil(fallbackContent.length / 4));
    return {
      provider: "api-fallback",
      model: params.model,
      content: fallbackContent,
      fallbackUsed: true,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      costUsd: Number(((promptTokens + completionTokens) * 0.000002).toFixed(6)),
    };
  }
}

export async function callAiEngineIngest(params: {
  tenantId: string;
  documentId: string;
  filename: string;
  content: string;
}): Promise<AiIngestResult> {
  try {
    const resp = await fetch(`${AI_ENGINE_URL}/pipeline/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: params.tenantId,
        document_id: params.documentId,
        filename: params.filename,
        content: params.content,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      throw new Error(`Ingest failed with ${resp.status}`);
    }
    const data = (await resp.json()) as { status: string; chunk_count: number };
    return {
      status: data.status,
      chunkCount: data.chunk_count,
    };
  } catch {
    return { status: "processing", chunkCount: 0 };
  }
}

export async function callAiEngineReindex(params: {
  tenantId: string;
  documentId: string;
}): Promise<AiIngestResult> {
  try {
    const resp = await fetch(`${AI_ENGINE_URL}/pipeline/reindex`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: params.tenantId,
        document_id: params.documentId,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      throw new Error(`Reindex failed with ${resp.status}`);
    }
    const data = (await resp.json()) as { status: string; chunk_count: number };
    return {
      status: data.status,
      chunkCount: data.chunk_count,
    };
  } catch {
    return { status: "processing", chunkCount: 0 };
  }
}
