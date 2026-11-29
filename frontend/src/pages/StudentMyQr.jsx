import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import api from '../api/axios';
import Tilt3DCard from '../components/Tilt3DCard';
import {
  QrCode, Maximize2, Minimize2, ArrowLeft, Sun, WifiOff,
  Download, ShieldAlert, Printer, Loader2, RefreshCw
} from 'lucide-react';

function StudentMyQr() {
  const navigate = useNavigate();

  const [livePayload, setLivePayload] = useState('');
  const [validForMs, setValidForMs] = useState(30000);
  const [countdownSec, setCountdownSec] = useState(30);
  const [progressPct, setProgressPct] = useState(100);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState(null);

  const [staticCard, setStaticCard] = useState(null);
  const [staticError, setStaticError] = useState(null);

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));
  const [fullscreen, setFullscreen] = useState(false);

  const expiresAtRef = useRef(0);
  const fetchingLiveRef = useRef(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onVis = () => setTabHidden(document.hidden);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  // Fetch static ID-card QR & student details (also used under Live QR)
  useEffect(() => {
    let active = true;
    api.get('/student/qr/static')
      .then((res) => {
        if (active) setStaticCard(res.data);
      })
      .catch((err) => {
        if (active) setStaticError(err.response?.data?.message || 'Unable to load your ID-card QR.');
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchLiveQr = useCallback(async () => {
    if (!isOnline || fetchingLiveRef.current) return;
    fetchingLiveRef.current = true;
    try {
      const res = await api.get('/student/qr/live');
      const { payload, validForMs: serverValidMs } = res.data;
      const ms = Math.max(1000, Number(serverValidMs) || 30000);
      setLivePayload(payload);
      setValidForMs(ms);
      expiresAtRef.current = Date.now() + ms;
      setCountdownSec(Math.ceil(ms / 1000));
      setProgressPct(Math.max(0, Math.min(100, (ms / 30000) * 100)));
      setLiveError(null);
    } catch (err) {
      setLiveError(err.response?.data?.message || 'Could not refresh live QR.');
    } finally {
      fetchingLiveRef.current = false;
      setLiveLoading(false);
    }
  }, [isOnline]);

  // Refresh live QR before validForMs ends; pause automatically while tab hidden or offline
  useEffect(() => {
    if (!isOnline || tabHidden) return undefined;

    const initialTimer = setTimeout(() => {
      fetchLiveQr();
    }, 0);

    const tickTimer = setInterval(() => {
      if (!expiresAtRef.current) return;
      const remaining = expiresAtRef.current - Date.now();
      // Re-fetch slightly before expiry so faculty scans stay smooth
      if (remaining <= 1500) {
        fetchLiveQr();
        return;
      }
      setCountdownSec(Math.max(1, Math.ceil(remaining / 1000)));
      setProgressPct(Math.max(0, Math.min(100, (remaining / Math.max(30000, validForMs)) * 100)));
    }, 250);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(tickTimer);
    };
  }, [isOnline, tabHidden, validForMs, fetchLiveQr]);

  const handleDownloadIdPng = () => {
    const qrCanvas = document.getElementById('student-static-qr-canvas');
    if (!qrCanvas || !staticCard) return;

    const card = document.createElement('canvas');
    card.width = 480;
    card.height = 600;
    const ctx = card.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, card.width, card.height);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, card.width - 24, card.height - 24);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GCELT STUDENT ID QR', card.width / 2, 58);

    ctx.drawImage(qrCanvas, (card.width - 300) / 2, 84, 300, 300);

    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(staticCard.name, card.width / 2, 435);

    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = '#334155';
    ctx.fillText(`Roll No: ${staticCard.rollNo}`, card.width / 2, 472);
    ctx.fillText(`Reg No: ${staticCard.regNo}`, card.width / 2, 504);

    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText('Keep private. Report loss to admin to reissue.', card.width / 2, 554);

    const url = card.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${staticCard.rollNo || 'student'}_id_qr.png`;
    a.click();
  };

  return (
    <div className="min-h-screen pt-8 pb-12 px-4 sm:px-6 lg:px-8 animate-enter-3d">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate('/student/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 mb-2 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer print:hidden"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Student Dashboard
            </button>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-3">
              <QrCode className="w-8 h-8 text-cyan-400" />
              My Attendance QR
            </h1>
            <p className="text-slate-400 text-sm font-medium mt-1">
              Show your Live QR or printable ID-card QR to your faculty&apos;s scanner in class.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Live Rotating QR Card */}
          <Tilt3DCard className="rounded-3xl print:hidden">
            <div className="glass-holo p-6 rounded-3xl space-y-5 flex flex-col items-center text-center">
              <div className="w-full flex items-center justify-between gap-2">
                <div className="text-left">
                  <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400 block">
                    Live Attendance Pass
                  </span>
                  <h2 className="text-lg font-black text-white">30-Second Rotating QR</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  disabled={!livePayload || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-bold disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Fullscreen
                </button>
              </div>

              {/* Brightness tip */}
              <div className="w-full px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs font-bold flex items-center justify-center gap-2">
                <Sun className="w-4 h-4 text-amber-300 flex-shrink-0" />
                <span>Tip: Raise screen brightness before scanning</span>
              </div>

              {!isOnline ? (
                <div role="status" className="w-full p-6 rounded-2xl bg-slate-900 border border-amber-500/40 text-amber-200 text-sm font-bold space-y-2">
                  <WifiOff className="w-8 h-8 text-amber-400 mx-auto" />
                  <p>The live QR needs an internet connection; use your ID-card QR</p>
                </div>
              ) : liveError ? (
                <div role="alert" className="w-full p-5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold space-y-3">
                  <p>{liveError}</p>
                  <button
                    type="button"
                    onClick={fetchLiveQr}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                  </button>
                </div>
              ) : (
                <>
                  {/* Large QR with generous quiet white margin */}
                  <div className="p-6 rounded-3xl bg-white shadow-2xl inline-flex items-center justify-center">
                    {liveLoading || !livePayload ? (
                      <div className="w-[240px] h-[240px] flex items-center justify-center text-slate-500">
                        <Loader2 className="w-8 h-8 animate-spin" />
                      </div>
                    ) : (
                      <QRCodeSVG
                        value={livePayload}
                        size={240}
                        level="M"
                        includeMargin={false}
                        aria-label="Live student attendance QR code"
                      />
                    )}
                  </div>

                  {/* Name & Roll Number underneath */}
                  {staticCard && (
                    <div>
                      <div className="text-lg font-black text-white">{staticCard.name}</div>
                      <div className="text-xs font-mono font-bold text-cyan-300">{staticCard.rollNo}</div>
                    </div>
                  )}

                  {/* Countdown Bar */}
                  <div className="w-full space-y-1.5">
                    <div className="flex justify-between text-xs font-bold text-slate-300">
                      <span>Refreshes in {countdownSec}s</span>
                      <span>{tabHidden ? 'Paused (Tab Hidden)' : 'Live Active'}</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-cyan-500 transition-all duration-200"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </Tilt3DCard>

          {/* Static Printable ID-Card QR Section */}
          <Tilt3DCard className="rounded-3xl">
            <div className="glass-3d p-6 rounded-3xl space-y-5 flex flex-col items-center text-center">
              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                <div className="text-left">
                  <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400 block">
                    Offline Backup
                  </span>
                  <h2 className="text-lg font-black text-white">ID Card QR</h2>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={handleDownloadIdPng}
                    disabled={!staticCard}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    disabled={!staticCard}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-400 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                </div>
              </div>

              {staticError ? (
                <div role="alert" className="w-full p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold">
                  {staticError}
                </div>
              ) : !staticCard ? (
                <div className="py-12 text-xs font-bold text-slate-400">Loading ID card QR...</div>
              ) : (
                <>
                  <div className="w-full max-w-sm p-6 rounded-3xl bg-white text-slate-900 shadow-xl space-y-4">
                    <div className="text-[11px] font-black uppercase tracking-widest text-indigo-700">
                      Student Digital ID Card
                    </div>
                    <div className="inline-flex justify-center p-3 bg-white rounded-2xl">
                      <QRCodeSVG value={staticCard.payload} size={196} level="M" />
                      <div className="hidden">
                        <QRCodeCanvas id="student-static-qr-canvas" value={staticCard.payload} size={300} level="M" />
                      </div>
                    </div>
                    <div className="border-t border-slate-200 pt-3 space-y-0.5">
                      <div className="text-base font-black text-slate-900">{staticCard.name}</div>
                      <div className="text-xs font-mono font-bold text-slate-700">Roll No: {staticCard.rollNo}</div>
                      <div className="text-xs font-mono text-slate-600">Reg No: {staticCard.regNo}</div>
                    </div>
                  </div>

                  <div className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-xs font-semibold flex items-start gap-2.5 text-left">
                    <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>Keep this private. Report loss to the admin to have it reissued.</span>
                  </div>
                </>
              )}
            </div>
          </Tilt3DCard>
        </div>

        {/* Fullscreen High-Contrast Modal */}
        {fullscreen && livePayload && isOnline && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen Live Attendance QR"
            className="fixed inset-0 z-50 bg-white text-slate-900 flex flex-col items-center justify-center p-6 text-center space-y-6"
          >
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="absolute top-5 right-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black focus-visible:outline-2 focus-visible:outline-cyan-500 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" /> Close (Esc)
            </button>

            <div className="text-xs font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-500" /> Raise screen brightness
            </div>

            <div className="p-6 bg-white rounded-3xl border-2 border-slate-200">
              <QRCodeSVG value={livePayload} size={320} level="M" />
            </div>

            {staticCard && (
              <div>
                <div className="text-2xl font-black text-slate-900">{staticCard.name}</div>
                <div className="text-sm font-mono font-bold text-slate-700">{staticCard.rollNo}</div>
              </div>
            )}

            <div className="w-full max-w-xs space-y-1.5">
              <div className="text-xs font-bold text-slate-600">Refreshes in {countdownSec}s</div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full bg-indigo-600 transition-all duration-200" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default StudentMyQr;
