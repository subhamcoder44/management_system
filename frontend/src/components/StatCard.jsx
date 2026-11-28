import React from 'react';
import Tilt3DCard from './Tilt3DCard';

function StatCard({ title, value, icon, bgClass }) {
  return (
    <Tilt3DCard intensity={10} className="rounded-[1.75rem]">
      <div className="group glass-3d rounded-[1.75rem] p-6 relative overflow-hidden">
        <div className="flex justify-between items-start relative z-10">
          <div className="flex-1">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
              {title}
            </h3>
            <p className="text-4xl font-black text-white tracking-tight drop-shadow-[0_4px_12px_rgba(99,102,241,0.35)]">
              {value}
            </p>
          </div>
          <div
            className={`p-4 rounded-2xl ${bgClass} border border-white/15 shadow-lg transform group-hover:scale-110 group-hover:rotate-6 transition-all duration-300`}
          >
            {icon}
          </div>
        </div>
        <div className="absolute -bottom-6 -right-6 w-28 h-28 bg-gradient-to-br from-indigo-500/20 to-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
      </div>
    </Tilt3DCard>
  );
}

export default StatCard;
