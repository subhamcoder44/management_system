import React, { useState, useEffect, useRef } from 'react';
import api from '../api/axios';
import { Search, Save, Plus, Trash2, GraduationCap, ArrowLeft, Download, FileSpreadsheet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Tilt3DCard from '../components/Tilt3DCard';

function EnterMarks() {
  const [students, setStudents] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [semester, setSemester] = useState('');
  const [marksData, setMarksData] = useState([{ subject_name: '', marks: '' }]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [csvFile, setCsvFile] = useState(null);
  const [csvSemester, setCsvSemester] = useState('');
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState(null);
  const [uploadInvalidRows, setUploadInvalidRows] = useState([]);
  const [lookupRegistration, setLookupRegistration] = useState('');
  const [lookupSemester, setLookupSemester] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMessage, setLookupMessage] = useState(null);
  const [lookupStudent, setLookupStudent] = useState(null);
  const [lookupResults, setLookupResults] = useState([]);
  const fileInputRef = useRef(null);
  const redirectTimerRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed.length >= 1) {
      const timer = setTimeout(async () => {
        try {
          const res = await api.get(`/teachers/students?search=${encodeURIComponent(trimmed)}`);
          setStudents(res.data.students);
        } catch (err) {
          console.error(err);
        }
      }, 300);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => setStudents([]), 0);
      return () => clearTimeout(timer);
    }
  }, [searchTerm]);

  const handleAddSubject = () => {
    setMarksData([...marksData, { subject_name: '', marks: '' }]);
  };

  const handleRemoveSubject = (index) => {
    setMarksData(marksData.filter((_, i) => i !== index));
  };

  const handleMarkChange = (index, field, value) => {
    const newMarksData = [...marksData];
    newMarksData[index][field] = value;
    setMarksData(newMarksData);
  };

  const handleCsvFileChange = (e) => {
    setCsvFile(e.target.files[0] || null);
    setUploadMessage(null);
    setUploadInvalidRows([]);
  };

  const handleUploadCsv = async (e) => {
    e.preventDefault();
    setUploadMessage(null);
    setUploadInvalidRows([]);
    if (!csvFile) {
      setUploadMessage({ type: 'error', text: 'Please select a PDF, CSV, or Excel (.xlsx) file first.' });
      return;
    }
    setUploadLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', csvFile);
      if (csvSemester) formData.append('semester', csvSemester);
      const resp = await api.post('/results/upload', formData);
      setUploadMessage({ type: 'success', text: resp.data.message || 'Results uploaded successfully.' });
      setUploadInvalidRows(resp.data.invalidRows || []);
      setCsvFile(null);
      setCsvSemester('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setUploadMessage({ type: 'error', text: err.response?.data?.message || 'Result upload failed.' });
      setUploadInvalidRows(err.response?.data?.invalidRows || []);
    } finally {
      setUploadLoading(false);
    }
  };

  const downloadBlob = async (endpoint, filename) => {
    try {
      const resp = await api.get(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(resp.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      alert('Download failed. Please try again.');
    }
  };

  const handleDownloadTemplate = (format) => {
    const ext = format === 'csv' ? 'csv' : 'xlsx';
    downloadBlob(`/results/upload/template?format=${format}`, `results_upload_template.${ext}`);
  };

  const handleExportStudentResults = (format) => {
    if (!lookupStudent) return;
    const ext = format === 'xlsx' ? 'xlsx' : format;
    const semQuery = lookupSemester ? `&semester=${encodeURIComponent(lookupSemester)}` : '';
    downloadBlob(
      `/results/student/${lookupStudent.id}/export?format=${format}${semQuery}`,
      `student_${lookupStudent.roll_no}_results.${ext}`
    );
  };

  const handleLookupResults = async (e) => {
    e.preventDefault();
    setLookupMessage(null);
    setLookupStudent(null);
    setLookupResults([]);
    if (!lookupRegistration.trim()) {
      setLookupMessage({ type: 'error', text: 'Registration number is required.' });
      return;
    }
    setLookupLoading(true);
    try {
      const params = {};
      if (lookupSemester) params.semester = lookupSemester;
      const resp = await api.get(`/results/registration/${encodeURIComponent(lookupRegistration.trim())}`, { params });
      setLookupStudent(resp.data.student);
      setLookupResults(resp.data.results || []);
      if (!resp.data.results.length) {
        setLookupMessage({ type: 'error', text: 'No results found for this student.' });
      }
    } catch (err) {
      setLookupMessage({ type: 'error', text: err.response?.data?.message || 'Failed to lookup results.' });
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    if (!selectedStudent || !semester) {
      setMessage({ type: 'error', text: 'Please select a student and semester' });
      return;
    }
    const preparedMarks = marksData.map((m) => ({
      subject_name: m.subject_name.trim(),
      marks: parseInt(m.marks, 10),
    }));
    if (preparedMarks.some((m) => !m.subject_name || Number.isNaN(m.marks) || m.marks < 0 || m.marks > 100)) {
      setMessage({ type: 'error', text: 'Each subject must have a name and valid marks (0-100)' });
      return;
    }
    setLoading(true);
    try {
      await api.post('/results', {
        student_id: selectedStudent.id,
        semester: parseInt(semester, 10),
        marks_data: preparedMarks,
      });
      setMessage({ type: 'success', text: 'Marks entered and grades calculated!' });
      redirectTimerRef.current = setTimeout(() => navigate('/teacher/dashboard'), 1500);
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to submit marks' });
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full px-4 py-3.5 bg-slate-900/80 border border-white/15 rounded-2xl text-sm font-bold text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 outline-none transition-all';

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center text-slate-400 hover:text-cyan-300 font-bold mb-6 transition-colors group cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 mr-2 transform group-hover:-translate-x-1 transition-transform" /> Back
        </button>

        <div className="mb-10">
          <h1 className="text-4xl font-black text-white tracking-tight">Enter Marks</h1>
          <p className="text-slate-400 font-medium italic mt-1">
            Document student academic performance and calculate grades.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Student Search Section */}
          <div className="lg:col-span-1 space-y-6">
            <Tilt3DCard intensity={5} className="rounded-[2rem]">
              <div className="glass-3d p-6 rounded-[2rem]">
                <h2 className="text-xs font-black text-slate-300 mb-4 uppercase tracking-widest flex items-center gap-2">
                  <Search className="w-4 h-4 text-cyan-400" /> Find Student
                </h2>
                <input
                  type="text"
                  placeholder="Search by Name/Roll..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={inputCls}
                />
                <div className="mt-4 space-y-2 max-h-60 overflow-y-auto custom-scrollbar">
                  {students.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedStudent(s)}
                      className={`w-full text-left p-3 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                        selectedStudent?.id === s.id
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white border-indigo-400/50 shadow-lg'
                          : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {s.name} ({s.roll_no})
                    </button>
                  ))}
                </div>
              </div>
            </Tilt3DCard>

            {selectedStudent && (
              <Tilt3DCard intensity={8} className="rounded-[2rem]">
                <div className="bg-gradient-to-br from-indigo-600 to-purple-700 rounded-[2rem] p-6 text-white shadow-2xl border border-white/20">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center font-black text-xl">
                      {selectedStudent.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-black tracking-tight">{selectedStudent.name}</div>
                      <div className="text-[10px] opacity-85 uppercase font-bold">
                        {selectedStudent.department} • Roll: {selectedStudent.roll_no}
                      </div>
                    </div>
                  </div>
                </div>
              </Tilt3DCard>
            )}
          </div>

          {/* Marks Entry Form */}
          <div className="lg:col-span-2 space-y-8">
            <Tilt3DCard intensity={2} scale={1.004} className="rounded-[2rem]">
              <form onSubmit={handleSubmit} className="glass-3d p-8 rounded-[2rem] space-y-7">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">
                      Academic Semester
                    </label>
                    <select
                      required
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">Select Semester</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                        <option key={num} value={num}>Semester {num}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center mb-2">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
                      Subject Marks
                    </label>
                    <button
                      type="button"
                      onClick={handleAddSubject}
                      className="p-2 bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 rounded-lg hover:bg-indigo-500/30 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {marksData.map((item, index) => (
                    <div key={index} className="flex gap-3 items-center">
                      <input
                        type="text"
                        placeholder="Subject Name"
                        value={item.subject_name}
                        onChange={(e) => handleMarkChange(index, 'subject_name', e.target.value)}
                        className={`flex-1 ${inputCls}`}
                        required
                      />
                      <input
                        type="number"
                        placeholder="Marks"
                        value={item.marks}
                        onChange={(e) => handleMarkChange(index, 'marks', e.target.value)}
                        className={`w-28 ${inputCls}`}
                        required
                        min="0"
                        max="100"
                      />
                      {marksData.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSubject(index)}
                          className="p-2 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {message && (
                  <div
                    className={`p-4 rounded-2xl text-xs font-bold flex items-center gap-3 ${
                      message.type === 'success'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                        : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                    }`}
                  >
                    <div className={`w-1 h-5 rounded-full ${message.type === 'success' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    {message.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-3d w-full py-4 rounded-2xl text-xs font-black text-white bg-gradient-to-r from-cyan-500 via-indigo-600 to-purple-600 shadow-[0_12px_25px_-5px_rgba(99,102,241,0.45)] disabled:opacity-60 uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {loading ? 'SUBMITTING...' : 'Submit & Calculate Results'}
                </button>
              </form>
            </Tilt3DCard>

            <div className="grid grid-cols-1 gap-6">
              <div className="glass-3d p-6 rounded-[2rem]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-xs font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-cyan-400" /> Bulk Upload Results (PDF / CSV / Excel)
                  </h2>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate('xlsx')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 border border-emerald-400/25 cursor-pointer"
                    >
                      Sample Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate('csv')}
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 text-[11px] font-bold hover:bg-cyan-500/25 border border-cyan-400/25 cursor-pointer"
                    >
                      Sample CSV
                    </button>
                  </div>
                </div>
                <form onSubmit={handleUploadCsv} className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                      Result File (.pdf, .csv, .xlsx)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.csv,.xlsx"
                      onChange={handleCsvFileChange}
                      className="w-full text-xs text-slate-300 bg-slate-900/75 border border-white/15 rounded-xl p-2 file:px-4 file:py-2.5 file:border-0 file:rounded-lg file:bg-indigo-600 file:text-xs file:font-black file:text-white cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Semester (optional)</label>
                    <select value={csvSemester} onChange={(e) => setCsvSemester(e.target.value)} className={inputCls}>
                      <option value="">Use semester from file</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                        <option key={num} value={num}>Semester {num}</option>
                      ))}
                    </select>
                  </div>
                  {uploadMessage && (
                    <div
                      className={`p-3 rounded-2xl text-xs font-bold ${
                        uploadMessage.type === 'success'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                      }`}
                    >
                      {uploadMessage.text}
                    </div>
                  )}
                  {uploadInvalidRows.length > 0 && (
                    <div className="p-3 rounded-2xl text-xs bg-amber-500/15 text-amber-200 border border-amber-400/30 space-y-1 max-h-32 overflow-y-auto">
                      <div className="font-black">Skipped rows ({uploadInvalidRows.length}):</div>
                      {uploadInvalidRows.slice(0, 5).map((r, i) => (
                        <div key={i}>Row {r.row}: {r.reason}</div>
                      ))}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={uploadLoading}
                    className="btn-3d w-full py-4 rounded-2xl text-xs font-black text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-lg disabled:opacity-60 uppercase tracking-widest cursor-pointer"
                  >
                    {uploadLoading ? 'Uploading...' : 'Upload Results File'}
                  </button>
                </form>
              </div>

              <div className="glass-3d p-6 rounded-[2rem]">
                <h2 className="text-xs font-black text-slate-300 mb-4 uppercase tracking-widest flex items-center gap-2">
                  <Search className="w-4 h-4 text-indigo-400" /> Lookup by Registration
                </h2>
                <form onSubmit={handleLookupResults} className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Registration No</label>
                    <input
                      type="text"
                      value={lookupRegistration}
                      onChange={(e) => setLookupRegistration(e.target.value)}
                      placeholder="Enter registration number"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Semester (optional)</label>
                    <select value={lookupSemester} onChange={(e) => setLookupSemester(e.target.value)} className={inputCls}>
                      <option value="">All semesters</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                        <option key={num} value={num}>Semester {num}</option>
                      ))}
                    </select>
                  </div>
                  {lookupMessage && (
                    <div
                      className={`p-3 rounded-2xl text-xs font-bold ${
                        lookupMessage.type === 'success'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                      }`}
                    >
                      {lookupMessage.text}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={lookupLoading}
                    className="btn-3d w-full py-4 rounded-2xl text-xs font-black text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-lg disabled:opacity-60 uppercase tracking-widest cursor-pointer"
                  >
                    {lookupLoading ? 'Searching...' : 'Fetch Results'}
                  </button>
                </form>
                {lookupStudent && (
                  <div className="mt-6 p-4 rounded-2xl bg-white/5 border border-white/10 text-sm text-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-black text-white">{lookupStudent.name}</div>
                      <div className="text-xs uppercase tracking-widest text-cyan-300">
                        {lookupStudent.department} • Semester {lookupStudent.semester}
                      </div>
                      <div className="text-xs text-slate-400">Roll #{lookupStudent.roll_no}</div>
                    </div>
                    {lookupResults.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportStudentResults('pdf')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-400/25 text-[11px] font-black hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 mr-1" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportStudentResults('csv')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 text-[11px] font-black hover:bg-cyan-500/25 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 mr-1" /> CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportStudentResults('xlsx')}
                          className="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 text-[11px] font-black hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 mr-1" /> EXCEL
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {lookupResults.length > 0 && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs border-separate border-spacing-y-2">
                      <thead>
                        <tr className="text-slate-400 uppercase tracking-widest text-[10px]">
                          <th className="pb-2">Semester</th>
                          <th className="pb-2">Subject</th>
                          <th className="pb-2">Marks</th>
                          <th className="pb-2">Grade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lookupResults.map((r) => (
                          <tr key={r.id} className="bg-white/5 rounded-2xl">
                            <td className="px-3 py-2.5 font-bold text-white rounded-l-xl">{r.semester}</td>
                            <td className="px-3 py-2.5 text-slate-300">{r.subject_name}</td>
                            <td className="px-3 py-2.5 text-slate-300">{r.marks}/{r.total_marks}</td>
                            <td className="px-3 py-2.5 text-cyan-300 font-black rounded-r-xl">{r.grade}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default EnterMarks;
