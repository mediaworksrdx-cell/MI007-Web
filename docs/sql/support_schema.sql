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

-- 5. Persistent Per-User Conversations (Cross-Session / Cross-Device)
CREATE TABLE IF NOT EXISTS support_conversations (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'MI007 Support Chat',
  messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  unresolved_turns INTEGER NOT NULL DEFAULT 0,
  escalated BOOLEAN NOT NULL DEFAULT FALSE,
  last_intent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_conv_uid ON support_conversations (user_id, updated_at DESC);

-- 6. Long-Term Per-User Support Memory (Keyed by Persistent user_id, PII-Redacted)
CREATE TABLE IF NOT EXISTS support_user_memory (
  user_id TEXT NOT NULL,
  memory_key TEXT NOT NULL,
  memory_value TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'CONTEXT',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, memory_key)
);

CREATE INDEX IF NOT EXISTS idx_support_mem_uid ON support_user_memory (user_id, updated_at DESC);

-- 7. Tier 3: Daily Memory Logs (Date-Bucketed Recent Chats & Activity)
CREATE TABLE IF NOT EXISTS support_daily_memory (
  user_id TEXT NOT NULL,
  memory_date DATE NOT NULL,
  entries_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, memory_date)
);

CREATE INDEX IF NOT EXISTS idx_support_daily_uid ON support_daily_memory (user_id, memory_date DESC);
