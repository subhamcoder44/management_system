import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import { GraduationCap, ShieldCheck, Sparkles } from 'lucide-react';
import api from '../api/axios';
import { DEPARTMENTS, BLOOD_GROUPS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';

// ── Student Portal (default landing) ───────────────────────────────────────
function StudentPortal() {
  const [tab, setTab] = useState('login');

  return (
    <div className="min-h-screen flex flex-col relative">
      {/* Header */}
      <div className="fixed top-3 left-3 right-3 z-50 rounded-2xl glass-3d py-3.5 px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="bg-gradient-to-br from-cyan-500 to-indigo-600 text-white rounded-2xl p-2.5 shadow-[0_8px_22px_rgba(6,182,212,0.4)] animate-float-3d">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <span className="font-black text-white text-lg tracking-tight block leading-none">
              Student Portal
            </span>
            <span className="text-[10px] font-bold text-cyan-300/75 uppercase tracking-widest mt-1 block">
              Student Management System
            </span>
          </div>
        </div>

        <Link
          to="/teacher/login"
          className="btn-3d inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-indigo-200 bg-white/5 hover:bg-white/10 border border-white/15 transition-all"
        >
          <ShieldCheck className="w-4 h-4 text-indigo-400" />
          Staff Entrance
        </Link>
      </div>

      <div className="relative flex-1 flex flex-col justify-center pt-28 pb-16 sm:px-6 lg:px-8">
        <div className="relative z-10 sm:mx-auto sm:w-full sm:max-w-xl px-4 animate-enter-3d">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/25 text-cyan-300 text-[10px] font-black uppercase tracking-[0.2em] mb-4">
              <Sparkles className="w-3.5 h-3.5" /> Interactive 3D Academic Hub
            </div>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-2 tracking-tighter drop-shadow-[0_6px_24px_rgba(56,189,248,0.3)]">
              {tab === 'login' ? 'Keep Learning' : 'Start Journey'}
            </h2>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-[0.25em]">
              Student Registration & Academic Hub
            </p>
          </div>

          {/* Tabs */}
          <div className="flex rounded-2xl glass-3d p-1.5 mb-8">
            <button
              onClick={() => setTab('login')}
              className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer ${
                tab === 'login'
                  ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 shadow-[0_8px_20px_rgba(6,182,212,0.35)] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setTab('register')}
              className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer ${
                tab === 'register'
                  ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 shadow-[0_8px_20px_rgba(6,182,212,0.35)] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              New Student
            </button>
          </div>

          {tab === 'login' ? <StudentLogin /> : <StudentRegister />}
        </div>
      </div>
    </div>
  );
}

// ── Student Login Form ──────────────────────────────────────────────────────
function StudentLogin() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { success, message, role } = await login(identifier, password);
    if (success) {
      navigate(role === 'student' ? '/student/dashboard' : '/teacher/dashboard');
    } else {
      setError(message);
      setLoading(false);
    }
  };

  return (
    <Tilt3DCard intensity={5} scale={1.01} className="rounded-[2rem]">
      <div className="glass-3d py-8 px-8 rounded-[2rem]">
        {error && (
          <div className="mb-5 bg-rose-500/15 border border-rose-400/30 p-3.5 rounded-xl text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Email or Roll Number
            </label>
            <input
              type="text"
              required
              placeholder="e.g. rahul@campus.edu or CST001"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="block w-full bg-slate-900/80 border border-white/15 rounded-xl py-3 px-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-400 sm:text-sm transition-all outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Password
            </label>
            <input
              type="password"
              required
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="block w-full bg-slate-900/80 border border-white/15 rounded-xl py-3 px-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-400 sm:text-sm transition-all outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full py-3.5 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 shadow-[0_10px_28px_rgba(6,182,212,0.35)] disabled:opacity-60 mt-2 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
          <div className="text-center mt-4">
            <Link
              to="/forgot-password"
              className="text-xs font-bold text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
            >
              Forgot Password?
            </Link>
          </div>
        </form>
      </div>
    </Tilt3DCard>
  );
}

// ── Student Register Form ───────────────────────────────────────────────────
function StudentRegister() {
  const [form, setForm] = useState({
    name: '', email: '', roll_no: '', registration_no: '',
    department: '', semester: '', password: '', confirmPassword: '',
    gender: '', dob: '', blood_group: '', admission_year: '',
    guardian_name: '', guardian_phone: '',
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirmPassword) return setError('Passwords do not match');
    if (form.password.length < 6) return setError('Password must be at least 6 characters');
    setLoading(true);
    try {
      await api.post('/auth/register/student', {
        name: form.name, email: form.email, roll_no: form.roll_no,
        registration_no: form.registration_no, department: form.department,
        semester: form.semester, password: form.password,
        gender: form.gender, dob: form.dob || null,
        blood_group: form.blood_group,
        admission_year: form.admission_year,
        guardian_name: form.guardian_name, guardian_phone: form.guardian_phone,
      });
      const loginResult = await login(form.email, form.password);
      if (!loginResult.success) {
        setError(loginResult.message || 'Registered, but automatic login failed.');
        setLoading(false);
        return;
      }
      navigate('/student/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Registration failed');
      setLoading(false);
    }
  };

  const inp = (label, name, type = 'text', required = false, placeholder = '') => (
    <div>
      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
        {label}{required && ' *'}
      </label>
      <input
        type={type}
        name={name}
        required={required}
        placeholder={placeholder}
        value={form[name]}
        onChange={handleChange}
        className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 text-sm transition-all font-bold outline-none"
      />
    </div>
  );

  return (
    <Tilt3DCard intensity={3} scale={1.005} className="rounded-[2.5rem]">
      <div className="glass-3d py-8 px-8 rounded-[2.5rem] max-h-[70vh] overflow-y-auto custom-scrollbar">
        {error && (
          <div className="mb-4 bg-rose-500/15 border border-rose-400/30 p-4 rounded-2xl text-rose-300 text-xs font-black flex items-center gap-3">
            <div className="w-1 h-5 bg-rose-500 rounded-full" />
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-8">
          <section>
            <h3 className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.2em] mb-5 border-b border-white/10 pb-3 flex items-center gap-3">
              <span className="w-2 h-2 bg-cyan-400 rounded-full shadow-[0_0_10px_rgba(34,211,238,0.7)]" />
              Identity & Academic
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">{inp('Full Name', 'name', 'text', true, 'Legal Name')}</div>
              <div className="col-span-2">{inp('Professional Email', 'email', 'email', true, 'you@campus.edu')}</div>
              <div>{inp('Roll ID', 'roll_no', 'text', true, 'e.g. CST001')}</div>
              <div>{inp('Registration', 'registration_no', 'text', false, 'Univ Seq')}</div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                  Department *
                </label>
                <select
                  name="department"
                  required
                  value={form.department}
                  onChange={handleChange}
                  className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 text-white focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 text-sm transition-all font-bold outline-none"
                >
                  <option value="">Select</option>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                  Semester *
                </label>
                <select
                  name="semester"
                  required
                  value={form.semester}
                  onChange={handleChange}
                  className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 text-white focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 text-sm transition-all font-bold outline-none"
                >
                  <option value="">Select</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Sem {s}</option>)}
                </select>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.2em] mb-5 border-b border-white/10 pb-3 flex items-center gap-3">
              <span className="w-2 h-2 bg-indigo-400 rounded-full" />
              Personal Particulars
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                  Gender
                </label>
                <select
                  name="gender"
                  value={form.gender}
                  onChange={handleChange}
                  className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 text-sm transition-all font-bold outline-none"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                  Blood Group
                </label>
                <select
                  name="blood_group"
                  value={form.blood_group}
                  onChange={handleChange}
                  className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 text-sm transition-all font-bold outline-none"
                >
                  <option value="">Select</option>
                  {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                </select>
              </div>
              <div>{inp('Date of Birth', 'dob', 'date')}</div>
              <div>{inp('Admission', 'admission_year', 'number', false, 'YYYY')}</div>
            </div>
          </section>

          <section>
            <h3 className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em] mb-5 border-b border-white/10 pb-3 flex items-center gap-3">
              <span className="w-2 h-2 bg-emerald-400 rounded-full shadow-[0_0_10px_rgba(16,185,129,0.6)]" />
              Guardian & Emergency
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>{inp('Legal Guardian', 'guardian_name', 'text', false, 'Full Name')}</div>
              <div>{inp('Primary Contact', 'guardian_phone', 'tel', false, 'Phone No')}</div>
            </div>
          </section>

          <section>
            <h3 className="text-[10px] font-black text-purple-300 uppercase tracking-[0.2em] mb-5 border-b border-white/10 pb-3 flex items-center gap-3">
              <span className="w-2 h-2 bg-purple-400 rounded-full" />
              Security
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>{inp('Password', 'password', 'password', true, 'Min. 6 chars')}</div>
              <div>{inp('Confirm', 'confirmPassword', 'password', true, 'Match')}</div>
            </div>
          </section>

          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full py-4 px-4 rounded-2xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 shadow-[0_12px_28px_-5px_rgba(6,182,212,0.45)] disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'INITIALIZING ACCOUNT...' : 'COMPLETE ENROLLMENT'}
          </button>
        </form>
      </div>
    </Tilt3DCard>
  );
}

export default StudentPortal;
