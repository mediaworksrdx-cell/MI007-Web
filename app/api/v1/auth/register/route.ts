import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  attachSessionCookie,
  findUserByEmail,
  findUserByPhone,
  findUserByVerifiedPhone,
  releaseUnverifiedPhoneClaims,
  hashPassword,
  toPublicUser,
  upsertUser,
} from '@/lib/auth/serverAuth';
import {
  claimServerFreeTrial,
  evaluateServerSubscriptionForUser,
} from '@/lib/auth/serverSubscriptionStore';
import { routeGetStatus } from '@/lib/otp/router';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('auth-register', ip, 10, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many registration attempts. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim().slice(0, 80);
    const phone = String(body.phone || body.mobile || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const challengeId = String(body.challenge_id || body.challengeId || '').trim();

    if (!name || name.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Please enter your full name (minimum 2 characters).' },
        { status: 400 }
      );
    }

    const cleanPhone = phone.replace(/[\s+()\-]/g, '');
    if (!cleanPhone || cleanPhone.length < 8 || cleanPhone.length > 15) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a valid international mobile phone number.' },
        { status: 400 }
      );
    }

    if (!email || !email.includes('@') || !email.includes('.') || email.endsWith('@mi007.terminal')) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    if (!password || password.length < 8) {
      return NextResponse.json(
        { ok: false, error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    // Never trust client-supplied phoneVerified or emailVerified; derive strictly from server-verified OTP challenges
    let phoneVerified = false;
    if (challengeId) {
      const challengeStatus = routeGetStatus(challengeId);
      if (
        challengeStatus &&
        challengeStatus.verified &&
        !challengeStatus.expired &&
        challengeStatus.destination.replace(/[\s+()\-]/g, '') === cleanPhone
      ) {
        phoneVerified = true;
      }
    }

    if (
      findUserByEmail(email) ||
      (phoneVerified ? findUserByVerifiedPhone(cleanPhone) : findUserByPhone(cleanPhone))
    ) {
      // Generic response prevents email and phone enumeration
      return NextResponse.json(
        { ok: false, error: 'Unable to complete registration with the provided details.' },
        { status: 400 }
      );
    }

    if (phoneVerified) releaseUnverifiedPhoneClaims(cleanPhone);

    let emailVerified = false;
    const emailChallengeId = String(body.email_challenge_id || body.emailChallengeId || '').trim();
    if (emailChallengeId) {
      const emailStatus = routeGetStatus(emailChallengeId);
      if (
        emailStatus &&
        emailStatus.verified &&
        !emailStatus.expired &&
        emailStatus.channel === 'email' &&
        emailStatus.destination.trim().toLowerCase() === email
      ) {
        emailVerified = true;
      }
    }

    const userId = `USR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const deskId = `DESK-${crypto.randomInt(100, 1000)}`;

    const record = upsertUser({
      id: userId,
      name,
      email,
      emailVerified,
      phone: phone.startsWith('+') ? phone : `+${cleanPhone}`,
      phoneVerified,
      role: 'Pro Trader',
      deskId,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(),
    });

    // Automatically start 15-day free look-in trial only for verified, eligible new signups
    const trialResult = claimServerFreeTrial(record);
    const access = evaluateServerSubscriptionForUser(record);

    const publicUser = toPublicUser(record);
    const message = trialResult.ok
      ? 'Account registered successfully with 15-day free trial.'
      : trialResult.code === 'VERIFICATION_REQUIRED'
        ? 'Account registered successfully. Verify your email or phone via OTP to activate your 15-day free trial.'
        : 'Account registered successfully.';

    const res = NextResponse.json({
      ok: true,
      message,
      trialActivated: trialResult.ok,
      trialStatusCode: trialResult.ok ? 'ACTIVATED' : trialResult.code,
      user: publicUser,
      subscription: access.subscription,
      access,
    });
    attachSessionCookie(res, publicUser);
    return res;
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Registration failed.' },
      { status: 500 }
    );
  }
}
