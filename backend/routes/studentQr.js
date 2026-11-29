const express = require('express');
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/db');
const { authenticate, authorizeTeacher, authorizeStudent } = require('../middleware/auth');
const {
  isQrSigningConfigured,
  buildStaticPayload,
  buildLivePayload,
  parseAndVerify,
} = require('../qr/payload');
const {
  parseCourseId,
  saveAttendanceBatch,
  ensureStudentQrTables,
} = require('../services/attendanceService');
const { recordAuditEvent } = require('../services/auditService');

// Separate per-user sliding-window rate limiters
const liveQrRateMap = new Map(); // max 30/min per user
const scanRateMap = new Map(); // max 120/min per user

function makeLimiter(store, keyPrefix, maxPerMin, msg) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${keyPrefix}:${req.user.role}:${req.user.id}`;
    const stamps = (store.get(key) || []).filter((t) => now - t < 60000);
    if (stamps.length >= maxPerMin) {
      store.set(key, stamps);
      return res.status(429).json({ message: msg });
    }
    stamps.push(now);
    store.set(key, stamps);
    return next();
  };
}

const liveQrLimiter = makeLimiter(liveQrRateMap, 'live_qr', 30, 'Too many live QR refresh requests. Slow down.');
const scanLimiter = makeLimiter(scanRateMap, 'scan_qr', 120, 'Scanning too fast. Please pause briefly.');

function requireQrConfigured(req, res, next) {
  if (!isQrSigningConfigured()) {
    return res.status(503).json({
      message: 'QR attendance is unavailable: QR_SIGNING_SECRET is missing or shorter than 32 characters.',
    });
  }
  return next();
}

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ message: errors.array()[0].msg || 'Invalid input' });
    return true;
  }
  return false;
}

function toYmdDate(val) {
  if (!val) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function getOwnedScanSession(sessionId, facultyId, res) {
  const [rows] = await pool.query('SELECT * FROM scan_sessions WHERE id = ?', [sessionId]);
  if (!rows.length) {
    res.status(404).json({ message: 'Scan session not found' });
    return null;
  }
  const session = rows[0];
  if (Number(session.faculty_id) !== Number(facultyId)) {
    res.status(403).json({ message: 'Access denied. You do not own this scan session.' });
    return null;
  }
  return session;
}

// ─── 1. STUDENT QR ROUTES (/api/student/qr/*) ─────────────────────────────────
const studentQrRouter = express.Router();
studentQrRouter.use(requireQrConfigured, authenticate, authorizeStudent);

// GET /api/student/qr/live — Short-lived 30s signed payload using JWT student id only
studentQrRouter.get('/live', liveQrLimiter, async (req, res) => {
  try {
    await ensureStudentQrTables();
    const { payload, validForMs } = buildLivePayload(req.user.id);
    return res.json({ payload, validForMs });
  } catch (err) {
    console.error('Live student QR error:', err.message);
    return res.status(500).json({ message: 'Unable to generate live QR code.' });
  }
});

// GET /api/student/qr/static — Printable ID-card QR + identity details
studentQrRouter.get('/static', async (req, res) => {
  try {
    await ensureStudentQrTables();
    const [rows] = await pool.query(
      'SELECT id, name, roll_no, registration_no, qr_version FROM students WHERE id = ?',
      [req.user.id]
    );
    if (!rows.length) {
      return res.status(404).json({ message: 'Student profile not found' });
    }
    const st = rows[0];
    const qrVersion = Number(st.qr_version ?? 1) || 1;
    const payload = buildStaticPayload(st.id, qrVersion);
    return res.json({
      payload,
      name: st.name,
      rollNo: st.roll_no,
      regNo: st.registration_no,
    });
  } catch (err) {
    console.error('Static student QR error:', err.message);
    return res.status(500).json({ message: 'Unable to generate ID-card QR code.' });
  }
});

// ─── 2. ADMIN / TEACHER QR ROUTES (/api/admin/students/:id/qr*) ───────────────
const adminQrRouter = express.Router();
adminQrRouter.use(requireQrConfigured, authenticate);

// GET /api/admin/students/:id/qr — Fetch signed ID-card QR for printing or testing
adminQrRouter.get(
  '/students/:id/qr',
  [param('id').isInt({ min: 1 }).withMessage('Valid student id is required')],
  async (req, res) => {
    try {
      if (req.user.role !== 'admin' && req.user.role !== 'teacher') {
        return res.status(403).json({ message: 'Access denied. Admin or faculty privileges required.' });
      }
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const studentId = parseInt(req.params.id, 10);
      const [rows] = await pool.query(
        'SELECT id, name, roll_no, registration_no, department, semester, qr_version FROM students WHERE id = ?',
        [studentId]
      );
      if (!rows.length) {
        return res.status(404).json({ message: 'Student not found' });
      }
      const st = rows[0];
      if (req.user.role === 'teacher' && req.user.department && st.department !== req.user.department) {
        return res.status(403).json({ message: 'Access denied. Student belongs to another department.' });
      }

      const payload = buildStaticPayload(st.id, Number(st.qr_version ?? 1) || 1);
      return res.json({
        payload,
        studentId: st.id,
        name: st.name,
        rollNo: st.roll_no,
        regNo: st.registration_no,
        department: st.department,
        semester: st.semester,
      });
    } catch (err) {
      console.error('Admin fetch student QR error:', err.message);
      return res.status(500).json({ message: 'Failed to load student QR.' });
    }
  }
);

adminQrRouter.post(
  '/students/:id/qr/reissue',
  [param('id').isInt({ min: 1 }).withMessage('Valid student id is required')],
  async (req, res) => {
    try {
      if (req.user.role !== 'admin' && req.user.role !== 'teacher') {
        return res.status(403).json({ message: 'Access denied. Admin or faculty privileges required.' });
      }
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const studentId = parseInt(req.params.id, 10);
      const [rows] = await pool.query(
        'SELECT id, name, roll_no, department, qr_version FROM students WHERE id = ?',
        [studentId]
      );
      if (!rows.length) {
        return res.status(404).json({ message: 'Student not found' });
      }
      const st = rows[0];
      if (req.user.role === 'teacher' && req.user.department && st.department !== req.user.department) {
        return res.status(403).json({ message: 'Access denied. Student belongs to another department.' });
      }

      const nextVersion = (Number(st.qr_version ?? 1) || 1) + 1;
      await pool.query('UPDATE students SET qr_version = ? WHERE id = ?', [nextVersion, studentId]);

      recordAuditEvent('qr.reissue', {
        actorId: req.user.id,
        actorRole: req.user.role,
        studentId,
        qrVersion: nextVersion,
      });

      return res.json({
        studentId,
        qrVersion: nextVersion,
        message: `Static QR reissued for ${st.name} (${st.roll_no}). Older printed QRs are now invalid.`,
      });
    } catch (err) {
      console.error('QR reissue error:', err.message);
      return res.status(500).json({ message: 'Failed to reissue student QR.' });
    }
  }
);

// ─── 3. FACULTY SCAN-SESSION ROUTES (/api/attendance/scan-sessions/*) ────────
const scanSessionsRouter = express.Router();
scanSessionsRouter.use(requireQrConfigured, authenticate, authorizeTeacher);

// POST /api/attendance/scan-sessions — Start or reuse open session for course & today
scanSessionsRouter.post(
  '/',
  [
    body('courseId').isString().trim().notEmpty().withMessage('courseId is required'),
    body('allowStatic').optional().isBoolean().withMessage('allowStatic must be boolean'),
  ],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const parsed = parseCourseId(req.body.courseId);
      if (!parsed) {
        return res.status(400).json({ message: 'Invalid courseId (expected e.g. CST-SEM4)' });
      }
      if (req.user.department && parsed.department !== req.user.department) {
        return res.status(403).json({ message: 'Access denied. Course belongs to another department.' });
      }

      const today = toYmdDate(new Date());
      const allowStatic = req.body.allowStatic === undefined ? true : Boolean(req.body.allowStatic);

      const [existing] = await pool.query(
        'SELECT * FROM scan_sessions WHERE course_id = ? AND faculty_id = ? AND date = ? AND status = ? ORDER BY id DESC LIMIT 1',
        [parsed.courseId, req.user.id, today, 'open']
      );

      if (existing.length > 0) {
        const sess = existing[0];
        return res.json({
          sessionId: sess.id,
          courseId: sess.course_id,
          courseName: parsed.courseName,
          date: toYmdDate(sess.date),
          status: sess.status,
          allowStatic: Boolean(sess.allow_static),
          startedAt: sess.started_at,
          reused: true,
        });
      }

      const startedAt = new Date();
      const [ins] = await pool.query(
        `INSERT INTO scan_sessions (course_id, department, semester, faculty_id, date, status, allow_static, started_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`,
        [parsed.courseId, parsed.department, parsed.semester, req.user.id, today, allowStatic ? 1 : 0, startedAt]
      );

      return res.status(201).json({
        sessionId: ins.insertId,
        courseId: parsed.courseId,
        courseName: parsed.courseName,
        date: today,
        status: 'open',
        allowStatic,
        startedAt,
        reused: false,
      });
    } catch (err) {
      console.error('Create scan-session error:', err.message);
      return res.status(500).json({ message: 'Unable to start scan session.' });
    }
  }
);

function isStudentEnrolledInSession(student, session) {
  if (!student || !session) return false;
  if (student.department !== session.department) return false;
  if (Number(session.semester) === 0) return true;
  return Number(student.semester) === Number(session.semester);
}

async function fetchSessionEnrolledStudents(session, columns = 'id, name, roll_no') {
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

function extractCollegeIdIdentifier(rawPayload) {
  const str = String(rawPayload || '').trim();
  if (!str || str.length > 180) return null;
  if (str.startsWith('{')) {
    try {
      const obj = JSON.parse(str);
      const val = obj?.rollNo || obj?.roll_no || obj?.registration_no || obj?.regNo;
      if (typeof val === 'string' && val.trim().length >= 2 && val.trim().length <= 50) {
        return val.trim();
      }
    } catch {
      return null;
    }
    return null;
  }
  // Ignore URLs or whitespace-heavy prose
  if (/^https?:\/\//i.test(str) || /\s/.test(str) || str.length > 48) {
    return null;
  }
  return str;
}

// POST /api/attendance/scan-sessions/:id/scan — Verify student QR payload & record scan
scanSessionsRouter.post(
  '/:id/scan',
  scanLimiter,
  [
    param('id').isInt({ min: 1 }).withMessage('Valid session id is required'),
    body('payload').isString().notEmpty().withMessage('payload is required'),
    body('allowRollLookup').optional().isBoolean().withMessage('allowRollLookup must be boolean'),
    body('autoMark').optional().isBoolean().withMessage('autoMark must be boolean'),
  ],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const session = await getOwnedScanSession(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;
      if (session.status !== 'open') {
        return res.status(400).json({ message: 'Session is closed and no longer accepting scans.' });
      }

      const rawPayload = req.body.payload.trim();
      const allowRollLookup = Boolean(req.body.allowRollLookup);
      const autoMark = Boolean(req.body.autoMark);

      let student = null;
      let scanMode = 'live';

      const isSignedFormat = rawPayload.startsWith('SMS1.') || rawPayload.startsWith('SMS2.');
      if (isSignedFormat || !allowRollLookup) {
        const verified = parseAndVerify(rawPayload);
        if (!verified.ok) {
          return res.json({
            result: verified.reason === 'expired' ? 'expired' : 'invalid',
          });
        }
        scanMode = verified.mode;

        const [studentRows] = await pool.query(
          'SELECT id, name, roll_no, department, semester, qr_version FROM students WHERE id = ?',
          [verified.studentId]
        );
        if (!studentRows.length) {
          return res.json({ result: 'invalid' });
        }
        student = studentRows[0];

        if (verified.mode === 'static' && Number(verified.qrVersion) !== Number(student.qr_version ?? 1)) {
          return res.json({ result: 'invalid' });
        }
      } else {
        // Optional college ID / Roll No / Reg No QR lookup when allowRollLookup is enabled
        const identifier = extractCollegeIdIdentifier(rawPayload);
        if (!identifier) {
          return res.json({ result: 'invalid' });
        }
        const [studentRows] = await pool.query(
          'SELECT id, name, roll_no, registration_no, department, semester, qr_version FROM students WHERE LOWER(roll_no) = LOWER(?) OR LOWER(registration_no) = LOWER(?)',
          [identifier, identifier]
        );
        if (!studentRows.length) {
          return res.json({ result: 'invalid' });
        }
        student = studentRows[0];
        scanMode = 'static';
      }

      // Enrolment check
      if (!isStudentEnrolledInSession(student, session)) {
        return res.json({ result: 'not_enrolled' });
      }

      // Static allowed check
      if (scanMode === 'static' && !session.allow_static) {
        return res.json({ result: 'static_not_allowed' });
      }

      const [existing] = await pool.query(
        'SELECT id FROM scan_records WHERE session_id = ? AND student_id = ?',
        [session.id, student.id]
      );
      if (existing.length > 0) {
        return res.json({
          result: 'already_marked',
          student: { name: student.name, rollNo: student.roll_no },
        });
      }

      try {
        await pool.query(
          'INSERT INTO scan_records (session_id, student_id, scanned_at, mode) VALUES (?, ?, ?, ?)',
          [session.id, student.id, new Date(), scanMode]
        );
      } catch (insErr) {
        if (insErr.code === 'ER_DUP_ENTRY') {
          return res.json({
            result: 'already_marked',
            student: { name: student.name, rollNo: student.roll_no },
          });
        }
        throw insErr;
      }

      let autoSaved = false;
      if (autoMark) {
        await saveAttendanceBatch({
          date: toYmdDate(session.date),
          attendanceData: [{ student_id: student.id, status: 'Present' }],
          teacherDepartment: req.user.department || '',
        });
        autoSaved = true;
      }

      recordAuditEvent('qr.scan', {
        facultyId: req.user.id,
        sessionId: session.id,
        studentId: student.id,
        mode: scanMode,
        autoSaved,
      });

      return res.json({
        result: 'marked',
        autoSaved,
        student: { name: student.name, rollNo: student.roll_no },
      });
    } catch (err) {
      console.error('QR scan check error:', err.message);
      return res.status(500).json({ message: 'Scan verification failed.' });
    }
  }
);

// POST /api/attendance/scan-sessions/:id/manual — Manual fallback add by roll number
scanSessionsRouter.post(
  '/:id/manual',
  [
    param('id').isInt({ min: 1 }).withMessage('Valid session id is required'),
    body('rollNo').isString().trim().notEmpty().withMessage('rollNo is required'),
    body('autoMark').optional().isBoolean(),
  ],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const session = await getOwnedScanSession(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;
      if (session.status !== 'open') {
        return res.status(400).json({ message: 'Session is closed.' });
      }

      const cleanRoll = req.body.rollNo.trim();
      const [studentRows] = await pool.query(
        'SELECT id, name, roll_no, department, semester FROM students WHERE LOWER(roll_no) = LOWER(?)',
        [cleanRoll]
      );
      const student = studentRows[0];
      if (!isStudentEnrolledInSession(student, session)) {
        return res.status(404).json({ message: `No student with roll number "${cleanRoll}" is enrolled in ${session.course_id}.` });
      }

      const [existing] = await pool.query(
        'SELECT id FROM scan_records WHERE session_id = ? AND student_id = ?',
        [session.id, student.id]
      );
      if (existing.length > 0) {
        return res.json({
          result: 'already_marked',
          student: { studentId: student.id, name: student.name, rollNo: student.roll_no },
        });
      }

      await pool.query(
        'INSERT INTO scan_records (session_id, student_id, scanned_at, mode) VALUES (?, ?, ?, ?)',
        [session.id, student.id, new Date(), 'static']
      );

      if (req.body.autoMark) {
        await saveAttendanceBatch({
          date: toYmdDate(session.date),
          attendanceData: [{ student_id: student.id, status: 'Present' }],
          teacherDepartment: req.user.department || '',
        });
      }

      recordAuditEvent('qr.scan', {
        facultyId: req.user.id,
        sessionId: session.id,
        studentId: student.id,
        mode: 'manual',
      });

      return res.json({
        result: 'marked',
        student: { studentId: student.id, name: student.name, rollNo: student.roll_no },
      });
    } catch (err) {
      console.error('Manual scan add error:', err.message);
      return res.status(500).json({ message: 'Could not add student manually.' });
    }
  }
);

// GET /api/attendance/scan-sessions/:id — Roster + live scanned status & counts
scanSessionsRouter.get(
  '/:id',
  [param('id').isInt({ min: 1 }).withMessage('Valid session id is required')],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const session = await getOwnedScanSession(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

      const enrolled = await fetchSessionEnrolledStudents(session, 'id, name, roll_no');
      const [records] = await pool.query(
        'SELECT student_id, scanned_at, mode FROM scan_records WHERE session_id = ?',
        [session.id]
      );

      const recByStudent = new Map(records.map((r) => [Number(r.student_id), r]));
      const students = enrolled.map((st) => {
        const hit = recByStudent.get(Number(st.id));
        return {
          studentId: st.id,
          name: st.name,
          rollNo: st.roll_no,
          scanned: Boolean(hit),
          scannedAt: hit ? hit.scanned_at : null,
          mode: hit ? hit.mode : null,
        };
      });

      const scannedCount = students.filter((s) => s.scanned).length;
      return res.json({
        sessionId: session.id,
        courseId: session.course_id,
        courseName: Number(session.semester) === 0 ? `${session.department} (All Semesters)` : `${session.department} Semester ${session.semester}`,
        date: toYmdDate(session.date),
        status: session.status,
        allowStatic: Boolean(session.allow_static),
        startedAt: session.started_at,
        finalizedAt: session.finalized_at,
        scannedCount,
        enrolledCount: students.length,
        students,
      });
    } catch (err) {
      console.error('Get scan-session error:', err.message);
      return res.status(500).json({ message: 'Could not fetch scan session.' });
    }
  }
);

// POST /api/attendance/scan-sessions/:id/close — Close session before review
scanSessionsRouter.post(
  '/:id/close',
  [param('id').isInt({ min: 1 }).withMessage('Valid session id is required')],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const session = await getOwnedScanSession(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;
      if (session.status === 'finalized') {
        return res.status(400).json({ message: 'Session is already finalized.' });
      }

      await pool.query('UPDATE scan_sessions SET status = ? WHERE id = ?', ['closed', session.id]);
      return res.json({ sessionId: session.id, status: 'closed' });
    } catch (err) {
      console.error('Close scan-session error:', err.message);
      return res.status(500).json({ message: 'Could not close scan session.' });
    }
  }
);

// POST /api/attendance/scan-sessions/:id/finalize — Apply overrides & save via shared attendanceService
scanSessionsRouter.post(
  '/:id/finalize',
  [
    param('id').isInt({ min: 1 }).withMessage('Valid session id is required'),
    body('overrides').optional().isArray().withMessage('overrides must be an array'),
    body('overrides.*.studentId').optional().isInt({ min: 1 }).withMessage('Valid studentId in overrides is required'),
    body('overrides.*.present').optional().isBoolean().withMessage('present must be boolean in overrides'),
  ],
  async (req, res) => {
    try {
      if (handleValidation(req, res)) return;
      await ensureStudentQrTables();

      const session = await getOwnedScanSession(parseInt(req.params.id, 10), req.user.id, res);
      if (!session) return;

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

      const enrolled = await fetchSessionEnrolledStudents(session, 'id');
      const [records] = await pool.query(
        'SELECT student_id FROM scan_records WHERE session_id = ?',
        [session.id]
      );

      const scannedSet = new Set(records.map((r) => Number(r.student_id)));
      const overrideMap = new Map();
      const overridesList = Array.isArray(req.body.overrides) ? req.body.overrides : [];
      for (const item of overridesList) {
        if (item && Number.isInteger(Number(item.studentId))) {
          overrideMap.set(Number(item.studentId), Boolean(item.present));
        }
      }

      let manualOverrides = 0;
      const attendanceData = enrolled.map((st) => {
        const sid = Number(st.id);
        const wasScanned = scannedSet.has(sid);
        let isPresent = wasScanned;
        if (overrideMap.has(sid)) {
          const val = overrideMap.get(sid);
          if (val !== wasScanned) {
            manualOverrides += 1;
          }
          isPresent = val;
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
        'UPDATE scan_sessions SET status = ?, finalized_at = ?, summary_json = ? WHERE id = ?',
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
      console.error('Finalize scan-session error:', err.message);
      const status = err.status || 500;
      return res.status(status).json({ message: status >= 500 ? 'Could not finalize attendance.' : err.message });
    }
  }
);

function _resetStudentQrRateLimits() {
  liveQrRateMap.clear();
  scanRateMap.clear();
}

module.exports = {
  studentQrRouter,
  adminQrRouter,
  scanSessionsRouter,
  _resetStudentQrRateLimits,
};
