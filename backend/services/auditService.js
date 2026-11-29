// Privacy-preserving in-memory audit event log (no secrets, tokens, or PII beyond user/student IDs)
const auditLog = [];

function recordAuditEvent(event, meta = {}) {
  const entry = {
    event,
    ...meta,
    timestamp: new Date().toISOString(),
  };
  auditLog.unshift(entry);
  if (auditLog.length > 200) {
    auditLog.length = 200;
  }
  return entry;
}

function getAuditEvents(filterPrefix = '') {
  if (!filterPrefix) return [...auditLog];
  return auditLog.filter((e) => e.event.startsWith(filterPrefix));
}

module.exports = {
  recordAuditEvent,
  getAuditEvents,
};
