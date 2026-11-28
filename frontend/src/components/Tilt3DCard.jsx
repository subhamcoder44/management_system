import React from 'react';

function Tilt3DCard({ children, className = '' }) {
  return (
    <div className={`relative ${className}`}>
      {children}
    </div>
  );
}

export default Tilt3DCard;
