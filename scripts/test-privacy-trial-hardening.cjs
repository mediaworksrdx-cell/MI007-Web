// Regression tests for Item 11 (Support Data Purge on Account Deletion)
// and Item 12 (Verified Identity Gating + Permanent Normalized Hashed Trial Registry).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.OTP_SECRET = 'test-otp-secret-0123456789abcdef';
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.MI007_SUPPORT_DISABLE_UPSTREAM = '1';

const { NextRequest } = require('next/server');
const registerRoute = require('@/app/api/v1/auth/register/route.ts');
const loginRoute = require('@/app/api/v1/auth/login/route.ts');
const googleRoute = require('@/app/api/v1/auth/google/route.ts');
const otpVerifyRoute = require('@/app/api/v1/otp/verify/route.ts');
const trialRoute = require('@/app/api/v1/subscription/trial/route.ts');
const accountRoute = require('@/app/api/v1/user/account/route.ts');
const { getAppDb } = require('@/lib/db/sqlite.ts');
const { createOtpChallenge } = require('@/lib/otp/engine.ts');
const { normalizeEmailForTrial } = require('@/lib/auth/serverSubscriptionStore.ts');
const { runSupportOrchestrator } = require('@/lib/support/orchestrator.ts');
const {
  getLatestUserConversation,
  getThreeTierUserMemory,
} = require('@/lib/support/memoryStore.ts');
const { getSupportSession } = require('@/lib/support/sessionStore.ts');
const { listUserSupportTickets } = require('@/lib/support/ticketAgent.ts');

const origCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mi007-privacy-trial-'));
process.chdir(tmp);

let ipCounter = 0;
async function postJson(route, body, cookieToken) {
  const headers = {
    'content-type': 'application/json',
    'x-real-ip': `10.10.0.${++ipCounter}`,
  };
  if (cookieToken) headers.cookie = `mi007_session=${cookieToken}`;
  const req = new NextRequest('http://localhost/api', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const res = await route.POST(req);
  return {
    status: res.status,
    body: await res.json(),
    token: res.cookies.get('mi007_session')?.value,
  };
}

async function deleteAccount(cookieToken) {
  const req = new NextRequest('http://localhost/api/v1/user/account', {
    method: 'DELETE',
    headers: {
      cookie: `mi007_session=${cookieToken}`,
      'x-real-ip': `10.10.0.${++ipCounter}`,
    },
  });
  const res = await accountRoute.DELETE(req);
  return { status: res.status, body: await res.json() };
}

const tests = {
  async 'normalizeEmailForTrial strips Gmail dots, +alias, and normalizes googlemail.com'() {
    assert.equal(normalizeEmailForTrial('Alice.Smith+promo1@gmail.com'), 'alicesmith@gmail.com');
    assert.equal(normalizeEmailForTrial('a.l.i.c.e.smith+test2@googlemail.com'), 'alicesmith@gmail.com');
    assert.equal(normalizeEmailForTrial('Trader+vip@outlook.com'), 'trader@outlook.com');
    assert.equal(normalizeEmailForTrial('15550000001.abc123@mi007.terminal'), '');
  },

  async 'Item 11: account deletion purges support chats, 3-tier memory, tickets, approvals, and session cache without touching other users'() {
    const u1 = await postJson(registerRoute, {
      name: 'Alice Support',
      email: 'alice.support@example.com',
      phone: '+15550101001',
      password: 'password123',
    });
    const u2 = await postJson(registerRoute, {
      name: 'Bob Support',
      email: 'bob.support@example.com',
      phone: '+15550101002',
      password: 'password123',
    });
    assert.equal(u1.status, 200);
    assert.equal(u2.status, 200);

    const uid1 = u1.body.user.id;
    const uid2 = u2.body.user.id;

    // Seed conversations, 3-tier memory, ticket, and human-approval escalation for u1
    const chat1 = await runSupportOrchestrator({
      query: 'How do I set up WhatsApp SMC alerts for NIFTY and NASDAQ?',
      user: { authenticated: true, userId: uid1, role: 'TRADER' },
    });
    await runSupportOrchestrator({
      query: 'Please open a support ticket for NIFTY chart issue',
      sessionId: chat1.sessionId,
      user: { authenticated: true, userId: uid1, role: 'TRADER' },
    });
    await runSupportOrchestrator({
      query: 'Please process a refund for my subscription immediately',
      sessionId: chat1.sessionId,
      user: { authenticated: true, userId: uid1, role: 'TRADER' },
    });

    // Seed support data for u2
    const chat2 = await runSupportOrchestrator({
      query: 'How do I set up Email SMC alerts for US Equities?',
      user: { authenticated: true, userId: uid2, role: 'TRADER' },
    });
    await runSupportOrchestrator({
      query: 'Please open a support ticket for SPY chart issue',
      sessionId: chat2.sessionId,
      user: { authenticated: true, userId: uid2, role: 'TRADER' },
    });

    assert.ok(getLatestUserConversation(uid1), 'u1 conversation exists before delete');
    assert.ok(await getSupportSession(chat1.sessionId), 'u1 cached session exists before delete');
    assert.ok(getThreeTierUserMemory(uid1).profile.length > 0, 'u1 profile memory exists before delete');
    assert.ok(getThreeTierUserMemory(uid1).dailyLogs.length > 0, 'u1 daily memory exists before delete');
    assert.ok(listUserSupportTickets(uid1).length >= 2, 'u1 tickets exist before delete');

    // Delete u1 account
    const del = await deleteAccount(u1.token);
    assert.equal(del.status, 200);
    assert.equal(del.body.success, true);

    // Verify all u1 support data is purged
    assert.equal(getLatestUserConversation(uid1), null, 'u1 conversations deleted');
    assert.equal(await getSupportSession(chat1.sessionId), null, 'u1 cached session purged');
    const mem1 = getThreeTierUserMemory(uid1);
    assert.equal(mem1.profile.length, 0, 'u1 profile memory deleted');
    assert.equal(mem1.longTerm.length, 0, 'u1 long-term memory deleted');
    assert.equal(mem1.dailyLogs.length, 0, 'u1 daily memory deleted');
    assert.equal(listUserSupportTickets(uid1).length, 0, 'u1 tickets deleted');

    const db = getAppDb();
    const u1MsgCount = Number(
      db.prepare(`SELECT COUNT(*) AS cnt FROM support_ticket_messages WHERE sender_id = ?`).get(uid1)?.cnt || 0
    );
    const u1AprCount = Number(
      db.prepare(`SELECT COUNT(*) AS cnt FROM support_approval_requests WHERE user_id = ?`).get(uid1)?.cnt || 0
    );
    assert.equal(u1MsgCount, 0, 'u1 ticket messages deleted');
    assert.equal(u1AprCount, 0, 'u1 approval requests deleted');

    // Verify u2 support data is untouched
    assert.ok(getLatestUserConversation(uid2), 'u2 conversations preserved');
    assert.ok(await getSupportSession(chat2.sessionId), 'u2 cached session preserved');
    assert.ok(listUserSupportTickets(uid2).length >= 1, 'u2 tickets preserved');
  },

  async 'Item 12: unverified signup is blocked from free trial until OTP verified, and Gmail dot/+alias re-signup cannot repeat trial'() {
    // 1. Unverified signup does NOT get a trial
    const signup = await postJson(registerRoute, {
      name: 'Trial Tester',
      email: 'trial.user@gmail.com',
      phone: '+15550202001',
      password: 'password123',
    });
    assert.equal(signup.status, 200);
    assert.equal(signup.body.trialActivated, false);
    assert.equal(signup.body.trialStatusCode, 'VERIFICATION_REQUIRED');
    assert.equal(signup.body.subscription, null);

    // 2. Direct trial API call while unverified returns 403 VERIFICATION_REQUIRED
    const unverifiedClaim = await postJson(trialRoute, {}, signup.token);
    assert.equal(unverifiedClaim.status, 403);
    assert.equal(unverifiedClaim.body.code, 'VERIFICATION_REQUIRED');

    // 3. Complete email OTP verification while signed in
    const emailOtp = createOtpChallenge({ destination: 'trial.user@gmail.com', channel: 'email' });
    const verifyRes = await postJson(
      otpVerifyRoute,
      { challenge_id: emailOtp.challengeId, otp: emailOtp.rawOtp, destination: 'trial.user@gmail.com' },
      signup.token
    );
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.verified, true);

    // 4. Now trial API succeeds
    const verifiedClaim = await postJson(trialRoute, {}, signup.token);
    assert.equal(verifiedClaim.status, 200);
    assert.equal(verifiedClaim.body.ok, true);
    assert.equal(verifiedClaim.body.subscription.planId, 'TRIAL');

    // Verify trial_claims stores ONLY hashed keys and zero plaintext email/phone
    const db = getAppDb();
    const claimRows = db.prepare(`SELECT claim_key, email, phone FROM trial_claims`).all();
    assert.ok(claimRows.some((r) => String(r.claim_key).startsWith('email_h:')), 'Hashed email claim stored');
    for (const r of claimRows) {
      assert.equal(String(r.email), '', 'No plaintext email in trial_claims');
      assert.equal(String(r.phone), '', 'No plaintext phone in trial_claims');
    }

    // 5. Delete account and recreate with Gmail dotted + "+alias" + googlemail.com variant
    const del = await deleteAccount(signup.token);
    assert.equal(del.status, 200);

    const aliasEmail = 't.r.i.a.l.u.s.e.r+repeat99@googlemail.com';
    const aliasOtp = createOtpChallenge({ destination: aliasEmail, channel: 'email' });
    const aliasVerify = await postJson(otpVerifyRoute, {
      challenge_id: aliasOtp.challengeId,
      otp: aliasOtp.rawOtp,
      destination: aliasEmail,
    });
    assert.equal(aliasVerify.status, 200);

    const reSignup = await postJson(registerRoute, {
      name: 'Trial Repeat',
      email: aliasEmail,
      phone: '+15550202999',
      password: 'password123',
      email_challenge_id: aliasOtp.challengeId,
    });
    assert.equal(reSignup.status, 200);
    assert.equal(reSignup.body.trialActivated, false, 'Aliased Gmail re-signup cannot auto-claim trial');
    assert.equal(reSignup.body.trialStatusCode, 'TRIAL_ALREADY_CLAIMED');
    assert.equal(reSignup.body.subscription, null);

    const repeatClaim = await postJson(trialRoute, {}, reSignup.token);
    assert.equal(repeatClaim.status, 409);
    assert.equal(repeatClaim.body.code, 'TRIAL_ALREADY_CLAIMED');
  },

  async 'Item 12: Google OAuth sub prevents repeat trial even with a changed email after account deletion'() {
    global.fetch = async (url) =>
      Response.json(
        String(url).includes('tokeninfo')
          ? { aud: 'test-client' }
          : { sub: 'google-unique-sub-42', email: 'guser1@example.com', email_verified: true, name: 'G User' }
      );
    const first = await postJson(googleRoute, { accessToken: 'tok1' });
    assert.equal(first.status, 200);

    // Delete account
    const del = await deleteAccount(first.token);
    assert.equal(del.status, 200);

    // Sign in with same Google sub but different email
    global.fetch = async (url) =>
      Response.json(
        String(url).includes('tokeninfo')
          ? { aud: 'test-client' }
          : { sub: 'google-unique-sub-42', email: 'guser2-new@example.com', email_verified: true, name: 'G User' }
      );
    const second = await postJson(googleRoute, { accessToken: 'tok2' });
    assert.equal(second.status, 200);

    const repeatClaim = await postJson(trialRoute, {}, second.token);
    assert.equal(repeatClaim.status, 409);
    assert.equal(repeatClaim.body.code, 'TRIAL_ALREADY_CLAIMED');
  },

  async 'Item 12: verified WhatsApp OTP phone prevents repeat trial after account deletion'() {
    const phone = '+919876543210';
    const otp1 = createOtpChallenge({ destination: phone, channel: 'whatsapp' });
    const first = await postJson(loginRoute, {
      type: 'phone_otp',
      phone,
      otp: otp1.rawOtp,
      challenge_id: otp1.challengeId,
    });
    assert.equal(first.status, 200);

    const del = await deleteAccount(first.token);
    assert.equal(del.status, 200);

    const otp2 = createOtpChallenge({ destination: phone, channel: 'whatsapp' });
    const second = await postJson(loginRoute, {
      type: 'phone_otp',
      phone,
      otp: otp2.rawOtp,
      challenge_id: otp2.challengeId,
    });
    assert.equal(second.status, 200);

    const repeatClaim = await postJson(trialRoute, {}, second.token);
    assert.equal(repeatClaim.status, 409);
    assert.equal(repeatClaim.body.code, 'TRIAL_ALREADY_CLAIMED');
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try {
      await fn();
      console.log('PASS', name);
    } catch (e) {
      failed++;
      console.error('FAIL', name, '-', e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e);
    }
  }
  process.chdir(origCwd);
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
  process.exit(failed ? 1 : 0);
})();
