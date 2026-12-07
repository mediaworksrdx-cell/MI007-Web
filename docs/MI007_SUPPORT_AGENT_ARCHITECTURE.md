# MI007 Agentic Customer Support — Architecture Specification

**Status:** Approved (Phases 1–4 Implemented & Verified)  
**Intelligence Engine:** AARKA AI (`AARKAAI_BASE_URL/prompt`)  
**Isolation Boundary:** Completely separate from AARKA Academy (`app/academy`, `lib/academy`)

---

## 1. Architecture Overview

- **MI007 Customer Support UI:** Web application (`app/support/page.tsx`) and embeddable Customer Dashboard widget (`components/support/SupportChatWidget.tsx`) with specialist badges, citations, and CSAT feedback (`app/api/support/feedback/route.ts`).
- **AARKA Support Orchestrator (`lib/support/orchestrator.ts`):** Intent detection, reasoning, multi-step tool handoffs, and deterministic guardrails (`lib/support/guardrails.ts`).
- **Specialist Capabilities:**
  - **RAG Knowledge (`lib/support/rag.ts`, `lib/support/knowledgeBase.ts`):** Verified MI007 FAQs and documentation with hybrid BM25 + semantic search.
  - **Account Agent (`lib/support/accountAgent.ts`, `app/api/support/tools/account/route.ts`):** Read-only user and subscription lookups backed by MI007 Auth & `evaluateServerSubscriptionForUser()`.
  - **Technical Agent (`lib/support/technicalAgent.ts`, `app/api/support/tools/diagnostics/route.ts`):** Error signature lookup, service health probing, and multi-step auto-escalation into `Ticket Agent` on critical `5xx`/outage signals.
  - **Ticket Agent (`lib/support/ticketAgent.ts`, `app/api/support/tickets/*`):** Ticket creation (`MI007-SUP-XXXXXX`), owner-scoped status tracking, and Human Support Approval Queue (`support_approval_requests`).
- **MI007 Backend & Data Layer:** PostgreSQL schema (`docs/sql/support_schema.sql`) + SQLite WAL local persistence, Redis (`lib/support/sessionStore.ts`), MI007 Authentication (`lib/auth/serverAuth.ts`), and Support APIs (`app/api/support/*`).
- **Observability & Evaluation:** Langfuse tracing & CSAT scoring (`lib/support/telemetry.ts`) with automatic PII redaction, plus unit suite (`npm run test:support`) and 20-scenario golden evaluation gate (`npm run eval:support`).
- **Human Support:** Complex cases, escalations, and all sensitive account/billing approvals.

## 2. Core Non-Negotiable Rules

1. **Single Intelligence Engine:** Use **AARKA AI** exclusively; do not introduce a separate LLM ecosystem.
2. **No Sensitive AI Mutations:** Never allow the AI to directly execute refunds, subscription overrides, credential updates, or account deletions. All authorization and approvals are enforced deterministically in backend APIs and routed to Human Support.
3. **Incremental Tool Rollout:** Start with verified RAG, read-only lookups, diagnostics, and ticket creation.
4. **AARKA Academy Separation:** Zero shared routes, prompts, RAG indexes, or state between MI007 Customer Support and AARKA Academy.

## 3. Environment Variables (Optional in Dev, Recommended in Production)

- `AARKAAI_BASE_URL` — AARKA AI inference endpoint (defaults to `https://synthetixanalytics.com`)
- `REDIS_REST_URL` / `REDIS_REST_TOKEN` — Redis session store (falls back to in-memory TTL store in local dev)
- `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_BASE_URL` — Langfuse observability tracing
