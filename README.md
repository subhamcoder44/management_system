# Student Database Management System

A comprehensive platform for department-wise student information, reporting, academic results, and attendance tracking.

## 🚀 Features

- **Department Analytics**: Dashboard with visualizations for student distribution by department, semester, and gender.
- **Academic Results**: Teachers can enter marks and calculate grades; students can view their academic performance.
- **Attendance System**: Real-time attendance tracking with statistics for students and marking portal for teachers.
- **Profile Management**: Detailed student profiles with photo uploads and document exports (PDF/Excel).
- **Secure Access**: Role-based authentication for Students and Teachers/Admins.

## 🛠️ Tech Stack

- **Frontend**: React, Vite, Tailwind CSS, Lucide React, Recharts.
- **Backend**: Node.js, Express, MySQL.
- **Auth**: JWT (JSON Web Tokens).

## 📦 Setup

1. **Backend**:
   - `cd backend`
   - `npm install`
   - Configure `.env` with database credentials.
   - Run `node create_attendance_table.js` and `node create_qr_tables.js` (or apply `schema.sql`) to setup tables.
   - `npm run dev`

2. **Frontend**:
   - `cd frontend`
   - `npm install`
   - `npm run dev`

## 📱 QR Attendance & Rotating Token Design

- **Faculty**: Open **QR Attendance** (`/faculty/qr-attendance`), pick the department/semester course, and click **Start QR attendance**.
- **Students**: Open **Scan QR** (`/student/scan`) to scan with the rear camera or enter the 6-digit fallback code manually.
- **20-Second Rotating Tokens**: Each session stores a server-only random 32-byte hex secret (`attendance_sessions`). Tokens (`22`-char base64url HMAC-SHA256) and 6-digit codes are derived per `Math.floor(serverTimeMs / 20000)` window. Check-ins compare hashes in constant time (`crypto.timingSafeEqual`) across the current and previous 20-second window (~40s grace) to absorb clock/network latency while rejecting screenshots older than ~40 seconds. Sessions expire automatically after 15 minutes and require explicit faculty review/finalization before writing attendance records.
- **Limitations**: Anonymously forwarded screenshots captured and scanned within the same ~40s grace window cannot be prevented by rotating codes alone; the faculty review step and classroom projection mitigate proxy scans.

### HTTPS Requirement for Mobile Camera Scanning

Mobile browsers block `navigator.mediaDevices.getUserMedia` on plain `http://` LAN IPs (only `https://` or `localhost` are treated as secure contexts). When testing phone scanning against a local server, choose either:
1. **Tunnel (for local dev)**: Expose the frontend and backend over HTTPS using **Cloudflare Tunnel** (`cloudflared tunnel --url http://localhost:5173`) or **ngrok** (`ngrok http 5173`), and add the tunnel origin to `CORS_ORIGIN` in `backend/.env`.
2. **Deploy over HTTPS**: Host the frontend and backend behind TLS (Render, Vercel, Railway, Nginx + Let's Encrypt).

If camera access is unavailable or on plain HTTP, `/student/scan` automatically displays the **6-digit manual fallback** form.

## 🪪 Signed Student-QR Attendance (Faculty Webcam Scanner)

- **How it works**: Each student has a personal signed QR pass on `/student/my-qr`. Faculty open `/faculty/qr-scan` on a laptop with a webcam, select the course, choose whether to allow printed ID-card QR codes, and scan students continuously before reviewing and saving final attendance.
- **Migration**: Run `cd backend; node create_student_qr_tables.js` (or apply `backend/schema.sql`) and ensure `QR_SIGNING_SECRET` (32+ random characters) is set in `backend/.env`.
- **Signed Payload Design**:
  - **Static ID-Card QR (`SMS1.<studentId>.<qrVersion>.<sig>`)**: HMAC-SHA256 signature over `S:<studentId>:<qrVersion>` truncated to 22 `base64url` characters. No names, roll numbers, or registration numbers are placed inside the QR. Admins can increment `qr_version` via `POST /api/admin/students/:id/qr/reissue` to revoke lost ID cards.
  - **Live Rotating QR (`SMS2.<studentId>.<windowIndex>.<sig>`)**: 30-second server window (`Math.floor(serverTimeMs / 30000)`), accepting current and previous window (~60s total grace). Verified with `crypto.timingSafeEqual`.
- **Limits & Best Practices**:
  - Live QR codes can still be photographed/forwarded remotely within ~60 seconds, so review by faculty remains part of the workflow.
  - Screen glare or low phone brightness can slow webcam scanning — students are reminded to maximize brightness and use the fullscreen white view.
  - Laptop/mobile webcam access requires `localhost` or an `HTTPS` connection.
