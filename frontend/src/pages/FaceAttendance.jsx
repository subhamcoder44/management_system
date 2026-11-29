import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { saveAttendanceRecords } from '../api/attendanceApi';
import { AuthContext } from '../context/AuthContextInterface';
import { DEPARTMENTS } from '../constants/departments';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  Camera, VideoOff, ScanFace, CheckCircle, XCircle, AlertCircle,
  UserCheck, Eye, Users, Save, ArrowLeft, Loader2, ShieldAlert, History
} from 'lucide-react';
import {
  DEFAULT_MATCH_THRESHOLD,
  loadModels,
  detectFaces,
  startVideoStream,
  createLivenessGuard,
  matchFace,
  getLocalFaceStore,
  getFaceAuditLog,
  recordFaceAuditEvent,
} from '../face/faceEngine';

function getLocalYmdDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function FaceAttendance() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const teacherDept = user?.department || '';

  const [department, setDepartment] = useState(teacherDept || DEPARTMENTS[0]);
  const [semester, setSemester] = useState('ALL');
  const [date, setDate] = useState(getLocalYmdDate);
  const [scanMode, setScanMode] = useState('kiosk'); // 'kiosk' | 'group'

  const [roster, setRoster] = useState([]);
  const [enrolledFaces, setEnrolledFaces] = useState([]);
  const [attendanceMap, setAttendanceMap] = useState({});
  const [matchMeta, setMatchMeta] = useState({});
  const [unrecognisedCount, setUnrecognisedCount] = useState(0);
  const [loadingRoster, setLoadingRoster] = useState(true);

  const [modelProgress, setModelProgress] = useState({ percent: 0, stage: 'Preparing face models...' });
  const [modelsReady, setModelsReady] = useState(false);
  const [modelError, setModelError] = useState(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));

  const [liveEar, setLiveEar] = useState(null);
  const [spoofWarning, setSpoofWarning] = useState(null);
  const [autoSaveOnMatch, setAutoSaveOnMatch] = useState(true);
  const [kioskPrompt, setKioskPrompt] = useState('Look into the camera and blink once (or turn head slightly) to confirm live attendance.');
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [auditLogs, setAuditLogs] = useState(() => getFaceAuditLog());

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const busyFrameRef = useRef(false);
  const livenessGuardRef = useRef(createLivenessGuard());
  const lastKioskStudentIdRef = useRef(null);
  const groupLivenessRef = useRef(new Map());
  const groupLastSeenRef = useRef(new Map());
  const enrolledFacesRef = useRef([]);
  const announcedIdsRef = useRef(new Set());
  const autoSavedIdsRef = useRef(new Set());
  const markedPresentIdsRef = useRef(new Set());
  const autoSaveRef = useRef(autoSaveOnMatch);
  const dateRef = useRef(date);
  const mountedRef = useRef(true);

  useEffect(() => {
    autoSaveRef.current = autoSaveOnMatch;
    dateRef.current = date;
  }, [autoSaveOnMatch, date]);

  useEffect(() => {
    enrolledFacesRef.current = enrolledFaces;
  }, [enrolledFaces]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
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

  // Stop camera cleanly on unmount and route changes
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera, location.pathname]);

  // Pause detection automatically when tab is hidden
  useEffect(() => {
    const handleVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  // Load AI models once (lazy + cached)
  useEffect(() => {
    let active = true;
    loadModels((prog) => {
      if (active) setModelProgress(prog);
    })
      .then(() => {
        if (active) setModelsReady(true);
      })
      .catch((err) => {
        console.error('Face models error:', err);
        if (active) {
          setModelError('Failed to load browser face models. Use manual attendance if this persists.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchRosterAndFaces = useCallback(async (deptVal, semVal) => {
    if (!deptVal || !semVal) return;
    try {
      const semQuery = semVal === 'ALL' ? '' : `&semester=${encodeURIComponent(semVal)}`;
      const [studentsRes, facesRes] = await Promise.all([
        api.get(`/attendance/students?department=${encodeURIComponent(deptVal)}&semester=${encodeURIComponent(semVal)}`),
        api.get(`/attendance/faces?department=${encodeURIComponent(deptVal)}${semQuery}`),
      ]);
      if (!mountedRef.current) return;

      const courseStudents = studentsRes.data || [];
      const apiFaces = facesRes.data?.enrolledFaces || [];
      const localStore = getLocalFaceStore();

      const apiFaceById = new Map(apiFaces.map((f) => [Number(f.student_id), f]));
      const courseFaces = [];
      const initialStatus = {};

      for (const st of courseStudents) {
        initialStatus[st.id] = 'Absent';
        const apiEntry = apiFaceById.get(Number(st.id));
        const localEntry = localStore[String(st.id)];
        if (apiEntry && Array.isArray(apiEntry.descriptor)) {
          courseFaces.push({
            student_id: st.id,
            name: st.name,
            roll_no: st.roll_no,
            descriptor: apiEntry.descriptor,
          });
        } else if (localEntry && Array.isArray(localEntry.descriptor)) {
          courseFaces.push({
            student_id: st.id,
            name: st.name,
            roll_no: st.roll_no,
            descriptor: localEntry.descriptor,
          });
        }
      }

      setRoster(courseStudents);
      setEnrolledFaces(courseFaces);
      setAttendanceMap(initialStatus);
      setMatchMeta({});
      setUnrecognisedCount(0);
      announcedIdsRef.current = new Set();
      autoSavedIdsRef.current = new Set();
      markedPresentIdsRef.current = new Set();
    } catch (err) {
      if (mountedRef.current) {
        setStatusBanner({
          type: 'error',
          text: err.response?.data?.message || 'Failed to load course roster.',
        });
      }
    } finally {
      if (mountedRef.current) setLoadingRoster(false);
    }
  }, []);

  // Fetch roster & enrolled face descriptors strictly scoped to selected Department + Semester
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRosterAndFaces(department, semester);
    }, 0);
    return () => clearTimeout(timer);
  }, [department, semester, fetchRosterAndFaces]);

  const startCamera = async () => {
    setCameraError(null);
    setStatusBanner(null);
    setSpoofWarning(null);
    livenessGuardRef.current.reset();
    lastKioskStudentIdRef.current = null;
    groupLivenessRef.current.clear();
    groupLastSeenRef.current.clear();

    try {
      const stream = await startVideoStream(videoRef.current);
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
      setLiveAnnouncement('Camera started. Scanning course students.');
    } catch (err) {
      console.error('Camera start failed:', err);
      if (err.name === 'UnsupportedCameraError') {
        setCameraError(err.message);
      } else if (err.name === 'NotAllowedError') {
        setCameraError('Camera permission was denied. Grant webcam access in browser settings or use Manual Attendance.');
      } else if (err.name === 'NotFoundError') {
        setCameraError('No webcam found on this device. Use Manual Attendance instead.');
      } else {
        setCameraError('Could not access camera. Close other apps using the webcam and try again.');
      }
    }
  };

  const markRecognisedInReview = useCallback((studentId, name, confidence, methodLabel) => {
    markedPresentIdsRef.current.add(studentId);
    setAttendanceMap((prev) => ({ ...prev, [studentId]: 'Present' }));
    setMatchMeta((prev) => ({
      ...prev,
      [studentId]: {
        confidence,
        method: methodLabel,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      },
    }));

    if (autoSaveRef.current && !autoSavedIdsRef.current.has(studentId)) {
      autoSavedIdsRef.current.add(studentId);
      saveAttendanceRecords(dateRef.current, { [studentId]: 'Present' }).catch(() => {
        autoSavedIdsRef.current.delete(studentId);
      });
    }

    if (!announcedIdsRef.current.has(studentId)) {
      announcedIdsRef.current.add(studentId);
      setLiveAnnouncement(`${name} recognised (${confidence}% confidence)`);
    }
  }, []);

  // ~7.5 fps detection loop (every 130ms), paused automatically when tab hidden
  useEffect(() => {
    if (!cameraActive || !modelsReady || tabHidden) return undefined;

    const timer = setInterval(async () => {
      if (
        !videoRef.current ||
        videoRef.current.readyState < 2 ||
        videoRef.current.videoWidth === 0 ||
        busyFrameRef.current
      ) {
        return;
      }
      busyFrameRef.current = true;
      try {
        const detections = await detectFaces(videoRef.current);
        const canvas = canvasRef.current;
        if (canvas && videoRef.current) {
          canvas.width = videoRef.current.videoWidth || 640;
          canvas.height = videoRef.current.videoHeight || 480;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (detections.length === 0) {
              setLiveEar(null);
              setUnrecognisedCount(0);
              setSpoofWarning(null);
              livenessGuardRef.current.reset();
              lastKioskStudentIdRef.current = null;
              if (scanMode === 'kiosk') {
                setKioskPrompt('Look into the camera and blink once (or turn head slightly)...');
              }
              return;
            }

            if (scanMode === 'kiosk') {
              // Pick the single largest face in frame
              const primary = [...detections].sort(
                (a, b) => b.box.width * b.box.height - a.box.width * a.box.height
              )[0];
              const { bestMatch, confidence, distance } = matchFace(
                primary.descriptor,
                enrolledFacesRef.current,
                DEFAULT_MATCH_THRESHOLD
              );
              const detectedId = bestMatch?.student_id ?? null;
              if (detectedId !== lastKioskStudentIdRef.current) {
                livenessGuardRef.current.reset();
                lastKioskStudentIdRef.current = detectedId;
                setSpoofWarning(null);
              }

              setLiveEar(primary.ear);
              const liveState = livenessGuardRef.current.update({
                ear: primary.ear,
                leftEar: primary.leftEar,
                rightEar: primary.rightEar,
                yawRatio: primary.yawRatio,
                descriptor: primary.descriptor,
                patch: primary.patch,
              });

              const alreadyMarked = bestMatch ? markedPresentIdsRef.current.has(bestMatch.student_id) : false;
              let boxColor = '#f59e0b';
              let label = `Unrecognised${distance !== null ? ` (d=${distance})` : ''}`;

              if (bestMatch) {
                if (alreadyMarked || liveState.livenessPassed) {
                  boxColor = '#10b981';
                  label = `${bestMatch.name} (${confidence}%) ✓ Live`;
                } else if (liveState.spoofSuspected) {
                  boxColor = '#f43f5e';
                  label = `${bestMatch.name} — Photo Rejected`;
                } else {
                  boxColor = '#38bdf8';
                  label = `${bestMatch.name} (${confidence}%) — Blink / Turn Head`;
                }
              } else if (liveState.spoofSuspected) {
                boxColor = '#f43f5e';
                label = 'Photo / Static Spoof';
              }

              ctx.strokeStyle = boxColor;
              ctx.lineWidth = 3;
              ctx.strokeRect(primary.box.x, primary.box.y, primary.box.width, primary.box.height);

              ctx.font = 'bold 14px sans-serif';
              const tw = ctx.measureText(label).width;
              const ly = Math.max(24, primary.box.y - 6);
              ctx.fillStyle = boxColor;
              ctx.fillRect(primary.box.x, ly - 19, tw + 14, 22);
              ctx.fillStyle = '#030712';
              ctx.fillText(label, primary.box.x + 7, ly - 3);

              if (bestMatch) {
                setUnrecognisedCount(0);
                if (liveState.livenessPassed) {
                  setSpoofWarning(null);
                  markRecognisedInReview(
                    bestMatch.student_id,
                    bestMatch.name,
                    confidence,
                    `Kiosk (${liveState.livenessMethod || 'Liveness'})`
                  );
                  setKioskPrompt(`Verified Live: ${bestMatch.name} (${confidence}%) — marked Present!`);
                } else if (alreadyMarked) {
                  setSpoofWarning(null);
                  setKioskPrompt(`Marked Present: ${bestMatch.name} (${confidence}%)`);
                } else if (liveState.spoofSuspected) {
                  setSpoofWarning(liveState.spoofReason);
                  setKioskPrompt(`Photo/static image rejected for ${bestMatch.name} — blink live or turn head slightly.`);
                } else {
                  setSpoofWarning(null);
                  setKioskPrompt(
                    `Detected ${bestMatch.name} (${confidence}%) — blink naturally or turn head slightly to verify live person.`
                  );
                }
              } else {
                setUnrecognisedCount(1);
                setSpoofWarning(liveState.spoofSuspected ? liveState.spoofReason : null);
                setKioskPrompt(
                  distance !== null
                    ? `Unrecognised face (distance ${distance} > ${DEFAULT_MATCH_THRESHOLD}) — enrol or mark manually.`
                    : 'Unrecognised face — ask student to enrol or mark manually.'
                );
              }
            } else {
              // Group Mode: require per-student liveness (blink or 3D head turn) before marking Present
              const now = Date.now();
              for (const [sid, lastAt] of groupLastSeenRef.current.entries()) {
                if (now - lastAt > 1800) {
                  groupLastSeenRef.current.delete(sid);
                  groupLivenessRef.current.delete(sid);
                }
              }

              let unrecInFrame = 0;
              let groupSpoofMsg = null;
              for (const det of detections) {
                const { bestMatch, confidence } = matchFace(
                  det.descriptor,
                  enrolledFacesRef.current,
                  DEFAULT_MATCH_THRESHOLD
                );

                let color = '#f59e0b';
                let label = 'Unrecognised';

                if (bestMatch) {
                  const sid = bestMatch.student_id;
                  groupLastSeenRef.current.set(sid, now);
                  if (!groupLivenessRef.current.has(sid)) {
                    groupLivenessRef.current.set(sid, createLivenessGuard());
                  }
                  const guard = groupLivenessRef.current.get(sid);
                  const liveState = guard.update({
                    ear: det.ear,
                    leftEar: det.leftEar,
                    rightEar: det.rightEar,
                    yawRatio: det.yawRatio,
                    descriptor: det.descriptor,
                    patch: det.patch,
                  });
                  const alreadyMarked = markedPresentIdsRef.current.has(sid);

                  if (alreadyMarked || liveState.livenessPassed) {
                    color = '#10b981';
                    label = `${bestMatch.name} (${confidence}%) ✓ Live`;
                    markRecognisedInReview(sid, bestMatch.name, confidence, `Group (${liveState.livenessMethod || 'Liveness'})`);
                  } else if (liveState.spoofSuspected) {
                    color = '#f43f5e';
                    label = `${bestMatch.name} — Photo Rejected`;
                    groupSpoofMsg = liveState.spoofReason;
                  } else {
                    color = '#38bdf8';
                    label = `${bestMatch.name} — Blink / Turn Head`;
                  }
                } else {
                  unrecInFrame += 1;
                }

                ctx.strokeStyle = color;
                ctx.lineWidth = 3;
                ctx.strokeRect(det.box.x, det.box.y, det.box.width, det.box.height);

                ctx.font = 'bold 13px sans-serif';
                const tw = ctx.measureText(label).width;
                const ly = Math.max(22, det.box.y - 6);
                ctx.fillStyle = color;
                ctx.fillRect(det.box.x, ly - 18, tw + 12, 20);
                ctx.fillStyle = '#030712';
                ctx.fillText(label, det.box.x + 6, ly - 3);
              }
              setSpoofWarning(groupSpoofMsg);
              setUnrecognisedCount(unrecInFrame);
            }
          }
        }
      } catch (err) {
        console.error('Detection frame error:', err);
      } finally {
        busyFrameRef.current = false;
      }
    }, 130);

    return () => clearInterval(timer);
  }, [cameraActive, modelsReady, tabHidden, scanMode, markRecognisedInReview]);

  const handleToggleStudentStatus = (studentId, nextStatus) => {
    setAttendanceMap((prev) => ({ ...prev, [studentId]: nextStatus }));
    setMatchMeta((prev) => ({
      ...prev,
      [studentId]: {
        confidence: prev[studentId]?.confidence ?? null,
        method: 'Manual Review',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    }));
  };

  // Uses the EXACT same shared saveAttendanceRecords function as MarkAttendance.jsx
  const handleSaveAttendance = async () => {
    if (Object.keys(attendanceMap).length === 0) return;
    setSaving(true);
    setStatusBanner(null);
    try {
      await saveAttendanceRecords(date, attendanceMap);
      const presentCount = Object.values(attendanceMap).filter((s) => s === 'Present').length;
      const logs = recordFaceAuditEvent({
        action: 'save',
        actor: user?.name || 'Faculty',
        details: `Saved reviewed attendance (${presentCount}/${roster.length} Present) for ${department} Sem ${semester} on ${date}`,
      });
      setAuditLogs(logs);
      setStatusBanner({
        type: 'success',
        text: `Attendance saved! ${presentCount} of ${roster.length} marked Present on ${date}.`,
      });
      setLiveAnnouncement(`Attendance saved for ${presentCount} students.`);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Failed to save attendance.',
      });
    } finally {
      setSaving(false);
    }
  };

  const presentTotal = Object.values(attendanceMap).filter((v) => v === 'Present').length;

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
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Dashboard
            </button>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-3">
              <ScanFace className="w-8 h-8 text-cyan-400" />
              Face Attendance
            </h1>
            <p className="text-slate-400 text-sm font-medium mt-1">
              In-browser face matching with anti-spoofing liveness (live blink or 3D head turn) to reject photos and screens.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/faculty/face-enrolment"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-black uppercase tracking-wider"
            >
              <Users className="w-4 h-4" /> Enrol Faces ({enrolledFaces.length})
            </Link>
            <Link
              to="/teacher/attendance"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider shadow-md"
            >
              <UserCheck className="w-4 h-4" /> Manual Attendance
            </Link>
          </div>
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

        {/* Course / Class Selection & Mode Selector */}
        <div className="glass-3d p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label htmlFor="courseDept" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
              Course / Department
            </label>
            <select
              id="courseDept"
              value={department}
              disabled={Boolean(teacherDept)}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-70 outline-none focus:border-cyan-400"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="courseSem" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
              Semester / Class
            </label>
            <select
              id="courseSem"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-cyan-400"
            >
              <option value="ALL">All Semesters ({department})</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={String(s)}>Semester {s}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="attDate" className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
              Attendance Date
            </label>
            <input
              id="attDate"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <span className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
              Recognition Mode
            </span>
            <div className="flex rounded-xl bg-slate-900 p-1 border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  livenessGuardRef.current.reset();
                  lastKioskStudentIdRef.current = null;
                  setSpoofWarning(null);
                  setScanMode('kiosk');
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-black uppercase cursor-pointer transition-colors ${
                  scanMode === 'kiosk' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Kiosk (Live)
              </button>
              <button
                type="button"
                onClick={() => {
                  groupLivenessRef.current.clear();
                  groupLastSeenRef.current.clear();
                  setSpoofWarning(null);
                  setScanMode('group');
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-black uppercase cursor-pointer transition-colors ${
                  scanMode === 'group' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Group (Live)
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[11px] font-bold text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSaveOnMatch}
                onChange={(e) => setAutoSaveOnMatch(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
              />
              <span>Auto-save Present on match</span>
            </label>
          </div>
        </div>

        {/* Main Workspace: Camera Viewport + Human Review Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 6 cols: Camera Feed */}
          <div className="lg:col-span-6 space-y-4">
            <Tilt3DCard className="rounded-3xl">
              <div className="glass-holo p-5 rounded-3xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${cameraActive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`} />
                    <span className="text-xs font-black uppercase tracking-widest text-white">
                      {cameraActive ? (tabHidden ? 'Paused (Tab Hidden)' : 'Camera Active (~6 fps)') : 'Camera Off'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fetchRosterAndFaces(department, semester)}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Refresh Faces
                    </button>
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={startCamera}
                        disabled={!modelsReady}
                        className="btn-3d inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="w-4 h-4" /> Start Camera
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="btn-3d inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                      >
                        <VideoOff className="w-4 h-4" /> Stop Camera
                      </button>
                    )}
                  </div>
                </div>

                {!cameraActive && !cameraError && (
                  <p className="text-xs text-slate-400 font-medium">
                    Browser permission required: click <strong>Start Camera</strong> to process frames locally on this device (no photos are uploaded).
                  </p>
                )}

                {enrolledFaces.length === 0 && !loadingRoster && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                    <span>No students in {department} {semester === 'ALL' ? '(All Semesters)' : `Sem ${semester}`} have enrolled face data yet.</span>
                    <Link to="/faculty/face-enrolment" className="text-cyan-300 underline hover:text-cyan-200">
                      Enrol Students Now
                    </Link>
                  </div>
                )}

                {cameraError && (
                  <div role="alert" className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs font-bold">
                    {cameraError}
                  </div>
                )}

                <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-contain transition-opacity duration-200 ${cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                  />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-2">
                      <ScanFace className="w-12 h-12 text-slate-700 mx-auto" />
                      <p className="text-xs font-bold text-slate-400">
                        Matching enrolled faces in <strong>{department} {semester === 'ALL' ? 'All Semesters' : `Sem ${semester}`}</strong> ({enrolledFaces.length} enrolled).
                      </p>
                    </div>
                  )}
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none object-contain"
                  />
                </div>

                {/* Live Kiosk Liveness Bar / Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-1.5">
                    <div className="font-black text-cyan-400 flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        {scanMode === 'kiosk' ? 'Anti-Spoof Liveness Prompt' : 'Group Live Liveness Active'}
                      </span>
                      {liveEar !== null && <span className="font-mono text-[10px] text-slate-400">EAR {liveEar.toFixed(2)}</span>}
                    </div>
                    <div className="text-slate-200 font-semibold">
                      {scanMode === 'kiosk'
                        ? kioskPrompt
                        : 'Scanning faces simultaneously (~7.5 fps) — each student must blink or turn head live.'}
                    </div>
                    {spoofWarning && (
                      <div role="alert" className="mt-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[11px] font-bold">
                        {spoofWarning}
                      </div>
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs flex items-center justify-between">
                    <span className="font-bold text-slate-400 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-amber-400" />
                      Unrecognised faces:
                    </span>
                    <span className="text-base font-black text-amber-300 tabular-nums">{unrecognisedCount}</span>
                  </div>
                </div>
              </div>
            </Tilt3DCard>
          </div>

          {/* Right 6 cols: Human Review Table + Save Attendance */}
          <div className="lg:col-span-6 space-y-4">
            <Tilt3DCard className="rounded-3xl">
              <div className="glass-3d p-6 rounded-3xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-black text-white">Human Review Table</h2>
                    <p className="text-[11px] text-slate-400 font-medium">
                      Review recognized statuses before saving ({presentTotal} Present / {roster.length} Total).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveAttendance}
                    disabled={saving || roster.length === 0}
                    className="btn-3d inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 shadow-lg cursor-pointer"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save attendance
                  </button>
                </div>

                {loadingRoster ? (
                  <div className="py-12 text-center text-xs font-bold text-slate-400">Loading course roster...</div>
                ) : roster.length === 0 ? (
                  <div className="py-12 text-center text-xs font-bold text-slate-400">
                    No students found in {department} Semester {semester}.
                  </div>
                ) : (
                  <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          <th scope="col" className="pb-3 pr-2">Student</th>
                          <th scope="col" className="pb-3 px-2">Confidence</th>
                          <th scope="col" className="pb-3 pl-2 text-right">Status (Toggle)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 text-xs">
                        {roster.map((st) => {
                          const status = attendanceMap[st.id] || 'Absent';
                          const meta = matchMeta[st.id];
                          return (
                            <tr key={st.id} className="hover:bg-slate-900/60">
                              <td className="py-3 pr-2">
                                <div className="font-bold text-white">{st.name}</div>
                                <div className="text-[11px] text-cyan-400 font-mono">{st.roll_no}</div>
                              </td>
                              <td className="py-3 px-2">
                                {meta?.confidence ? (
                                  <span className="font-bold text-emerald-300">{meta.confidence}% ({meta.method})</span>
                                ) : (
                                  <span className="text-slate-400">{meta?.method || 'Not scanned'}</span>
                                )}
                              </td>
                              <td className="py-3 pl-2 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStudentStatus(st.id, 'Present')}
                                    aria-pressed={status === 'Present'}
                                    aria-label={`Mark ${st.name} Present`}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                                      status === 'Present'
                                        ? 'bg-emerald-600 text-white border border-emerald-400'
                                        : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                                    }`}
                                  >
                                    <CheckCircle className="w-3 h-3" /> Present
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStudentStatus(st.id, 'Absent')}
                                    aria-pressed={status === 'Absent'}
                                    aria-label={`Mark ${st.name} Absent`}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                                      status === 'Absent'
                                        ? 'bg-rose-600 text-white border border-rose-400'
                                        : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                                    }`}
                                  >
                                    <XCircle className="w-3 h-3" /> Absent
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                  <span>Prefer manual roll-call?</span>
                  <Link to="/teacher/attendance" className="font-bold text-cyan-400 hover:underline">
                    Switch to Manual Attendance &rarr;
                  </Link>
                </div>
              </div>
            </Tilt3DCard>

            {/* Audit Log Strip */}
            <div className="glass-3d p-4 rounded-2xl">
              <div className="text-[11px] font-black uppercase tracking-widest text-slate-300 flex items-center gap-2 mb-2">
                <History className="w-3.5 h-3.5 text-indigo-400" /> Recent Face & Attendance Audit Events
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No events logged yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-28 overflow-y-auto custom-scrollbar">
                  {auditLogs.slice(0, 4).map((ev) => (
                    <div key={ev.id} className="text-[11px] text-slate-300 flex justify-between gap-2 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                      <span className="truncate">
                        <strong className="uppercase text-cyan-400 mr-1.5">[{ev.action}]</strong>
                        {ev.details}
                      </span>
                      <span className="text-slate-500 font-mono flex-shrink-0">
                        {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default FaceAttendance;
