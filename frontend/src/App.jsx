/* [VIVA] Frontend Routing & Sidebar Navigation (App.jsx)
 * - To show/hide a page in a role's sidebar, edit the SidebarLink blocks inside PortalLayout (~line 135).
 * - To change which roles can open a URL, edit <ProtectedRoute allowedRoles={[...]}> (~line 320).
 */
import { useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import ProtectedRoute from './components/ProtectedRoute';
import GlobalPortalSearch from './components/GlobalPortalSearch';
import LanguageSelector from './components/LanguageSelector';
import LoginPage from './pages/LoginPage';
import Dashboard from './pages/Dashboard';
import ChildrenManagement from './pages/ChildrenManagement';
import DonationsManagement from './pages/DonationsManagement';
import StaffManagement from './pages/StaffManagement';
import PublicWebsite from './pages/PublicWebsite';
import MealScheduling from './pages/MealScheduling';
import InventoryManagement from './pages/InventoryManagement';
import IncomeManagement from './pages/IncomeManagement';
import ExpenseManagement from './pages/ExpenseManagement';
import BankAccountManagement from './pages/BankAccountManagement';
import PortalSettings from './pages/PortalSettings';
import FinancialReports from './pages/FinancialReports';
import DonorManagement from './pages/DonorManagement';
import { colors } from './styles';
import {
  LayoutDashboard, Baby, Heart, Users, LogOut, Shield, Calendar, Package, Landmark, FileText, TrendingUp, Settings
} from 'lucide-react';

/* ─── Sidebar navigation link ─── */
function SidebarLink({ to, icon: Icon, label }) {
  const [hovered, setHovered] = useState(false);
  return (
    <NavLink
      to={to}
      end={to === '/portal'}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={({ isActive }) => ({
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '11px 16px',
        borderRadius: '10px',
        color: isActive ? '#ffffff' : (hovered ? '#ffffff' : '#94a3b8'),
        background: isActive
          ? `linear-gradient(135deg, ${colors.primary}, ${colors.primaryDark})`
          : (hovered ? 'rgba(255, 255, 255, 0.05)' : 'transparent'),
        borderLeft: isActive
          ? `4px solid #f19c38`
          : '4px solid transparent',
        textDecoration: 'none',
        textDecorationLine: 'none',
        fontSize: '14px',
        fontWeight: isActive ? 600 : 500,
        transition: 'all 0.2s ease',
        marginBottom: '4px',
        boxShadow: isActive ? `0 4px 14px rgba(29, 112, 184, 0.25)` : 'none',
        paddingLeft: isActive ? '12px' : '16px',
      })}
    >
      {({ isActive }) => (
        <>
          <Icon size={18} color={isActive ? '#ffffff' : (hovered ? '#f19c38' : '#94a3b8')} />
          <span style={{ textDecoration: 'none', textDecorationLine: 'none' }}>{label}</span>
        </>
      )}
    </NavLink>
  );
}

/* ─── Main layout with sidebar ─── */
function AppLayout() {
  const { user, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();

  if (!user) return <Navigate to="/login" replace />;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{
        width: '260px',
        background: `linear-gradient(180deg, ${colors.sidebar} 0%, #061829 100%)`,
        borderRight: `2px solid #f19c38`,
        display: 'flex',
        flexDirection: 'column',
        position: 'fixed',
        top: 0,
        left: 0,
        bottom: 0,
        zIndex: 100,
        boxShadow: '4px 0 25px rgba(0,0,0,0.15)',
      }}>
        {/* Logo */}
        <div style={{
          padding: '24px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img src="/logo-icon.png" alt="OMS Logo" style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              boxShadow: '0 0 15px rgba(241, 156, 56, 0.4)',
            }} />
            <div>
              <div style={{
                fontSize: '22px', fontWeight: 800,
                fontFamily: "'Outfit', sans-serif", letterSpacing: '-0.02em',
                lineHeight: '1.2'
              }}>
                <span style={{ color: '#f19c38' }}>OMS</span>{' '}
                <span style={{ color: '#ffffff' }}>{language === 'si' ? 'ද්වාරය' : 'Portal'}</span>
              </div>
              <div style={{ fontSize: '12px', color: '#e2e8f0', textTransform: 'capitalize', marginTop: '2px', opacity: 0.8 }}>
                {t(`${user.role} workspace`)}
              </div>
            </div>
          </div>
        </div>

        {/* Nav links based on Role */}
        <nav style={{ padding: '16px 14px', flex: 1, overflowY: 'auto' }}>
          <div style={{
            fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase',
            letterSpacing: '0.08em', fontWeight: 700, padding: '0 16px', marginBottom: '10px',
          }}>
            {t("Main Menu")}
          </div>

          {/* [VIVA] Sidebar Menu Links per Role: edit here to add/remove menu items for admin, staff, or accountant */}
          {(user.role === 'admin' || user.role === 'staff') && (
            <>
              <SidebarLink to="/portal/dashboard" icon={LayoutDashboard} label={t("Dashboard")} />
              <SidebarLink to="/portal/children" icon={Baby} label={t("Children")} />
              {user.role === 'admin' && (
                <>
                  <SidebarLink to="/portal/staff" icon={Users} label={t("Staff Management")} />
                  <SidebarLink to="/portal/reports" icon={FileText} label={t("Financial Reports")} />
                </>
              )}
              <SidebarLink to="/portal/meals" icon={Calendar} label={t("Meal Scheduling")} />
              <SidebarLink to="/portal/inventory" icon={Package} label={t("View Inventory")} />
              <SidebarLink to="/portal/donations" icon={Heart} label={t("View Donation")} />
              <SidebarLink to="/portal/donors" icon={Users} label={t("Donor Management")} />
            </>
          )}

          {user.role === 'accountant' && (
            <>
              <SidebarLink to="/portal/dashboard" icon={LayoutDashboard} label={t("Dashboard")} />
              <SidebarLink to="/portal/donations" icon={Heart} label={t("Donations")} />
              <SidebarLink to="/portal/income" icon={TrendingUp} label={t("Income")} />
              <SidebarLink to="/portal/expenses" icon={FileText} label={t("Expenses")} />
              <SidebarLink to="/portal/accounts" icon={Landmark} label={t("Bank Account")} />
              <SidebarLink to="/portal/reports" icon={FileText} label={t("Financial Reports")} />
            </>
          )}

          <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', marginTop: '16px', paddingTop: '16px' }} />
          <SidebarLink to="/portal/settings" icon={Settings} label={t("Settings")} />
        </nav>

        {/* User profile & logout */}
        <div style={{
          padding: '16px 14px',
          borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        }}>
          {/* Language Switcher Toggle Row */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 12px',
            borderRadius: '10px',
            backgroundColor: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.05)',
            marginBottom: '10px',
          }}>
            <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>🌐 {language === 'si' ? 'භාෂාව' : 'Language'}</span>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                style={{
                  padding: '3px 8px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '10px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  backgroundColor: language === 'en' ? colors.primary : 'transparent',
                  color: language === 'en' ? '#fff' : '#94a3b8',
                  transition: 'all 0.15s ease'
                }}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('si')}
                style={{
                  padding: '3px 8px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '10px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  backgroundColor: language === 'si' ? colors.primary : 'transparent',
                  color: language === 'si' ? '#fff' : '#94a3b8',
                  transition: 'all 0.15s ease'
                }}
              >
                සිං
              </button>
            </div>
          </div>

          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            padding: '10px 12px', borderRadius: '10px',
            backgroundColor: 'rgba(255,255,255,0.03)',
            marginBottom: '10px',
          }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: `linear-gradient(135deg, ${colors.primary}, #a855f7)`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontSize: '14px', fontWeight: 700, flexShrink: 0,
            }}>
              {user?.name?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div style={{
                fontSize: '13px', fontWeight: 600, color: '#ffffff',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {user?.name}
              </div>
              <div style={{
                fontSize: '11px', color: '#cbd5e1', display: 'flex',
                alignItems: 'center', gap: '4px',
              }}>
                <Shield size={10} color="#fcd34d" />
                <span style={{ textTransform: 'capitalize', color: '#fcd34d' }}>{t(`${user?.role}`)}</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleLogout}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '10px',
              borderRadius: '10px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              backgroundColor: 'transparent',
              color: '#cbd5e1',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = colors.dangerGlow;
              e.currentTarget.style.color = colors.danger;
              e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#cbd5e1';
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
            }}
          >
            <LogOut size={16} />
            {t("Sign Out")}
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <main style={{
        flex: 1,
        minWidth: 0,
        marginLeft: '260px',
        padding: '24px 32px 40px',
        backgroundColor: 'transparent',
        minHeight: '100vh',
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}>
        {/* Top Header Bar with Global Search & Language Selector */}
        <header style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          marginBottom: '28px',
          paddingBottom: '16px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          width: '100%',
        }}>
          <div style={{ flex: 1, maxWidth: '640px' }}>
            <GlobalPortalSearch />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <LanguageSelector />
          </div>
        </header>

        <Routes>
          {/* Common Dashboard */}
          <Route path="/dashboard" element={<Dashboard />} />

          {/* Staff / Admin pages */}
          <Route path="/children" element={
            <ProtectedRoute allowedRoles={['admin', 'staff']}>
              <ChildrenManagement />
            </ProtectedRoute>
          } />
          <Route path="/staff" element={
            <ProtectedRoute allowedRoles={['admin']}>
              <StaffManagement />
            </ProtectedRoute>
          } />
          <Route path="/meals" element={
            <ProtectedRoute allowedRoles={['admin', 'staff']}>
              <MealScheduling />
            </ProtectedRoute>
          } />
          <Route path="/inventory" element={
            <ProtectedRoute allowedRoles={['admin', 'staff']}>
              <InventoryManagement />
            </ProtectedRoute>
          } />

          {/* Accountant pages */}
          <Route path="/income" element={
            <ProtectedRoute allowedRoles={['accountant', 'admin']}>
              <IncomeManagement />
            </ProtectedRoute>
          } />
          <Route path="/expenses" element={
            <ProtectedRoute allowedRoles={['accountant']}>
              <ExpenseManagement />
            </ProtectedRoute>
          } />
          <Route path="/accounts" element={
            <ProtectedRoute allowedRoles={['accountant', 'admin']}>
              <BankAccountManagement />
            </ProtectedRoute>
          } />

          {/* Donations view (accessible to admin, staff, accountant) */}
          <Route path="/donations" element={
            <ProtectedRoute allowedRoles={['admin', 'staff', 'accountant']}>
              <DonationsManagement />
            </ProtectedRoute>
          } />
          <Route path="/donors" element={
            <ProtectedRoute allowedRoles={['admin', 'staff']}>
              <DonorManagement />
            </ProtectedRoute>
          } />

          {/* Financial Reports (accessible to admin and accountant) */}
          <Route path="/reports" element={
            <ProtectedRoute allowedRoles={['admin', 'accountant']}>
              <FinancialReports />
            </ProtectedRoute>
          } />

          {/* Account settings (accessible to all authenticated users) */}
          <Route path="/settings" element={
            <ProtectedRoute allowedRoles={['admin', 'staff', 'accountant']}>
              <PortalSettings />
            </ProtectedRoute>
          } />

          {/* Catch-all portal redirects to dashboard */}
          <Route path="*" element={<Navigate to="/portal/dashboard" replace />} />
        </Routes>
      </main>
    </div>
  );
}

/* ─── Root App component ─── */
export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <Routes>
            {/* Public Website Routes */}
            <Route path="/" element={<PublicWebsite initialTab="home" />} />
            <Route path="/about" element={<PublicWebsite initialTab="about" />} />
            <Route path="/facilities" element={<PublicWebsite initialTab="facilities" />} />
            <Route path="/programs" element={<PublicWebsite initialTab="programs" />} />
            <Route path="/contact" element={<PublicWebsite initialTab="contact" />} />
            <Route path="/donate" element={<PublicWebsite initialTab="donate" />} />

            {/* Authentication */}
            <Route path="/login" element={<LoginPage />} />

            {/* Protected Portal Space */}
            <Route path="/portal/*" element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            } />

            {/* Catch-all redirects to Home */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
