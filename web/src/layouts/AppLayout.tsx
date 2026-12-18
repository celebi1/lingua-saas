import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  ClipboardCheck,
  FileText,
  Gamepad2,
  Globe2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  School,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { api, mediaUrl } from '../api/client';
import { ROLE_LABELS, type NotificationDto, type Role } from '../api/types';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { Badge, formatDateTime } from '../components/Ui';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { PreferencesModal } from '../components/PreferencesModal';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

function getNavItems(role: Role): NavItem[] {
  switch (role) {
    case 'SuperAdmin':
      return [
        { to: '/admin/tenants', label: 'Kurumlar', icon: <Building2 className="h-4 w-4" /> },
        { to: '/admin/pool', label: 'Global Oyun Havuzu', icon: <Globe2 className="h-4 w-4" /> },
        { to: '/ai-import', label: 'AI / Excel Aktarım', icon: <Sparkles className="h-4 w-4" /> },
      ];
    case 'Director':
      return [
        { to: '/director', label: 'Özet', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
        { to: '/director/users', label: 'Kullanıcılar', icon: <Users className="h-4 w-4" /> },
        { to: '/director/classes', label: 'Sınıflar', icon: <School className="h-4 w-4" /> },
        { to: '/schedule', label: 'Ders Programı', icon: <CalendarDays className="h-4 w-4" /> },
        { to: '/finance', label: 'Finans', icon: <Wallet className="h-4 w-4" /> },
        { to: '/director/crm', label: 'Aday CRM / STS', icon: <UserPlus className="h-4 w-4" /> },
        { to: '/certificates', label: 'Sertifikalar', icon: <Award className="h-4 w-4" /> },
        { to: '/director/reports', label: 'Yoklama & Sınav Raporları', icon: <BarChart3 className="h-4 w-4" /> },
        { to: '/ai-import', label: 'AI / Excel Aktarım', icon: <Sparkles className="h-4 w-4" /> },
        { to: '/word-pool', label: 'Kelime Havuzu', icon: <BookMarked className="h-4 w-4" /> },
        { to: '/arena', label: 'Canlı Arena', icon: <Zap className="h-4 w-4" /> },
        { to: '/chat', label: 'Sınıf Sohbetleri', icon: <MessageSquare className="h-4 w-4" /> },
        { to: '/appointments', label: 'Randevular', icon: <CalendarClock className="h-4 w-4" /> },
        { to: '/director/compliance', label: 'Denetim & KVKK', icon: <ShieldCheck className="h-4 w-4" /> },
        { to: '/director/branding', label: 'Marka & Logo', icon: <Palette className="h-4 w-4" /> },
        { to: '/director/settings', label: 'Kurum Ayarları', icon: <Settings className="h-4 w-4" /> },
      ];
    case 'Teacher':
      return [
        { to: '/teacher', label: 'Sınıflarım / Özet', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
        { to: '/schedule', label: 'Ders Programı', icon: <CalendarDays className="h-4 w-4" /> },
        { to: '/attendance', label: 'Yoklama', icon: <ClipboardCheck className="h-4 w-4" /> },
        { to: '/curriculum', label: 'Müfredat & Ödev', icon: <BookOpen className="h-4 w-4" /> },
        { to: '/exams', label: 'Sınavlar', icon: <FileText className="h-4 w-4" /> },
        { to: '/games', label: 'Oyunlar & Analiz', icon: <Gamepad2 className="h-4 w-4" /> },
        { to: '/word-pool', label: 'Kelime Havuzu', icon: <BookMarked className="h-4 w-4" /> },
        { to: '/arena', label: 'Canlı Arena', icon: <Zap className="h-4 w-4" /> },
        { to: '/ai-import', label: 'AI / Excel Aktarım', icon: <Sparkles className="h-4 w-4" /> },
        { to: '/chat', label: 'Sınıf Sohbeti', icon: <MessageSquare className="h-4 w-4" /> },
        { to: '/appointments', label: 'Randevular', icon: <CalendarClock className="h-4 w-4" /> },
      ];
    case 'Student':
      return [
        { to: '/student', label: 'Ana Sayfa', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
        { to: '/schedule', label: 'Ders Programı', icon: <CalendarDays className="h-4 w-4" /> },
        { to: '/curriculum', label: 'Ön Çalışma & Ödev', icon: <BookOpen className="h-4 w-4" /> },
        { to: '/exams', label: 'Sınavlar', icon: <FileText className="h-4 w-4" /> },
        { to: '/games', label: 'Oyunlar', icon: <Gamepad2 className="h-4 w-4" /> },
        { to: '/arena', label: 'Canlı Arena', icon: <Zap className="h-4 w-4" /> },
        { to: '/certificates', label: 'Sertifikalar', icon: <Award className="h-4 w-4" /> },
        { to: '/chat', label: 'Sınıf Sohbeti', icon: <MessageSquare className="h-4 w-4" /> },
      ];
    case 'Parent':
      return [
        { to: '/parent', label: 'Ana Sayfa', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
        { to: '/schedule', label: 'Ders Programı', icon: <CalendarDays className="h-4 w-4" /> },
        { to: '/finance', label: 'Ödemeler', icon: <Wallet className="h-4 w-4" /> },
        { to: '/attendance', label: 'Yoklama & Bildirimler', icon: <ClipboardCheck className="h-4 w-4" /> },
        { to: '/exams', label: 'Sınav Raporları', icon: <FileText className="h-4 w-4" /> },
        { to: '/certificates', label: 'Sertifikalar', icon: <Award className="h-4 w-4" /> },
        { to: '/chat', label: 'Sınıf Sohbeti', icon: <MessageSquare className="h-4 w-4" /> },
        { to: '/appointments', label: 'Randevular', icon: <CalendarClock className="h-4 w-4" /> },
      ];
  }
}

export function AppLayout() {
  const { user, refreshToken, logout } = useAuthStore();
  const { branding, reset: resetBranding } = useBrandingStore();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);

  const isSuperAdmin = user?.role === 'SuperAdmin';

  useEffect(() => {
    if (!user || isSuperAdmin) return;
    let active = true;
    const load = async () => {
      try {
        const res = await api.get<NotificationDto[]>('/notifications/mine');
        if (active) setNotifications(res.data);
      } catch {
        // silent
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user, isSuperAdmin]);

  if (!user) return null;

  const navItems = getNavItems(user.role);
  const unreadCount = notifications.filter((n) => !n.readAtUtc).length;

  async function handleLogout() {
    try {
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // ignore
    } finally {
      logout();
      resetBranding();
      navigate('/login', { replace: true });
    }
  }

  async function markRead(id: string) {
    try {
      await api.post(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAtUtc: new Date().toISOString() } : n)),
      );
    } catch {
      // ignore
    }
  }

  const brandName = branding?.name || 'Lingua SaaS';
  const brandSubtitle = branding?.tenantId
    ? branding.planName
      ? `${branding.planName} Plan`
      : 'Kurum Paneli'
    : (user.tenantName ?? 'Platform Yönetimi');

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
        {branding?.logoUrl ? (
          <img
            src={mediaUrl(branding.logoUrl)}
            alt={brandName}
            className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 shadow-xs"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-xs">
            {brandName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-slate-900">{brandName}</p>
          <p className="truncate text-[11px] text-slate-500">{brandSubtitle}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <p className="truncate text-xs font-semibold text-slate-900">{user.fullName}</p>
          <p className="truncate text-[11px] text-slate-500">{user.email}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        >
          <div
            className="relative w-64 max-w-[80vw] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 right-3 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Menüyü aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            {(branding?.name || user.tenantName) && (
              <span className="hidden text-sm font-medium text-slate-600 sm:inline">
                {branding?.name || user.tenantName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {!isSuperAdmin && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                  aria-label="Bildirimler"
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setNotifOpen(false)}
                    />
                    <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                        <span className="text-xs font-semibold text-slate-900">
                          Bildirimler ({unreadCount} okunmamış)
                        </span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          Kapat
                        </button>
                      </div>
                      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="px-4 py-6 text-center text-xs text-slate-500">
                            Bildirim yok.
                          </p>
                        ) : (
                          notifications.slice(0, 15).map((n) => (
                            <div
                              key={n.id}
                              className={`px-4 py-3 text-xs ${n.readAtUtc ? 'bg-white' : 'bg-indigo-50/40'}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-slate-900">{n.title}</p>
                                {!n.readAtUtc && (
                                  <button
                                    type="button"
                                    onClick={() => void markRead(n.id)}
                                    title="Okundu işaretle"
                                    className="shrink-0 text-indigo-600 hover:text-indigo-800"
                                  >
                                    <CheckCheck className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="mt-0.5 text-slate-600">{n.body}</p>
                              <p className="mt-1 text-[10px] text-slate-400">
                                {formatDateTime(n.createdAtUtc)}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-sm font-medium text-slate-800">{user.fullName}</span>
              <Badge tone="indigo">{ROLE_LABELS[user.role]}</Badge>
            </div>
            <Badge tone="indigo" className="sm:hidden">
              {ROLE_LABELS[user.role]}
            </Badge>

            {!isSuperAdmin && (
              <button
                type="button"
                onClick={() => setPrefsOpen(true)}
                title="Bildirim Tercihleri"
                aria-label="Bildirim Tercihleri"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              >
                <SlidersHorizontal className="h-5 w-5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setChangePwdOpen(true)}
              title="Şifre Değiştir"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Şifre Değiştir</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Çıkış</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      <ChangePasswordModal open={changePwdOpen} onClose={() => setChangePwdOpen(false)} />
      {!isSuperAdmin && (
        <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />
      )}
    </div>
  );
}
