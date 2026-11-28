import React, { useState, useContext, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot, X, Send, Sparkles, User, Mail, Phone, Droplet,
  GraduationCap, UserCheck, ExternalLink, RotateCcw
} from 'lucide-react';
import api, { BACKEND_URL } from '../api/axios';
import { AuthContext } from '../context/AuthContextInterface';

function getInitialMessage(role, user) {
  const firstName = user?.name ? user.name.split(' ')[0] : 'there';
  if (role === 'student') {
    return {
      id: 'welcome',
      sender: 'bot',
      text: `Hi ${firstName}! Ask me anything — your profile, marks, percentage, attendance, grading scale, exports, calculator, or CS topics.`,
      suggestions: ['My percentage', 'My attendance', 'Grading scale', 'What is DBMS?'],
      students: [],
    };
  }
  const deptLabel = user?.department ? ` in ${user.department}` : '';
  return {
    id: 'welcome',
    sender: 'bot',
    text: `Hi ${firstName}! Ask me anything about students${deptLabel}, toppers, low attendance, department stats, grading/import guides, calculator, or CS concepts.`,
    suggestions: ['Total students', 'Topper in Sem 4', 'Low attendance', 'Grading scale'],
    students: [],
  };
}

function StudentChatbot() {
  const { role, user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState(() => [getInitialMessage(role, user)]);
  const bottomRef = useRef(null);

  useEffect(() => {
    setMessages([getInitialMessage(role, user)]);
  }, [role, user]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, sending]);

  const sendQuery = async (text) => {
    const trimmed = String(text || '').trim();
    if (!trimmed || sending) return;

    const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await api.post('/chatbot/query', { message: trimmed });
      const botMsg = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: res.data.reply,
        students: res.data.students || [],
        suggestions: res.data.suggestions || [],
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          text: err.response?.data?.message || 'Sorry, I could not search student records right now.',
          students: [],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuery(input);
  };

  const handleReset = () => {
    setMessages([getInitialMessage(role, user)]);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {open && (
        <div className="mb-4 w-[calc(100vw-2.5rem)] sm:w-[415px] h-[545px] max-h-[78vh] rounded-[2rem] glass-holo border border-cyan-500/35 shadow-[0_28px_80px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden animate-enter-3d">
          {/* Chat Header */}
          <div className="px-5 py-4 bg-indigo-600 border-b border-indigo-500/50 flex items-center justify-between relative overflow-hidden">
            <div className="flex items-center gap-3 relative z-10">
              <div className="relative w-10 h-10 rounded-2xl bg-indigo-500 border border-indigo-400 flex items-center justify-center shadow-md">
                <Bot className="w-5 h-5 text-white" />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-indigo-800" />
              </div>
              <div>
                <div className="text-sm font-black text-white flex items-center gap-1.5">
                  Campus AI Assistant
                  <Sparkles className="w-3.5 h-3.5 text-cyan-200 animate-pulse" />
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-100 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                  {role === 'teacher' ? `${user?.department || 'Staff'} Assistant` : 'Student Assistant'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleReset}
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                title="Reset chat"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] px-4 py-2.5 rounded-2xl text-xs font-medium leading-relaxed whitespace-pre-line ${
                    msg.sender === 'user'
                      ? 'bg-indigo-600 text-white font-bold rounded-br-sm shadow-md'
                      : 'bg-slate-800 border border-slate-700 text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>

                {/* Student Cards */}
                {Array.isArray(msg.students) && msg.students.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2.5">
                    {msg.students.map((st) => (
                      <div
                        key={st.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 transition-all space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {st.photo ? (
                              <img
                                src={`${BACKEND_URL}/uploads/${st.photo}`}
                                alt={st.name}
                                className="w-10 h-10 rounded-xl object-cover border border-slate-700 flex-shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-cyan-200 font-black text-sm flex-shrink-0">
                                {st.name.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate">{st.name}</div>
                              <div className="text-[10px] font-bold text-cyan-300 truncate">
                                {st.roll_no} • {st.registration_no}
                              </div>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-500/25 border border-indigo-400/30 text-[10px] font-black text-indigo-200 flex-shrink-0">
                            {st.department} • S{st.semester}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-300">
                          <div className="flex items-center gap-1.5 truncate">
                            <Mail className="w-3 h-3 text-cyan-400 flex-shrink-0" />
                            <span className="truncate">{st.email}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            {st.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3 h-3 text-emerald-400" />
                                {st.phone}
                              </span>
                            )}
                            {st.blood_group && (
                              <span className="inline-flex items-center gap-1 text-rose-300 font-bold">
                                <Droplet className="w-3 h-3" />
                                {st.blood_group}
                              </span>
                            )}
                            {st.guardian_name && (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <User className="w-3 h-3" />
                                {st.guardian_name}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Optional Results Snippet */}
                        {Array.isArray(st.results) && st.results.length > 0 && (
                          <div className="pt-2 border-t border-white/10 space-y-1">
                            <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                              <GraduationCap className="w-3 h-3" /> Results
                            </div>
                            <div className="space-y-1 max-h-28 overflow-y-auto custom-scrollbar">
                              {st.results.map((r) => (
                                <div key={r.id} className="flex justify-between text-[11px] bg-white/5 px-2.5 py-1 rounded-lg">
                                  <span className="text-slate-200 truncate pr-2">
                                    S{r.semester} {r.subject_name}
                                  </span>
                                  <span className="font-black text-cyan-300 flex-shrink-0">
                                    {r.marks}/{r.total_marks} ({r.grade})
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Optional Attendance Snippet */}
                        {st.attendanceSummary && (
                          <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                              <UserCheck className="w-3.5 h-3.5" /> Attendance
                            </span>
                            <span className="font-black text-white">
                              {st.attendanceSummary.present}/{st.attendanceSummary.total} days ({st.attendanceSummary.percentage}%)
                            </span>
                          </div>
                        )}

                        {role === 'teacher' && (
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                navigate(`/teacher/students/${st.id}`);
                                setOpen(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/30 text-[10px] font-black text-indigo-200 cursor-pointer transition-colors"
                            >
                              Open Profile <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Suggestion Chips */}
                {Array.isArray(msg.suggestions) && msg.suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => sendQuery(s)}
                        className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-cyan-500/20 border border-white/15 hover:border-cyan-400/40 text-[10px] font-bold text-cyan-200 transition-all cursor-pointer"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-start">
                <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-cyan-400/25 text-xs font-bold text-cyan-200 flex items-center gap-2">
                  <span>Searching records</span>
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 typing-dot" />
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 typing-dot" style={{ animationDelay: '0.18s' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 typing-dot" style={{ animationDelay: '0.36s' }} />
                  </span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="p-3 border-t border-white/10 bg-slate-950/70 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={role === 'teacher' ? 'Ask anything: student, topper, low attendance, math...' : 'Ask anything: marks, %, attendance, DBMS...'}
              className="flex-1 bg-slate-900/90 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400/60 outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="btn-3d p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg disabled:opacity-45 cursor-pointer"
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating 3D Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn-3d group relative flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_12px_32px_rgba(79,70,229,0.5)] border border-indigo-400/50 cursor-pointer"
        title="Student Finder Chatbot"
      >
        <div className="relative">
          {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
          {!open && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-indigo-700 animate-ping" />
          )}
        </div>
        <span className="text-xs font-black uppercase tracking-wider hidden sm:inline">
          {open ? 'Close Chat' : 'Student AI'}
        </span>
      </button>
    </div>
  );
}

export default StudentChatbot;
