const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { PDFParse } = require('pdf-parse');
const path = require('path');
const { parseSemesterValue } = require('./importStudents');

const RESULT_FIELD_ALIASES = {
  registration_no: [
    'registrationno', 'regno', 'regdno', 'regd', 'registration', 'registrationnumber', 'regnumber',
    'rollno', 'roll', 'rollnumber', 'rollid', 'studentid',
    'classroll', 'classrollno', 'universityroll', 'universityrollno', 'univroll',
    'universityreg', 'universityregno', 'enrollmentno', 'enrolmentno', 'enrollno',
  ],
  subject_name: [
    'subjectname', 'subject', 'subname', 'sub', 'subjecttitle', 'course', 'coursename', 'coursecode', 'paper', 'papername',
  ],
  marks: [
    'marks', 'score', 'mark', 'obtainedmarks', 'marksobtained', 'obtained', 'marksscored', 'scored',
  ],
  total_marks: [
    'totalmarks', 'total', 'fullmarks', 'maxmarks', 'maximummarks', 'outof',
  ],
  semester: [
    'semester', 'sem', 'term', 'currentsemester', 'currentsem',
  ],
};

const WIDE_METADATA_HEADERS = new Set([
  'sl', 'slno', 'sno', 'srno', 'serialno', 'no', 'id',
  'name', 'studentname', 'studentsname', 'fullname', 'nameofstudent',
  'department', 'dept', 'branch', 'stream', 'email', 'emailid', 'phone', 'mobile',
  'total', 'grandtotal', 'totalmarks', 'fullmarks', 'maxmarks',
  'percentage', 'pct', 'percent', 'grade', 'cgpa', 'sgpa', 'status', 'result', 'remarks', 'passfail',
]);

const normalizeKey = (value = '') =>
  String(value).trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const ALIAS_TO_FIELD = new Map();
for (const [field, aliases] of Object.entries(RESULT_FIELD_ALIASES)) {
  aliases.forEach((alias) => ALIAS_TO_FIELD.set(normalizeKey(alias), field));
}

function mapHeaderToField(headerText) {
  return ALIAS_TO_FIELD.get(normalizeKey(headerText)) || null;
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
  let bestScore = 0;
  const maxScan = Math.min(rows.length, 15);

  for (let i = 0; i < maxScan; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    let matches = 0;
    let hasRegOrRoll = false;
    const seen = new Set();
    for (const cell of row) {
      const field = mapHeaderToField(cell);
      if (field && !seen.has(field)) {
        seen.add(field);
        matches += 1;
        if (field === 'registration_no') hasRegOrRoll = true;
      }
    }
    const nonEmptyCount = row.filter((c) => String(c ?? '').trim() !== '').length;
    // Allow wide marksheet headers (e.g. Roll No, Name, Math, Physics, DBMS)
    const score = matches >= 2 ? matches * 10 : (hasRegOrRoll && nonEmptyCount >= 3 ? 15 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore > 0 ? bestIdx : -1;
}

function rowsToResultRecords(rows) {
  const headerIdx = findHeaderRowIndex(rows);
  if (headerIdx === -1) return [];
  const rawHeaders = rows[headerIdx].map((cell) => String(cell ?? '').trim());
  const mappedHeaders = rawHeaders.map((cell) => mapHeaderToField(cell));
  const hasSubjectAndMarks = mappedHeaders.includes('subject_name') && mappedHeaders.includes('marks');
  const regColIdx = mappedHeaders.indexOf('registration_no');
  const semColIdx = mappedHeaders.indexOf('semester');
  const totalColIdx = mappedHeaders.indexOf('total_marks');
  const records = [];

  if (hasSubjectAndMarks) {
    for (let i = headerIdx + 1; i < rows.length; i += 1) {
      const rawRow = rows[i];
      if (!Array.isArray(rawRow)) continue;
      const nonEmpty = rawRow.some((val) => val !== null && val !== undefined && String(val).trim() !== '');
      if (!nonEmpty) continue;

      const record = { _rowNumber: i + 1 };
      mappedHeaders.forEach((field, colIdx) => {
        if (!field) return;
        const cellVal = rawRow[colIdx];
        if (cellVal !== undefined && cellVal !== null) {
          record[field] = String(cellVal).trim();
        }
      });
      records.push(record);
    }
    return records;
  }

  // Wide marksheet mode: columns are subjects (e.g. Roll No | Name | Math | Physics | DBMS)
  if (regColIdx !== -1) {
    const subjectColumns = [];
    rawHeaders.forEach((headerText, idx) => {
      if (!headerText || idx === regColIdx || idx === semColIdx || idx === totalColIdx) return;
      if (mappedHeaders[idx]) return;
      if (WIDE_METADATA_HEADERS.has(normalizeKey(headerText))) return;
      subjectColumns.push({ idx, subjectName: headerText });
    });

    if (subjectColumns.length > 0) {
      for (let i = headerIdx + 1; i < rows.length; i += 1) {
        const rawRow = rows[i];
        if (!Array.isArray(rawRow)) continue;
        const regVal = String(rawRow[regColIdx] ?? '').trim();
        if (!regVal) continue;
        const semVal = semColIdx !== -1 ? String(rawRow[semColIdx] ?? '').trim() : '';
        const totalVal = totalColIdx !== -1 ? String(rawRow[totalColIdx] ?? '').trim() : '';

        subjectColumns.forEach(({ idx, subjectName }) => {
          const markCell = String(rawRow[idx] ?? '').trim();
          if (!markCell) return;
          records.push({
            _rowNumber: i + 1,
            registration_no: regVal,
            subject_name: subjectName,
            marks: markCell,
            total_marks: totalVal || undefined,
            semester: semVal || undefined,
          });
        });
      }
    }
  }

  return records;
}

function extractExcelCellValue(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (val.result !== undefined) return extractExcelCellValue(val.result);
    if (val.text !== undefined) return String(val.text).trim();
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('').trim();
    }
  }
  return String(val).trim();
}

async function parseResultExcelBuffer(buffer) {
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

  return rowsToResultRecords(rows);
}

function parseResultCsvBuffer(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n').filter((line) => line.trim());
  if (!lines.length) return [];
  const delimiter = detectDelimiter(lines);
  const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
  return rowsToResultRecords(rows);
}

function parseKeyValueResultPdfLines(lines) {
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

    if (field === 'registration_no' && current.registration_no) {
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

function parseSpaceSeparatedResultPdfLine(line, rowNumber, fallbackRegNo = '') {
  let trimmed = line.trim();
  if (!trimmed) return null;
  if (/^(?:registration\s*(?:no|number)?|reg\.?\s*no|roll\s*(?:no|number)?|subject\s*(?:name)?|sl\.?\s*no|s\.?\s*no|semester\s+subject)\b|^(?:student:|academic\s+result)/i.test(trimmed)) {
    return null;
  }

  // Strip leading serial number e.g. "1. " or "1 "
  trimmed = trimmed.replace(/^\d{1,4}[.)]\s+/, '');

  // Normalize "85/100" -> "85 100"
  trimmed = trimmed.replace(/\b(\d{1,4})\s*\/\s*(\d{1,4})\b/g, '$1 $2');

  // Remove trailing grade token if present (O, E, A, B, C, D, F)
  let tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length >= 4 && /^[OEABCDF]$/i.test(tokens[tokens.length - 1])) {
    tokens.pop();
  }

  let semester = '';
  // Check trailing "Sem 4" or "Semester 4"
  if (tokens.length >= 4 && /^(sem|semester)$/i.test(tokens[tokens.length - 2]) && parseSemesterValue(tokens[tokens.length - 1])) {
    semester = String(parseSemesterValue(tokens.pop()));
    tokens.pop();
  }

  // Collect trailing numeric values (marks, total_marks, semester)
  const trailingNums = [];
  while (tokens.length && /^\d{1,4}$/.test(tokens[tokens.length - 1]) && trailingNums.length < 3) {
    trailingNums.unshift(Number(tokens.pop()));
  }

  let marks = '';
  let total_marks = '';
  if (trailingNums.length === 3) {
    marks = String(trailingNums[0]);
    total_marks = String(trailingNums[1]);
    semester = semester || String(trailingNums[2]);
  } else if (trailingNums.length === 2) {
    if (!semester && trailingNums[1] >= 1 && trailingNums[1] <= 8 && trailingNums[0] <= 100) {
      marks = String(trailingNums[0]);
      semester = String(trailingNums[1]);
    } else {
      marks = String(trailingNums[0]);
      total_marks = String(trailingNums[1]);
    }
  } else if (trailingNums.length === 1) {
    marks = String(trailingNums[0]);
  } else {
    return null;
  }

  if (!tokens.length) return null;

  // Check if leading "Sem 4" or "4" appears before subject when fallbackRegNo is known
  let registration_no = '';
  if (fallbackRegNo && /^(sem|semester)$/i.test(tokens[0]) && tokens[1] && parseSemesterValue(tokens[1])) {
    semester = semester || String(parseSemesterValue(tokens[1]));
    tokens = tokens.slice(2);
    registration_no = fallbackRegNo;
  } else if (tokens.length >= 2 && /[A-Z0-9_-]*\d+[A-Z0-9_-]*/i.test(tokens[0])) {
    registration_no = tokens.shift();
  } else if (fallbackRegNo) {
    registration_no = fallbackRegNo;
  } else {
    return null;
  }

  const subject_name = tokens.join(' ').trim();
  if (!registration_no || !subject_name || marks === '') return null;

  return {
    _rowNumber: rowNumber,
    registration_no,
    subject_name,
    marks,
    total_marks: total_marks || '100',
    semester,
  };
}

async function parseResultPdfBuffer(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const tableResult = await parser.getTable().catch(() => null);
    const textResult = await parser.getText();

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
        const mapped = rowsToResultRecords(allTableRows);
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

    // Try delimited lines inside PDF
    const delimitedCandidate = lines.filter((l) => /[,;|\t]/.test(l));
    if (delimitedCandidate.length >= 2) {
      const delim = detectDelimiter(delimitedCandidate);
      const splitRows = delimitedCandidate.map((l) => splitDelimitedLine(l, delim));
      const mapped = rowsToResultRecords(splitRows);
      if (mapped.length > 0) return mapped;
    }

    // Try key-value blocks inside PDF
    const kvRecords = parseKeyValueResultPdfLines(lines);
    if (kvRecords.length > 0) return kvRecords;

    // Detect single-student header registration/roll if present in exported marksheet PDFs
    let fallbackRegNo = '';
    const regHeaderLine = lines.find((l) => /(?:Registration\s*No|Reg\.?\s*No|Roll\s*No)\s*:\s*([A-Z0-9_-]+)/i.test(l));
    if (regHeaderLine) {
      const m = regHeaderLine.match(/(?:Registration\s*No|Reg\.?\s*No|Roll\s*No)\s*:\s*([A-Z0-9_-]+)/i);
      if (m) fallbackRegNo = m[1].trim();
    }

    const spaceRecords = [];
    lines.forEach((line, idx) => {
      const parsed = parseSpaceSeparatedResultPdfLine(line, idx + 1, fallbackRegNo);
      if (parsed) spaceRecords.push(parsed);
    });

    return spaceRecords;
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function parseResultImportFile(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext === '.xlsx') {
    return parseResultExcelBuffer(file.buffer);
  }
  if (ext === '.csv') {
    return parseResultCsvBuffer(file.buffer);
  }
  if (ext === '.pdf') {
    return parseResultPdfBuffer(file.buffer);
  }
  const err = new Error('Only .pdf, .csv, or .xlsx files are allowed.');
  err.status = 400;
  throw err;
}

// ─── RESULT EXPORTS (PDF, CSV, EXCEL) ─────────────────────────────────────────
async function generateResultsPDF(student, results, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const finished = new Promise((resolve, reject) => {
    res.on('finish', resolve);
    res.on('error', reject);
    doc.on('error', reject);
  });

  const filename = `student_${student.roll_no}_results.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);

  doc.rect(0, 0, doc.page.width, 96).fill('#1e3a5f');
  doc.fillColor('#ffffff').fontSize(20).font('Helvetica-Bold')
    .text('Academic Result Report', 40, 26);
  doc.fontSize(11).font('Helvetica')
    .text('Student Management System', 40, 54);
  doc.fillColor('#f39c12').rect(0, 96, doc.page.width, 4).fill();

  let y = 116;
  doc.fillColor('#1e3a5f').fontSize(14).font('Helvetica-Bold')
    .text(student.name, 40, y);
  y += 20;
  doc.fillColor('#2c3e50').fontSize(10).font('Helvetica')
    .text(`Roll No: ${student.roll_no}   |   Registration No: ${student.registration_no}   |   Department: ${student.department}`, 40, y);
  y += 28;

  if (!results.length) {
    doc.fontSize(12).text('No results available for this student.', 40, y);
    doc.end();
    await finished;
    return;
  }

  const cols = [
    { label: 'Semester', width: 85 },
    { label: 'Subject', width: 235 },
    { label: 'Marks', width: 95 },
    { label: 'Grade', width: 95 },
  ];

  const drawHeaderRow = (yPos) => {
    doc.rect(40, yPos, 510, 24).fill('#2980b9');
    let cx = 40;
    doc.fillColor('#ffffff').fontSize(10).font('Helvetica-Bold');
    cols.forEach((col) => {
      doc.text(col.label, cx + 6, yPos + 7, { width: col.width - 10 });
      cx += col.width;
    });
    return yPos + 24;
  };

  y = drawHeaderRow(y);

  results.forEach((r, idx) => {
    if (y + 22 > doc.page.height - 60) {
      doc.addPage({ size: 'A4', margin: 40 });
      y = drawHeaderRow(40);
    }
    if (idx % 2 === 0) {
      doc.rect(40, y, 510, 22).fill('#ecf0f1');
    }
    doc.fillColor('#2c3e50').fontSize(9.5).font('Helvetica');
    let cx = 40;
    const rowVals = [
      `Sem ${r.semester}`,
      String(r.subject_name),
      `${r.marks}/${r.total_marks}`,
      String(r.grade),
    ];
    cols.forEach((col, cIdx) => {
      doc.text(rowVals[cIdx], cx + 6, y + 6, { width: col.width - 10 });
      cx += col.width;
    });
    doc.rect(40, y, 510, 22).stroke('#d0d7de');
    y += 22;
  });

  doc.rect(0, doc.page.height - 36, doc.page.width, 36).fill('#1e3a5f');
  doc.fillColor('#ffffff').fontSize(9).font('Helvetica')
    .text(`Generated on ${new Date().toLocaleDateString('en-IN')}  |  Student Management System`, 40, doc.page.height - 24, {
      align: 'center',
      lineBreak: false,
    });

  doc.end();
  await finished;
}

async function generateResultsExcel(student, results, res) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Student Management System';
  const sheet = workbook.addWorksheet('Academic Results');

  sheet.mergeCells('A1:E1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `Academic Results – ${student.name} (${student.roll_no} / ${student.registration_no})`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FF1e3a5f' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFbdd7ee' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  const headers = ['Registration No', 'Semester', 'Subject Name', 'Marks', 'Total Marks', 'Grade'];
  const headerRow = sheet.getRow(2);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1e3a5f' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  headerRow.height = 24;

  results.forEach((r) => {
    sheet.addRow([
      student.registration_no,
      r.semester,
      r.subject_name,
      r.marks,
      r.total_marks,
      r.grade,
    ]);
  });

  sheet.columns = [
    { width: 18 },
    { width: 12 },
    { width: 28 },
    { width: 12 },
    { width: 14 },
    { width: 10 },
  ];

  const filename = `student_${student.roll_no}_results.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
  res.end();
}

function generateResultsCSV(student, results, res) {
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Registration No', 'Roll No', 'Student Name', 'Semester', 'Subject Name', 'Marks', 'Total Marks', 'Grade'].join(','),
  ];
  results.forEach((r) => {
    lines.push([
      escape(student.registration_no),
      escape(student.roll_no),
      escape(student.name),
      r.semester,
      escape(r.subject_name),
      r.marks,
      r.total_marks,
      escape(r.grade),
    ].join(','));
  });

  const filename = `student_${student.roll_no}_results.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(lines.join('\n') + '\n');
}

module.exports = {
  parseResultImportFile,
  generateResultsPDF,
  generateResultsExcel,
  generateResultsCSV,
};
