import React, { useState, useEffect } from 'react';
import api from '../api/axios';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import { Users, ArrowLeft, RefreshCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Tilt3DCard from '../components/Tilt3DCard';

const COLORS = ['#6366f1', '#22d3ee', '#a855f7', '#f43f5e', '#f59e0b', '#10b981', '#3b82f6'];

function AnalyticsDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    api.get('/analytics/summary')
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        console.error('Error fetching analytics:', err);
        if (active) setError(err.response?.data?.message || 'Failed to load analytics data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/analytics/summary');
      setData(res.data);
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setError(err.response?.data?.message || 'Failed to load analytics data.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <RefreshCcw className="w-8 h-8 text-cyan-400 animate-spin" />
        <p className="text-slate-300 font-bold tracking-tight">Gathering insights...</p>
      </div>
    </div>
  );

  if (error || !data) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="glass-3d p-8 rounded-3xl text-center max-w-md space-y-4">
        <p className="text-rose-400 font-bold">{error || 'No analytics data available.'}</p>
        <div className="flex justify-center gap-3">
          <button
            onClick={() => navigate('/teacher/dashboard')}
            className="px-4 py-2 rounded-xl bg-white/10 text-slate-200 text-xs font-bold hover:bg-white/15"
          >
            Back to Dashboard
          </button>
          <button
            onClick={fetchAnalytics}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-500"
          >
            Retry
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-10">
          <div>
            <div className="flex items-center gap-2 text-cyan-400 mb-2">
              <button
                onClick={() => navigate('/teacher/dashboard')}
                className="hover:bg-white/10 p-1.5 rounded-lg transition-colors cursor-pointer"
                title="Back to Dashboard"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xs font-black uppercase tracking-widest">Teacher Portal</span>
            </div>
            <h1 className="text-4xl font-black text-white tracking-tight">Analytics Dashboard</h1>
          </div>

          <Tilt3DCard intensity={10} className="rounded-3xl">
            <div className="flex items-center gap-4 glass-3d p-4 rounded-3xl">
              <div className="bg-indigo-500/20 border border-indigo-400/30 p-3 rounded-2xl text-indigo-300">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">
                  Total Enrollment
                </p>
                <h2 className="text-2xl font-black text-white leading-none">{data.total}</h2>
              </div>
            </div>
          </Tilt3DCard>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          <Tilt3DCard intensity={3} scale={1.006} className="rounded-[2.25rem]">
            <div className="glass-3d p-8 rounded-[2.25rem]">
              <h3 className="text-lg font-black text-white mb-8 flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-indigo-400 rounded-full shadow-[0_0_10px_rgba(129,140,248,0.8)]" />
                Department-wise Students
              </h3>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.departments}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.08)" />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '1rem',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: '#f8fafc',
                      }}
                    />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {data.departments.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Tilt3DCard>

          <Tilt3DCard intensity={3} scale={1.006} className="rounded-[2.25rem]">
            <div className="glass-3d p-8 rounded-[2.25rem]">
              <h3 className="text-lg font-black text-white mb-8 flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-cyan-400 rounded-full shadow-[0_0_10px_rgba(34,211,238,0.8)]" />
                Semester Distribution
              </h3>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.semesters}
                      innerRadius={80}
                      outerRadius={104}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {data.semesters.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '1rem',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      align="center"
                      iconType="circle"
                      formatter={(value) => <span className="text-xs font-bold text-slate-300">{value}</span>}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Tilt3DCard>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="glass-3d p-8 rounded-[2rem] md:col-span-1">
            <h3 className="text-xs font-black text-slate-300 mb-6 uppercase tracking-widest">Gender Mix</h3>
            <div className="space-y-3.5">
              {data.genders.map((g, idx) => (
                <div key={idx} className="flex items-center justify-between p-3.5 bg-white/5 rounded-2xl border border-white/10">
                  <span className="text-sm font-bold text-slate-200">{g.name}</span>
                  <span className="text-lg font-black text-cyan-400">{g.value}</span>
                </div>
              ))}
            </div>
          </div>

          <Tilt3DCard intensity={4} className="md:col-span-2 rounded-[2rem]">
            <div className="bg-gradient-to-br from-indigo-600/80 via-purple-700/80 to-cyan-700/70 backdrop-blur-xl border border-white/20 p-8 rounded-[2rem] shadow-2xl text-white relative overflow-hidden h-full">
              <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl" />
              <h3 className="text-xl font-black mb-4 relative z-10">Data Insights</h3>
              <p className="text-indigo-100 font-medium mb-6 relative z-10 leading-relaxed">
                The current enrollment shows high engagement in {data.departments[0]?.name || 'various'} departments.
                Most students are currently active in {data.semesters[0]?.name || 'initial'} semesters.
              </p>
              <div className="flex flex-wrap gap-4 relative z-10">
                <div className="bg-black/25 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/15">
                  <span className="text-[10px] font-black uppercase text-indigo-200 block">Departments</span>
                  <span className="text-xl font-black">{data.departments.length}</span>
                </div>
                <div className="bg-black/25 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/15">
                  <span className="text-[10px] font-black uppercase text-indigo-200 block">Active Semesters</span>
                  <span className="text-xl font-black">{data.semesters.length}</span>
                </div>
              </div>
            </div>
          </Tilt3DCard>
        </div>
      </div>
    </div>
  );
}

export default AnalyticsDashboard;
