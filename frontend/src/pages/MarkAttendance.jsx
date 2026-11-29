import React, { useState, useContext } from 'react';
import api from '../api/axios';
import { saveAttendanceRecords } from '../api/attendanceApi';
import { Search, Save, ArrowLeft, Loader2, CheckCircle, XCircle, ScanFace, QrCode } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';

function MarkAttendance() {
  const { user } = useContext(AuthContext);
  const teacherDept = user?.department || '';
  const [department, setDepartment] = useState(teacherDept);
  const [semester, setSemester] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [message, setMessage] = useState(null);
  const navigate = useNavigate();

  const handleFetchStudents = async (e) => {
    if (e) e.preventDefault();
    if (!department || !semester) return;

    setLoading(true);
    setHasSearched(false);
    setMessage(null);
    try {
      const res = await api.get(
        `/attendance/students?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}`
      );
      setStudents(res.data);
      const initial = {};
      res.data.forEach((s) => (initial[s.id] = 'Present'));
      setAttendance(initial);
      setHasSearched(true);
    } catch (err) {
      console.error(err);
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to fetch students' });
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = (studentId, status) => {
    setAttendance((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleSave = async () => {
    if (Object.keys(attendance).length === 0) return;

    setSaving(true);
    setMessage(null);
    try {
      await saveAttendanceRecords(date, attendance);
      setMessage({ type: 'success', text: 'Attendance recorded successfully!' });
    } catch (err) {
      console.error(err);
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Failed to save attendance' });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-slate-900/80 border border-white/15 rounded-xl px-4 py-3 text-sm font-bold text-white focus:ring-2 focus:ring-cyan-500/40 outline-none';

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <button
              onClick={() => navigate('/teacher/dashboard')}
              className="flex items-center text-cyan-400 hover:text-cyan-300 font-bold mb-4 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </button>
            <h1 className="text-4xl font-black text-white tracking-tight">Mark Attendance</h1>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/faculty/qr-scan')}
              className="btn-3d inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/40 shadow-lg cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Scan Student QR
            </button>
            <button
              type="button"
              onClick={() => navigate('/faculty/qr-attendance')}
              className="btn-3d inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/40 shadow-lg cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              QR Attendance
            </button>
            <button
              type="button"
              onClick={() => navigate('/faculty/face-attendance')}
              className="btn-3d inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider bg-cyan-600 hover:bg-cyan-500 text-white border border-cyan-400/40 shadow-lg cursor-pointer"
            >
              <ScanFace className="w-4 h-4" />
              Face Detector Attendance
            </button>
          </div>
        </div>

        {/* Selection Form */}
        <Tilt3DCard intensity={3} scale={1.005} className="rounded-3xl mb-8">
          <div className="glass-3d p-6 rounded-3xl">
            <form onSubmit={handleFetchStudents} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                  Department
                </label>
                <select
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setHasSearched(false);
                  }}
                  disabled={Boolean(teacherDept)}
                  required
                  className={`${inputCls} disabled:opacity-75`}
                >
                  <option value="">Select Dept</option>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  required
                  className={inputCls}
                >
                  <option value="">Select Sem</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>Semester {s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="btn-3d bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl py-3 px-4 font-black text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Fetch Students
              </button>
            </form>
          </div>
        </Tilt3DCard>

        {message && (
          <div
            className={`p-4 rounded-2xl mb-6 font-bold flex items-center gap-2 ${
              message.type === 'success'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
            }`}
          >
            {message.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
            {message.text}
          </div>
        )}

        {/* Student List */}
        {students.length > 0 && (
          <div className="glass-3d rounded-3xl overflow-hidden">
            <table className="w-full text-left">
              <thead className="bg-white/5 border-b border-white/10">
                <tr>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Roll No</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Name</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {students.map((student) => (
                  <tr key={student.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 font-bold text-cyan-300">{student.roll_no}</td>
                    <td className="px-6 py-4 font-bold text-white">{student.name}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'Present')}
                          className={`px-4 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                            attendance[student.id] === 'Present'
                              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                              : 'bg-white/10 text-slate-400 hover:bg-white/20'
                          }`}
                        >
                          Present
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'Absent')}
                          className={`px-4 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                            attendance[student.id] === 'Absent'
                              ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                              : 'bg-white/10 text-slate-400 hover:bg-white/20'
                          }`}
                        >
                          Absent
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-6 bg-white/5 border-t border-white/10 flex justify-end">
              <button
                onClick={handleSave}
                disabled={saving}
                className="btn-3d bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl py-3 px-8 font-black text-sm flex items-center gap-2 shadow-xl cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Attendance
              </button>
            </div>
          </div>
        )}

        {students.length === 0 && !loading && hasSearched && (
          <div className="text-center py-20 glass-3d rounded-3xl">
            <p className="text-slate-400 font-bold italic">No students found for this selection.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default MarkAttendance;
