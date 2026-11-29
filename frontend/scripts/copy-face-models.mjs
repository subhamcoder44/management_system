import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const srcDir = path.join(rootDir, 'node_modules', '@vladmandic', 'face-api', 'model');
const destDir = path.join(rootDir, 'public', 'models');

const prefixes = [
  'tiny_face_detector_model',
  'face_landmark_68_tiny_model',
  'face_recognition_model',
];

if (!fs.existsSync(srcDir)) {
  console.error('Source model folder not found. Run "npm install @vladmandic/face-api" first.');
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
let copied = 0;

for (const file of fs.readdirSync(srcDir)) {
  if (prefixes.some((p) => file.startsWith(p))) {
    fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
    copied += 1;
  }
}

console.log(`Copied ${copied} face recognition model files to public/models.`);
