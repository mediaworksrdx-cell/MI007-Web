// Regression: unverified sign-up details must never give access to another person's account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.OTP_SECRET = 'test-otp-secret-0123456789abcdef';
process.env.GOOGLE_CLIENT_ID = 'test-client';

const { NextRequest } = require('next/server');
const register = require('@/app/api/v1/auth/register/route.ts');
const login = require('@/app/api/v1/auth/login/route.ts');
const google = require('@/app/api/v1/auth/google/route.ts');
const auth = require('@/lib/auth/serverAuth.ts');
const { createOtpChallenge, verifyOtpChallenge } = require('@/lib/otp/engine.ts');

// Use a throwaway database
const origCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mi007-auth-'));
process.chdir(tmp);

let n = 0;
async function post(route, body) {
  const req = new NextRequest('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': `10.0.0.${++n}` },
    body: JSON.stringify(body),
  });
  const res = await route.POST(req);
  return { status: res.status, body: await res.json(), token: res.cookies.get('mi007_session')?.value };
}
const sessionUser = (token) =>
  auth.getAuthenticatedUser(new NextRequest('http://localhost/', { headers: { cookie: `mi007_session=${token}` } }));
const signUp = (email, phone, extra = {}) =>
  post(register, { name: 'Test User', email, phone, password: 'password123', ...extra });
const otpLogin = (phone) => {
  const c = createOtpChallenge({ destination: phone, channel: 'whatsapp' });
  return post(login, { type: 'phone_otp', phone, otp: c.rawOtp, challenge_id: c.challengeId });
};
const googleLogin = (email) => {
  global.fetch = async (url) =>
    Response.json(String(url).includes('tokeninfo') ? { aud: 'test-client' } : { email, email_verified: true });
  return post(google, { accessToken: 'x' });
};

const tests = {
  async 'OTP login does not enter an account that only claimed the phone'() {
    const attacker = await signUp('attacker1@example.com', '+15550000001');
    const victim = await otpLogin('+15550000001');
    assert.equal(victim.status, 200);
    assert.notEqual(victim.body.user.id, attacker.body.user.id);
    const again = await post(login, { email: 'attacker1@example.com', password: 'password123' });
    assert.notEqual(again.body.user.id, victim.body.user.id);
    assert.equal(again.body.user.phone, '', 'unverified claim is released');
    assert.equal((await otpLogin('+15550000001')).body.user.id, victim.body.user.id);
  },
  async 'a squatted placeholder email cannot capture a new OTP account'() {
    const attacker = await signUp('15550000002@mi007.terminal', '+15550009992');
    assert.equal(attacker.status, 400);
  },
  async 'Google sign-in removes the previous creator\u2019s password, phone and sessions'() {
    const attacker = await signUp('victim3@example.com', '+15550000003');
    // The creator verified their own phone, but never the email
    await auth.upsertUser({ ...auth.findUserById(attacker.body.user.id), phoneVerified: true });
    const victim = await googleLogin('victim3@example.com');
    assert.equal(victim.status, 200);
    assert.equal(sessionUser(attacker.token), null, 'old session revoked');
    assert.ok(sessionUser(victim.token), 'new session works');
    assert.equal((await post(login, { email: 'victim3@example.com', password: 'password123' })).status, 401);
    const viaPhone = await otpLogin('+15550000003');
    assert.notEqual(viaPhone.body.user.id, victim.body.user.id);
  },
  async 'a verified phone owner can register over an unverified claim'() {
    await signUp('attacker4@example.com', '+15550000004');
    const c = createOtpChallenge({ destination: '+15550000004', channel: 'whatsapp' });
    verifyOtpChallenge(c.challengeId, c.rawOtp);
    const owner = await signUp('owner4@example.com', '+15550000004', { challenge_id: c.challengeId });
    assert.equal(owner.status, 200);
    assert.equal(owner.body.user.phoneVerified, true);
  },
  async 'a verified account still signs in by OTP'() {
    const first = await otpLogin('+15550000005');
    assert.equal((await otpLogin('+15550000005')).body.user.id, first.body.user.id);
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); console.log('PASS', name); }
    catch (e) { failed++; console.log('FAIL', name, '-', e.message.split('\n')[0]); }
  }
  process.chdir(origCwd);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(failed ? 1 : 0);
})();
