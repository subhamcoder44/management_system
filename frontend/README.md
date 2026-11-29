# Student Management System — Frontend

React + Vite + Tailwind CSS v4 frontend for Student & Faculty Management, including browser-based **Face Attendance** powered by `@vladmandic/face-api`.

## Setup & Scripts

```bash
npm install
npm run copy:face-models   # Copies TinyFaceDetector, Landmark68Tiny & FaceRecognition models into public/models
npm run dev
```

### Face Recognition Model Files (`public/models`)
The face attendance and enrolment pages load quantized TensorFlow.js weights locally from `/models` (no external CDN requests):
- `tiny_face_detector_model-*`
- `face_landmark_68_tiny_model-*`
- `face_recognition_model-*`

Re-run `npm run copy:face-models` after installing or updating `@vladmandic/face-api` to refresh `public/models/`.

## Privacy & Liveness Notes
- Face recognition runs 100% inside the browser (~5 fps detection, pauses automatically when the tab is hidden).
- Only 128-dimension numeric face vectors are stored — no photos or video frames are saved or uploaded.
- Both enrolment and Kiosk Attendance require an **Eye Aspect Ratio (EAR)** blink liveness check before confirming.
- Faculty review all recognized students and manually approve/save attendance via the review table.
