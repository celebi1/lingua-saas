import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { KvkkConsentModal } from './components/KvkkConsentModal';
import { ForceChangePasswordGate } from './components/ForceChangePasswordGate';
import { AppLayout } from './layouts/AppLayout';
import { LoginPage } from './features/auth/LoginPage';
import { ParentDashboard, StudentDashboard, TeacherDashboard } from './features/auth/Dashboards';
import { TenantsPage } from './features/tenants/TenantsPage';
import { GlobalPoolPage } from './features/tenants/GlobalPoolPage';
import { BrandingPage } from './features/tenants/BrandingPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { ClassesPage, DirectorDashboard, ReportsPage, UsersPage } from './features/tenants/DirectorPages';
import { AttendancePage } from './features/attendance/AttendancePage';
import { CurriculumPage } from './features/curriculum/CurriculumPage';
import { ExamsPage } from './features/exams/ExamsPage';
import { GamesPage } from './features/games/GamesPage';
import { EmbedGamePage } from './games/EmbedGamePage';
import { LiveArenaPage } from './features/games/LiveArenaPage';
import { WordPoolPage } from './features/games/WordPoolPage';
import { ChatPage } from './features/chat/ChatPage';
import { AppointmentsPage } from './features/appointments/AppointmentsPage';
import { FinancePage } from './features/finance/FinancePage';
import { SchedulingPage } from './features/scheduling/SchedulingPage';
import { CrmPage } from './features/crm/CrmPage';
import { CertificatesPage } from './features/crm/CertificatesPage';
import { PublicStsPage } from './features/crm/PublicStsPage';
import { VerifyCertificatePage } from './features/crm/VerifyCertificatePage';
import { AiImportPage } from './features/aiImport/AiImportPage';
import { CompliancePage } from './features/compliance/CompliancePage';
import { defaultRouteForRole, useAuthStore } from './store/authStore';
import { useBrandingStore } from './store/brandingStore';

function BrandingSync() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  const reset = useBrandingStore((s) => s.reset);

  useEffect(() => {
    if (userId) {
      void fetchBranding();
    } else {
      reset();
    }
  }, [userId, fetchBranding, reset]);

  return null;
}

function RootRedirect() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={defaultRouteForRole(user.role)} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <BrandingSync />
      <ForceChangePasswordGate />
      <KvkkConsentModal />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sts/:slug" element={<PublicStsPage />} />
        <Route path="/verify/:code" element={<VerifyCertificatePage />} />
        <Route path="/embed/game/:gameType" element={<EmbedGamePage />} />
        <Route path="/" element={<RootRedirect />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            {/* SuperAdmin */}
            <Route element={<ProtectedRoute allowedRoles={['SuperAdmin']} />}>
              <Route path="/admin/tenants" element={<TenantsPage />} />
              <Route path="/admin/pool" element={<GlobalPoolPage />} />
            </Route>

            {/* Director */}
            <Route element={<ProtectedRoute allowedRoles={['Director']} />}>
              <Route path="/director" element={<DirectorDashboard />} />
              <Route path="/director/users" element={<UsersPage />} />
              <Route path="/director/classes" element={<ClassesPage />} />
              <Route path="/director/reports" element={<ReportsPage />} />
              <Route path="/director/crm" element={<CrmPage />} />
              <Route path="/director/branding" element={<BrandingPage />} />
              <Route path="/director/settings" element={<SettingsPage />} />
            </Route>

            {/* Role Dashboards */}
            <Route element={<ProtectedRoute allowedRoles={['Teacher']} />}>
              <Route path="/teacher" element={<TeacherDashboard />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Student']} />}>
              <Route path="/student" element={<StudentDashboard />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Parent']} />}>
              <Route path="/parent" element={<ParentDashboard />} />
            </Route>

            {/* Shared feature routes */}
            <Route element={<ProtectedRoute allowedRoles={['SuperAdmin', 'Director', 'Teacher']} />}>
              <Route path="/ai-import" element={<AiImportPage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['SuperAdmin', 'Director']} />}>
              <Route path="/director/compliance" element={<CompliancePage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Director', 'Parent']} />}>
              <Route path="/finance" element={<FinancePage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Director', 'Teacher']} />}>
              <Route path="/word-pool" element={<WordPoolPage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Director', 'Teacher', 'Parent']} />}>
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/appointments" element={<AppointmentsPage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Director', 'Teacher', 'Student']} />}>
              <Route path="/curriculum" element={<CurriculumPage />} />
              <Route path="/games" element={<GamesPage />} />
              <Route path="/arena" element={<LiveArenaPage />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Director', 'Teacher', 'Student', 'Parent']} />}>
              <Route path="/exams" element={<ExamsPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/schedule" element={<SchedulingPage />} />
              <Route path="/certificates" element={<CertificatesPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
