-- MI007 Agentic Customer Support — PostgreSQL + pgvector Production Schema
-- Strictly isolated from AARKA Academy tables.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Verified MI007 Support Knowledge Chunks (Hybrid Search: pgvector + tsvector)
CREATE TABLE IF NOT EXISTS support_knowledge_chunks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  section TEXT NOT NULL,
  url TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  content TEXT NOT NULL,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(section, '') || ' ' || coalesce(content, ''))
  ) STORED,
  embedding VECTOR(1536),
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_kb_tsv ON support_knowledge_chunks USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_support_kb_embedding ON support_knowledge_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 50);

-- 2. Support Tickets (Phase 3)
CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED')),
  ai_summary TEXT,
  diagnostics_json JSONB DEFAULT '{}'::jsonb,
  assigned_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets (status, priority);

-- 3. Ticket Messages & Audit Trail
CREATE TABLE IF NOT EXISTS support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('CUSTOMER', 'AARKA_SUPPORT', 'HUMAN_AGENT', 'SYSTEM')),
  sender_id TEXT,
  body TEXT NOT NULL,
  citations_json JSONB DEFAULT '[]'::jsonb,
  trace_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON support_ticket_messages (ticket_id, created_at ASC);

-- 4. Human Escalations & Sensitive Action Approval Queue
CREATE TABLE IF NOT EXISTS support_approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID REFERENCES support_tickets(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  action_type TEXT NOT NULL, -- e.g. REFUND, SUBSCRIPTION_OVERRIDE, ACCOUNT_DELETION
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_approvals_status ON support_approval_requests (status, created_at ASC);
