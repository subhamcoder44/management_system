import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContextInterface';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  Camera, VideoOff, ScanFace, CheckCircle, AlertCircle, Trash2,
  ShieldCheck, Eye, ArrowLeft, Loader2, History
} from 'lucide-react';
import {
  loadModels,
  getDescriptor,
  startVideoStream,
  createLivenessGuard,
  averageDescriptors,
  euclideanDistance,
  getLocalFaceStore,
  saveLocalFace,
  deleteLocalFace,
  getFaceAuditLog,
  recordFaceAuditEvent,
} from '../face/faceEngine';

function FaceEnrolment() {
  const { user, role } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  const [students, setStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [myProfile, setMyProfile] = useState(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const [modelProgress, setModelProgress] = useState({ percent: 0, stage: 'Preparing face models...' });
  const [modelsReady, setModelsReady] = useState(false);
  const [modelError, setModelError] = useState(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));

  const [liveEar, setLiveEar] = useState(null);
  const [blinkConfirmed, setBlinkConfirmed] = useState(false);
  const [livenessMethod, setLivenessMethod] = useState('');
  const [spoofWarning, setSpoofWarning] = useState(null);
  const [capturedSamples, setCapturedSamples] = useState(0);
  const [saving, setSaving] = useState(false);
  const [isEnrolled, setIsEnrolled] = useState(false);

  const [statusBanner, setStatusBanner] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [auditLogs, setAuditLogs] = useState(() => getFaceAuditLog());

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const blinkTrackerRef = useRef(createLivenessGuard());
  const samplesRef = useRef([]);
  const anchorDescriptorRef = useRef(null);
  const lastFaceSeenAtRef = useRef(0);
  const blinkConfirmedRef = useRef(false);
  const lastSampleAtRef = useRef(0);
  const isCapturingRef = useRef(false);
  const savedSuccessRef = useRef(false);
  const mountedRef = useRef(true);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setCameraActive(false);
  }, []);

  // Cleanup camera on unmount & route change
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera, location.pathname]);

  // Pause detection when browser tab is hidden
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Load face models lazily with progress indicator
  useEffect(() => {
    let active = true;
    loadModels((prog) => {
      if (active) setModelProgress(prog);
    })
      .then(() => {
        if (active) setModelsReady(true);
      })
      .catch((err) => {
        console.error('Model load failure:', err);
        if (active) {
          setModelError('Could not load face recognition models. Ensure public/models files exist.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Load student context (own profile + DB face status if student, or department roster if teacher)
  useEffect(() => {
    let active = true;
    if (role === 'student') {
      Promise.all([
        api.get('/students/me'),
        api.get('/attendance/faces/me').catch(() => ({ data: null })),
      ])
        .then(([meRes, faceRes]) => {
          if (!active) return;
          setMyProfile(meRes.data);
          setSelectedStudentId(String(meRes.data.id));
          const localMap = getLocalFaceStore();
          setIsEnrolled(Boolean(faceRes.data?.enrolled || localMap[String(meRes.data.id)]));
        })
        .catch(() => {
          if (active) setStatusBanner({ type: 'error', text: 'Could not load your student profile.' });
        });
    } else if (role === 'teacher') {
      api.get('/attendance/faces')
        .then((res) => {
          if (!active) return;
          setStudents(res.data.students || []);
        })
        .catch(() => {
          if (active) setStatusBanner({ type: 'error', text: 'Failed to load department student list.' });
        });
    }
    return () => {
      active = false;
    };
  }, [role]);

  const startCamera = async () => {
    setCameraError(null);
    setStatusBanner(null);

    if (!consentChecked) {
      setStatusBanner({
        type: 'error',
        text: 'Please read and check the privacy consent box before starting face enrolment.',
      });
      return;
    }
    if (!selectedStudentId) {
      setStatusBanner({ type: 'error', text: 'Please select a student first.' });
      return;
    }

    blinkTrackerRef.current.reset();
    samplesRef.current = [];
    anchorDescriptorRef.current = null;
    lastFaceSeenAtRef.current = Date.now();
    blinkConfirmedRef.current = false;
    savedSuccessRef.current = false;
    setBlinkConfirmed(false);
    setLivenessMethod('');
    setSpoofWarning(null);
    setCapturedSamples(0);
    setLiveEar(null);

    try {
      const stream = await startVideoStream(videoRef.current);
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
      setLiveAnnouncement('Camera started. Look at the camera and blink once to verify liveness.');
    } catch (err) {
      console.error('Enrol camera error:', err);
      if (err.name === 'UnsupportedCameraError') {
        setCameraError(err.message);
      } else if (err.name === 'NotAllowedError') {
        setCameraError('Camera permission denied. Allow camera access in browser site settings and retry.');
      } else if (err.name === 'NotFoundError') {
        setCameraError('No camera hardware detected on this device.');
      } else {
        setCameraError('Unable to access camera. Check whether another app is using it.');
      }
    }
  };

  const finalizeEnrolment = useCallback(async (descriptorList) => {
    if (savedSuccessRef.current) return;
    savedSuccessRef.current = true;
    setSaving(true);

    const avgVector = averageDescriptors(descriptorList);
    if (!avgVector) {
      setSaving(false);
      savedSuccessRef.current = false;
      setStatusBanner({ type: 'error', text: 'Failed to process captured face vectors.' });
      return;
    }

    const sid = Number(selectedStudentId);
    const targetName =
      role === 'student'
        ? myProfile?.name || user?.name
        : students.find((s) => Number(s.id) === sid)?.name || `Student #${sid}`;

    try {
      // Always save numeric descriptor locally ("sms_face_v1") AND persist to MySQL student_faces
      saveLocalFace(sid, avgVector, { sample_count: descriptorList.length });

      if (role === 'teacher') {
        await api.post('/attendance/faces/enroll', {
          student_id: sid,
          descriptor: avgVector,
          sample_count: descriptorList.length,
        });
        setStudents((prev) =>
          prev.map((s) => (Number(s.id) === sid ? { ...s, faceEnrolled: true } : s))
        );
      } else if (role === 'student') {
        await api.post('/attendance/faces/me', {
          descriptor: avgVector,
          sample_count: descriptorList.length,
        });
      }

      const logs = recordFaceAuditEvent({
        action: 'enrol',
        actor: user?.name || role,
        studentId: sid,
        details: `Enrolled 5 numeric samples (blink liveness verified) for ${targetName}`,
      });
      setAuditLogs(logs);
      setIsEnrolled(true);
      stopCamera();
      setStatusBanner({
        type: 'success',
        text: `Face enrolment complete for ${targetName}. Stored 5-sample 128-D numeric vector only (no photos saved).`,
      });
      setLiveAnnouncement(`Face enrolment complete for ${targetName}`);
    } catch (err) {
      savedSuccessRef.current = false;
      setStatusBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to save face enrolment.',
      });
    } finally {
      setSaving(false);
    }
  }, [selectedStudentId, role, myProfile, user, students, stopCamera]);

  // ~7.5 fps liveness & anti-spoofing capture loop with identity continuity checks
  useEffect(() => {
    if (!cameraActive || !modelsReady || tabHidden || saving) return undefined;

    const timer = setInterval(async () => {
      if (
        !videoRef.current ||
        videoRef.current.readyState < 2 ||
        videoRef.current.videoWidth === 0 ||
        isCapturingRef.current ||
        savedSuccessRef.current
      ) {
        return;
      }
      isCapturingRef.current = true;
      try {
        const result = await getDescriptor(videoRef.current);
        const canvas = canvasRef.current;
        if (canvas && videoRef.current) {
          canvas.width = videoRef.current.videoWidth || 640;
          canvas.height = videoRef.current.videoHeight || 480;
          const ctx = canvas.getContext('2d');
          ctx?.clearRect(0, 0, canvas.width, canvas.height);

          const nowMs = Date.now();
          if (result && ctx) {
            lastFaceSeenAtRef.current = nowMs;
            const { box, ear, leftEar, rightEar, yawRatio, patch, descriptor } = result;
            setLiveEar(ear);

            const trackerState = blinkTrackerRef.current.update({
              ear,
              leftEar,
              rightEar,
              yawRatio,
              descriptor,
              patch,
            });

            if (trackerState.livenessPassed && !blinkConfirmedRef.current) {
              blinkConfirmedRef.current = true;
              anchorDescriptorRef.current = descriptor || null;
              setBlinkConfirmed(true);
              setLivenessMethod(trackerState.livenessMethod || 'Live Check');
              setSpoofWarning(null);
              setLiveAnnouncement('Live person verified! Capturing 5 face samples now.');
            } else if (!blinkConfirmedRef.current && trackerState.spoofSuspected) {
              setSpoofWarning(trackerState.spoofReason);
            } else if (!trackerState.spoofSuspected) {
              setSpoofWarning(null);
            }

            const boxColor = blinkConfirmedRef.current
              ? '#10b981'
              : trackerState.spoofSuspected
                ? '#f43f5e'
                : '#38bdf8';
            ctx.strokeStyle = boxColor;
            ctx.lineWidth = 3;
            ctx.strokeRect(box.x, box.y, box.width, box.height);

            if (blinkConfirmedRef.current && Array.isArray(descriptor) && samplesRef.current.length < 5) {
              // Ensure the person stays the same live individual from liveness check through sample capture
              if (
                anchorDescriptorRef.current &&
                euclideanDistance(descriptor, anchorDescriptorRef.current) > 0.45
              ) {
                blinkTrackerRef.current.reset();
                samplesRef.current = [];
                anchorDescriptorRef.current = null;
                blinkConfirmedRef.current = false;
                setBlinkConfirmed(false);
                setLivenessMethod('');
                setCapturedSamples(0);
                setSpoofWarning('Face changed after liveness check — please repeat live verification.');
              } else if (nowMs - lastSampleAtRef.current >= 250) {
                lastSampleAtRef.current = nowMs;
                samplesRef.current = [...samplesRef.current, descriptor];
                const count = samplesRef.current.length;
                setCapturedSamples(count);
                if (count >= 5) {
                  finalizeEnrolment(samplesRef.current);
                }
              }
            }
          } else {
            setLiveEar(null);
            if (nowMs - lastFaceSeenAtRef.current > 500) {
              blinkTrackerRef.current.reset();
              if (blinkConfirmedRef.current && samplesRef.current.length < 5) {
                blinkConfirmedRef.current = false;
                samplesRef.current = [];
                anchorDescriptorRef.current = null;
                setBlinkConfirmed(false);
                setLivenessMethod('');
                setCapturedSamples(0);
              }
              setSpoofWarning(null);
            }
          }
        }
      } catch (err) {
        console.error('Enrol frame detection error:', err);
      } finally {
        isCapturingRef.current = false;
      }
    }, 130);

    return () => clearInterval(timer);
  }, [cameraActive, modelsReady, tabHidden, saving, finalizeEnrolment]);

  const handleDeleteFaceData = async () => {
    if (!selectedStudentId) return;
    const sid = Number(selectedStudentId);
    const targetName =
      role === 'student'
        ? myProfile?.name || user?.name
        : students.find((s) => Number(s.id) === sid)?.name || `Student #${sid}`;

    try {
      deleteLocalFace(sid);
      if (role === 'teacher') {
        await api.delete(`/attendance/faces/${sid}`);
        setStudents((prev) =>
          prev.map((s) => (Number(s.id) === sid ? { ...s, faceEnrolled: false } : s))
        );
      } else if (role === 'student') {
        await api.delete('/attendance/faces/me');
      }
      const logs = recordFaceAuditEvent({
        action: 'delete',
        actor: user?.name || role,
        studentId: sid,
        details: `Deleted face descriptor for ${targetName}`,
      });
      setAuditLogs(logs);
      setIsEnrolled(false);
      setCapturedSamples(0);
      setBlinkConfirmed(false);
      setStatusBanner({
        type: 'success',
        text: `Face data deleted for ${targetName}.`,
      });
      setLiveAnnouncement(`Face data deleted for ${targetName}`);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to delete face data.',
      });
    }
  };

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-5xl mx-auto space-y-6">
        <div role="status" aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </div>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate(role === 'teacher' ? '/faculty/face-attendance' : '/student/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              {role === 'teacher' ? 'Back to Face Attendance' : 'Back to Student Dashboard'}
            </button>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-3">
              <ScanFace className="w-8 h-8 text-cyan-400" />
              Face Enrolment
            </h1>
            <p className="text-slate-400 text-sm font-medium mt-1">
              Blink-verified, privacy-first numeric enrolment (5 samples, zero photos stored).
            </p>
          </div>

          {role === 'teacher' && (
            <Link
              to="/faculty/face-attendance"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wider"
            >
              <Camera className="w-4 h-4" /> Open Face Attendance
            </Link>
          )}
        </div>

        {/* Model Loading Progress */}
        {!modelsReady && !modelError && (
          <div className="glass-3d p-4 rounded-2xl space-y-2 border border-cyan-500/30">
            <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {modelProgress.stage}
              </span>
              <span>{modelProgress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all duration-300"
                style={{ width: `${modelProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {modelError && (
          <div role="alert" className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{modelError}</span>
          </div>
        )}

        {statusBanner && (
          <div
            role={statusBanner.type === 'error' ? 'alert' : 'status'}
            className={`p-4 rounded-2xl text-xs font-bold flex items-center gap-2.5 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Consent, Controls & Camera */}
          <div className="lg:col-span-7 space-y-5">
            <Tilt3DCard className="rounded-3xl">
              <div className="glass-holo p-6 rounded-3xl space-y-5">
                {role === 'teacher' ? (
                  <div>
                    <label htmlFor="enrolStudentSelect" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                      Select Student to Enrol *
                    </label>
                    <select
                      id="enrolStudentSelect"
                      value={selectedStudentId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedStudentId(nextId);
                        if (!nextId) {
                          setIsEnrolled(false);
                        } else {
                          const localMap = getLocalFaceStore();
                          const row = students.find((s) => String(s.id) === String(nextId));
                          setIsEnrolled(Boolean(row?.faceEnrolled || localMap[String(nextId)]));
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm font-bold text-white outline-none focus:border-cyan-400"
                    >
                      <option value="">-- Select Student --</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.roll_no} — {s.name} (Sem {s.semester}) {s.faceEnrolled ? '• Enrolled' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-black text-white">{myProfile?.name || user?.name}</div>
                      <div className="text-xs font-bold text-cyan-400">
                        {myProfile?.roll_no || ''} • {myProfile?.department || ''}
                      </div>
                    </div>
                    <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase ${
                      isEnrolled
                        ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-800 border border-slate-700 text-slate-300'
                    }`}>
                      {isEnrolled ? 'Face Enrolled' : 'Not Enrolled'}
                    </span>
                  </div>
                )}

                {/* Consent Box */}
                <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
                  <div className="flex items-start gap-3">
                    <input
                      id="faceConsentCheckbox"
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-cyan-500 cursor-pointer flex-shrink-0"
                    />
                    <label htmlFor="faceConsentCheckbox" className="text-xs text-slate-200 leading-relaxed cursor-pointer">
                      <span className="font-black text-white block mb-1 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        Informed Biometric Consent
                      </span>
                      I consent to face enrolment for attendance marking.{' '}
                      <strong className="text-cyan-300">Numbers only:</strong> only a 128-number face descriptor vector is saved (no photos or camera frames are uploaded or stored). You can permanently remove your data anytime using the{' '}
                      <strong>&ldquo;Delete my face data&rdquo;</strong> button below.
                    </label>
                  </div>
                </div>

                {/* Camera Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2.5">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={startCamera}
                        disabled={!modelsReady || !consentChecked || !selectedStudentId}
                        className="btn-3d inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-45 cursor-pointer"
                      >
                        <Camera className="w-4 h-4" /> Start Liveness Capture
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="btn-3d inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                      >
                        <VideoOff className="w-4 h-4" /> Stop Camera
                      </button>
                    )}

                    {isEnrolled && selectedStudentId && (
                      <button
                        type="button"
                        onClick={handleDeleteFaceData}
                        className="btn-3d inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-800 hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-rose-300 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" /> Delete my face data
                      </button>
                    )}
                  </div>
                </div>

                {cameraError && (
                  <div role="alert" className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs font-bold">
                    {cameraError}
                  </div>
                )}

                {/* Live Video + Liveness HUD */}
                <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-contain transition-opacity duration-200 ${cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                  />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-2">
                      <ScanFace className="w-14 h-14 text-slate-700 mx-auto" />
                      <p className="text-xs font-bold text-slate-400">
                        Accept consent above, then click <span className="text-cyan-400">Start Liveness Capture</span>.
                      </p>
                    </div>
                  )}
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none object-contain"
                  />
                </div>
              </div>
            </Tilt3DCard>
          </div>

          {/* Right: Liveness Status + Sample Progress + Audit Log */}
          <div className="lg:col-span-5 space-y-5">
            <div className="glass-3d p-6 rounded-3xl space-y-4">
              <h2 className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-400" />
                Liveness & 5-Sample Progress
              </h2>

              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-400">Step 1: Live Anti-Spoof Check</span>
                  <span className={blinkConfirmed ? 'text-emerald-400 font-black' : 'text-amber-300 font-black'}>
                    {blinkConfirmed
                      ? `Verified (${livenessMethod || 'Live'})`
                      : cameraActive
                        ? 'Blink or turn head slightly...'
                        : 'Waiting'}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Eye Aspect Ratio (EAR): {liveEar !== null ? liveEar.toFixed(3) : '—'} • Blink once or turn head slightly (works with glasses)
                </div>
                {spoofWarning && !blinkConfirmed && (
                  <div role="alert" className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[11px] font-bold">
                    {spoofWarning}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-400">Step 2: Capture 5 Descriptors</span>
                  <span className="text-cyan-300 font-black">{capturedSamples} / 5</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${(capturedSamples / 5) * 100}%` }}
                  />
                </div>
              </div>

              {tabHidden && cameraActive && (
                <div className="p-3 rounded-xl bg-slate-800 text-xs font-bold text-amber-300">
                  Detection paused while tab is hidden.
                </div>
              )}
            </div>

            {/* Audit Log Panel */}
            <div className="glass-3d p-6 rounded-3xl space-y-3">
              <h2 className="text-xs font-black uppercase tracking-widest text-white flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-400" />
                Enrolment Audit Log
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 font-medium">No enrolment activity recorded yet.</p>
                ) : (
                  auditLogs.slice(0, 8).map((item) => (
                    <div key={item.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-slate-200">
                        <span className="uppercase text-cyan-400">{item.action}</span>
                        <span className="text-slate-500 font-mono">
                          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="text-slate-400 mt-0.5">{item.details}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default FaceEnrolment;
