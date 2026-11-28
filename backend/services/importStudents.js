const ExcelJS = require('exceljs');
const { PDFParse } = require('pdf-parse');
const path = require('path');

const FIELD_ALIASES = {
  name: ['name', 'studentname', 'studentsname', 'nameofstudent', 'fullname', 'student', 'candidatename', 'stdname'],
  roll_no: ['rollno', 'roll', 'rollnumber', 'rollnum', 'rollid', 'rno', 'classroll', 'classrollno', 'universityroll', 'universityrollno', 'univroll', 'studentid'],
  registration_no: ['registrationno', 'regno', 'regdno', 'regd', 'registration', 'registrationnumber', 'regnumber', 'reg', 'regid', 'registrationid', 'universityreg', 'univreg', 'universityregno', 'enrollmentno', 'enrolmentno', 'enrollno'],
  department: ['department', 'dept', 'deptname', 'departmentname', 'branch', 'branchdept', 'stream', 'course'],
  semester: ['semester', 'sem', 'term', 'currentsemester', 'currentsem'],
  gender: ['gender', 'sex'],
  dob: ['dob', 'dateofbirth', 'birthdate', 'birthday'],
  phone: ['phone', 'phonenumber', 'phoneno', 'mobile', 'mobileno', 'mobilenumber', 'mob', 'mobno', 'contact', 'contactno', 'contactnumber', 'tel', 'whatsappno'],
  email: ['email', 'emailaddress', 'emailid', 'mail', 'mailid', 'studentemail', 'studentmail'],
  address: ['address', 'residentialaddress', 'currentaddress'],
  guardian_name: ['guardianname', 'guardian', 'parentname', 'parentsname', 'fathername', 'fathersname'],
  guardian_phone: ['guardianphone', 'guardiancontact', 'guardianno', 'guardianmobile', 'emergencycontact', 'parentphone', 'fatherphone', 'fathersphone'],
  blood_group: ['bloodgroup', 'bloodgrp', 'blood', 'bgroup', 'bg'],
  admission_year: ['admissionyear', 'admyr', 'admyear', 'admission', 'year', 'yearofadmission', 'batch'],
  password: ['password', 'pass'],
};

const normalizeKey = (value = '') =>
  String(value).trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const ALIAS_TO_FIELD = new Map();
for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
  aliases.forEach((alias) => ALIAS_TO_FIELD.set(normalizeKey(alias), field));
}

function mapHeaderToField(headerText) {
  const norm = normalizeKey(headerText);
  return ALIAS_TO_FIELD.get(norm) || null;
}

function splitDelimitedLine(line, delimiter = ',') {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 5).join('\n');
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    const count = sample.split(delim).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

function findHeaderRowIndex(rows) {
  let bestIdx = -1;
  let bestMatches = 0;
  const maxScan = Math.min(rows.length, 15);

  for (let i = 0; i < maxScan; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    let matches = 0;
    const seen = new Set();
    for (const cell of row) {
      const field = mapHeaderToField(cell);
      if (field && !seen.has(field)) {
        seen.add(field);
        matches += 1;
      }
    }
    if (matches > bestMatches) {
      bestMatches = matches;
      bestIdx = i;
    }
  }

  return bestMatches >= 2 ? bestIdx : -1;
}

function rowsToRecords(rows, startOffset = 0) {
  const headerIdx = findHeaderRowIndex(rows);
  if (headerIdx === -1) {
    return [];
  }
  const headers = rows[headerIdx].map((cell) => mapHeaderToField(cell));
  const records = [];

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const rawRow = rows[i];
    if (!Array.isArray(rawRow)) continue;
    const nonEmpty = rawRow.some((val) => val !== null && val !== undefined && String(val).trim() !== '');
    if (!nonEmpty) continue;

    const record = { _rowNumber: startOffset + i + 1 };
    headers.forEach((field, colIdx) => {
      if (!field) return;
      const cellVal = rawRow[colIdx];
      if (cellVal !== undefined && cellVal !== null) {
        record[field] = cellVal;
      }
    });
    records.push(record);
  }

  return records;
}

function extractExcelCellValue(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    if (val.result !== undefined) return extractExcelCellValue(val.result);
    if (val.text !== undefined) return String(val.text).trim();
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('').trim();
    }
    if (val.hyperlink && val.text) return String(val.text).trim();
  }
  return String(val).trim();
}

async function parseExcelBuffer(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets.find((ws) => ws.rowCount > 0);
  if (!worksheet) return [];

  const rows = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const values = [];
    const maxCol = Math.max(row.cellCount, row.values.length - 1);
    for (let c = 1; c <= maxCol; c += 1) {
      values.push(extractExcelCellValue(row.getCell(c).value));
    }
    rows.push(values);
  });

  return rowsToRecords(rows, 0);
}

function parseCsvBuffer(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n').filter((line) => line.trim());
  if (!lines.length) return [];

  const delimiter = detectDelimiter(lines);
  const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
  return rowsToRecords(rows, 0);
}

function parseSpaceSeparatedPdfLine(line, rowNumber, fallbackDept) {
  let trimmed = line.trim();
  if (!trimmed) return null;

  // Skip obvious header/title lines
  if (/^(name\b|sl\.?\s*no\b|s\.?\s*no\b|department:|total\s+students)/i.test(trimmed)) {
    return null;
  }

  // Strip optional leading serial number (e.g. "1 ", "1. ", "02 ")
  trimmed = trimmed.replace(/^\d{1,4}[.)]?\s+/, '');

  const emailMatch = trimmed.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
  let email = '';
  let beforeEmail = trimmed;
  let afterEmail = '';

  if (emailMatch) {
    email = emailMatch[0];
    const emailIdx = trimmed.indexOf(email);
    beforeEmail = trimmed.slice(0, emailIdx).trim();
    afterEmail = trimmed.slice(emailIdx + email.length).trim();
  }

  const beforeTokens = beforeEmail.split(/\s+/).filter(Boolean);
  const afterTokens = afterEmail.split(/\s+/).filter(Boolean);

  let blood_group = '';
  let admission_year = '';
  for (const tok of afterTokens) {
    if (!blood_group && /^(A|B|AB|O)[+-]$/i.test(tok)) {
      blood_group = tok.toUpperCase();
    } else if (!admission_year && /^(19|20)\d{2}$/.test(tok)) {
      admission_year = tok;
    }
  }

  let phone = '';
  let gender = '';
  let semester = '';
  let department = fallbackDept || '';

  const remaining = [...beforeTokens];
  if (!emailMatch && remaining.length) {
    if (remaining.length && /^(19|20)\d{2}$/.test(remaining[remaining.length - 1])) {
      admission_year = remaining.pop();
    }
    if (remaining.length && /^(A|B|AB|O)[+-]$/i.test(remaining[remaining.length - 1])) {
      blood_group = remaining.pop().toUpperCase();
    }
  }
  if (remaining.length && /^\+?\d[\d-]{6,14}$/.test(remaining[remaining.length - 1])) {
    phone = remaining.pop();
  }
  if (remaining.length && /^(Male|Female|Other|M|F)$/i.test(remaining[remaining.length - 1])) {
    const g = remaining.pop();
    gender = /^m$/i.test(g) ? 'Male' : /^f$/i.test(g) ? 'Female' : g[0].toUpperCase() + g.slice(1).toLowerCase();
  }
  if (remaining.length && /^[1-8]$/.test(remaining[remaining.length - 1])) {
    semester = remaining.pop();
  }
  if (remaining.length && /^(CST|ETCE|ECE|EEE|EE|ME|CE)$/i.test(remaining[remaining.length - 1])) {
    department = remaining.pop().toUpperCase();
  }

  let registration_no = '';
  let roll_no = '';

  if (remaining.length >= 2 && /[A-Z0-9_-]*\d+[A-Z0-9_-]*/i.test(remaining[remaining.length - 1])) {
    const prev = remaining[remaining.length - 2];
    if (/[A-Z0-9_-]*\d+[A-Z0-9_-]*/i.test(prev) && remaining.length >= 3) {
      registration_no = remaining.pop();
      roll_no = remaining.pop();
    } else {
      roll_no = remaining.pop();
      registration_no = roll_no;
    }
  } else if (remaining.length >= 2 && emailMatch) {
    roll_no = remaining.pop();
    registration_no = roll_no;
  }

  const name = remaining.join(' ').trim();
  if (!name || !roll_no || (!email && !semester && !phone && !department)) return null;

  return {
    _rowNumber: rowNumber,
    name,
    roll_no,
    registration_no: registration_no || roll_no,
    department,
    semester,
    gender,
    phone,
    email,
    blood_group,
    admission_year,
  };
}

function parseKeyValuePdfLines(lines) {
  const records = [];
  let current = {};
  let blockStart = 1;

  const flush = () => {
    if (Object.keys(current).length >= 3) {
      records.push({ _rowNumber: blockStart, ...current });
    }
    current = {};
  };

  lines.forEach((line, idx) => {
    const match = line.match(/^([A-Za-z0-9 ._/-]{2,30}):\s*(.+)$/);
    if (!match) {
      if (!line.trim()) flush();
      return;
    }
    const field = mapHeaderToField(match[1]);
    if (!field) return;

    if (field === 'name' && current.name) {
      flush();
      blockStart = idx + 1;
    }
    if (Object.keys(current).length === 0) {
      blockStart = idx + 1;
    }
    current[field] = match[2].trim();
  });
  flush();

  return records;
}

async function parsePdfBuffer(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const tableResult = await parser.getTable().catch(() => null);
    const textResult = await parser.getText();

    // 1. Try structured PDF tables first if multi-column
    if (tableResult && Array.isArray(tableResult.pages)) {
      const allTableRows = [];
      for (const page of tableResult.pages) {
        if (!Array.isArray(page.tables)) continue;
        for (const table of page.tables) {
          if (Array.isArray(table)) {
            table.forEach((row) => {
              if (Array.isArray(row) && row.length >= 2) {
                allTableRows.push(row.map((c) => String(c ?? '').trim()));
              }
            });
          }
        }
      }
      if (allTableRows.length >= 2) {
        const mapped = rowsToRecords(allTableRows, 0);
        if (mapped.length > 0) return mapped;
      }
    }

    const rawText = (textResult && textResult.text) || '';
    const lines = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^--\s*\d+\s+of\s+\d+\s*--$/i.test(l) && !/^Generated on /i.test(l));

    if (!lines.length) return [];

    // 2. Try delimited lines (CSV / pipe / semicolon / tab inside PDF)
    const delimitedCandidate = lines.filter((l) => /[,;|\t]/.test(l));
    if (delimitedCandidate.length >= 2) {
      const delim = detectDelimiter(delimitedCandidate);
      const splitRows = delimitedCandidate.map((l) => splitDelimitedLine(l, delim));
      const mapped = rowsToRecords(splitRows, 0);
      if (mapped.length > 0) return mapped;
    }

    // 3. Try key-value blocks (e.g., "Name: ...", "Roll No: ...", "Email: ...")
    const kvRecords = parseKeyValuePdfLines(lines);
    if (kvRecords.length > 0) return kvRecords;

    // 4. Parse space-separated report lines (including BPC/SMS department PDF exports)
    let fallbackDept = '';
    const deptHeaderLine = lines.find((l) => /^Department:\s*([A-Za-z0-9_-]+)/i.test(l));
    if (deptHeaderLine) {
      const m = deptHeaderLine.match(/^Department:\s*([A-Za-z0-9_-]+)/i);
      if (m) fallbackDept = m[1].trim().toUpperCase();
    }

    const spaceRecords = [];
    lines.forEach((line, idx) => {
      const parsed = parseSpaceSeparatedPdfLine(line, idx + 1, fallbackDept);
      if (parsed) spaceRecords.push(parsed);
    });

    return spaceRecords;
  } finally {
    await parser.destroy().catch(() => {});
  }
}

function normalizeDateValue(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }

  const str = String(value).trim();
  if (!str || str === '—' || str === '-') return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return null;
}

function cleanOptionalText(val) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return null;
  return s;
}

async function parseStudentImportFile(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext === '.xlsx') {
    return parseExcelBuffer(file.buffer);
  }
  if (ext === '.csv') {
    return parseCsvBuffer(file.buffer);
  }
  if (ext === '.pdf') {
    return parsePdfBuffer(file.buffer);
  }
  const err = new Error('Unsupported file format. Upload .xlsx, .csv, or .pdf');
  err.status = 400;
  throw err;
}

function parseSemesterValue(value) {
  if (value === undefined || value === null) return null;
  const str = String(value).trim();
  if (!str) return null;
  const roman = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
  const upper = str.toUpperCase();
  if (roman[upper]) return roman[upper];
  const match = str.match(/(\d+)/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isInteger(num) && num >= 1 && num <= 8 ? num : null;
}

const DEPT_NAME_MAP = {
  cst: 'CST',
  computerscience: 'CST',
  computerscienceandtechnology: 'CST',
  computersciencetechnology: 'CST',
  etce: 'ETCE',
  electronicsandtelecommunication: 'ETCE',
  electronicsandtelecommunicationengineering: 'ETCE',
  ece: 'ECE',
  electronicsandcommunication: 'ECE',
  electronicsandcommunicationengineering: 'ECE',
  eee: 'EEE',
  electricalandelectronics: 'EEE',
  electricalandelectronicsengineering: 'EEE',
  ee: 'EE',
  electrical: 'EE',
  electricalengineering: 'EE',
  me: 'ME',
  mechanical: 'ME',
  mechanicalengineering: 'ME',
  ce: 'CE',
  civil: 'CE',
  civilengineering: 'CE',
};

function normalizeDepartmentValue(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const key = normalizeKey(raw);
  return DEPT_NAME_MAP[key] || raw;
}

module.exports = {
  parseStudentImportFile,
  normalizeDateValue,
  cleanOptionalText,
  parseSemesterValue,
  normalizeDepartmentValue,
};
