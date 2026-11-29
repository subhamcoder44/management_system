-- ============================================================
-- Student Database Management System
-- MySQL Schema + Seed Data
-- ============================================================

CREATE DATABASE IF NOT EXISTS student_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE student_db;

-- ─── Teachers Table ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS teachers (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(100)  NOT NULL,
  email        VARCHAR(100)  NOT NULL UNIQUE,
  password     VARCHAR(255)  NOT NULL,
  subject      VARCHAR(100),
  department   VARCHAR(50),
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ─── Students Table ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  name             VARCHAR(100)  NOT NULL,
  roll_no          VARCHAR(50)   NOT NULL UNIQUE,
  registration_no  VARCHAR(50)   NOT NULL UNIQUE,
  department       VARCHAR(50)   NOT NULL,
  semester         INT           NOT NULL,
  gender           VARCHAR(10),
  dob              DATE,
  phone            VARCHAR(20),
  email            VARCHAR(100)  NOT NULL UNIQUE,
  address          TEXT,
  guardian_name    VARCHAR(100),
  guardian_phone   VARCHAR(20),
  blood_group      VARCHAR(10),
  admission_year   INT,
  photo            VARCHAR(255),
  password         VARCHAR(255)  NOT NULL,
  qr_version       INT           NOT NULL DEFAULT 1,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ─── Results Table ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS results (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  student_id   INT NOT NULL,
  semester     INT NOT NULL,
  subject_name VARCHAR(100) NOT NULL,
  marks        INT NOT NULL,
  total_marks  INT DEFAULT 100, -- Assuming each subject is out of 100
  grade        VARCHAR(2),
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- ─── Attendance Table ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendance (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  student_id   INT NOT NULL,
  status       ENUM('Present', 'Absent') NOT NULL,
  date         DATE NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  UNIQUE KEY unique_attendance (student_id, date)
);

-- ─── Student Face Embeddings Table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS student_faces (
  student_id   INT PRIMARY KEY,
  descriptor   LONGTEXT NOT NULL,
  sample_count INT DEFAULT 1,
  updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- ─── QR Attendance Sessions Table ─────────────────────────────────────────────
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
);

-- ─── QR Attendance Check-ins Table ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendance_checkins (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  session_id  INT          NOT NULL,
  student_id  INT          NOT NULL,
  checked_at  DATETIME     NOT NULL,
  method      ENUM('qr', 'code') NOT NULL,
  FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  UNIQUE KEY unique_session_student (session_id, student_id)
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX idx_department ON students(department);
CREATE INDEX idx_semester   ON students(semester);
CREATE INDEX idx_email      ON students(email);
CREATE INDEX idx_result_student ON results(student_id);
CREATE INDEX idx_attendance_date ON attendance(date);
CREATE INDEX idx_attendance_student ON attendance(student_id);
CREATE INDEX idx_qr_session_course_date ON attendance_sessions(course_id, date, status);
CREATE INDEX idx_qr_checkins_session ON attendance_checkins(session_id);

-- ─── Student-QR Scan Sessions & Scan Records ─────────────────────────────────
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
);

CREATE TABLE IF NOT EXISTS scan_records (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  session_id  INT          NOT NULL,
  student_id  INT          NOT NULL,
  scanned_at  DATETIME     NOT NULL,
  mode        ENUM('live', 'static') NOT NULL,
  FOREIGN KEY (session_id) REFERENCES scan_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  UNIQUE KEY unique_scan_session_student (session_id, student_id)
);

CREATE INDEX idx_scan_session_course_date ON scan_sessions(course_id, date, status);
CREATE INDEX idx_scan_records_session ON scan_records(session_id);
