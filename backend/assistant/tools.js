const pool = require('../config/db');

// Privacy-preserving in-memory ring buffer for assistant audit events + optional DB mirror
const auditEvents = [];

function recordAssistantAudit({ userId, role, toolsUsed }) {
  const entry = {
    event: 'assistant.query',
    userId,
    role,
    toolsUsed: Array.isArray(toolsUsed) ? toolsUsed : [],
    timestamp: new Date().toISOString(),
  };
  auditEvents.unshift(entry);
  if (auditEvents.length > 100) {
    auditEvents.length = 100;
  }
  return entry;
}

function getAuditBuffer() {
  return auditEvents;
}

// Server-side route allowlist mapped per role (keys -> real React Router paths)
const NAVIGATION_ROUTES = {
  student: {
    dashboard: '/student/dashboard',
    face_enrolment: '/student/face-enrolment',
  },
  teacher: {
    dashboard: '/teacher/dashboard',
    students: '/teacher/students',
    add_student: '/teacher/students/add',
    marks: '/teacher/marks',
    attendance: '/teacher/attendance',
    face_attendance: '/faculty/face-attendance',
    face_enrolment: '/faculty/face-enrolment',
    analytics: '/teacher/analytics',
  },
  faculty: {
    dashboard: '/teacher/dashboard',
    students: '/teacher/students',
    add_student: '/teacher/students/add',
    marks: '/teacher/marks',
    attendance: '/teacher/attendance',
    face_attendance: '/faculty/face-attendance',
    face_enrolment: '/faculty/face-enrolment',
    analytics: '/teacher/analytics',
  },
  admin: {
    dashboard: '/teacher/dashboard',
    students: '/teacher/students',
    marks: '/teacher/marks',
    attendance: '/teacher/attendance',
    face_attendance: '/faculty/face-attendance',
    analytics: '/teacher/analytics',
  },
};

function clampInt(val, min, max, fallback) {
  const n = parseInt(val, 10);
  if (!Number.isInteger(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

async function fetchNoticesFromDb(role, department, limit = 5) {
  const safeLimit = clampInt(limit, 1, 5, 5);
  try {
    const [rows] = await pool.query(
      'SELECT id, title, body, category, department, target_role, created_at FROM notices ORDER BY created_at DESC LIMIT ?',
      [safeLimit * 2]
    );
    return rows
      .filter((n) => (!n.department || !department || n.department === department))
      .filter((n) => (!n.target_role || n.target_role === 'all' || n.target_role === role))
      .slice(0, safeLimit)
      .map((n) => ({
        id: n.id,
        title: String(n.title || '').slice(0, 140),
        category: n.category || 'General',
        body: String(n.body || '').slice(0, 300),
        createdAt: n.created_at,
      }));
  } catch {
    // Gracefully return empty if notices table is not created in DB
    return [];
  }
}

/**
 * Tool Registry. Every tool ignores any user/student IDs in `args` and derives identity ONLY from `ctx` (auth middleware).
 */
const TOOL_REGISTRY = [
  // ── STUDENT TOOLS ──────────────────────────────────────────────────────────
  {
    name: 'get_my_courses',
    description: 'Get the signed-in student\'s department, current semester, and recorded course subjects.',
    allowedRoles: ['student'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async execute(_args, ctx) {
      const [students] = await pool.query(
        'SELECT id, department, semester FROM students WHERE id = ?',
        [ctx.profileId]
      );
      if (!students.length) return { error: 'Student profile not found' };
      const [resultRows] = await pool.query(
        'SELECT DISTINCT subject_name, semester FROM results WHERE student_id = ? ORDER BY semester ASC, subject_name ASC',
        [ctx.profileId]
      );
      return {
        department: students[0].department,
        semester: students[0].semester,
        courses: resultRows.map((r) => ({ name: r.subject_name, semester: r.semester })),
      };
    },
  },
  {
    name: 'get_my_attendance',
    description: 'Get the signed-in student\'s attendance summary (present, absent, total days, percentage, and 75% threshold check).',
    allowedRoles: ['student'],
    parameters: {
      type: 'object',
      properties: {
        course: { type: 'string', description: 'Optional course/subject filter (note: attendance is tracked per day across enrolled semester).' },
      },
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const [rows] = await pool.query(
        'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC',
        [ctx.profileId]
      );
      const total = rows.length;
      const present = rows.filter((r) => r.status === 'Present').length;
      const percentage = total > 0 ? Number(((present / total) * 100).toFixed(2)) : 0;
      return {
        courseFilter: args?.course ? String(args.course).slice(0, 60) : null,
        totalDays: total,
        presentDays: present,
        absentDays: total - present,
        percentage,
        meetsMinimum75: total > 0 ? percentage >= 75 : null,
      };
    },
  },
  {
    name: 'get_my_marks',
    description: 'Get the signed-in student\'s exam marks and grades, optionally filtered by course/subject name.',
    allowedRoles: ['student'],
    parameters: {
      type: 'object',
      properties: {
        course: { type: 'string', description: 'Optional subject/course name substring to filter by.' },
      },
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const [rows] = await pool.query(
        'SELECT semester, subject_name, marks, total_marks, grade FROM results WHERE student_id = ? ORDER BY semester DESC, subject_name ASC',
        [ctx.profileId]
      );
      const filter = args?.course ? String(args.course).trim().toLowerCase() : '';
      const filtered = filter
        ? rows.filter((r) => r.subject_name.toLowerCase().includes(filter))
        : rows;

      return {
        count: filtered.length,
        marks: filtered.map((r) => ({
          semester: r.semester,
          subject: r.subject_name,
          marks: r.marks,
          totalMarks: r.total_marks,
          grade: r.grade,
        })),
      };
    },
  },
  {
    name: 'get_notices',
    description: 'Fetch up to 5 latest campus or department notices visible to the current user.',
    allowedRoles: ['student', 'teacher', 'faculty', 'admin'],
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 5, description: 'Max number of notices (1 to 5).' },
      },
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const notices = await fetchNoticesFromDb(ctx.role, ctx.department, args?.limit || 5);
      return { count: notices.length, notices };
    },
  },
  {
    name: 'get_weakest_course',
    description: 'Find the signed-in student\'s weakest subject by percentage marks and check overall attendance vs 75%.',
    allowedRoles: ['student'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async execute(_args, ctx) {
      const [results] = await pool.query(
        'SELECT semester, subject_name, marks, total_marks, grade FROM results WHERE student_id = ?',
        [ctx.profileId]
      );
      const [attRows] = await pool.query(
        'SELECT status FROM attendance WHERE student_id = ?',
        [ctx.profileId]
      );
      const totalAtt = attRows.length;
      const presentAtt = attRows.filter((a) => a.status === 'Present').length;
      const attPct = totalAtt > 0 ? Number(((presentAtt / totalAtt) * 100).toFixed(2)) : null;

      if (!results.length) {
        return { weakestSubject: null, attendancePercentage: attPct };
      }

      const ranked = results
        .map((r) => ({
          semester: r.semester,
          subject: r.subject_name,
          marks: r.marks,
          totalMarks: r.total_marks || 100,
          grade: r.grade,
          percentage: Number((((r.marks || 0) / (r.total_marks || 100)) * 100).toFixed(2)),
        }))
        .sort((a, b) => a.percentage - b.percentage);

      return {
        weakestSubject: ranked[0],
        attendancePercentage: attPct,
        below75Attendance: attPct !== null ? attPct < 75 : false,
      };
    },
  },

  // ── FACULTY / TEACHER TOOLS ────────────────────────────────────────────────
  {
    name: 'get_my_teaching_courses',
    description: 'List courses/semesters scoped to this faculty member\'s department.',
    allowedRoles: ['teacher', 'faculty'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async execute(_args, ctx) {
      const dept = ctx.department;
      const [semRows] = dept
        ? await pool.query(
            'SELECT semester, COUNT(*) as studentCount FROM students WHERE department = ? GROUP BY semester ORDER BY semester ASC',
            [dept]
          )
        : await pool.query(
            'SELECT department, semester, COUNT(*) as studentCount FROM students GROUP BY department, semester ORDER BY department ASC, semester ASC'
          );

      return {
        department: dept || 'All',
        courses: semRows.map((r) => ({
          courseId: `${r.department || dept || 'ALL'}-SEM${r.semester}`,
          department: r.department || dept,
          semester: r.semester,
          studentCount: r.studentCount,
        })),
      };
    },
  },
  {
    name: 'get_low_attendance_students',
    description: 'List up to 10 students below 75% attendance in a specific course/semester belonging to this faculty member.',
    allowedRoles: ['teacher', 'faculty'],
    parameters: {
      type: 'object',
      properties: {
        courseId: { type: 'string', description: 'Semester number (1-8) or identifier like "CST-SEM4".' },
      },
      required: ['courseId'],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const raw = String(args?.courseId || '').trim();
      const deptMatch = raw.match(/^([A-Za-z]+)[-_\s]+/i);
      if (deptMatch && ctx.department && deptMatch[1].toUpperCase() !== ctx.department.toUpperCase()) {
        return { error: 'not allowed: course belongs to another department' };
      }
      const semMatch = raw.match(/([1-8])/);
      const semNum = semMatch ? parseInt(semMatch[1], 10) : null;
      if (!semNum) {
        return { error: 'Valid semester/courseId (e.g. "4" or "CST-SEM4") is required' };
      }

      const [students] = await pool.query(
        ctx.department
          ? 'SELECT id, name, roll_no FROM students WHERE department = ? AND semester = ?'
          : 'SELECT id, name, roll_no FROM students WHERE semester = ?',
        ctx.department ? [ctx.department, semNum] : [semNum]
      );

      if (!students.length) {
        return { courseId: raw, lowAttendanceStudents: [], count: 0 };
      }

      const results = [];
      for (const st of students) {
        const [att] = await pool.query('SELECT status FROM attendance WHERE student_id = ?', [st.id]);
        if (!att.length) continue;
        const present = att.filter((a) => a.status === 'Present').length;
        const pct = Number(((present / att.length) * 100).toFixed(1));
        if (pct < 75) {
          results.push({ name: st.name, rollNo: st.roll_no, percentage: pct, present, total: att.length });
        }
      }

      results.sort((a, b) => a.percentage - b.percentage);
      return {
        courseId: `${ctx.department || 'DEPT'}-SEM${semNum}`,
        count: results.length,
        lowAttendanceStudents: results.slice(0, 10),
      };
    },
  },
  {
    name: 'get_course_summary',
    description: 'Get student count, average attendance %, and average marks % for a course/semester owned by this faculty member.',
    allowedRoles: ['teacher', 'faculty'],
    parameters: {
      type: 'object',
      properties: {
        courseId: { type: 'string', description: 'Semester number (1-8) or identifier like "CST-SEM4".' },
      },
      required: ['courseId'],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const raw = String(args?.courseId || '').trim();
      const deptMatch = raw.match(/^([A-Za-z]+)[-_\s]+/i);
      if (deptMatch && ctx.department && deptMatch[1].toUpperCase() !== ctx.department.toUpperCase()) {
        return { error: 'not allowed: course belongs to another department' };
      }
      const semMatch = raw.match(/([1-8])/);
      const semNum = semMatch ? parseInt(semMatch[1], 10) : null;
      if (!semNum) {
        return { error: 'Valid semester/courseId is required' };
      }

      const [students] = await pool.query(
        ctx.department
          ? 'SELECT id FROM students WHERE department = ? AND semester = ?'
          : 'SELECT id FROM students WHERE semester = ?',
        ctx.department ? [ctx.department, semNum] : [semNum]
      );

      let attSum = 0;
      let attStudents = 0;
      let marksSum = 0;
      let marksEntries = 0;

      for (const st of students) {
        const [att] = await pool.query('SELECT status FROM attendance WHERE student_id = ?', [st.id]);
        if (att.length) {
          const present = att.filter((a) => a.status === 'Present').length;
          attSum += (present / att.length) * 100;
          attStudents += 1;
        }
        const [resRows] = await pool.query('SELECT marks, total_marks FROM results WHERE student_id = ? AND semester = ?', [st.id, semNum]);
        for (const r of resRows) {
          marksSum += ((r.marks || 0) / (r.total_marks || 100)) * 100;
          marksEntries += 1;
        }
      }

      return {
        courseId: `${ctx.department || 'DEPT'}-SEM${semNum}`,
        studentCount: students.length,
        averageAttendancePct: attStudents > 0 ? Number((attSum / attStudents).toFixed(1)) : null,
        averageMarksPct: marksEntries > 0 ? Number((marksSum / marksEntries).toFixed(1)) : null,
      };
    },
  },

  // ── ADMIN TOOLS ────────────────────────────────────────────────────────────
  {
    name: 'get_system_stats',
    description: 'Get aggregate system enrollment statistics by department.',
    allowedRoles: ['admin'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async execute() {
      const [deptRows] = await pool.query(
        'SELECT department as name, COUNT(*) as value FROM students GROUP BY department'
      );
      const totalStudents = deptRows.reduce((sum, r) => sum + Number(r.value || 0), 0);
      return { totalStudents, departments: deptRows };
    },
  },
  {
    name: 'get_recent_audit',
    description: 'Get the most recent assistant audit log entries (up to 5).',
    allowedRoles: ['admin'],
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 5 },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const limit = clampInt(args?.limit, 1, 5, 5);
      return { entries: auditEvents.slice(0, limit) };
    },
  },

  // ── SAFE NAVIGATION TOOL ───────────────────────────────────────────────────
  {
    name: 'request_navigation',
    description: 'Navigate the user\'s screen to a safe, role-allowed portal page when requested or helpful.',
    allowedRoles: ['student', 'teacher', 'faculty', 'admin'],
    parameters: {
      type: 'object',
      properties: {
        page: {
          type: 'string',
          enum: [
            'dashboard',
            'students',
            'add_student',
            'marks',
            'attendance',
            'face_attendance',
            'face_enrolment',
            'analytics',
          ],
          description: 'Target page key mapped server-side to an allowed route for this role.',
        },
      },
      required: ['page'],
      additionalProperties: false,
    },
    async execute(args, ctx) {
      const roleRoutes = NAVIGATION_ROUTES[ctx.role] || {};
      const pageKey = String(args?.page || '');
      const resolvedPath = roleRoutes[pageKey];
      if (!resolvedPath) {
        return { error: 'not allowed' };
      }
      return { navigate: resolvedPath, page: pageKey };
    },
  },
];

const TOOL_MAP = new Map(TOOL_REGISTRY.map((t) => [t.name, t]));

/**
 * Return OpenAI-format tool definitions restricted to tools allowed for `role`.
 */
function getOpenAiToolsForRole(role) {
  return TOOL_REGISTRY
    .filter((t) => t.allowedRoles.includes(role))
    .map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
}

/**
 * Execute a named tool strictly validating `ctx.role` from auth middleware.
 */
async function executeTool(name, rawArgs, ctx) {
  const tool = TOOL_MAP.get(name);
  if (!tool) {
    return { error: `Unknown tool: ${name}` };
  }
  if (!tool.allowedRoles.includes(ctx.role)) {
    return { error: 'not allowed' };
  }
  let parsedArgs = {};
  if (rawArgs && typeof rawArgs === 'object') {
    parsedArgs = rawArgs;
  } else if (typeof rawArgs === 'string' && rawArgs.trim()) {
    try {
      parsedArgs = JSON.parse(rawArgs);
    } catch {
      parsedArgs = {};
    }
  }
  return tool.execute(parsedArgs, ctx);
}

module.exports = {
  TOOL_REGISTRY,
  NAVIGATION_ROUTES,
  getOpenAiToolsForRole,
  executeTool,
  recordAssistantAudit,
  getAuditBuffer,
};
