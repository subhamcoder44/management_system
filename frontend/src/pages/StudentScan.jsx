import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import api from '../api/axios';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  QrCode, Camera, CheckCircle, AlertCircle, Keyboard,
  ArrowLeft, Loader2, RefreshCw, ShieldAlert
} from 'lucide-react';

/**
 * Defensively parse QR payloads created by faculty screen.
 * Ignores unrelated QR codes without throwing.
 */
function parseQrPayload(rawText) {
  const str = String(rawText || '').trim();
  if (!str) return null;

  try {
    const parsed = JSON.parse(str);
    if (
      parsed &&
      typeof parsed === 'object' &&
      Number.isInteger(Number(parsed.sessionId)) &&
      Number(parsed.sessionId) > 0 &&
      typeof parsed.token === 'string' &&
      parsed.token.length >= 16 &&
      parsed.token.length <= 40
    ) {
      return { sessionId: Number(parsed.sessionId), token: parsed.token.trim() };
    }
  } catch {
    // Support compact format "smsqr:<sessionId>:<token>" as well
    if (str.startsWith('smsqr:')) {
      const parts = str.split(':');
      if (parts.length === 3 && Number.isInteger(Number(parts[1])) && parts[2].length >= 16) {
        return { sessionId: Number(parts[1]), token: parts[2].trim() };
      }
    }
  }
  return null;
}

function StudentScan() {
  const navigate = useNavigate();
  const location = useLocation();

  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [manualCode, setManualCode] = useState('');

  const [scanState, setScanState] = useState('idle'); // 'idle' | 'scanning' | 'submitting' | 'success' | 'error'
  const [cameraIssue, setCameraIssue] = useState(null);
  const [resultInfo, setResultInfo] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [scannerRestartKey, setScannerRestartKey] = useState(0);

  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const lockedRef = useRef(false);

  const stopScanner = useCallback(() => {
    if (scannerRef.current) {
      try {
        scannerRef.current.stop();
        scannerRef.current.destroy();
      } catch {
        // Ignore cleanup errors on already-stopped scanner
      }
      scannerRef.current = null;
    }
  }, []);

  // Load student's enrolled course(s) from /students/me for manual 6-digit fallback
  useEffect(() => {
    let active = true;
    api.get('/students/me')
      .then((res) => {
        if (!active || !res.data) return;
        const { department, semester } = res.data;
        if (department && semester) {
          const cid = `${department}-SEM${semester}`;
          const list = [{ courseId: cid, label: `${department} Semester ${semester}` }];
          setCourses(list);
          setSelectedCourseId(cid);
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Could not load your enrolled course.');
      });
    return () => {
      active = false;
    };
  }, []);

  const submitCheckin = useCallback(async (payload) => {
    lockedRef.current = true;
    stopScanner();
    setScanState('submitting');
    setErrorMsg(null);

    try {
      const res = await api.post('/attendance/qr/checkin', payload);
      const { courseName, checkedAt, alreadyMarked } = res.data;
      const timeLabel = new Date(checkedAt || Date.now()).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const summaryText = alreadyMarked
        ? `Already marked for ${courseName} at ${timeLabel}`
        : `Attendance marked for ${courseName} at ${timeLabel}`;

      setResultInfo({
        courseName,
        timeLabel,
        alreadyMarked: Boolean(alreadyMarked),
        summaryText,
      });
      setScanState('success');
      setLiveAnnouncement(summaryText);

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(180);
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to check in. Try scanning the latest QR code.';
      setErrorMsg(msg);
      setScanState('error');
      setLiveAnnouncement(msg);
    }
  }, [stopScanner]);

  // Start rear-camera QR scanner on mount (cleans up cleanly on unmount, route change, or check-in)
  useEffect(() => {
    let cancelled = false;
    lockedRef.current = false;

    async function initCamera() {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraIssue(
          'Camera scanning requires HTTPS or localhost. Use the 6-digit manual code form below, or run via an HTTPS tunnel.'
        );
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraIssue('Camera is not supported on this browser. Use the 6-digit manual code below.');
        return;
      }

      if (!videoRef.current) return;

      try {
        const hasCam = await QrScanner.hasCamera();
        if (!hasCam) {
          if (!cancelled) {
            setCameraIssue('No camera found on this device. Enter the 6-digit code shown by your faculty below.');
          }
          return;
        }

        const scanner = new QrScanner(
          videoRef.current,
          (result) => {
            if (lockedRef.current || cancelled) return;
            const text = typeof result === 'string' ? result : result?.data;
            const parsed = parseQrPayload(text);
            if (!parsed) return; // Ignore unrelated QR codes defensively
            submitCheckin(parsed);
          },
          {
            preferredCamera: 'environment',
            highlightScanRegion: true,
            highlightCodeOutline: true,
            maxScansPerSecond: 5,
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
        setCameraIssue(null);
        setScanState('scanning');
      } catch (err) {
        console.error('QR camera init failed:', err);
        if (!cancelled) {
          if (err?.name === 'NotAllowedError') {
            setCameraIssue('Camera permission was denied. Allow camera access in browser settings or enter the 6-digit code below.');
          } else {
            setCameraIssue('Could not start rear camera. Use the 6-digit manual entry form below.');
          }
        }
      }
    }

    initCamera();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [scannerRestartKey, location.pathname, stopScanner, submitCheckin]);

  const handleRetryScan = () => {
    setErrorMsg(null);
    setResultInfo(null);
    lockedRef.current = false;
    setScanState('idle');
    setScannerRestartKey((k) => k + 1);
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!selectedCourseId || !/^\d{6}$/.test(trimmed)) {
      setErrorMsg('Select your course and enter the exact 6-digit code shown in class.');
      setScanState('error');
      return;
    }
    await submitCheckin({ courseId: selectedCourseId, code: trimmed });
  };

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-2xl mx-auto space-y-6">
        <div role="status" aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </div>

        <div>
          <button
            type="button"
            onClick={() => navigate('/student/dashboard')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 mb-2 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Student Dashboard
          </button>
          <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <QrCode className="w-8 h-8 text-cyan-400" />
            Scan QR Attendance
          </h1>
          <p className="text-slate-400 text-sm font-medium mt-1">
            Point your camera at the classroom QR code or enter the 6-digit code manually.
          </p>
        </div>

        {/* Success Card (stops camera cleanly; no loop) */}
        {scanState === 'success' && resultInfo ? (
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-holo p-8 rounded-3xl text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mx-auto text-emerald-400">
                <CheckCircle className="w-9 h-9" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  {resultInfo.summaryText}
                </h2>
                <p className="text-xs font-bold text-emerald-300">
                  Your check-in has been recorded for faculty review.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/student/dashboard')}
                  className="btn-3d px-6 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                >
                  Done &bull; View Dashboard
                </button>
              </div>
            </div>
          </Tilt3DCard>
        ) : (
          <>
            {/* Camera QR Scanner Card */}
            <Tilt3DCard className="rounded-3xl">
              <div className="glass-holo p-5 rounded-3xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
                    <Camera className="w-4 h-4 text-cyan-400" />
                    {scanState === 'submitting'
                      ? 'Verifying token...'
                      : cameraIssue
                      ? 'Camera Unavailable'
                      : scanState === 'scanning'
                      ? 'Rear Camera Active'
                      : 'Requesting Camera Access...'}
                  </span>
                  {scanState === 'error' && (
                    <button
                      type="button"
                      onClick={handleRetryScan}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Retry Scan
                    </button>
                  )}
                </div>

                {!cameraIssue && (
                  <p className="text-xs text-slate-400">
                    Camera stays on your device only; no video or photos are ever uploaded.
                  </p>
                )}

                {errorMsg && (
                  <div role="alert" className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                      {errorMsg}
                    </span>
                    <button
                      type="button"
                      onClick={handleRetryScan}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black flex-shrink-0 focus-visible:outline-2 focus-visible:outline-rose-200 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {cameraIssue ? (
                  <div role="status" className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs font-bold flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 flex-shrink-0 text-amber-400 mt-0.5" />
                    <span>{cameraIssue}</span>
                  </div>
                ) : (
                  <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    {scanState === 'submitting' && (
                      <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-cyan-300 text-xs font-bold">
                        <Loader2 className="w-7 h-7 animate-spin" />
                        <span>Checking in...</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Tilt3DCard>

            {/* Manual 6-Digit Fallback Form */}
            <Tilt3DCard className="rounded-3xl">
              <div className="glass-3d p-6 rounded-3xl space-y-4">
                <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-cyan-400" />
                  Enter 6-Digit Code Manually
                </h2>

                <form onSubmit={handleManualSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="studentCourseSelect" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                        Your Course
                      </label>
                      <select
                        id="studentCourseSelect"
                        value={selectedCourseId}
                        onChange={(e) => setSelectedCourseId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        {courses.length === 0 ? (
                          <option value="">Loading course...</option>
                        ) : (
                          courses.map((c) => (
                            <option key={c.courseId} value={c.courseId}>
                              {c.label}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="manualQrCode" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                        6-Digit Code
                      </label>
                      <input
                        id="manualQrCode"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="e.g. 482910"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono font-black tracking-widest text-white placeholder-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-400"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={scanState === 'submitting' || !selectedCourseId || manualCode.length !== 6}
                    className="w-full btn-3d inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                  >
                    {scanState === 'submitting' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    Mark Attendance with Code
                  </button>
                </form>
              </div>
            </Tilt3DCard>
          </>
        )}
      </div>
    </div>
  );
}

export default StudentScan;
