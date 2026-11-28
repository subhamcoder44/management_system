import React, { useState, useEffect, useContext } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api, { BACKEND_URL } from '../api/axios';
import { Download, Edit, ArrowLeft, Mail, Phone, MapPin, User, FileText } from 'lucide-react';
import { AuthContext } from '../context/AuthContextInterface';
import Tilt3DCard from '../components/Tilt3DCard';

function StudentProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { role } = useContext(AuthContext);

  const [student, setStudent] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const req = role === 'teacher'
      ? api.get(`/teachers/students/${id}`)
      : api.get('/students/me');
    req
      .then((res) => {
        if (!active) return;
        setImgError(false);
        setStudent(res.data);
      })
      .catch((err) => {
        console.error(err);
        if (active) setError('Failed to load profile data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, role]);

  const handleExport = async (format) => {
    try {
      const ext = format === 'pdf' ? 'pdf' : 'xlsx';
      const endpoint =
        role === 'teacher'
          ? `/teachers/students/${student.id}/export/${format}`
          : `/students/me/export/${format}`;

      const response = await api.get(endpoint, { responseType: 'blob' });
      const blob = response.data;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = role === 'teacher' ? `student_${student.roll_no}_profile.${ext}` : `my_profile.${ext}`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      console.error(err);
      alert('Export failed. Please try again.');
    }
  };

  if (loading) return <div className="pt-32 p-8 text-center text-slate-300 font-bold">Loading profile...</div>;
  if (error) return <div className="pt-32 p-8 text-center text-rose-400 font-bold">{error}</div>;
  if (!student) return null;

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-4xl mx-auto">
        {/* Header & Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-6">
          <div className="flex items-center gap-4">
            {role === 'teacher' && (
              <button
                onClick={() => navigate('/teacher/students')}
                className="btn-3d p-3 glass-3d rounded-2xl text-slate-300 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h1 className="text-4xl font-black text-white tracking-tight">Student Profile</h1>
              <p className="text-slate-400 font-medium italic text-xs mt-1">
                Detailed academic and personal registry.
              </p>
            </div>
          </div>

          {role === 'teacher' && (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => handleExport('pdf')}
                className="btn-3d inline-flex items-center px-5 py-3 glass-3d text-xs font-black rounded-2xl text-rose-400 hover:bg-white/10 cursor-pointer"
              >
                <Download className="w-4 h-4 mr-2" />
                PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                className="btn-3d inline-flex items-center px-5 py-3 glass-3d text-xs font-black rounded-2xl text-emerald-400 hover:bg-white/10 cursor-pointer"
              >
                <Download className="w-4 h-4 mr-2" />
                EXCEL
              </button>
              <button
                onClick={() => navigate(`/teacher/students/edit/${student.id}`)}
                className="btn-3d inline-flex items-center px-6 py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-indigo-600 to-purple-600 shadow-[0_8px_20px_rgba(139,92,246,0.4)] cursor-pointer"
              >
                <Edit className="w-4 h-4 mr-2" />
                Edit Record
              </button>
            </div>
          )}
        </div>

        <Tilt3DCard intensity={3} scale={1.005} className="rounded-[2.5rem]">
          <div className="glass-3d rounded-[2.5rem] overflow-hidden">
            {/* Profile Header Card */}
            <div className="px-8 py-10 sm:px-10 bg-gradient-to-br from-indigo-600/85 via-purple-600/85 to-cyan-600/75 flex flex-col sm:flex-row items-center sm:items-start gap-8 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl" />

              <div className="flex-shrink-0 relative z-10">
                {student.photo && !imgError ? (
                  <img
                    className="h-36 w-36 rounded-3xl object-cover border-4 border-white/30 shadow-2xl transform rotate-3 hover:rotate-0 transition-all"
                    src={`${BACKEND_URL}/uploads/${student.photo}`}
                    alt={student.name}
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <div className="h-36 w-36 rounded-3xl bg-white/15 backdrop-blur-md flex items-center justify-center text-5xl text-white font-black border-2 border-white/30 shadow-2xl transform -rotate-2 hover:rotate-0 transition-transform">
                    {student.name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="text-center sm:text-left relative z-10 pt-2">
                <h2 className="text-4xl font-black text-white tracking-tight">{student.name}</h2>
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold text-white mt-3 border border-white/20">
                  {student.department} <span className="opacity-40">•</span> Semester {student.semester}
                </div>

                <div className="mt-6 flex flex-wrap justify-center sm:justify-start gap-3 text-xs font-bold text-indigo-50">
                  <div className="flex items-center bg-black/25 px-3.5 py-2 rounded-xl border border-white/10">
                    <FileText className="w-3.5 h-3.5 mr-2 opacity-75" />
                    <span>ROLL: <span className="text-white ml-1">{student.roll_no}</span></span>
                  </div>
                  <div className="flex items-center bg-black/25 px-3.5 py-2 rounded-xl border border-white/10">
                    <FileText className="w-3.5 h-3.5 mr-2 opacity-75" />
                    <span>REG: <span className="text-white ml-1">{student.registration_no}</span></span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-8 sm:p-10 space-y-10">
              <dl className="grid grid-cols-1 gap-9">
                <div>
                  <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full" />
                    Contact Information
                  </dt>
                  <dd className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                        <Mail className="w-3 h-3" /> Email
                      </div>
                      <div className="text-sm font-bold text-white break-all">{student.email}</div>
                    </div>
                    {student.phone && (
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                        <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                          <Phone className="w-3 h-3" /> Phone
                        </div>
                        <div className="text-sm font-bold text-white">{student.phone}</div>
                      </div>
                    )}
                    {student.address && (
                      <div className="bg-white/5 p-4 rounded-2xl border border-white/10 sm:col-span-2 md:col-span-1">
                        <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1.5">
                          <MapPin className="w-3 h-3" /> Address
                        </div>
                        <div className="text-sm font-bold text-white leading-tight">{student.address}</div>
                      </div>
                    )}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-purple-400 rounded-full" />
                    Personal Particulars
                  </dt>
                  <dd className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Gender</div>
                      <div className="text-sm font-black text-white">{student.gender || 'N/A'}</div>
                    </div>
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                      <div className="text-[10px] font-bold text-rose-400 uppercase mb-1">Blood</div>
                      <div className="text-sm font-black text-rose-400">{student.blood_group || 'N/A'}</div>
                    </div>
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Birth Date</div>
                      <div className="text-sm font-black text-white truncate">
                        {student.dob ? new Date(student.dob).toLocaleDateString() : 'N/A'}
                      </div>
                    </div>
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10 text-center">
                      <div className="text-[10px] font-bold text-cyan-400 uppercase mb-1">Class</div>
                      <div className="text-sm font-black text-cyan-300 truncate">
                        S{student.semester} / {student.admission_year || 'N/A'}
                      </div>
                    </div>
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full" />
                    Emergency & Guardian
                  </dt>
                  <dd className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="bg-indigo-500/10 p-5 rounded-2xl border border-indigo-400/20 flex items-center gap-4">
                      <div className="bg-white/10 p-2.5 rounded-xl"><User className="w-5 h-5 text-indigo-300" /></div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Guardian Name</div>
                        <div className="text-sm font-black text-white">{student.guardian_name || 'N/A'}</div>
                      </div>
                    </div>
                    {student.guardian_phone && (
                      <div className="bg-indigo-500/10 p-5 rounded-2xl border border-indigo-400/20 flex items-center gap-4">
                        <div className="bg-white/10 p-2.5 rounded-xl"><Phone className="w-5 h-5 text-indigo-300" /></div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase">Guardian Contact</div>
                          <div className="text-sm font-black text-white">{student.guardian_phone}</div>
                        </div>
                      </div>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </Tilt3DCard>
      </div>
    </div>
  );
}

export default StudentProfile;
