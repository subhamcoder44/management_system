import api from './axios';

/**
 * Shared attendance save helper used by both Manual MarkAttendance and FaceAttendance review tables.
 */
export async function saveAttendanceRecords(date, attendanceMap) {
  const attendance_data = Object.keys(attendanceMap).map((id) => ({
    student_id: parseInt(id, 10),
    status: attendanceMap[id],
  }));
  if (attendance_data.length === 0) {
    throw new Error('No attendance records to save.');
  }
  const response = await api.post('/attendance', { date, attendance_data });
  return response.data;
}
