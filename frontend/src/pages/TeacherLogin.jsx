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
      <div className="min-h-screen flex items-center justify-center px-4 py-12 relative">
        <div className="w-full max-w-sm relative z-10 animate-enter-3d">
          <Tilt3DCard intensity={9} className="rounded-[2.5rem]">
            <div className="glass-3d p-9 rounded-[2.5rem]">
              <div className="flex justify-center mb-7">
                <div className="bg-gradient-to-br from-indigo-500 via-purple-600 to-fuchsia-600 p-5 rounded-3xl shadow-[0_14px_30px_rgba(139,92,246,0.45)] animate-float-3d">
                  <ShieldCheck className="w-10 h-10 text-white" />
                </div>
              </div>

              <h1 className="text-center text-3xl font-black text-white mb-1.5 tracking-tight">
                Staff Entrance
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
                      className="w-full bg-slate-900/80 text-white placeholder-slate-500 border border-white/15 rounded-2xl py-4 px-5 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-400 transition-all font-mono tracking-[0.25em] text-center"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode(!showCode)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-300 transition-colors"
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
                  className="btn-3d w-full py-4 rounded-2xl text-xs font-black text-white bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 shadow-[0_12px_28px_rgba(139,92,246,0.45)] uppercase tracking-widest cursor-pointer"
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
    <div className="min-h-screen flex flex-col relative">
      {/* Header */}
      <div className="fixed top-3 left-3 right-3 z-50 rounded-2xl glass-3d py-3.5 px-6 flex items-center gap-4">
        <div className="bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-2xl p-2.5 shadow-[0_8px_20px_rgba(99,102,241,0.4)]">
          <BookOpen className="w-5 h-5" />
        </div>
        <div>
          <span className="font-black text-white text-lg tracking-tight block leading-none">
            Teacher Portal
          </span>
          <span className="text-[10px] font-black text-indigo-300/75 uppercase tracking-widest mt-1 block">
            Academic Documentation
          </span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden sm:flex items-center gap-2 text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-1.5 rounded-full font-black uppercase tracking-widest">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified Staff
          </span>
          <Link
            to="/"
            className="text-xs font-bold text-slate-300 hover:text-white px-3 py-1.5 rounded-xl bg-white/5 border border-white/10"
          >
            Student Portal
          </Link>
        </div>
      </div>

      <div className="relative flex-1 flex flex-col justify-center pt-28 pb-16 sm:px-6 lg:px-8">
        <div className="relative z-10 sm:mx-auto sm:w-full sm:max-w-md px-4 animate-enter-3d">
          <div className="text-center mb-8">
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-2 tracking-tighter drop-shadow-[0_6px_24px_rgba(139,92,246,0.35)]">
              {tab === 'login' ? 'Welcome Back' : 'Create Profile'}
            </h2>
            <p className="text-xs font-black text-indigo-300/75 uppercase tracking-[0.25em]">
              Student Management System
            </p>
          </div>

          {/* Tabs */}
          <div className="flex rounded-2xl glass-3d p-1.5 mb-8">
            <button
              onClick={() => setTab('login')}
              className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer ${
                tab === 'login'
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_8px_20px_rgba(99,102,241,0.4)] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setTab('register')}
              className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer ${
                tab === 'register'
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_8px_20px_rgba(99,102,241,0.4)] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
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
      <div className="glass-3d py-9 px-8 rounded-[2.25rem]">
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
                <Mail className="h-5 w-5 text-slate-500" />
              </div>
              <input
                type="email"
                required
                placeholder="teacher@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="block w-full pl-12 pr-4 py-3.5 bg-slate-900/80 border border-white/15 rounded-2xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
              Secure Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-slate-500" />
              </div>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="block w-full pl-12 pr-4 py-3.5 bg-slate-900/80 border border-white/15 rounded-2xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full py-4 px-4 rounded-2xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 shadow-[0_12px_28px_rgba(139,92,246,0.4)] disabled:opacity-60 cursor-pointer"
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
    'block w-full bg-slate-900/80 border border-white/15 rounded-xl py-2.5 px-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 sm:text-sm transition-all outline-none';

  return (
    <Tilt3DCard intensity={4} className="rounded-[2rem]">
      <div className="glass-3d py-8 px-8 rounded-[2rem]">
        {error && (
          <div className="mb-5 bg-rose-500/15 border border-rose-400/30 p-3 rounded-xl text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">Full Name *</label>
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
            <label className="block text-xs font-bold text-slate-300 mb-1.5">Department *</label>
            <select
              name="department"
              required
              value={form.department}
              onChange={handleChange}
              className={inpClass}
            >
              <option value="">Select your department</option>
              {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <p className="text-[10px] text-slate-400 mt-1 font-medium pl-1 italic">
              Authorized managed department access only.
            </p>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">Email *</label>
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
            <label className="block text-xs font-bold text-slate-300 mb-1.5">Subject (optional)</label>
            <input
              type="text"
              name="subject"
              placeholder="e.g. Mathematics"
              value={form.subject}
              onChange={handleChange}
              className={inpClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">Password *</label>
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
              <label className="block text-xs font-bold text-slate-300 mb-1.5">Confirm *</label>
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
            className="btn-3d w-full mt-4 py-3.5 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 shadow-[0_8px_22px_rgba(139,92,246,0.4)] disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Creating Account...' : 'Create Teacher Account'}
          </button>
        </form>
      </div>
    </Tilt3DCard>
  );
}
