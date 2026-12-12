import React, { useMemo, useState } from 'react';
import { SafetyBanner } from './components/SafetyBanner';
import { RoleBadge } from './components/StatusBadge';
import { AuditLogsScreen } from './screens/AuditLogsScreen';
import { BuildingsScreen } from './screens/BuildingsScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { DevicesScreen } from './screens/DevicesScreen';
import { EventsReportScreen } from './screens/EventsReportScreen';
import { GatewaysScreen } from './screens/GatewaysScreen';
import { LoginScreen } from './screens/LoginScreen';
import type { AdminScreenId, AuthSession, Role } from './types/api';

const SESSION_STORAGE_KEY = 'fam_admin_session_v1';

interface NavItem {
  id: AdminScreenId;
  label: string;
  roles: Role[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'ADM-02',
    label: 'Live Dashboard',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR'],
  },
  {
    id: 'ADM-03',
    label: 'Buildings & Mapping',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR'],
  },
  {
    id: 'ADM-04',
    label: 'Gateways & Kill-Switch',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR'],
  },
  {
    id: 'ADM-05',
    label: 'User & Device Readiness',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR'],
  },
  {
    id: 'ADM-06',
    label: 'Events & 4-Stage Report',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR'],
  },
  {
    id: 'ADM-07',
    label: 'Immutable Audit Logs',
    roles: ['SUPER_ADMIN', 'BUILDING_ADMIN'],
  },
];

function loadInitialSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.accessToken || !parsed?.user?.role || parsed.user.role === 'END_USER') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(loadInitialSession);
  const [activeScreen, setActiveScreen] = useState<AdminScreenId>('ADM-02');
  const [selectedEventId, setSelectedEventId] = useState<string | undefined>(undefined);

  const allowedNavItems = useMemo(() => {
    if (!session) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(session.user.role));
  }, [session]);

  const handleLoginSuccess = (newSession: AuthSession) => {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
    setSession(newSession);
    setActiveScreen('ADM-02');
    setSelectedEventId(undefined);
  };

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    setActiveScreen('ADM-02');
    setSelectedEventId(undefined);
  };

  const handleNavigate = (screen: AdminScreenId, eventId?: string) => {
    if (screen === 'ADM-07' && session?.user.role === 'OPERATOR') {
      return;
    }
    setSelectedEventId(eventId);
    setActiveScreen(screen);
  };

  if (!session) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h1>FAM Admin Portal</h1>
          <p>Fire Alert Mobile System • Trial MVP</p>
        </div>

        <nav className="sidebar-nav" aria-label="Điều hướng quản trị">
          {allowedNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeScreen === item.id ? 'active' : ''}`}
              onClick={() => handleNavigate(item.id)}
            >
              <span>{item.label}</span>
              <span className="nav-code">{item.id}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-meta">
            <div className="name">{session.user.full_name}</div>
            <div className="email">{session.user.email}</div>
            <div style={{ marginTop: 6 }}>
              <RoleBadge role={session.user.role} />
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={handleLogout}
          >
            Đăng xuất
          </button>
        </div>
      </aside>

      <div className="main-column">
        <SafetyBanner />
        <main className="page-content">
          {activeScreen === 'ADM-02' && (
            <DashboardScreen session={session} onNavigate={handleNavigate} />
          )}
          {activeScreen === 'ADM-03' && <BuildingsScreen session={session} />}
          {activeScreen === 'ADM-04' && <GatewaysScreen session={session} />}
          {activeScreen === 'ADM-05' && <DevicesScreen session={session} />}
          {activeScreen === 'ADM-06' && (
            <EventsReportScreen session={session} initialEventId={selectedEventId} />
          )}
          {activeScreen === 'ADM-07' && <AuditLogsScreen session={session} />}
        </main>
      </div>
    </div>
  );
};

export default App;
