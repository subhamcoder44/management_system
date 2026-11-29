import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api, { BACKEND_URL } from '../api/axios';
import { Mail, Phone, MapPin, User, FileText, Download, GraduationCap, UserCheck, ScanFace, QrCode } from 'lucide-react';
import Tilt3DCard from '../components/Tilt3DCard';

function StudentDashboard() {
  const [profile, setProfile] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [results, setResults] = useState([]);
  const [attendance, setAttendance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('profile');

  useEffect(() => {
    let active = true;
    api.get('/students/me')
      .then((pRes) => {
        if (!active) return;
        setImgError(false);
        setProfile(pRes.data);

        api.get('/results/me')
          .then((res) => { if (active) setResults(res.data); })
          .catch((err) => console.error('Results fetch error:', err));
        api.get('/attendance/me')
          .then((res) => { if (active) setAttendance(res.data); })
          .catch((err) => console.error('Attendance fetch error:', err));
      })
      .catch((err) => {
        console.error('Dashboard fetch error:', err);
        if (active) setError('Failed to load profile data. Please try again later.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleExport = async (format) => {
    try {
      const response = await api.get(`/students/me/export/${format}`, { responseType: 'blob' });
      const blob = response.data;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my_profile.${format === 'excel' ? 'xlsx' : 'pdf'}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('Export failed.');
    }
  };

  const handleExportResults = async (format) => {
    try {
      const response = await api.get(`/results/me/export?format=${format}`, { responseType: 'blob' });
      const blob = response.data;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my_results.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('Result export failed.');
    }
  };

  if (loading) return <div className="pt-16 p-8 text-center text-slate-300 font-bold">Loading your profile...</div>;
  if (error) return <div className="pt-16 p-8 text-center text-rose-400 font-bold">{error}</div>;
  if (!profile) return null;

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8 flex flex-col sm:flex-row justify-between items-center gap-6">
          <div className="text-center sm:text-left">
            <h1 className="text-4xl font-black text-white tracking-tight">
              Welcome, <span className="text-cyan-400">{profile.name.split(' ')[0]}!</span>
            </h1>
            <p className="text-slate-400 font-medium italic mt-1">
              Here is your digital student profile & academic pass.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/student/my-qr"
              className="btn-3d inline-flex items-center px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 text-white rounded-xl text-xs font-black cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 mr-2" /> My QR ID
            </Link>
            <Link
              to="/student/scan"
              className="btn-3d inline-flex items-center px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/40 text-white rounded-xl text-xs font-black cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 mr-2" /> Scan QR Attendance
            </Link>
            <Link
              to="/student/face-enrolment"
              className="btn-3d inline-flex items-center px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/40 text-white rounded-xl text-xs font-black cursor-pointer"
            >
              <ScanFace className="w-3.5 h-3.5 mr-2" /> Face Enrolment
            </Link>
            <button
              onClick={() => handleExport('pdf')}
              className="btn-3d inline-flex items-center px-4 py-2.5 bg-slate-800 border border-slate-700 text-rose-300 rounded-xl text-xs font-black hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 mr-2" /> PDF
            </button>
            <button
              onClick={() => handleExport('excel')}
              className="btn-3d inline-flex items-center px-4 py-2.5 bg-slate-800 border border-slate-700 text-emerald-300 rounded-xl text-xs font-black hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 mr-2" /> EXCEL
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex rounded-2xl glass-holo p-1.5 mb-8 max-w-xs mx-auto sm:mx-0">
          {['profile', 'results', 'attendance'].map((t) => (
            <button
              key={t}
              onClick={() => setActiveTab(t)}
              className={`flex-1 py-2.5 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer ${
                activeTab === t
                  ? 'bg-cyan-600 shadow-lg text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <Tilt3DCard intensity={3} scale={1.005} className="rounded-[2.5rem]">
          <div className="glass-holo rounded-[2.5rem] overflow-hidden">
            {/* Profile Header Card */}
            <div className="px-8 py-10 sm:px-10 bg-indigo-700 border-b border-indigo-600 flex flex-col sm:flex-row items-center sm:items-start gap-8 relative overflow-hidden">
              <div className="flex-shrink-0 relative z-10">
                <div className="p-1 rounded-[1.7rem] bg-cyan-400 shadow-2xl">
                  {profile.photo && !imgError ? (
                    <img
                      className="h-36 w-36 rounded-3xl object-cover"
                      src={`${BACKEND_URL}/uploads/${profile.photo}`}
                      alt={profile.name}
                      onError={() => setImgError(true)}
                    />
                  ) : (
                    <div className="h-36 w-36 rounded-3xl bg-slate-950/40 backdrop-blur-md flex items-center justify-center text-5xl text-white font-black">
                      {profile.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-center sm:text-left relative z-10 pt-2 flex-1">
                <h2 className="text-4xl font-black text-white tracking-tight">{profile.name}</h2>
                <div className="inline-flex items-center gap-2 px-3.5 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold text-white mt-3 border border-white/25">
                  {profile.department} <span className="opacity-40">•</span> Semester {profile.semester}
                </div>

                <div className="mt-6 flex flex-wrap justify-center sm:justify-start gap-3 text-xs font-bold text-indigo-50">
                  <div className="flex items-center bg-black/30 px-3.5 py-2 rounded-xl border border-white/15 font-mono">
                    <FileText className="w-3.5 h-3.5 mr-2 opacity-75" />
                    <span>ROLL: <span className="text-white ml-1">{profile.roll_no}</span></span>
                  </div>
                  <div className="flex items-center bg-black/30 px-3.5 py-2 rounded-xl border border-white/15 font-mono">
                    <FileText className="w-3.5 h-3.5 mr-2 opacity-75" />
                    <span>REG: <span className="text-white ml-1">{profile.registration_no}</span></span>
                  </div>
                  {attendance?.summary?.total > 0 && (
                    <div className="flex items-center bg-emerald-500/20 px-3.5 py-2 rounded-xl border border-emerald-300/30 text-emerald-100">
                      <UserCheck className="w-3.5 h-3.5 mr-1.5" />
                      <span>Attendance: <span className="text-white font-black ml-1">{attendance.summary.percentage}%</span></span>
                    </div>
                  )}
                  {results.length > 0 && (
                    <div className="flex items-center bg-cyan-500/20 px-3.5 py-2 rounded-xl border border-cyan-300/30 text-cyan-100">
                      <GraduationCap className="w-3.5 h-3.5 mr-1.5" />
                      <span>Subjects: <span className="text-white font-black ml-1">{results.length}</span></span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-8 sm:p-10">
              {activeTab === 'profile' ? (
                <dl className="space-y-9">
                  <div>
                    <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full" />
                      Contact Information
                    </dt>
                    <dd className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                        <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                          <Mail className="w-3 h-3" /> Email
                        </div>
                        <div className="text-sm font-bold text-white break-all">{profile.email}</div>
                      </div>
                      {profile.phone && (
                        <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                            <Phone className="w-3 h-3" /> Phone
                          </div>
                          <div className="text-sm font-bold text-white">{profile.phone}</div>
                        </div>
                      )}
                      {profile.address && (
                        <div className="bg-white/5 p-4 rounded-2xl border border-white/10 sm:col-span-2 md:col-span-1">
                          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                            <MapPin className="w-3 h-3" /> Address
                          </div>
                          <div className="text-sm font-bold text-white leading-tight">{profile.address}</div>
                        </div>
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-purple-400 rounded-full" />
                      Personal Particulars
                    </dt>
                    <dd className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                        <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Gender</div>
                        <div className="text-sm font-black text-white">{profile.gender || 'N/A'}</div>
                      </div>
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                        <div className="text-[10px] font-bold text-rose-400 uppercase mb-1">Blood</div>
                        <div className="text-sm font-black text-rose-400">{profile.blood_group || 'N/A'}</div>
                      </div>
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                        <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Birth Date</div>
                        <div className="text-sm font-black text-white truncate">
                          {profile.dob ? new Date(profile.dob).toLocaleDateString() : 'N/A'}
                        </div>
                      </div>
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                        <div className="text-[10px] font-bold text-cyan-400 uppercase mb-1">Class</div>
                        <div className="text-sm font-black text-cyan-300 truncate">
                          S{profile.semester} / {profile.admission_year || 'N/A'}
                        </div>
                      </div>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full" />
                      Emergency & Guardian
                    </dt>
                    <dd className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="bg-indigo-500/10 p-5 rounded-2xl border border-indigo-400/20 flex items-center gap-4">
                        <div className="bg-white/10 p-2.5 rounded-xl"><User className="w-5 h-5 text-indigo-300" /></div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase">Guardian Name</div>
                          <div className="text-sm font-black text-white">{profile.guardian_name || 'N/A'}</div>
                        </div>
                      </div>
                      {profile.guardian_phone && (
                        <div className="bg-indigo-500/10 p-5 rounded-2xl border border-indigo-400/20 flex items-center gap-4">
                          <div className="bg-white/10 p-2.5 rounded-xl"><Phone className="w-5 h-5 text-indigo-300" /></div>
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Guardian Contact</div>
                            <div className="text-sm font-black text-white">{profile.guardian_phone}</div>
                          </div>
                        </div>
                      )}
                    </dd>
                  </div>
                </dl>
              ) : activeTab === 'results' ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-cyan-400" /> Academic Performance
                    </h3>
                    {results.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportResults('pdf')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-400/25 text-xs font-black hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 mr-1.5" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportResults('csv')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 text-xs font-black hover:bg-cyan-500/25 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportResults('xlsx')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 text-xs font-black hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 mr-1.5" /> EXCEL
                        </button>
                      </div>
                    )}
                  </div>

                  {results.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-white/10">
                            <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Semester</th>
                            <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Subject</th>
                            <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Marks</th>
                            <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Grade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {results.map((r, idx) => (
                            <tr key={idx} className="hover:bg-white/5 transition-colors">
                              <td className="py-4 font-bold text-white text-sm">Sem {r.semester}</td>
                              <td className="py-4 font-bold text-slate-300 text-sm">{r.subject_name}</td>
                              <td className="py-4">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/10 text-slate-200">
                                  {r.marks}/{r.total_marks}
                                </span>
                              </td>
                              <td className="py-4">
                                <span
                                  className={`inline-flex items-center px-3 py-1 rounded-xl text-sm font-black ${
                                    r.grade === 'O' || r.grade === 'E' || r.grade === 'A'
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25'
                                      : r.grade === 'F'
                                        ? 'bg-rose-500/20 text-rose-300 border border-rose-400/25'
                                        : 'bg-amber-500/20 text-amber-300 border border-amber-400/25'
                                  }`}
                                >
                                  {r.grade}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="bg-white/5 rounded-[2rem] p-12 text-center border border-white/10">
                      <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <FileText className="w-8 h-8 text-slate-500" />
                      </div>
                      <div className="text-sm font-bold text-slate-400">No results found for your profile yet.</div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <h3 className="text-sm font-black text-white mb-6 uppercase tracking-widest flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-400" /> Attendance Overview
                  </h3>

                  {attendance && attendance.summary.total > 0 ? (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
                        <div className="bg-indigo-500/15 p-4 rounded-3xl border border-indigo-400/25 text-center">
                          <div className="text-[10px] font-bold text-slate-300 uppercase mb-1">Total Days</div>
                          <div className="text-2xl font-black text-indigo-300">{attendance.summary.total}</div>
                        </div>
                        <div className="bg-emerald-500/15 p-4 rounded-3xl border border-emerald-400/25 text-center">
                          <div className="text-[10px] font-bold text-slate-300 uppercase mb-1">Present</div>
                          <div className="text-2xl font-black text-emerald-300">{attendance.summary.present}</div>
                        </div>
                        <div className="bg-rose-500/15 p-4 rounded-3xl border border-rose-400/25 text-center">
                          <div className="text-[10px] font-bold text-slate-300 uppercase mb-1">Absent</div>
                          <div className="text-2xl font-black text-rose-300">{attendance.summary.absent}</div>
                        </div>
                        <div className="bg-cyan-500/15 p-4 rounded-3xl border border-cyan-400/25 text-center">
                          <div className="text-[10px] font-bold text-slate-300 uppercase mb-1">Percentage</div>
                          <div className="text-2xl font-black text-cyan-300">{attendance.summary.percentage}%</div>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead>
                            <tr className="border-b border-white/10">
                              <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Date</th>
                              <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {attendance.history.map((record, idx) => (
                              <tr key={idx} className="hover:bg-white/5 transition-colors">
                                <td className="py-4 font-bold text-white text-sm">
                                  {new Date(record.date).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                                </td>
                                <td className="py-4 text-right">
                                  <span
                                    className={`inline-flex items-center px-3 py-1 rounded-xl text-xs font-black ${
                                      record.status === 'Present'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : 'bg-rose-500/20 text-rose-300'
                                    }`}
                                  >
                                    {record.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="bg-white/5 rounded-[2rem] p-12 text-center border border-white/10">
                      <p className="text-sm font-bold text-slate-400 italic">No attendance records found yet.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </Tilt3DCard>
      </div>
    </div>
  );
}

export default StudentDashboard;
