const crypto = require('crypto');
const express = require('express');
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/db');
const { authenticate, authorizeTeacher, authorizeStudent } = require('../middleware/auth');
const {
  getWindowIndex,
  getWindowEndsInMs,
  computeTokenAndCode,
  verifyTokenOrCode,
} = require('../qr/tokens');
const {
  parseCourseId,
  saveAttendanceBatch,
  ensureQrTables,
} = require('../services/attendanceService');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();

const SESSION_DURATION_MS = 15 * 60 * 1000;
const GENERIC_CHECKIN_ERROR = 'This code has expired, scan the latest one.';

// Sliding-window rate limiters (60s window)
const checkinRateMap = new Map();
const tokenRateMap = new Map();

function enforceRateLimit(store, key, maxPerMinute, message) {
  return (req, res, next) => {
    const now = Date.now();
    const fullKey = `${key}:${req.user.role}:${req.user.id}`;
    const timestamps = (store.get(fullKey) || []).filter((t) => now - t < 60000);
    if (timestamps.length >= maxPerMinute) {
      store.set(fullKey, timestamps);
      return res.status(429).json({ message });
    }
    timestamps.push(now);
    store.set(fullKey, timestamps);
    return next();
  };
}

const checkinLimiter = enforceRateLimit(
  checkinRateMap,
  'qr_checkin',
  10,
  'Too many check-in attempts. Please wait a minute and try again.'
);

const tokenLimiter = enforceRateLimit(
  tokenRateMap,
  'qr_token',
  60,
  'Too many token refresh requests. Please slow down.'
);

function handleValidationErrors(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ message: errors.array()[0].msg || 'Invalid request input' });
    return true;
  }
  return false;
}

function toYmdDate(value) {
  if (!value) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

async function fetchQrEnrolledStudents(session, columns = 'id, name, roll_no') {
  if (Number(session.semester) === 0) {
    const [rows] = await pool.query(
      `SELECT ${columns} FROM students WHERE department = ? ORDER BY semester ASC, roll_no ASC`,
      [session.department]
    );
    return rows;
  }
  const [rows] = await pool.query(
    `SELECT ${columns} FROM students WHERE department = ? AND semester = ? ORDER BY roll_no ASC`,
    [session.department, session.semester]
  );
  return rows;
}

async function getOwnedSessionOrFail(sessionId, facultyId, res) {
  const [rows] = await pool.query('SELECT * FROM attendance_sessions WHERE id = ?', [sessionId]);
  if (!rows.length) {
    res.status(404).json({ message: 'Attendance session not found' });
    return null;
  }
  const session = rows[0];
  if (Number(session.faculty_id) !== Number(facultyId)) {
    res.status(403).json({ message: 'Access denied. You do not own this attendance session.' });
    return null;
  }
  return session;
}

// POST /api/attendance/qr/sessions — Create or reuse open session for a faculty course & today's date
router.post(
  '/sessions',
  authenticate,
  authorizeTeacher,
  [body('courseId').isString().trim().notEmpty().withMessage('courseId is required')],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const parsed = parseCourseId(req.body.courseId);
      if (!parsed) {
        return res.status(400).json({ message: 'Invalid courseId (expected format like CST-SEM1 or CST-ALL)' });
      }
      if (req.user.department && parsed.department !== req.user.department) {
        return res.status(403).json({ message: 'Access denied. Course belongs to another department.' });
      }

      const now = new Date();
      const today = toYmdDate(now);

      const [existingRows] = await pool.query(
        'SELECT id, course_id, department, semester, faculty_id, date, status, started_at, expires_at FROM attendance_sessions WHERE course_id = ? AND date = ? AND status = ? ORDER BY id DESC',
        [parsed.courseId, today, 'open']
      );

      for (const existing of existingRows) {
        if (Number(existing.faculty_id) !== Number(req.user.id)) continue;
        if (new Date(existing.expires_at).getTime() > now.getTime()) {
          return res.json({
            sessionId: existing.id,
            courseId: existing.course_id,
            courseName: parsed.courseName,
            date: toYmdDate(existing.date),
            expiresAt: existing.expires_at,
            reused: true,
          });
        }
        await pool.query('UPDATE attendance_sessions SET status = ? WHERE id = ?', ['closed', existing.id]);
      }

      const secret = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);

      const [insertRes] = await pool.query(
        `INSERT INTO attendance_sessions (course_id, department, semester, faculty_id, date, secret, status, started_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
        [parsed.courseId, parsed.department, parsed.semester, req.user.id, today, secret, now, expiresAt]
      );

      const sessionId = insertRes.insertId;
      recordAuditEvent('qr.session.start', {
        facultyId: req.user.id,
        sessionId,
        courseId: parsed.courseId,
        date: today,
      });

      return res.status(201).json({
        sessionId,
        courseId: parsed.courseId,
        courseName: parsed.courseName,
        date: today,
        expiresAt,
        reused: false,
      });
    } catch (err) {
      console.error('QR start session error:', err.message);
      return res.status(500).json({ message: 'Could not start QR attendance session.' });
    }
  }
);

// GET /api/attendance/qr/sessions/:id/token — Rotating 20s token + live scanned/enrolled counts
router.get(
  '/sessions/:id/token',
  authenticate,
  authorizeTeacher,
  tokenLimiter,
  [param('id').isInt({ min: 1 }).withMessage('Valid session ID is required')],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const session = await getOwnedSessionOrFail(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

      const serverTimeMs = Date.now();
      if (session.status !== 'open') {
        return res.status(400).json({ message: 'Session is not open.', status: session.status });
      }
      if (new Date(session.expires_at).getTime() <= serverTimeMs) {
        await pool.query('UPDATE attendance_sessions SET status = ? WHERE id = ?', ['closed', session.id]);
        return res.status(410).json({ message: 'QR session has expired. Start a new session.', expired: true });
      }

      const windowIndex = getWindowIndex(serverTimeMs);
      const { token, code } = computeTokenAndCode(session.secret, session.id, windowIndex);
      const windowEndsInMs = getWindowEndsInMs(serverTimeMs);

      const enrolledList = await fetchQrEnrolledStudents(session, 'id');
      const [[scannedRow]] = await pool.query(
        'SELECT COUNT(*) as scannedCount FROM attendance_checkins WHERE session_id = ?',
        [session.id]
      );

      return res.json({
        sessionId: session.id,
        token,
        code,
        windowEndsInMs,
        scannedCount: Number(scannedRow?.scannedCount || 0),
        enrolledCount: enrolledList.length,
        expiresAt: session.expires_at,
      });
    } catch (err) {
      console.error('QR token fetch error:', err.message);
      return res.status(500).json({ message: 'Could not fetch rotating QR token.' });
    }
  }
);

// GET /api/attendance/qr/sessions/:id/checkins — Live student check-in roster (faculty owner)
router.get(
  '/sessions/:id/checkins',
  authenticate,
  authorizeTeacher,
  [param('id').isInt({ min: 1 }).withMessage('Valid session ID is required')],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const session = await getOwnedSessionOrFail(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

      const students = await fetchQrEnrolledStudents(session, 'id, name, roll_no');
      const [checkinRows] = await pool.query(
        'SELECT student_id, checked_at, method FROM attendance_checkins WHERE session_id = ?',
        [session.id]
      );

      const checkinByStudent = new Map(checkinRows.map((c) => [Number(c.student_id), c]));
      const checkins = students.map((st) => {
        const hit = checkinByStudent.get(Number(st.id));
        return {
          studentId: st.id,
          name: st.name,
          rollNo: st.roll_no,
          scanned: Boolean(hit),
          checkedAt: hit ? hit.checked_at : null,
          method: hit ? hit.method : null,
        };
      });

      return res.json({
        sessionId: session.id,
        courseId: session.course_id,
        courseName: Number(session.semester) === 0 ? `${session.department} (All Semesters)` : `${session.department} Semester ${session.semester}`,
        date: toYmdDate(session.date),
        status: session.status,
        expiresAt: session.expires_at,
        checkins,
      });
    } catch (err) {
      console.error('QR checkins list error:', err.message);
      return res.status(500).json({ message: 'Could not load session check-ins.' });
    }
  }
);

// POST /api/attendance/qr/checkin — Student checks in using QR token or 6-digit code
router.post(
  '/checkin',
  authenticate,
  authorizeStudent,
  checkinLimiter,
  [
    body('sessionId').optional().isInt({ min: 1 }).withMessage(GENERIC_CHECKIN_ERROR),
    body('courseId').optional().isString().trim().notEmpty().withMessage(GENERIC_CHECKIN_ERROR),
    body('token').optional().isString().trim().notEmpty().withMessage(GENERIC_CHECKIN_ERROR),
    body('code').optional().isString().trim().notEmpty().withMessage(GENERIC_CHECKIN_ERROR),
  ],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const { sessionId, courseId, token, code } = req.body;
      if ((!sessionId && !courseId) || (!token && !code)) {
        return res.status(400).json({ message: GENERIC_CHECKIN_ERROR });
      }

      const serverTimeMs = Date.now();
      let session = null;

      if (sessionId) {
        const [rows] = await pool.query('SELECT * FROM attendance_sessions WHERE id = ?', [parseInt(sessionId, 10)]);
        session = rows[0] || null;
      } else {
        const parsedCourse = parseCourseId(courseId);
        if (!parsedCourse) {
          return res.status(400).json({ message: GENERIC_CHECKIN_ERROR });
        }
        const [rows] = await pool.query(
          'SELECT * FROM attendance_sessions WHERE course_id = ? AND status = ? ORDER BY id DESC LIMIT 1',
          [parsedCourse.courseId, 'open']
        );
        session = rows[0] || null;
      }

      // 1) Session exists, is open, and is not expired
      if (!session || session.status !== 'open' || new Date(session.expires_at).getTime() <= serverTimeMs) {
        return res.status(400).json({ message: GENERIC_CHECKIN_ERROR });
      }

      // 2) Student id comes ONLY from JWT; verify enrollment in the session's course
      const [studentRows] = await pool.query(
        'SELECT id, department, semester FROM students WHERE id = ?',
        [req.user.id]
      );
      const student = studentRows[0];
      if (
        !student ||
        student.department !== session.department ||
        (Number(session.semester) !== 0 && Number(student.semester) !== Number(session.semester))
      ) {
        return res.status(400).json({ message: GENERIC_CHECKIN_ERROR });
      }

      // 3) Validate token or 6-digit code against current & previous 20s windows
      const verification = verifyTokenOrCode({
        secret: session.secret,
        sessionId: session.id,
        token,
        code,
        serverTimeMs,
      });
      if (!verification.valid) {
        return res.status(400).json({ message: GENERIC_CHECKIN_ERROR });
      }

      const courseName = Number(session.semester) === 0 ? `${session.department} (All Semesters)` : `${session.department} Semester ${session.semester}`;

      // 4) Idempotent check-in: return friendly "already marked" if already scanned
      const [existing] = await pool.query(
        'SELECT checked_at FROM attendance_checkins WHERE session_id = ? AND student_id = ?',
        [session.id, req.user.id]
      );
      if (existing.length > 0) {
        return res.json({
          alreadyMarked: true,
          message: 'Attendance already marked for this session.',
          courseName,
          checkedAt: existing[0].checked_at,
        });
      }

      const checkedAt = new Date(serverTimeMs);
      try {
        await pool.query(
          'INSERT INTO attendance_checkins (session_id, student_id, checked_at, method) VALUES (?, ?, ?, ?)',
          [session.id, req.user.id, checkedAt, verification.method]
        );
      } catch (insertErr) {
        if (insertErr.code === 'ER_DUP_ENTRY') {
          return res.json({
            alreadyMarked: true,
            message: 'Attendance already marked for this session.',
            courseName,
            checkedAt,
          });
        }
        throw insertErr;
      }

      recordAuditEvent('qr.checkin', {
        studentId: req.user.id,
        sessionId: session.id,
        method: verification.method,
      });

      return res.status(201).json({
        alreadyMarked: false,
        message: 'Attendance marked successfully.',
        courseName,
        checkedAt,
      });
    } catch (err) {
      console.error('QR checkin error:', err.message);
      return res.status(500).json({ message: 'Unable to complete check-in right now.' });
    }
  }
);

// POST /api/attendance/qr/sessions/:id/close — Close session (reject future scans)
router.post(
  '/sessions/:id/close',
  authenticate,
  authorizeTeacher,
  [param('id').isInt({ min: 1 }).withMessage('Valid session ID is required')],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const session = await getOwnedSessionOrFail(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

      if (session.status === 'finalized') {
        return res.status(400).json({ message: 'Session has already been finalized.' });
      }

      await pool.query('UPDATE attendance_sessions SET status = ? WHERE id = ?', ['closed', session.id]);
      return res.json({ sessionId: session.id, status: 'closed' });
    } catch (err) {
      console.error('QR close error:', err.message);
      return res.status(500).json({ message: 'Could not close QR session.' });
    }
  }
);

// POST /api/attendance/qr/sessions/:id/finalize — Apply faculty overrides, save via shared attendance service, idempotent
router.post(
  '/sessions/:id/finalize',
  authenticate,
  authorizeTeacher,
  [
    param('id').isInt({ min: 1 }).withMessage('Valid session ID is required'),
    body('overrides').optional().isArray().withMessage('overrides must be an array'),
    body('overrides.*.studentId').optional().isInt({ min: 1 }).withMessage('Valid studentId in overrides is required'),
    body('overrides.*.present').optional().isBoolean().withMessage('present must be boolean in overrides'),
  ],
  async (req, res) => {
    try {
      if (handleValidationErrors(req, res)) return;
      await ensureQrTables();

      const session = await getOwnedSessionOrFail(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

      // Idempotent guard: return previous summary if already finalized
      if (session.status === 'finalized' && session.summary_json) {
        let cached = null;
        try {
          cached = JSON.parse(session.summary_json);
        } catch {
          cached = null;
        }
        if (cached) {
          return res.json({ ...cached, alreadyFinalized: true });
        }
      }

      const students = await fetchQrEnrolledStudents(session, 'id');
      const [checkinRows] = await pool.query(
        'SELECT student_id FROM attendance_checkins WHERE session_id = ?',
        [session.id]
      );

      const scannedSet = new Set(checkinRows.map((c) => Number(c.student_id)));
      const overridesList = Array.isArray(req.body.overrides) ? req.body.overrides : [];
      const overrideMap = new Map();
      for (const item of overridesList) {
        if (item && Number.isInteger(Number(item.studentId))) {
          overrideMap.set(Number(item.studentId), Boolean(item.present));
        }
      }

      let manualOverrides = 0;
      const attendanceData = students.map((st) => {
        const sid = Number(st.id);
        const wasScanned = scannedSet.has(sid);
        let isPresent = wasScanned;
        if (overrideMap.has(sid)) {
          const overrideVal = overrideMap.get(sid);
          if (overrideVal !== wasScanned) {
            manualOverrides += 1;
          }
          isPresent = overrideVal;
        }
        return {
          student_id: sid,
          status: isPresent ? 'Present' : 'Absent',
        };
      });

      const sessionDate = toYmdDate(session.date);
      if (attendanceData.length > 0) {
        await saveAttendanceBatch({
          date: sessionDate,
          attendanceData,
          teacherDepartment: req.user.department || '',
        });
      }

      const presentCount = attendanceData.filter((r) => r.status === 'Present').length;
      const absentCount = attendanceData.length - presentCount;
      const finalizedAt = new Date();

      const summary = {
        sessionId: session.id,
        courseId: session.course_id,
        courseName: Number(session.semester) === 0 ? `${session.department} (All Semesters)` : `${session.department} Semester ${session.semester}`,
        date: sessionDate,
        totalStudents: attendanceData.length,
        presentCount,
        absentCount,
        scannedCount: scannedSet.size,
        manualOverrides,
        status: 'finalized',
        finalizedAt,
      };

      await pool.query(
        'UPDATE attendance_sessions SET status = ?, finalized_at = ?, summary_json = ? WHERE id = ?',
        ['finalized', finalizedAt, JSON.stringify(summary), session.id]
      );

      recordAuditEvent('qr.session.finalize', {
        facultyId: req.user.id,
        sessionId: session.id,
        presentCount,
        absentCount,
        totalStudents: attendanceData.length,
        manualOverrides,
      });

      return res.json({ ...summary, alreadyFinalized: false });
    } catch (err) {
      console.error('QR finalize error:', err.message);
      const status = err.status || 500;
      return res.status(status).json({ message: status >= 500 ? 'Could not finalize attendance session.' : err.message });
    }
  }
);

router._resetQrRateLimits = () => {
  checkinRateMap.clear();
  tokenRateMap.clear();
};

module.exports = router;
