import React, { useContext } from 'react';
import { AuthContext } from '../context/AuthContextInterface';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { LogOut, User, LayoutDashboard, Users, GraduationCap, UserCheck, PieChart } from 'lucide-react';

function Navbar() {
  const { user, role, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const teacherNav = [
    { to: '/teacher/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/teacher/students', label: 'Students', icon: Users },
    { to: '/teacher/marks', label: 'Marks', icon: GraduationCap },
    { to: '/teacher/attendance', label: 'Attendance', icon: UserCheck },
    { to: '/teacher/analytics', label: 'Analytics', icon: PieChart },
  ];

  return (
    <nav className="fixed top-3 left-3 right-3 z-50 rounded-2xl glass-3d">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center gap-6">
            <Link
              to={role === 'teacher' ? '/teacher/dashboard' : '/student/dashboard'}
              className="group flex items-center gap-3 perspective-1000"
            >
              <div className="bg-gradient-to-br from-indigo-500 via-purple-500 to-cyan-500 p-2 rounded-xl shadow-[0_8px_20px_rgba(99,102,241,0.45)] transform group-hover:rotate-y-12 group-hover:scale-105 transition-all duration-300">
                <div className="w-5 h-5 text-white flex items-center justify-center font-black text-xs italic">
                  S
                </div>
              </div>
              <span className="text-lg sm:text-xl font-black text-white tracking-tight">
                Student <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-cyan-400 italic">Portal</span>
              </span>
            </Link>

            {role === 'teacher' && (
              <div className="hidden lg:flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
                {teacherNav.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        active
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-500/30'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <>
                <div className="hidden md:flex items-center px-3.5 py-1.5 bg-white/5 border border-white/10 rounded-full text-slate-200">
                  <User className="w-3.5 h-3.5 mr-2 text-cyan-400" />
                  <span className="text-xs font-bold tracking-wide uppercase">{user.name}</span>
                  <span className="mx-2 text-white/20">|</span>
                  <span className="text-[10px] bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 px-2 py-0.5 rounded-md font-black uppercase tracking-tight">
                    {role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="btn-3d inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 shadow-[0_6px_18px_rgba(244,63,94,0.35)] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 mr-1.5" />
                  Sign Out
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
