import { useEffect, useState } from 'react';
import {
  Users, Search, ShieldAlert, List, Wifi, Activity,
  AlertTriangle, AlertCircle, CheckCircle, CheckCircle2,
  XCircle, RefreshCw, Clock, Server, Shield, Info, Zap
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import toast from 'react-hot-toast';
import { GlassCard } from '../components/ui/GlassCard';
import { AdminWhitelistPanel } from '../components/admin/AdminWhitelistPanel';
import { AdminAPIHealthDashboard } from '../components/admin/AdminAPIHealthDashboard';
import { AdminFeatureHealthDashboard } from '../components/admin/AdminFeatureHealthDashboard';

const TABS = [
  { id: 'users',     label: 'Users',         icon: Users },
  { id: 'whitelist', label: 'Whitelist',      icon: List },
  { id: 'api-health',label: 'API Health',     icon: Wifi },
  { id: 'features',  label: 'Feature Health', icon: Activity },
];

const ROLE_OPTIONS = [['citizen', 'Citizen'], ['responder', 'Responder'], ['department_op', 'Department'], ['government', 'Government'], ['admin', 'Admin']];

export function AdminPage() {
  const { user, hasRole, isLoading: isAuthLoading } = useAuth();
  const [activeTab, setActiveTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [userQuery, setUserQuery] = useState('');
  const [savingRole, setSavingRole] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failingFeatures, setFailingFeatures] = useState(0);

  useEffect(() => {
    fetchUsers();
    api.get('/admin/feature-health').then(res => {
      const data = res.data.data || [];
      setFailingFeatures(data.filter(r => r.status === 'failing').length);
    }).catch(() => {});
  }, []);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/government/users');
      setUsers(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      toast.error('Failed to load users');
    } finally {
      setIsLoading(false);
    }
  };

  const changeRole = async (u, role) => {
    setSavingRole(u.id);
    try {
      const res = await api.put(`/admin/users/${u.id}/role`, { role });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...res.data.data } : x)));
      toast.success(res.data.message || 'Role updated');
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Could not change the role');
    } finally {
      setSavingRole(null);
    }
  };

  const q = userQuery.trim().toLowerCase();
  const visibleUsers = q
    ? users.filter((u) => [u.name, u.email, u.role, u.city].some((v) => (v || '').toLowerCase().includes(q)))
    : users;

  if (isAuthLoading) {
    return <div className="p-8 text-center text-slate-500 font-medium">Loading...</div>;
  }

  if (!hasRole(['admin'])) {
    return <div className="p-8 text-center text-red-500 font-bold">Unauthorized Access</div>;
  }

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto w-full">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 mb-2 flex items-center gap-3" style={{ fontFamily: 'var(--font-heading)' }}>
          <ShieldAlert className="text-purple-600 dark:text-purple-400" /> Platform Administration
        </h1>
        <p className="text-slate-600 dark:text-slate-400">User management, official whitelisting, and system health monitoring.</p>
      </div>

      {failingFeatures > 0 && (
        <div className="glass-card p-3 bg-red-50/80 dark:bg-red-950/30 border-red-300 dark:border-red-800/50 flex items-center gap-3">
          <Activity size={18} className="text-red-600 dark:text-red-400 flex-shrink-0"/>
          <p className="text-sm text-red-700 dark:text-red-300 font-semibold">
            ⚠️ {failingFeatures} feature{failingFeatures !== 1 ? 's are' : ' is'} currently failing
          </p>
          <button onClick={() => setActiveTab('features')} className="ml-auto text-xs text-red-600 dark:text-red-400 underline font-semibold cursor-pointer">View →</button>
        </div>
      )}

      <div className="flex gap-1 glass-card p-1.5 w-fit flex-wrap">
        {TABS.map(tab => {
          const Ic = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Ic size={14}/> {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'whitelist' && <AdminWhitelistPanel/>}

      {activeTab === 'api-health' && (
        <GlassCard padding="p-5">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 mb-4 text-base">External API Health</h3>
          <AdminAPIHealthDashboard/>
        </GlassCard>
      )}

      {activeTab === 'features' && (
        <GlassCard padding="p-5">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 mb-4 text-base">Application Feature Health</h3>
          <AdminFeatureHealthDashboard/>
        </GlassCard>
      )}

      {activeTab === 'users' && (<>
        <GlassCard padding="p-4" className="flex flex-wrap items-center gap-4 bg-white/40 dark:bg-slate-900/40">
          <div className="flex-1 min-w-[200px] relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              aria-label="Search users"
              placeholder="Search users..."
              className="w-full pl-9 pr-4 py-2 rounded-lg bg-white/60 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-purple-400 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
        </GlassCard>

        <GlassCard padding="p-0" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-slate-50/50 dark:bg-slate-900/50">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="px-6 py-4 font-semibold">User</th>
                  <th className="px-6 py-4 font-semibold">Contact</th>
                  <th className="px-6 py-4 font-semibold">Role</th>
                  <th className="px-6 py-4 font-semibold">Location</th>
                  <th className="px-6 py-4 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr><td colSpan="5" className="py-8 text-center text-slate-500 dark:text-slate-400">Loading users...</td></tr>
                ) : visibleUsers.length === 0 ? (
                  <tr><td colSpan="5" className="py-8 text-center text-slate-500 dark:text-slate-400">No users match.</td></tr>
                ) : visibleUsers.map(u => (
                  <tr key={u.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{u.name}</div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 font-mono mt-0.5">{u.id.substring(0,8)}...</div>
                    </td>
                    <td className="px-6 py-4 text-slate-700 dark:text-slate-300 truncate max-w-[200px]">{u.email}</td>
                    <td className="px-6 py-4">
                      {u.id === user?.id || u.id.startsWith('demo-') ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700" title={u.id === user?.id ? 'Your own role' : 'Demo account — role fixed'}>
                          {(u?.role || '').replace(/_/g, ' ')}
                        </span>
                      ) : (
                        <select
                          aria-label={`Role for ${u.name}`}
                          value={u.role}
                          disabled={savingRole === u.id}
                          onChange={(e) => changeRole(u, e.target.value)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          {ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="px-6 py-4 text-slate-700 dark:text-slate-300">{u.city}</td>
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400">{new Date(u.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </>)}
    </div>
  );
}
