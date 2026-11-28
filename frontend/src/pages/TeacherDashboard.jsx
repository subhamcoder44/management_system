import React, { useState, useEffect } from 'react';
import api from '../api/axios';
import StatCard from '../components/StatCard';
import Tilt3DCard from '../components/Tilt3DCard';
import { Users, BookOpen, GraduationCap, PieChart, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function TeacherDashboard() {
  const [stats, setStats] = useState({ total: 0, deptStats: [], semStats: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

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

  if (loading) return <div className="pt-32 p-8 text-center text-slate-300 font-bold">Loading dashboard...</div>;
  if (error) return <div className="pt-32 p-8 text-center text-rose-400 font-bold">{error}</div>;

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-10">
          <div>
            <h1 className="text-4xl font-black text-white tracking-tight">Dashboard</h1>
            <p className="text-slate-400 font-medium italic mt-1">
              Welcome back to your department control center.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate('/teacher/marks')}
              className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-emerald-500 to-teal-600 shadow-[0_8px_20px_rgba(16,185,129,0.35)] cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 mr-2" />
              Enter Marks
            </button>
            <button
              onClick={() => navigate('/teacher/analytics')}
              className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-200 glass-3d hover:bg-white/10 cursor-pointer"
            >
              <PieChart className="w-4 h-4 mr-2 text-cyan-400" />
              Analytics
            </button>
            <button
              onClick={() => navigate('/teacher/attendance')}
              className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-200 glass-3d hover:bg-white/10 cursor-pointer"
            >
              <UserCheck className="w-4 h-4 mr-2 text-indigo-400" />
              Attendance
            </button>
            <button
              onClick={() => navigate('/teacher/students')}
              className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_8px_20px_rgba(139,92,246,0.4)] cursor-pointer"
            >
              <Users className="w-4 h-4 mr-2" />
              Manage Directory
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-7 mb-10">
          <StatCard
            title="Total Students"
            value={stats.total}
            icon={<Users className="w-6 h-6 text-cyan-300" />}
            bgClass="bg-cyan-500/15"
          />
          <StatCard
            title="Departments"
            value={stats.deptStats.length}
            icon={<BookOpen className="w-6 h-6 text-purple-300" />}
            bgClass="bg-purple-500/15"
          />
          <StatCard
            title="Semesters"
            value={stats.semStats.length}
            icon={<GraduationCap className="w-6 h-6 text-indigo-300" />}
            bgClass="bg-indigo-500/15"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Tilt3DCard intensity={4} scale={1.008} className="rounded-[2rem]">
            <div className="glass-3d p-8 rounded-[2rem] h-full">
              <h2 className="text-xl font-black text-white mb-6 flex items-center gap-2.5">
                <span className="w-2 h-6 bg-indigo-500 rounded-full shadow-[0_0_12px_rgba(99,102,241,0.7)]" />
                Department Reach
              </h2>
              <div className="space-y-3.5">
                {stats.deptStats.map((dept, index) => (
                  <div
                    key={index}
                    className="flex justify-between items-center bg-white/5 hover:bg-white/10 p-4 rounded-2xl border border-white/10 transition-all"
                  >
                    <span className="font-bold text-slate-200">{dept.department}</span>
                    <span className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white py-1.5 px-4 rounded-xl text-xs font-black shadow-lg shadow-indigo-500/25">
                      {dept.count} Students
                    </span>
                  </div>
                ))}
                {stats.deptStats.length === 0 && (
                  <p className="text-slate-400 font-medium italic text-center py-6">No department logs found.</p>
                )}
              </div>
            </div>
          </Tilt3DCard>

          <Tilt3DCard intensity={4} scale={1.008} className="rounded-[2rem]">
            <div className="glass-3d p-8 rounded-[2rem] h-full">
              <h2 className="text-xl font-black text-white mb-6 flex items-center gap-2.5">
                <span className="w-2 h-6 bg-cyan-400 rounded-full shadow-[0_0_12px_rgba(34,211,238,0.7)]" />
                Academic Status
              </h2>
              <div className="space-y-3.5">
                {stats.semStats.map((sem, index) => (
                  <div
                    key={index}
                    className="flex justify-between items-center bg-white/5 hover:bg-white/10 p-4 rounded-2xl border border-white/10 transition-all"
                  >
                    <span className="font-bold text-slate-200 px-1">Semester {sem.semester}</span>
                    <span className="bg-gradient-to-r from-cyan-500 to-blue-600 text-white py-1.5 px-4 rounded-xl text-xs font-black shadow-lg shadow-cyan-500/25">
                      {sem.count} Students
                    </span>
                  </div>
                ))}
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
