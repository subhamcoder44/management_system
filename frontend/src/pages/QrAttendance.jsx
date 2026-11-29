import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContextInterface';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  QrCode, Play, Square, CheckCircle, Clock, XCircle, Users,
  Maximize2, Minimize2, ArrowLeft, Loader2, RefreshCw, Save, UserCheck, AlertCircle
} from 'lucide-react';

function formatClockTime(isoValue) {
  if (!isoValue) return '—';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function QrAttendance() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const teacherDept = user?.department || '';

  const [department, setDepartment] = useState(teacherDept || DEPARTMENTS[0]);
  const [semester, setSemester] = useState('ALL');
  const courseId = semester === 'ALL' ? `${department}-ALL` : `${department}-SEM${semester}`;

  const [phase, setPhase] = useState('setup'); // 'setup' | 'open' | 'expired' | 'closed' | 'finalized'
  const [sessionInfo, setSessionInfo] = useState(null);
  const [tokenData, setTokenData] = useState(null);
  const [countdownSec, setCountdownSec] = useState(20);
  const [windowDurationMs, setWindowDurationMs] = useState(20000);
  const [progressPct, setProgressPct] = useState(100);

  const [checkins, setCheckins] = useState([]);
  const [reviewMap, setReviewMap] = useState({});
  const [finalSummary, setFinalSummary] = useState(null);

  const [loadingAction, setLoadingAction] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null);
  const [fullscreenQr, setFullscreenQr] = useState(false);
  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const nextRotationAtRef = useRef(0);
  const announcedStudentsRef = useRef(new Set());
  const announcementQueueRef = useRef([]);
  const announceTimerRef = useRef(null);
  const fetchingTokenRef = useRef(false);

  // Track browser tab visibility so polling pauses while hidden
  useEffect(() => {
    const handleVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Esc closes fullscreen QR modal
  useEffect(() => {
    if (!fullscreenQr) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFullscreenQr(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenQr]);

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    };
  }, []);

  const queueAnnouncement = useCallback((studentName) => {
    announcementQueueRef.current.push(studentName);
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    announceTimerRef.current = setTimeout(() => {
      const names = [...new Set(announcementQueueRef.current)];
      announcementQueueRef.current = [];
      if (names.length === 1) {
        setLiveAnnouncement(`${names[0]} marked present`);
      } else if (names.length > 1) {
        setLiveAnnouncement(`${names.length} students marked present: ${names.slice(0, 3).join(', ')}`);
      }
    }, 650);
  }, []);

  const refreshLiveState = useCallback(async (sessionId) => {
    if (!sessionId || fetchingTokenRef.current) return;
    fetchingTokenRef.current = true;
    try {
      const [tokenRes, checkinsRes] = await Promise.all([
        api.get(`/attendance/qr/sessions/${sessionId}/token`),
        api.get(`/attendance/qr/sessions/${sessionId}/checkins`),
      ]);

      const tData = tokenRes.data;
      setTokenData(tData);
      const endsInMs = Math.max(500, Number(tData.windowEndsInMs) || 20000);
      nextRotationAtRef.current = Date.now() + endsInMs;
      setWindowDurationMs(20000);
      setCountdownSec(Math.max(1, Math.ceil(endsInMs / 1000)));
      setProgressPct(Math.max(0, Math.min(100, (endsInMs / 20000) * 100)));

      const list = checkinsRes.data?.checkins || [];
      setCheckins(list);

      for (const row of list) {
        if (row.scanned && !announcedStudentsRef.current.has(row.studentId)) {
          announcedStudentsRef.current.add(row.studentId);
          queueAnnouncement(row.name);
        }
      }
    } catch (err) {
      if (err.response?.status === 410 || err.response?.data?.expired) {
        setFullscreenQr(false);
        setPhase('expired');
        setErrorBanner('This QR attendance session has expired (15 minute limit reached). Start a new session to continue.');
      } else if (err.response?.status === 400 && err.response?.data?.status === 'closed') {
        setPhase('closed');
      } else {
        setErrorBanner(err.response?.data?.message || 'Unable to refresh QR code.');
      }
    } finally {
      fetchingTokenRef.current = false;
    }
  }, [queueAnnouncement]);

  // Rotation countdown bar (server windowEndsInMs driven) + 3-second polling paused when tab hidden
  useEffect(() => {
    if (phase !== 'open' || !sessionInfo?.sessionId || tabHidden) return undefined;

    const immediateTimer = setTimeout(() => {
      refreshLiveState(sessionInfo.sessionId);
    }, 0);

    const pollTimer = setInterval(() => {
      refreshLiveState(sessionInfo.sessionId);
    }, 3000);

    const tickTimer = setInterval(() => {
      if (!nextRotationAtRef.current) return;
      const remainingMs = nextRotationAtRef.current - Date.now();
      if (remainingMs <= 0) {
        refreshLiveState(sessionInfo.sessionId);
        return;
      }
      setCountdownSec(Math.max(1, Math.ceil(remainingMs / 1000)));
      setProgressPct(Math.max(0, Math.min(100, (remainingMs / windowDurationMs) * 100)));
    }, 250);

    return () => {
      clearTimeout(immediateTimer);
      clearInterval(pollTimer);
      clearInterval(tickTimer);
    };
  }, [phase, sessionInfo, tabHidden, windowDurationMs, refreshLiveState]);

  const handleStartSession = async () => {
    setLoadingAction(true);
    setErrorBanner(null);
    setFinalSummary(null);
    announcedStudentsRef.current = new Set();

    try {
      const res = await api.post('/attendance/qr/sessions', { courseId });
      setSessionInfo(res.data);
      setPhase('open');
      setLiveAnnouncement(`QR attendance started for ${res.data.courseName}`);
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to start QR attendance session.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleCloseSession = async () => {
    if (!sessionInfo?.sessionId) return;
    setLoadingAction(true);
    setErrorBanner(null);
    try {
      await api.post(`/attendance/qr/sessions/${sessionInfo.sessionId}/close`);
      const checkinsRes = await api.get(`/attendance/qr/sessions/${sessionInfo.sessionId}/checkins`);
      const list = checkinsRes.data?.checkins || [];
      setCheckins(list);
      const initialReview = {};
      for (const row of list) {
        initialReview[row.studentId] = Boolean(row.scanned);
      }
      setReviewMap(initialReview);
      setFullscreenQr(false);
      setPhase('closed');
      setLiveAnnouncement('QR session closed. Review student list before saving attendance.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to close session.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleToggleStudent = (studentId, nextPresent) => {
    setReviewMap((prev) => ({ ...prev, [studentId]: nextPresent }));
  };

  const handleFinalize = async () => {
    if (!sessionInfo?.sessionId) return;
    setLoadingAction(true);
    setErrorBanner(null);
    try {
      const overrides = checkins.map((row) => ({
        studentId: row.studentId,
        present: Boolean(reviewMap[row.studentId]),
      }));
      const res = await api.post(`/attendance/qr/sessions/${sessionInfo.sessionId}/finalize`, { overrides });
      setFinalSummary(res.data);
      setPhase('finalized');
      setLiveAnnouncement(`Attendance saved: ${res.data.presentCount} present, ${res.data.absentCount} absent.`);
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to finalize and save attendance.');
    } finally {
      setLoadingAction(false);
    }
  };

  const qrPayload =
    sessionInfo?.sessionId && tokenData?.token
      ? JSON.stringify({ v: 1, sessionId: sessionInfo.sessionId, token: tokenData.token })
      : '';

  const reviewPresentCount = Object.values(reviewMap).filter(Boolean).length;

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto space-y-6">
        <div role="status" aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </div>

        {/* Header + Persistent Manual Marking Link */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate('/teacher/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 mb-2 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Dashboard
            </button>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-3">
              <QrCode className="w-8 h-8 text-cyan-400" />
              QR Code Attendance
            </h1>
            <p className="text-slate-400 text-sm font-medium mt-1">
              20-second rotating QR tokens with 6-digit backup code and review before saving.
            </p>
          </div>

          <Link
            to="/teacher/attendance"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider shadow-md focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            <UserCheck className="w-4 h-4" /> Manual Attendance
          </Link>
        </div>

        {errorBanner && (
          <div role="alert" className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Course Selector & Start Controls */}
        {(phase === 'setup' || phase === 'expired') && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-holo p-6 rounded-3xl space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label htmlFor="qrDept" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                    Department
                  </label>
                  <select
                    id="qrDept"
                    value={department}
                    disabled={Boolean(teacherDept)}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="qrSem" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                    Course / Semester
                  </label>
                  <select
                    id="qrSem"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    <option value="ALL">All Semesters ({department}-ALL)</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={String(s)}>
                        {department} — Semester {s} ({department}-SEM{s})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleStartSession}
                  disabled={loadingAction}
                  className="btn-3d inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                >
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : phase === 'expired' ? <RefreshCw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {phase === 'expired' ? 'Start again' : 'Start QR attendance'}
                </button>
              </div>
            </div>
          </Tilt3DCard>
        )}

        {/* Active Live QR Session */}
        {phase === 'open' && sessionInfo && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 5 cols: QR Code + 6-Digit Fallback + Countdown */}
            <div className="lg:col-span-5">
              <Tilt3DCard className="rounded-3xl">
                <div className="glass-holo p-6 rounded-3xl space-y-5 flex flex-col items-center text-center">
                  <div className="w-full flex flex-wrap items-center justify-between gap-2">
                    <div className="text-left">
                      <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400 block">
                        Live Session #{sessionInfo.sessionId}
                      </span>
                      <h2 className="text-lg font-black text-white">{sessionInfo.courseName}</h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFullscreenQr(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-bold focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" /> Fullscreen QR
                    </button>
                  </div>

                  {/* QR Canvas */}
                  <div className="p-5 rounded-3xl bg-white shadow-2xl border-4 border-cyan-500/30 inline-flex items-center justify-center">
                    {qrPayload ? (
                      <QRCodeSVG
                        value={qrPayload}
                        size={260}
                        level="M"
                        includeMargin={false}
                        aria-label={`Attendance QR code for ${sessionInfo.courseName}`}
                      />
                    ) : (
                      <div className="w-[260px] h-[260px] flex items-center justify-center text-slate-500">
                        <Loader2 className="w-8 h-8 animate-spin" />
                      </div>
                    )}
                  </div>

                  {/* 6-digit Fallback Code */}
                  <div className="w-full p-4 rounded-2xl bg-slate-900 border border-slate-700">
                    <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
                      6-Digit Manual Fallback Code
                    </div>
                    <div
                      aria-label={`6-digit code ${tokenData?.code || 'loading'}`}
                      className="text-4xl sm:text-5xl font-black font-mono tracking-[0.28em] text-cyan-300 tabular-nums"
                    >
                      {tokenData?.code || '------'}
                    </div>
                  </div>

                  {/* Countdown Bar */}
                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-300">Next rotation in {countdownSec}s</span>
                      <span className="text-emerald-300 font-black">
                        Scanned: {tokenData?.scannedCount ?? 0} of {tokenData?.enrolledCount ?? checkins.length}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-cyan-500 transition-all duration-200"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    {tabHidden && (
                      <p className="text-[11px] font-bold text-amber-300">
                        Polling paused while tab is hidden.
                      </p>
                    )}
                  </div>

                  <div className="w-full pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleCloseSession}
                      disabled={loadingAction}
                      className="flex-1 btn-3d inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white focus-visible:outline-2 focus-visible:outline-rose-300 cursor-pointer"
                    >
                      {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Square className="w-4 h-4" />}
                      Close session & Review
                    </button>
                  </div>
                </div>
              </Tilt3DCard>
            </div>

            {/* Right 7 cols: Live Student Check-in Status Table */}
            <div className="lg:col-span-7">
              <Tilt3DCard className="rounded-3xl">
                <div className="glass-3d p-6 rounded-3xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="text-base font-black text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-cyan-400" />
                        Live Class Check-ins ({tokenData?.scannedCount ?? 0} of {tokenData?.enrolledCount ?? checkins.length})
                      </h2>
                      <p className="text-[11px] text-slate-400">Updates every 3 seconds automatically.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => refreshLiveState(sessionInfo.sessionId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  {checkins.length === 0 ? (
                    <div className="py-12 text-center text-xs font-bold text-slate-400">
                      No students enrolled in {sessionInfo.courseName}.
                    </div>
                  ) : (
                    <div className="max-h-[470px] overflow-y-auto custom-scrollbar">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                            <th scope="col" className="pb-3 pr-2">Student</th>
                            <th scope="col" className="pb-3 px-2">Checked At</th>
                            <th scope="col" className="pb-3 pl-2 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 text-xs">
                          {checkins.map((st) => (
                            <tr key={st.studentId} className="hover:bg-slate-900/60">
                              <td className="py-3 pr-2">
                                <div className="font-bold text-white">{st.name}</div>
                                <div className="text-[11px] font-mono text-cyan-400">{st.rollNo}</div>
                              </td>
                              <td className="py-3 px-2 text-slate-300 font-mono">
                                {st.scanned ? formatClockTime(st.checkedAt) : '—'}
                              </td>
                              <td className="py-3 pl-2 text-right">
                                {st.scanned ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-black">
                                    <CheckCircle className="w-3.5 h-3.5" /> Present
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 font-bold">
                                    <Clock className="w-3.5 h-3.5" /> Not yet
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </Tilt3DCard>
            </div>
          </div>
        )}

        {/* Closed -> Faculty Review Table before Save/Finalize */}
        {phase === 'closed' && sessionInfo && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-3d p-6 rounded-3xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-black text-white">Review Attendance — {sessionInfo.courseName}</h2>
                  <p className="text-xs text-slate-400">
                    Session closed ({reviewPresentCount} Present / {checkins.length} Enrolled). Toggle any student before saving.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleFinalize}
                  disabled={loadingAction}
                  className="btn-3d inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-300 cursor-pointer"
                >
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save attendance
                </button>
              </div>

              <div className="max-h-[480px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      <th scope="col" className="pb-3 pr-2">Student</th>
                      <th scope="col" className="pb-3 px-2">QR Scan</th>
                      <th scope="col" className="pb-3 pl-2 text-right">Final Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {checkins.map((st) => {
                      const isPresent = Boolean(reviewMap[st.studentId]);
                      return (
                        <tr key={st.studentId} className="hover:bg-slate-900/60">
                          <td className="py-3 pr-2">
                            <div className="font-bold text-white">{st.name}</div>
                            <div className="text-[11px] font-mono text-cyan-400">{st.rollNo}</div>
                          </td>
                          <td className="py-3 px-2 text-slate-300">
                            {st.scanned ? `Scanned (${formatClockTime(st.checkedAt)})` : 'Not scanned'}
                          </td>
                          <td className="py-3 pl-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleStudent(st.studentId, true)}
                                aria-pressed={isPresent}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-black focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer ${
                                  isPresent
                                    ? 'bg-emerald-600 text-white border border-emerald-400'
                                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> Present
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStudent(st.studentId, false)}
                                aria-pressed={!isPresent}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-black focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer ${
                                  !isPresent
                                    ? 'bg-rose-600 text-white border border-rose-400'
                                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                <XCircle className="w-3.5 h-3.5" /> Absent
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Tilt3DCard>
        )}

        {/* Finalized Success Summary */}
        {phase === 'finalized' && finalSummary && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-holo p-8 rounded-3xl text-center space-y-5 max-w-2xl mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mx-auto text-emerald-400">
                <CheckCircle className="w-9 h-9" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-white">Attendance Saved!</h2>
                <p className="text-sm text-slate-300 mt-1">
                  {finalSummary.courseName} on {finalSummary.date}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 font-bold">Present</div>
                  <div className="text-2xl font-black text-emerald-400">{finalSummary.presentCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 font-bold">Absent</div>
                  <div className="text-2xl font-black text-rose-400">{finalSummary.absentCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 font-bold">Overrides</div>
                  <div className="text-2xl font-black text-cyan-300">{finalSummary.manualOverrides}</div>
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhase('setup');
                    setSessionInfo(null);
                    setTokenData(null);
                    setCheckins([]);
                  }}
                  className="btn-3d px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Start Another Session
                </button>
                <Link
                  to="/teacher/attendance"
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-black uppercase tracking-wider"
                >
                  Open Manual Attendance
                </Link>
              </div>
            </div>
          </Tilt3DCard>
        )}

        {/* Fullscreen Projector Overlay */}
        {fullscreenQr && phase === 'open' && sessionInfo && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen Attendance QR Code"
            className="fixed inset-0 z-50 bg-[#030712] flex flex-col items-center justify-center p-6 text-center space-y-6"
          >
            <button
              type="button"
              onClick={() => setFullscreenQr(false)}
              className="absolute top-5 right-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-black focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" /> Exit Fullscreen (Esc)
            </button>

            <div>
              <div className="text-xs font-black uppercase tracking-widest text-cyan-400">
                Scan to Mark Attendance
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-white mt-1">{sessionInfo.courseName}</h2>
            </div>

            <div className="p-7 rounded-3xl bg-white shadow-2xl">
              {qrPayload && <QRCodeSVG value={qrPayload} size={360} level="M" />}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-black uppercase tracking-widest text-slate-400">Backup 6-Digit Code</div>
              <div className="text-5xl sm:text-6xl font-black font-mono tracking-[0.3em] text-cyan-300 tabular-nums">
                {tokenData?.code || '------'}
              </div>
            </div>

            <div className="w-full max-w-md space-y-2">
              <div className="flex justify-between text-sm font-bold text-slate-200">
                <span>Rotates in {countdownSec}s</span>
                <span className="text-emerald-400">
                  Scanned: {tokenData?.scannedCount ?? 0} of {tokenData?.enrolledCount ?? checkins.length}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden border border-slate-700">
                <div className="h-full bg-cyan-500 transition-all duration-200" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default QrAttendance;
