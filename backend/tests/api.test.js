const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

// Stub config/db before requiring server/routes so tests run without an external MySQL password
const dbModulePath = require.resolve('../config/db');

function createMockDb() {
  const state = {
    nextTeacherId: 1,
    nextStudentId: 1,
    nextResultId: 1,
    nextAttendanceId: 1,
    teachers: [],
    students: [],
    results: [],
    attendance: [],
  };

  const reset = async () => {
    state.nextTeacherId = 1;
    state.nextStudentId = 1;
    state.nextResultId = 1;
    state.nextAttendanceId = 1;
    state.teachers = [];
    state.students = [];
    state.results = [];
    state.attendance = [];

    const teacherHash = await bcrypt.hash('teacher123', 4);
    const studentHash = await bcrypt.hash('student123', 4);

    state.teachers.push(
      { id: state.nextTeacherId++, name: 'Admin Teacher', email: 'admin@campus.edu', password: teacherHash, subject: 'CS', department: 'CST' },
      { id: state.nextTeacherId++, name: 'ECE Teacher', email: 'ece@campus.edu', password: teacherHash, subject: 'Electronics', department: 'ECE' }
    );
    state.students.push(
      {
        id: state.nextStudentId++,
        name: 'Rahul Das',
        roll_no: 'CST001',
        registration_no: 'REG2022001',
        department: 'CST',
        semester: 4,
        gender: 'Male',
        dob: new Date(2003, 4, 12),
        phone: '9876543210',
        email: 'rahul@campus.edu',
        address: 'Kolkata',
        guardian_name: 'Suresh Das',
        guardian_phone: '9876000001',
        blood_group: 'B+',
        admission_year: 2022,
        photo: null,
        password: studentHash,
      },
      {
        id: state.nextStudentId++,
        name: 'Priya Sharma',
        roll_no: 'ECE001',
        registration_no: 'REG2022003',
        department: 'ECE',
        semester: 4,
        gender: 'Female',
        dob: new Date(2003, 10, 9),
        phone: null,
        email: 'priya@campus.edu',
        address: null,
        guardian_name: null,
        guardian_phone: null,
        blood_group: 'AB+',
        admission_year: 2022,
        photo: null,
        password: studentHash,
      }
    );
  };

  const query = async (sql, params = []) => {
    // Enforce mysql2 rule: bind parameters must not contain undefined
    for (let i = 0; i < params.length; i += 1) {
      if (params[i] === undefined) {
        throw new TypeError('Bind parameters must not contain undefined. To pass SQL NULL specify JS null');
      }
    }

    const s = sql.replace(/\s+/g, ' ').trim();

    // Teachers auth queries
    if (s === 'SELECT * FROM teachers WHERE email = ?') {
      return [state.teachers.filter((t) => t.email === params[0])];
    }
    if (s === 'SELECT id, name, department FROM teachers WHERE email = ?') {
      return [state.teachers.filter((t) => t.email === params[0]).map(({ id, name, department }) => ({ id, name, department }))];
    }
    if (s === 'SELECT id FROM teachers WHERE email = ?') {
      return [state.teachers.filter((t) => t.email === params[0]).map(({ id }) => ({ id }))];
    }
    if (s.startsWith('INSERT INTO teachers')) {
      const [name, email, password, subject, department] = params;
      if (state.teachers.some((t) => t.email === email)) {
        const err = new Error('Duplicate');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      const id = state.nextTeacherId++;
      state.teachers.push({ id, name, email, password, subject, department });
      return [{ insertId: id }];
    }
    if (s === 'UPDATE teachers SET password = ? WHERE id = ?') {
      const t = state.teachers.find((x) => x.id === Number(params[1]));
      if (t) t.password = params[0];
      return [{ affectedRows: t ? 1 : 0 }];
    }

    // Students auth queries
    if (s === 'SELECT * FROM students WHERE email = ? OR roll_no = ?') {
      return [state.students.filter((st) => st.email === params[0] || st.roll_no === params[1])];
    }
    if (s === 'SELECT id, name, dob, roll_no FROM students WHERE email = ? OR roll_no = ?') {
      return [state.students.filter((st) => st.email === params[0] || st.roll_no === params[1])];
    }
    if (s.startsWith('SELECT id FROM students WHERE email = ? OR roll_no = ?')) {
      return [
        state.students
          .filter((st) => st.email === params[0] || st.roll_no === params[1] || (params[2] && st.registration_no === params[2]))
          .map(({ id }) => ({ id })),
      ];
    }
    if (s === 'UPDATE students SET password = ? WHERE id = ?') {
      const st = state.students.find((x) => x.id === Number(params[1]));
      if (st) st.password = params[0];
      return [{ affectedRows: st ? 1 : 0 }];
    }

    // Teacher stats & chatbot student search
    if (s.startsWith('SELECT COUNT(*) as totalMatch FROM students')) {
      let rows = [...state.students];
      let pIdx = 0;
      if (s.includes('department = ?')) {
        const dept = params[pIdx++];
        rows = rows.filter((st) => st.department === dept);
      }
      if (s.includes('semester = ?')) {
        const sem = Number(params[pIdx++]);
        rows = rows.filter((st) => st.semester === sem);
      }
      if (s.includes('UPPER(blood_group) = ?')) {
        const bg = params[pIdx++];
        rows = rows.filter((st) => (st.blood_group || '').toUpperCase() === bg);
      }
      if (s.includes('LOWER(gender) = ?')) {
        const g = params[pIdx++];
        rows = rows.filter((st) => (st.gender || '').toLowerCase() === g);
      }
      if (s.includes('LIKE ?')) {
        const term = params[pIdx].replace(/%/g, '').toLowerCase();
        rows = rows.filter(
          (st) =>
            st.name.toLowerCase().includes(term) ||
            st.roll_no.toLowerCase().includes(term) ||
            st.registration_no.toLowerCase().includes(term) ||
            st.email.toLowerCase().includes(term) ||
            (st.phone || '').toLowerCase().includes(term) ||
            (st.guardian_name || '').toLowerCase().includes(term)
        );
      }
      return [[{ totalMatch: rows.length }]];
    }
    if (s.startsWith('SELECT COUNT(*) as total FROM students')) {
      let rows = [...state.students];
      let pIdx = 0;
      if (s.includes('department = ?')) {
        const dept = params[pIdx++];
        rows = rows.filter((st) => st.department === dept);
      }
      if (s.includes('semester = ?')) {
        const sem = Number(params[pIdx++]);
        rows = rows.filter((st) => st.semester === sem);
      }
      if (s.includes('UPPER(blood_group) = ?')) {
        const bg = params[pIdx++];
        rows = rows.filter((st) => (st.blood_group || '').toUpperCase() === bg);
      }
      if (s.includes('LOWER(gender) = ?')) {
        const g = params[pIdx++];
        rows = rows.filter((st) => (st.gender || '').toLowerCase() === g);
      }
      if (s.includes('LIKE ?')) {
        const term = params[pIdx].replace(/%/g, '').toLowerCase();
        rows = rows.filter(
          (st) =>
            st.name.toLowerCase().includes(term) ||
            st.roll_no.toLowerCase().includes(term) ||
            st.email.toLowerCase().includes(term)
        );
      }
      return [[{ total: rows.length }]];
    }
    if (s.includes('FROM students') && (s.includes('ORDER BY name ASC LIMIT 5') || s.includes('ORDER BY name ASC LIMIT 10'))) {
      let rows = [...state.students];
      let pIdx = 0;
      if (s.includes('department = ?')) {
        const dept = params[pIdx++];
        rows = rows.filter((st) => st.department === dept);
      }
      if (s.includes('semester = ?')) {
        const sem = Number(params[pIdx++]);
        rows = rows.filter((st) => st.semester === sem);
      }
      if (s.includes('UPPER(blood_group) = ?')) {
        const bg = params[pIdx++];
        rows = rows.filter((st) => (st.blood_group || '').toUpperCase() === bg);
      }
      if (s.includes('LOWER(gender) = ?')) {
        const g = params[pIdx++];
        rows = rows.filter((st) => (st.gender || '').toLowerCase() === g);
      }
      if (s.includes('LIKE ?')) {
        const term = params[pIdx].replace(/%/g, '').toLowerCase();
        rows = rows.filter(
          (st) =>
            st.name.toLowerCase().includes(term) ||
            st.roll_no.toLowerCase().includes(term) ||
            st.registration_no.toLowerCase().includes(term) ||
            st.email.toLowerCase().includes(term) ||
            (st.phone || '').toLowerCase().includes(term) ||
            (st.guardian_name || '').toLowerCase().includes(term)
        );
      }
      const maxRows = s.includes('LIMIT 5') ? 5 : 10;
      return [rows.sort((a, b) => a.name.localeCompare(b.name)).slice(0, maxRows)];
    }
    if (s.includes('SELECT department, COUNT(*) as count FROM students')) {
      let rows = [...state.students];
      if (s.includes('WHERE department = ?')) rows = rows.filter((st) => st.department === params[0]);
      const map = new Map();
      rows.forEach((st) => map.set(st.department, (map.get(st.department) || 0) + 1));
      return [[...map.entries()].map(([department, count]) => ({ department, count }))];
    }
    if (s.includes('SELECT semester, COUNT(*) as count FROM students')) {
      let rows = [...state.students];
      if (s.includes('WHERE department = ?')) rows = rows.filter((st) => st.department === params[0]);
      const map = new Map();
      rows.forEach((st) => map.set(st.semester, (map.get(st.semester) || 0) + 1));
      return [[...map.entries()].sort((a, b) => a[0] - b[0]).map(([semester, count]) => ({ semester, count }))];
    }

    // Teacher student list
    if (s.includes('FROM students') && s.includes('ORDER BY name LIMIT ? OFFSET ?')) {
      let rows = [...state.students];
      let pIdx = 0;
      if (s.includes('department = ?')) {
        rows = rows.filter((st) => st.department === params[pIdx]);
        pIdx += 1;
      }
      if (s.includes('LIKE ?')) {
        const term = params[pIdx].replace(/%/g, '').toLowerCase();
        rows = rows.filter(
          (st) => st.name.toLowerCase().includes(term) || st.roll_no.toLowerCase().includes(term) || st.email.toLowerCase().includes(term)
        );
        pIdx += 3;
      }
      const limit = params[pIdx];
      const offset = params[pIdx + 1];
      if (offset < 0 || Number.isNaN(offset) || Number.isNaN(limit)) {
        throw new Error('SQL syntax error near LIMIT/OFFSET');
      }
      return [rows.sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + limit)];
    }

    // Student by ID
    if (s.includes('FROM students WHERE id = ?')) {
      return [state.students.filter((st) => st.id === Number(params[0]))];
    }
    if (s === 'SELECT photo, department FROM students WHERE id = ?') {
      return [state.students.filter((st) => st.id === Number(params[0])).map(({ photo, department }) => ({ photo, department }))];
    }
    if (s === 'SELECT id, department FROM students WHERE id IN (?)') {
      const ids = params[0].map(Number);
      return [state.students.filter((st) => ids.includes(st.id)).map(({ id, department }) => ({ id, department }))];
    }
    if (s === 'SELECT id, email, roll_no, registration_no, department FROM students WHERE email IN (?) OR roll_no IN (?) OR registration_no IN (?)') {
      const emails = params[0].map((v) => String(v).toLowerCase());
      const rolls = params[1].map((v) => String(v).toLowerCase());
      const regs = params[2].map((v) => String(v).toLowerCase());
      return [
        state.students
          .filter(
            (st) =>
              emails.includes(st.email.toLowerCase()) ||
              rolls.includes(st.roll_no.toLowerCase()) ||
              regs.includes(st.registration_no.toLowerCase())
          )
          .map(({ id, email, roll_no, registration_no, department }) => ({
            id,
            email,
            roll_no,
            registration_no,
            department,
          })),
      ];
    }

    // Insert student (self-register or teacher add)
    if (s.startsWith('INSERT INTO students')) {
      const isSelfReg = s.includes('VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      const record = isSelfReg
        ? {
            id: state.nextStudentId++,
            name: params[0],
            email: params[1],
            roll_no: params[2],
            registration_no: params[3],
            department: params[4],
            semester: params[5],
            password: params[6],
            gender: params[7],
            dob: params[8],
            blood_group: params[9],
            admission_year: params[10],
            guardian_name: params[11],
            guardian_phone: params[12],
            phone: null,
            address: null,
            photo: null,
          }
        : {
            id: state.nextStudentId++,
            name: params[0],
            roll_no: params[1],
            registration_no: params[2],
            department: params[3],
            semester: params[4],
            gender: params[5],
            dob: params[6],
            phone: params[7],
            email: params[8],
            address: params[9],
            guardian_name: params[10],
            guardian_phone: params[11],
            blood_group: params[12],
            admission_year: params[13],
            photo: params[14],
            password: params[15],
          };

      if (
        state.students.some(
          (st) => st.email === record.email || st.roll_no === record.roll_no || st.registration_no === record.registration_no
        )
      ) {
        const err = new Error('Duplicate');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      state.students.push(record);
      return [{ insertId: record.id }];
    }

    // Update student
    if (s.startsWith('UPDATE students SET name=?')) {
      const id = Number(params[16]);
      const st = state.students.find((x) => x.id === id);
      if (!st) return [{ affectedRows: 0 }];
      st.name = params[0];
      st.roll_no = params[1];
      st.registration_no = params[2];
      st.department = params[3];
      st.semester = params[4];
      st.gender = params[5];
      st.dob = params[6];
      st.phone = params[7];
      st.email = params[8];
      st.address = params[9];
      st.guardian_name = params[10];
      st.guardian_phone = params[11];
      st.blood_group = params[12];
      st.admission_year = params[13];
      st.photo = params[14];
      st.password = params[15];
      return [{ affectedRows: 1 }];
    }
    if (s.startsWith('UPDATE students SET name=?, roll_no=?, registration_no=?, department=?, semester=?, gender=?, dob=?, phone=?, email=?, address=?, guardian_name=?, guardian_phone=?, blood_group=?, admission_year=?, password=? WHERE id=?')) {
      const id = Number(params[15]);
      const st = state.students.find((x) => x.id === id);
      if (!st) return [{ affectedRows: 0 }];
      Object.assign(st, {
        name: params[0], roll_no: params[1], registration_no: params[2], department: params[3],
        semester: params[4], gender: params[5], dob: params[6], phone: params[7], email: params[8],
        address: params[9], guardian_name: params[10], guardian_phone: params[11],
        blood_group: params[12], admission_year: params[13], password: params[14],
      });
      return [{ affectedRows: 1 }];
    }
    if (s.startsWith('UPDATE students SET name=?, roll_no=?, registration_no=?, department=?, semester=?, gender=?, dob=?, phone=?, email=?, address=?, guardian_name=?, guardian_phone=?, blood_group=?, admission_year=? WHERE id=?')) {
      const id = Number(params[14]);
      const st = state.students.find((x) => x.id === id);
      if (!st) return [{ affectedRows: 0 }];
      Object.assign(st, {
        name: params[0], roll_no: params[1], registration_no: params[2], department: params[3],
        semester: params[4], gender: params[5], dob: params[6], phone: params[7], email: params[8],
        address: params[9], guardian_name: params[10], guardian_phone: params[11],
        blood_group: params[12], admission_year: params[13],
      });
      return [{ affectedRows: 1 }];
    }

    // Delete student
    if (s === 'DELETE FROM students WHERE id = ?') {
      const idx = state.students.findIndex((x) => x.id === Number(params[0]));
      if (idx >= 0) state.students.splice(idx, 1);
      return [{ affectedRows: idx >= 0 ? 1 : 0 }];
    }

    // Department export
    if (s === 'SELECT * FROM students WHERE department = ? ORDER BY name') {
      return [state.students.filter((st) => st.department === params[0]).sort((a, b) => a.name.localeCompare(b.name))];
    }

    // Results lookup & CSV student matching
    if (s.includes('WHERE (registration_no IN (?) OR roll_no IN (?))')) {
      const listA = params[0];
      const listB = params[1];
      const dept = params[2];
      return [
        state.students.filter(
          (st) => (listA.includes(st.registration_no) || listB.includes(st.roll_no)) && (!dept || st.department === dept)
        ),
      ];
    }
    if (s.includes('WHERE (registration_no = ? OR roll_no = ?)')) {
      const reg = params[0];
      const dept = params[2];
      return [
        state.students.filter((st) => (st.registration_no === reg || st.roll_no === reg) && (!dept || st.department === dept)),
      ];
    }
    if (s === 'DELETE FROM results WHERE student_id = ? AND semester = ?') {
      state.results = state.results.filter((r) => !(r.student_id === Number(params[0]) && r.semester === Number(params[1])));
      return [{ affectedRows: 1 }];
    }
    if (s.startsWith('INSERT INTO results')) {
      const rec = {
        id: state.nextResultId++,
        student_id: Number(params[0]),
        semester: Number(params[1]),
        subject_name: params[2],
        marks: Number(params[3]),
        total_marks: Number(params[4]),
        grade: params[5],
        created_at: new Date(),
      };
      state.results.push(rec);
      return [{ insertId: rec.id }];
    }
    if (s.includes('FROM results WHERE student_id = ?')) {
      let rows = state.results.filter((r) => r.student_id === Number(params[0]));
      if (s.includes('AND semester = ?')) {
        rows = rows.filter((r) => r.semester === Number(params[1]));
      }
      return [rows];
    }

    // Attendance
    if (s.includes('FROM students WHERE department = ? AND semester = ?')) {
      return [state.students.filter((st) => st.department === params[0] && st.semester === Number(params[1]))];
    }
    if (s.startsWith('INSERT INTO attendance')) {
      const [student_id, status, date] = params;
      const existing = state.attendance.find((a) => a.student_id === Number(student_id) && a.date === date);
      if (existing) {
        existing.status = status;
      } else {
        state.attendance.push({ id: state.nextAttendanceId++, student_id: Number(student_id), status, date });
      }
      return [{ affectedRows: 1 }];
    }
    if (s === 'SELECT status, date FROM attendance WHERE student_id = ? ORDER BY date DESC') {
      return [
        state.attendance
          .filter((a) => a.student_id === Number(params[0]))
          .sort((a, b) => b.date.localeCompare(a.date)),
      ];
    }

    // Analytics
    if (s === 'SELECT department as name, COUNT(*) as value FROM students GROUP BY department') {
      const map = new Map();
      state.students.forEach((st) => map.set(st.department, (map.get(st.department) || 0) + 1));
      return [[...map.entries()].map(([name, value]) => ({ name, value }))];
    }
    if (s === 'SELECT CONCAT("Semester ", semester) as name, COUNT(*) as value FROM students GROUP BY semester ORDER BY semester ASC') {
      const map = new Map();
      state.students.forEach((st) => map.set(st.semester, (map.get(st.semester) || 0) + 1));
      return [[...map.entries()].sort((a, b) => a[0] - b[0]).map(([sem, value]) => ({ name: `Semester ${sem}`, value }))];
    }
    if (s === 'SELECT IFNULL(gender, "Unknown") as name, COUNT(*) as value FROM students GROUP BY gender') {
      const map = new Map();
      state.students.forEach((st) => {
        const key = st.gender || 'Unknown';
        map.set(key, (map.get(key) || 0) + 1);
      });
      return [[...map.entries()].map(([name, value]) => ({ name, value }))];
    }

    throw new Error(`Unhandled mock SQL: ${s}`);
  };

  const getConnection = async () => ({
    query,
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  });

  return { query, getConnection, reset, state };
}

const mockDb = createMockDb();
require.cache[dbModulePath] = {
  id: dbModulePath,
  filename: dbModulePath,
  loaded: true,
  exports: mockDb,
};

const app = require('../server');

let server;
let baseUrl;

test.before(async () => {
  await mockDb.reset();
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test.beforeEach(async () => {
  await mockDb.reset();
});

async function apiJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, options);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

test('health check works', async () => {
  const res = await apiJson('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'OK');
});

test('teacher and student login work with trimmed identifier and reject invalid credentials', async () => {
  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: ' admin@campus.edu ', password: 'teacher123' }),
  });
  assert.equal(teacherLogin.status, 200);
  assert.equal(teacherLogin.data.role, 'teacher');
  assert.ok(teacherLogin.data.token);

  const studentLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST001', password: 'student123' }),
  });
  assert.equal(studentLogin.status, 200);
  assert.equal(studentLogin.data.role, 'student');

  const badLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST001', password: 'wrong' }),
  });
  assert.equal(badLogin.status, 401);
});

test('student self-registration validates semester/password and detects duplicate registration_no', async () => {
  const badSem = await apiJson('/api/auth/register/student', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test', email: 'test@campus.edu', roll_no: 'CST999',
      department: 'CST', semester: '99', password: 'password1',
    }),
  });
  assert.equal(badSem.status, 400);

  const dupReg = await apiJson('/api/auth/register/student', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Dup Reg', email: 'dup@campus.edu', roll_no: 'CST999', registration_no: 'REG2022001',
      department: 'CST', semester: '4', password: 'password1',
    }),
  });
  assert.equal(dupReg.status, 409);

  const okReg = await apiJson('/api/auth/register/student', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'New Student', email: 'new@campus.edu', roll_no: 'CST050',
      department: 'CST', semester: '3', password: 'password1',
    }),
  });
  assert.equal(okReg.status, 201);
  assert.equal(okReg.data.role, 'student');
});

test('teacher student CRUD handles missing optional fields without undefined bind error and enforces department isolation', async () => {
  const login = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const token = login.data.token;

  // Pagination edge case (page=0 / invalid limit) should not 500
  const listEdge = await apiJson('/api/teachers/students?page=0&limit=abc', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(listEdge.status, 200);
  assert.equal(listEdge.data.page, 1);

  // Add student with only required fields via FormData (optional fields omitted -> previously crashed mysql2 with undefined)
  const form = new FormData();
  form.append('name', 'Minimal Student');
  form.append('roll_no', 'CST010');
  form.append('registration_no', 'REG2024010');
  form.append('semester', '2');
  form.append('email', 'min@campus.edu');
  form.append('password', 'pass123');

  const addRes = await apiJson('/api/teachers/students', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  assert.equal(addRes.status, 201);
  const newId = addRes.data.id;

  // Update student clearing optional fields
  const editForm = new FormData();
  editForm.append('name', 'Minimal Student Updated');
  editForm.append('roll_no', 'CST010');
  editForm.append('registration_no', 'REG2024010');
  editForm.append('semester', '3');
  editForm.append('email', 'min@campus.edu');
  editForm.append('phone', '');
  const editRes = await apiJson(`/api/teachers/students/${newId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: editForm,
  });
  assert.equal(editRes.status, 200);

  // Cross-department access blocked (student id 2 is ECE, teacher is CST)
  const crossGet = await apiJson('/api/teachers/students/2', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(crossGet.status, 403);
});

test('results manual entry, CSV upload, grade scaling, and department checks work', async () => {
  const login = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const token = login.data.token;

  // Cross-department result entry blocked
  const crossPost = await apiJson('/api/results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      student_id: 2,
      semester: 4,
      marks_data: [{ subject_name: 'Circuits', marks: 80 }],
    }),
  });
  assert.equal(crossPost.status, 403);

  // Grade calculation respects custom total_marks (45/50 = 90% => Grade O)
  const postMarks = await apiJson('/api/results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      student_id: 1,
      semester: 4,
      marks_data: [{ subject_name: 'Lab', marks: 45, total_marks: 50 }],
    }),
  });
  assert.equal(postMarks.status, 201);

  const studentRes = await apiJson('/api/results/student/1', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(studentRes.status, 200);
  assert.equal(studentRes.data[0].grade, 'O');

  // CSV upload with 1 valid CST row and 1 out-of-dept ECE row
  const csvContent = 'registration_no,subject_name,marks,semester\nREG2022001,Algorithms,92,5\nREG2022003,VLSI,88,5\n';
  const csvForm = new FormData();
  csvForm.append('file', new Blob([csvContent], { type: 'text/csv' }), 'marks.csv');

  const csvRes = await apiJson('/api/results/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: csvForm,
  });
  assert.equal(csvRes.status, 200);
  assert.equal(csvRes.data.insertedCount, 1);
  assert.equal(csvRes.data.invalidRows.length, 1);
  assert.equal(csvRes.data.invalidRows[0].row, 3);
});

test('attendance enforces department isolation and validates records', async () => {
  const login = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const token = login.data.token;

  const crossFetch = await apiJson('/api/attendance/students?department=ECE&semester=4', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(crossFetch.status, 403);

  const crossSave = await apiJson('/api/attendance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ date: '2026-11-28', attendance_data: [{ student_id: 2, status: 'Present' }] }),
  });
  assert.equal(crossSave.status, 403);

  const okSave = await apiJson('/api/attendance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ date: '2026-11-28', attendance_data: [{ student_id: 1, status: 'Present' }] }),
  });
  assert.equal(okSave.status, 201);

  const studentLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST001', password: 'student123' }),
  });
  const meAttendance = await apiJson('/api/attendance/me', {
    headers: { Authorization: `Bearer ${studentLogin.data.token}` },
  });
  assert.equal(meAttendance.status, 200);
  assert.equal(meAttendance.data.summary.present, 1);
  assert.equal(meAttendance.data.summary.percentage, '100.00');
});

test('PDF and Excel exports generate valid binary documents without errors', async () => {
  const login = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const token = login.data.token;

  for (const endpoint of [
    '/api/teachers/students/1/export/pdf',
    '/api/teachers/students/1/export/excel',
    '/api/teachers/export/department/pdf',
    '/api/teachers/export/department/excel',
  ]) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200, `${endpoint} should return 200`);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.ok(buf.length > 500, `${endpoint} should produce non-empty binary`);
    if (endpoint.endsWith('/pdf')) {
      assert.equal(buf.subarray(0, 4).toString(), '%PDF');
    } else {
      assert.equal(buf.subarray(0, 2).toString(), 'PK');
    }
  }
});

test('forgot password flow works end-to-end and analytics summary returns data', async () => {
  const verifyRes = await apiJson('/api/auth/forgot-password/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'CST001',
      name: 'Rahul Das',
      extra: '2003-05-12',
      accountType: 'student',
    }),
  });
  assert.equal(verifyRes.status, 200);
  assert.ok(verifyRes.data.token);

  const resetRes = await apiJson('/api/auth/forgot-password/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: verifyRes.data.token, newPassword: 'NewPassword1!' }),
  });
  assert.equal(resetRes.status, 200);

  const loginNew = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST001', password: 'NewPassword1!' }),
  });
  assert.equal(loginNew.status, 200);

  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const analytics = await apiJson('/api/analytics/summary', {
    headers: { Authorization: `Bearer ${teacherLogin.data.token}` },
  });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.data.total, 2);
});

test('student self-service endpoints, results lookup by registration, invalid CSV/photo errors work', async () => {
  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const tToken = teacherLogin.data.token;

  // CSV with only out-of-department student returns 400 (instead of misleading 200)
  const badCsvForm = new FormData();
  badCsvForm.append(
    'file',
    new Blob(['registration_no,subject_name,marks,semester\nREG2022003,VLSI,88,5\n'], { type: 'text/csv' }),
    'bad.csv'
  );
  const badCsvRes = await apiJson('/api/results/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: badCsvForm,
  });
  assert.equal(badCsvRes.status, 400);
  assert.equal(badCsvRes.data.insertedCount, 0);

  // Invalid image file rejected with 400 by multer error handler
  const badPhotoForm = new FormData();
  badPhotoForm.append('name', 'Test');
  badPhotoForm.append('roll_no', 'CST099');
  badPhotoForm.append('registration_no', 'REG099');
  badPhotoForm.append('semester', '1');
  badPhotoForm.append('email', 'test099@campus.edu');
  badPhotoForm.append('password', 'pass123');
  badPhotoForm.append('photo', new Blob(['not-an-image'], { type: 'text/plain' }), 'bad.txt');
  const badPhotoRes = await apiJson('/api/teachers/students', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: badPhotoForm,
  });
  assert.equal(badPhotoRes.status, 400);

  // Results lookup by registration number
  await apiJson('/api/results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({
      student_id: 1,
      semester: 4,
      marks_data: [{ subject_name: 'DBMS', marks: 82 }],
    }),
  });
  const lookupRes = await apiJson('/api/results/registration/REG2022001?semester=4', {
    headers: { Authorization: `Bearer ${tToken}` },
  });
  assert.equal(lookupRes.status, 200);
  assert.equal(lookupRes.data.student.roll_no, 'CST001');
  assert.equal(lookupRes.data.results[0].grade, 'E');

  // Student /me profile, results, and exports
  const sLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'rahul@campus.edu', password: 'student123' }),
  });
  const sToken = sLogin.data.token;

  const meRes = await apiJson('/api/students/me', {
    headers: { Authorization: `Bearer ${sToken}` },
  });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.roll_no, 'CST001');

  const meResults = await apiJson('/api/results/me', {
    headers: { Authorization: `Bearer ${sToken}` },
  });
  assert.equal(meResults.status, 200);
  assert.equal(meResults.data.length, 1);

  const mePdf = await fetch(`${baseUrl}/api/students/me/export/pdf`, {
    headers: { Authorization: `Bearer ${sToken}` },
  });
  assert.equal(mePdf.status, 200);
  const pdfBuf = Buffer.from(await mePdf.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 4).toString(), '%PDF');
});

test('bulk student import supports Excel (.xlsx), CSV (.csv), PDF (.pdf), templates, and validation', async () => {
  const ExcelJS = require('exceljs');
  const { PassThrough } = require('stream');
  const { generateDepartmentPDF } = require('../services/exportPdf');

  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const tToken = teacherLogin.data.token;

  // 1. Download Excel & CSV templates
  const tplXlsx = await fetch(`${baseUrl}/api/teachers/students/import/template?format=xlsx`, {
    headers: { Authorization: `Bearer ${tToken}` },
  });
  assert.equal(tplXlsx.status, 200);
  const tplBuf = Buffer.from(await tplXlsx.arrayBuffer());
  assert.equal(tplBuf.subarray(0, 2).toString(), 'PK');

  const tplCsv = await fetch(`${baseUrl}/api/teachers/students/import/template?format=csv`, {
    headers: { Authorization: `Bearer ${tToken}` },
  });
  assert.equal(tplCsv.status, 200);
  assert.ok((await tplCsv.text()).includes('Roll No'));

  // 2. Import via Excel (.xlsx) with title row above headers (like exported department Excel)
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('CST Students');
  ws.addRow(['Department: CST – Student Report']);
  ws.addRow(['Name', 'Roll No', 'Registration No', 'Department', 'Semester', 'Email', 'Date of Birth', 'Phone']);
  ws.addRow(['Rahul Das Updated', 'CST001', 'REG2022001', 'CST', 5, 'rahul@campus.edu', new Date(2003, 4, 12), '9999999999']);
  ws.addRow(['Suman Roy', 'CST201', 'REG2025201', 'CST', 2, 'suman201@campus.edu', '15/08/2005', '9876500201']);
  ws.addRow(['Wrong Dept', 'ECE999', 'REG999', 'ECE', 2, 'wrongdept@campus.edu', '', '']);
  const xlsxBuffer = await wb.xlsx.writeBuffer();

  const xlsxForm = new FormData();
  xlsxForm.append('file', new Blob([xlsxBuffer]), 'students.xlsx');
  xlsxForm.append('defaultPassword', 'welcome123');
  const xlsxRes = await apiJson('/api/teachers/students/import', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: xlsxForm,
  });
  assert.equal(xlsxRes.status, 200);
  assert.equal(xlsxRes.data.insertedCount, 1);
  assert.equal(xlsxRes.data.updatedCount, 1);
  assert.equal(xlsxRes.data.skippedCount, 1);

  // Verify newly imported Excel student can log in with defaultPassword
  const sumanLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST201', password: 'welcome123' }),
  });
  assert.equal(sumanLogin.status, 200);

  // 3. Import via CSV (.csv) with BOM, "Sem 3" text, missing email fallback, and invalid row
  const csvData = '\uFEFFFull Name,Class Roll No,Sem,Email ID\nAnanya Pal,CST202,Sem 3,ananya202@campus.edu\nNoEmail Student,CST203,4th,\nBad Row,,4,notanemail\n';
  const csvForm = new FormData();
  csvForm.append('file', new Blob([csvData], { type: 'text/csv' }), 'students.csv');
  const csvRes = await apiJson('/api/teachers/students/import', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: csvForm,
  });
  assert.equal(csvRes.status, 200);
  assert.equal(csvRes.data.insertedCount, 2);
  assert.equal(csvRes.data.skippedCount, 1);

  // 4. Import via PDF (.pdf) generated in Department Report format
  const pdfStream = new PassThrough();
  pdfStream.setHeader = () => {};
  const pdfChunks = [];
  pdfStream.on('data', (c) => pdfChunks.push(c));
  await generateDepartmentPDF(
    [
      {
        name: 'Vikram Bose',
        roll_no: 'CST301',
        registration_no: 'REG2025301',
        semester: 4,
        gender: 'Male',
        phone: '9830000301',
        email: 'vikram301@campus.edu',
        blood_group: 'B+',
        admission_year: 2024,
      },
    ],
    'CST',
    pdfStream
  );
  const generatedPdfBuffer = Buffer.concat(pdfChunks);
  const pdfForm = new FormData();
  pdfForm.append('file', new Blob([generatedPdfBuffer], { type: 'application/pdf' }), 'students.pdf');
  const pdfRes = await apiJson('/api/teachers/students/import', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: pdfForm,
  });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.data.insertedCount, 1);

  // 5. Unsupported file rejected with 400
  const badForm = new FormData();
  badForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'students.txt');
  const badRes = await apiJson('/api/teachers/students/import', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: badForm,
  });
  assert.equal(badRes.status, 400);
});

test('student results support PDF, CSV, and Excel (.xlsx) upload, templates, and export', async () => {
  const ExcelJS = require('exceljs');
  const PDFDocument = require('pdfkit');

  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const tToken = teacherLogin.data.token;

  // 1. Download result templates (.xlsx and .csv)
  const tplXlsx = await fetch(`${baseUrl}/api/results/upload/template?format=xlsx`, {
    headers: { Authorization: `Bearer ${tToken}` },
  });
  assert.equal(tplXlsx.status, 200);
  assert.equal(Buffer.from(await tplXlsx.arrayBuffer()).subarray(0, 2).toString(), 'PK');

  const tplCsv = await fetch(`${baseUrl}/api/results/upload/template?format=csv`, {
    headers: { Authorization: `Bearer ${tToken}` },
  });
  assert.equal(tplCsv.status, 200);
  assert.ok((await tplCsv.text()).includes('Registration No'));

  // 2. Upload results via Excel (.xlsx)
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Results');
  ws.addRow(['Registration No', 'Subject Name', 'Marks', 'Total Marks', 'Semester']);
  ws.addRow(['REG2022001', 'Compiler Design', 91, 100, 6]);
  const xlsxBuf = await wb.xlsx.writeBuffer();
  const xlsxForm = new FormData();
  xlsxForm.append('file', new Blob([xlsxBuf]), 'results.xlsx');
  const xlsxUp = await apiJson('/api/results/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: xlsxForm,
  });
  assert.equal(xlsxUp.status, 200);
  assert.equal(xlsxUp.data.insertedCount, 1);

  // 2b. Upload wide marksheet Excel (.xlsx) without explicit Semester column (falls back to student's semester)
  const wbWide = new ExcelJS.Workbook();
  const wsWide = wbWide.addWorksheet('Marks');
  wsWide.addRow(['Roll No', 'Student Name', 'Mathematics', 'Physics', 'Grade']);
  wsWide.addRow(['CST001', 'Rahul Das', '88/100', 79, 'E']);
  const wideForm = new FormData();
  wideForm.append('file', new Blob([await wbWide.xlsx.writeBuffer()]), 'wide_results.xlsx');
  const wideUp = await apiJson('/api/results/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: wideForm,
  });
  assert.equal(wideUp.status, 200);
  assert.equal(wideUp.data.insertedCount, 2);

  // 3. Upload results via PDF (.pdf)
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const pdfChunks = [];
  doc.on('data', (c) => pdfChunks.push(c));
  const pdfDone = new Promise((r) => doc.on('end', r));
  doc.text('REG2022001 Operating Systems 84 100 5');
  doc.end();
  await pdfDone;
  const pdfForm = new FormData();
  pdfForm.append('file', new Blob([Buffer.concat(pdfChunks)], { type: 'application/pdf' }), 'results.pdf');
  const pdfUp = await apiJson('/api/results/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tToken}` },
    body: pdfForm,
  });
  assert.equal(pdfUp.status, 200);
  assert.equal(pdfUp.data.insertedCount, 1);

  // 4. Teacher exports student results in PDF, CSV, and Excel
  for (const [fmt, sig] of [['pdf', '%PDF'], ['xlsx', 'PK'], ['csv', 'Registration No']]) {
    const exp = await fetch(`${baseUrl}/api/results/student/1/export?format=${fmt}`, {
      headers: { Authorization: `Bearer ${tToken}` },
    });
    assert.equal(exp.status, 200);
    const buf = Buffer.from(await exp.arrayBuffer());
    assert.ok(buf.toString('utf8').includes(sig) || buf.subarray(0, sig.length).toString() === sig);
  }

  // 5. Student exports own results in PDF, CSV, and Excel
  const sLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'rahul@campus.edu', password: 'student123' }),
  });
  const sToken = sLogin.data.token;
  for (const [fmt, sig] of [['pdf', '%PDF'], ['xlsx', 'PK'], ['csv', 'Compiler Design']]) {
    const exp = await fetch(`${baseUrl}/api/results/me/export?format=${fmt}`, {
      headers: { Authorization: `Bearer ${sToken}` },
    });
    assert.equal(exp.status, 200);
    const buf = Buffer.from(await exp.arrayBuffer());
    assert.ok(buf.toString('utf8').includes(sig) || buf.subarray(0, sig.length).toString() === sig);
  }
});

test('chatbot endpoint finds students by name/roll/semester/blood group/marks/attendance and restricts students to own data', async () => {
  const teacherLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin@campus.edu', password: 'teacher123' }),
  });
  const tToken = teacherLogin.data.token;

  // Add marks and attendance for student 1
  await apiJson('/api/results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ student_id: 1, semester: 4, marks_data: [{ subject_name: 'DBMS', marks: 90 }] }),
  });
  await apiJson('/api/attendance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ date: '2026-11-28', attendance_data: [{ student_id: 1, status: 'Present' }] }),
  });

  // Search by roll / name
  const q1 = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'Find details of Rahul' }),
  });
  assert.equal(q1.status, 200);
  assert.equal(q1.data.students.length, 1);
  assert.equal(q1.data.students[0].roll_no, 'CST001');

  // Filter by blood group (B+ matches Rahul in CST, does NOT expose ECE Priya)
  const q2 = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'blood group B+' }),
  });
  assert.equal(q2.status, 200);
  assert.equal(q2.data.students.length, 1, JSON.stringify(q2.data));

  // Cross-department student should NOT be returned to CST teacher
  const qCross = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'Find Priya' }),
  });
  assert.equal(qCross.status, 200);
  assert.equal(qCross.data.students.length, 0);

  // Results query
  const qRes = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'results of CST001' }),
  });
  assert.equal(qRes.status, 200);
  assert.equal(qRes.data.students[0].results[0].subject_name, 'DBMS');

  // Attendance query
  const qAtt = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'attendance of CST001' }),
  });
  assert.equal(qAtt.status, 200);
  assert.equal(qAtt.data.students[0].attendanceSummary.percentage, '100.00');

  // Student user can only access own data
  const sLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'CST001', password: 'student123' }),
  });
  const qStudent = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
    body: JSON.stringify({ message: 'Find Priya' }),
  });
  assert.equal(qStudent.status, 200);
  assert.equal(qStudent.data.students.length, 1);
  assert.equal(qStudent.data.students[0].roll_no, 'CST001');

  // Expanded Q&A: topper, semester breakdown, grading FAQ, math calculator, CS concept, student percentage
  const qTop = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'Topper in Sem 4' }),
  });
  assert.equal(qTop.status, 200);
  assert.ok(qTop.data.reply.includes('CST001'));

  const qSem = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tToken}` },
    body: JSON.stringify({ message: 'semester breakdown' }),
  });
  assert.equal(qSem.status, 200);
  assert.ok(qSem.data.reply.includes('Semester'));

  const qFaq = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
    body: JSON.stringify({ message: 'What is the grading scale?' }),
  });
  assert.equal(qFaq.status, 200);
  assert.ok(qFaq.data.reply.includes('O (Outstanding)'));

  const qMath = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
    body: JSON.stringify({ message: 'calculate (420 / 500) * 100' }),
  });
  assert.equal(qMath.status, 200);
  assert.ok(qMath.data.reply.includes('84'));

  const qConcept = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
    body: JSON.stringify({ message: 'What is DBMS?' }),
  });
  assert.equal(qConcept.status, 200);
  assert.ok(qConcept.data.reply.includes('DBMS'));

  const qMyPct = await apiJson('/api/chatbot/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
    body: JSON.stringify({ message: 'What is my percentage?' }),
  });
  assert.equal(qMyPct.status, 200);
  assert.ok(qMyPct.data.reply.includes('90.00%'));
});


