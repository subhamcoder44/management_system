const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const STOP_WORDS = new Set([
  'find', 'search', 'show', 'get', 'give', 'tell', 'me', 'the', 'a', 'an',
  'details', 'detail', 'info', 'information', 'profile', 'record', 'records',
  'student', 'students', 'about', 'of', 'for', 'with', 'in', 'on', 'at', 'by',
  'who', 'is', 'are', 'list', 'all', 'whose', 'please', 'can', 'you', 'help',
  'roll', 'no', 'number', 'id', 'reg', 'registration', 'email', 'mail',
  'phone', 'mobile', 'contact', 'address', 'guardian', 'dob', 'birth',
  'blood', 'group', 'semester', 'sem', 'department', 'dept', 'gender',
  'marks', 'mark', 'result', 'results', 'grade', 'grades', 'score', 'scores',
  'attendance', 'present', 'absent', 'how', 'many', 'total', 'count', 'my',
]);

function extractFilters(rawMessage) {
  const text = String(rawMessage || '').trim();
  const lower = text.toLowerCase();

  const isGreeting = /^(hi|hello|hey|hii|help|start|menu|what can you do)\b/i.test(lower);
  const wantsCount = /\b(how many|count|total|summary|stats|number of)\b/i.test(lower);
  const wantsResults = /\b(marks?|results?|grades?|scores?)\b/i.test(lower);
  const wantsAttendance = /\b(attendance|present|absent)\b/i.test(lower);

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

  // Extract gender
  let gender = null;
  if (/\bfemale\b|\bgirls?\b/i.test(lower)) gender = 'Female';
  else if (/\bmale\b|\bboys?\b/i.test(lower)) gender = 'Male';

  // Clean search terms after stripping extracted tokens & filler words
  let cleaned = text;
  if (bloodGroup) cleaned = cleaned.replace(new RegExp(bloodGroup.replace('+', '\\+'), 'gi'), ' ');
  if (semMatch) cleaned = cleaned.replace(semMatch[0], ' ');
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
  else if (/\b(guardian|parent|father)\b/i.test(lower)) focusField = 'guardian';
  else if (/\b(address|city|location)\b/i.test(lower)) focusField = 'address';
  else if (/\b(dob|birth)\b/i.test(lower)) focusField = 'dob';

  return {
    isGreeting,
    wantsCount,
    wantsResults,
    wantsAttendance,
    bloodGroup,
    semester,
    gender,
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

    const filters = extractFilters(rawMessage);

    // ── STUDENT SELF-SERVICE ASSISTANT ──────────────────────────────────────
    if (req.user.role === 'student') {
      if (filters.isGreeting) {
        return res.json({
          reply: 'Hi! I can help you check your own profile, exam results, or attendance summary. Try asking "My results", "My attendance", or "My profile".',
          students: [],
          suggestions: ['My profile', 'My results', 'My attendance'],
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

      if (filters.wantsResults) {
        const [results] = await pool.query(
          'SELECT id, semester, subject_name, marks, total_marks, grade FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
          [req.user.id]
        );
        return res.json({
          reply: results.length
            ? `Here are your ${results.length} recorded subject result${results.length === 1 ? '' : 's'}:`
            : 'No academic results are recorded for your profile yet.',
          students: [{ ...student, results }],
          suggestions: ['My profile', 'My attendance'],
        });
      }

      if (filters.wantsAttendance) {
        const [attRows] = await pool.query(
          'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC',
          [req.user.id]
        );
        const total = attRows.length;
        const present = attRows.filter((r) => r.status === 'Present').length;
        const percentage = total > 0 ? ((present / total) * 100).toFixed(2) : '0.00';
        return res.json({
          reply: total
            ? `Your attendance is ${percentage}% (${present} present out of ${total} days).`
            : 'No attendance records found for your profile yet.',
          students: [{
            ...student,
            attendanceSummary: { total, present, absent: total - present, percentage },
          }],
          suggestions: ['My profile', 'My results'],
        });
      }

      return res.json({
        reply: `Here are your registered student details, ${student.name}:`,
        students: [student],
        suggestions: ['My results', 'My attendance'],
      });
    }

    // ── TEACHER / ADMIN ASSISTANT ───────────────────────────────────────────
    if (req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const teacherDept = req.user.department || '';

    if (filters.isGreeting) {
      return res.json({
        reply: `Hello ${req.user.name || 'Teacher'}! Ask me to find any student${teacherDept ? ` in ${teacherDept}` : ''} by name, roll number, registration no, email, phone, semester, or blood group — or check marks and attendance.`,
        students: [],
        suggestions: [
          'Total students',
          'Sem 4 students',
          'Blood group O+',
          'Results of CST001',
        ],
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
      const scope = parts.length ? ` in ${parts.join(', ')}` : '';

      const [previewRows] = await pool.query(
        `SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students ${whereSql} ORDER BY name ASC LIMIT 5`,
        params
      );

      return res.json({
        reply: `There ${total === 1 ? 'is' : 'are'} ${total} student${total === 1 ? '' : 's'}${scope}.`,
        total,
        students: previewRows.map(serializeStudent),
        suggestions: ['Sem 4 students', 'Blood group B+', 'Total students'],
      });
    }

    // Require at least one filter or search term (avoid dumping the whole DB on gibberish unless asking "all students")
    const wantsAll = /\b(all|list)\b/i.test(rawMessage) && !filters.searchQuery;
    if (!filters.semester && !filters.bloodGroup && !filters.gender && !filters.searchQuery && !wantsAll) {
      return res.json({
        reply: 'Try entering a student name, roll number, registration number, email, phone, semester (e.g. "Sem 4"), or blood group (e.g. "O+").',
        students: [],
        suggestions: ['Total students', 'Sem 4 students', 'Blood group O+'],
      });
    }

    const [rows] = await pool.query(
      `SELECT id, name, roll_no, registration_no, department, semester, gender, dob, phone, email, address, guardian_name, guardian_phone, blood_group, admission_year, photo FROM students ${whereSql} ORDER BY name ASC LIMIT 10`,
      params
    );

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
