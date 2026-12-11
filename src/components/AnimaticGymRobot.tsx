import React from 'react';

interface AnimaticGymRobotProps {
  className?: string;
}

export const AnimaticGymRobot: React.FC<AnimaticGymRobotProps> = ({
  className = 'w-44 h-44 sm:w-52 sm:h-52',
}) => {
  return (
    <div className={`relative flex items-center justify-center select-none ${className}`} aria-hidden="true">
      <svg viewBox="0 0 200 200" fill="none" className="w-full h-full drop-shadow-2xl">
        <defs>
          <linearGradient id="robotBodyGrad" x1="65" y1="58" x2="135" y2="152" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#262934" />
            <stop offset="100%" stopColor="#121318" />
          </linearGradient>
          <linearGradient id="robotChestPlate" x1="70" y1="70" x2="130" y2="118" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#CE123B" />
            <stop offset="100%" stopColor="#A60F24" />
          </linearGradient>
        </defs>

        {/* Activity Rings Aura */}
        <circle
          cx="100"
          cy="104"
          r="84"
          stroke="#CE123B"
          strokeWidth="2.4"
          strokeDasharray="12 7"
          className="anim-robot-ring"
          opacity="0.78"
        />
        <circle
          cx="100"
          cy="104"
          r="70"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          opacity="0.35"
        />

        <g className="anim-robot-float">
          {/* Athletic Seated / Braced Legs */}
          <rect x="74" y="136" width="18" height="32" rx="8" fill="#1D202A" stroke="#4B5563" strokeWidth="1.5" />
          <rect x="108" y="136" width="18" height="32" rx="8" fill="#1D202A" stroke="#4B5563" strokeWidth="1.5" />
          <rect x="70" y="164" width="25" height="10" rx="5" fill="#CE123B" />
          <rect x="105" y="164" width="25" height="10" rx="5" fill="#CE123B" />

          {/* Torso */}
          <path
            d="M64 72C64 66 70 62 77 62H123C130 62 136 66 136 72L127 130C126 135 122 138 117 138H83C78 138 74 135 73 130L64 72Z"
            fill="url(#robotBodyGrad)"
            stroke="#6B7280"
            strokeWidth="1.8"
          />

          {/* Chest Armor & Fitness Core */}
          <path
            d="M73 72H127L122 95C121 98 119 100 116 100H84C81 100 79 98 78 95L73 72Z"
            fill="url(#robotChestPlate)"
          />
          <circle cx="100" cy="86" r="7" fill="#0B0C10" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="100" cy="86" r="3" fill="#CE123B" />

          {/* Abs Plates */}
          <rect x="88" y="106" width="10" height="7" rx="2" fill="#CE123B" opacity="0.92" />
          <rect x="102" y="106" width="10" height="7" rx="2" fill="#CE123B" opacity="0.92" />
          <rect x="88" y="117" width="10" height="7" rx="2" fill="#E5E7EB" opacity="0.65" />
          <rect x="102" y="117" width="10" height="7" rx="2" fill="#E5E7EB" opacity="0.65" />

          {/* Upper Arms tucked at sides facing straight front */}
          <rect x="48" y="72" width="15" height="38" rx="7.5" fill="#252934" stroke="#6B7280" strokeWidth="1.5" />
          <rect x="137" y="72" width="15" height="38" rx="7.5" fill="#252934" stroke="#6B7280" strokeWidth="1.5" />
          <circle cx="55.5" cy="76" r="7" fill="#CE123B" />
          <circle cx="144.5" cy="76" r="7" fill="#CE123B" />

          {/* Forearms brought straight forward in front of torso (supinated front wrist curl stance) */}
          <g className="anim-robot-forearm">
            <path d="M52 106 L67 121" stroke="#3A4050" strokeWidth="13" strokeLinecap="round" />
            <circle cx="55" cy="108" r="5.5" fill="#D1D5DB" />
            <path d="M148 106 L133 121" stroke="#3A4050" strokeWidth="13" strokeLinecap="round" />
            <circle cx="145" cy="108" r="5.5" fill="#D1D5DB" />

            <rect x="61" y="114" width="10" height="8" rx="3" fill="#CE123B" />
            <rect x="129" y="114" width="10" height="8" rx="3" fill="#CE123B" />
          </g>

          {/* Left Front Wrist Curl Dumbbell */}
          <g className="anim-robot-wrist-l">
            <rect x="46" y="118" width="38" height="6" rx="3" fill="#E5E7EB" />
            <rect x="42" y="110" width="9" height="22" rx="3" fill="#CE123B" stroke="#FFFFFF" strokeWidth="1.2" />
            <rect x="77" y="110" width="9" height="22" rx="3" fill="#CE123B" stroke="#FFFFFF" strokeWidth="1.2" />
            <rect x="59" y="116" width="12" height="10" rx="4" fill="#E5E7EB" />
          </g>

          {/* Right Front Wrist Curl Dumbbell */}
          <g className="anim-robot-wrist-r">
            <rect x="116" y="118" width="38" height="6" rx="3" fill="#E5E7EB" />
            <rect x="114" y="110" width="9" height="22" rx="3" fill="#CE123B" stroke="#FFFFFF" strokeWidth="1.2" />
            <rect x="149" y="110" width="9" height="22" rx="3" fill="#CE123B" stroke="#FFFFFF" strokeWidth="1.2" />
            <rect x="129" y="116" width="12" height="10" rx="4" fill="#E5E7EB" />
          </g>

          {/* Neck & Head */}
          <rect x="92" y="52" width="16" height="10" rx="3" fill="#4B5563" />
          <rect x="73" y="22" width="54" height="34" rx="12" fill="#1C1F28" stroke="#9CA3AF" strokeWidth="1.8" />
          <rect x="97" y="12" width="6" height="10" rx="3" fill="#CE123B" />
          <circle cx="100" cy="10" r="4" fill="#FFFFFF" />

          {/* Visor */}
          <rect x="81" y="32" width="38" height="13" rx="6.5" fill="#090A0D" stroke="#CE123B" strokeWidth="1.4" />
          <circle cx="91" cy="38.5" r="3" fill="#CE123B" />
          <circle cx="109" cy="38.5" r="3" fill="#CE123B" />
        </g>
      </svg>
    </div>
  );
};
