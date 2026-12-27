"use client";

import React, { useEffect, useState } from "react";
import { Eye, RefreshCw, UploadCloud, X } from "lucide-react";
import type { KnowledgeDocument } from "@agentsphere/shared";
import { useAuth } from "@/components/providers";
import {
  useKnowledgeDocuments,
  useReindexKnowledge,
  useUploadKnowledge,
} from "@/hooks/use-api";
import { apiClient } from "@/lib/api-client";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

export default function KnowledgePage() {
  const { session, activeTenant } = useAuth();
  const knowledgeQuery = useKnowledgeDocuments();
  const uploadMutation = useUploadKnowledge();
  const reindexMutation = useReindexKnowledge();

  const [dragActive, setDragActive] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<KnowledgeDocument | null>(null);
  const [previewChunks, setPreviewChunks] = useState<Array<{ id: string; text: string }>>([]);
  const [chunksLoading, setChunksLoading] = useState(false);

  useEffect(() => {
    if (!previewDoc) {
      setPreviewChunks([]);
      return;
    }
    let cancelled = false;
    setChunksLoading(true);
    apiClient.knowledge
      .getChunks(previewDoc.id, session?.token, activeTenant?.id)
      .then((chunks) => {
        if (!cancelled) setPreviewChunks(chunks);
      })
      .catch(() => {
        if (!cancelled) setPreviewChunks([]);
      })
      .finally(() => {
        if (!cancelled) setChunksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewDoc, session?.token, activeTenant?.id]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    const list = Array.from(files);
    setQueuedFiles(list.map((f) => f.name));
    try {
      for (const file of list) {
        await uploadMutation.mutateAsync(file);
      }
      setQueuedFiles([]);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to upload file."
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Knowledge Base
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload documents, monitor RAG ingestion status, inspect chunks, and
          trigger re-indexing.
        </p>
      </div>

      {/* Drag-and-Drop Upload */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
          dragActive
            ? "border-indigo-500 bg-indigo-50"
            : "border-slate-300 bg-white"
        }`}
      >
        <UploadCloud className="h-8 w-8 text-indigo-600" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-slate-900">
          Drag and drop PDF, DOCX, Markdown, CSV, or TXT files
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Documents are chunked and embedded per tenant namespace.
        </p>
        <label className="mt-4 cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
          {uploadMutation.isPending ? "Uploading..." : "Select Files"}
          <input
            type="file"
            multiple
            accept=".txt,.md,.pdf,.docx,.csv"
            className="sr-only"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </label>
        {queuedFiles.length > 0 ? (
          <p className="mt-3 text-xs text-indigo-700">
            Uploading: {queuedFiles.join(", ")}
          </p>
        ) : null}
        {uploadError ? (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
            {uploadError}
          </p>
        ) : null}
      </div>

      {/* Ingestion Status Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Ingestion Status
        </h2>
        <div className="mt-4">
          {knowledgeQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : knowledgeQuery.isError ? (
            <ErrorState
              message={knowledgeQuery.error.message}
              onRetry={() => void knowledgeQuery.refetch()}
            />
          ) : !knowledgeQuery.data || knowledgeQuery.data.length === 0 ? (
            <EmptyState
              title="No knowledge documents indexed"
              description="Upload files above or connect your document ingestion pipeline."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Document</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Chunks</th>
                    <th className="py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {knowledgeQuery.data.map((doc) => (
                    <tr key={doc.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {doc.filename}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {doc.chunkCount}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Chunks
                          </button>
                          <button
                            type="button"
                            disabled={reindexMutation.isPending}
                            onClick={() => reindexMutation.mutate(doc.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Re-index
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Chunk Preview Drawer */}
      {previewDoc ? (
        <div
          role="dialog"
          aria-label="Chunk Preview Drawer"
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white p-6 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Chunk Preview
              </h3>
              <p className="text-xs text-slate-500">{previewDoc.filename}</p>
            </div>
            <button
              type="button"
              aria-label="Close drawer"
              onClick={() => setPreviewDoc(null)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
            {chunksLoading ? (
              <LoadingSkeleton rows={3} />
            ) : previewChunks.length === 0 ? (
              <EmptyState
                title="No chunks available"
                description="Chunks will appear here once the document has been indexed by the AI pipeline."
              />
            ) : (
              previewChunks.map((chunk, idx) => (
                <div
                  key={chunk.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700"
                >
                  <span className="mb-1 block font-semibold text-slate-500">
                    Chunk #{idx + 1}
                  </span>
                  {chunk.text}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
