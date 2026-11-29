const pool = require('../config/db');

const VALID_DEPARTMENTS = ['CST', 'ETCE', 'ECE', 'EEE', 'EE', 'ME', 'CE'];

/**
 * Parse a courseId such as "CST-SEM4" or "CST-ALL" into `{ courseId, department, semester, courseName }`.
 * `semester === 0` represents all semesters in the department.
 */
function parseCourseId(rawCourseId) {
  const raw = String(rawCourseId || '').trim().toUpperCase();
  const allMatch = raw.match(/^([A-Z]{2,6})[-_\s]+ALL$/);
  if (allMatch) {
    const [, department] = allMatch;
    if (!VALID_DEPARTMENTS.includes(department)) return null;
    return {
      courseId: `${department}-ALL`,
      department,
      semester: 0,
      courseName: `${department} (All Semesters)`,
    };
  }
  const match = raw.match(/^([A-Z]{2,6})[-_\s]+(?:SEM)?([1-8])$/);
  if (!match) return null;
  const [, department, semStr] = match;
  if (!VALID_DEPARTMENTS.includes(department)) return null;
  const semester = parseInt(semStr, 10);
  return {
    courseId: `${department}-SEM${semester}`,
    department,
    semester,
    courseName: `${department} Semester ${semester}`,
  };
}

/**
 * Shared attendance persistence function used by BOTH the manual attendance endpoint
 * (`POST /api/attendance`) AND QR attendance finalization (`POST /api/attendance/qr/sessions/:id/finalize`).
 */
async function saveAttendanceBatch({ date, attendanceData, teacherDepartment = '' }) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(attendanceData) || attendanceData.length === 0) {
    const err = new Error('Valid date (YYYY-MM-DD) and non-empty attendance_data array are required');
    err.status = 400;
    throw err;
  }

  const normalized = attendanceData.map((r) => ({
    student_id: parseInt(r.student_id, 10),
    status: r.status,
  }));

  if (normalized.some((r) => !Number.isInteger(r.student_id) || r.student_id <= 0)) {
    const err = new Error('Invalid student_id in attendance_data');
    err.status = 400;
    throw err;
  }
  if (normalized.some((r) => r.status !== 'Present' && r.status !== 'Absent')) {
    const err = new Error('Attendance status must be Present or Absent');
    err.status = 400;
    throw err;
  }

  const studentIds = normalized.map((r) => r.student_id);
  const connection = await pool.getConnection();

  try {
    if (teacherDepartment) {
      const [students] = await connection.query(
        'SELECT id, department FROM students WHERE id IN (?)',
        [studentIds]
      );
      if (students.length !== new Set(studentIds).size) {
        const err = new Error('One or more students not found');
        err.status = 404;
        throw err;
      }
      if (students.some((s) => s.department !== teacherDepartment)) {
        const err = new Error('Access denied. Cannot mark attendance for students outside your department.');
        err.status = 403;
        throw err;
      }
    }

    await connection.beginTransaction();
    for (const record of normalized) {
      await connection.query(
        'INSERT INTO attendance (student_id, status, date) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = ?',
        [record.student_id, record.status, date, record.status]
      );
    }
    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

let qrTablesInitialized = false;
async function ensureQrTables() {
  if (qrTablesInitialized) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      course_id    VARCHAR(32)  NOT NULL,
      department   VARCHAR(50)  NOT NULL,
      semester     INT          NOT NULL,
      faculty_id   INT          NOT NULL,
      date         DATE         NOT NULL,
      secret       VARCHAR(64)  NOT NULL,
      status       ENUM('open', 'closed', 'finalized') NOT NULL DEFAULT 'open',
      started_at   DATETIME     NOT NULL,
      expires_at   DATETIME     NOT NULL,
      finalized_at DATETIME     NULL,
      summary_json TEXT         NULL,
      FOREIGN KEY (faculty_id) REFERENCES teachers(id) ON DELETE CASCADE
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_checkins (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      session_id  INT          NOT NULL,
      student_id  INT          NOT NULL,
      checked_at  DATETIME     NOT NULL,
      method      ENUM('qr', 'code') NOT NULL,
      FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE KEY unique_session_student (session_id, student_id)
    )
  `);
  qrTablesInitialized = true;
}

let studentQrTablesInitialized = false;
async function ensureStudentQrTables() {
  if (studentQrTablesInitialized) return;
  try {
    await pool.query('ALTER TABLE students ADD COLUMN qr_version INT NOT NULL DEFAULT 1');
  } catch (err) {
    // Ignore ER_DUP_FIELDNAME when qr_version already exists
    if (err.code !== 'ER_DUP_FIELDNAME') {
      // Mock DB or pre-migrated schema may already have the column
    }
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scan_sessions (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      course_id    VARCHAR(32)  NOT NULL,
      department   VARCHAR(50)  NOT NULL,
      semester     INT          NOT NULL,
      faculty_id   INT          NOT NULL,
      date         DATE         NOT NULL,
      status       ENUM('open', 'closed', 'finalized') NOT NULL DEFAULT 'open',
      allow_static BOOLEAN      NOT NULL DEFAULT TRUE,
      started_at   DATETIME     NOT NULL,
      finalized_at DATETIME     NULL,
      summary_json TEXT         NULL,
      FOREIGN KEY (faculty_id) REFERENCES teachers(id) ON DELETE CASCADE
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scan_records (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      session_id  INT          NOT NULL,
      student_id  INT          NOT NULL,
      scanned_at  DATETIME     NOT NULL,
      mode        ENUM('live', 'static') NOT NULL,
      FOREIGN KEY (session_id) REFERENCES scan_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE KEY unique_scan_session_student (session_id, student_id)
    )
  `);
  studentQrTablesInitialized = true;
}

module.exports = {
  VALID_DEPARTMENTS,
  parseCourseId,
  saveAttendanceBatch,
  ensureQrTables,
  ensureStudentQrTables,
};
