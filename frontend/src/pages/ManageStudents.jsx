import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import api, { BACKEND_URL } from '../api/axios';
import {
  Search, Download, Edit, Trash2, UserPlus, Eye, FileSpreadsheet,
  Upload, X, CheckCircle, AlertCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import Tilt3DCard from '../components/Tilt3DCard';

function ManageStudents() {
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 50;
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [exportingAll, setExportingAll] = useState(false);

  // Bulk import state
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importSemester, setImportSemester] = useState('');
  const [importDefaultPassword, setImportDefaultPassword] = useState('student123');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importError, setImportError] = useState(null);
  const importFileRef = useRef(null);

  const isInitialMount = useRef(true);

  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const teacherDept = user?.department || '';

  const fetchStudents = useCallback(async (query = '', targetPage = 1, showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      let url = `/teachers/students?limit=${limit}&page=${targetPage}`;
      if (query.trim()) url += `&search=${encodeURIComponent(query.trim())}`;
      const res = await api.get(url);
      setStudents(res.data.students);
      setTotal(res.data.total ?? res.data.students.length);
    } catch (err) {
      console.error('Failed to fetch students', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      fetchStudents('', 1, false);
      return;
    }
    const timer = setTimeout(() => {
      fetchStudents(searchQuery, page, true);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, page, fetchStudents]);

  const handleSearchChange = (e) => {
    setPage(1);
    setSearchQuery(e.target.value);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this student?')) {
      try {
        await api.delete(`/teachers/students/${id}`);
        fetchStudents(searchQuery, page, true);
      } catch {
        alert('Failed to delete student');
      }
    }
  };

  const downloadFile = async (endpoint, filename) => {
    try {
      const response = await api.get(endpoint, { responseType: 'blob' });
      const blob = response.data;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      alert('Export failed. Please try again.');
    }
  };

  const handleExportStudent = (student) => {
    downloadFile(
      `/teachers/students/${student.id}/export/excel`,
      `student_${student.roll_no}_profile.xlsx`
    );
  };

  const handleExportStudentPdf = (student) => {
    downloadFile(
      `/teachers/students/${student.id}/export/pdf`,
      `student_${student.roll_no}_profile.pdf`
    );
  };

  const handleExportAll = async (format) => {
    setExportingAll(true);
    const ext = format === 'pdf' ? 'pdf' : 'xlsx';
    await downloadFile(
      `/teachers/export/department/${format}`,
      `department_${teacherDept || 'all'}_all_students.${ext}`
    );
    setExportingAll(false);
  };

  const handleDownloadTemplate = (format) => {
    const ext = format === 'csv' ? 'csv' : 'xlsx';
    downloadFile(`/teachers/students/import/template?format=${format}`, `student_import_template.${ext}`);
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    setImportError(null);
    setImportResult(null);

    if (!importFile) {
      setImportError('Please select an Excel (.xlsx), CSV (.csv), or PDF (.pdf) file.');
      return;
    }
    if (importDefaultPassword.trim().length < 6) {
      setImportError('Default password must be at least 6 characters.');
      return;
    }

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('defaultPassword', importDefaultPassword.trim());
      formData.append('updateExisting', String(updateExisting));
      if (importSemester) formData.append('semester', importSemester);

      const res = await api.post('/teachers/students/import', formData);
      setImportResult(res.data);
      setImportFile(null);
      if (importFileRef.current) importFileRef.current.value = '';
      setPage(1);
      fetchStudents(searchQuery, 1, true);
    } catch (err) {
      const respData = err.response?.data;
      setImportError(respData?.message || 'Failed to import students.');
      if (respData?.skippedRows) {
        setImportResult(respData);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h1 className="text-4xl font-black text-white tracking-tight">Student Directory</h1>
            {teacherDept && (
              <p className="flex items-center gap-2 text-sm font-bold text-slate-400 mt-2 italic">
                Managing:{' '}
                <span className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-3 py-0.5 rounded-full not-italic shadow-md shadow-indigo-500/30">
                  {teacherDept} Department
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate('/teacher/students/add')}
              className="btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_8px_22px_rgba(139,92,246,0.4)] cursor-pointer"
            >
              <UserPlus className="w-4 h-4 mr-2" /> Add Student
            </button>

            <button
              onClick={() => {
                setShowImportPanel((prev) => !prev);
                setImportError(null);
              }}
              className={`btn-3d inline-flex items-center px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                showImportPanel
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_8px_22px_rgba(6,182,212,0.4)]'
                  : 'glass-3d text-cyan-300 hover:bg-white/10'
              }`}
            >
              <Upload className="w-4 h-4 mr-2" /> Import Excel / PDF / CSV
            </button>

            <button
              onClick={() => handleExportAll('excel')}
              disabled={exportingAll}
              className="btn-3d inline-flex items-center px-4 py-3 glass-3d text-xs font-black rounded-2xl text-emerald-300 hover:bg-white/10 disabled:opacity-60 cursor-pointer"
              title={`Export all ${teacherDept} students as Excel`}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              {exportingAll ? '...' : 'EXCEL'}
            </button>
            <button
              onClick={() => handleExportAll('pdf')}
              disabled={exportingAll}
              className="btn-3d inline-flex items-center px-4 py-3 glass-3d text-xs font-black rounded-2xl text-rose-300 hover:bg-white/10 disabled:opacity-60 cursor-pointer"
              title={`Export all ${teacherDept} students as PDF`}
            >
              <Download className="w-4 h-4 mr-2" />
              {exportingAll ? '...' : 'PDF'}
            </button>
          </div>
        </div>

        {/* Bulk Import Panel */}
        {showImportPanel && (
          <Tilt3DCard intensity={2} scale={1.004} className="rounded-3xl mb-8">
            <div className="glass-3d p-6 sm:p-8 rounded-3xl space-y-6 border-cyan-400/25">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-lg font-black text-white flex items-center gap-2">
                    <Upload className="w-5 h-5 text-cyan-400" />
                    Bulk Import Students (Excel, CSV, or PDF)
                  </h2>
                  <p className="text-xs font-medium text-slate-400 mt-1">
                    Upload an <span className="font-bold text-slate-200">.xlsx</span>,{' '}
                    <span className="font-bold text-slate-200">.csv</span>, or{' '}
                    <span className="font-bold text-slate-200">.pdf</span> file containing student rows.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('xlsx')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-bold hover:bg-emerald-500/25 border border-emerald-400/25 cursor-pointer"
                  >
                    Sample Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('csv')}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-300 text-xs font-bold hover:bg-cyan-500/25 border border-cyan-400/25 cursor-pointer"
                  >
                    Sample CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportPanel(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleImportSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                    Select File (.xlsx, .csv, .pdf)
                  </label>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".xlsx,.csv,.pdf"
                    onChange={(e) => {
                      setImportFile(e.target.files[0] || null);
                      setImportError(null);
                      setImportResult(null);
                    }}
                    className="block w-full text-xs font-bold text-slate-300 bg-slate-900/80 border border-white/15 rounded-2xl p-2 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                    Default Semester (if missing)
                  </label>
                  <select
                    value={importSemester}
                    onChange={(e) => setImportSemester(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-900/80 border border-white/15 rounded-2xl text-xs font-bold text-white focus:ring-2 focus:ring-cyan-500/40 outline-none"
                  >
                    <option value="">Use from file (or Sem 1)</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>Semester {s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                    Default Password
                  </label>
                  <input
                    type="text"
                    value={importDefaultPassword}
                    onChange={(e) => setImportDefaultPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full px-4 py-3 bg-slate-900/80 border border-white/15 rounded-2xl text-xs font-bold text-white focus:ring-2 focus:ring-cyan-500/40 outline-none"
                  />
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                  <input
                    id="updateExistingToggle"
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded"
                  />
                  <label htmlFor="updateExistingToggle" className="text-xs font-bold text-slate-300 cursor-pointer">
                    Update existing students when Email, Roll No, or Registration No matches
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={importing}
                    className="btn-3d w-full px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest text-white bg-gradient-to-r from-cyan-500 to-indigo-600 shadow-lg disabled:opacity-60 cursor-pointer"
                  >
                    {importing ? 'Importing...' : 'Upload & Save'}
                  </button>
                </div>
              </form>

              {importError && (
                <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-rose-300 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {importResult && (
                <div className="space-y-3">
                  {!importError && (
                    <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{importResult.message}</span>
                    </div>
                  )}
                  {Array.isArray(importResult.skippedRows) && importResult.skippedRows.length > 0 && (
                    <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs space-y-1 max-h-40 overflow-y-auto custom-scrollbar">
                      <div className="font-black">Skipped rows ({importResult.skippedRows.length}):</div>
                      {importResult.skippedRows.map((item, idx) => (
                        <div key={idx}>
                          Row {item.row} ({item.identifier}): {item.reason}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </Tilt3DCard>
        )}

        {/* Search Bar */}
        <div className="glass-3d p-5 rounded-3xl mb-8">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-cyan-400" />
            </div>
            <input
              type="text"
              className="block w-full pl-12 pr-4 py-3.5 bg-slate-900/75 border border-white/15 rounded-2xl text-sm font-bold text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 transition-all outline-none"
              placeholder="Search by student name, roll number, or email..."
              value={searchQuery}
              onChange={handleSearchChange}
            />
          </div>
        </div>

        {/* Student Table */}
        <div className="glass-3d rounded-[2.25rem] overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-slate-400 font-bold">Loading students...</div>
          ) : students.length === 0 ? (
            <div className="p-10 text-center text-slate-400 font-bold">
              No students found in {teacherDept || 'selected'} department.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-white/10">
                <thead className="bg-white/5 border-b border-white/10">
                  <tr>
                    <th className="px-6 py-4 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Student Identity</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Credentials</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Semester</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Contact Details</th>
                    <th className="px-6 py-4 text-right text-[10px] font-black text-slate-400 uppercase tracking-widest">Export</th>
                    <th className="px-6 py-4 text-right text-[10px] font-black text-slate-400 uppercase tracking-widest">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {students.map((student) => (
                    <tr key={student.id} className="hover:bg-indigo-500/10 transition-all duration-200 group">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div className="flex-shrink-0 h-12 w-12 relative">
                            {student.photo ? (
                              <img
                                className="h-12 w-12 rounded-2xl object-cover border border-white/20 shadow-md"
                                src={`${BACKEND_URL}/uploads/${student.photo}`}
                                alt=""
                              />
                            ) : (
                              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/30 flex items-center justify-center text-cyan-200 font-black text-lg border border-white/15">
                                {student.name.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-400 border-2 border-slate-900 rounded-full" />
                          </div>
                          <div className="ml-4">
                            <div className="text-sm font-black text-white group-hover:text-cyan-300 transition-colors">
                              {student.name}
                            </div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                              {student.gender || 'Not Specified'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-bold text-slate-200">{student.roll_no}</div>
                        <div className="text-[10px] font-black text-indigo-300 tracking-tight uppercase">
                          {student.registration_no || 'NO REG'}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="px-3 py-1 inline-flex text-xs font-black rounded-lg bg-indigo-500/20 border border-indigo-400/25 text-indigo-200">
                          SEM {student.semester}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-bold text-slate-200">{student.email}</div>
                        <div className="text-xs font-medium text-slate-400">{student.phone || '—'}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => handleExportStudentPdf(student)}
                            className="bg-white/5 p-2 rounded-xl border border-white/10 text-rose-400 hover:bg-white/15 transition-all cursor-pointer"
                            title="Export PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleExportStudent(student)}
                            className="bg-white/5 p-2 rounded-xl border border-white/10 text-emerald-400 hover:bg-white/15 transition-all cursor-pointer"
                            title="Export Excel"
                          >
                            <FileSpreadsheet className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => navigate(`/teacher/students/${student.id}`)}
                            className="p-2 text-cyan-400 hover:bg-white/10 rounded-xl transition-all cursor-pointer"
                            title="View Profile"
                          >
                            <Eye className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => navigate(`/teacher/students/edit/${student.id}`)}
                            className="p-2 text-indigo-400 hover:bg-white/10 rounded-xl transition-all cursor-pointer"
                            title="Edit"
                          >
                            <Edit className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDelete(student.id)}
                            className="p-2 text-rose-400 hover:bg-white/10 rounded-xl transition-all cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && total > limit && (
            <div className="px-6 py-4 bg-white/5 border-t border-white/10 flex items-center justify-between text-xs font-bold text-slate-300">
              <span>Showing page {page} of {Math.ceil(total / limit)} ({total} students)</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/10 disabled:opacity-40 hover:bg-white/20 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  onClick={() => setPage((p) => (p * limit < total ? p + 1 : p))}
                  disabled={page * limit >= total}
                  className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/10 disabled:opacity-40 hover:bg-white/20 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ManageStudents;
