import React, { useState, useEffect, useContext } from 'react';
import api from '../api/axios';
import { useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContextInterface';
import Tilt3DCard from '../components/Tilt3DCard';

const formatDateForInput = (dob) => {
  if (!dob) return '';
  if (typeof dob === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dob.trim())) {
    return dob.trim();
  }
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function StudentForm() {
  const { id } = useParams();
  const isEditMode = !!id;
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const teacherDept = user?.department || '';

  const [formData, setFormData] = useState({
    name: '',
    roll_no: '',
    registration_no: '',
    department: teacherDept,
    semester: '',
    gender: '',
    dob: '',
    phone: '',
    email: '',
    address: '',
    guardian_name: '',
    guardian_phone: '',
    blood_group: '',
    admission_year: '',
    password: '',
  });

  const [photo, setPhoto] = useState(null);
  const [initialLoading, setInitialLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isEditMode) return;
    let active = true;
    api.get(`/teachers/students/${id}`)
      .then((res) => {
        if (!active) return;
        const s = res.data;
        setFormData({
          name: s.name ?? '',
          roll_no: s.roll_no ?? '',
          registration_no: s.registration_no ?? '',
          department: s.department ?? teacherDept,
          semester: s.semester != null ? String(s.semester) : '',
          gender: s.gender ?? '',
          dob: formatDateForInput(s.dob),
          phone: s.phone ?? '',
          email: s.email ?? '',
          address: s.address ?? '',
          guardian_name: s.guardian_name ?? '',
          guardian_phone: s.guardian_phone ?? '',
          blood_group: s.blood_group ?? '',
          admission_year: s.admission_year != null ? String(s.admission_year) : '',
          password: '',
        });
      })
      .catch(() => {
        if (active) setError('Failed to fetch student details');
      })
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isEditMode, id, teacherDept]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handlePhotoChange = (e) => {
    if (e.target.files[0]) {
      setPhoto(e.target.files[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const data = new FormData();
    Object.keys(formData).forEach((key) => {
      if (key === 'password' && isEditMode && !formData.password) return;
      if (formData[key] !== undefined && formData[key] !== null) {
        data.append(key, formData[key]);
      }
    });
    if (photo) {
      data.append('photo', photo);
    }

    try {
      if (isEditMode) {
        await api.put(`/teachers/students/${id}`, data);
        alert('Student updated successfully');
      } else {
        await api.post('/teachers/students', data);
        alert('Student added successfully');
      }
      navigate('/teacher/students');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save student');
      setSubmitting(false);
    }
  };

  if (initialLoading) return <div className="pt-32 p-8 text-center text-slate-300 font-bold">Loading form...</div>;

  const fieldCls =
    'block w-full bg-slate-900/80 border border-white/15 rounded-2xl py-3 px-4 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 transition-all font-bold text-white placeholder-slate-500 outline-none';

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-4xl mx-auto">
        <Tilt3DCard intensity={2} scale={1.003} className="rounded-[2.5rem]">
          <div className="glass-3d rounded-[2.5rem] px-6 sm:px-10 py-10">
            <div className="mb-10 text-center sm:text-left">
              <h1 className="text-4xl font-black text-white tracking-tight">
                {isEditMode ? 'Update Profile' : 'Enroll Student'}
              </h1>
              <p className="text-slate-400 font-medium italic mt-1">
                {isEditMode ? 'Modify existing student records with accuracy.' : 'Register a new student within your department.'}
              </p>
            </div>

            {error && (
              <div className="mb-8 bg-rose-500/15 border border-rose-400/30 p-4 rounded-2xl text-rose-300 text-sm font-bold flex items-center gap-3">
                <div className="w-1.5 h-6 bg-rose-500 rounded-full" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-8">
              <div className="grid grid-cols-1 gap-y-6 gap-x-6 sm:grid-cols-2">
                <div className="sm:col-span-2 border-b border-white/10 pb-3 mb-2 flex items-center gap-2">
                  <span className="w-2 h-6 bg-cyan-400 rounded-full" />
                  <h3 className="text-lg font-black text-white tracking-tight">Academic & Access</h3>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Full Name <span className="text-cyan-400">*</span>
                  </label>
                  <input type="text" name="name" required value={formData.name} onChange={handleChange} className={fieldCls} placeholder="Student's Legal Name" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Email <span className="text-cyan-400">*</span>
                  </label>
                  <input type="email" name="email" required value={formData.email} onChange={handleChange} className={fieldCls} placeholder="personal@example.com" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Roll ID <span className="text-cyan-400">*</span>
                  </label>
                  <input type="text" name="roll_no" required value={formData.roll_no} onChange={handleChange} className={fieldCls} placeholder="e.g. 2024CS001" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Registration <span className="text-cyan-400">*</span>
                  </label>
                  <input type="text" name="registration_no" required value={formData.registration_no} onChange={handleChange} className={fieldCls} placeholder="Univ Reg Sequence" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Department</label>
                  <div className="block w-full bg-white/5 border border-white/10 rounded-2xl py-3 px-4 text-sm font-black text-cyan-300 italic">
                    {teacherDept || formData.department || '—'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    Semester <span className="text-cyan-400">*</span>
                  </label>
                  <select name="semester" required value={formData.semester} onChange={handleChange} className={fieldCls}>
                    <option value="">Select Sem</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Admission Year</label>
                  <input type="number" name="admission_year" value={formData.admission_year} onChange={handleChange} className={fieldCls} placeholder="2024" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">
                    {isEditMode ? 'Reset Password' : 'Login Password *'}
                  </label>
                  <input
                    type="password"
                    name="password"
                    required={!isEditMode}
                    value={formData.password}
                    onChange={handleChange}
                    className={fieldCls}
                    placeholder={isEditMode ? 'Leave empty to keep current' : 'Minimum 6 characters'}
                  />
                </div>

                <div className="sm:col-span-2 border-b border-white/10 pb-3 mb-2 mt-4 flex items-center gap-2">
                  <span className="w-2 h-6 bg-purple-500 rounded-full" />
                  <h3 className="text-lg font-black text-white tracking-tight">Personal Details</h3>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Gender</label>
                  <select name="gender" value={formData.gender} onChange={handleChange} className={fieldCls}>
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Date of Birth</label>
                  <input type="date" name="dob" value={formData.dob} onChange={handleChange} className={fieldCls} />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Phone</label>
                  <input type="text" name="phone" value={formData.phone} onChange={handleChange} className={fieldCls} placeholder="+91 00000 00000" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Blood Group</label>
                  <input type="text" name="blood_group" value={formData.blood_group} onChange={handleChange} className={fieldCls} placeholder="e.g. O+" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Current Address</label>
                  <textarea name="address" rows="3" value={formData.address} onChange={handleChange} className={fieldCls} placeholder="Street, City, Pincode" />
                </div>

                <div className="sm:col-span-2 border-b border-white/10 pb-3 mb-2 mt-4 flex items-center gap-2">
                  <span className="w-2 h-6 bg-indigo-500 rounded-full" />
                  <h3 className="text-lg font-black text-white tracking-tight">Guardian Information</h3>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Guardian Name</label>
                  <input type="text" name="guardian_name" value={formData.guardian_name} onChange={handleChange} className={fieldCls} placeholder="Parent or Guardian" />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Guardian Phone</label>
                  <input type="text" name="guardian_phone" value={formData.guardian_phone} onChange={handleChange} className={fieldCls} placeholder="Emergency Contact No" />
                </div>

                <div className="sm:col-span-2 border-b border-white/10 pb-3 mb-2 mt-4 flex items-center gap-2">
                  <span className="w-2 h-6 bg-rose-500 rounded-full" />
                  <h3 className="text-lg font-black text-white tracking-tight">Profile Media</h3>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Identity Photo</label>
                  <div className="mt-1 flex items-center gap-4 bg-white/5 p-5 rounded-2xl border-2 border-dashed border-white/15">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="block w-full text-xs font-bold text-slate-300 file:mr-6 file:py-2.5 file:px-6 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-8 mt-6 border-t border-white/10 flex justify-end items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate('/teacher/students')}
                  className="px-7 py-3 rounded-2xl text-sm font-black text-slate-300 hover:bg-white/10 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-3d px-9 py-3.5 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-cyan-500 via-indigo-600 to-purple-600 shadow-[0_10px_25px_rgba(99,102,241,0.4)] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'PROCESSING...' : isEditMode ? 'UPDATE STUDENT' : 'ENROLL STUDENT'}
                </button>
              </div>
            </form>
          </div>
        </Tilt3DCard>
      </div>
    </div>
  );
}

export default StudentForm;
