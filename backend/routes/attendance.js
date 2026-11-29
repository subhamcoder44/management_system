const express = require('express');
const pool = require('../config/db');
const { authenticate, authorizeTeacher, authorizeStudent } = require('../middleware/auth');
const { saveAttendanceBatch } = require('../services/attendanceService');
const qrAttendanceRoutes = require('./qrAttendance');
const { scanSessionsRouter } = require('./studentQr');

const router = express.Router();
router.use('/qr', qrAttendanceRoutes);
router.use('/scan-sessions', scanSessionsRouter);

let facesTableInitialized = false;
async function ensureFacesTable() {
  if (facesTableInitialized) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_faces (
      student_id   INT PRIMARY KEY,
      descriptor   LONGTEXT NOT NULL,
      sample_count INT DEFAULT 1,
      updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    )
  `);
  facesTableInitialized = true;
}

function isValidDescriptor(descriptor) {
  return (
    Array.isArray(descriptor) &&
    descriptor.length === 128 &&
    descriptor.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

// GET /api/attendance/students — Fetch students for marking attendance (Teacher only)
router.get('/students', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const department = req.user.department || req.query.department;
    const { semester } = req.query;
    if (!department) {
      return res.status(400).json({ message: 'department is required' });
    }
    if (req.user.department && req.query.department && req.query.department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. You can only view students from your own department.' });
    }

    if (!semester || String(semester).toUpperCase() === 'ALL') {
      const [rows] = await pool.query(
        'SELECT id, name, roll_no, semester FROM students WHERE department = ? ORDER BY semester ASC, roll_no ASC',
        [department]
      );
      return res.json(rows);
    }

    const semNum = parseInt(semester, 10);
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      return res.status(400).json({ message: 'Invalid semester' });
    }

    const [rows] = await pool.query(
      'SELECT id, name, roll_no FROM students WHERE department = ? AND semester = ? ORDER BY roll_no ASC',
      [department, semNum]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching students' });
  }
});

// GET /api/attendance/faces — List students & enrolled face profiles in teacher's scope
router.get('/faces', authenticate, authorizeTeacher, async (req, res) => {
  try {
    await ensureFacesTable();
    const department = req.user.department || req.query.department || '';
    if (req.user.department && req.query.department && req.query.department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. You can only view students from your own department.' });
    }

    const where = [];
    const params = [];
    if (department) {
      where.push('s.department = ?');
      params.push(department);
    }
    if (req.query.semester) {
      const semNum = parseInt(req.query.semester, 10);
      if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
        return res.status(400).json({ message: 'Invalid semester filter' });
      }
      where.push('s.semester = ?');
      params.push(semNum);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT s.id, s.name, s.roll_no, s.registration_no, s.department, s.semester, s.photo,
              f.descriptor, f.sample_count, f.updated_at as face_updated_at
       FROM students s
       LEFT JOIN student_faces f ON f.student_id = s.id
       ${whereSql}
       ORDER BY s.roll_no ASC`,
      params
    );

    const students = rows.map((r) => ({
      id: r.id,
      name: r.name,
      roll_no: r.roll_no,
      registration_no: r.registration_no,
      department: r.department,
      semester: r.semester,
      photo: r.photo,
      faceEnrolled: Boolean(r.descriptor),
      sampleCount: r.sample_count || 0,
      faceUpdatedAt: r.face_updated_at || null,
    }));

    const enrolledFaces = rows
      .filter((r) => Boolean(r.descriptor))
      .map((r) => {
        let parsed = null;
        try {
          parsed = JSON.parse(r.descriptor);
        } catch {
          parsed = null;
        }
        return parsed
          ? {
              student_id: r.id,
              name: r.name,
              roll_no: r.roll_no,
              registration_no: r.registration_no,
              department: r.department,
              semester: r.semester,
              photo: r.photo,
              descriptor: parsed,
            }
          : null;
      })
      .filter(Boolean);

    res.json({ students, enrolledFaces });
  } catch (err) {
    console.error('Face list error:', err);
    res.status(500).json({ message: 'Server error fetching face profiles' });
  }
});

// POST /api/attendance/faces/enroll — Save or update a student's 128-D face embedding
router.post('/faces/enroll', authenticate, authorizeTeacher, async (req, res) => {
  try {
    await ensureFacesTable();
    const studentId = parseInt(req.body.student_id, 10);
    const { descriptor, sample_count } = req.body;

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ message: 'Valid student_id is required' });
    }
    if (!isValidDescriptor(descriptor)) {
      return res.status(400).json({ message: 'Valid 128-dimension face descriptor array is required' });
    }

    const [students] = await pool.query('SELECT id, name, roll_no, department FROM students WHERE id = ?', [studentId]);
    if (!students.length) {
      return res.status(404).json({ message: 'Student not found' });
    }
    if (req.user.department && students[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Cannot enroll faces outside your department.' });
    }

    const count = Number.isInteger(Number(sample_count)) && Number(sample_count) > 0 ? Number(sample_count) : 1;
    await pool.query(
      `INSERT INTO student_faces (student_id, descriptor, sample_count)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE descriptor = VALUES(descriptor), sample_count = VALUES(sample_count)`,
      [studentId, JSON.stringify(descriptor), count]
    );

    res.status(201).json({
      message: `Face profile saved for ${students[0].name} (${students[0].roll_no})`,
      student_id: studentId,
    });
  } catch (err) {
    console.error('Face enroll error:', err);
    res.status(500).json({ message: 'Server error enrolling face profile' });
  }
});

// POST /api/attendance/faces/recognize — Match live descriptor against enrolled students & optionally mark Present
router.post('/faces/recognize', authenticate, authorizeTeacher, async (req, res) => {
  try {
    await ensureFacesTable();
    const { descriptor, semester, markPresent = true, threshold = 0.55 } = req.body;
    const date = req.body.date || new Date().toISOString().slice(0, 10);

    if (!isValidDescriptor(descriptor)) {
      return res.status(400).json({ message: 'Valid 128-dimension face descriptor array is required' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'Valid date (YYYY-MM-DD) is required' });
    }

    const department = req.user.department || req.body.department || '';
    if (req.user.department && req.body.department && req.body.department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Cannot recognize students outside your department.' });
    }

    const where = [];
    const params = [];
    if (department) {
      where.push('s.department = ?');
      params.push(department);
    }
    if (semester) {
      const semNum = parseInt(semester, 10);
      if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
        return res.status(400).json({ message: 'Invalid semester filter' });
      }
      where.push('s.semester = ?');
      params.push(semNum);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT s.id, s.name, s.roll_no, s.registration_no, s.department, s.semester, s.photo, f.descriptor
       FROM student_faces f
       JOIN students s ON s.id = f.student_id
       ${whereSql}`,
      params
    );

    if (!rows.length) {
      return res.json({
        matched: false,
        message: 'No enrolled student face profiles found in this scope. Please enroll at least one student face first.',
      });
    }

    let bestMatch = null;
    let bestDistance = Infinity;
    for (const row of rows) {
      let stored;
      try {
        stored = JSON.parse(row.descriptor);
      } catch {
        continue;
      }
      if (!isValidDescriptor(stored)) continue;
      const dist = euclideanDistance(descriptor, stored);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestMatch = row;
      }
    }

    const maxThreshold = Math.min(0.75, Math.max(0.35, Number(threshold) || 0.55));
    if (!bestMatch || bestDistance > maxThreshold) {
      return res.json({
        matched: false,
        distance: Number.isFinite(bestDistance) ? Number(bestDistance.toFixed(4)) : null,
        message: 'Face detected, but did not match any enrolled student closely enough.',
      });
    }

    const confidence = Math.max(0, Math.min(99.9, Number(((1 - bestDistance) * 100).toFixed(1))));
    let marked = false;
    let alreadyMarked = false;

    if (markPresent !== false) {
      const [existingAtt] = await pool.query(
        'SELECT status FROM attendance WHERE student_id = ? AND date = ?',
        [bestMatch.id, date]
      );
      alreadyMarked = existingAtt.length > 0 && existingAtt[0].status === 'Present';

      await pool.query(
        'INSERT INTO attendance (student_id, status, date) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = ?',
        [bestMatch.id, 'Present', date, 'Present']
      );
      marked = true;
    }

    return res.json({
      matched: true,
      marked,
      alreadyMarked,
      date,
      distance: Number(bestDistance.toFixed(4)),
      confidence,
      student: {
        id: bestMatch.id,
        name: bestMatch.name,
        roll_no: bestMatch.roll_no,
        registration_no: bestMatch.registration_no,
        department: bestMatch.department,
        semester: bestMatch.semester,
        photo: bestMatch.photo,
      },
    });
  } catch (err) {
    console.error('Face recognition error:', err);
    res.status(500).json({ message: 'Server error recognizing face' });
  }
});

// GET /api/attendance/faces/me — Check if logged-in student has an enrolled face profile
router.get('/faces/me', authenticate, authorizeStudent, async (req, res) => {
  try {
    await ensureFacesTable();
    const [rows] = await pool.query(
      'SELECT student_id, sample_count, updated_at FROM student_faces WHERE student_id = ?',
      [req.user.id]
    );
    if (!rows.length) {
      return res.json({ enrolled: false, sampleCount: 0, updatedAt: null });
    }
    res.json({
      enrolled: true,
      sampleCount: rows[0].sample_count || 1,
      updatedAt: rows[0].updated_at || null,
    });
  } catch (err) {
    console.error('Student face status error:', err);
    res.status(500).json({ message: 'Server error checking face enrolment status' });
  }
});

// POST /api/attendance/faces/me — Student saves their own 128-D numeric face descriptor
router.post('/faces/me', authenticate, authorizeStudent, async (req, res) => {
  try {
    await ensureFacesTable();
    const { descriptor, sample_count } = req.body;
    if (!isValidDescriptor(descriptor)) {
      return res.status(400).json({ message: 'Valid 128-dimension face descriptor array is required' });
    }
    const count = Number.isInteger(Number(sample_count)) && Number(sample_count) > 0 ? Number(sample_count) : 5;
    await pool.query(
      `INSERT INTO student_faces (student_id, descriptor, sample_count)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE descriptor = VALUES(descriptor), sample_count = VALUES(sample_count)`,
      [req.user.id, JSON.stringify(descriptor), count]
    );
    res.status(201).json({ message: 'Your face descriptor has been saved successfully.', student_id: req.user.id });
  } catch (err) {
    console.error('Student face enroll error:', err);
    res.status(500).json({ message: 'Server error saving your face descriptor' });
  }
});

// DELETE /api/attendance/faces/me — Student deletes their own stored face descriptor
router.delete('/faces/me', authenticate, authorizeStudent, async (req, res) => {
  try {
    await ensureFacesTable();
    await pool.query('DELETE FROM student_faces WHERE student_id = ?', [req.user.id]);
    res.json({ message: 'Your face data has been permanently deleted.' });
  } catch (err) {
    console.error('Student face delete error:', err);
    res.status(500).json({ message: 'Server error deleting your face data' });
  }
});

// DELETE /api/attendance/faces/:studentId — Remove stored face embedding (Teacher only)
router.delete('/faces/:studentId', authenticate, authorizeTeacher, async (req, res) => {
  try {
    await ensureFacesTable();
    const studentId = parseInt(req.params.studentId, 10);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ message: 'Invalid studentId' });
    }
    const [students] = await pool.query('SELECT id, department FROM students WHERE id = ?', [studentId]);
    if (!students.length) {
      return res.status(404).json({ message: 'Student not found' });
    }
    if (req.user.department && students[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Cannot delete face data outside your department.' });
    }

    await pool.query('DELETE FROM student_faces WHERE student_id = ?', [studentId]);
    res.json({ message: 'Face profile removed successfully' });
  } catch (err) {
    console.error('Face delete error:', err);
    res.status(500).json({ message: 'Server error deleting face profile' });
  }
});

// POST /api/attendance — Save bulk attendance (Teacher only)
router.post('/', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const { date, attendance_data } = req.body;
    await saveAttendanceBatch({
      date,
      attendanceData: attendance_data,
      teacherDepartment: req.user.department || '',
    });
    res.status(201).json({ message: 'Attendance recorded successfully' });
  } catch (err) {
    console.error(err);
    const status = err.status || 500;
    res.status(status).json({ message: status >= 500 ? 'Server error saving attendance' : err.message });
  }
});

// GET /api/attendance/me — Get attendance summary for logged-in student
router.get('/me', authenticate, authorizeStudent, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC',
      [req.user.id]
    );

    const total = rows.length;
    const present = rows.filter((r) => r.status === 'Present').length;
    const percentage = total > 0 ? ((present / total) * 100).toFixed(2) : 0;

    res.json({
      summary: { total, present, absent: total - present, percentage },
      history: rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching attendance' });
  }
});

module.exports = router;
