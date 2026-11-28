import React from 'react';
import Tilt3DCard from './Tilt3DCard';

function StatCard({ title, value, icon, bgClass, subtitle = 'Live Department Sync' }) {
  return (
    <Tilt3DCard intensity={10} className="rounded-[1.75rem]">
      <div className="group glass-holo rounded-[1.75rem] p-6 relative overflow-hidden">
        <div className="absolute inset-x-6 top-0 h-[2px] bg-cyan-400/70" />
        <div className="flex justify-between items-start relative z-10">
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.18em] mb-2">
              {title}
            </h3>
            <p className="text-4xl font-black text-white tracking-tight tabular-nums">
              {value}
            </p>
            <p className="text-[11px] font-semibold text-cyan-400 mt-2 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {subtitle}
            </p>
          </div>
          <div
            className={`p-4 rounded-2xl ${bgClass} border border-slate-700 shadow-lg`}
          >
            {icon}
          </div>
        </div>
      </div>
    </Tilt3DCard>
  );
}

export default StatCard;
