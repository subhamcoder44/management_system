const pool = require('./config/db');
const { ensureQrTables } = require('./services/attendanceService');

async function migrate() {
  try {
    await ensureQrTables();
    console.log('✅ attendance_sessions & attendance_checkins tables ready.');
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
}

migrate();
