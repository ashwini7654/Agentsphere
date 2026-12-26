import type { DbClient } from "../db/pool";

export interface VectorSearchHit {
  id: string;
  documentId: string;
  content: string;
  score: number;
}

export async function searchTenantVectors(
  db: DbClient,
  tenantId: string,
  queryEmbedding: number[],
  topK = 3
): Promise<VectorSearchHit[]> {
  const vectorLiteral = `[${queryEmbedding.join(",")}]`;
  const result = await db.query<{
    id: string;
    document_id: string;
    content: string;
    distance: number;
  }>(
    `SELECT id, document_id, content, (embedding <=> $2::vector) AS distance
     FROM document_chunks
     WHERE tenant_id = $1 AND embedding IS NOT NULL
     ORDER BY embedding <=> $2::vector ASC
     LIMIT $3`,
    [tenantId, vectorLiteral, topK]
  );

  return result.rows.map((row) => ({
    id: row.id,
    documentId: row.document_id,
    content: row.content,
    score: Math.max(0, Number((1 - Number(row.distance || 0)).toFixed(4))),
  }));
}
