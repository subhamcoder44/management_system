import React, { useState, useEffect, useContext } from 'react';
import api from '../api/axios';
import StatCard from '../components/StatCard';
import Tilt3DCard from '../components/Tilt3DCard';
import { AuthContext } from '../context/AuthContextInterface';
import { Users, BookOpen, GraduationCap, PieChart, UserCheck, Sparkles, ArrowUpRight, ScanFace } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function TeacherDashboard() {
  const [stats, setStats] = useState({ total: 0, deptStats: [], semStats: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);

  useEffect(() => {
    let active = true;
    api.get('/teachers/stats')
      .then((response) => {
        if (active) setStats(response.data);
      })
      .catch((err) => {
        console.error(err);
        if (active) setError('Failed to fetch statistics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <div className="pt-16 p-8 text-center text-slate-300 font-bold">Loading dashboard...</div>;
  if (error) return <div className="pt-16 p-8 text-center text-rose-400 font-bold">{error}</div>;

  const totalCount = Math.max(stats.total || 0, 1);

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Hero Command Banner */}
        <Tilt3DCard intensity={3} scale={1.005} className="rounded-[2.25rem]">
          <div className="glass-holo rounded-[2.25rem] p-7 sm:p-9 relative overflow-hidden">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 relative z-10">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 text-[10px] font-black uppercase tracking-[0.2em] mb-3">
                  <Sparkles className="w-3 h-3 text-cyan-300" />
                  {user?.department ? `${user.department} Control Center` : 'Department Control Center'}
                </div>
                <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                  Welcome back, <span className="text-cyan-400">{user?.name?.split(' ')[0] || 'Faculty'}</span>
                </h1>
                <p className="text-slate-300/85 text-sm font-medium mt-1.5">
                  Manage student directory, upload bulk PDF/CSV/Excel results, track attendance, and explore live analytics.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => navigate('/teacher/marks')}
                  className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 shadow-lg cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4 mr-2" />
                  Enter Marks
                </button>
                <button
                  onClick={() => navigate('/teacher/analytics')}
                  className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer"
                >
                  <PieChart className="w-4 h-4 mr-2 text-cyan-400" />
                  Analytics
                </button>
                <button
                  onClick={() => navigate('/teacher/attendance')}
                  className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4 mr-2 text-indigo-400" />
                  Attendance
                </button>
                <button
                  onClick={() => navigate('/faculty/face-attendance')}
                  className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/40 shadow-lg cursor-pointer"
                >
                  <ScanFace className="w-4 h-4 mr-2" />
                  Face Scan
                </button>
                <button
                  onClick={() => navigate('/teacher/students')}
                  className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/40 shadow-lg cursor-pointer"
                >
                  <Users className="w-4 h-4 mr-2" />
                  Manage Directory
                  <ArrowUpRight className="w-3.5 h-3.5 ml-1.5" />
                </button>
              </div>
            </div>
          </div>
        </Tilt3DCard>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
          <StatCard
            title="Total Students"
            value={stats.total}
            subtitle="Active Enrolled Profiles"
            icon={<Users className="w-6 h-6 text-cyan-300" />}
            bgClass="bg-cyan-500/20"
          />
          <StatCard
            title="Departments"
            value={stats.deptStats.length}
            subtitle="Scoped Department Scope"
            icon={<BookOpen className="w-6 h-6 text-purple-300" />}
            bgClass="bg-purple-500/20"
          />
          <StatCard
            title="Semesters"
            value={stats.semStats.length}
            subtitle="Active Academic Cohorts"
            icon={<GraduationCap className="w-6 h-6 text-indigo-300" />}
            bgClass="bg-indigo-500/20"
          />
        </div>

        {/* Breakdown Panels with Solid Progress Bars */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Tilt3DCard intensity={4} scale={1.008} className="rounded-[2rem]">
            <div className="glass-holo p-8 rounded-[2rem] h-full">
              <h2 className="text-xl font-black text-white mb-6 flex items-center gap-2.5">
                <span className="w-2 h-6 bg-indigo-500 rounded-full" />
                Department Reach
              </h2>
              <div className="space-y-4">
                {stats.deptStats.map((dept, index) => {
                  const pct = Math.min(100, Math.round((dept.count / totalCount) * 100));
                  return (
                    <div
                      key={index}
                      className="bg-slate-900/70 hover:bg-slate-800/80 p-4 rounded-2xl border border-slate-800 transition-all"
                    >
                      <div className="flex justify-between items-center mb-2.5">
                        <span className="font-bold text-slate-100">{dept.department}</span>
                        <span className="bg-indigo-600 text-white py-1 px-3.5 rounded-xl text-xs font-black tabular-nums">
                          {dept.count} Students ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {stats.deptStats.length === 0 && (
                  <p className="text-slate-400 font-medium italic text-center py-6">No department logs found.</p>
                )}
              </div>
            </div>
          </Tilt3DCard>

          <Tilt3DCard intensity={4} scale={1.008} className="rounded-[2rem]">
            <div className="glass-holo p-8 rounded-[2rem] h-full">
              <h2 className="text-xl font-black text-white mb-6 flex items-center gap-2.5">
                <span className="w-2 h-6 bg-cyan-400 rounded-full" />
                Academic Status
              </h2>
              <div className="space-y-4">
                {stats.semStats.map((sem, index) => {
                  const pct = Math.min(100, Math.round((sem.count / totalCount) * 100));
                  return (
                    <div
                      key={index}
                      className="bg-slate-900/70 hover:bg-slate-800/80 p-4 rounded-2xl border border-slate-800 transition-all"
                    >
                      <div className="flex justify-between items-center mb-2.5">
                        <span className="font-bold text-slate-100 px-1">Semester {sem.semester}</span>
                        <span className="bg-cyan-600 text-white py-1 px-3.5 rounded-xl text-xs font-black tabular-nums">
                          {sem.count} Students ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full bg-cyan-500 transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {stats.semStats.length === 0 && (
                  <p className="text-slate-400 font-medium italic text-center py-6">No active semester stats.</p>
                )}
              </div>
            </div>
          </Tilt3DCard>
        </div>
      </div>
    </div>
  );
}

export default TeacherDashboard;
