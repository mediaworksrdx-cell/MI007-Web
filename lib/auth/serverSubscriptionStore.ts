import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, StoredUserRecord, toPublicUser, PublicUserProfile } from './serverAuth';
import type { ActiveSubscriptionRecord, SubscriptionTier, TierLimits } from './subscriptionAccess';
import { getAppDb } from '@/lib/db/sqlite';

export type PaidPlanId = 'PULSE' | 'PRO' | 'MASTER_PRO';
export type BillingCycle = 'MONTHLY' | 'ANNUAL';

export interface PlanDefinition {
  id: PaidPlanId;
  name: string;
  tierLabel: string;
  monthlyInr: number;
  limits: TierLimits;
}

export const FREE_LOOK_IN_DAYS = 15;

export const LOCKED_TIER_LIMITS: TierLimits = {
  maxPortfolioTrades: 0,
  allowUnlimitedBacktest: false,
  allowOptionsAlgorithm: false,
  allowFullStrategyBuilder: false,
  allowLiveHistoricalToi: false,
  allowWhatsappEmailAlerts: false,
  feedMode: 'DELAYED_15M',
};

export const TRIAL_TIER_LIMITS: TierLimits = {
  maxPortfolioTrades: 999,
  allowUnlimitedBacktest: true,
  allowOptionsAlgorithm: true,
  allowFullStrategyBuilder: true,
  allowLiveHistoricalToi: true,
  allowWhatsappEmailAlerts: true,
  feedMode: 'LIVE',
};

export const MI007_PLANS: Record<PaidPlanId, PlanDefinition> = {
  PULSE: {
    id: 'PULSE',
    name: 'MI-007 Market Pulse (Pulse Basic)',
    tierLabel: 'MARKET PULSE (Pulse Basic)',
    monthlyInr: 599,
    limits: {
      maxPortfolioTrades: 4,
      allowUnlimitedBacktest: false,
      allowOptionsAlgorithm: false,
      allowFullStrategyBuilder: false,
      allowLiveHistoricalToi: false,
      allowWhatsappEmailAlerts: false,
      feedMode: 'LIVE',
    },
  },
  PRO: {
    id: 'PRO',
    name: 'MI-007 Market Pro (Edge Pro)',
    tierLabel: 'MARKET PRO (Edge Pro)',
    monthlyInr: 999,
    limits: {
      maxPortfolioTrades: 8,
      allowUnlimitedBacktest: false,
      allowOptionsAlgorithm: false,
      allowFullStrategyBuilder: true,
      allowLiveHistoricalToi: false,
      allowWhatsappEmailAlerts: true,
      feedMode: 'LIVE',
    },
  },
  MASTER_PRO: {
    id: 'MASTER_PRO',
    name: 'MI-007 Market Master Pro (Ultra Alpha)',
    tierLabel: 'MARKET MASTER PRO (Ultra Alpha)',
    monthlyInr: 1299,
    limits: {
      maxPortfolioTrades: 999,
      allowUnlimitedBacktest: true,
      allowOptionsAlgorithm: true,
      allowFullStrategyBuilder: true,
      allowLiveHistoricalToi: true,
      allowWhatsappEmailAlerts: true,
      feedMode: 'LIVE',
    },
  },
};

export const TIER_RANK: Record<SubscriptionTier, number> = {
  GUEST: 0,
  UNSUBSCRIBED: 0,
  TRIAL: 1,
  PULSE: 2,
  PRO: 3,
  MASTER_PRO: 4,
};

export function isValidPaidPlanId(value: unknown): value is PaidPlanId {
  return value === 'PULSE' || value === 'PRO' || value === 'MASTER_PRO';
}

export function isValidBillingCycle(value: unknown): value is BillingCycle {
  return value === 'MONTHLY' || value === 'ANNUAL';
}

export interface PlanPriceBreakdown {
  grossInr: number;
  afterAnnualInr: number;
  discountedBaseInr: number;
  gstInr: number;
  totalInr: number;
  amountPaise: number;
}

export function calculatePlanPricing(
  planId: PaidPlanId,
  billingCycle: BillingCycle,
  applyLaunchOffer: boolean
): PlanPriceBreakdown {
  const plan = MI007_PLANS[planId];
  const months = billingCycle === 'ANNUAL' ? 12 : 1;
  const grossInr = plan.monthlyInr * months;
  const afterAnnualInr = grossInr;
  const discountedBaseInr = applyLaunchOffer ? Math.round(grossInr * 0.9) : grossInr;
  const gstInr = Math.round(discountedBaseInr * 0.18);
  const totalInr = discountedBaseInr + gstInr;
  return {
    grossInr,
    afterAnnualInr,
    discountedBaseInr,
    gstInr,
    totalInr,
    amountPaise: totalInr * 100,
  };
}

// ── Persistent Server Store (Atomic JSON + In-Memory Cache) ─────────────────

export interface StoredPaymentOrder {
  orderId: string;
  userId: string;
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  applyLaunchOffer: boolean;
  mode: 'LIVE' | 'DEMO';
  status: 'CREATED' | 'PAID' | 'FAILED' | 'REFUNDED';
  paymentId?: string;
  createdAt: string;
  paidAt?: string;
  updatedAt: string;
}

export interface ServerSubscriptionRecord extends ActiveSubscriptionRecord {
  userId: string;
  updatedAt: string;
  source: 'TRIAL' | 'VERIFY' | 'WEBHOOK';
  refundedAt?: string;
}

interface ProcessedPaymentEntry {
  paymentId: string;
  orderId: string;
  userId: string;
  processedAt: string;
}

interface TrialClaimEntry {
  userId: string;
  email: string;
  phone: string;
  claimedAt: string;
}

interface SubscriptionStoreData {
  orders: Record<string, StoredPaymentOrder>;
  subscriptions: Record<string, ServerSubscriptionRecord>;
  processedPayments: Record<string, ProcessedPaymentEntry>;
  trialClaims: Record<string, TrialClaimEntry>;
  processedWebhooks: Record<string, string>;
}

const LEGACY_SUBS_FILE_PATH = path.join(process.cwd(), 'data', 'subscriptions.json');
let subsMigrated = false;

function emptyStore(): SubscriptionStoreData {
  return {
    orders: {},
    subscriptions: {},
    processedPayments: {},
    trialClaims: {},
    processedWebhooks: {},
  };
}

function persistStoreToSqlite(store: SubscriptionStoreData): void {
  const db = getAppDb();
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const upsertSub = db.prepare(`
      INSERT OR REPLACE INTO subscriptions (user_id, tier, status, expires_at, data_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const [userId, sub] of Object.entries(store.subscriptions)) {
      upsertSub.run(
        userId,
        sub.planId || 'TRIAL',
        sub.status || 'ACTIVE',
        sub.validUntil || nowIso,
        JSON.stringify(sub),
        nowIso
      );
    }

    const upsertOrder = db.prepare(`
      INSERT OR REPLACE INTO payment_orders (order_id, user_id, status, data_json, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const [orderId, ord] of Object.entries(store.orders)) {
      upsertOrder.run(
        orderId,
        ord.userId || '',
        ord.status || 'CREATED',
        JSON.stringify(ord),
        ord.createdAt || nowIso
      );
    }

    const upsertPay = db.prepare(`
      INSERT OR REPLACE INTO processed_payments (payment_id, order_id, user_id, processed_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const [paymentId, entry] of Object.entries(store.processedPayments)) {
      upsertPay.run(paymentId, entry.orderId || '', entry.userId || '', entry.processedAt || nowIso);
    }

    const upsertTrial = db.prepare(`
      INSERT OR REPLACE INTO trial_claims (claim_key, user_id, email, phone, claimed_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const [claimKey, entry] of Object.entries(store.trialClaims)) {
      upsertTrial.run(claimKey, entry.userId || '', entry.email || '', entry.phone || '', entry.claimedAt || nowIso);
    }

    const upsertWebhook = db.prepare(`
      INSERT OR REPLACE INTO processed_webhooks (event_id, processed_at)
      VALUES (?, ?)
    `);
    for (const [eventId, processedAt] of Object.entries(store.processedWebhooks)) {
      upsertWebhook.run(eventId, processedAt || nowIso);
    }

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

function ensureSubsMigrated(): void {
  if (subsMigrated) return;
  subsMigrated = true;
  try {
    const db = getAppDb();
    const subCount = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM subscriptions`).get()?.cnt || 0);
    const ordCount = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM payment_orders`).get()?.cnt || 0);
    const claimCount = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM trial_claims`).get()?.cnt || 0);
    if (subCount > 0 || ordCount > 0 || claimCount > 0) return;

    if (!fs.existsSync(LEGACY_SUBS_FILE_PATH)) return;
    const raw = fs.readFileSync(LEGACY_SUBS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SubscriptionStoreData>;
    if (!parsed || typeof parsed !== 'object') return;

    persistStoreToSqlite({
      orders: parsed.orders && typeof parsed.orders === 'object' ? parsed.orders : {},
      subscriptions: parsed.subscriptions && typeof parsed.subscriptions === 'object' ? parsed.subscriptions : {},
      processedPayments:
        parsed.processedPayments && typeof parsed.processedPayments === 'object' ? parsed.processedPayments : {},
      trialClaims: parsed.trialClaims && typeof parsed.trialClaims === 'object' ? parsed.trialClaims : {},
      processedWebhooks:
        parsed.processedWebhooks && typeof parsed.processedWebhooks === 'object' ? parsed.processedWebhooks : {},
    });
  } catch (err) {
    console.warn('[serverSubscriptionStore] Legacy subscriptions.json migration warning:', err);
  }
}

function withImmediateTx<T>(fn: (db: ReturnType<typeof getAppDb>) => T): T {
  ensureSubsMigrated();
  const db = getAppDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

function getOrderRow(db: ReturnType<typeof getAppDb>, orderId: string): StoredPaymentOrder | null {
  const row = db.prepare(`SELECT data_json FROM payment_orders WHERE order_id = ? LIMIT 1`).get(orderId);
  if (!row?.data_json) return null;
  try {
    return JSON.parse(String(row.data_json)) as StoredPaymentOrder;
  } catch {
    return null;
  }
}

function getSubscriptionRow(db: ReturnType<typeof getAppDb>, userId: string): ServerSubscriptionRecord | null {
  const row = db.prepare(`SELECT data_json FROM subscriptions WHERE user_id = ? LIMIT 1`).get(userId);
  if (!row?.data_json) return null;
  try {
    return JSON.parse(String(row.data_json)) as ServerSubscriptionRecord;
  } catch {
    return null;
  }
}

function getProcessedPaymentRow(db: ReturnType<typeof getAppDb>, paymentId: string): ProcessedPaymentEntry | null {
  const row = db
    .prepare(`SELECT payment_id, order_id, user_id, processed_at FROM processed_payments WHERE payment_id = ? LIMIT 1`)
    .get(paymentId);
  if (!row) return null;
  return {
    paymentId: String(row.payment_id),
    orderId: String(row.order_id),
    userId: String(row.user_id),
    processedAt: String(row.processed_at),
  };
}

function hasTrialClaimRow(db: ReturnType<typeof getAppDb>, keys: string[]): boolean {
  if (keys.length === 0) return false;
  const placeholders = keys.map(() => '?').join(', ');
  const row = db
    .prepare(`SELECT 1 AS found FROM trial_claims WHERE claim_key IN (${placeholders}) LIMIT 1`)
    .get(...keys);
  return Boolean(row);
}

// ── Timing-Safe Razorpay Signature Verification ─────────────────────────────

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexEqual(expected, signature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');
  return timingSafeHexEqual(expected, signature);
}

// ── Order & Payment Lifecycle ───────────────────────────────────────────────

export function recordPendingOrder(input: Omit<StoredPaymentOrder, 'status' | 'createdAt' | 'updatedAt'>): StoredPaymentOrder {
  const now = new Date().toISOString();
  const order: StoredPaymentOrder = {
    ...input,
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
  };
  withImmediateTx((db) => {
    db.prepare(
      `INSERT OR REPLACE INTO payment_orders (order_id, user_id, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(order.orderId, order.userId, order.status, JSON.stringify(order), order.createdAt);
  });
  invalidateSubscriptionAccessCache(order.userId);
  return order;
}

export function findOrderById(orderId: string): StoredPaymentOrder | null {
  if (!orderId) return null;
  ensureSubsMigrated();
  return getOrderRow(getAppDb(), orderId);
}

const USER_ORDERS_CACHE = new Map<string, { value: StoredPaymentOrder[]; expiresAt: number }>();
const USER_ORDERS_CACHE_TTL_MS = 15_000;

export function listOrdersForUser(userId: string, limit = 20): StoredPaymentOrder[] {
  const cacheKey = `${userId}:${limit}`;
  const now = Date.now();
  const cached = USER_ORDERS_CACHE.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  ensureSubsMigrated();
  const orders: StoredPaymentOrder[] = [];
  const rows = getAppDb()
    .prepare(
      `SELECT data_json FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, limit);
  for (const r of rows) {
    try {
      orders.push(JSON.parse(String(r.data_json)) as StoredPaymentOrder);
    } catch {}
  }

  if (USER_ORDERS_CACHE.size > 10_000) USER_ORDERS_CACHE.clear();
  USER_ORDERS_CACHE.set(cacheKey, { value: orders, expiresAt: now + USER_ORDERS_CACHE_TTL_MS });
  return orders;
}

export interface ActivatePaidOrderResult {
  ok: boolean;
  code?: 'ORDER_NOT_FOUND' | 'USER_MISMATCH' | 'REPLAY_PAYMENT' | 'ORDER_REFUNDED';
  error?: string;
  idempotent?: boolean;
  order?: StoredPaymentOrder;
  subscription?: ServerSubscriptionRecord;
}

export function activatePaidOrder(params: {
  orderId: string;
  paymentId: string;
  expectedUserId?: string;
  source: 'VERIFY' | 'WEBHOOK';
}): ActivatePaidOrderResult {
  const { orderId, paymentId, expectedUserId, source } = params;

  const result = withImmediateTx<ActivatePaidOrderResult>((db) => {
    const order = getOrderRow(db, orderId);

    if (!order) {
      return { ok: false, code: 'ORDER_NOT_FOUND', error: 'Order not found on server.' };
    }

    if (expectedUserId && order.userId !== expectedUserId) {
      return { ok: false, code: 'USER_MISMATCH', error: 'Order does not belong to the authenticated user.' };
    }

    if (order.status === 'REFUNDED') {
      return { ok: false, code: 'ORDER_REFUNDED', error: 'Order has already been refunded.' };
    }

    // Replay & idempotency check
    const existingPayment = getProcessedPaymentRow(db, paymentId);
    if (existingPayment) {
      if (existingPayment.orderId !== orderId || existingPayment.userId !== order.userId) {
        return { ok: false, code: 'REPLAY_PAYMENT', error: 'Payment ID has already been used for a different order.' };
      }
      const existingSub = getSubscriptionRow(db, order.userId);
      if (existingSub) {
        return { ok: true, idempotent: true, order, subscription: existingSub };
      }
    }

    if (order.status === 'PAID' && order.paymentId && order.paymentId !== paymentId) {
      return { ok: false, code: 'REPLAY_PAYMENT', error: 'Order is already paid with a different payment ID.' };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const durationDays = order.billingCycle === 'ANNUAL' ? 365 : 30;
    const durationMs = durationDays * 86_400_000;

    // Preserve remaining paid time when renewing/upgrading an active paid subscription
    const currentSub = getSubscriptionRow(db, order.userId);
    let baseStartMs = nowMs;
    if (
      currentSub &&
      currentSub.status === 'ACTIVE' &&
      currentSub.planId !== 'TRIAL' &&
      currentSub.validUntil
    ) {
      const existingEndMs = new Date(currentSub.validUntil).getTime();
      if (Number.isFinite(existingEndMs) && existingEndMs > nowMs) {
        baseStartMs = existingEndMs;
      }
    }

    const validUntil = new Date(baseStartMs + durationMs).toISOString();

    order.status = 'PAID';
    order.paymentId = paymentId;
    order.paidAt = order.paidAt || nowIso;
    order.updatedAt = nowIso;

    const subRecord: ServerSubscriptionRecord = {
      userId: order.userId,
      planId: order.planId,
      billingCycle: order.billingCycle,
      paymentId,
      orderId: order.orderId,
      status: 'ACTIVE',
      activatedAt: nowIso,
      validUntil,
      updatedAt: nowIso,
      source,
    };

    db.prepare(
      `INSERT OR REPLACE INTO payment_orders (order_id, user_id, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(order.orderId, order.userId, order.status, JSON.stringify(order), order.createdAt || nowIso);

    db.prepare(
      `INSERT OR REPLACE INTO subscriptions (user_id, tier, status, expires_at, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(order.userId, subRecord.planId, subRecord.status, subRecord.validUntil, JSON.stringify(subRecord), nowIso);

    db.prepare(
      `INSERT OR REPLACE INTO processed_payments (payment_id, order_id, user_id, processed_at)
       VALUES (?, ?, ?, ?)`
    ).run(paymentId, order.orderId, order.userId, nowIso);

    return { ok: true, idempotent: false, order, subscription: subRecord };
  });

  if (result.ok && !result.idempotent && result.order) {
    invalidateSubscriptionAccessCache(result.order.userId);
  }
  return result;
}

export function markOrderFailed(orderId: string, paymentId?: string): boolean {
  const affectedUserId = withImmediateTx<string | null>((db) => {
    const order = getOrderRow(db, orderId);
    if (!order || order.status === 'PAID' || order.status === 'REFUNDED') return null;
    order.status = 'FAILED';
    if (paymentId) order.paymentId = paymentId;
    order.updatedAt = new Date().toISOString();
    db.prepare(
      `INSERT OR REPLACE INTO payment_orders (order_id, user_id, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(order.orderId, order.userId, order.status, JSON.stringify(order), order.createdAt || order.updatedAt);
    return order.userId;
  });
  if (!affectedUserId) return false;
  invalidateSubscriptionAccessCache(affectedUserId);
  return true;
}

export function markPaymentRefunded(paymentId: string): boolean {
  if (!paymentId) return false;
  const affectedUserId = withImmediateTx<string | null>((db) => {
    const paymentEntry = getProcessedPaymentRow(db, paymentId);
    let order: StoredPaymentOrder | null = paymentEntry ? getOrderRow(db, paymentEntry.orderId) : null;
    if (!order) {
      const rows = db.prepare(`SELECT data_json FROM payment_orders`).all();
      for (const r of rows) {
        try {
          const parsed = JSON.parse(String(r.data_json)) as StoredPaymentOrder;
          if (parsed.paymentId === paymentId) {
            order = parsed;
            break;
          }
        } catch {}
      }
    }
    if (!order) return null;

    const nowIso = new Date().toISOString();
    order.status = 'REFUNDED';
    order.updatedAt = nowIso;

    db.prepare(
      `INSERT OR REPLACE INTO payment_orders (order_id, user_id, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(order.orderId, order.userId, order.status, JSON.stringify(order), order.createdAt || nowIso);

    const sub = getSubscriptionRow(db, order.userId);
    if (sub && (sub.paymentId === paymentId || sub.orderId === order.orderId)) {
      sub.status = 'EXPIRED';
      sub.refundedAt = nowIso;
      sub.updatedAt = nowIso;
      db.prepare(
        `INSERT OR REPLACE INTO subscriptions (user_id, tier, status, expires_at, data_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(order.userId, sub.planId || 'TRIAL', sub.status, sub.validUntil || nowIso, JSON.stringify(sub), nowIso);
    }

    return order.userId;
  });

  if (!affectedUserId) return false;
  invalidateSubscriptionAccessCache(affectedUserId);
  return true;
}

export function isWebhookEventProcessed(eventId: string): boolean {
  if (!eventId) return false;
  ensureSubsMigrated();
  const row = getAppDb()
    .prepare(`SELECT 1 AS found FROM processed_webhooks WHERE event_id = ? LIMIT 1`)
    .get(eventId);
  return Boolean(row);
}

export function markWebhookEventProcessed(eventId: string): void {
  if (!eventId) return;
  const nowIso = new Date().toISOString();
  withImmediateTx((db) => {
    db.prepare(
      `INSERT OR REPLACE INTO processed_webhooks (event_id, processed_at)
       VALUES (?, ?)`
    ).run(eventId, nowIso);

    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM processed_webhooks`).get() as { cnt?: number } | undefined;
    if (Number(countRow?.cnt || 0) > 5000) {
      db.prepare(
        `DELETE FROM processed_webhooks
         WHERE event_id NOT IN (
           SELECT event_id FROM processed_webhooks ORDER BY processed_at DESC LIMIT 4000
         )`
      ).run();
    }
  });
}

// ── Server-Side Trial Claims (Permanent Normalized Hashed Registry) ─────────

/**
 * Normalizes an email address for anti-abuse trial deduplication:
 * - Trims and lowercases
 * - Ignores synthetic internal placeholder addresses (`@mi007.terminal`)
 * - Normalizes `googlemail.com` -> `gmail.com`
 * - Strips `+alias` tags from the local part
 * - Strips `.` dots from the local part on Gmail/Googlemail addresses
 */
export function normalizeEmailForTrial(email: string | undefined | null): string {
  const raw = (email || '').trim().toLowerCase();
  if (!raw || raw.endsWith('@mi007.terminal')) return '';
  const atIdx = raw.lastIndexOf('@');
  if (atIdx <= 0 || atIdx >= raw.length - 1) return '';

  let local = raw.slice(0, atIdx);
  let domain = raw.slice(atIdx + 1);
  if (!local || !domain || !domain.includes('.')) return '';

  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }

  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }

  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }

  if (!local) return '';
  return `${local}@${domain}`;
}

export function normalizePhoneForTrial(phone: string | undefined | null): string {
  const digits = (phone || '').replace(/\D/g, '').replace(/^00/, '');
  return digits.length >= 8 ? digits : '';
}

export function hashTrialIdentifier(
  kind: 'user' | 'email' | 'phone' | 'oauth',
  normalizedValue: string
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`mi007:trial:v1:${kind}:${normalizedValue}`)
    .digest('hex');
  return `${kind}_h:${digest}`;
}

export function isUserIdentityVerified(
  user: Pick<StoredUserRecord, 'emailVerified' | 'phoneVerified'>
): boolean {
  return Boolean(user.emailVerified) || Boolean(user.phoneVerified);
}

type TrialUserInput = Pick<
  StoredUserRecord,
  'id' | 'email' | 'emailVerified' | 'phone' | 'phoneVerified' | 'oauthSub'
>;

function trialClaimWriteKeysForUser(user: TrialUserInput, oauthSubOverride?: string): string[] {
  const keys = new Set<string>();
  if (user.id) {
    keys.add(hashTrialIdentifier('user', user.id));
  }
  const normalizedEmail = normalizeEmailForTrial(user.email);
  if (user.emailVerified && normalizedEmail) {
    keys.add(hashTrialIdentifier('email', normalizedEmail));
  }
  const normalizedPhone = normalizePhoneForTrial(user.phone);
  if (user.phoneVerified && normalizedPhone) {
    keys.add(hashTrialIdentifier('phone', normalizedPhone));
  }
  const oauthSub = (oauthSubOverride || user.oauthSub || '').trim();
  if (oauthSub) {
    keys.add(hashTrialIdentifier('oauth', oauthSub));
  }
  return Array.from(keys);
}

function trialClaimLookupKeysForUser(user: TrialUserInput, oauthSubOverride?: string): string[] {
  const keys = new Set<string>(trialClaimWriteKeysForUser(user, oauthSubOverride));
  if (user.id) {
    keys.add(`id:${user.id}`); // Legacy plaintext key compatibility
  }
  const rawEmail = (user.email || '').trim().toLowerCase();
  const normalizedEmail = normalizeEmailForTrial(user.email);
  if (normalizedEmail) {
    keys.add(hashTrialIdentifier('email', normalizedEmail));
    keys.add(`email:${normalizedEmail}`); // Legacy compatibility
  }
  if (rawEmail && !rawEmail.endsWith('@mi007.terminal')) {
    keys.add(`email:${rawEmail}`); // Legacy compatibility
  }
  const normalizedPhone = normalizePhoneForTrial(user.phone);
  if (user.phoneVerified && normalizedPhone) {
    keys.add(`phone:${normalizedPhone}`); // Legacy compatibility
  }
  return Array.from(keys);
}

export function hasUserClaimedTrial(user: TrialUserInput): boolean {
  ensureSubsMigrated();
  return hasTrialClaimRow(getAppDb(), trialClaimLookupKeysForUser(user));
}

export type ClaimTrialResult =
  | { ok: true; subscription: ServerSubscriptionRecord }
  | {
      ok: false;
      code: 'VERIFICATION_REQUIRED' | 'TRIAL_ALREADY_CLAIMED' | 'ALREADY_SUBSCRIBED';
      error: string;
    };

export function claimServerFreeTrial(
  user: StoredUserRecord,
  options?: { oauthSub?: string }
): ClaimTrialResult {
  if (!isUserIdentityVerified(user)) {
    return {
      ok: false,
      code: 'VERIFICATION_REQUIRED',
      error:
        'Please verify your email or phone number (via Google Sign-In or OTP) before activating your 15-day free trial.',
    };
  }

  const lookupKeys = trialClaimLookupKeysForUser(user, options?.oauthSub);
  const writeKeys = trialClaimWriteKeysForUser(user, options?.oauthSub);

  const result = withImmediateTx<ClaimTrialResult>((db) => {
    if (hasTrialClaimRow(db, lookupKeys)) {
      return {
        ok: false,
        code: 'TRIAL_ALREADY_CLAIMED',
        error: 'Free 15-day look-in trial has already been claimed for this email, phone, or account.',
      };
    }

    const existing = getSubscriptionRow(db, user.id);
    if (existing && existing.status === 'ACTIVE' && new Date(existing.validUntil).getTime() > Date.now()) {
      return {
        ok: false,
        code: 'ALREADY_SUBSCRIBED',
        error: 'An active subscription is already present on this account.',
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const validUntil = new Date(nowMs + FREE_LOOK_IN_DAYS * 86_400_000).toISOString();

    const sub: ServerSubscriptionRecord = {
      userId: user.id,
      planId: 'TRIAL',
      billingCycle: 'TRIAL_15D',
      paymentId: `trial_${nowMs.toString(36)}`,
      status: 'ACTIVE',
      activatedAt: nowIso,
      validUntil,
      updatedAt: nowIso,
      source: 'TRIAL',
    };

    db.prepare(
      `INSERT OR REPLACE INTO subscriptions (user_id, tier, status, expires_at, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(user.id, sub.planId, sub.status, sub.validUntil, JSON.stringify(sub), nowIso);

    // Store ONLY irreversible hashed keys in the permanent anti-abuse registry (no plaintext PII)
    const upsertTrial = db.prepare(
      `INSERT OR REPLACE INTO trial_claims (claim_key, user_id, email, phone, claimed_at)
       VALUES (?, ?, '', '', ?)`
    );
    const hashedUserId = hashTrialIdentifier('user', user.id);
    for (const k of writeKeys) {
      upsertTrial.run(k, hashedUserId, nowIso);
    }

    return { ok: true, subscription: sub };
  });

  if (result.ok) {
    invalidateSubscriptionAccessCache(user.id);
  }
  return result;
}

// ── Server-Side Entitlement Evaluation & API Route Guard ────────────────────

export interface ServerSubscriptionAccessState {
  tier: SubscriptionTier;
  tierLabel: string;
  isSignedIn: boolean;
  hasClaimedTrial: boolean;
  isTrialActive: boolean;
  isTrialExpired: boolean;
  isLockedOut: boolean;
  daysRemaining: number;
  user: PublicUserProfile | null;
  subscription: ActiveSubscriptionRecord | null;
  limits: TierLimits;
}

const SUB_ACCESS_CACHE = new Map<string, { value: ServerSubscriptionAccessState; expiresAt: number }>();
const SUB_ACCESS_CACHE_TTL_MS = 15_000;

export function invalidateSubscriptionAccessCache(userId?: string): void {
  if (!userId) {
    SUB_ACCESS_CACHE.clear();
    USER_ORDERS_CACHE.clear();
  } else {
    SUB_ACCESS_CACHE.delete(userId);
    for (const k of USER_ORDERS_CACHE.keys()) {
      if (k.startsWith(`${userId}:`)) USER_ORDERS_CACHE.delete(k);
    }
  }
}

export function evaluateServerSubscriptionForUser(user: StoredUserRecord | null): ServerSubscriptionAccessState {
  if (!user || user.id === 'ACC-DEMO-007') {
    return {
      tier: 'GUEST',
      tierLabel: 'Guest (Sign-In Required)',
      isSignedIn: false,
      hasClaimedTrial: false,
      isTrialActive: false,
      isTrialExpired: false,
      isLockedOut: true,
      daysRemaining: 0,
      user: null,
      subscription: null,
      limits: LOCKED_TIER_LIMITS,
    };
  }

  const cached = SUB_ACCESS_CACHE.get(user.id);
  const nowTs = Date.now();
  if (cached && nowTs < cached.expiresAt) {
    return cached.value;
  }
  if (SUB_ACCESS_CACHE.size > 10_000) {
    SUB_ACCESS_CACHE.clear();
  }

  const result = evaluateServerSubscriptionUncached(user);
  SUB_ACCESS_CACHE.set(user.id, { value: result, expiresAt: nowTs + SUB_ACCESS_CACHE_TTL_MS });
  return result;
}

function evaluateServerSubscriptionUncached(user: StoredUserRecord): ServerSubscriptionAccessState {
  ensureSubsMigrated();
  const db = getAppDb();
  const publicUser = toPublicUser(user);
  const hasClaimedTrial = hasTrialClaimRow(db, trialClaimLookupKeysForUser(user));
  const sub = getSubscriptionRow(db, user.id);

  if (!sub) {
    return {
      tier: 'UNSUBSCRIBED',
      tierLabel: 'No Active Subscription',
      isSignedIn: true,
      hasClaimedTrial,
      isTrialActive: false,
      isTrialExpired: hasClaimedTrial,
      isLockedOut: true,
      daysRemaining: 0,
      user: publicUser,
      subscription: null,
      limits: LOCKED_TIER_LIMITS,
    };
  }

  const publicSub: ActiveSubscriptionRecord = {
    planId: sub.planId,
    billingCycle: sub.billingCycle,
    paymentId: sub.paymentId,
    orderId: sub.orderId,
    status: sub.status,
    activatedAt: sub.activatedAt,
    validUntil: sub.validUntil,
  };

  const msLeft = new Date(sub.validUntil).getTime() - Date.now();
  if (!Number.isFinite(msLeft) || msLeft <= 0 || sub.status === 'EXPIRED') {
    return {
      tier: 'UNSUBSCRIBED',
      tierLabel: sub.planId === 'TRIAL' ? '15-Day Free Trial Expired' : 'Subscription Expired',
      isSignedIn: true,
      hasClaimedTrial: hasClaimedTrial || sub.planId === 'TRIAL',
      isTrialActive: false,
      isTrialExpired: sub.planId === 'TRIAL',
      isLockedOut: true,
      daysRemaining: 0,
      user: publicUser,
      subscription: { ...publicSub, status: 'EXPIRED' },
      limits: LOCKED_TIER_LIMITS,
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(msLeft / 86_400_000));

  if (sub.planId === 'TRIAL') {
    return {
      tier: 'TRIAL',
      tierLabel: `15-Day Free Look-In Trial (${daysRemaining}d left)`,
      isSignedIn: true,
      hasClaimedTrial: true,
      isTrialActive: true,
      isTrialExpired: false,
      isLockedOut: false,
      daysRemaining,
      user: publicUser,
      subscription: publicSub,
      limits: TRIAL_TIER_LIMITS,
    };
  }

  const plan = MI007_PLANS[sub.planId];
  return {
    tier: sub.planId,
    tierLabel: plan.tierLabel,
    isSignedIn: true,
    hasClaimedTrial,
    isTrialActive: false,
    isTrialExpired: false,
    isLockedOut: false,
    daysRemaining,
    user: publicUser,
    subscription: publicSub,
    limits: plan.limits,
  };
}

export function requireActiveSubscription(
  req: NextRequest,
  minTier: SubscriptionTier = 'TRIAL'
): { ok: true; state: ServerSubscriptionAccessState; user: StoredUserRecord } | { ok: false; status: number; error: string } {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  const state = evaluateServerSubscriptionForUser(user);
  if (state.isLockedOut || TIER_RANK[state.tier] < TIER_RANK[minTier]) {
    return {
      ok: false,
      status: 403,
      error: `Active ${minTier} subscription or higher is required.`,
    };
  }
  return { ok: true, state, user };
}

export type BooleanLimitFeature =
  | 'allowUnlimitedBacktest'
  | 'allowOptionsAlgorithm'
  | 'allowFullStrategyBuilder'
  | 'allowLiveHistoricalToi'
  | 'allowWhatsappEmailAlerts';

function hasInternalAdminBypass(req: NextRequest): boolean {
  const secret = process.env.ADMIN_SECRET?.trim() || process.env.TRADE_ENGINE_SECRET?.trim() || '';
  if (!secret) return false;
  const headerSecret = req.headers.get('x-admin-secret')?.trim() || '';
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || '';
  const candidate = headerSecret || bearer;
  if (!candidate) return false;
  return timingSafeHexEqual(candidate, secret);
}

/**
 * Enforces server-side subscription tier & feature gating on paid API routes.
 * Returns `null` when allowed, or a 401/403 `NextResponse` when blocked.
 * Set `DISABLE_SUBSCRIPTION_GATE=true` in env only to bypass in local testing.
 */
export function enforceApiSubscription(
  req: NextRequest,
  options: {
    minTier?: SubscriptionTier;
    feature?: BooleanLimitFeature;
    featureLabel?: string;
  } = {}
): NextResponse | null {
  if (process.env.DISABLE_SUBSCRIPTION_GATE === 'true') return null;
  if (hasInternalAdminBypass(req)) return null;

  const minTier = options.minTier ?? 'TRIAL';
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Authentication required. Please sign in to access this endpoint.',
        code: 'AUTH_REQUIRED',
        upgradeUrl: '/pricing',
      },
      { status: 401 }
    );
  }

  const state = evaluateServerSubscriptionForUser(user);
  const tierDenied = state.isLockedOut || TIER_RANK[state.tier] < TIER_RANK[minTier];
  const featureDenied = Boolean(options.feature && !state.limits[options.feature]);

  if (tierDenied || featureDenied) {
    const label = options.featureLabel || `${minTier} plan or higher`;
    return NextResponse.json(
      {
        ok: false,
        error: `Upgrade required: ${label} is needed for this feature.`,
        code: 'SUBSCRIPTION_REQUIRED',
        requiredTier: minTier,
        currentTier: state.tier,
        upgradeUrl: '/pricing',
      },
      { status: 403 }
    );
  }

  return null;
}
