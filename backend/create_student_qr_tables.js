const pool = require('./config/db');
const { ensureStudentQrTables } = require('./services/attendanceService');

async function migrate() {
  try {
    await ensureStudentQrTables();
    console.log('✅ students.qr_version, scan_sessions & scan_records tables ready.');
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Student-QR migration failed:', err.message);
    process.exit(1);
  }
}

migrate();
