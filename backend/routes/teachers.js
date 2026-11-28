const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ExcelJS = require('exceljs');
const pool = require('../config/db');
const { authenticate, authorizeTeacher } = require('../middleware/auth');
const upload = require('../config/multer');
const { UPLOAD_DIR } = upload;
const { generateStudentPDF, generateDepartmentPDF } = require('../services/exportPdf');
const { generateStudentExcel, generateDepartmentExcel } = require('../services/exportExcel');
const {
  parseStudentImportFile,
  normalizeDateValue,
  cleanOptionalText,
  parseSemesterValue,
  normalizeDepartmentValue,
} = require('../services/importStudents');

const router = express.Router();

const uploadImportFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.xlsx', '.csv', '.pdf'].includes(ext)) {
      return cb(null, true);
    }
    const err = new Error('Only .xlsx, .csv, or .pdf files are allowed for student import.');
    err.status = 400;
    return cb(err, false);
  },
});

const cleanupUploadedFile = (file) => {
  if (file && file.filename) {
    const filePath = path.join(UPLOAD_DIR, file.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
};

// All routes require teacher authentication
router.use(authenticate, authorizeTeacher);

// ─── STATS ────────────────────────────────────────────────────────────────────
// Stats scoped to teacher's own department
router.get('/stats', async (req, res) => {
  try {
    const dept = req.user.department;
    const deptFilter = dept ? 'WHERE department = ?' : '';
    const params = dept ? [dept] : [];

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM students ${deptFilter}`, params);
    const [deptStats] = await pool.query(
      `SELECT department, COUNT(*) as count FROM students ${deptFilter} GROUP BY department ORDER BY count DESC`,
      params
    );
    const [semStats] = await pool.query(
      `SELECT semester, COUNT(*) as count FROM students ${deptFilter} GROUP BY semester ORDER BY semester`,
      params
    );
    res.json({ total, deptStats, semStats, teacherDepartment: dept });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── STUDENTS LIST / SEARCH ───────────────────────────────────────────────────
// Teachers can only see students from their own department
router.get('/students', async (req, res) => {
  try {
    const { search } = req.query;
    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;
    const teacherDept = req.user.department;

    const whereClause = [];
    const params = [];

    // Enforce department restriction if teacher has a department
    if (teacherDept) {
      whereClause.push('department = ?');
      params.push(teacherDept);
    }

    if (search) {
      whereClause.push('(name LIKE ? OR roll_no LIKE ? OR email LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = whereClause.length > 0 ? 'WHERE ' + whereClause.join(' AND ') : '';
    const [students] = await pool.query(
      `SELECT id, name, roll_no, registration_no, department, semester, gender, phone, email, blood_group, admission_year, photo FROM students ${where} ORDER BY name LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM students ${where}`,
      params
    );

    res.json({ students, total, page: pageNum, limit: limitNum, teacherDepartment: teacherDept });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── BULK IMPORT TEMPLATE ─────────────────────────────────────────────────────
router.get('/students/import/template', async (req, res) => {
  try {
    const format = (req.query.format || 'xlsx').toLowerCase();
    const dept = req.user.department || 'CST';
    const sampleHeaders = [
      'Name', 'Roll No', 'Registration No', 'Department', 'Semester',
      'Gender', 'Date of Birth', 'Phone', 'Email', 'Address',
      'Guardian Name', 'Guardian Phone', 'Blood Group', 'Admission Year',
    ];
    const sampleRow = [
      'Aarav Sen', `${dept}101`, `REG2025101`, dept, 3,
      'Male', '2004-06-15', '9876543210', `aarav101@campus.edu`, 'Kolkata, WB',
      'Ramesh Sen', '9876543200', 'O+', 2024,
    ];

    if (format === 'csv') {
      const csv = `${sampleHeaders.join(',')}\n${sampleRow.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')}\n`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="student_import_template.csv"');
      return res.send(csv);
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Students');
    sheet.addRow(sampleHeaders);
    sheet.addRow(sampleRow);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((col) => { col.width = 18; });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="student_import_template.xlsx"');
    await workbook.xlsx.write(res);
    return res.end();
  } catch (err) {
    console.error('Template download error:', err);
    return res.status(500).json({ message: 'Failed to generate template' });
  }
});

// ─── BULK IMPORT STUDENTS (Excel .xlsx / CSV .csv / PDF .pdf) ────────────────
router.post('/students/import', uploadImportFile.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please upload an .xlsx, .csv, or .pdf file.' });
    }

    const defaultPassword = typeof req.body.defaultPassword === 'string' && req.body.defaultPassword.trim()
      ? req.body.defaultPassword.trim()
      : 'student123';
    if (defaultPassword.length < 6) {
      return res.status(400).json({ message: 'Default password must be at least 6 characters.' });
    }

    const semesterOverride = req.body.semester ? parseInt(req.body.semester, 10) : null;
    if (req.body.semester && (!Number.isInteger(semesterOverride) || semesterOverride < 1 || semesterOverride > 8)) {
      return res.status(400).json({ message: 'Default semester must be between 1 and 8.' });
    }

    const updateExisting = req.body.updateExisting === undefined
      ? true
      : req.body.updateExisting === true || req.body.updateExisting === 'true';

    const teacherDept = req.user.department || '';
    const formDept = typeof req.body.department === 'string' ? req.body.department.trim() : '';

    const rawRecords = await parseStudentImportFile(req.file);
    if (!rawRecords.length) {
      console.warn('Student import 400: 0 records parsed from', req.file.originalname);
      return res.status(400).json({
        message: 'No student records could be detected in the uploaded file. Ensure it has header columns (e.g. Name, Roll No, Semester, Email) or download the sample template.',
      });
    }

    const skippedRows = [];
    const candidateRows = [];
    const seenEmails = new Set();
    const seenRolls = new Set();
    const seenRegs = new Set();

    for (const raw of rawRecords) {
      const rowNum = raw._rowNumber || '?';
      const name = cleanOptionalText(raw.name);
      const roll_no = cleanOptionalText(raw.roll_no);
      const registration_no = cleanOptionalText(raw.registration_no) || roll_no;
      const rawEmail = cleanOptionalText(raw.email);
      const email = rawEmail || (roll_no ? `${roll_no.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@student.local` : null);
      const rowDept = normalizeDepartmentValue(cleanOptionalText(raw.department));
      const department = teacherDept || rowDept || normalizeDepartmentValue(formDept);

      if (teacherDept && rowDept && rowDept.toUpperCase() !== teacherDept.toUpperCase()) {
        skippedRows.push({
          row: rowNum,
          identifier: roll_no || email || name || '—',
          reason: `Department "${rowDept}" does not match your department (${teacherDept})`,
        });
        continue;
      }

      const semRaw = cleanOptionalText(raw.semester);
      const semNum = semRaw ? parseSemesterValue(semRaw) : (semesterOverride || 1);

      if (!name || !roll_no || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !department || !Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
        skippedRows.push({
          row: rowNum,
          identifier: roll_no || email || name || '—',
          reason: 'Missing or invalid required fields (name, roll_no, valid email, department, semester 1-8)',
        });
        continue;
      }

      const admYearRaw = cleanOptionalText(raw.admission_year);
      let admission_year = null;
      if (admYearRaw) {
        const yr = parseInt(admYearRaw, 10);
        if (Number.isNaN(yr) || yr < 1950 || yr > 2100) {
          skippedRows.push({
            row: rowNum,
            identifier: roll_no,
            reason: `Invalid admission year "${admYearRaw}"`,
          });
          continue;
        }
        admission_year = yr;
      }

      const emailKey = email.toLowerCase();
      const rollKey = roll_no.toLowerCase();
      const regKey = registration_no.toLowerCase();
      if (seenEmails.has(emailKey) || seenRolls.has(rollKey) || seenRegs.has(regKey)) {
        skippedRows.push({
          row: rowNum,
          identifier: roll_no,
          reason: 'Duplicate email, roll number, or registration number within file',
        });
        continue;
      }
      seenEmails.add(emailKey);
      seenRolls.add(rollKey);
      seenRegs.add(regKey);

      const rowPassword = cleanOptionalText(raw.password);
      if (rowPassword && rowPassword.length < 6) {
        skippedRows.push({
          row: rowNum,
          identifier: roll_no,
          reason: 'Row password must be at least 6 characters',
        });
        continue;
      }

      candidateRows.push({
        rowNum,
        name,
        roll_no,
        registration_no,
        department,
        semester: semNum,
        gender: cleanOptionalText(raw.gender),
        dob: normalizeDateValue(raw.dob),
        phone: cleanOptionalText(raw.phone),
        email,
        address: cleanOptionalText(raw.address),
        guardian_name: cleanOptionalText(raw.guardian_name),
        guardian_phone: cleanOptionalText(raw.guardian_phone),
        blood_group: cleanOptionalText(raw.blood_group),
        admission_year,
        rowPassword,
      });
    }

    if (!candidateRows.length) {
      return res.status(400).json({
        message: 'No valid student rows found to import.',
        insertedCount: 0,
        updatedCount: 0,
        skippedCount: skippedRows.length,
        totalParsed: rawRecords.length,
        skippedRows,
      });
    }

    const defaultHashedPassword = await bcrypt.hash(defaultPassword, 10);

    const emails = candidateRows.map((r) => r.email);
    const rolls = candidateRows.map((r) => r.roll_no);
    const regs = candidateRows.map((r) => r.registration_no);

    const [existingStudents] = await pool.query(
      'SELECT id, email, roll_no, registration_no, department FROM students WHERE email IN (?) OR roll_no IN (?) OR registration_no IN (?)',
      [emails, rolls, regs]
    );

    const byEmail = new Map();
    const byRoll = new Map();
    const byReg = new Map();
    existingStudents.forEach((s) => {
      byEmail.set(s.email.toLowerCase(), s);
      byRoll.set(s.roll_no.toLowerCase(), s);
      byReg.set(s.registration_no.toLowerCase(), s);
    });

    const connection = await pool.getConnection();
    let insertedCount = 0;
    let updatedCount = 0;

    try {
      await connection.beginTransaction();

      for (const row of candidateRows) {
        const matches = new Map();
        const mEmail = byEmail.get(row.email.toLowerCase());
        const mRoll = byRoll.get(row.roll_no.toLowerCase());
        const mReg = byReg.get(row.registration_no.toLowerCase());
        if (mEmail) matches.set(mEmail.id, mEmail);
        if (mRoll) matches.set(mRoll.id, mRoll);
        if (mReg) matches.set(mReg.id, mReg);

        const matchedList = [...matches.values()];

        if (matchedList.length > 1) {
          skippedRows.push({
            row: row.rowNum,
            identifier: row.roll_no,
            reason: 'Email, roll number, and registration number conflict across multiple existing students',
          });
          continue;
        }

        if (matchedList.length === 1) {
          const existing = matchedList[0];
          if (teacherDept && existing.department !== teacherDept) {
            skippedRows.push({
              row: row.rowNum,
              identifier: row.roll_no,
              reason: `Conflicts with a student in ${existing.department} department`,
            });
            continue;
          }
          if (!updateExisting) {
            skippedRows.push({
              row: row.rowNum,
              identifier: row.roll_no,
              reason: 'Student already exists (update disabled)',
            });
            continue;
          }

          if (row.rowPassword) {
            const customHash = await bcrypt.hash(row.rowPassword, 10);
            await connection.query(
              `UPDATE students SET name=?, roll_no=?, registration_no=?, department=?, semester=?, gender=?, dob=?, phone=?, email=?, address=?, guardian_name=?, guardian_phone=?, blood_group=?, admission_year=?, password=? WHERE id=?`,
              [
                row.name, row.roll_no, row.registration_no, row.department, row.semester,
                row.gender, row.dob, row.phone, row.email, row.address,
                row.guardian_name, row.guardian_phone, row.blood_group, row.admission_year,
                customHash, existing.id,
              ]
            );
          } else {
            await connection.query(
              `UPDATE students SET name=?, roll_no=?, registration_no=?, department=?, semester=?, gender=?, dob=?, phone=?, email=?, address=?, guardian_name=?, guardian_phone=?, blood_group=?, admission_year=? WHERE id=?`,
              [
                row.name, row.roll_no, row.registration_no, row.department, row.semester,
                row.gender, row.dob, row.phone, row.email, row.address,
                row.guardian_name, row.guardian_phone, row.blood_group, row.admission_year,
                existing.id,
              ]
            );
          }
          updatedCount += 1;
        } else {
          const passwordHash = row.rowPassword
            ? await bcrypt.hash(row.rowPassword, 10)
            : defaultHashedPassword;

          const [insertRes] = await connection.query(
            `INSERT INTO students (name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo, password)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              row.name, row.roll_no, row.registration_no, row.department, row.semester,
              row.gender, row.dob, row.phone, row.email, row.address,
              row.guardian_name, row.guardian_phone, row.blood_group, row.admission_year,
              null, passwordHash,
            ]
          );
          const created = {
            id: insertRes.insertId,
            email: row.email,
            roll_no: row.roll_no,
            registration_no: row.registration_no,
            department: row.department,
          };
          byEmail.set(row.email.toLowerCase(), created);
          byRoll.set(row.roll_no.toLowerCase(), created);
          byReg.set(row.registration_no.toLowerCase(), created);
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

    if (insertedCount === 0 && updatedCount === 0) {
      return res.status(400).json({
        message: 'No students were imported. See skipped rows for details.',
        insertedCount,
        updatedCount,
        skippedCount: skippedRows.length,
        totalParsed: rawRecords.length,
        skippedRows,
      });
    }

    return res.status(200).json({
      message: `Import complete: ${insertedCount} added, ${updatedCount} updated${skippedRows.length ? `, ${skippedRows.length} skipped` : ''}.`,
      insertedCount,
      updatedCount,
      skippedCount: skippedRows.length,
      totalParsed: rawRecords.length,
      skippedRows,
    });
  } catch (err) {
    console.error('Student import error:', err);
    return res.status(err.status || 500).json({ message: err.message || 'Server error while importing students' });
  }
});

// GET /api/teachers/students/:id  — verify student belongs to teacher's dept
router.get('/students/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students WHERE id = ?',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Student not found' });

    const student = rows[0];
    if (req.user.department && student.department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }
    res.json(student);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── ADD STUDENT ──────────────────────────────────────────────────────────────
// Department auto-set from teacher's department
router.post('/students', upload.single('photo'), async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const roll_no = typeof req.body.roll_no === 'string' ? req.body.roll_no.trim() : '';
    const registration_no = typeof req.body.registration_no === 'string' ? req.body.registration_no.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    const {
      semester, gender, dob, phone, address,
      guardian_name, guardian_phone, blood_group,
      admission_year, password,
    } = req.body;

    // Use teacher's department; fall back to body if teacher has no department set
    const department = req.user.department || (typeof req.body.department === 'string' ? req.body.department.trim() : '');

    if (!name || !roll_no || !registration_no || !department || !semester || !email || !password) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Required fields missing' });
    }
    const semNum = parseInt(semester, 10);
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Semester must be a number between 1 and 8' });
    }
    if (password.length < 6) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const admYear = admission_year ? parseInt(admission_year, 10) : null;
    if (admission_year && Number.isNaN(admYear)) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Invalid admission year' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const photoPath = req.file ? req.file.filename : null;

    const [result] = await pool.query(
      `INSERT INTO students (name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo, password)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name, roll_no, registration_no, department, semNum,
        gender || null, dob || null, phone || null, email, address || null,
        guardian_name || null, guardian_phone || null, blood_group || null,
        admYear, photoPath, hashedPassword,
      ]
    );

    res.status(201).json({ message: 'Student added successfully', id: result.insertId });
  } catch (err) {
    cleanupUploadedFile(req.file);
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Roll number, registration number, or email already exists' });
    }
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── UPDATE STUDENT ───────────────────────────────────────────────────────────
router.put('/students/:id', upload.single('photo'), async (req, res) => {
  try {
    const { id } = req.params;
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const roll_no = typeof req.body.roll_no === 'string' ? req.body.roll_no.trim() : '';
    const registration_no = typeof req.body.registration_no === 'string' ? req.body.registration_no.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    const {
      semester, gender, dob, phone, address,
      guardian_name, guardian_phone, blood_group,
      admission_year, password,
    } = req.body;

    const [existing] = await pool.query('SELECT * FROM students WHERE id = ?', [id]);
    if (!existing.length) {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ message: 'Student not found' });
    }

    // Department access check
    if (req.user.department && existing[0].department !== req.user.department) {
      cleanupUploadedFile(req.file);
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }

    if (!name || !roll_no || !registration_no || !semester || !email) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Name, roll number, registration number, semester, and email are required' });
    }
    const semNum = parseInt(semester, 10);
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Semester must be a number between 1 and 8' });
    }
    if (password && password.length < 6) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const admYear = admission_year ? parseInt(admission_year, 10) : null;
    if (admission_year && Number.isNaN(admYear)) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Invalid admission year' });
    }

    // Keep student's original department (or teacher's dept)
    const department = req.user.department || existing[0].department;

    let photoPath = existing[0].photo;
    if (req.file) {
      if (photoPath) {
        const oldPath = path.join(UPLOAD_DIR, photoPath);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
      photoPath = req.file.filename;
    }

    let hashedPassword = existing[0].password;
    if (password) {
      hashedPassword = await bcrypt.hash(password, 10);
    }

    await pool.query(
      `UPDATE students SET name=?, roll_no=?, registration_no=?, department=?, semester=?, gender=?, dob=?, phone=?, email=?, address=?, guardian_name=?, guardian_phone=?, blood_group=?, admission_year=?, photo=?, password=? WHERE id=?`,
      [
        name, roll_no, registration_no, department, semNum,
        gender || null, dob || null, phone || null, email, address || null,
        guardian_name || null, guardian_phone || null, blood_group || null,
        admYear, photoPath, hashedPassword, id,
      ]
    );

    res.json({ message: 'Student updated successfully' });
  } catch (err) {
    cleanupUploadedFile(req.file);
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Roll number, registration number, or email already exists' });
    }
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── DELETE STUDENT ───────────────────────────────────────────────────────────
router.delete('/students/:id', async (req, res) => {
  try {
    const [existing] = await pool.query('SELECT photo, department FROM students WHERE id = ?', [req.params.id]);
    if (!existing.length) return res.status(404).json({ message: 'Student not found' });

    if (req.user.department && existing[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied. Student does not belong to your department.' });
    }

    if (existing[0].photo) {
      const photoPath = path.join(UPLOAD_DIR, existing[0].photo);
      if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
    }

    await pool.query('DELETE FROM students WHERE id = ?', [req.params.id]);
    res.json({ message: 'Student deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── GET DEPARTMENTS ──────────────────────────────────────────────────────────
router.get('/departments', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT DISTINCT department FROM students ORDER BY department');
    res.json(rows.map((r) => r.department));
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ─── EXPORT – INDIVIDUAL ──────────────────────────────────────────────────────
router.get('/students/:id/export/pdf', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM students WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Student not found' });
    if (req.user.department && rows[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    await generateStudentPDF(rows[0], res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Export failed' });
  }
});

router.get('/students/:id/export/excel', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM students WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Student not found' });
    if (req.user.department && rows[0].department !== req.user.department) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    await generateStudentExcel(rows[0], res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Export failed' });
  }
});

// ─── EXPORT – DEPARTMENT (all students at once) ───────────────────────────────
router.get('/export/department/pdf', async (req, res) => {
  try {
    const department = req.user.department || req.query.department;
    if (!department) return res.status(400).json({ message: 'Department is required' });
    const [students] = await pool.query('SELECT * FROM students WHERE department = ? ORDER BY name', [department]);
    await generateDepartmentPDF(students, department, res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Export failed' });
  }
});

router.get('/export/department/excel', async (req, res) => {
  try {
    const department = req.user.department || req.query.department;
    if (!department) return res.status(400).json({ message: 'Department is required' });
    const [students] = await pool.query('SELECT * FROM students WHERE department = ? ORDER BY name', [department]);
    await generateDepartmentExcel(students, department, res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Export failed' });
  }
});

module.exports = router;
