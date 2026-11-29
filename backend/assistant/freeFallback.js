const { executeTool } = require('./tools');

/**
 * Safe recursive-descent math evaluator (no eval/Function).
 */
function evaluateSafeMath(expr) {
  const clean = String(expr || '').replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/().]+$/.test(clean)) return null;
  let pos = 0;

  function peek() {
    return clean[pos];
  }
  function parseExpression() {
    let val = parseTerm();
    if (val === null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = clean[pos++];
      const right = parseTerm();
      if (right === null) return null;
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }
  function parseTerm() {
    let val = parseFactor();
    if (val === null) return null;
    while (peek() === '*' || peek() === '/') {
      const op = clean[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/' && right === 0) return null;
      val = op === '*' ? val * right : val / right;
    }
    return val;
  }
  function parseFactor() {
    if (peek() === '+' || peek() === '-') {
      const sign = clean[pos++] === '-' ? -1 : 1;
      const inner = parseFactor();
      return inner === null ? null : sign * inner;
    }
    if (peek() === '(') {
      pos += 1;
      const inner = parseExpression();
      if (peek() !== ')') return null;
      pos += 1;
      return inner;
    }
    const start = pos;
    let seenDot = false;
    while (pos < clean.length && (/[0-9]/.test(clean[pos]) || (clean[pos] === '.' && !seenDot))) {
      if (clean[pos] === '.') seenDot = true;
      pos += 1;
    }
    if (start === pos) return null;
    const num = Number(clean.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const res = parseExpression();
  if (pos !== clean.length || res === null || !Number.isFinite(res)) return null;
  return Number.isInteger(res) ? res : Number(res.toFixed(4));
}

function summarizeSentences(text, maxChars = 420) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars);
  const lastDot = cut.lastIndexOf('.');
  return lastDot > 120 ? cut.slice(0, lastDot + 1) : `${cut.trim()}...`;
}

function extractSearchTopic(question) {
  return String(question || '')
    .trim()
    .replace(/^(?:can you |please |could you )?(?:tell me about|what is the|what is a|what is an|what is|what are|who was|who is|explain|define|meaning of|history of|how does|how do|describe)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();
}

/**
 * Keyless public knowledge fallback (math, time, DuckDuckGo Instant Answer, Wikipedia).
 * Used only when the primary/free LLM hits its rate limit (e.g. Pollinations 45s IP limit).
 */
async function answerGeneralWithFreeApis(question) {
  const trimmed = String(question || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // Conversational greetings
  if (/^(hi|hello|hey|hii|good morning|good afternoon|good evening)\b/i.test(lower) && lower.length < 30) {
    return 'Hi! Ask me anything — your attendance, marks, courses, notices, or any study, coding, math, or general knowledge question.';
  }

  // Date & time
  if (/\b(today'?s date|current date|what date|current time|what time|what day is it)\b/i.test(lower)) {
    return `Current date and time: ${new Date().toLocaleString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })}.`;
  }

  // Safe arithmetic calculator
  const mathStripped = lower
    .replace(/^(?:calculate|compute|solve|eval(?:uate)?|what is|what's|whats)\s+/i, '')
    .replace(/[?=]+$/g, '')
    .trim();
  if (/^[0-9+\-*/().\s]+$/.test(mathStripped) && /[+\-*/]/.test(mathStripped)) {
    const val = evaluateSafeMath(mathStripped);
    if (val !== null) return `${mathStripped} = ${val}`;
  }

  const topic = extractSearchTopic(trimmed) || trimmed;

  // 1) DuckDuckGo Instant Answer JSON API (keyless)
  try {
    const ddgResp = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(topic)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (ddgResp.ok) {
      const ddg = await ddgResp.json();
      const candidate = ddg.AbstractText || ddg.Answer || ddg.Definition;
      if (candidate && candidate.trim()) {
        return summarizeSentences(candidate);
      }
    }
  } catch {
    // Fall through to Wikipedia
  }

  // 2) Wikipedia search + summary REST API (keyless)
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&srlimit=1&utf8=&format=json`;
    const sResp = await fetch(searchUrl, { signal: AbortSignal.timeout(5000) });
    if (sResp.ok) {
      const sJson = await sResp.json();
      const hitTitle = sJson?.query?.search?.[0]?.title;
      if (hitTitle) {
        const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hitTitle.replace(/ /g, '_'))}`;
        const sumResp = await fetch(sumUrl, { signal: AbortSignal.timeout(5000) });
        if (sumResp.ok) {
          const sumJson = await sumResp.json();
          if (sumJson?.extract) {
            return summarizeSentences(sumJson.extract);
          }
        }
      }
    }
  } catch {
    // Fall through gracefully
  }

  return null;
}

/**
 * Format executed database tool results into readable plain spoken text if the LLM
 * hits a rate limit on the synthesis step after tools already ran.
 */
function formatToolResultsSummary(toolOutcomes) {
  if (!Array.isArray(toolOutcomes) || toolOutcomes.length === 0) return '';
  const parts = [];

  for (const { name, result } of toolOutcomes) {
    if (!result) continue;
    if (result.error) {
      parts.push(result.error);
      continue;
    }

    if (name === 'get_my_marks') {
      if (!result.marks?.length) {
        parts.push('No exam marks have been recorded for you yet.');
      } else {
        const list = result.marks.slice(0, 6).map((m) => `${m.subject} (Sem ${m.semester}): ${m.marks}/${m.totalMarks} (${m.grade})`);
        parts.push(`Your marks: ${list.join(', ')}.`);
      }
    } else if (name === 'get_my_attendance') {
      if (!result.totalDays) {
        parts.push('No attendance records found yet.');
      } else {
        const warn = result.percentage < 75 ? ' This is below the 75% requirement.' : ' You meet the 75% requirement.';
        parts.push(`Your attendance is ${result.percentage}% (${result.presentDays}/${result.totalDays} days).${warn}`);
      }
    } else if (name === 'get_weakest_course') {
      if (!result.weakestSubject) {
        parts.push('No marks recorded yet to identify your weakest course.');
      } else {
        const w = result.weakestSubject;
        parts.push(`Your weakest subject is ${w.subject} at ${w.percentage}% (${w.marks}/${w.totalMarks}, Grade ${w.grade}).`);
      }
    } else if (name === 'get_my_courses') {
      const names = (result.courses || []).map((c) => c.name);
      parts.push(
        names.length
          ? `${result.department} Semester ${result.semester} subjects: ${names.join(', ')}.`
          : `You are enrolled in ${result.department} Semester ${result.semester}.`
      );
    } else if (name === 'get_notices') {
      if (!result.notices?.length) {
        parts.push('There are no recent notices right now.');
      } else {
        const items = result.notices.slice(0, 3).map((n) => `${n.title}: ${n.body}`);
        parts.push(`Latest notices: ${items.join(' | ')}`);
      }
    } else if (name === 'get_my_teaching_courses') {
      const items = (result.courses || []).map((c) => `${c.courseId} (${c.studentCount} students)`);
      parts.push(items.length ? `Teaching courses: ${items.join(', ')}.` : 'No courses found.');
    } else if (name === 'get_low_attendance_students') {
      if (!result.lowAttendanceStudents?.length) {
        parts.push(`No students below 75% attendance in ${result.courseId}.`);
      } else {
        const list = result.lowAttendanceStudents.slice(0, 5).map((s) => `${s.name} (${s.percentage}%)`);
        parts.push(`Students below 75% in ${result.courseId}: ${list.join(', ')}.`);
      }
    } else if (name === 'get_course_summary') {
      parts.push(
        `${result.courseId}: ${result.studentCount} students` +
        `${result.averageAttendancePct !== null ? `, avg attendance ${result.averageAttendancePct}%` : ''}` +
        `${result.averageMarksPct !== null ? `, avg marks ${result.averageMarksPct}%` : ''}.`
      );
    } else if (name === 'get_system_stats') {
      parts.push(`Total enrolled students: ${result.totalStudents}.`);
    } else if (name === 'request_navigation' && result.navigate) {
      parts.push(`Opening ${result.page.replace(/_/g, ' ')}.`);
    }
  }

  return parts.join(' ').trim();
}

/**
 * Fallback campus tool runner when the free keyless LLM is temporarily in its 45s cooldown.
 */
async function tryFallbackCampusAnswer(message, ctx) {
  const lower = String(message || '').toLowerCase();
  const semMatch = lower.match(/\bsem(?:ester)?\s*([1-8])\b/i);
  const courseId = semMatch ? `${ctx.department ? `${ctx.department}-` : ''}SEM${semMatch[1]}` : `${ctx.department ? `${ctx.department}-` : ''}SEM4`;

  const planned = [];
  if (ctx.role === 'student') {
    if (/\bweakest|lowest mark|worst\b/i.test(lower)) planned.push(['get_weakest_course', {}]);
    else if (/\bmarks?|grades?|results?|scores?\b/i.test(lower)) planned.push(['get_my_marks', {}]);
    if (/\battendance|present|absent|75%\b/i.test(lower)) planned.push(['get_my_attendance', {}]);
    if (/\bcourses?|subjects?\b/i.test(lower)) planned.push(['get_my_courses', {}]);
  } else {
    if (/\blow attendance|below 75|shortage\b/i.test(lower)) planned.push(['get_low_attendance_students', { courseId }]);
    else if (/\bsummary|average|stats\b/i.test(lower)) planned.push(['get_course_summary', { courseId }]);
    if (/\bteaching|my courses\b/i.test(lower)) planned.push(['get_my_teaching_courses', {}]);
    if (/\bface attendance\b/i.test(lower) && /\bopen|go to|navigate|show\b/i.test(lower)) {
      planned.push(['request_navigation', { page: 'face_attendance' }]);
    }
  }
  if (/\bnotices?|announcements?\b/i.test(lower)) planned.push(['get_notices', { limit: 5 }]);

  if (planned.length === 0) return null;

  const outcomes = [];
  let navigate = undefined;
  for (const [name, args] of planned.slice(0, 3)) {
    const result = await executeTool(name, args, ctx);
    outcomes.push({ name, result });
    if (name === 'request_navigation' && result?.navigate) navigate = result.navigate;
  }

  return {
    reply: formatToolResultsSummary(outcomes),
    toolsUsed: outcomes.map((o) => o.name),
    navigate,
  };
}

module.exports = {
  answerGeneralWithFreeApis,
  formatToolResultsSummary,
  tryFallbackCampusAnswer,
};
