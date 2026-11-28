# 0002: Search the official documents inside the API, with no vector database

Status: accepted (2026-10)

## Context

The advisor must answer only from about 34 official sources (NLM-EDP and AHIDF guidelines, NABARD unit costs and
model projects, DAHD biosecurity, TNAU, state schemes) and the farm's own figures, and cite them. The corpus is small
(a few thousand passages), in English, and changes only when a document is added. Questions come in English, Hindi
and Marathi.

## Decision

Retrieval runs in the API process (`backend/services/rag`): keyword search (BM25, tolerant of one or two spelling
mistakes) and multilingual embeddings (bge-m3) each rank passages, and a reranker (bge-reranker-v2-m3) keeps the ones
that answer the question. The index is built at start-up from the fetched documents. There is no external vector
database.

## Why not the alternatives

- **pgvector or a hosted vector store:** another service to run or pay for, for a corpus that fits in memory. The
  PGlite database used in development and CI has no pgvector either.
- **Embeddings only:** they missed exact terms (scheme names, "LaSota", distances in metres) that BM25 finds.

## Consequences

- No search cost per question, and nothing leaves the server for search.
- Start-up indexes the documents (`/api/ai/status` reports progress); the three models take about 3 GB of RAM.
- The 85-question evaluation set is the check on retrieval quality: 65/85 before the October fixes, 78/85 after them,
  80/85 with the hosted chain (2026-11-28).
