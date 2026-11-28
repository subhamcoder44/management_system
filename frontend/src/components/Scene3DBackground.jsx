import React from 'react';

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

function Scene3DBackground({ variant = 'default' }) {
  const accentPrimary =
    variant === 'student'
      ? 'bg-cyan-500/20'
      : variant === 'teacher'
      ? 'bg-fuchsia-500/20'
      : 'bg-indigo-500/20';

  const accentSecondary =
    variant === 'student'
      ? 'bg-blue-600/20'
      : variant === 'teacher'
      ? 'bg-violet-600/25'
      : 'bg-purple-600/20';

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[#030712]"
      aria-hidden="true"
    >
      {/* Aurora Ambient Orbs */}
      <div
        className={`absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full blur-[130px] animate-aurora ${accentSecondary}`}
      />
      <div
        className={`absolute top-1/3 -right-32 w-[480px] h-[480px] rounded-full blur-[140px] animate-aurora ${accentPrimary}`}
        style={{ animationDelay: '-4s' }}
      />
      <div
        className="absolute -bottom-40 left-1/3 w-[520px] h-[520px] rounded-full blur-[140px] bg-emerald-500/10 animate-aurora"
        style={{ animationDelay: '-7s' }}
      />

      {/* 3D Orbital Rings */}
      <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[780px] h-[780px] perspective-1400 opacity-35">
        <div className="w-full h-full rounded-full border border-indigo-400/25 orbit-ring-3d shadow-[0_0_80px_rgba(99,102,241,0.18)]" />
      </div>

      {/* Floating 3D Wireframe Cubes */}
      <div className="hidden md:block absolute top-28 left-[8%] opacity-75 animate-float-3d">
        <WireframeCube size={92} />
      </div>
      <div
        className="hidden lg:block absolute bottom-28 right-[9%] opacity-65 animate-float-3d"
        style={{ animationDelay: '-2.5s' }}
      >
        <WireframeCube size={120} slow />
      </div>
      <div
        className="hidden xl:block absolute top-1/2 left-[84%] opacity-45 animate-float-3d"
        style={{ animationDelay: '-4.2s' }}
      >
        <WireframeCube size={58} />
      </div>

      {/* 3D Perspective Grid Floor */}
      <div className="absolute inset-x-0 bottom-0 h-80 grid-floor-3d opacity-55" />
    </div>
  );
}

export default Scene3DBackground;
