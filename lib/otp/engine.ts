import crypto from 'crypto';
import { getAppDb } from '@/lib/db/sqlite';

export type OtpChannel = 'whatsapp' | 'email';
export type OtpPurpose = 'login' | 'registration' | 'alerts' | 'verification';

export interface OtpChallenge {
  challengeId: string;
  destination: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  hmac: string;
  attempts: number;
  maxAttempts: number;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt: number;
  verified: boolean;
  deliveryLogs: Array<{
    channel: OtpChannel;
    timestamp: number;
    status: 'SENT' | 'FAILED' | 'QUEUED';
    detail?: string;
  }>;
}

// SQLite WAL-backed OTP store (survives server restarts & multi-worker reloads)
function rowToChallenge(row: Record<string, unknown>): OtpChallenge {
  let logs: OtpChallenge['deliveryLogs'] = [];
  try {
    const parsed = JSON.parse(String(row.delivery_logs_json || '[]'));
    if (Array.isArray(parsed)) logs = parsed;
  } catch {}
  return {
    challengeId: String(row.challenge_id),
    destination: String(row.destination),
    channel: String(row.channel) as OtpChannel,
    purpose: String(row.purpose) as OtpPurpose,
    hmac: String(row.hmac),
    attempts: Number(row.attempts) || 0,
    maxAttempts: Number(row.max_attempts) || MAX_ATTEMPTS,
    createdAt: Number(row.created_at) || 0,
    expiresAt: Number(row.expires_at) || 0,
    resendAvailableAt: Number(row.resend_available_at) || 0,
    verified: Number(row.verified) === 1,
    deliveryLogs: logs,
  };
}

function getChallengeById(challengeId: string): OtpChallenge | null {
  if (!challengeId) return null;
  const row = getAppDb()
    .prepare(`SELECT * FROM otp_challenges WHERE challenge_id = ? LIMIT 1`)
    .get(challengeId);
  return row ? rowToChallenge(row) : null;
}

function getLatestChallengeByDestination(destination: string): OtpChallenge | null {
  if (!destination) return null;
  const row = getAppDb()
    .prepare(
      `SELECT * FROM otp_challenges
       WHERE destination = ? AND verified = 0
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(destination);
  return row ? rowToChallenge(row) : null;
}

function deleteChallenge(challengeId: string): void {
  if (!challengeId) return;
  getAppDb().prepare(`DELETE FROM otp_challenges WHERE challenge_id = ?`).run(challengeId);
}

// Ephemeral per-process random secret if OTP_SECRET is unset (never a predictable hardcoded string)
const EPHEMERAL_OTP_SECRET = crypto.randomBytes(32).toString('hex');
const OTP_SECRET = process.env.OTP_SECRET || EPHEMERAL_OTP_SECRET;
const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_ATTEMPTS = 5;

function hashOtp(otp: string, challengeId: string): string {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${challengeId}:${otp}`).digest('hex');
}

export function generateNumericOtp(): string {
  // Cryptographically secure 6-digit numeric OTP (100000..999999 inclusive)
  return crypto.randomInt(100000, 1000000).toString();
}

export function cleanDestination(destination: string, channel: OtpChannel): string {
  if (channel === 'whatsapp') {
    return String(destination || '').trim().replace(/[\s+()\-]/g, '');
  }
  return String(destination || '').trim().toLowerCase();
}

export function formatOtpMessage(otp: string): string {
  return [
    'Market Intelligence - 007 Verification',
    '',
    'Your verification code is:',
    `*${otp}*`,
    '',
    'Valid for 5 minutes.',
    'Do not share this code with anyone.',
    '',
    'MARKET INTELLIGENCE - 007',
    'Synthetix Analytics',
  ].join('\n');
}

export interface CreateChallengeOptions {
  destination: string;
  channel: OtpChannel;
  purpose?: OtpPurpose;
}

export interface CreateChallengeResult {
  challengeId: string;
  destination: string;
  channel: OtpChannel;
  expiresInSeconds: number;
  cooldownSeconds: number;
  rawOtp: string; // Internal only, for delivery bots
  isReuse: boolean;
}

/**
 * Creates or reuses an active OTP challenge for the given destination.
 * If an active, unexpired challenge already exists for the user, reuses the same OTP.
 */
export function createOtpChallenge(options: CreateChallengeOptions): CreateChallengeResult {
  const channel = options.channel;
  const destination = cleanDestination(options.destination, channel);
  const purpose = options.purpose || 'verification';
  const now = Date.now();

  // Prune expired OTP challenges older than 1 hour
  try {
    getAppDb().prepare(`DELETE FROM otp_challenges WHERE expires_at < ?`).run(now - 60 * 60_000);
  } catch {}

  // Check if active challenge exists for this destination
  const existing = getLatestChallengeByDestination(destination);
  if (existing && !existing.verified && now < existing.expiresAt && existing.attempts < existing.maxAttempts) {
    // Cooldown enforcement for resend
    if (now < existing.resendAvailableAt) {
      const remainingCooldown = Math.ceil((existing.resendAvailableAt - now) / 1000);
      throw new Error(`Please wait ${remainingCooldown} seconds before requesting another code.`);
    }

    const freshOtp = generateNumericOtp();
    const nextHmac = hashOtp(freshOtp, existing.challengeId);
    const nextResend = now + RESEND_COOLDOWN_MS;
    const nextExpires = now + OTP_EXPIRY_MS;

    getAppDb()
      .prepare(
        `UPDATE otp_challenges
         SET hmac = ?, channel = ?, resend_available_at = ?, expires_at = ?
         WHERE challenge_id = ?`
      )
      .run(nextHmac, channel, nextResend, nextExpires, existing.challengeId);

    return {
      challengeId: existing.challengeId,
      destination,
      channel,
      expiresInSeconds: Math.ceil(OTP_EXPIRY_MS / 1000),
      cooldownSeconds: Math.ceil(RESEND_COOLDOWN_MS / 1000),
      rawOtp: freshOtp,
      isReuse: true,
    };
  }

  // Create new challenge with opaque high-entropy ID (never embed OTP HMAC in client token)
  const challengeId = `ch_${crypto.randomBytes(16).toString('hex')}`;
  const rawOtp = generateNumericOtp();
  const hmac = hashOtp(rawOtp, challengeId);
  const expiresAt = now + OTP_EXPIRY_MS;
  const resendAvailableAt = now + RESEND_COOLDOWN_MS;

  getAppDb()
    .prepare(
      `INSERT INTO otp_challenges
        (challenge_id, destination, channel, purpose, hmac, attempts, max_attempts, created_at, expires_at, resend_available_at, verified, delivery_logs_json)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, '[]')`
    )
    .run(challengeId, destination, channel, purpose, hmac, MAX_ATTEMPTS, now, expiresAt, resendAvailableAt);

  return {
    challengeId,
    destination,
    channel,
    expiresInSeconds: Math.ceil(OTP_EXPIRY_MS / 1000),
    cooldownSeconds: Math.ceil(RESEND_COOLDOWN_MS / 1000),
    rawOtp,
    isReuse: false,
  };
}

export function recordDeliveryLog(
  challengeId: string,
  channel: OtpChannel,
  status: 'SENT' | 'FAILED' | 'QUEUED',
  detail?: string
): void {
  const challenge = getChallengeById(challengeId);
  if (challenge) {
    challenge.deliveryLogs.push({
      channel,
      timestamp: Date.now(),
      status,
      detail,
    });
    getAppDb()
      .prepare(`UPDATE otp_challenges SET delivery_logs_json = ? WHERE challenge_id = ?`)
      .run(JSON.stringify(challenge.deliveryLogs), challengeId);
  }
}

export interface VerifyResult {
  ok: boolean;
  verified: boolean;
  message: string;
  destination?: string;
  channel?: OtpChannel;
}

export function verifyOtpChallenge(
  challengeId: string,
  inputOtp: string,
  destinationFallback?: string
): VerifyResult {
  const cleanInput = String(inputOtp || '').trim().replace(/[^0-9]/g, '');
  const rawFallback = String(destinationFallback || '').trim();

  // 1. Resolve challenge strictly from SQLite store (prevents replay & attempt-cap bypass)
  let challenge = getChallengeById(challengeId);
  if (!challenge && rawFallback) {
    const fallbackChannel: OtpChannel = rawFallback.includes('@') ? 'email' : 'whatsapp';
    challenge = getLatestChallengeByDestination(cleanDestination(rawFallback, fallbackChannel));
  }

  const now = Date.now();

  if (!challenge) {
    return {
      ok: false,
      verified: false,
      message: 'Challenge not found or has expired. Please request a new code.',
    };
  }

  // Enforce destination binding when caller supplies a destination alongside challengeId
  if (rawFallback) {
    const expectedDest = cleanDestination(rawFallback, challenge.channel);
    if (!expectedDest || challenge.destination !== expectedDest) {
      return {
        ok: false,
        verified: false,
        message: 'Verification code does not match the provided destination.',
      };
    }
  }

  if (challenge.verified) {
    return {
      ok: false,
      verified: false,
      message: 'This OTP has already been used. Please request a new code.',
    };
  }

  if (now > challenge.expiresAt) {
    deleteChallenge(challenge.challengeId);
    return {
      ok: false,
      verified: false,
      message: 'Verification code has expired. Please request a new one.',
    };
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    deleteChallenge(challenge.challengeId);
    return {
      ok: false,
      verified: false,
      message: 'Too many incorrect attempts. For security, this challenge has been locked.',
    };
  }

  challenge.attempts += 1;
  getAppDb()
    .prepare(`UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?`)
    .run(challenge.attempts, challenge.challengeId);

  const candidateHmac = hashOtp(cleanInput, challenge.challengeId);

  // Constant-time comparison to prevent timing attacks
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHmac, 'hex'),
    Buffer.from(challenge.hmac, 'hex')
  );

  if (!match) {
    const remaining = challenge.maxAttempts - challenge.attempts;
    return {
      ok: false,
      verified: false,
      message: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  // Successfully verified — mark verified and consume
  getAppDb()
    .prepare(`UPDATE otp_challenges SET verified = 1 WHERE challenge_id = ?`)
    .run(challenge.challengeId);

  return {
    ok: true,
    verified: true,
    message: 'Verification successful.',
    destination: challenge.destination,
    channel: challenge.channel,
  };
}

export function getChallengeStatus(challengeId: string) {
  const challenge = getChallengeById(challengeId);
  if (!challenge) return null;

  return {
    challengeId: challenge.challengeId,
    destination: challenge.destination,
    channel: challenge.channel,
    purpose: challenge.purpose,
    verified: challenge.verified,
    attempts: challenge.attempts,
    maxAttempts: challenge.maxAttempts,
    expired: Date.now() > challenge.expiresAt,
    expiresAt: new Date(challenge.expiresAt).toISOString(),
    deliveryLogs: challenge.deliveryLogs,
  };
}
