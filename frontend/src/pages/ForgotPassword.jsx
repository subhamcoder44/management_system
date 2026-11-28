import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import api from '../api/axios';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';

// Generates a random math captcha question
function generateCaptcha() {
  const ops = ['+', '-'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  const a = Math.floor(Math.random() * 10) + 1;
  const b = op === '-' ? Math.floor(Math.random() * a) + 1 : Math.floor(Math.random() * 10) + 1;
  return { question: `${a} ${op} ${b} = ?`, answer: op === '+' ? a + b : a - b };
}

export default function ForgotPassword({ accountType = 'student' }) {
  const [step, setStep] = useState('verify'); // 'verify' | 'reset' | 'done'
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');        // department (teacher) or DOB (student)
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Captcha
  const [captcha, setCaptcha] = useState(generateCaptcha);
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaError, setCaptchaError] = useState('');

  const navigate = useNavigate();

  // Refresh captcha on mount and on wrong answer
  const refreshCaptcha = () => {
    setCaptcha(generateCaptcha());
    setCaptchaInput('');
    setCaptchaError('');
  };

  // Step 1 — verify identity
  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setCaptchaError('');

    // Captcha check (client-side first)
    if (parseInt(captchaInput, 10) !== captcha.answer) {
      setCaptchaError('Incorrect answer. Please solve the math problem.');
      refreshCaptcha();
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password/verify', {
        identifier: identifier.trim(),
        name: name.trim(),
        extra: extra.trim(),
        accountType,
      });
      setResetToken(data.token);
      setStep('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Network error. Please try again.');
      refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  // Step 2 — set new password
  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) return setError('Passwords do not match');
    if (newPassword.length < 6) return setError('Password must be at least 6 characters');

    // Password strength check
    const strongEnough = /[A-Z]/.test(newPassword) || /[0-9]/.test(newPassword) || /[^a-zA-Z0-9]/.test(newPassword);
    if (!strongEnough) return setError('Password should include at least one number, uppercase letter, or special character');

    setLoading(true);
    try {
      await api.post('/auth/forgot-password/reset', { token: resetToken, newPassword });
      setStep('done');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const STEPS = ['verify', 'reset', 'done'];
  const currentIdx = STEPS.indexOf(step);
  const inputClass =
    'block w-full bg-slate-900/80 border border-white/15 rounded-xl py-3 px-4 text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-400 sm:text-sm transition-all outline-none';

  // Password strength indicator
  const strengthScore = [
    newPassword.length >= 8,
    /[A-Z]/.test(newPassword),
    /[0-9]/.test(newPassword),
    /[^a-zA-Z0-9]/.test(newPassword),
  ].filter(Boolean).length;
  const strengthLabels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const strengthColors = ['', 'bg-red-400', 'bg-yellow-400', 'bg-blue-400', 'bg-green-500'];

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 relative">
      <div className="w-full max-w-md relative z-10 animate-enter-3d">
        {/* Icon */}
        <div className="flex justify-center mb-8">
          <div className="bg-gradient-to-br from-indigo-500 to-purple-600 p-5 rounded-[2rem] shadow-[0_15px_30px_-5px_rgba(79,70,229,0.45)] animate-float-3d">
            <ShieldCheck className="w-10 h-10 text-white" />
          </div>
        </div>

        <div className="text-center mb-10">
          <h2 className="text-4xl font-black text-white mb-2 tracking-tighter">
            Account Recovery
          </h2>
          <p className="text-[10px] font-black text-indigo-300/75 uppercase tracking-[0.3em]">
            Account Security Protocol
          </p>
        </div>

        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-4 mb-10 glass-3d p-4 rounded-3xl max-w-fit mx-auto px-8">
          {STEPS.map((s, i) => (
            <React.Fragment key={s}>
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xs font-black transition-all shadow-sm ${
                  step === s
                    ? 'bg-gradient-to-br from-indigo-600 to-purple-600 text-white scale-110 shadow-indigo-500/40'
                    : currentIdx > i
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-slate-400'
                }`}
              >
                {currentIdx > i ? '✓' : i + 1}
              </div>
              {i < 2 && (
                <div
                  className={`h-1 w-6 rounded-full transition-colors ${
                    currentIdx > i ? 'bg-emerald-400' : 'bg-white/10'
                  }`}
                />
              )}
            </React.Fragment>
          ))}
        </div>

        <Tilt3DCard intensity={4} className="rounded-[2.5rem]">
          <div className="glass-3d p-8 sm:p-10 rounded-[2.5rem]">
            {error && (
              <div className="mb-6 bg-rose-500/15 border border-rose-400/30 p-4 rounded-2xl text-rose-300 text-[11px] font-black flex items-center gap-3">
                <div className="w-1 h-5 bg-rose-500 rounded-full" />
                {error}
              </div>
            )}

            {/* ── Step 1: Verify Identity ───────────────────── */}
            {step === 'verify' && (
              <form onSubmit={handleVerify} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    {accountType === 'student' ? 'Student Identity' : 'Staff Identifier'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={accountType === 'student' ? 'Email or Roll ID' : 'Professional Email'}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-4 px-5 text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Full Legal Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="As per records"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-4 px-5 text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    {accountType === 'student' ? 'Birth Particulars' : 'Primary Department'}
                  </label>
                  {accountType === 'student' ? (
                    <input
                      type="date"
                      required
                      value={extra}
                      onChange={(e) => setExtra(e.target.value)}
                      className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-4 px-5 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
                    />
                  ) : (
                    <select
                      required
                      value={extra}
                      onChange={(e) => setExtra(e.target.value)}
                      className="block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-4 px-5 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 transition-all font-bold outline-none"
                    >
                      <option value="">Select Department</option>
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Math CAPTCHA */}
                <div className="bg-slate-900/60 border border-white/10 rounded-3xl p-6">
                  <label className="block text-[10px] font-black text-indigo-300 uppercase tracking-widest mb-4 text-center">
                    Verify You Are Human
                  </label>
                  <div className="flex items-center justify-center gap-4">
                    <span className="text-2xl font-black text-indigo-300 bg-slate-950 rounded-2xl px-6 py-4 border border-indigo-500/30 min-w-[7rem] text-center">
                      {captcha.question}
                    </span>
                    <input
                      type="number"
                      required
                      placeholder="="
                      value={captchaInput}
                      onChange={(e) => setCaptchaInput(e.target.value)}
                      className="w-28 bg-slate-950 border border-indigo-500/30 rounded-2xl py-4 px-4 text-2xl font-black text-center text-white focus:ring-2 focus:ring-indigo-500/40 outline-none"
                    />
                    <button
                      type="button"
                      onClick={refreshCaptcha}
                      className="p-3 text-indigo-300 hover:text-white hover:bg-indigo-600 rounded-2xl transition-all border border-indigo-500/30"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M3 21v-5h5"></path></svg>
                    </button>
                  </div>
                  {captchaError && <p className="text-[11px] text-rose-400 mt-3 font-bold text-center">{captchaError}</p>}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-3d w-full py-4 rounded-2xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 shadow-[0_12px_25px_-5px_rgba(139,92,246,0.45)] disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'PROCESSING...' : 'INITIALIZE RECOVERY'}
                </button>
              </form>
            )}

            {/* ── Step 2: Set New Password ──────────────────── */}
            {step === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div className="bg-emerald-500/15 border border-emerald-400/30 rounded-xl p-3 text-sm text-emerald-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                  Identity verified! This session expires in 10 minutes.
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">New Password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      placeholder="Min. 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={`${inputClass} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {newPassword && (
                    <div className="mt-2 space-y-1">
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((i) => (
                          <div
                            key={i}
                            className={`h-1 flex-1 rounded-full transition-colors ${
                              i <= strengthScore ? strengthColors[strengthScore] : 'bg-white/10'
                            }`}
                          />
                        ))}
                      </div>
                      <p className={`text-xs font-medium ${['', 'text-rose-400', 'text-amber-400', 'text-cyan-400', 'text-emerald-400'][strengthScore]}`}>
                        {strengthLabels[strengthScore]}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Confirm Password</label>
                  <input
                    type="password"
                    required
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`${inputClass} ${confirmPassword && confirmPassword !== newPassword ? 'border-rose-400' : ''}`}
                  />
                  {confirmPassword && confirmPassword !== newPassword && (
                    <p className="text-xs text-rose-400 mt-1">Passwords do not match</p>
                  )}
                </div>

                <div className="bg-indigo-500/10 border border-indigo-400/20 rounded-xl p-3 text-xs text-indigo-200 space-y-1">
                  <p className="font-medium">Password requirements:</p>
                  <ul className="space-y-0.5 list-disc list-inside">
                    {[
                      ['At least 6 characters', newPassword.length >= 6],
                      ['One uppercase letter', /[A-Z]/.test(newPassword)],
                      ['One number', /[0-9]/.test(newPassword)],
                      ['One special character', /[^a-zA-Z0-9]/.test(newPassword)],
                    ].map(([label, met]) => (
                      <li key={label} className={met ? 'text-emerald-400' : 'text-slate-400'}>
                        {met ? '✓' : '○'} {label}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-3d w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60"
                >
                  {loading ? 'Saving...' : 'Set New Password'}
                </button>
              </form>
            )}

            {/* ── Step 3: Done ──────────────────────────────── */}
            {step === 'done' && (
              <div className="text-center space-y-6 py-4">
                <div className="text-6xl animate-bounce">🎉</div>
                <div>
                  <p className="text-xl font-bold text-white">Mission Accomplished!</p>
                  <p className="text-sm text-slate-400 mt-1">Your password has been reset successfully.</p>
                </div>
                <button
                  onClick={() => navigate(accountType === 'student' ? '/' : '/teacher/login')}
                  className="btn-3d w-full py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_4px_14px_0_rgba(139,92,246,0.39)] cursor-pointer"
                >
                  Go to Login
                </button>
              </div>
            )}
          </div>
        </Tilt3DCard>

        {step !== 'done' && (
          <div className="mt-5 text-center">
            <Link
              to={accountType === 'student' ? '/' : '/teacher/login'}
              className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
