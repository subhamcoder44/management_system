import React, { useState, useContext } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import { Lock, Mail, BookOpen, ShieldCheck, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import api from '../api/axios';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';

// ── Secret access code stored here — share only with school staff ────────────
const TEACHER_ACCESS_CODE = 'STAFFPORTAL@2026';

export default function TeacherLogin() {
  const [unlocked, setUnlocked] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [tab, setTab] = useState('login');

  const handleUnlock = (e) => {
    e.preventDefault();
    if (codeInput === TEACHER_ACCESS_CODE) {
      setUnlocked(true);
      setCodeError('');
    } else {
      setCodeError('Invalid access code. Please contact your school administrator.');
      setCodeInput('');
    }
  };

  // ── Access Code Gate Screen ─────────────────────────────────────────────
  if (!unlocked) {
    return (
      <div className="h-dvh overflow-hidden flex items-center justify-center px-4 py-4 relative">
        <div className="w-full max-w-sm relative z-10 animate-enter-3d">
          <Tilt3DCard className="rounded-[2.25rem]">
            <div className="glass-holo p-8 rounded-[2.25rem] relative overflow-hidden">
              <div className="absolute inset-x-12 top-0 h-[2px] bg-indigo-400/80" />
              <div className="flex justify-center mb-7">
                <div className="relative">
                  <div className="absolute -inset-3 rounded-full border border-indigo-400/35 animate-ping opacity-30" />
                  <div className="bg-indigo-600 p-5 rounded-3xl shadow-[0_14px_34px_rgba(79,70,229,0.5)] border border-indigo-400/40 animate-float-3d relative z-10">
                    <ShieldCheck className="w-10 h-10 text-white" />
                  </div>
                </div>
              </div>

              <h1 className="text-center text-3xl font-black text-white mb-1.5 tracking-tight">
                Staff <span className="text-indigo-400">Entrance</span>
              </h1>
              <p className="text-center text-xs text-slate-400 mb-8 font-bold uppercase tracking-widest">
                Student Management System
              </p>

              <form onSubmit={handleUnlock} className="space-y-5">
                <div className="relative">
                  <label className="block text-[10px] font-black text-indigo-300 uppercase tracking-widest mb-2 px-1 text-center">
                    Enter Access Code
                  </label>
                  <div className="relative">
                    <input
                      type={showCode ? 'text' : 'password'}
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="••••••••••••"
                      autoComplete="off"
                      required
                      className="w-full bg-slate-950/80 text-white placeholder-slate-500 border border-slate-700 rounded-2xl py-4 px-5 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-400 transition-all font-mono tracking-[0.25em] text-center"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode(!showCode)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
                    >
                      {showCode ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {codeError && (
                  <div className="bg-rose-500/15 border border-rose-400/30 rounded-2xl p-3.5 text-rose-300 text-[11px] font-bold flex items-center gap-3">
                    <div className="w-1 h-5 bg-rose-500 rounded-full" />
                    {codeError}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn-3d w-full py-4 rounded-2xl text-xs font-black text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg border border-indigo-400/40 uppercase tracking-widest cursor-pointer"
                >
                  Verify Identity
                </button>
              </form>

              <div className="text-center mt-6">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Student Portal
                </Link>
              </div>
            </div>
          </Tilt3DCard>
        </div>
      </div>
    );
  }

  // ── Teacher Login / Register (shown only after code verified) ─────────────
  return (
    <div className="h-dvh overflow-hidden flex flex-col relative">
      {/* Header */}
      <header className="w-full bg-[#0b1120] border-b border-slate-800 shadow-md flex-shrink-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-indigo-400 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <span className="font-bold text-white text-sm sm:text-base tracking-tight block">
              Teacher Portal
            </span>
            <span className="text-[10px] font-medium text-slate-400 tracking-wide block">
              Faculty Administration
            </span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden sm:flex items-center gap-1.5 text-[10px] text-emerald-400 bg-slate-900 border border-slate-700 px-3 py-1 rounded-md font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" /> Verified Staff
            </span>
            <Link
              to="/"
              className="text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-1.5 rounded-lg transition-colors"
            >
              Student Portal
            </Link>
          </div>
        </div>
      </header>

      <div className="relative flex-1 flex flex-col justify-center py-4 sm:px-6 lg:px-8 min-h-0 overflow-hidden">
        <div className="relative z-10 sm:mx-auto sm:w-full sm:max-w-md px-4 animate-enter-3d">
          <div className="text-center mb-4">
            <h2 className="text-3xl sm:text-4xl font-black text-white mb-1 tracking-tighter">
              {tab === 'login' ? 'Welcome Back' : 'Create Profile'}
            </h2>
            <p className="text-[10px] font-black text-indigo-300 uppercase tracking-[0.25em]">
              Student Management System
            </p>
          </div>

          {/* Tabs */}
          <div className="flex rounded-2xl glass-3d p-1 mb-4">
            <button
              onClick={() => setTab('login')}
              className={`flex-1 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-indigo-600 shadow-lg text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setTab('register')}
              className={`flex-1 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-indigo-600 shadow-lg text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              Join Staff
            </button>
          </div>

          {tab === 'login' ? <TeacherLoginForm /> : <TeacherRegisterForm />}
        </div>
      </div>
    </div>
  );
}

// ── Teacher Login Form ──────────────────────────────────────────────────────
function TeacherLoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { success, message, role } = await login(email, password);
    if (success) {
      if (role === 'teacher') navigate('/teacher/dashboard');
      else {
        setError('This account is not a teacher account.');
        setLoading(false);
      }
    } else {
      setError(message);
      setLoading(false);
    }
  };

  return (
    <Tilt3DCard intensity={6} className="rounded-[2.25rem]">
      <div className="glass-holo py-9 px-8 rounded-[2.25rem] relative overflow-hidden">
        <div className="absolute inset-x-10 top-0 h-[2px] bg-indigo-400/75" />
        {error && (
          <div className="mb-6 bg-rose-500/15 border border-rose-400/30 p-4 rounded-2xl text-rose-300 text-xs font-black flex items-center gap-3">
            <div className="w-1 h-5 bg-rose-500 rounded-full" />
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
              Professional Email
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-indigo-400/75" />
              </div>
              <input
                type="email"
                required
                placeholder="teacher@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="block w-full pl-12 pr-4 py-3.5 bg-slate-950/80 border border-white/15 rounded-2xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
              Secure Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-indigo-400/75" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="block w-full pl-12 pr-12 py-3.5 bg-slate-950/80 border border-white/15 rounded-2xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full py-4 px-4 rounded-2xl text-xs font-black uppercase tracking-widest text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg border border-indigo-400/40 disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'AUTHENTICATING...' : 'ACCESS PORTAL'}
          </button>
          <div className="text-center mt-4">
            <Link
              to="/teacher/forgot-password"
              className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-300 hover:text-indigo-200 transition-colors"
            >
              Account Recovery
            </Link>
          </div>
        </form>
      </div>
    </Tilt3DCard>
  );
}

// ── Teacher Register Form ───────────────────────────────────────────────────
function TeacherRegisterForm() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', subject: '', department: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!form.department) return setError('Please select your department');
    if (form.password !== form.confirmPassword) return setError('Passwords do not match');
    if (form.password.length < 6) return setError('Password must be at least 6 characters');
    setLoading(true);
    try {
      await api.post('/auth/register', {
        name: form.name,
        email: form.email,
        password: form.password,
        subject: form.subject,
        department: form.department,
      });
      const loginResult = await login(form.email, form.password);
      if (!loginResult.success) {
        setError(loginResult.message || 'Account created, but automatic login failed.');
        setLoading(false);
        return;
      }
      navigate('/teacher/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Registration failed');
      setLoading(false);
    }
  };

  const inpClass =
    'block w-full bg-slate-900/90 border border-slate-700 rounded-xl py-2 px-3 text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 text-xs sm:text-sm transition-all outline-none';

  return (
    <Tilt3DCard className="rounded-[2rem]">
      <div className="glass-3d py-5 px-6 sm:px-7 rounded-[2rem]">
        {error && (
          <div className="mb-3 bg-rose-500/15 border border-rose-400/30 p-2.5 rounded-xl text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Full Name *</label>
              <input
                type="text"
                name="name"
                required
                placeholder="Dr. Priya Sharma"
                value={form.name}
                onChange={handleChange}
                className={inpClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Department *</label>
              <select
                name="department"
                required
                value={form.department}
                onChange={handleChange}
                className={inpClass}
              >
                <option value="">Select dept</option>
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Email *</label>
              <input
                type="email"
                name="email"
                required
                placeholder="teacher@campus.edu"
                value={form.email}
                onChange={handleChange}
                className={inpClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Subject (opt)</label>
              <input
                type="text"
                name="subject"
                placeholder="e.g. Mathematics"
                value={form.subject}
                onChange={handleChange}
                className={inpClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Password *</label>
              <input
                type="password"
                name="password"
                required
                placeholder="6+ chars"
                value={form.password}
                onChange={handleChange}
                className={inpClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">Confirm *</label>
              <input
                type="password"
                name="confirmPassword"
                required
                placeholder="Re-enter"
                value={form.confirmPassword}
                onChange={handleChange}
                className={inpClass}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full mt-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Creating Account...' : 'Create Teacher Account'}
          </button>
        </form>
      </div>
    </Tilt3DCard>
  );
}
