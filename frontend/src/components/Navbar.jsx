import React, { useContext, useState } from 'react';
import { AuthContext } from '../context/AuthContextInterface';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import {
  LogOut, LayoutDashboard, Users, GraduationCap,
  UserCheck, PieChart, Menu, X, ScanFace, QrCode, ScanLine
} from 'lucide-react';

function Navbar() {
  const { user, role, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate('/');
  };

  const teacherNav = [
    { to: '/teacher/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/teacher/students', label: 'Students', icon: Users },
    { to: '/teacher/marks', label: 'Results', icon: GraduationCap },
    { to: '/teacher/attendance', label: 'Attendance', icon: UserCheck },
    { to: '/faculty/qr-scan', label: 'QR Scan', icon: ScanLine },
    { to: '/faculty/qr-attendance', label: 'Show QR', icon: QrCode },
    { to: '/faculty/face-attendance', label: 'Face Scan', icon: ScanFace },
    { to: '/teacher/analytics', label: 'Analytics', icon: PieChart },
  ];

  const studentNav = [
    { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/student/my-qr', label: 'My QR', icon: QrCode },
    { to: '/student/scan', label: 'Scan QR', icon: ScanLine },
    { to: '/student/face-enrolment', label: 'Face Enrol', icon: ScanFace },
  ];

  const navItems = role === 'teacher' ? teacherNav : role === 'student' ? studentNav : [];

  const userInitial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'U';

  return (
    <header className="sticky top-0 z-50 w-full bg-[#0b1120] border-b border-slate-800 shadow-md">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-6">
          {/* Left: Brand Lockup + Divider + Navigation */}
          <div className="flex items-center gap-6 min-w-0 h-full">
            <Link
              to={role === 'teacher' ? '/teacher/dashboard' : '/student/dashboard'}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 flex-shrink-0"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-cyan-400 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="text-sm sm:text-base font-bold text-white tracking-tight block">
                  Student Portal
                </span>
                <span className="hidden sm:block text-[10px] font-medium text-slate-400 tracking-wide">
                  {role === 'teacher' ? `${user?.department || 'Faculty'} Administration` : 'Student Workspace'}
                </span>
              </div>
            </Link>

            {navItems.length > 0 && (
              <>
                <div className="hidden lg:block h-6 w-px bg-slate-800" />
                <div className="hidden lg:flex items-center gap-1 h-full">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = location.pathname.startsWith(item.to);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        className={`inline-flex items-center gap-2 px-3.5 h-full border-b-2 text-xs font-semibold tracking-wide transition-colors ${
                          active
                            ? 'border-cyan-400 text-white'
                            : 'border-transparent text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Right: User Account Cluster & Sign Out */}
          <div className="flex items-center gap-3 flex-shrink-0">
            {user && (
              <>
                <div className="hidden md:flex items-center gap-2.5 pr-3 border-r border-slate-800">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 text-cyan-400 flex items-center justify-center text-xs font-bold">
                    {userInitial}
                  </div>
                  <div className="leading-tight text-left">
                    <div className="text-xs font-semibold text-slate-100 max-w-[140px] truncate">
                      {user.name}
                    </div>
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {role}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 transition-colors cursor-pointer"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>

                {navItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMobileOpen((prev) => !prev)}
                    className="lg:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                    aria-label="Toggle navigation menu"
                  >
                    {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        {navItems.length > 0 && mobileOpen && (
          <div className="lg:hidden py-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-slate-800 text-white border-cyan-500/60'
                      : 'text-slate-300 hover:text-white bg-slate-900 border-slate-800'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </nav>
    </header>
  );
}

export default Navbar;
