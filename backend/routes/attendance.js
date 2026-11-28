const express = require('express');
const pool = require('../config/db');
const { authenticate, authorizeTeacher, authorizeStudent } = require('../middleware/auth');

const router = express.Router();

// GET /api/attendance/students — Fetch students for marking attendance (Teacher only)
router.get('/students', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const department = req.user.department || req.query.department;
    const { semester } = req.query;
    if (!department || !semester) {
      return res.status(400).json({ message: 'department and semester are required' });
    }
    if (req.user.department && req.query.department && req.query.department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. You can only view students from your own department.' });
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

// POST /api/attendance — Save bulk attendance (Teacher only)
router.post('/', authenticate, authorizeTeacher, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { date, attendance_data } = req.body;
    // attendance_data = [{ student_id: 1, status: 'Present' }, ...]

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !attendance_data || !Array.isArray(attendance_data) || attendance_data.length === 0) {
      return res.status(400).json({ message: 'Valid date (YYYY-MM-DD) and non-empty attendance_data array are required' });
    }

    const studentIds = attendance_data.map((r) => parseInt(r.student_id, 10));
    if (studentIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      return res.status(400).json({ message: 'Invalid student_id in attendance_data' });
    }
    if (attendance_data.some((r) => r.status !== 'Present' && r.status !== 'Absent')) {
      return res.status(400).json({ message: 'Attendance status must be Present or Absent' });
    }

    if (req.user.department) {
      const [students] = await connection.query(
        'SELECT id, department FROM students WHERE id IN (?)',
        [studentIds]
      );
      if (students.length !== new Set(studentIds).size) {
        return res.status(404).json({ message: 'One or more students not found' });
      }
      if (students.some((s) => s.department !== req.user.department)) {
        return res.status(403).json({ message: 'Access denied. Cannot mark attendance for students outside your department.' });
      }
    }

    await connection.beginTransaction();

    for (const record of attendance_data) {
      await connection.query(
        'INSERT INTO attendance (student_id, status, date) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = ?',
        [parseInt(record.student_id, 10), record.status, date, record.status]
      );
    }

    await connection.commit();
    res.status(201).json({ message: 'Attendance recorded successfully' });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ message: 'Server error saving attendance' });
  } finally {
    connection.release();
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
    const present = rows.filter(r => r.status === 'Present').length;
    const percentage = total > 0 ? ((present / total) * 100).toFixed(2) : 0;

    res.json({
      summary: { total, present, absent: total - present, percentage },
      history: rows
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching attendance' });
  }
});

module.exports = router;
