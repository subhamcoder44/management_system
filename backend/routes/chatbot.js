const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { answerGeneralWithFreeApis } = require('../assistant/freeFallback');

const router = express.Router();

const STOP_WORDS = new Set([
  'find', 'search', 'show', 'get', 'give', 'tell', 'me', 'the', 'a', 'an', 'is', 'are',
  'was', 'were', 'do', 'does', 'did', 'has', 'have', 'had', 'can', 'could', 'would', 'will',
  'details', 'detail', 'info', 'information', 'profile', 'record', 'records', 'data',
  'student', 'students', 'about', 'of', 'for', 'with', 'in', 'on', 'at', 'by', 'from', 'to',
  'who', 'what', 'when', 'where', 'which', 'why', 'how', 'whose', 'please', 'you', 'help',
  'roll', 'no', 'number', 'id', 'reg', 'registration', 'email', 'mail', 'his', 'her', 'their',
  'phone', 'mobile', 'contact', 'address', 'guardian', 'parent', 'dob', 'birth', 'year',
  'blood', 'group', 'semester', 'sem', 'department', 'dept', 'gender', 'batch', 'admission',
  'marks', 'mark', 'result', 'results', 'grade', 'grades', 'score', 'scores', 'percentage',
  'attendance', 'present', 'absent', 'many', 'total', 'count', 'my', 'your', 'our', 'all', 'list',
  'topper', 'toppers', 'top', 'highest', 'lowest', 'best', 'worst', 'weakest',
  'fail', 'fails', 'failing', 'failed', 'pass', 'passes', 'passing', 'passed',
  'average', 'avg', 'rate', 'low', 'short', 'shortage', 'below', 'above', 'under', 'over', 'than',
  'today', 'yesterday', 'ratio', 'mix', 'wise', 'per', 'each',
]);

const SYSTEM_KNOWLEDGE = [
  {
    patterns: [/\b(grade|grading|grade scale|o grade|pass mark|passing mark|fail mark)\b/i],
    reply:
      'Grading Scale:\n• O (Outstanding): 90% – 100%\n• E (Excellent): 80% – 89%\n• A (Very Good): 70% – 79%\n• B (Good): 60% – 69%\n• C (Fair): 50% – 59%\n• D (Pass): 40% – 49%\n• F (Fail): Below 40%',
  },
  {
    patterns: [/\b(minimum attendance|attendance rule|75%|shortage rule|short attendance rule)\b/i],
    reply:
      'Attendance Standard: Students are typically expected to maintain at least 75% attendance across recorded class days. Teachers mark daily attendance from the Attendance page, and students can monitor live percentages on their dashboard.',
  },
  {
    patterns: [/\b(departments?|branches?|streams?|courses offered)\b/i],
    reply:
      'Supported Academic Departments:\n• CST (Computer Science & Technology)\n• ETCE (Electronics & Telecommunication)\n• ECE (Electronics & Communication)\n• EEE (Electrical & Electronics)\n• EE (Electrical Engineering)\n• ME (Mechanical Engineering)\n• CE (Civil Engineering)',
  },
  {
    patterns: [/\b(bulk import|import student|import excel|upload students|excel import|csv import)\b/i],
    reply:
      'To bulk import students: Go to Students (Manage Directory) → click "Import Excel / PDF / CSV" → optionally download the sample .xlsx or .csv template → upload your .xlsx, .csv, or .pdf file to create or update records automatically.',
  },
  {
    patterns: [/\b(upload marks|upload result|import result|bulk result|pdf result|enter marks)\b/i],
    reply:
      'To enter or upload marks: Open "Marks" from the navigation bar. You can manually enter subject marks per student/semester or bulk upload .pdf, .csv, or .xlsx files (with sample templates provided). Grades O/E/A/B/C/D/F are computed automatically.',
  },
  {
    patterns: [/\b(export|download pdf|download excel|transcript|report card)\b/i],
    reply:
      'You can export records in multiple formats:\n• Students: Export your own Profile (PDF / Excel) and Exam Results (PDF / CSV / Excel) from Student Dashboard.\n• Teachers: Export individual profiles, full department directories (PDF / Excel), and per-student grade reports (PDF / CSV / Excel).',
  },
  {
    patterns: [/\b(forgot password|reset password|change password|recover account)\b/i],
    reply:
      'To reset a forgotten password, click "Forgot Password?" on the Student Portal or "Account Recovery" on the Teacher Portal, verify your identity details + math check, and set a new password.',
  },
];

const CS_CONCEPTS = [
  {
    match: /\b(dbms|database management system)\b/i,
    title: 'DBMS (Database Management System)',
    body: 'Software for storing, organizing, querying, and securing structured data (like MySQL in this app). Key concepts include tables/relations, SQL queries, ACID transactions, indexing, and normalization (1NF–BCNF).',
  },
  {
    match: /\bsql\b/i,
    title: 'SQL (Structured Query Language)',
    body: 'Standard language for managing relational databases: DDL (CREATE, ALTER, DROP), DML (SELECT, INSERT, UPDATE, DELETE), and DCL/TCL (GRANT, COMMIT, ROLLBACK).',
  },
  {
    match: /\b(acid|acid properties)\b/i,
    title: 'ACID Properties',
    body: 'Core database transaction guarantees: Atomicity (all-or-nothing), Consistency (valid state transitions), Isolation (concurrent safety), and Durability (persisted after commit).',
  },
  {
    match: /\bnormalization\b/i,
    title: 'Database Normalization',
    body: 'Organizing database tables to reduce redundancy and dependency anomalies — moving through 1NF (atomic values), 2NF (no partial dependency), 3NF (no transitive dependency), and BCNF.',
  },
  {
    match: /\b(operating system|what is os)\b/i,
    title: 'Operating System (OS)',
    body: 'System software managing computer hardware and processes — handling CPU scheduling, memory management (paging/virtual memory), file systems, concurrency/deadlocks, and I/O devices.',
  },
  {
    match: /\b(oop|oops|object oriented)\b/i,
    title: 'Object-Oriented Programming (OOP)',
    body: 'A paradigm built on four pillars: Encapsulation (bundling data & methods), Abstraction (hiding complexity), Inheritance (reusing behavior), and Polymorphism (same interface, different forms).',
  },
  {
    match: /\b(jwt|json web token)\b/i,
    title: 'JWT (JSON Web Token)',
    body: 'A compact, digitally signed token (Header.Payload.Signature) used for stateless authentication and role-based authorization via Authorization: Bearer <token>.',
  },
  {
    match: /\b(rest|rest api|http methods)\b/i,
    title: 'REST API & HTTP',
    body: 'Stateless web architecture over HTTP using resource URLs and standard methods: GET (read), POST (create), PUT/PATCH (update), DELETE (remove), returning JSON status codes (200, 201, 400, 401, 403, 404, 500).',
  },
  {
    match: /\b(tcp|udp|tcp\/ip|osi model|computer networks?)\b/i,
    title: 'Computer Networks',
    body: 'Communication layers (OSI 7 layers / TCP-IP 4 layers). TCP ensures reliable ordered delivery via 3-way handshake; UDP provides fast connectionless transmission for streaming/DNS.',
  },
  {
    match: /\b(data structures?|dsa|algorithms?|big o)\b/i,
    title: 'Data Structures & Algorithms',
    body: 'Ways to organize data (Arrays, Linked Lists, Stacks, Queues, Trees, Graphs, Hash Tables) paired with efficient algorithms analyzed using Big-O time/space complexity.',
  },
];

function calculateGrade(marks, totalMarks = 100) {
  const pct = totalMarks > 0 ? (marks / totalMarks) * 100 : 0;
  if (pct >= 90) return 'O';
  if (pct >= 80) return 'E';
  if (pct >= 70) return 'A';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

/**
 * Safely evaluate basic arithmetic expressions (+, -, *, /, parentheses, decimals) without eval().
 */
function evaluateSafeMath(expr) {
  const clean = expr.replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/().]+$/.test(clean)) return null;
  let pos = 0;

  function parseExpression() {
    let val = parseTerm();
    while (pos < clean.length && (clean[pos] === '+' || clean[pos] === '-')) {
      const op = clean[pos++];
      const rhs = parseTerm();
      if (val === null || rhs === null) return null;
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm() {
    let val = parseFactor();
    while (pos < clean.length && (clean[pos] === '*' || clean[pos] === '/')) {
      const op = clean[pos++];
      const rhs = parseFactor();
      if (val === null || rhs === null) return null;
      if (op === '/' && rhs === 0) return null;
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }

  function parseFactor() {
    if (pos >= clean.length) return null;
    if (clean[pos] === '-') {
      pos++;
      const v = parseFactor();
      return v === null ? null : -v;
    }
    if (clean[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (clean[pos] === '(') {
      pos++;
      const v = parseExpression();
      if (clean[pos] !== ')') return null;
      pos++;
      return v;
    }
    const start = pos;
    let seenDot = false;
    while (pos < clean.length && ((clean[pos] >= '0' && clean[pos] <= '9') || clean[pos] === '.')) {
      if (clean[pos] === '.') {
        if (seenDot) return null;
        seenDot = true;
      }
      pos++;
    }
    if (start === pos) return null;
    const num = Number(clean.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const result = parseExpression();
  if (pos !== clean.length || result === null || !Number.isFinite(result)) return null;
  return Number.isInteger(result) ? result : Number(result.toFixed(4));
}

function tryAnswerGeneralQuestion(rawMessage, role, user) {
  const text = String(rawMessage || '').trim();
  const lower = text.toLowerCase();

  // Polite conversational endings / identity
  if (/^(thanks?|thank you|thx|tysm|appreciated)\b/i.test(lower)) {
    return {
      reply: "You're welcome! Let me know if you need anything else about students, results, attendance, or system features.",
      students: [],
      suggestions: role === 'teacher' ? ['Total students', 'Topper in Sem 4', 'Low attendance'] : ['My results', 'My attendance', 'Grading scale'],
    };
  }
  if (/^(bye|goodbye|see you|exit|quit)\b/i.test(lower)) {
    return {
      reply: 'Goodbye! Open me anytime when you need quick student insights or answers.',
      students: [],
    };
  }
  if (/\b(who are you|what are you|your name|what can you do|capabilities)\b/i.test(lower)) {
    return {
      reply: role === 'teacher'
        ? `I'm the Campus AI Assistant for ${user?.department || 'your'} department. I can:\n• Find students by name, roll, reg no, email, phone, semester, blood group, gender, or admission year\n• Show toppers, averages, failing students & subject marks\n• Check low attendance (<75%) & daily attendance\n• Answer grading, import/export, CS concept, date/time & math questions!`
        : "I'm your Campus AI Assistant! I can:\n• Show your profile, roll/reg no, guardian & blood group\n• Check your subject marks, overall percentage, highest/lowest scores & pass status\n• Check your attendance %, absences & whether you meet 75%\n• Answer grading, export, date/time, calculator & CS study questions!",
      students: [],
      suggestions: role === 'teacher'
        ? ['Total students', 'Topper in Sem 4', 'Low attendance', 'Grading scale']
        : ['My percentage', 'My marks in DBMS', 'Am I below 75% attendance?', 'Grading scale'],
    };
  }

  // Date & Time
  if (/\b(today'?s date|what date|current date|what day is|current time|what time)\b/i.test(lower) && !/\battendance\b/i.test(lower)) {
    const now = new Date();
    const formatted = now.toLocaleString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
    return {
      reply: `Current system date & time: ${formatted}.`,
      students: [],
    };
  }

  // Percentage helper: "percentage of 425 out of 500" or "425/500 percentage"
  const pctMatch =
    lower.match(/(?:percentage|percent|grade)\s+(?:of|for)?\s*(\d+(?:\.\d+)?)\s*(?:out of|\/|of)\s*(\d+(?:\.\d+)?)/i) ||
    lower.match(/(\d+(?:\.\d+)?)\s*(?:out of|\/)\s*(\d+(?:\.\d+)?)\s*(?:percentage|percent|to grade|grade)/i);
  if (pctMatch) {
    const scored = Number(pctMatch[1]);
    const total = Number(pctMatch[2]);
    if (total > 0) {
      const pct = ((scored / total) * 100).toFixed(2);
      const grade = calculateGrade(scored, total);
      return {
        reply: `${scored} / ${total} = ${pct}% (Grade: ${grade}).`,
        students: [],
      };
    }
  }

  // Pure or natural-language math expression: "what is 25 * 14", "calculate (120 + 80) / 2"
  const mathStripped = lower
    .replace(/^(?:calculate|compute|solve|eval(?:uate)?|what is|what's|whats|find)\s+/i, '')
    .replace(/[?=]+$/g, '')
    .trim();
  if (/^[0-9+\-*/().\s]+$/.test(mathStripped) && /[+\-*/]/.test(mathStripped)) {
    const res = evaluateSafeMath(mathStripped);
    if (res !== null) {
      return {
        reply: `${mathStripped} = ${res}`,
        students: [],
      };
    }
  }

  // System knowledge FAQs
  for (const item of SYSTEM_KNOWLEDGE) {
    if (item.patterns.some((p) => p.test(lower))) {
      return {
        reply: item.reply,
        students: [],
      };
    }
  }

  // CS / Academic conceptual Q&A (trigger only when phrased as a question/explanation, not bare words like "DBMS" in "marks in DBMS")
  const looksLikeConceptQuestion = /\b(what is|define|explain|meaning of|tell me about)\b/i.test(lower);
  if (looksLikeConceptQuestion && !/\b(student|students|my|roll|cst|etce|ece|eee|ee|me|ce|sem|semester|marks|result|attendance)\b/i.test(lower)) {
    for (const c of CS_CONCEPTS) {
      if (c.match.test(lower)) {
        return {
          reply: `${c.title}:\n${c.body}`,
          students: [],
        };
      }
    }
  }

  return null;
}

async function tryExternalAIFallback(question, contextHint) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `You are a helpful, concise Student Management System assistant. ${contextHint}\nUser question: ${question}\nKeep answer under 120 words.`,
              }],
            }],
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim()) return text.trim();
      }
    } catch {
      // Fall through cleanly if external AI is unreachable
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: `You are a concise Student Management System assistant. ${contextHint} Keep replies under 120 words.` },
            { role: 'user', content: question },
          ],
          max_tokens: 220,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text && text.trim()) return text.trim();
      }
    } catch {
      // Fall through cleanly
    }
  }

  // Free keyless OpenAI-compatible Pollinations + Wikipedia/DuckDuckGo fallback
  if (String(process.env.LLM_FREE_ENABLED ?? 'true').toLowerCase() !== 'false') {
    try {
      const resp = await fetch(process.env.LLM_FREE_URL || 'https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.LLM_FREE_MODEL || 'openai',
          messages: [
            { role: 'system', content: `You are Nexa, a helpful Student Management & General Assistant. ${contextHint} Keep replies concise and accurate.` },
            { role: 'user', content: question },
          ],
          max_tokens: 300,
          temperature: 0.2,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text && text.trim()) return text.trim();
      }
    } catch {
      // Fall through to free knowledge APIs
    }

    const freeKnowledge = await answerGeneralWithFreeApis(question);
    if (freeKnowledge) return freeKnowledge;
  }

  return null;
}

function extractFilters(rawMessage) {
  const text = String(rawMessage || '').trim();
  const lower = text.toLowerCase();

  const isGreeting = /^(hi|hello|hey|hii|menu)\b/i.test(lower);
  const wantsCount = /\b(how many|count|total|summary|stats|number of|breakdown)\b/i.test(lower);
  const wantsResults = /\b(marks?|results?|grades?|scores?|topper|highest|lowest|fail(?:ing|ed)?|pass(?:ed|ing)?|percentage|avg|average|gpa|sgpa|weakest)\b/i.test(lower);
  const wantsAttendance = /\b(attendance|present|absent|shortage|below 75|low attendance)\b/i.test(lower);

  // Extract blood group e.g. O+, AB-, B+
  let bloodGroup = null;
  const bgMatch = text.match(/(?:^|\s|\b)((?:AB|A|B|O)[+-])(?=\s|$|[.,!?])/i);
  if (bgMatch) {
    bloodGroup = bgMatch[1].toUpperCase();
  }

  // Extract semester e.g. "sem 4", "semester 6", "4th sem", "s4"
  let semester = null;
  const semMatch =
    lower.match(/\b(?:sem(?:ester)?\.?\s*[-:]?\s*|s)([1-8])\b/i) ||
    lower.match(/\b([1-8])(?:st|nd|rd|th)?\s*sem(?:ester)?\b/i);
  if (semMatch) {
    semester = parseInt(semMatch[1], 10);
  }

  // Extract grade e.g. "grade O", "grade F"
  let gradeFilter = null;
  const gradeMatch = lower.match(/\bgrade\s+([oeabcdf])\b/i);
  if (gradeMatch) {
    gradeFilter = gradeMatch[1].toUpperCase();
  }

  // Extract admission year e.g. "2024 batch", "admitted in 2023", "admission 2024"
  let admissionYear = null;
  const yearMatch = lower.match(/\b(?:batch|admitted(?:\s+in)?|admission(?:\s+year)?)\s*(20\d{2})\b/i);
  if (yearMatch) {
    admissionYear = parseInt(yearMatch[1], 10);
  }

  // Extract gender
  let gender = null;
  if (/\bfemale\b|\bgirls?\b/i.test(lower)) gender = 'Female';
  else if (/\bmale\b|\bboys?\b/i.test(lower)) gender = 'Male';

  // Extract subject hint e.g. "marks in DBMS" / "DBMS marks"
  let subjectHint = null;
  const subjInMatch = text.match(/\b(?:in|for)\s+([a-zA-Z][a-zA-Z0-9\s.&-]{1,30}?)(?:\?|$|,|\s+sem)/i);
  if (subjInMatch) {
    const candidate = subjInMatch[1].trim();
    if (
      !/^(sem|semester|cst|etce|ece|eee|ee|me|ce|dept|department|my|all|\d)/i.test(candidate) &&
      !/\d/.test(candidate) // skip roll/reg numbers like CST001
    ) {
      subjectHint = candidate;
    }
  }

  // Clean search terms after stripping extracted tokens, possessives ('s), & filler words
  let cleaned = text.replace(/['’]s\b/gi, ' ');
  if (bloodGroup) cleaned = cleaned.replace(new RegExp(bloodGroup.replace('+', '\\+'), 'gi'), ' ');
  if (semMatch) cleaned = cleaned.replace(semMatch[0], ' ');
  if (gradeMatch) cleaned = cleaned.replace(gradeMatch[0], ' ');
  if (yearMatch) cleaned = cleaned.replace(yearMatch[0], ' ');
  if (gender) cleaned = cleaned.replace(/\b(female|male|girls?|boys?)\b/gi, ' ');

  const searchTerms = cleaned
    .replace(/[?,!]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !STOP_WORDS.has(t.toLowerCase()));

  const searchQuery = searchTerms.join(' ').trim();

  // Detect requested specific attribute for concise reply highlight
  let focusField = null;
  if (/\b(phone|mobile|contact)\b/i.test(lower)) focusField = 'phone';
  else if (/\b(email|mail)\b/i.test(lower)) focusField = 'email';
  else if (/\b(guardian|parent|father|mother)\b/i.test(lower)) focusField = 'guardian';
  else if (/\b(address|city|location)\b/i.test(lower)) focusField = 'address';
  else if (/\b(dob|birth)\b/i.test(lower)) focusField = 'dob';
  else if (/\b(blood)\b/i.test(lower)) focusField = 'blood_group';
  else if (/\b(roll)\b/i.test(lower)) focusField = 'roll_no';
  else if (/\b(reg(?:istration)?)\b/i.test(lower)) focusField = 'registration_no';
  else if (/\b(semester|sem)\b/i.test(lower) && !semester) focusField = 'semester';
  else if (/\b(department|dept|branch)\b/i.test(lower)) focusField = 'department';

  return {
    isGreeting,
    wantsCount,
    wantsResults,
    wantsAttendance,
    bloodGroup,
    semester,
    gradeFilter,
    admissionYear,
    gender,
    subjectHint,
    searchQuery,
    focusField,
  };
}

function formatDateReadable(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return String(dob).slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function serializeStudent(s) {
  return {
    id: s.id,
    name: s.name,
    roll_no: s.roll_no,
    registration_no: s.registration_no,
    department: s.department,
    semester: s.semester,
    gender: s.gender,
    dob: formatDateReadable(s.dob),
    phone: s.phone,
    email: s.email,
    address: s.address,
    guardian_name: s.guardian_name,
    guardian_phone: s.guardian_phone,
    blood_group: s.blood_group,
    admission_year: s.admission_year,
    photo: s.photo,
  };
}

// POST /api/chatbot/query
router.post('/query', authenticate, async (req, res) => {
  try {
    const rawMessage = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      return res.status(400).json({ message: 'Please enter a question or student name/roll number.' });
    }

    const lower = rawMessage.toLowerCase();
    const filters = extractFilters(rawMessage);

    // 1) Universal conversational, math, date/time, system FAQ & CS concept Q&A
    const generalReply = tryAnswerGeneralQuestion(rawMessage, req.user.role, req.user);
    if (generalReply) {
      return res.json(generalReply);
    }

    // ── STUDENT SELF-SERVICE ASSISTANT ──────────────────────────────────────
    if (req.user.role === 'student') {
      if (filters.isGreeting) {
        return res.json({
          reply: 'Hi! I can answer questions about your profile, exam marks, percentage, attendance, grading scale, exports, math, or CS topics.',
          students: [],
          suggestions: ['My profile', 'My percentage', 'My attendance', 'Grading scale'],
        });
      }

      const [rows] = await pool.query(
        'SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students WHERE id = ?',
        [req.user.id]
      );
      if (!rows.length) {
        return res.status(404).json({ message: 'Student profile not found.' });
      }
      const student = serializeStudent(rows[0]);

      // Subject-specific or analytics questions on marks
      if (filters.wantsResults) {
        const [results] = await pool.query(
          'SELECT id, semester, subject_name, marks, total_marks, grade FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
          [req.user.id]
        );
        if (!results.length) {
          return res.json({
            reply: 'No academic results are recorded for your profile yet.',
            students: [{ ...student, results: [] }],
            suggestions: ['My attendance', 'My profile'],
          });
        }

        // Filter by subject hint if present (e.g., "marks in DBMS")
        if (filters.subjectHint) {
          const hint = filters.subjectHint.toLowerCase();
          const matched = results.filter((r) => r.subject_name.toLowerCase().includes(hint));
          if (matched.length) {
            const summary = matched
              .map((r) => `${r.subject_name} (Sem ${r.semester}): ${r.marks}/${r.total_marks} (Grade ${r.grade})`)
              .join('\n');
            return res.json({
              reply: `Here ${matched.length === 1 ? 'is your score' : 'are your scores'}:\n${summary}`,
              students: [{ ...student, results: matched }],
              suggestions: ['My percentage', 'My attendance'],
            });
          }
        }

        const totalScored = results.reduce((sum, r) => sum + Number(r.marks || 0), 0);
        const totalMax = results.reduce((sum, r) => sum + Number(r.total_marks || 100), 0);
        const pct = totalMax > 0 ? ((totalScored / totalMax) * 100).toFixed(2) : '0.00';
        const sortedByPct = [...results].sort(
          (a, b) => b.marks / (b.total_marks || 100) - a.marks / (a.total_marks || 100)
        );
        const best = sortedByPct[0];
        const weakest = sortedByPct[sortedByPct.length - 1];
        const failing = results.filter((r) => r.grade === 'F');

        let reply = `You have ${results.length} recorded subject result${results.length === 1 ? '' : 's'} — Overall: ${totalScored}/${totalMax} (${pct}%).`;
        if (/\b(highest|best|top)\b/i.test(lower)) {
          reply = `Your highest score is in ${best.subject_name} (Sem ${best.semester}): ${best.marks}/${best.total_marks} (Grade ${best.grade}).`;
        } else if (/\b(lowest|weakest|worst)\b/i.test(lower)) {
          reply = `Your lowest score is in ${weakest.subject_name} (Sem ${weakest.semester}): ${weakest.marks}/${weakest.total_marks} (Grade ${weakest.grade}).`;
        } else if (/\b(fail|failing|failed|pass|passed|status)\b/i.test(lower)) {
          reply = failing.length
            ? `You have ${failing.length} subject(s) below passing marks: ${failing.map((r) => `${r.subject_name} (${r.marks}/${r.total_marks})`).join(', ')}.`
            : `Great job! You have passed all ${results.length} recorded subjects with ${pct}% overall.`;
        }

        return res.json({
          reply,
          students: [{ ...student, results }],
          suggestions: ['My highest mark', 'My attendance', 'My profile'],
        });
      }

      // Attendance questions
      if (filters.wantsAttendance) {
        const [attRows] = await pool.query(
          'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC',
          [req.user.id]
        );
        const total = attRows.length;
        const present = attRows.filter((r) => r.status === 'Present').length;
        const absent = total - present;
        const pctNum = total > 0 ? (present / total) * 100 : 0;
        const percentage = pctNum.toFixed(2);

        let reply = total
          ? `Your attendance is ${percentage}% (${present} present out of ${total} days).`
          : 'No attendance records found for your profile yet.';

        if (total > 0 && /\b(short|below|75|safe|requirement|enough|miss|recover)\b/i.test(lower)) {
          if (pctNum >= 75) {
            const canMiss = Math.floor((present - 0.75 * total) / 0.75);
            reply = `Yes, you meet the 75% attendance requirement at ${percentage}% (${present}/${total} days).${canMiss > 0 ? ` You could miss up to ${canMiss} class(es) and stay ≥75%.` : ' Keep attending to stay safe!'}`;
          } else {
            const needed = Math.ceil((0.75 * total - present) / 0.25);
            reply = `Your attendance is ${percentage}% (${present}/${total} days), which is below 75%. Attending the next ${needed} consecutive class(es) will bring you to 75%.`;
          }
        } else if (total > 0 && /\b(absent|missed|leave)\b/i.test(lower)) {
          const absentDates = attRows
            .filter((r) => r.status === 'Absent')
            .slice(0, 5)
            .map((r) => formatDateReadable(r.date));
          reply = absent === 0
            ? `You have 0 absent days across ${total} recorded class(es)!`
            : `You were absent for ${absent} of ${total} day(s).${absentDates.length ? ` Recent absent date(s): ${absentDates.join(', ')}.` : ''}`;
        }

        return res.json({
          reply,
          students: [{
            ...student,
            attendanceSummary: { total, present, absent, percentage },
          }],
          suggestions: ['My percentage', 'My results', 'My profile'],
        });
      }

      // Specific own-profile field question
      if (filters.focusField) {
        const fieldMap = {
          phone: `Your registered phone number is ${student.phone || 'not provided'}.`,
          email: `Your registered email is ${student.email}.`,
          guardian: `Your guardian is ${student.guardian_name || 'not provided'}${student.guardian_phone ? ` (${student.guardian_phone})` : ''}.`,
          address: `Your registered address is ${student.address || 'not provided'}.`,
          dob: `Your date of birth on record is ${student.dob || 'not provided'}.`,
          blood_group: `Your blood group is ${student.blood_group || 'not provided'}.`,
          roll_no: `Your roll number is ${student.roll_no}.`,
          registration_no: `Your registration number is ${student.registration_no}.`,
          semester: `You are currently in Semester ${student.semester}.`,
          department: `Your department is ${student.department}.`,
        };
        if (fieldMap[filters.focusField]) {
          return res.json({
            reply: fieldMap[filters.focusField],
            students: [student],
            suggestions: ['My results', 'My attendance'],
          });
        }
      }

      // Optional external AI for truly general non-campus questions when no student search intent applies
      const looksLikeOwnQuery = /\b(my|me|i|am|profile|who am i|find|show|roll|reg)\b/i.test(lower);
      if (!looksLikeOwnQuery) {
        const aiText = await tryExternalAIFallback(rawMessage, `User is student ${student.name} (${student.department}, Sem ${student.semester}).`);
        if (aiText) {
          return res.json({ reply: aiText, students: [] });
        }
      }

      // Check if asking about someone else -> politely remind privacy while keeping own card returned
      const askingOtherPerson =
        filters.searchQuery &&
        !student.name.toLowerCase().includes(filters.searchQuery.toLowerCase()) &&
        !student.roll_no.toLowerCase().includes(filters.searchQuery.toLowerCase());

      return res.json({
        reply: askingOtherPerson
          ? `For privacy, student accounts can only access their own academic records. Here are your registered details, ${student.name}:`
          : `Here are your registered student details, ${student.name}:`,
        students: [student],
        suggestions: ['My results', 'My attendance', 'My percentage'],
      });
    }

    // ── TEACHER / ADMIN ASSISTANT ───────────────────────────────────────────
    if (req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const teacherDept = req.user.department || '';

    if (filters.isGreeting) {
      return res.json({
        reply: `Hello ${req.user.name || 'Teacher'}! Ask me any question about${teacherDept ? ` ${teacherDept}` : ''} students, marks, toppers, failing students, attendance shortages, stats, grading rules, exports, math, or CS topics.`,
        students: [],
        suggestions: [
          'Total students',
          'Topper in Sem 4',
          'Low attendance',
          'Grading scale',
        ],
      });
    }

    // Department Breakdown Queries (Semester / Gender / Blood Group)
    if (/\b(semester breakdown|semester stats|per semester|semester wise|semester-wise)\b/i.test(lower)) {
      const sql = teacherDept
        ? 'SELECT semester, COUNT(*) as count FROM students WHERE department = ? GROUP BY semester ORDER BY semester ASC'
        : 'SELECT semester, COUNT(*) as count FROM students GROUP BY semester ORDER BY semester ASC';
      const [semRows] = await pool.query(sql, teacherDept ? [teacherDept] : []);
      if (!semRows.length) {
        return res.json({ reply: `No semester data found${teacherDept ? ` in ${teacherDept}` : ''}.`, students: [] });
      }
      const lines = semRows.map((r) => `• Semester ${r.semester}: ${r.count} student${r.count === 1 ? '' : 's'}`);
      return res.json({
        reply: `Semester Breakdown${teacherDept ? ` (${teacherDept})` : ''}:\n${lines.join('\n')}`,
        students: [],
        suggestions: ['Gender breakdown', 'Total students', 'Low attendance'],
      });
    }

    if (/\b(gender breakdown|gender ratio|gender mix|gender stats)\b/i.test(lower)) {
      const sql = teacherDept
        ? 'SELECT IFNULL(gender, "Unspecified") as label, COUNT(*) as count FROM students WHERE department = ? GROUP BY gender'
        : 'SELECT IFNULL(gender, "Unspecified") as label, COUNT(*) as count FROM students GROUP BY gender';
      const [gRows] = await pool.query(sql, teacherDept ? [teacherDept] : []);
      const lines = gRows.map((r) => `• ${r.label}: ${r.count}`);
      return res.json({
        reply: `Gender Breakdown${teacherDept ? ` (${teacherDept})` : ''}:\n${lines.join('\n') || 'No records yet.'}`,
        students: [],
      });
    }

    // Teacher Analytics: Topper / Highest Marks / Failing Students / Grade Filter / Subject Stats (when no specific roll/name search)
    const isAggregateAcademicQuery =
      !filters.searchQuery &&
      (
        /\b(topper|top scorers?|highest marks?|best marks?|fail(?:ing|ed)?|below 40|average marks?|avg marks?|pass percentage|pass rate)\b/i.test(lower) ||
        Boolean(filters.gradeFilter)
      );

    if (isAggregateAcademicQuery) {
      const rWhere = [];
      const rParams = [];
      if (teacherDept) {
        rWhere.push('s.department = ?');
        rParams.push(teacherDept);
      }
      if (filters.semester) {
        rWhere.push('r.semester = ?');
        rParams.push(filters.semester);
      }
      if (filters.subjectHint) {
        rWhere.push('r.subject_name LIKE ?');
        rParams.push(`%${filters.subjectHint}%`);
      }

      if (/\b(fail(?:ing|ed)?|below 40)\b/i.test(lower) || filters.gradeFilter) {
        const targetGrade = filters.gradeFilter || 'F';
        rWhere.push('r.grade = ?');
        rParams.push(targetGrade);
        const [gradeRows] = await pool.query(
          `SELECT s.id, s.name, s.roll_no, s.department, s.semester, r.subject_name, r.marks, r.total_marks, r.grade
           FROM results r JOIN students s ON s.id = r.student_id
           WHERE ${rWhere.join(' AND ')}
           ORDER BY r.marks DESC LIMIT 10`,
          rParams
        );
        if (!gradeRows.length) {
          return res.json({
            reply: `No students found with Grade ${targetGrade}${teacherDept ? ` in ${teacherDept}` : ''}${filters.semester ? ` (Sem ${filters.semester})` : ''}.`,
            students: [],
          });
        }
        const list = gradeRows.map((x) => `• ${x.name} (${x.roll_no}) — ${x.subject_name}: ${x.marks}/${x.total_marks} (${x.grade})`);
        return res.json({
          reply: `Students with Grade ${targetGrade}${teacherDept ? ` in ${teacherDept}` : ''}:\n${list.join('\n')}`,
          students: [],
        });
      }

      if (/\b(average|avg|pass percentage|pass rate)\b/i.test(lower)) {
        const wherePart = rWhere.length ? `WHERE ${rWhere.join(' AND ')}` : '';
        const [[statsRow]] = await pool.query(
          `SELECT COUNT(*) as entries, AVG((r.marks / NULLIF(r.total_marks, 0)) * 100) as avgPct,
                  SUM(CASE WHEN r.grade != 'F' THEN 1 ELSE 0 END) as passed
           FROM results r JOIN students s ON s.id = r.student_id ${wherePart}`,
          rParams
        );
        if (!statsRow || !statsRow.entries) {
          return res.json({
            reply: `No marks recorded yet${teacherDept ? ` for ${teacherDept}` : ''}.`,
            students: [],
          });
        }
        const avgPct = Number(statsRow.avgPct || 0).toFixed(2);
        const passRate = ((statsRow.passed / statsRow.entries) * 100).toFixed(1);
        return res.json({
          reply: `Results Summary${teacherDept ? ` (${teacherDept})` : ''}${filters.semester ? `, Sem ${filters.semester}` : ''}:\n• Entries: ${statsRow.entries}\n• Average Score: ${avgPct}%\n• Pass Rate: ${passRate}%`,
          students: [],
        });
      }

      // Topper / Highest marks
      const wherePart = rWhere.length ? `WHERE ${rWhere.join(' AND ')}` : '';
      const [topRows] = await pool.query(
        `SELECT s.id, s.name, s.roll_no, s.semester,
                SUM(r.marks) as scored, SUM(r.total_marks) as maxTotal,
                ROUND((SUM(r.marks) / NULLIF(SUM(r.total_marks), 0)) * 100, 2) as pct
         FROM results r JOIN students s ON s.id = r.student_id
         ${wherePart}
         GROUP BY s.id, s.name, s.roll_no, s.semester
         ORDER BY pct DESC, scored DESC LIMIT 5`,
        rParams
      );
      if (!topRows.length) {
        return res.json({
          reply: `No exam results recorded yet${teacherDept ? ` in ${teacherDept}` : ''}.`,
          students: [],
        });
      }
      const lines = topRows.map((t, idx) => `${idx + 1}. ${t.name} (${t.roll_no}, Sem ${t.semester}) — ${t.scored}/${t.maxTotal} (${t.pct}%)`);
      return res.json({
        reply: `Top Scorer${topRows.length > 1 ? 's' : ''}${teacherDept ? ` in ${teacherDept}` : ''}${filters.semester ? ` (Sem ${filters.semester})` : ''}:\n${lines.join('\n')}`,
        students: [],
      });
    }

    // Teacher Analytics: Low Attendance (<75%) or Today's / Dated Attendance Summary
    if (
      !filters.searchQuery &&
      filters.wantsAttendance &&
      /\b(low|short|below|today|absent)\b/i.test(lower)
    ) {
      if (/\b(today|yesterday)\b/i.test(lower) || /\b\d{4}-\d{2}-\d{2}\b/.test(lower)) {
        const dateMatch = rawMessage.match(/\b(\d{4}-\d{2}-\d{2})\b/);
        let targetDate = dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10);
        if (!dateMatch && /\byesterday\b/i.test(lower)) {
          const y = new Date();
          y.setDate(y.getDate() - 1);
          targetDate = y.toISOString().slice(0, 10);
        }
        const aWhere = ['a.date = ?'];
        const aParams = [targetDate];
        if (teacherDept) {
          aWhere.push('s.department = ?');
          aParams.push(teacherDept);
        }
        if (filters.semester) {
          aWhere.push('s.semester = ?');
          aParams.push(filters.semester);
        }
        const [dayRows] = await pool.query(
          `SELECT s.name, s.roll_no, a.status
           FROM attendance a JOIN students s ON s.id = a.student_id
           WHERE ${aWhere.join(' AND ')}`,
          aParams
        );
        if (!dayRows.length) {
          return res.json({
            reply: `No attendance was recorded on ${targetDate}${teacherDept ? ` for ${teacherDept}` : ''}.`,
            students: [],
          });
        }
        const presentCount = dayRows.filter((r) => r.status === 'Present').length;
        const absentList = dayRows.filter((r) => r.status === 'Absent');
        return res.json({
          reply: `Attendance on ${targetDate}${teacherDept ? ` (${teacherDept})` : ''}:\n• Present: ${presentCount}/${dayRows.length}\n• Absent: ${absentList.length}${absentList.length ? ` (${absentList.slice(0, 8).map((a) => `${a.name} (${a.roll_no})`).join(', ')})` : ''}`,
          students: [],
        });
      }

      // Low attendance (< 75%)
      const lWhere = [];
      const lParams = [];
      if (teacherDept) {
        lWhere.push('s.department = ?');
        lParams.push(teacherDept);
      }
      if (filters.semester) {
        lWhere.push('s.semester = ?');
        lParams.push(filters.semester);
      }
      const lWhereSql = lWhere.length ? `WHERE ${lWhere.join(' AND ')}` : '';
      const [lowRows] = await pool.query(
        `SELECT s.id, s.name, s.roll_no, s.semester,
                COUNT(a.id) as totalDays,
                SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as presentDays,
                ROUND((SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) / COUNT(a.id)) * 100, 1) as pct
         FROM attendance a JOIN students s ON s.id = a.student_id
         ${lWhereSql}
         GROUP BY s.id, s.name, s.roll_no, s.semester
         HAVING pct < 75
         ORDER BY pct ASC LIMIT 10`,
        lParams
      );
      if (!lowRows.length) {
        return res.json({
          reply: `Good news! No students are below 75% attendance${teacherDept ? ` in ${teacherDept}` : ''}${filters.semester ? ` (Sem ${filters.semester})` : ''}.`,
          students: [],
        });
      }
      const lines = lowRows.map((x) => `• ${x.name} (${x.roll_no}, Sem ${x.semester}): ${x.pct}% (${x.presentDays}/${x.totalDays})`);
      return res.json({
        reply: `Students below 75% attendance${teacherDept ? ` in ${teacherDept}` : ''}:\n${lines.join('\n')}`,
        students: [],
      });
    }

    const where = [];
    const params = [];

    if (teacherDept) {
      where.push('department = ?');
      params.push(teacherDept);
    }
    if (filters.semester) {
      where.push('semester = ?');
      params.push(filters.semester);
    }
    if (filters.bloodGroup) {
      where.push('UPPER(blood_group) = ?');
      params.push(filters.bloodGroup);
    }
    if (filters.gender) {
      where.push('LOWER(gender) = ?');
      params.push(filters.gender.toLowerCase());
    }
    if (filters.admissionYear) {
      where.push('admission_year = ?');
      params.push(filters.admissionYear);
    }
    if (filters.searchQuery) {
      const like = `%${filters.searchQuery}%`;
      where.push('(name LIKE ? OR roll_no LIKE ? OR registration_no LIKE ? OR email LIKE ? OR phone LIKE ? OR guardian_name LIKE ?)');
      params.push(like, like, like, like, like, like);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // Count / summary query when no specific person search string was given (or explicitly asking count)
    if (filters.wantsCount && !filters.searchQuery) {
      const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM students ${whereSql}`, params);
      const parts = [];
      if (teacherDept) parts.push(`${teacherDept} department`);
      if (filters.semester) parts.push(`Semester ${filters.semester}`);
      if (filters.bloodGroup) parts.push(`blood group ${filters.bloodGroup}`);
      if (filters.gender) parts.push(filters.gender);
      if (filters.admissionYear) parts.push(`${filters.admissionYear} batch`);
      const scope = parts.length ? ` in ${parts.join(', ')}` : '';

      const [previewRows] = await pool.query(
        `SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students ${whereSql} ORDER BY name ASC LIMIT 5`,
        params
      );

      return res.json({
        reply: `There ${total === 1 ? 'is' : 'are'} ${total} student${total === 1 ? '' : 's'}${scope}.`,
        total,
        students: previewRows.map(serializeStudent),
        suggestions: ['Sem 4 students', 'Topper in Sem 4', 'Low attendance', 'Semester breakdown'],
      });
    }

    // Require at least one filter or search term (avoid dumping DB on random questions; try external AI first!)
    const wantsAll = /\b(all|list)\b/i.test(rawMessage) && !filters.searchQuery;
    if (!filters.semester && !filters.bloodGroup && !filters.gender && !filters.admissionYear && !filters.searchQuery && !wantsAll) {
      const aiText = await tryExternalAIFallback(rawMessage, `User is a ${teacherDept || 'faculty'} teacher.`);
      if (aiText) {
        return res.json({ reply: aiText, students: [] });
      }
      return res.json({
        reply: 'I can help find any student (name, roll no, reg no, email, phone, Sem 1–8, blood group), show toppers/failing students/low attendance, or answer grading, export, date/time, calculator, and CS questions!',
        students: [],
        suggestions: ['Total students', 'Topper in Sem 4', 'Low attendance', 'Grading scale'],
      });
    }

    let [rows] = await pool.query(
      `SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students ${whereSql} ORDER BY name ASC LIMIT 10`,
      params
    );

    // If full multi-word query didn't hit a student and looks like a general question, try external AI before returning 0 students
    if (!rows.length && filters.searchQuery) {
      const seemsGeneralQuestion = /\b(what|why|how|who invented|explain|capital|when was|define)\b/i.test(lower);
      if (seemsGeneralQuestion) {
        const aiText = await tryExternalAIFallback(rawMessage, `User is a ${teacherDept || 'faculty'} teacher.`);
        if (aiText) {
          return res.json({ reply: aiText, students: [] });
        }
      }
      return res.json({
        reply: `No matching students found${teacherDept ? ` in ${teacherDept} department` : ''} for "${rawMessage}".`,
        students: [],
        suggestions: ['Total students', 'All students', 'Topper in Sem 4'],
      });
    }

    if (!rows.length) {
      return res.json({
        reply: `No matching students found${teacherDept ? ` in ${teacherDept} department` : ''} for "${rawMessage}".`,
        students: [],
        suggestions: ['Total students', 'All students'],
      });
    }

    const students = rows.map(serializeStudent);

    // Attach results or attendance if requested and matches are focused (<= 3 students)
    if (filters.wantsResults && students.length <= 3) {
      for (const st of students) {
        const [resRows] = await pool.query(
          'SELECT id, semester, subject_name, marks, total_marks, grade FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
          [st.id]
        );
        st.results = resRows;
      }
      const first = students[0];
      const reply =
        students.length === 1
          ? first.results.length
            ? `Found ${first.name} (${first.roll_no}) with ${first.results.length} result record${first.results.length === 1 ? '' : 's'}:`
            : `Found ${first.name} (${first.roll_no}), but no marks have been entered yet.`
          : `Found ${students.length} matching students and their results:`;

      return res.json({ reply, students });
    }

    if (filters.wantsAttendance && students.length <= 3) {
      for (const st of students) {
        const [attRows] = await pool.query(
          'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC',
          [st.id]
        );
        const total = attRows.length;
        const present = attRows.filter((r) => r.status === 'Present').length;
        const percentage = total > 0 ? ((present / total) * 100).toFixed(2) : '0.00';
        st.attendanceSummary = { total, present, absent: total - present, percentage };
      }
      const first = students[0];
      return res.json({
        reply:
          students.length === 1
            ? `${first.name} (${first.roll_no}) has ${first.attendanceSummary.percentage}% attendance (${first.attendanceSummary.present}/${first.attendanceSummary.total} days).`
            : `Attendance summary for ${students.length} matching students:`,
        students,
      });
    }

    // Highlight specific field if single student matched
    if (students.length === 1 && filters.focusField) {
      const s = students[0];
      let detailText = '';
      if (filters.focusField === 'phone') detailText = `Phone: ${s.phone || 'Not provided'}`;
      else if (filters.focusField === 'email') detailText = `Email: ${s.email}`;
      else if (filters.focusField === 'guardian') {
        detailText = `Guardian: ${s.guardian_name || 'N/A'}${s.guardian_phone ? ` (${s.guardian_phone})` : ''}`;
      } else if (filters.focusField === 'address') detailText = `Address: ${s.address || 'Not provided'}`;
      else if (filters.focusField === 'dob') detailText = `Date of Birth: ${s.dob || 'Not provided'}`;
      else if (filters.focusField === 'blood_group') detailText = `Blood Group: ${s.blood_group || 'Not provided'}`;
      else if (filters.focusField === 'roll_no') detailText = `Roll Number: ${s.roll_no}`;
      else if (filters.focusField === 'registration_no') detailText = `Registration No: ${s.registration_no}`;
      else if (filters.focusField === 'semester') detailText = `Semester: ${s.semester}`;
      else if (filters.focusField === 'department') detailText = `Department: ${s.department}`;

      return res.json({
        reply: `${s.name} (${s.roll_no}) — ${detailText}`,
        students,
      });
    }

    const [[{ totalMatch }]] = await pool.query(`SELECT COUNT(*) as totalMatch FROM students ${whereSql}`, params);
    const suffix = totalMatch > students.length ? ` (showing top ${students.length} of ${totalMatch})` : '';

    return res.json({
      reply: `Found ${students.length} student${students.length === 1 ? '' : 's'}${suffix}:`,
      total: totalMatch,
      students,
    });
  } catch (err) {
    console.error('Chatbot query error:', err);
    return res.status(500).json({ message: 'Failed to process chatbot query' });
  }
});

module.exports = router;
