import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import { QRCodeSVG } from 'qrcode.react';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContextInterface';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  QrCode, Camera, VideoOff, CheckCircle, Clock, XCircle,
  Volume2, VolumeX, ArrowLeft, Loader2, Save, UserCheck, AlertCircle, UserPlus, Eye, X
} from 'lucide-react';

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // Ignore audio context restriction errors
  }
}

function extractStudentIdHint(payload) {
  const parts = String(payload || '').trim().split('.');
  if (parts.length === 4 && (parts[0] === 'SMS1' || parts[0] === 'SMS2') && /^\d+$/.test(parts[1])) {
    return Number(parts[1]);
  }
  return null;
}

const ERROR_TEXT_MAP = {
  expired: 'This live QR has expired. Ask the student to show their refreshed QR.',
  invalid: 'Invalid or revoked QR code. No matching active student record found.',
  not_enrolled: 'Student is not enrolled in this selected course.',
  static_not_allowed: 'Printed ID-card QR codes are disabled for this session. Ask for a Live QR.',
};

function FacultyQrScan() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const teacherDept = user?.department || '';

  const [department, setDepartment] = useState(teacherDept || DEPARTMENTS[0]);
  const [semester, setSemester] = useState('ALL');
  const [allowStatic, setAllowStatic] = useState(true);
  const [allowRollLookup, setAllowRollLookup] = useState(true);
  const [autoMark, setAutoMark] = useState(true);
  const courseId = semester === 'ALL' ? `${department}-ALL` : `${department}-SEM${semester}`;

  const [phase, setPhase] = useState('setup'); // 'setup' | 'open' | 'closed' | 'finalized'
  const [session, setSession] = useState(null);
  const [students, setStudents] = useState([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [enrolledCount, setEnrolledCount] = useState(0);

  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraError, setCameraError] = useState(null);
  const [muted, setMuted] = useState(false);

  const [greenOverlay, setGreenOverlay] = useState(null);
  const [scanErrorBanner, setScanErrorBanner] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [manualRoll, setManualRoll] = useState('');
  const [addingManual, setAddingManual] = useState(false);
  const [reviewMap, setReviewMap] = useState({});
  const [finalSummary, setFinalSummary] = useState(null);
  const [loadingAction, setLoadingAction] = useState(false);
  const [pageError, setPageError] = useState(null);
  const [previewQr, setPreviewQr] = useState(null);

  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const overlayTimerRef = useRef(null);
  const cooldownMapRef = useRef(new Map());
  const markedIdsRef = useRef(new Set());
  const inFlightRef = useRef(false);
  const mutedRef = useRef(muted);
  const autoMarkRef = useRef(autoMark);
  const allowRollLookupRef = useRef(allowRollLookup);
  const selectedCameraIdRef = useRef(selectedCameraId);
  const onPayloadDetectedRef = useRef(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    autoMarkRef.current = autoMark;
    allowRollLookupRef.current = allowRollLookup;
  }, [autoMark, allowRollLookup]);

  useEffect(() => {
    selectedCameraIdRef.current = selectedCameraId;
  }, [selectedCameraId]);

  const stopScannerTracks = useCallback(() => {
    if (scannerRef.current) {
      try {
        scannerRef.current.stop();
        scannerRef.current.destroy();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    const vid = videoRef.current;
    if (vid && vid.srcObject && typeof vid.srcObject.getTracks === 'function') {
      vid.srcObject.getTracks().forEach((t) => t.stop());
      vid.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopScannerTracks();
      if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
    };
  }, [stopScannerTracks, location.pathname]);

  const loadSessionRoster = useCallback(async (sessionId) => {
    if (!sessionId) return;
    const res = await api.get(`/attendance/scan-sessions/${sessionId}`);
    const data = res.data;
    setStudents(data.students || []);
    setScannedCount(Number(data.scannedCount || 0));
    setEnrolledCount(Number(data.enrolledCount || 0));

    const nextMarked = new Set();
    const initialReview = {};
    for (const st of data.students || []) {
      if (st.scanned) nextMarked.add(Number(st.studentId));
      initialReview[st.studentId] = Boolean(st.scanned);
    }
    markedIdsRef.current = nextMarked;
    if (data.status === 'closed') {
      setReviewMap(initialReview);
      setPhase('closed');
    }
  }, []);

  const showSuccessFeedback = useCallback((studentObj, wasAlready, autoSaved) => {
    if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
    setScanErrorBanner(null);
    setGreenOverlay({
      name: studentObj.name,
      rollNo: studentObj.rollNo,
      wasAlready,
      autoSaved,
    });
    if (!mutedRef.current) {
      playScanBeep();
    }
    setLiveAnnouncement(`${studentObj.name} marked present`);
    overlayTimerRef.current = setTimeout(() => {
      setGreenOverlay(null);
    }, 1500);
  }, []);

  const handlePayloadDetected = useCallback(async (rawText, sessionId) => {
    const payload = String(rawText || '').trim();
    if (!payload || inFlightRef.current) return;

    const now = Date.now();
    const lastAt = cooldownMapRef.current.get(payload) || 0;
    if (now - lastAt < 3000) return;

    const sidHint = extractStudentIdHint(payload);
    if (sidHint && markedIdsRef.current.has(sidHint)) {
      return;
    }

    cooldownMapRef.current.set(payload, now);
    inFlightRef.current = true;

    try {
      const res = await api.post(`/attendance/scan-sessions/${sessionId}/scan`, {
        payload,
        allowRollLookup: allowRollLookupRef.current,
        autoMark: autoMarkRef.current,
      });
      const { result, student, autoSaved } = res.data;

      if ((result === 'marked' || result === 'already_marked') && student) {
        if (sidHint) markedIdsRef.current.add(sidHint);
        showSuccessFeedback(student, result === 'already_marked', Boolean(autoSaved));
        await loadSessionRoster(sessionId);
      } else {
        setScanErrorBanner(ERROR_TEXT_MAP[result] || 'QR scan failed.');
      }
    } catch (err) {
      setScanErrorBanner(err.response?.data?.message || 'Error verifying QR code.');
    } finally {
      inFlightRef.current = false;
    }
  }, [loadSessionRoster, showSuccessFeedback]);

  useEffect(() => {
    onPayloadDetectedRef.current = handlePayloadDetected;
  }, [handlePayloadDetected]);

  useEffect(() => {
    if (phase !== 'open' || !session?.sessionId) {
      stopScannerTracks();
      return undefined;
    }

    let cancelled = false;
    const activeSessionId = session.sessionId;

    async function initWebcam() {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraError('Webcam access requires HTTPS or localhost. Use manual roll-number entry on the right.');
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API is unavailable in this browser.');
        return;
      }
      if (!videoRef.current) return;

      try {
        const list = await QrScanner.listCameras(true);
        if (cancelled) return;

        setCameras(list);
        const initialCam = selectedCameraIdRef.current || list[0]?.id || '';
        if (list.length > 0 && !selectedCameraIdRef.current) {
          setSelectedCameraId(list[0].id);
        }
        if (!list.length) {
          setCameraError('No webcam detected. Connect a camera or add students by roll number.');
          return;
        }

        const scanner = new QrScanner(
          videoRef.current,
          (res) => {
            if (cancelled) return;
            const txt = typeof res === 'string' ? res : res?.data;
            onPayloadDetectedRef.current?.(txt, activeSessionId);
          },
          {
            preferredCamera: initialCam,
            maxScansPerSecond: 5,
            highlightScanRegion: true,
            highlightCodeOutline: true,
            onDecodeError: () => {},
          }
        );

        scannerRef.current = scanner;
        await scanner.start();
        if (cancelled) {
          scanner.stop();
          scanner.destroy();
          return;
        }
        setCameraError(null);
      } catch (err) {
        console.error('Faculty QR webcam error:', err);
        if (!cancelled) {
          if (err?.name === 'NotAllowedError') {
            setCameraError('Camera permission denied. Allow webcam access in browser settings and reopen session.');
          } else if (err?.name === 'NotFoundError') {
            setCameraError('No webcam found on this machine.');
          } else {
            setCameraError('Could not start webcam. Close other apps using the camera and retry.');
          }
        }
      }
    }

    initWebcam();

    return () => {
      cancelled = true;
      stopScannerTracks();
    };
  }, [phase, session?.sessionId, stopScannerTracks]);

  const handleCameraSwitch = async (nextId) => {
    setSelectedCameraId(nextId);
    if (scannerRef.current) {
      try {
        await scannerRef.current.setCamera(nextId);
      } catch {
        // Fallback: effect restarts scanner cleanly if needed
      }
    }
  };

  const handleStartSession = async () => {
    setLoadingAction(true);
    setPageError(null);
    setScanErrorBanner(null);
    setFinalSummary(null);
    cooldownMapRef.current.clear();

    try {
      const res = await api.post('/attendance/scan-sessions', { courseId, allowStatic });
      setSession(res.data);
      await loadSessionRoster(res.data.sessionId);
      setPhase('open');
      setLiveAnnouncement(`Scan session started for ${res.data.courseName}`);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Unable to start scan session.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    if (!manualRoll.trim() || !session?.sessionId) return;
    setAddingManual(true);
    setScanErrorBanner(null);

    try {
      const res = await api.post(`/attendance/scan-sessions/${session.sessionId}/manual`, {
        rollNo: manualRoll.trim(),
        autoMark,
      });
      if (res.data?.student) {
        showSuccessFeedback(res.data.student, res.data.result === 'already_marked', autoMark);
      }
      setManualRoll('');
      await loadSessionRoster(session.sessionId);
    } catch (err) {
      setScanErrorBanner(err.response?.data?.message || 'Could not add roll number.');
    } finally {
      setAddingManual(false);
    }
  };

  const handlePreviewStudentQr = async (studentId) => {
    try {
      const res = await api.get(`/admin/students/${studentId}/qr`);
      setPreviewQr(res.data);
    } catch (err) {
      setScanErrorBanner(err.response?.data?.message || 'Unable to load student QR.');
    }
  };

  const handleCloseAndReview = async () => {
    if (!session?.sessionId) return;
    setLoadingAction(true);
    setPageError(null);
    stopScannerTracks();

    try {
      await api.post(`/attendance/scan-sessions/${session.sessionId}/close`);
      await loadSessionRoster(session.sessionId);
      setPhase('closed');
      setLiveAnnouncement('Session closed. Review attendance before saving.');
    } catch (err) {
      setPageError(err.response?.data?.message || 'Could not close session.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleFinalize = async () => {
    if (!session?.sessionId) return;
    setLoadingAction(true);
    setPageError(null);
    try {
      const overrides = students.map((st) => ({
        studentId: st.studentId,
        present: Boolean(reviewMap[st.studentId]),
      }));
      const res = await api.post(`/attendance/scan-sessions/${session.sessionId}/finalize`, { overrides });
      setFinalSummary(res.data);
      setPhase('finalized');
      setLiveAnnouncement(`Saved attendance: ${res.data.presentCount} present, ${res.data.absentCount} absent.`);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Could not save attendance.');
    } finally {
      setLoadingAction(false);
    }
  };

  const reviewPresentCount = Object.values(reviewMap).filter(Boolean).length;

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto space-y-6">
        <div role="status" aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </div>

        {/* Header & Manual Link */}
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
              Scan Student QR
            </h1>
            <p className="text-slate-400 text-sm font-medium mt-1">
              Scan any student&apos;s QR code — automatically matches the student record and marks attendance Present.
            </p>
          </div>

          <Link
            to="/teacher/attendance"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider shadow-md focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            <UserCheck className="w-4 h-4" /> Manual Attendance
          </Link>
        </div>

        {pageError && (
          <div role="alert" className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>{pageError}</span>
          </div>
        )}

        {/* Setup Card */}
        {phase === 'setup' && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-holo p-6 rounded-3xl space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                <div>
                  <label htmlFor="scanDept" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                    Department
                  </label>
                  <select
                    id="scanDept"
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
                  <label htmlFor="scanSem" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                    Course / Semester Scope
                  </label>
                  <select
                    id="scanSem"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    <option value="ALL">All Semesters ({department}-ALL — Any {department} Student)</option>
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
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  Start session
                </button>
              </div>

              <div className="pt-1 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-bold text-slate-200">
                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-900/70 p-3 rounded-xl border border-slate-800">
                  <input
                    type="checkbox"
                    checked={autoMark}
                    onChange={(e) => setAutoMark(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 cursor-pointer"
                  />
                  <span>Auto-save Present on scan</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-900/70 p-3 rounded-xl border border-slate-800">
                  <input
                    id="allowStaticQrCheckbox"
                    type="checkbox"
                    checked={allowStatic}
                    onChange={(e) => setAllowStatic(e.target.checked)}
                    className="w-4 h-4 accent-cyan-500 cursor-pointer"
                  />
                  <span>Accept printed ID-card QR codes</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-900/70 p-3 rounded-xl border border-slate-800">
                  <input
                    type="checkbox"
                    checked={allowRollLookup}
                    onChange={(e) => setAllowRollLookup(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                  <span>Also match Roll / Reg No ID QRs</span>
                </label>
              </div>
            </div>
          </Tilt3DCard>
        )}

        {/* Active Webcam Scanning + Live Student Side List */}
        {phase === 'open' && session && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 6 cols: Webcam Scanner */}
            <div className="lg:col-span-6 space-y-4">
              <Tilt3DCard className="rounded-3xl">
                <div className="glass-holo p-5 rounded-3xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400 block">
                        Session #{session.sessionId} &bull; {autoMark ? 'Auto-Save ON' : 'Review Mode'}
                      </span>
                      <h2 className="text-base font-black text-white">{session.courseName}</h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMuted((m) => !m)}
                        aria-pressed={muted}
                        aria-label={muted ? 'Unmute scan beep' : 'Mute scan beep'}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
                        title={muted ? 'Beep muted' : 'Beep enabled'}
                      >
                        {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
                      </button>

                      <button
                        type="button"
                        onClick={handleCloseAndReview}
                        disabled={loadingAction}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-rose-300 cursor-pointer"
                      >
                        <VideoOff className="w-3.5 h-3.5" /> Close and review
                      </button>
                    </div>
                  </div>

                  {cameras.length > 1 && (
                    <div>
                      <label htmlFor="facultyCameraSelect" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
                        Select Webcam
                      </label>
                      <select
                        id="facultyCameraSelect"
                        value={selectedCameraId}
                        onChange={(e) => handleCameraSwitch(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        {cameras.map((cam, idx) => (
                          <option key={cam.id} value={cam.id}>
                            {cam.label || `Camera ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {scanErrorBanner && (
                    <div role="alert" className="p-3.5 rounded-xl bg-rose-500/20 border border-rose-500/50 text-rose-200 text-xs font-black flex items-center gap-2">
                      <XCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                      <span>{scanErrorBanner}</span>
                    </div>
                  )}

                  {cameraError ? (
                    <div role="alert" className="p-6 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs font-bold text-center space-y-2">
                      <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                      <p>{cameraError}</p>
                    </div>
                  ) : (
                    <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />

                      {/* 1.5s Green Confirmation Overlay */}
                      {greenOverlay && (
                        <div className="absolute inset-0 bg-emerald-600/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center text-white animate-enter-3d">
                          <CheckCircle className="w-14 h-14 mb-2" />
                          <div className="text-2xl font-black">{greenOverlay.name}</div>
                          <div className="text-sm font-mono font-bold mt-1">{greenOverlay.rollNo}</div>
                          <div className="mt-2 px-3 py-1 rounded-full bg-white/20 text-xs font-black uppercase tracking-wider">
                            {greenOverlay.wasAlready
                              ? 'Already Marked'
                              : greenOverlay.autoSaved
                              ? 'Attendance Marked & Saved'
                              : 'Marked Present'}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </Tilt3DCard>
            </div>

            {/* Right 6 cols: Scanned Counter + Manual Add + Enrolled Student List */}
            <div className="lg:col-span-6 space-y-4">
              <Tilt3DCard className="rounded-3xl">
                <div className="glass-3d p-6 rounded-3xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <h2 className="text-base font-black text-white">
                      Class Roster
                    </h2>
                    <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black">
                      Scanned {scannedCount} of {enrolledCount}
                    </span>
                  </div>

                  {/* Manual add by roll number */}
                  <form onSubmit={handleManualAdd} className="flex gap-2">
                    <input
                      type="text"
                      value={manualRoll}
                      onChange={(e) => setManualRoll(e.target.value)}
                      placeholder="Add by roll number (e.g. CST001)"
                      aria-label="Add student by roll number"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-white placeholder-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={addingManual || !manualRoll.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Add
                    </button>
                  </form>

                  <div className="max-h-[380px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          <th scope="col" className="pb-2.5 pr-2">Student</th>
                          <th scope="col" className="pb-2.5 px-2 text-center">ID QR</th>
                          <th scope="col" className="pb-2.5 pl-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 text-xs">
                        {students.map((st) => (
                          <tr key={st.studentId} className="hover:bg-slate-900/60">
                            <td className="py-2.5 pr-2">
                              <div className="font-bold text-white">{st.name}</div>
                              <div className="text-[11px] font-mono text-cyan-400">{st.rollNo}</div>
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handlePreviewStudentQr(st.studentId)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-[10px] font-bold cursor-pointer"
                                title="View student's signed QR code"
                              >
                                <Eye className="w-3 h-3" /> QR
                              </button>
                            </td>
                            <td className="py-2.5 pl-2 text-right">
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
                </div>
              </Tilt3DCard>
            </div>
          </div>
        )}

        {/* Closed -> Review & Save Attendance */}
        {phase === 'closed' && session && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-3d p-6 rounded-3xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-black text-white">Review Attendance — {session.courseName}</h2>
                  <p className="text-xs text-slate-400">
                    {reviewPresentCount} Present / {students.length} Total. Adjust toggles if needed before saving.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleFinalize}
                  disabled={loadingAction}
                  className="btn-3d inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider shadow-lg disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-300 cursor-pointer"
                >
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save attendance
                </button>
              </div>

              <div className="max-h-[460px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      <th scope="col" className="pb-3 pr-2">Student</th>
                      <th scope="col" className="pb-3 px-2">Scan Mode</th>
                      <th scope="col" className="pb-3 pl-2 text-right">Final Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {students.map((st) => {
                      const present = Boolean(reviewMap[st.studentId]);
                      return (
                        <tr key={st.studentId} className="hover:bg-slate-900/60">
                          <td className="py-3 pr-2">
                            <div className="font-bold text-white">{st.name}</div>
                            <div className="text-[11px] font-mono text-cyan-400">{st.rollNo}</div>
                          </td>
                          <td className="py-3 px-2 text-slate-300 capitalize">
                            {st.scanned ? st.mode || 'scanned' : 'Not scanned'}
                          </td>
                          <td className="py-3 pl-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setReviewMap((p) => ({ ...p, [st.studentId]: true }))}
                                aria-pressed={present}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-black focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer ${
                                  present
                                    ? 'bg-emerald-600 text-white border border-emerald-400'
                                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> Present
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewMap((p) => ({ ...p, [st.studentId]: false }))}
                                aria-pressed={!present}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-black focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer ${
                                  !present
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

        {/* Finalized Summary */}
        {phase === 'finalized' && finalSummary && (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-holo p-8 rounded-3xl text-center space-y-5 max-w-2xl mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mx-auto text-emerald-400">
                <CheckCircle className="w-9 h-9" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-white">Attendance Finalized!</h2>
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
                    setSession(null);
                    setStudents([]);
                  }}
                  className="btn-3d px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  New Scan Session
                </button>
                <Link
                  to="/teacher/attendance"
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-black uppercase tracking-wider"
                >
                  Manual Attendance
                </Link>
              </div>
            </div>
          </Tilt3DCard>
        )}

        {/* Quick Modal to preview/test a student's signed ID QR directly */}
        {previewQr && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Student QR for ${previewQr.name}`}
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          >
            <div className="bg-white text-slate-900 rounded-3xl p-6 max-w-xs w-full text-center space-y-4 relative shadow-2xl">
              <button
                type="button"
                onClick={() => setPreviewQr(null)}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                aria-label="Close QR preview"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="text-[11px] font-black uppercase tracking-widest text-indigo-700">
                Signed Student ID QR
              </div>
              <div className="inline-flex p-3 bg-white rounded-2xl border border-slate-200">
                <QRCodeSVG value={previewQr.payload} size={210} level="M" />
              </div>
              <div>
                <div className="text-lg font-black">{previewQr.name}</div>
                <div className="text-xs font-mono font-bold text-slate-700">
                  {previewQr.rollNo} &bull; {previewQr.department} S{previewQr.semester}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default FacultyQrScan;
