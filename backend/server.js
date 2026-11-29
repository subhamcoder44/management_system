const express = require('express');
const cors = require('cors');
const fs = require('fs');
require('dotenv').config();

const { UPLOAD_DIR } = require('./config/multer');
const authRoutes = require('./routes/auth');
const teacherRoutes = require('./routes/teachers');
const studentRoutes = require('./routes/students');
const resultsRoutes = require('./routes/results');
const analyticsRoutes = require('./routes/analytics');
const attendanceRoutes = require('./routes/attendance');
const chatbotRoutes = require('./routes/chatbot');
const assistantRoutes = require('./routes/assistant');
const { studentQrRouter, adminQrRouter } = require('./routes/studentQr');
const { isQrSigningConfigured } = require('./qr/payload');

const app = express();
const PORT = process.env.PORT || 8000;

// Ensure uploads directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ─── Middleware ───────────────────────────────────────────────────────────────
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:5174,http://localhost:4173,http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded photos as static files
app.use('/uploads', express.static(UPLOAD_DIR));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/results', resultsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/student/qr', studentQrRouter);
app.use('/api/admin', adminQrRouter);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/assistant', assistantRoutes);

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'OK', timestamp: new Date() }));

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  const status = err.status || (err.name === 'MulterError' ? 400 : 500);
  res.status(status).json({ message: err.message || 'Internal Server Error' });
});

if (require.main === module) {
  if (!isQrSigningConfigured()) {
    console.warn('⚠️  QR_SIGNING_SECRET is missing or <32 chars — Student QR endpoints are disabled until configured.');
  }
  app.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📂 Uploads served at http://localhost:${PORT}/uploads`);
    console.log(`❤️  Health check: http://localhost:${PORT}/api/health\n`);
  });
}

module.exports = app;
