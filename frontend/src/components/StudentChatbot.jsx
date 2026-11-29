import React, { useState, useContext, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot, X, Send, Sparkles, User, Mail, Phone, Droplet,
  GraduationCap, UserCheck, ExternalLink, RotateCcw,
  Mic, MicOff, Volume2, VolumeX
} from 'lucide-react';
import api, { BACKEND_URL } from '../api/axios';
import { AuthContext } from '../context/AuthContextInterface';

function getInitialMessage(role, user) {
  const firstName = user?.name ? user.name.split(' ')[0] : 'there';
  if (role === 'student') {
    return {
      id: 'welcome',
      sender: 'bot',
      text: `Hi ${firstName}! I am Nexa, your GCELT AI assistant. Ask me about your attendance, marks, courses, notices — or any study, coding, math, or general question!`,
      suggestions: ['What are my marks?', 'My attendance summary', 'Explain quantum computing', 'Show notices'],
      students: [],
    };
  }
  const deptLabel = user?.department ? ` (${user.department})` : '';
  return {
    id: 'welcome',
    sender: 'bot',
    text: `Hi ${firstName}! I am Nexa${deptLabel}. Ask about teaching courses, low attendance, course summaries, notices — or any coding, academic, or general question!`,
    suggestions: ['My teaching courses', 'Summary of Sem 4', 'Explain REST APIs', 'Open face attendance'],
    students: [],
  };
}

// Offline backup for simple read-only campus questions when backend/network is unavailable
function offlineBackupReply(text) {
  const lower = text.toLowerCase();
  if (/\b(grade|grading|scale)\b/.test(lower)) {
    return 'Grading scale: O is 90 to 100%, E is 80 to 89%, A is 70 to 79%, B is 60 to 69%, C is 50 to 59%, D is 40 to 49%, and F is below 40%.';
  }
  if (/\b(75|attendance rule|minimum attendance)\b/.test(lower)) {
    return 'Minimum attendance requirement is 75%. Stay above 75% across recorded classes.';
  }
  if (/\b(department|branch|stream)\b/.test(lower)) {
    return 'Departments: CST, ETCE, ECE, EEE, EE, ME, and CE.';
  }
  if (/\b(help|what can you do)\b/.test(lower)) {
    return 'I can check attendance, marks, courses, notices, and help navigate pages. Reconnect to query live database records.';
  }
  return null;
}

function StudentChatbotPanel() {
  const { role, user } = useContext(AuthContext);
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState(() => [getInitialMessage(role, user)]);
  const [history, setHistory] = useState([]); // Last 10 { role: 'user' | 'assistant', content }
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const speechSupported =
    typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);
  const recognitionRef = useRef(null);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakText = useCallback((text) => {
    if (!ttsEnabled || typeof window === 'undefined' || !window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1;
    window.speechSynthesis.speak(utter);
  }, [ttsEnabled]);

  const closeChat = useCallback((returnFocus = false) => {
    setOpen(false);
    stopSpeech();
    recognitionRef.current?.abort();
    setListening(false);
    if (returnFocus) {
      launcherRef.current?.focus();
    }
  }, [stopSpeech]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      inputRef.current?.focus();
    } else {
      stopSpeech();
      recognitionRef.current?.abort();
    }
  }, [messages, open, sending, stopSpeech]);

  // Esc closes chat dialog and returns focus to launcher
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeChat(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeChat]);

  // Clean up speech & mic on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
      recognitionRef.current?.abort();
    };
  }, [stopSpeech]);

  const sendQuery = useCallback(async (text) => {
    const trimmed = String(text || '').trim();
    if (!trimmed || sending) return;

    const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    const requestHistory = history.slice(-10);

    try {
      const res = await api.post('/assistant/chat', {
        message: trimmed,
        history: requestHistory,
      });

      const data = res.data?.data || {};
      let replyText = data.reply || 'Done.';
      let legacyStudents = [];
      let legacySuggestions = [];

      // If server LLM_API_KEY is not configured, seamlessly fall back to deterministic /api/chatbot/query
      if (data.configured === false) {
        try {
          const fallbackRes = await api.post('/chatbot/query', { message: trimmed });
          if (fallbackRes.data?.reply) {
            replyText = fallbackRes.data.reply;
            legacyStudents = fallbackRes.data.students || [];
            legacySuggestions = fallbackRes.data.suggestions || [];
          }
        } catch {
          // Keep graceful "assistant not configured" reply from server
        }
      }

      if (data.navigate) {
        navigate(data.navigate);
      }

      const botMsg = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: replyText,
        students: legacyStudents,
        suggestions: legacySuggestions,
      };
      setMessages((prev) => [...prev, botMsg]);
      setHistory((prev) => [
        ...prev,
        { role: 'user', content: trimmed },
        { role: 'assistant', content: replyText },
      ].slice(-10));
      setLiveAnnouncement(replyText);
      speakText(replyText);
    } catch (err) {
      // Fallback on 429, 5xx, or offline network errors
      let fallbackText = null;
      let legacyStudents = [];

      if (err.response?.status !== 429 && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        try {
          const legacyRes = await api.post('/chatbot/query', { message: trimmed });
          fallbackText = legacyRes.data?.reply || null;
          legacyStudents = legacyRes.data?.students || [];
        } catch {
          fallbackText = null;
        }
      }

      if (!fallbackText) {
        const offlineHint = offlineBackupReply(trimmed);
        if (err.response?.status === 429) {
          fallbackText = err.response?.data?.message || 'Too many requests right now. Please wait a minute and try again.';
        } else if (offlineHint) {
          fallbackText = offlineHint;
        } else {
          fallbackText = 'Assistant is unavailable right now (offline or provider issue). Try again when connected.';
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          text: fallbackText,
          students: legacyStudents,
        },
      ]);
      setLiveAnnouncement(fallbackText);
      speakText(fallbackText);
    } finally {
      setSending(false);
    }
  }, [sending, history, navigate, speakText]);

  const handleToggleVoice = () => {
    if (!speechSupported || sending) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    stopSpeech();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript.trim()) {
        sendQuery(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setLiveAnnouncement('Could not capture voice input. Try typing your question instead.');
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuery(input);
  };

  const handleReset = () => {
    stopSpeech();
    setMessages([getInitialMessage(role, user)]);
    setHistory([]);
    setLiveAnnouncement('Conversation cleared.');
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Nexa Campus Assistant"
          className="mb-4 w-[calc(100vw-2.5rem)] sm:w-[415px] h-[555px] max-h-[80vh] rounded-[2rem] glass-holo border border-cyan-500/35 shadow-[0_28px_80px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden animate-enter-3d"
        >
          {/* Chat Header */}
          <div className="px-5 py-4 bg-indigo-600 border-b border-indigo-500/50 flex items-center justify-between relative overflow-hidden">
            <div className="flex items-center gap-3 relative z-10">
              <div className="relative w-10 h-10 rounded-2xl bg-indigo-500 border border-indigo-400 flex items-center justify-center shadow-md">
                <Bot className="w-5 h-5 text-white" />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-indigo-800" />
              </div>
              <div>
                <div className="text-sm font-black text-white flex items-center gap-2">
                  Nexa Assistant
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-300/40 text-[9px] font-black uppercase tracking-wider text-cyan-200">
                    <Sparkles className="w-2.5 h-2.5" /> AI-powered
                  </span>
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-100 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                  {role === 'teacher' ? `${user?.department || 'Staff'} Read-Only` : 'Student Read-Only'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = !ttsEnabled;
                  setTtsEnabled(next);
                  if (!next) stopSpeech();
                }}
                aria-pressed={ttsEnabled}
                aria-label={ttsEnabled ? 'Disable voice replies' : 'Enable voice replies'}
                className="p-2 rounded-xl text-white/85 hover:text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-cyan-300 transition-colors cursor-pointer"
                title={ttsEnabled ? 'Read replies aloud: ON' : 'Read replies aloud: OFF'}
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4 text-cyan-200" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset conversation"
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-cyan-300 transition-colors cursor-pointer"
                title="Reset chat"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => closeChat(true)}
                aria-label="Close assistant"
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-cyan-300 transition-colors cursor-pointer"
                title="Close (Esc)"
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

                {/* Optional Legacy Fallback Student Cards */}
                {Array.isArray(msg.students) && msg.students.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2.5">
                    {msg.students.map((st) => (
                      <div
                        key={st.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-700 space-y-2.5"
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
                        disabled={sending}
                        className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-cyan-500/20 border border-white/15 hover:border-cyan-400/40 text-[10px] font-bold text-cyan-200 focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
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
                <div className="px-4 py-2.5 rounded-2xl bg-slate-800 border border-cyan-500/30 text-xs font-bold text-cyan-200 flex items-center gap-2">
                  <span>Thinking</span>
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

          {/* Privacy Note */}
          <div className="px-4 py-1.5 bg-slate-950/80 border-t border-slate-800 text-[10px] text-slate-400 leading-tight">
            Your question and the data needed to answer it are sent to our AI provider. Assistant cannot change anything.
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="p-3 bg-slate-950/90 flex items-center gap-2">
            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleVoice}
                disabled={sending}
                aria-pressed={listening}
                aria-label={listening ? 'Stop voice input' : 'Speak question'}
                className={`p-2.5 rounded-xl border focus-visible:outline-2 focus-visible:outline-cyan-400 transition-colors cursor-pointer disabled:opacity-45 ${
                  listening
                    ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-cyan-300'
                }`}
                title={listening ? 'Stop listening' : 'Speak question'}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <input
              ref={inputRef}
              type="text"
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={role === 'teacher' ? 'Ask anything — courses, notices, coding, or general questions...' : 'Ask anything — marks, attendance, coding, study, or general questions...'}
              aria-label="Ask Nexa assistant"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="btn-3d p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:opacity-45 cursor-pointer"
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? closeChat(false) : setOpen(true))}
        aria-expanded={open}
        aria-label={open ? 'Close Nexa Assistant' : 'Open Nexa Assistant'}
        className="btn-3d group relative flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_12px_32px_rgba(79,70,229,0.5)] border border-indigo-400/50 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
        title="Nexa Campus Assistant"
      >
        <div className="relative">
          {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
          {!open && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-indigo-700 animate-ping" />
          )}
        </div>
        <span className="text-xs font-black uppercase tracking-wider hidden sm:inline">
          {open ? 'Close Nexa' : 'Ask Nexa'}
        </span>
      </button>
    </div>
  );
}

// Keyed wrapper resets all chat state automatically on login/logout/user switch without effect cascades
function StudentChatbot() {
  const { role, user, token } = useContext(AuthContext);
  return <StudentChatbotPanel key={`${role || 'anon'}-${user?.id || 'none'}-${token ? '1' : '0'}`} />;
}

export default StudentChatbot;
