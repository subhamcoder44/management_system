const express = require('express');
const multer = require('multer');
const path = require('path');
const ExcelJS = require('exceljs');
const pool = require('../config/db');
const { authenticate, authorizeTeacher, authorizeStudent } = require('../middleware/auth');
const { parseSemesterValue } = require('../services/importStudents');
const {
  parseResultImportFile,
  generateResultsPDF,
  generateResultsExcel,
  generateResultsCSV,
} = require('../services/resultFiles');

const router = express.Router();

const calculateGrade = (marks, totalMarks = 100) => {
  const pct = totalMarks > 0 ? (marks / totalMarks) * 100 : 0;
  if (pct >= 90) return 'O';
  if (pct >= 80) return 'E';
  if (pct >= 70) return 'A';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
};

const uploadResultFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.csv', '.xlsx', '.pdf'].includes(ext)) {
      return cb(null, true);
    }
    const err = new Error('Only .pdf, .csv, or .xlsx files are allowed.');
    err.status = 400;
    cb(err);
  },
});

// POST /api/results — Enter marks for a student (Teacher only)
router.post('/', authenticate, authorizeTeacher, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { student_id, semester, marks_data } = req.body;
    // marks_data = [{ subject_name: 'Math', marks: 85 }, ...]

    const semNum = parseInt(semester, 10);
    if (!student_id || !Number.isInteger(semNum) || semNum < 1 || semNum > 8 || !Array.isArray(marks_data) || marks_data.length === 0) {
      return res.status(400).json({ message: 'student_id, valid semester (1-8), and non-empty marks_data array are required' });
    }

    const normalizedMarks = [];
    for (const item of marks_data) {
      const subjectName = typeof item.subject_name === 'string' ? item.subject_name.trim() : '';
      const marks = Number(item.marks);
      const totalMarks = item.total_marks !== undefined && item.total_marks !== '' ? Number(item.total_marks) : 100;
      if (!subjectName || !Number.isFinite(marks) || !Number.isFinite(totalMarks) || totalMarks <= 0 || marks < 0 || marks > totalMarks) {
        return res.status(400).json({ message: `Invalid subject or marks entry for "${subjectName || 'unknown'}"` });
      }
      normalizedMarks.push({ subject_name: subjectName, marks: Math.round(marks), total_marks: Math.round(totalMarks) });
    }

    const [students] = await connection.query('SELECT id, department FROM students WHERE id = ?', [student_id]);
    if (!students.length) {
      return res.status(404).json({ message: 'Student not found' });
    }
    if (req.user.department && students[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }

    await connection.beginTransaction();

    // Remove existing marks for this student and semester if any (for update)
    await connection.query('DELETE FROM results WHERE student_id = ? AND semester = ?', [student_id, semNum]);

    for (const item of normalizedMarks) {
      const grade = calculateGrade(item.marks, item.total_marks);
      await connection.query(
        'INSERT INTO results (student_id, semester, subject_name, marks, total_marks, grade) VALUES (?, ?, ?, ?, ?, ?)',
        [student_id, semNum, item.subject_name, item.marks, item.total_marks, grade]
      );
    }

    await connection.commit();
    res.status(201).json({ message: 'Marks stored and grades calculated successfully' });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ message: 'Server error while storing marks' });
  } finally {
    connection.release();
  }
});

// GET /api/results/upload/template — Download sample CSV/Excel template (Teacher only)
router.get('/upload/template', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const format = (req.query.format || 'xlsx').toLowerCase();
    const headers = ['Registration No', 'Subject Name', 'Marks', 'Total Marks', 'Semester'];
    const rows = [
      ['REG2022001', 'Mathematics', 88, 100, 4],
      ['REG2022001', 'Database Systems', 92, 100, 4],
    ];

    if (format === 'csv') {
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n') + '\n';
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="results_upload_template.csv"');
      return res.send(csv);
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Results Template');
    sheet.addRow(headers);
    rows.forEach((r) => sheet.addRow(r));
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => { c.width = 20; });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="results_upload_template.xlsx"');
    await workbook.xlsx.write(res);
    return res.end();
  } catch (err) {
    console.error('Result template error:', err);
    return res.status(500).json({ message: 'Failed to generate template' });
  }
});

// POST /api/results/upload — Bulk upload marks from PDF, CSV, or Excel file (Teacher only)
router.post('/upload', authenticate, authorizeTeacher, uploadResultFile.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please upload a .pdf, .csv, or .xlsx file' });
    }

    const parsedRows = await parseResultImportFile(req.file);
    if (!parsedRows || !parsedRows.length) {
      console.warn('Result upload 400: 0 rows parsed from', req.file.originalname);
      return res.status(400).json({
        message: 'No result rows detected in the uploaded file. Use columns like Registration No, Subject, Marks, Semester (or download the sample template).',
      });
    }

    const semesterOverride = req.body.semester ? parseInt(req.body.semester, 10) : null;
    if (req.body.semester && (!Number.isInteger(semesterOverride) || semesterOverride < 1 || semesterOverride > 8)) {
      return res.status(400).json({ message: 'Invalid semester override (must be 1-8)' });
    }

    const departmentFilter = req.user.department;
    const invalidRows = [];
    const candidateRows = [];

    parsedRows.forEach((row, index) => {
      const rowNumber = row._rowNumber || index + 2;
      const registration_no = (row.registration_no || '').trim();
      const subject_name = (row.subject_name || '').trim();
      let marksRaw = row.marks !== undefined ? String(row.marks).trim() : '';
      let totalMarksRaw = row.total_marks !== undefined ? String(row.total_marks).trim() : '';

      // Support "85/100" inside a single marks cell
      const slashMatch = marksRaw.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
      if (slashMatch) {
        marksRaw = slashMatch[1];
        if (!totalMarksRaw) totalMarksRaw = slashMatch[2];
      }
      marksRaw = marksRaw.replace(/%$/, '').trim();

      const rowSemester = row.semester ? parseSemesterValue(row.semester) : null;
      const semesterValue = rowSemester || semesterOverride || null;
      const marks = marksRaw !== '' ? Math.round(Number(marksRaw)) : NaN;
      const total_marks = totalMarksRaw !== '' ? Math.round(Number(totalMarksRaw)) : 100;

      if (
        !registration_no ||
        !subject_name ||
        Number.isNaN(marks) ||
        Number.isNaN(total_marks) ||
        total_marks <= 0 ||
        marks < 0 ||
        marks > total_marks ||
        (row.semester && (!Number.isInteger(rowSemester) || rowSemester < 1 || rowSemester > 8))
      ) {
        invalidRows.push({
          row: rowNumber,
          reason: 'Required fields missing or invalid: registration/roll, subject, marks (0..total)',
          raw: row,
        });
        return;
      }

      candidateRows.push({ rowNumber, registration_no, subject_name, marks, total_marks, semester: semesterValue });
    });

    const registrationNumbers = [...new Set(candidateRows.map((row) => row.registration_no))];
    if (!registrationNumbers.length) {
      console.warn('Result upload 400: 0 candidate rows from', req.file.originalname, invalidRows.slice(0, 3));
      return res.status(400).json({ message: 'No valid rows found in file', invalidRows });
    }

    const studentSql = `SELECT id, registration_no, roll_no, department, semester FROM students WHERE (registration_no IN (?) OR roll_no IN (?))${departmentFilter ? ' AND department = ?' : ''}`;
    const studentParams = departmentFilter ? [registrationNumbers, registrationNumbers, departmentFilter] : [registrationNumbers, registrationNumbers];
    const [students] = await pool.query(studentSql, studentParams);
    const studentMap = new Map();
    students.forEach((student) => {
      studentMap.set(String(student.registration_no).toLowerCase(), student);
      studentMap.set(String(student.roll_no).toLowerCase(), student);
    });

    const groupedRows = new Map();
    candidateRows.forEach((row) => {
      const student = studentMap.get(row.registration_no.toLowerCase());
      if (!student) {
        invalidRows.push({ row: row.rowNumber, reason: `Student "${row.registration_no}" not found or not in your department`, raw: row });
        return;
      }
      if (departmentFilter && student.department !== departmentFilter) {
        invalidRows.push({ row: row.rowNumber, reason: 'Student department mismatch', raw: row });
        return;
      }
      const effectiveSemester = row.semester || student.semester;
      if (!Number.isInteger(effectiveSemester) || effectiveSemester < 1 || effectiveSemester > 8) {
        invalidRows.push({ row: row.rowNumber, reason: 'Valid semester (1-8) is required', raw: row });
        return;
      }
      const key = `${student.id}_${effectiveSemester}`;
      if (!groupedRows.has(key)) groupedRows.set(key, { student, semester: effectiveSemester, rows: [] });
      groupedRows.get(key).rows.push({ ...row, semester: effectiveSemester });
    });

    if (groupedRows.size === 0) {
      console.warn('Result upload 400: 0 matching students for', req.file.originalname, invalidRows.slice(0, 3));
      return res.status(400).json({
        message: 'No matching students found in your department for the uploaded rows',
        insertedCount: 0,
        studentGroups: 0,
        invalidRows,
      });
    }

    const connection = await pool.getConnection();
    let insertedCount = 0;
    try {
      await connection.beginTransaction();

      for (const [, group] of groupedRows) {
        const { student, semester, rows } = group;
        await connection.query('DELETE FROM results WHERE student_id = ? AND semester = ?', [student.id, semester]);
        for (const row of rows) {
          const grade = calculateGrade(row.marks, row.total_marks);
          await connection.query(
            'INSERT INTO results (student_id, semester, subject_name, marks, total_marks, grade) VALUES (?, ?, ?, ?, ?, ?)',
            [student.id, semester, row.subject_name, row.marks, row.total_marks, grade]
          );
          insertedCount += 1;
        }
      }

      await connection.commit();
    } catch (txErr) {
      await connection.rollback();
      throw txErr;
    } finally {
      connection.release();
    }

    return res.status(200).json({
      message: `Upload completed (${insertedCount} mark${insertedCount === 1 ? '' : 's'} saved across ${groupedRows.size} student group${groupedRows.size === 1 ? '' : 's'}).`,
      insertedCount,
      studentGroups: groupedRows.size,
      invalidRows,
    });
  } catch (err) {
    console.error('Result upload error:', err);
    return res.status(err.status || 500).json({ message: err.message || 'Server error while processing result upload' });
  }
});

// GET /api/results/registration/:registration_no — Get a student's results by registration number (Teacher only)
router.get('/registration/:registration_no', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const registration_no = req.params.registration_no?.trim();
    if (!registration_no) {
      return res.status(400).json({ message: 'Registration number is required' });
    }

    const semester = req.query.semester ? parseInt(req.query.semester, 10) : null;
    const departmentFilter = req.user.department || req.query.department;
    let studentSql = 'SELECT id, name, roll_no, registration_no, email, department, semester FROM students WHERE (registration_no = ? OR roll_no = ?)';
    const params = [registration_no, registration_no];
    if (departmentFilter) {
      studentSql += ' AND department = ?';
      params.push(departmentFilter);
    }
    const [students] = await pool.query(studentSql, params);
    if (!students.length) {
      return res.status(404).json({ message: 'Student not found' });
    }

    const student = students[0];
    const resultParams = [student.id];
    let resultSql = 'SELECT id, semester, subject_name, marks, total_marks, grade, created_at FROM results WHERE student_id = ?';
    if (semester) {
      resultSql += ' AND semester = ?';
      resultParams.push(semester);
    }
    resultSql += ' ORDER BY semester DESC, subject_name ASC';

    const [results] = await pool.query(resultSql, resultParams);
    return res.json({ student, results });
  } catch (err) {
    console.error('Lookup by registration error:', err);
    return res.status(500).json({ message: 'Server error fetching student results' });
  }
});

// GET /api/results/me — Get marks for logged-in student
router.get('/me', authenticate, authorizeStudent, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, semester, subject_name, marks, total_marks, grade, created_at FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching results' });
  }
});

// GET /api/results/me/export — Student exports own marksheet as PDF, CSV, or Excel
router.get('/me/export', authenticate, authorizeStudent, async (req, res) => {
  try {
    const format = (req.query.format || 'pdf').toLowerCase();
    const [students] = await pool.query(
      'SELECT id, name, roll_no, registration_no, department, semester FROM students WHERE id = ?',
      [req.user.id]
    );
    if (!students.length) return res.status(404).json({ message: 'Student not found' });

    const [results] = await pool.query(
      'SELECT id, semester, subject_name, marks, total_marks, grade, created_at FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
      [req.user.id]
    );

    if (format === 'csv') return generateResultsCSV(students[0], results, res);
    if (format === 'xlsx' || format === 'excel') return generateResultsExcel(students[0], results, res);
    if (format === 'pdf') return generateResultsPDF(students[0], results, res);
    return res.status(400).json({ message: 'Unsupported export format. Use pdf, csv, or xlsx.' });
  } catch (err) {
    console.error('Student result export error:', err);
    if (!res.headersSent) res.status(500).json({ message: 'Failed to export results' });
  }
});

// GET /api/results/student/:id/export — Teacher exports student marksheet as PDF, CSV, or Excel
router.get('/student/:id/export', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const format = (req.query.format || 'pdf').toLowerCase();
    const semester = req.query.semester ? parseInt(req.query.semester, 10) : null;
    const [students] = await pool.query(
      'SELECT id, name, roll_no, registration_no, department, semester FROM students WHERE id = ?',
      [req.params.id]
    );
    if (!students.length) return res.status(404).json({ message: 'Student not found' });
    if (req.user.department && students[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }

    const params = [req.params.id];
    let sql = 'SELECT id, semester, subject_name, marks, total_marks, grade, created_at FROM results WHERE student_id = ?';
    if (semester) {
      sql += ' AND semester = ?';
      params.push(semester);
    }
    sql += ' ORDER BY semester DESC, subject_name ASC';
    const [results] = await pool.query(sql, params);

    if (format === 'csv') return generateResultsCSV(students[0], results, res);
    if (format === 'xlsx' || format === 'excel') return generateResultsExcel(students[0], results, res);
    if (format === 'pdf') return generateResultsPDF(students[0], results, res);
    return res.status(400).json({ message: 'Unsupported export format. Use pdf, csv, or xlsx.' });
  } catch (err) {
    console.error('Teacher result export error:', err);
    if (!res.headersSent) res.status(500).json({ message: 'Failed to export results' });
  }
});

// GET /api/results/student/:id — Get marks for a specific student (Teacher only)
router.get('/student/:id', authenticate, authorizeTeacher, async (req, res) => {
  try {
    const [students] = await pool.query('SELECT id, department FROM students WHERE id = ?', [req.params.id]);
    if (!students.length) {
      return res.status(404).json({ message: 'Student not found' });
    }
    if (req.user.department && students[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }

    const [rows] = await pool.query(
      'SELECT id, semester, subject_name, marks, total_marks, grade, created_at FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching results' });
  }
});

module.exports = router;
