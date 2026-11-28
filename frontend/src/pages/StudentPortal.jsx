import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import {
  GraduationCap, ShieldCheck, Sparkles, Bot, FileSpreadsheet,
  BarChart3, Mail, Lock, Eye, EyeOff, Cpu, CheckCircle2, ArrowRight, ArrowLeft
} from 'lucide-react';
import api from '../api/axios';
import { DEPARTMENTS, BLOOD_GROUPS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';

// ── Student Portal (default landing) ───────────────────────────────────────
function StudentPortal() {
  const [tab, setTab] = useState('login');

  const features = [
    { icon: Bot, title: 'AI Finder', desc: 'Instant search', color: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/25' },
    { icon: BarChart3, title: 'Live Marks', desc: 'Grades & GPA', color: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/25' },
    { icon: FileSpreadsheet, title: 'PDF & Excel', desc: 'Bulk & exports', color: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/25' },
  ];

  return (
    <div className="h-dvh overflow-hidden flex flex-col relative">
      {/* Header */}
      <header className="w-full bg-[#0b1120] border-b border-slate-800 shadow-md flex-shrink-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-cyan-400 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <span className="font-bold text-white text-sm sm:text-base tracking-tight block">
                Student Portal
              </span>
              <span className="text-[10px] font-medium text-slate-400 tracking-wide block">
                Academic Management System
              </span>
            </div>
          </div>

          <Link
            to="/teacher/login"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>Staff Entrance</span>
          </Link>
        </div>
      </header>

      <div className="relative flex-1 flex items-center py-3 px-4 sm:px-6 lg:px-8 min-h-0 overflow-hidden">
        <div className="relative z-10 max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center animate-enter-3d">
          {/* Left Showcase Column (Desktop) */}
          <div className="hidden lg:flex lg:col-span-6 flex-col gap-3.5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[10px] font-black uppercase tracking-[0.2em] mb-2">
                <Sparkles className="w-3.5 h-3.5" /> Interactive 3D Academic Hub
              </div>
              <h1 className="text-4xl xl:text-[2.85rem] font-black text-white leading-[1.06] tracking-tight mb-2">
                Next-Gen <span className="text-cyan-400">Campus</span> Identity & Records.
              </h1>
              <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-lg font-medium">
                Access verified academic transcripts, semester results, attendance analytics, and the AI student finder in one screen.
              </p>
            </div>

            {/* Digital Smart ID Card Preview */}
            <Tilt3DCard className="rounded-[1.5rem] max-w-md">
              <div className="glass-holo rounded-[1.5rem] p-4 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3 relative z-10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-cyan-600 flex items-center justify-center border border-cyan-400/40 shadow-md">
                      <Cpu className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">Digital Smart ID</div>
                      <div className="text-xs font-bold text-white/90">Academic Pass 2026</div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-black text-emerald-300 uppercase">
                    <CheckCircle2 className="w-3 h-3" /> Verified
                  </span>
                </div>

                <div className="flex items-center gap-3.5 mb-3 relative z-10">
                  <div className="w-11 h-11 rounded-xl bg-indigo-600 border border-indigo-400/40 flex items-center justify-center text-base font-black text-white">
                    A
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">Academic Transcript</div>
                    <div className="text-xs font-mono text-cyan-300">ROLL: CST001 • SEM 5</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 relative z-10">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2 text-center">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Attendance</div>
                    <div className="text-xs font-black text-emerald-300 mt-0.5 tabular-nums">94.5%</div>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2 text-center">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Top Grade</div>
                    <div className="text-xs font-black text-cyan-300 mt-0.5">O / A+</div>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2 text-center">
                    <div className="text-[9px] font-bold uppercase text-slate-400">Exports</div>
                    <div className="text-xs font-black text-indigo-300 mt-0.5">PDF / XLSX</div>
                  </div>
                </div>
              </div>
            </Tilt3DCard>

            {/* Compact 3-Column Feature Strip */}
            <div className="grid grid-cols-3 gap-2.5 max-w-md">
              {features.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.title}
                    className="flex flex-col gap-1 p-2.5 rounded-2xl bg-slate-900/75 border border-slate-800"
                  >
                    <div className={`w-6 h-6 rounded-lg border flex items-center justify-center ${f.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-[11px] font-black text-white leading-tight">{f.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">{f.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Auth Column */}
          <div className="lg:col-span-6 w-full max-w-md lg:max-w-lg mx-auto">
            <div className="text-center lg:text-left mb-3">
              <div className="lg:hidden inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-400/25 text-cyan-300 text-[10px] font-black uppercase tracking-[0.18em] mb-1.5">
                <Sparkles className="w-3 h-3" /> Academic Hub
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white mb-0.5 tracking-tight">
                {tab === 'login' ? (
                  <>Keep <span className="text-cyan-400">Learning</span></>
                ) : (
                  <>Start <span className="text-cyan-400">Journey</span></>
                )}
              </h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">
                Student Registration & Academic Hub
              </p>
            </div>

            {/* Tabs */}
            <div className="flex rounded-2xl glass-holo p-1 mb-3.5">
              <button
                onClick={() => setTab('login')}
                className={`flex-1 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-colors cursor-pointer ${
                  tab === 'login'
                    ? 'bg-cyan-600 shadow-lg text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => setTab('register')}
                className={`flex-1 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-colors cursor-pointer ${
                  tab === 'register'
                    ? 'bg-cyan-600 shadow-lg text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                New Student
              </button>
            </div>

            {tab === 'login' ? <StudentLogin /> : <StudentRegister />}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Student Login Form ──────────────────────────────────────────────────────
function StudentLogin() {
  const [identifier, setIdentifier] = useState('');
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
    const { success, message, role } = await login(identifier, password);
    if (success) {
      navigate(role === 'student' ? '/student/dashboard' : '/teacher/dashboard');
    } else {
      setError(message);
      setLoading(false);
    }
  };

  return (
    <Tilt3DCard className="rounded-[1.75rem]">
      <div className="glass-holo py-6 px-6 sm:px-7 rounded-[1.75rem] relative overflow-hidden">
        <div className="absolute inset-x-10 top-0 h-[2px] bg-cyan-400/75" />
        {error && (
          <div className="mb-3.5 bg-rose-500/15 border border-rose-400/30 p-3 rounded-xl text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-black text-slate-300 uppercase tracking-wider mb-1.5">
              Email or Roll Number
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Mail className="h-4 w-4 text-cyan-400/75" />
              </div>
              <input
                type="text"
                required
                placeholder="e.g. rahul@campus.edu or CST001"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="block w-full bg-slate-950/75 border border-white/15 rounded-xl py-3 pl-10 pr-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-400 text-sm font-semibold transition-all outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-300 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Lock className="h-4 w-4 text-cyan-400/75" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="block w-full bg-slate-950/75 border border-white/15 rounded-xl py-3 pl-10 pr-10 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-400 text-sm font-semibold transition-all outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-3d w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-cyan-600 hover:bg-cyan-500 shadow-lg border border-cyan-400/40 disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
          <div className="text-center pt-1">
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

// ── Student Register Form (2-step compact so page never scrolls) ────────────
function StudentRegister() {
  const [step, setStep] = useState(1);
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

  const handleNextStep = () => {
    setError(null);
    if (!form.name.trim() || !form.email.trim() || !form.roll_no.trim() || !form.department || !form.semester) {
      setError('Please complete all required (*) academic fields.');
      return;
    }
    setStep(2);
  };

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

  const inputCls =
    'block w-full bg-slate-900/90 border border-slate-700 rounded-xl py-2 px-3 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 text-xs sm:text-sm font-bold outline-none';

  const inp = (label, name, type = 'text', required = false, placeholder = '') => (
    <div>
      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-0.5">
        {label}{required && ' *'}
      </label>
      <input
        type={type}
        name={name}
        required={required}
        placeholder={placeholder}
        value={form[name]}
        onChange={handleChange}
        className={inputCls}
      />
    </div>
  );

  return (
    <Tilt3DCard className="rounded-[1.75rem]">
      <div className="glass-3d py-5 px-6 rounded-[1.75rem] relative overflow-hidden">
        <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400">
            {step === 1 ? 'Step 1 of 2 • Identity & Academic' : 'Step 2 of 2 • Personal & Security'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className={`w-5 h-1.5 rounded-full ${step === 1 ? 'bg-cyan-400' : 'bg-slate-700'}`} />
            <span className={`w-5 h-1.5 rounded-full ${step === 2 ? 'bg-cyan-400' : 'bg-slate-700'}`} />
          </div>
        </div>

        {error && (
          <div className="mb-3 bg-rose-500/15 border border-rose-400/30 p-2.5 rounded-xl text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {step === 1 ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">{inp('Full Name', 'name', 'text', true, 'Legal Name')}</div>
                <div className="col-span-2">{inp('Professional Email', 'email', 'email', true, 'you@campus.edu')}</div>
                <div>{inp('Roll ID', 'roll_no', 'text', true, 'e.g. CST001')}</div>
                <div>{inp('Registration No', 'registration_no', 'text', false, 'Univ Seq')}</div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-0.5">
                    Department *
                  </label>
                  <select name="department" required value={form.department} onChange={handleChange} className={inputCls}>
                    <option value="">Select</option>
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-0.5">
                    Semester *
                  </label>
                  <select name="semester" required value={form.semester} onChange={handleChange} className={inputCls}>
                    <option value="">Select</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Sem {s}</option>)}
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={handleNextStep}
                className="btn-3d w-full py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-cyan-600 hover:bg-cyan-500 shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-0.5">
                    Gender
                  </label>
                  <select name="gender" value={form.gender} onChange={handleChange} className={inputCls}>
                    <option value="">Select</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 px-0.5">
                    Blood Group
                  </label>
                  <select name="blood_group" value={form.blood_group} onChange={handleChange} className={inputCls}>
                    <option value="">Select</option>
                    {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                  </select>
                </div>
                <div>{inp('Date of Birth', 'dob', 'date')}</div>
                <div>{inp('Admission Year', 'admission_year', 'number', false, 'YYYY')}</div>
                <div>{inp('Legal Guardian', 'guardian_name', 'text', false, 'Full Name')}</div>
                <div>{inp('Guardian Contact', 'guardian_phone', 'tel', false, 'Phone No')}</div>
                <div>{inp('Password', 'password', 'password', true, 'Min. 6 chars')}</div>
                <div>{inp('Confirm', 'confirmPassword', 'password', true, 'Match')}</div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => { setError(null); setStep(1); }}
                  className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-3d flex-1 py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-widest text-white bg-cyan-600 hover:bg-cyan-500 shadow-lg disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Creating...' : 'Complete Enrollment'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </Tilt3DCard>
  );
}

export default StudentPortal;
