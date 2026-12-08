import { MI007_SUPPORT_KNOWLEDGE_BASE } from './knowledgeBase';
import { getDynamicSupportKnowledgeDocs } from './learnedKnowledge';
import type { RagDocument, RagMatch, SupportCitation } from './types';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as',
  'it', 'this', 'that', 'these', 'those', 'i', 'me', 'my', 'we', 'our',
  'you', 'your', 'can', 'could', 'would', 'should', 'do', 'does', 'did',
  'how', 'what', 'where', 'when', 'why', 'please', 'help', 'about', 'and', 'or',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\-\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function toBigrams(tokens: string[]): string[] {
  const grams: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    grams.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return grams;
}

function buildDocText(doc: RagDocument): string {
  return `${doc.title} ${doc.section} ${doc.tags.join(' ')} ${doc.content}`;
}

/**
 * Hybrid RAG Retriever (BM25 lexical + TF-IDF n-gram cosine similarity fused via weighted RRF).
 * Designed with the same contract as PostgreSQL (pgvector + tsvector) so production DB
 * can drop in behind `retrieveSupportKnowledge()` without changing orchestrator callers.
 */
export function retrieveSupportKnowledge(
  query: string,
  options?: { topK?: number; minScore?: number }
): RagMatch[] {
  const topK = options?.topK ?? 3;
  const minScore = options?.minScore ?? 0.12;
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];

  const docs = [...MI007_SUPPORT_KNOWLEDGE_BASE, ...getDynamicSupportKnowledgeDocs()];
  const N = docs.length;

  const docTokenLists = docs.map((d) => tokenize(buildDocText(d)));
  const docBigramLists = docTokenLists.map(toBigrams);
  const avgDocLen =
    docTokenLists.reduce((sum, list) => sum + list.length, 0) / Math.max(N, 1);

  // Document frequency for BM25
  const df = new Map<string, number>();
  for (const tokens of docTokenLists) {
    const unique = new Set(tokens);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  // Document frequency for TF-IDF bigrams
  const bigramDf = new Map<string, number>();
  for (const grams of docBigramLists) {
    const unique = new Set(grams);
    for (const g of unique) {
      bigramDf.set(g, (bigramDf.get(g) || 0) + 1);
    }
  }

  const qBigrams = toBigrams(qTokens);
  const qVec = new Map<string, number>();
  for (const g of qBigrams) {
    const idf = Math.log((N + 1) / ((bigramDf.get(g) || 0) + 1)) + 1;
    qVec.set(g, (qVec.get(g) || 0) + idf);
  }
  const qNorm = Math.sqrt(
    Array.from(qVec.values()).reduce((acc, v) => acc + v * v, 0)
  );

  const k1 = 1.5;
  const b = 0.75;

  const rawScored = docs.map((doc, idx) => {
    const dTokens = docTokenLists[idx];
    const dLen = Math.max(dTokens.length, 1);

    // 1. BM25 lexical score
    const tf = new Map<string, number>();
    for (const t of dTokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
    }
    let bm25 = 0;
    for (const qt of qTokens) {
      const f = tf.get(qt) || 0;
      if (f === 0) continue;
      const docFreq = df.get(qt) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      bm25 += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + b * (dLen / avgDocLen)));
    }

    // Tag exact boost
    const tagSet = new Set(doc.tags.map((t) => t.toLowerCase()));
    let tagHits = 0;
    for (const qt of qTokens) {
      if (tagSet.has(qt)) tagHits += 1;
    }
    bm25 += tagHits * 0.65;

    // 2. Semantic TF-IDF n-gram cosine similarity
    const dVec = new Map<string, number>();
    for (const g of docBigramLists[idx]) {
      const idf = Math.log((N + 1) / ((bigramDf.get(g) || 0) + 1)) + 1;
      dVec.set(g, (dVec.get(g) || 0) + idf);
    }
    let dot = 0;
    for (const [g, qWeight] of qVec.entries()) {
      const dWeight = dVec.get(g);
      if (dWeight) dot += qWeight * dWeight;
    }
    const dNorm = Math.sqrt(
      Array.from(dVec.values()).reduce((acc, v) => acc + v * v, 0)
    );
    const vectorScore = qNorm > 0 && dNorm > 0 ? dot / (qNorm * dNorm) : 0;

    return { doc, bm25, vectorScore };
  });

  const matches: RagMatch[] = rawScored
    .map((s) => {
      // Absolute BM25 saturation (avoids single-word false-positive inflation from relative maxBm25)
      const satBm25 = s.bm25 > 0 ? 1 - Math.exp(-s.bm25 / 3.2) : 0;
      const hybridScore =
        s.bm25 < 0.8 && s.vectorScore < 0.08
          ? 0
          : Number((0.6 * satBm25 + 0.4 * s.vectorScore).toFixed(4));
      return {
        doc: s.doc,
        bm25Score: Number(s.bm25.toFixed(4)),
        vectorScore: Number(s.vectorScore.toFixed(4)),
        hybridScore,
      };
    })
    .filter((m) => m.hybridScore >= minScore)
    .sort((a, b) => b.hybridScore - a.hybridScore)
    .slice(0, topK);

  return matches;
}

export function toCitations(matches: RagMatch[]): SupportCitation[] {
  return matches.map((m) => ({
    id: m.doc.id,
    title: m.doc.title,
    category: m.doc.category,
    section: m.doc.section,
    url: m.doc.url,
    score: m.hybridScore,
  }));
}
