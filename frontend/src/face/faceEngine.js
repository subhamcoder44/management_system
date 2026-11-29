export const FACE_STORAGE_KEY = 'sms_face_v1';
export const FACE_AUDIT_KEY = 'sms_face_audit_v1';
export const DEFAULT_MATCH_THRESHOLD = 0.58;
export const BLINK_EAR_CLOSE_THRESHOLD = 0.22;
export const BLINK_EAR_OPEN_THRESHOLD = 0.25;
export const YAW_SPAN_LIVENESS_THRESHOLD = 0.11;

/**
 * Start a webcam stream on `videoEl`, waiting cleanly for metadata dimensions before playback.
 * Automatically falls back to `{ video: true }` if ideal 640x480 constraints fail on the device.
 */
export async function startVideoStream(videoEl) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error('Camera access is not supported in this browser or requires HTTPS / localhost.');
    err.name = 'UnsupportedCameraError';
    throw err;
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'ConstraintNotSatisfiedError') {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } else {
      throw err;
    }
  }

  if (videoEl) {
    videoEl.srcObject = stream;
    await new Promise((resolve) => {
      if (videoEl.readyState >= 1 && videoEl.videoWidth > 0) {
        resolve();
        return;
      }
      const onReady = () => {
        videoEl.removeEventListener('loadedmetadata', onReady);
        resolve();
      };
      videoEl.addEventListener('loadedmetadata', onReady);
      setTimeout(resolve, 1500);
    });
    await videoEl.play();
  }

  return stream;
}

let faceApiPromise = null;
let modelsLoadedPromise = null;

async function getFaceApi() {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api/dist/face-api.esm.js');
  }
  return faceApiPromise;
}

/**
 * Lazy-load & cache TinyFaceDetector, FaceLandmark68TinyNet, and FaceRecognitionNet from /models.
 * Calls onProgress({ percent, stage }) as models finish loading.
 */
export async function loadModels(onProgress) {
  const report = (percent, stage) => {
    if (typeof onProgress === 'function') {
      onProgress({ percent, stage });
    }
  };

  if (modelsLoadedPromise) {
    report(100, 'Face models ready');
    return modelsLoadedPromise;
  }

  modelsLoadedPromise = (async () => {
    report(10, 'Initializing face engine...');
    const faceapi = await getFaceApi();

    try {
      if (faceapi.tf?.ready) {
        await faceapi.tf.ready();
      }
    } catch {
      if (faceapi.tf?.setBackend) {
        await faceapi.tf.setBackend('cpu');
        await faceapi.tf.ready();
      }
    }

    report(25, 'Loading TinyFaceDetector...');
    await faceapi.nets.tinyFaceDetector.loadFromUri('/models');

    report(55, 'Loading 68-point eye landmarks...');
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models');

    report(80, 'Loading FaceRecognition network...');
    await faceapi.nets.faceRecognitionNet.loadFromUri('/models');

    report(100, 'All face models loaded');
    return faceapi;
  })().catch((err) => {
    modelsLoadedPromise = null;
    throw err;
  });

  return modelsLoadedPromise;
}

function pointDist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function singleEyeEar(pts) {
  if (!Array.isArray(pts) || pts.length < 6) return null;
  const verticalA = pointDist(pts[1], pts[5]);
  const verticalB = pointDist(pts[2], pts[4]);
  const horizontal = pointDist(pts[0], pts[3]);
  if (horizontal <= 0) return null;
  return (verticalA + verticalB) / (2 * horizontal);
}

/**
 * Compute Eye Aspect Ratio (EAR) from 68 facial landmarks.
 * Typical open eyes ~0.26-0.36; closed/blinking eyes drop below ~0.22.
 */
export function computeEyeAspectRatio(landmarks) {
  if (!landmarks) return null;
  const left = landmarks.getLeftEye();
  const right = landmarks.getRightEye();
  const leftEar = singleEyeEar(left);
  const rightEar = singleEyeEar(right);
  if (leftEar === null && rightEar === null) return null;
  if (leftEar === null) return rightEar;
  if (rightEar === null) return leftEar;
  return Number(((leftEar + rightEar) / 2).toFixed(3));
}

export function computeEyeMetrics(landmarks) {
  if (!landmarks) {
    return { ear: null, leftEar: null, rightEar: null, yawRatio: 0 };
  }
  const left = landmarks.getLeftEye();
  const right = landmarks.getRightEye();
  const leftEar = singleEyeEar(left);
  const rightEar = singleEyeEar(right);
  let ear = null;
  if (leftEar !== null && rightEar !== null) {
    ear = Number(((leftEar + rightEar) / 2).toFixed(3));
  } else if (leftEar !== null) {
    ear = Number(leftEar.toFixed(3));
  } else if (rightEar !== null) {
    ear = Number(rightEar.toFixed(3));
  }

  let yawRatio = 0;
  const jaw = typeof landmarks.getJawOutline === 'function' ? landmarks.getJawOutline() : null;
  const nose = typeof landmarks.getNose === 'function' ? landmarks.getNose() : null;
  if (Array.isArray(jaw) && jaw.length >= 16 && Array.isArray(nose) && nose.length >= 4) {
    const leftEdgeX = jaw[1].x;
    const rightEdgeX = jaw[15].x;
    const jawWidth = rightEdgeX - leftEdgeX;
    if (jawWidth > 12) {
      yawRatio = Number((((nose[3].x - leftEdgeX) / jawWidth) - 0.5).toFixed(4));
    }
  }

  return {
    ear,
    leftEar: leftEar !== null ? Number(leftEar.toFixed(3)) : null,
    rightEar: rightEar !== null ? Number(rightEar.toFixed(3)) : null,
    yawRatio,
  };
}

let patchCanvas = null;
function getPatchCanvas() {
  if (typeof document === 'undefined') return null;
  if (!patchCanvas) {
    patchCanvas = document.createElement('canvas');
    patchCanvas.width = 24;
    patchCanvas.height = 24;
  }
  return patchCanvas;
}

function meanCenterPoint(pts) {
  if (!Array.isArray(pts) || pts.length === 0) return null;
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / pts.length, y: sy / pts.length };
}

/**
 * Extract an eye-aligned 24x24 zero-mean grayscale patch to separate true
 * localized eyelid closure from shaking/tilting a flat 2D photograph.
 */
export function extractAlignedFacePatch(inputEl, landmarks) {
  try {
    if (!inputEl || !landmarks) return null;
    const srcW = inputEl.videoWidth || inputEl.width || 0;
    const srcH = inputEl.videoHeight || inputEl.height || 0;
    if (srcW === 0 || srcH === 0) return null;

    const lCenter = meanCenterPoint(landmarks.getLeftEye());
    const rCenter = meanCenterPoint(landmarks.getRightEye());
    if (!lCenter || !rCenter) return null;

    const eyeDist = Math.hypot(rCenter.x - lCenter.x, rCenter.y - lCenter.y);
    if (eyeDist < 12) return null;

    const canvas = getPatchCanvas();
    if (!canvas) return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const cx = (lCenter.x + rCenter.x) / 2;
    const cy = (lCenter.y + rCenter.y) / 2;
    const angle = Math.atan2(rCenter.y - lCenter.y, rCenter.x - lCenter.x);
    const scale = 10 / eyeDist;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 24, 24);
    ctx.translate(12, 7);
    ctx.rotate(-angle);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.drawImage(inputEl, 0, 0);
    ctx.restore();

    const rgba = ctx.getImageData(0, 0, 24, 24).data;
    const lum = new Float32Array(576);
    let sum = 0;
    for (let i = 0; i < 576; i += 1) {
      const idx = i * 4;
      const y = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      lum[i] = y;
      sum += y;
    }
    const mean = sum / 576;
    let varSum = 0;
    for (let i = 0; i < 576; i += 1) {
      const d = lum[i] - mean;
      varSum += d * d;
    }
    const std = Math.max(10, Math.sqrt(varSum / 576));
    for (let i = 0; i < 576; i += 1) {
      lum[i] = (lum[i] - mean) / std;
    }
    return lum;
  } catch {
    return null;
  }
}

function measurePatchZones(patchA, patchB) {
  if (!patchA || !patchB || patchA.length !== 576 || patchB.length !== 576) {
    return { eyeDiff: null, cheekDiff: null, fullDiff: null };
  }
  let eyeSum = 0;
  let eyeN = 0;
  let cheekSum = 0;
  let cheekN = 0;
  let fullSum = 0;

  for (let row = 0; row < 24; row += 1) {
    for (let col = 0; col < 24; col += 1) {
      const idx = row * 24 + col;
      const d = Math.abs(patchA[idx] - patchB[idx]);
      fullSum += d;
      if (row >= 4 && row <= 10 && col >= 3 && col <= 20) {
        eyeSum += d;
        eyeN += 1;
      } else if (row >= 13 && row <= 21 && col >= 5 && col <= 18) {
        cheekSum += d;
        cheekN += 1;
      }
    }
  }

  return {
    eyeDiff: eyeN ? eyeSum / eyeN : 0,
    cheekDiff: cheekN ? cheekSum / cheekN : 0,
    fullDiff: fullSum / 576,
  };
}

/**
 * Multi-layer anti-spoofing liveness guard:
 * Rejects static photos and tilted 2D screens by requiring BOTH clean open-eye baseline (>=3 frames)
 * AND either:
 *   1) A symmetric, localized genuine eye blink (verified against aligned eye/cheek pixels), OR
 *   2) Genuine 3D head yaw change (protruding nose parallax >= 0.11 + shading change).
 * Automatically resets on identity jump or prolonged static frames.
 */
export function createLivenessGuard() {
  let frameCount = 0;
  let openFrames = 0;
  let openBaseline = 0.29;
  let leftBaseline = 0.29;
  let rightBaseline = 0.29;
  let baselinePatch = null;
  let prevPatch = null;
  let prevDescriptor = null;

  let sawClosed = false;
  let sawClosedAt = 0;
  let blinkCount = 0;
  let livenessPassed = false;
  let livenessMethod = null;
  let spoofSuspected = false;
  let spoofReason = '';

  let minYaw = null;
  let maxYaw = null;
  const recentPatchDiffs = [];

  const reset = () => {
    frameCount = 0;
    openFrames = 0;
    openBaseline = 0.29;
    leftBaseline = 0.29;
    rightBaseline = 0.29;
    baselinePatch = null;
    prevPatch = null;
    prevDescriptor = null;
    sawClosed = false;
    sawClosedAt = 0;
    blinkCount = 0;
    livenessPassed = false;
    livenessMethod = null;
    spoofSuspected = false;
    spoofReason = '';
    minYaw = null;
    maxYaw = null;
    recentPatchDiffs.length = 0;
  };

  const update = (sample) => {
    // Support legacy numeric call createBlinkDetector().update(ear) cleanly
    const payload =
      typeof sample === 'number'
        ? { ear: sample, leftEar: sample, rightEar: sample, yawRatio: 0, descriptor: null, patch: null }
        : sample || {};

    const { ear, leftEar, rightEar, yawRatio = 0, descriptor = null, patch = null } = payload;
    if (typeof ear !== 'number' || !Number.isFinite(ear)) {
      return {
        blinkCompletedNow: false,
        blinkCount,
        eyeClosed: false,
        livenessPassed,
        livenessMethod,
        spoofSuspected,
        spoofReason,
        openFrames,
        yawSpan: 0,
      };
    }

    // Identity-swap guard: if face switches mid-check, discard prior liveness credit
    if (prevDescriptor && descriptor && euclideanDistance(prevDescriptor, descriptor) > 0.44) {
      reset();
    }
    if (descriptor) {
      prevDescriptor = descriptor;
    }

    frameCount += 1;
    const now = Date.now();
    const lEar = typeof leftEar === 'number' ? leftEar : ear;
    const rEar = typeof rightEar === 'number' ? rightEar : ear;
    const symmetricEyes = Math.abs(lEar - rEar) < 0.085;

    const frameZones = measurePatchZones(patch, prevPatch);
    if (frameZones.fullDiff !== null) {
      recentPatchDiffs.push(frameZones.fullDiff);
      if (recentPatchDiffs.length > 8) recentPatchDiffs.shift();
    }
    if (patch) {
      prevPatch = patch;
    }

    // Build steady open-eye baseline across at least 3 clean frontal frames before arming
    if (!sawClosed && ear >= 0.22 && symmetricEyes && Math.abs(yawRatio) < 0.14) {
      openFrames += 1;
      if (openFrames === 1) {
        openBaseline = ear;
        leftBaseline = lEar;
        rightBaseline = rEar;
        if (patch) baselinePatch = new Float32Array(patch);
      } else {
        openBaseline = openBaseline * 0.78 + ear * 0.22;
        leftBaseline = leftBaseline * 0.78 + lEar * 0.22;
        rightBaseline = rightBaseline * 0.78 + rEar * 0.22;
        if (patch && baselinePatch && openFrames <= 4) {
          for (let i = 0; i < 576; i += 1) {
            baselinePatch[i] = baselinePatch[i] * 0.65 + patch[i] * 0.35;
          }
        }
      }
    }

    if (openFrames >= 2 && Math.abs(yawRatio) < 0.35) {
      if (minYaw === null || yawRatio < minYaw) minYaw = yawRatio;
      if (maxYaw === null || yawRatio > maxYaw) maxYaw = yawRatio;
    }

    const baseZones = measurePatchZones(patch, baselinePatch);
    const dynamicCloseThreshold = Math.max(BLINK_EAR_CLOSE_THRESHOLD, openBaseline * 0.77);
    const dynamicOpenThreshold = Math.max(BLINK_EAR_OPEN_THRESHOLD, openBaseline * 0.88);

    let blinkCompletedNow = false;
    if (openFrames >= 3) {
      const bothClosed =
        ear < dynamicCloseThreshold &&
        lEar < Math.max(0.24, leftBaseline * 0.85) &&
        rEar < Math.max(0.24, rightBaseline * 0.85) &&
        symmetricEyes;

      if (bothClosed && !sawClosed) {
        // Require eye-band pixels to change meaningfully MORE than global cheek distortion
        if (baseZones.cheekDiff !== null && baseZones.cheekDiff >= 0.62) {
          spoofSuspected = true;
          spoofReason = 'Sudden occlusion or card movement detected — hold steady and blink cleanly.';
        } else if (
          baseZones.eyeDiff === null ||
          baseZones.eyeDiff >= Math.max(0.13, (baseZones.cheekDiff || 0) * 0.95)
        ) {
          sawClosed = true;
          sawClosedAt = now;
        }
      } else if (sawClosed && now - sawClosedAt > 2500) {
        sawClosed = false;
      } else if (sawClosed && ear >= dynamicOpenThreshold && symmetricEyes) {
        sawClosed = false;
        blinkCount += 1;
        blinkCompletedNow = true;
        livenessPassed = true;
        livenessMethod = 'Live Blink';
        spoofSuspected = false;
        spoofReason = '';
      }
    }

    // Alternative genuine 3D head-turn liveness (especially helpful with reflective glasses)
    const yawSpan = minYaw !== null && maxYaw !== null ? Number((maxYaw - minYaw).toFixed(3)) : 0;
    if (
      !livenessPassed &&
      openFrames >= 3 &&
      frameCount >= 6 &&
      yawSpan >= YAW_SPAN_LIVENESS_THRESHOLD &&
      (baseZones.fullDiff === null || baseZones.fullDiff >= 0.14)
    ) {
      livenessPassed = true;
      livenessMethod = '3D Head Turn';
      spoofSuspected = false;
      spoofReason = '';
    }

    if (!livenessPassed && frameCount >= 11) {
      const avgFrameDiff =
        recentPatchDiffs.length > 0
          ? recentPatchDiffs.reduce((a, b) => a + b, 0) / recentPatchDiffs.length
          : null;
      spoofSuspected = true;
      spoofReason =
        avgFrameDiff !== null && avgFrameDiff < 0.16
          ? 'Static photo or screen detected — a live blink or head turn is required.'
          : 'Liveness not verified yet — look naturally at camera and blink once or turn head slightly.';
    }

    return {
      blinkCompletedNow,
      blinkCount,
      eyeClosed: sawClosed,
      livenessPassed,
      livenessMethod,
      spoofSuspected,
      spoofReason,
      openFrames,
      yawSpan,
    };
  };

  return {
    update,
    reset,
    getCount: () => blinkCount,
  };
}

/**
 * Backward-compatible alias backed by the anti-spoofing liveness guard.
 */
export function createBlinkDetector() {
  return createLivenessGuard();
}

function normalizeDescriptor(vec) {
  if (!Array.isArray(vec) || vec.length !== 128) return vec;
  const norm = Math.hypot(...vec) || 1;
  if (Math.abs(norm - 1) < 0.0005) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/**
 * Lightweight face + 68-landmark detection (~9 fps) for fast liveness checks.
 */
export async function detectFaceLandmarksOnly(inputEl) {
  if (
    inputEl &&
    typeof inputEl.videoWidth === 'number' &&
    (inputEl.readyState < 2 || inputEl.videoWidth === 0 || inputEl.videoHeight === 0)
  ) {
    return null;
  }
  const faceapi = await loadModels();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 });
  const det = await faceapi.detectSingleFace(inputEl, options).withFaceLandmarks(true);
  if (!det) return null;
  const metrics = computeEyeMetrics(det.landmarks);
  return {
    box: det.detection.box,
    score: det.detection.score,
    ...metrics,
    patch: extractAlignedFacePatch(inputEl, det.landmarks),
  };
}

/**
 * Detect all faces, compute landmarks/EAR/yaw/aligned patch, and extract 128-D descriptors.
 */
export async function detectFaces(inputEl) {
  if (
    inputEl &&
    typeof inputEl.videoWidth === 'number' &&
    (inputEl.readyState < 2 || inputEl.videoWidth === 0 || inputEl.videoHeight === 0)
  ) {
    return [];
  }
  const faceapi = await loadModels();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 });
  const detections = await faceapi
    .detectAllFaces(inputEl, options)
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  return detections.map((det) => {
    const metrics = computeEyeMetrics(det.landmarks);
    return {
      box: det.detection.box,
      score: det.detection.score,
      landmarks: det.landmarks,
      ...metrics,
      patch: extractAlignedFacePatch(inputEl, det.landmarks),
      descriptor: normalizeDescriptor(Array.from(det.descriptor)),
    };
  });
}

/**
 * Extract single face detection + liveness metrics + 128-D descriptor.
 */
export async function getDescriptor(inputEl) {
  if (
    inputEl &&
    typeof inputEl.videoWidth === 'number' &&
    (inputEl.readyState < 2 || inputEl.videoWidth === 0 || inputEl.videoHeight === 0)
  ) {
    return null;
  }
  const faceapi = await loadModels();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 });
  const det = await faceapi
    .detectSingleFace(inputEl, options)
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!det) return null;
  const metrics = computeEyeMetrics(det.landmarks);
  return {
    box: det.detection.box,
    score: det.detection.score,
    landmarks: det.landmarks,
    ...metrics,
    patch: extractAlignedFacePatch(inputEl, det.landmarks),
    descriptor: normalizeDescriptor(Array.from(det.descriptor)),
  };
}

export function averageDescriptors(descriptors) {
  if (!Array.isArray(descriptors) || descriptors.length === 0) return null;
  const len = descriptors[0].length;
  const sum = new Array(len).fill(0);
  for (const vec of descriptors) {
    for (let i = 0; i < len; i += 1) {
      sum[i] += Number(vec[i]) || 0;
    }
  }
  const avg = sum.map((v) => v / descriptors.length);
  const norm = Math.hypot(...avg) || 1;
  return avg.map((v) => Number((v / norm).toFixed(6)));
}

export function euclideanDistance(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Match a 128-D descriptor against enrolled student records using Euclidean distance (default <= 0.5).
 */
export function matchFace(descriptor, enrolledFaces, threshold = DEFAULT_MATCH_THRESHOLD) {
  let bestMatch = null;
  let bestDistance = Infinity;

  for (const candidate of enrolledFaces) {
    if (!Array.isArray(candidate.descriptor) || candidate.descriptor.length !== 128) continue;
    const dist = euclideanDistance(descriptor, candidate.descriptor);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestMatch = candidate;
    }
  }

  if (!bestMatch || bestDistance > threshold) {
    return {
      bestMatch: null,
      distance: Number.isFinite(bestDistance) ? Number(bestDistance.toFixed(4)) : null,
      confidence: 0,
    };
  }

  const confidence = Math.max(0, Math.min(99.9, Number(((1 - bestDistance) * 100).toFixed(1))));
  return {
    bestMatch,
    distance: Number(bestDistance.toFixed(4)),
    confidence,
  };
}

// ── Mock / Offline Local Descriptor Store ("sms_face_v1") ────────────────────
export function getLocalFaceStore() {
  try {
    const raw = localStorage.getItem(FACE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalFace(studentId, descriptor, meta = {}) {
  const map = getLocalFaceStore();
  map[String(studentId)] = {
    student_id: Number(studentId),
    descriptor,
    sample_count: meta.sample_count || 5,
    updated_at: new Date().toISOString(),
  };
  localStorage.setItem(FACE_STORAGE_KEY, JSON.stringify(map));
  return map[String(studentId)];
}

export function deleteLocalFace(studentId) {
  const map = getLocalFaceStore();
  delete map[String(studentId)];
  localStorage.setItem(FACE_STORAGE_KEY, JSON.stringify(map));
}

// ── Audit / Activity Log ("sms_face_audit_v1") ───────────────────────────────
export function getFaceAuditLog() {
  try {
    const raw = localStorage.getItem(FACE_AUDIT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordFaceAuditEvent({ action, actor, studentId, details }) {
  try {
    const existing = getFaceAuditLog();
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      actor: actor || 'User',
      studentId: studentId || null,
      details,
      timestamp: new Date().toISOString(),
    };
    const next = [entry, ...existing].slice(0, 30);
    localStorage.setItem(FACE_AUDIT_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
