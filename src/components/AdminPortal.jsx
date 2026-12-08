import React, { useState, useEffect, useMemo } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
  LogOut,
  Users,
  Smartphone,
  MapPin,
  Globe,
  ShieldCheck,
  Search,
  BarChart3,
} from 'lucide-react';

function formatVisitTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function BreakdownCard({ title, icon: Icon, items = [] }) {
  const max = items[0]?.count || 1;
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <Icon className="w-4 h-4 text-slate-500" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">No data recorded yet.</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct = Math.max(6, Math.round((item.count / max) * 100));
            return (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate pr-2">{item.name}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{item.count}</span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-700 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminPortal() {
  const [authState, setAuthState] = useState('checking'); // checking | login | authenticated | unavailable
  const [statusMessage, setStatusMessage] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [analytics, setAnalytics] = useState({ summary: null, visitors: [] });
  const [sideFilter, setSideFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchVisitors = async ({ silent = false } = {}) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await fetch('/api/admin-visitors', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAuthState('unavailable');
        setStatusMessage(
          'Admin API endpoints require Vercel runtime (run "npx vercel dev" locally or open the deployed Vercel URL).'
        );
        return;
      }

      if (res.status === 401) {
        setAuthState('login');
        return;
      }

      const payload = await res.json();
      if (!res.ok) {
        setStatusMessage(payload?.error || 'Could not load visitor analytics.');
        setAuthState('login');
        return;
      }

      setAnalytics({
        summary: payload.summary,
        visitors: Array.isArray(payload.visitors) ? payload.visitors : [],
      });
      setStatusMessage('');
      setAuthState('authenticated');
    } catch {
      setAuthState('unavailable');
      setStatusMessage('Unable to reach admin API endpoint.');
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchVisitors({ silent: true });
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!password || isSubmitting) return;
    setIsSubmitting(true);
    setStatusMessage('');

    try {
      const res = await fetch('/api/admin-login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAuthState('unavailable');
        setStatusMessage(
          'Admin API endpoints require Vercel runtime (run "npx vercel dev" locally or deploy to Vercel).'
        );
        return;
      }

      const payload = await res.json();
      if (!res.ok) {
        setStatusMessage(payload?.error || 'Authentication failed.');
        return;
      }

      setPassword('');
      await fetchVisitors();
    } catch {
      setStatusMessage('Network error while signing in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin-login', { method: 'DELETE', credentials: 'same-origin' });
    } catch {}
    setAnalytics({ summary: null, visitors: [] });
    setPassword('');
    setAuthState('login');
  };

  const filteredVisitors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return analytics.visitors.filter((row) => {
      if (sideFilter !== 'all' && row.side !== sideFilter) return false;
      if (!query) return true;
      const haystack = [
        row.route,
        row.side,
        row.device_brand,
        row.device_model,
        row.device_type,
        row.os_name,
        row.browser_name,
        row.city,
        row.region,
        row.country,
        row.referrer_host,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [analytics.visitors, sideFilter, searchQuery]);

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <p className="text-sm text-slate-500 font-medium">Verifying admin session...</p>
      </div>
    );
  }

  if (authState === 'unavailable') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-7 shadow-sm space-y-3 text-center">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Admin API Unavailable Here</h1>
          <p className="text-xs text-slate-600 leading-relaxed">{statusMessage}</p>
        </div>
      </div>
    );
  }

  if (authState === 'login') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-7 shadow-sm space-y-5"
        >
          <div className="text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">Admin Access</h1>
            <p className="text-xs text-slate-500">
              Protected visitor analytics route
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700">
              Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Enter admin password"
                required
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {statusMessage && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200/70 rounded-xl px-3 py-2">
              {statusMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !password}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {isSubmitting ? 'Signing in...' : 'Unlock Analytics'}
          </button>
        </form>
      </div>
    );
  }

  const summary = analytics.summary || {};

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Invitation Visitor Analytics</h1>
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Privacy-first logs (no raw IPs, GPS, or personal data stored)</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchVisitors()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {/* Top Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Total Page Visits</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {summary.totalVisits ?? 0}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">All recorded opens</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Unique Daily Visitors</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {summary.uniqueVisitors ?? 0}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Anonymous daily HMAC hash</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Groom vs Bride Split</p>
            <p className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {summary.groomVisits ?? 0} <span className="text-xs font-normal text-slate-400">Groom</span>
              {' · '}
              {summary.brideVisits ?? 0} <span className="text-xs font-normal text-sky-600">Bride</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">/ vs /b &amp; /bride</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Top Device &amp; City</p>
            <p className="text-sm font-bold text-slate-900 mt-1 truncate">
              {summary.topModels?.[0]?.name || '—'}
            </p>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {summary.topLocations?.[0]?.name || '—'}
            </p>
          </div>
        </div>

        {/* Breakdown Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <BreakdownCard title="Phone & Device Models" icon={Smartphone} items={summary.topModels} />
          <BreakdownCard title="Approximate Locations" icon={MapPin} items={summary.topLocations} />
          <BreakdownCard title="Browsers & In-App" icon={Globe} items={summary.topBrowsers} />
          <BreakdownCard title="Device Types" icon={Users} items={summary.topDeviceTypes} />
        </div>

        {/* Recent Visitor Log Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Recent Visits ({filteredVisitors.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Showing latest anonymous device, route, and edge-region records
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'groom', label: 'Groom (/)' },
                  { id: 'bride', label: 'Bride (/b)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSideFilter(opt.id)}
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      sideFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter model, city, browser..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                <tr>
                  <th className="px-4 py-3 font-semibold">Time (IST)</th>
                  <th className="px-4 py-3 font-semibold">Invite</th>
                  <th className="px-4 py-3 font-semibold">Device / Model</th>
                  <th className="px-4 py-3 font-semibold">OS &amp; Browser</th>
                  <th className="px-4 py-3 font-semibold">Location (Approx)</th>
                  <th className="px-4 py-3 font-semibold">Screen</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVisitors.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No matching visitor records yet.
                    </td>
                  </tr>
                ) : (
                  filteredVisitors.map((row) => {
                    const location = [row.city, row.region, row.country].filter(Boolean).join(', ') || 'Unknown';
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {formatVisitTime(row.created_at)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              row.side === 'bride'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {row.side === 'bride' ? 'Bride' : 'Groom'} ({row.route})
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {row.device_brand !== 'Unknown' ? `${row.device_brand} · ` : ''}
                            {row.device_model}
                          </div>
                          <div className="text-[11px] text-slate-400">{row.device_type}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-800">{row.os_name}</div>
                          <div className="text-[11px] text-slate-400">{row.browser_name}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{location}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                          {row.screen_size || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{row.referrer_host || 'direct'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
