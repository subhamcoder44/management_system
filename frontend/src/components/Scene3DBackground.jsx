import React, { useEffect, useRef } from 'react';

function WireframeCube({ size = 110, className = '', slow = false }) {
  const half = size / 2;
  const faces = [
    `translateZ(${half}px)`,
    `rotateY(180deg) translateZ(${half}px)`,
    `rotateY(90deg) translateZ(${half}px)`,
    `rotateY(-90deg) translateZ(${half}px)`,
    `rotateX(90deg) translateZ(${half}px)`,
    `rotateX(-90deg) translateZ(${half}px)`,
  ];

  return (
    <div className={`perspective-1400 pointer-events-none ${className}`} aria-hidden="true">
      <div
        className={`cube-3d ${slow ? 'cube-3d-slow' : ''}`}
        style={{ width: size, height: size }}
      >
        {faces.map((t, idx) => (
          <div
            key={idx}
            className="cube-face rounded-xl"
            style={{ transform: t }}
          />
        ))}
      </div>
    </div>
  );
}

function Starfield3DCanvas({ variant }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const palette =
      variant === 'student'
        ? ['#22d3ee', '#38bdf8', '#818cf8', '#34d399']
        : variant === 'teacher'
          ? ['#a855f7', '#818cf8', '#e879f9', '#38bdf8']
          : ['#6366f1', '#22d3ee', '#a855f7', '#93c5fd'];

    const starCount = 72;
    const stars = Array.from({ length: starCount }, (_, i) => ({
      x: (Math.random() - 0.5) * width * 1.4,
      y: (Math.random() - 0.5) * height * 1.4,
      z: Math.random() * 900 + 100,
      size: Math.random() * 1.9 + 0.8,
      color: palette[i % palette.length],
    }));

    let mouseX = 0;
    let mouseY = 0;
    const handleMouseMove = (e) => {
      mouseX = (e.clientX / width - 0.5) * 45;
      mouseY = (e.clientY / height - 0.5) * 45;
    };

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('resize', handleResize);

    let rafId;
    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2 - mouseX;
      const cy = height / 2 - mouseY;
      const focal = 420;

      const projected = [];
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!prefersReduced) {
          s.z -= 0.75;
          if (s.z <= 30) {
            s.z = 1000;
            s.x = (Math.random() - 0.5) * width * 1.4;
            s.y = (Math.random() - 0.5) * height * 1.4;
          }
        }
        const scale = focal / s.z;
        const px = cx + s.x * scale;
        const py = cy + s.y * scale;
        if (px < -40 || px > width + 40 || py < -40 || py > height + 40) continue;
        const alpha = Math.min(0.85, (1000 - s.z) / 850);
        const r = Math.max(0.7, s.size * scale * 0.85);
        projected.push({ px, py, r, alpha, color: s.color });

        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }

      // Connect nearby foreground nodes into subtle neural constellation filaments
      ctx.lineWidth = 0.65;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].px - projected[j].px;
          const dy = projected[i].py - projected[j].py;
          const distSq = dx * dx + dy * dy;
          if (distSq < 13000) {
            ctx.beginPath();
            ctx.moveTo(projected[i].px, projected[i].py);
            ctx.lineTo(projected[j].px, projected[j].py);
            ctx.strokeStyle = projected[i].color;
            ctx.globalAlpha = (1 - distSq / 13000) * 0.16;
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none opacity-80"
      aria-hidden="true"
    />
  );
}

function Scene3DBackground({ variant = 'default' }) {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#030712]"
      aria-hidden="true"
    >
      {/* Subtle Dot-Matrix Technical Grid */}
      <div className="absolute inset-0 dot-matrix-bg opacity-60" />

      {/* Interactive 3D Starfield Canvas */}
      <Starfield3DCanvas variant={variant} />

      {/* Dual Nested 3D Gyroscope Orbital Rings */}
      <div className="absolute top-14 left-1/2 -translate-x-1/2 w-[820px] h-[820px] perspective-1400 opacity-35">
        <div className="w-full h-full rounded-full border border-indigo-400/25 orbit-ring-3d shadow-[0_0_90px_rgba(99,102,241,0.18)] relative">
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.95)]" />
        </div>
      </div>
      <div className="hidden md:block absolute top-32 left-1/2 -translate-x-1/2 w-[560px] h-[560px] perspective-1400 opacity-28">
        <div className="w-full h-full rounded-full border border-dashed border-cyan-400/30 orbit-ring-reverse-3d relative">
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-fuchsia-400 shadow-[0_0_14px_rgba(232,121,249,0.9)]" />
        </div>
      </div>

      {/* Floating 3D Wireframe Cubes */}
      <div className="hidden md:block absolute top-28 left-[7%] opacity-75 animate-float-3d">
        <WireframeCube size={92} />
      </div>
      <div
        className="hidden lg:block absolute bottom-28 right-[8%] opacity-65 animate-float-3d"
        style={{ animationDelay: '-2.5s' }}
      >
        <WireframeCube size={120} slow />
      </div>
      <div
        className="hidden xl:block absolute top-1/2 left-[86%] opacity-45 animate-float-3d"
        style={{ animationDelay: '-4.2s' }}
      >
        <WireframeCube size={58} />
      </div>

      {/* 3D Perspective Grid Floor */}
      <div className="absolute inset-x-0 bottom-0 h-80 grid-floor-3d opacity-60" />
    </div>
  );
}

export default Scene3DBackground;
