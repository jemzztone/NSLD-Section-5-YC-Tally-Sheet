import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { AdminLoginPage } from './pages/AdminLoginPage.jsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.jsx';
import { AdminCompetitionPage } from './pages/AdminCompetitionPage.jsx';
import { PrintSheetPage } from './pages/PrintSheetPage.jsx';
import { FacilitatorLoginPage } from './pages/FacilitatorLoginPage.jsx';
import { FacilitatorDashboardPage } from './pages/FacilitatorDashboardPage.jsx';
import { JudgeLoginPage } from './pages/JudgeLoginPage.jsx';
import { JudgeSheetPage } from './pages/JudgeSheetPage.jsx';
import { PublicResultsListPage } from './pages/PublicResultsListPage.jsx';
import { PublicResultsDetailPage } from './pages/PublicResultsDetailPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

function RequireRole({ role, loginPath, children }) {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span className="spinner" aria-label="Loading" />
      </div>
    );
  }
  if (session.role !== role) return <Navigate to={loginPath} replace />;
  return children;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/results" element={<PublicResultsListPage />} />
          <Route path="/results/:id" element={<PublicResultsDetailPage />} />

          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route
            path="/admin"
            element={<RequireRole role="admin" loginPath="/admin/login"><AdminDashboardPage /></RequireRole>}
          />
          <Route
            path="/admin/competitions/:id"
            element={<RequireRole role="admin" loginPath="/admin/login"><AdminCompetitionPage /></RequireRole>}
          />
          <Route
            path="/admin/competitions/:id/print/sheet/:judgeId?"
            element={<RequireRole role="admin" loginPath="/admin/login"><PrintSheetPage /></RequireRole>}
          />

          <Route path="/facilitator/login" element={<FacilitatorLoginPage />} />
          <Route
            path="/facilitator"
            element={<RequireRole role="facilitator" loginPath="/facilitator/login"><FacilitatorDashboardPage /></RequireRole>}
          />

          <Route path="/judge/login" element={<JudgeLoginPage />} />
          <Route
            path="/judge"
            element={<RequireRole role="judge" loginPath="/judge/login"><JudgeSheetPage /></RequireRole>}
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
