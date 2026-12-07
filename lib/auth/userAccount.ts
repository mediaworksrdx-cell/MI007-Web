/**
 * MI-007 Central User Account Management
 * Handles Client Registration, Profiles, WhatsApp Phone Verification, and Account Deletion
 */

import { wipeLocalUserData } from '@/lib/user/cloudWorkspaceSync';
import { workspaceSync } from '@/lib/workspaceSync';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  phoneVerified: boolean;
  role: string;
  deskId: string;
  createdAt: string;
  updatedAt?: string;
}

const STORAGE_KEY_ACCOUNT = 'mi007_user_account_v1';
const STORAGE_KEY_SESSION = 'mi007_user_session';
const AUTH_EVENT_NAME = 'mi007_auth_state_changed';

export function getUserAccount(): UserAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ACCOUNT);
    if (!raw) {
      // Check legacy session
      const legacySession = localStorage.getItem(STORAGE_KEY_SESSION);
      if (legacySession) {
        const parsed = JSON.parse(legacySession);
        return {
          id: `ACC-${Math.floor(100000 + Math.random() * 900000)}`,
          name: parsed.name || 'Trader',
          email: `${parsed.name?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'trader'}@mi007.terminal`,
          phone: localStorage.getItem('mi007_whatsapp_phone_v1') || '',
          phoneVerified: localStorage.getItem('mi007_whatsapp_verified_v1') === 'true',
          role: parsed.role || 'Pro Trader',
          deskId: parsed.deskId || 'DESK-007',
          createdAt: new Date().toISOString(),
        };
      }
      return null;
    }
    return JSON.parse(raw);
  } catch (err) {
    console.warn('[UserAccount] Failed to parse stored account:', err);
    return null;
  }
}

export function saveUserAccount(account: UserAccount): void {
  if (typeof window === 'undefined') return;
  try {
    // If another user previously used this browser, wipe their local workspace
    // immediately before storing the new account so zero data leaks across users.
    const prevRaw = localStorage.getItem(STORAGE_KEY_ACCOUNT);
    const prevOwner = localStorage.getItem('mi007_workspace_owner_v1');
    let prevId = prevOwner || '';
    if (!prevId && prevRaw) {
      try {
        prevId = JSON.parse(prevRaw)?.id || '';
      } catch {}
    }
    if (prevId && prevId !== account.id) {
      wipeLocalUserData({ includeAuth: true });
    }

    localStorage.setItem(STORAGE_KEY_ACCOUNT, JSON.stringify(account));
    // Also sync session for Navbar
    localStorage.setItem(
      STORAGE_KEY_SESSION,
      JSON.stringify({
        name: account.name,
        role: account.role,
        deskId: account.deskId,
      })
    );
    // Sync phone strictly for this account (clear any prior account's phone)
    if (account.phone) {
      localStorage.setItem('mi007_whatsapp_phone_v1', account.phone);
      if (account.phoneVerified) {
        localStorage.setItem('mi007_whatsapp_verified_v1', 'true');
      } else {
        localStorage.removeItem('mi007_whatsapp_verified_v1');
      }
    } else {
      localStorage.removeItem('mi007_whatsapp_phone_v1');
      localStorage.removeItem('mi007_whatsapp_verified_v1');
    }
    broadcastAuthChange(account);
  } catch (err) {
    console.warn('[UserAccount] Failed to save account:', err);
  }
}

export function logoutUser(): void {
  if (typeof window === 'undefined') return;
  // Save this user's pending workspace changes, end the server session, then remove
  // every trace of their data from this browser so the next user starts clean.
  void (async () => {
    try {
      const { flushAndWipeOnLogout } = await import('@/lib/user/cloudWorkspaceSync');
      await flushAndWipeOnLogout();
    } catch {}
    try {
      localStorage.removeItem(STORAGE_KEY_ACCOUNT);
      localStorage.removeItem(STORAGE_KEY_SESSION);
      localStorage.removeItem('mi007_active_subscription_v1');
      localStorage.removeItem('mi007_whatsapp_phone_v1');
      localStorage.removeItem('mi007_whatsapp_verified_v1');
    } catch {}
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include', keepalive: true });
    } catch {}
    broadcastAuthChange(null);
    try {
      window.location.reload();
    } catch {}
  })();
}

export function deleteUserAccount(): void {
  if (typeof window === 'undefined') return;
  try {
    fetch('/api/v1/user/account', {
      method: 'DELETE',
      credentials: 'include',
      keepalive: true,
    }).catch(() => {});
    wipeLocalUserData({ includeAuth: true });
    localStorage.removeItem(STORAGE_KEY_ACCOUNT);
    localStorage.removeItem(STORAGE_KEY_SESSION);
    localStorage.removeItem('mi007_whatsapp_verified_v1');
    localStorage.removeItem('mi007_whatsapp_phone_v1');
    localStorage.removeItem('mi007_active_subscription_v1');
    broadcastAuthChange(null);
    try {
      window.location.reload();
    } catch {}
  } catch (err) {
    console.warn('[UserAccount] Failed to delete personal account:', err);
  }
}

export function broadcastAuthChange(account: UserAccount | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(AUTH_EVENT_NAME, {
        detail: { account },
      })
    );
    workspaceSync.broadcast({
      type: 'USER_SESSION_CHANGED',
      userId: account?.id ?? null,
      timestamp: Date.now(),
    });
  } catch {}
}

export function onAuthChange(callback: (account: UserAccount | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const customEvent = e as CustomEvent<{ account: UserAccount | null }>;
    callback(customEvent.detail?.account ?? null);
  };
  window.addEventListener(AUTH_EVENT_NAME, handler);
  return () => window.removeEventListener(AUTH_EVENT_NAME, handler);
}
