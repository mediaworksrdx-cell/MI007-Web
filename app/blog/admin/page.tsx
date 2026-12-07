'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import type { BlogPost } from '@/lib/blog/blogService';

interface AuthorRecord {
  id: string;
  username: string;
  displayName: string;
  roleTitle: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  approvedAt: string | null;
}

interface PortalSession {
  role: 'admin' | 'author';
  id: string;
  username: string;
  displayName: string;
}

export default function BlogAdminPage() {
  const [session, setSession] = useState<PortalSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  // Auth Screen state
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleTitle, setRoleTitle] = useState('Market Analyst');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dashboard state
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [authors, setAuthors] = useState<AuthorRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [reviewingPost, setReviewingPost] = useState<BlogPost | null>(null);
  const [showChangePw, setShowChangePw] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const loadDashboardData = useCallback(async (role: 'admin' | 'author') => {
    setIsLoadingData(true);
    try {
      const postsRes = await fetch('/api/blog/posts?status=all', {
        credentials: 'include',
        cache: 'no-store',
      });
      const postsData = await postsRes.json();
      if (postsData.success) {
        setPosts(postsData.posts || []);
      }

      if (role === 'admin') {
        const authorsRes = await fetch('/api/blog/authors', {
          credentials: 'include',
          cache: 'no-store',
        });
        const authorsData = await authorsRes.json();
        if (authorsData.success) {
          setAuthors(authorsData.authors || []);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/blog/auth', { credentials: 'include', cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data?.authenticated && (data.role === 'admin' || data.role === 'author')) {
          const s: PortalSession = {
            role: data.role,
            id: data.id,
            username: data.username,
            displayName: data.displayName,
          };
          setSession(s);
          loadDashboardData(s.role);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSession(false));
  }, [loadDashboardData]);

  const showNotice = (msg: string) => {
    setActionStatus(msg);
    setTimeout(() => setActionStatus(null), 3500);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/blog/auth', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAuthError(data.error || 'Invalid username or password.');
        return;
      }
      const s: PortalSession = {
        role: data.role,
        id: data.id,
        username: data.username,
        displayName: data.displayName,
      };
      setSession(s);
      setPassword('');
      loadDashboardData(s.role);
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAuthorSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/blog/auth', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          displayName,
          roleTitle,
          username,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAuthError(data.error || 'Unable to create author account.');
        return;
      }
      setAuthSuccess(
        data.message || 'Author account created! Wait for Admin approval before signing in.'
      );
      setDisplayName('');
      setUsername('');
      setPassword('');
    } catch {
      setAuthError('Network error while creating author account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/blog/auth', { method: 'DELETE', credentials: 'include' }).catch(() => {});
    try {
      sessionStorage.removeItem('mi007_blog_passkey');
      localStorage.removeItem('mi007_blog_session');
    } catch {}
    setSession(null);
    setPosts([]);
    setAuthors([]);
    setReviewingPost(null);
  };

  const handleAuthorDecision = async (id: string, status: 'approved' | 'rejected') => {
    const res = await fetch('/api/blog/authors', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setAuthors((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
      showNotice(status === 'approved' ? 'Author approved! They can now sign in and submit articles.' : 'Author access rejected.');
    }
  };

  const handlePostStatus = async (post: BlogPost, status: BlogPost['status']) => {
    const res = await fetch(`/api/blog/posts/${post.id}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? data.post : p)));
      if (reviewingPost?.id === post.id) setReviewingPost(null);
      showNotice(
        status === 'published'
          ? `Approved & published "${post.title}"!`
          : status === 'rejected'
            ? `Rejected "${post.title}".`
            : `Updated status of "${post.title}" to ${status}.`
      );
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPw.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch('/api/blog/auth', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setPwError(data.error || 'Failed to change password.');
        return;
      }
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
      setShowChangePw(false);
      showNotice('Password updated securely in SQLite database.');
    } catch {
      setPwError('Network error while updating password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleDeletePost = async (post: BlogPost) => {
    if (!window.confirm(`Permanently delete "${post.title}"?`)) return;
    const res = await fetch(`/api/blog/posts/${post.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      if (reviewingPost?.id === post.id) setReviewingPost(null);
      showNotice(`Deleted "${post.title}".`);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[var(--color-chart-bg)] flex items-center justify-center text-sm font-mono text-slate-500">
        Loading Blog Portal...
      </div>
    );
  }

  // ── 1. Login / Author Sign-Up Screen ──────────────────────────────────────────
  if (!session) {
    return (
      <div className="min-h-screen bg-[var(--color-chart-bg)] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-xl">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xl flex items-center justify-center mx-auto mb-3">
              🔐
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Blog Admin &amp; Author Portal
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              Sign in as Admin or an Approved Author, or register a new Author account for Admin approval.
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                authTab === 'login'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('signup');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                authTab === 'signup'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Author Sign Up
            </button>
          </div>

          {authTab === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  placeholder="Enter admin or author username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !username.trim() || !password.trim()}
                className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-all cursor-pointer shadow-sm"
              >
                {isSubmitting ? 'Signing In...' : 'Sign In to Portal →'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAuthorSignup} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Author Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Arjun Mehta"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Role / Title
                </label>
                <input
                  type="text"
                  placeholder="e.g. Market Analyst"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  placeholder="3–32 chars (letters, numbers, . _ -)"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium">
                  {authError}
                </div>
              )}
              {authSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-medium">
                  {authSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !displayName.trim() || !username.trim() || password.length < 8}
                className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-all cursor-pointer shadow-sm"
              >
                {isSubmitting ? 'Creating Account...' : 'Request Author Account →'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-center">
            <Link
              href="/blog"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              ← Back to Public Blog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── 2. Authenticated Admin / Author Dashboard ─────────────────────────────────
  const isAdmin = session.role === 'admin';
  const pendingAuthors = authors.filter((a) => a.status === 'pending');
  const pendingPosts = posts.filter((p) => p.status === 'pending_review');
  const visiblePosts = isAdmin ? posts : posts.filter((p) => p.authorKeyId === session.id);

  const statusBadge = (status: BlogPost['status']) => {
    if (status === 'published') return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30';
    if (status === 'pending_review') return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30';
    if (status === 'rejected') return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/30';
    return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  return (
    <div className="min-h-screen bg-[var(--color-chart-bg)] text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/blog" className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white">
              ← Public Blog
            </Link>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold uppercase ${
              isAdmin
                ? 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30'
                : 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30'
            }`}>
              {isAdmin ? 'Super Admin' : `Author: ${session.displayName}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/blog/write"
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
            >
              + Write Article
            </Link>
            <button
              type="button"
              onClick={() => {
                setShowChangePw((v) => !v);
                setPwError('');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Change Password
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {actionStatus && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 text-xs font-semibold">
            {actionStatus}
          </div>
        )}

        {showChangePw && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs max-w-lg">
            <h2 className="text-sm font-black text-slate-900 dark:text-white mb-3">
              Change Password (@{session.username})
            </h2>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                placeholder="Current password"
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                required
              />
              <input
                type="password"
                placeholder="New password (min 8 characters)"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                required
              />
              <input
                type="password"
                placeholder="Confirm new password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                required
              />
              {pwError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">{pwError}</div>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {pwSaving ? 'Updating...' : 'Save New Password'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowChangePw(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Admin Only: Author Approvals */}
        {isAdmin && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Author Accounts ({authors.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {pendingAuthors.length} pending approval — authors cannot sign in or submit articles until approved.
                </p>
              </div>
            </div>

            {authors.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No registered authors yet. Authors can sign up at <code>/blog/admin</code>.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono uppercase text-[10.5px]">
                      <th className="py-2.5 pr-4">Author</th>
                      <th className="py-2.5 pr-4">Username</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {authors.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 pr-4">
                          <div className="font-bold text-slate-900 dark:text-white">{a.displayName}</div>
                          <div className="text-[11px] text-slate-500">{a.roleTitle}</div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-slate-600 dark:text-slate-300">@{a.username}</td>
                        <td className="py-3 pr-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                            a.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : a.status === 'pending'
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                          }`}>
                            {a.status}
                          </span>
                        </td>
                        <td className="py-3 text-right space-x-2">
                          {a.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleAuthorDecision(a.id, 'approved')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {a.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => handleAuthorDecision(a.id, 'rejected')}
                              className="px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-bold text-[11px] cursor-pointer"
                            >
                              {a.status === 'approved' ? 'Revoke' : 'Reject'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Admin Only: Pending Article Verification Queue */}
        {isAdmin && pendingPosts.length > 0 && (
          <section className="rounded-2xl border-2 border-amber-300 dark:border-amber-500/40 bg-amber-50/50 dark:bg-amber-500/5 p-5 shadow-xs">
            <h2 className="text-base font-black text-amber-950 dark:text-amber-200 mb-1">
              Articles Pending Admin Verification ({pendingPosts.length})
            </h2>
            <p className="text-xs text-amber-800 dark:text-amber-300/80 mb-4">
              Review each submitted article before approving it to go live on the public blog.
            </p>
            <div className="space-y-3">
              {pendingPosts.map((post) => (
                <div
                  key={post.id}
                  className="rounded-xl border border-amber-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{post.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      By <span className="font-semibold text-slate-700 dark:text-slate-300">{post.author.name}</span> · {post.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setReviewingPost(reviewingPost?.id === post.id ? null : post)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {reviewingPost?.id === post.id ? 'Hide Preview' : 'Verify Content'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePostStatus(post, 'published')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePostStatus(post, 'rejected')}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {reviewingPost && (
              <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-5">
                <div className="text-xs font-mono uppercase text-slate-500 mb-1">Article Verification Preview</div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">{reviewingPost.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 mb-4">{reviewingPost.summary}</p>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed max-h-96 overflow-y-auto border-t border-slate-200 dark:border-slate-800 pt-4">
                  {reviewingPost.content}
                </pre>
              </div>
            )}
          </section>
        )}

        {/* Articles Table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                {isAdmin ? `All Research Articles (${visiblePosts.length})` : `My Articles (${visiblePosts.length})`}
              </h2>
              {!isAdmin && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Submitted articles require Admin verification before appearing on the public blog.
                </p>
              )}
            </div>
          </div>

          {isLoadingData ? (
            <p className="text-xs font-mono text-slate-500 py-6">Loading articles...</p>
          ) : visiblePosts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">No articles yet. Click &ldquo;+ Write Article&rdquo; to create one.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono uppercase text-[10.5px]">
                    <th className="py-2.5 pr-4">Title</th>
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4">Author</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visiblePosts.map((post) => (
                    <tr key={post.id}>
                      <td className="py-3 pr-4 max-w-sm">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{post.title}</div>
                      </td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{post.category}</td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{post.author.name}</td>
                      <td className="py-3 pr-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${statusBadge(post.status)}`}>
                          {post.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        {post.status === 'published' && (
                          <Link
                            href={`/blog/${post.slug}`}
                            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                          >
                            View
                          </Link>
                        )}
                        <Link
                          href={`/blog/write?edit=${post.slug}`}
                          className="text-slate-700 dark:text-slate-300 font-semibold hover:underline"
                        >
                          Edit
                        </Link>
                        {isAdmin && post.status !== 'published' && (
                          <button
                            type="button"
                            onClick={() => handlePostStatus(post, 'published')}
                            className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post)}
                          className="text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
