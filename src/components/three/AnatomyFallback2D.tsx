import React from 'react';
import { ExerciseAnimationKey, MuscleId } from '../../types/gym';
import { MUSCLE_METADATA } from '../../data/exercises';

interface InteractiveAnatomySvg2DProps {
  theme: 'dark' | 'light';
  selectedMuscle: MuscleId | null;
  secondaryMuscles?: MuscleId[];
  onSelectMuscle?: (muscleId: MuscleId) => void;
  viewSide: 'front' | 'back';
  onSwitchView?: (side: 'front' | 'back') => void;
  highlightLime?: boolean;
  compact?: boolean;
}

export const InteractiveAnatomySvg2D: React.FC<InteractiveAnatomySvg2DProps> = ({
  theme,
  selectedMuscle,
  secondaryMuscles = [],
  onSelectMuscle,
  viewSide,
  onSwitchView,
  highlightLime = false,
  compact = false,
}) => {
  const isDark = theme === 'dark';
  const bodyFill = isDark ? '#334155' : '#cbd5e1';
  const bodyStroke = isDark ? '#475569' : '#94a3b8';
  const defaultMuscle = isDark ? '#4b5a73' : '#94a3b8';
  const primaryColor = highlightLime ? '#C6F432' : '#E11D48';
  const secondaryColor = '#FF9F43';

  const getFill = (id: MuscleId) => {
    if (selectedMuscle === id) return primaryColor;
    if (secondaryMuscles.includes(id)) return secondaryColor;
    return defaultMuscle;
  };

  const getOpacity = (id: MuscleId) => {
    if (selectedMuscle === id) return 0.96;
    if (secondaryMuscles.includes(id)) return 0.85;
    return 0.72;
  };

  const muscleProps = (id: MuscleId) => ({
    fill: getFill(id),
    fillOpacity: getOpacity(id),
    stroke: selectedMuscle === id ? (isDark ? '#ffffff' : '#0B0F17') : bodyStroke,
    strokeWidth: selectedMuscle === id ? 2.2 : 1.1,
    className: onSelectMuscle ? 'cursor-pointer transition-all hover:opacity-100' : '',
    role: onSelectMuscle ? ('button' as const) : undefined,
    tabIndex: onSelectMuscle ? 0 : undefined,
    'aria-label': MUSCLE_METADATA[id]?.name || id.replace(/_/g, ' '),
    onClick: onSelectMuscle ? () => onSelectMuscle(id) : undefined,
    onKeyDown: onSelectMuscle
      ? (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectMuscle(id);
          }
        }
      : undefined,
  });

  return (
    <div className="w-full h-full flex flex-col items-center justify-center relative p-2 select-none">
      {!compact && onSwitchView && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-xl bg-black/5 dark:bg-white/10 p-1">
          <button
            type="button"
            onClick={() => onSwitchView('front')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer ${
              viewSide === 'front'
                ? 'bg-[#E11D48] text-white'
                : 'text-[#475569] dark:text-[#94A3B8]'
            }`}
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => onSwitchView('back')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer ${
              viewSide === 'back'
                ? 'bg-[#E11D48] text-white'
                : 'text-[#475569] dark:text-[#94A3B8]'
            }`}
          >
            Back
          </button>
        </div>
      )}

      <svg
        viewBox="0 0 240 360"
        className="w-full h-full max-h-[340px]"
        role="img"
        aria-label={`Interactive 2D ${viewSide} anatomy diagram`}
      >
        {/* Base Head & Neck */}
        <circle cx="120" cy="34" r="20" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.5" />
        <rect x="110" y="52" width="20" height="16" rx="6" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />

        {/* Torso & Pelvis Base */}
        <path
          d="M80 70 Q120 62 160 70 L152 152 Q120 162 88 152 Z"
          fill={bodyFill}
          stroke={bodyStroke}
          strokeWidth="1.4"
        />
        <path
          d="M88 152 L152 152 L148 188 Q120 194 92 188 Z"
          fill={isDark ? '#1e293b' : '#94a3b8'}
          stroke={bodyStroke}
          strokeWidth="1.2"
        />

        {/* Arms Base */}
        <path d="M78 72 L52 128 L66 134 L86 88 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M162 72 L188 128 L174 134 L154 88 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M52 128 L40 184 L54 188 L66 134 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M188 128 L200 184 L186 188 L174 134 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />

        {/* Legs Base */}
        <path d="M92 186 L80 268 L108 268 L116 188 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M148 186 L160 268 L132 268 L124 188 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M82 268 L84 342 L104 342 L106 268 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />
        <path d="M158 268 L156 342 L136 342 L134 268 Z" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.2" />

        {viewSide === 'front' ? (
          <g>
            {/* Traps */}
            <path d="M95 66 L111 58 L111 72 L86 72 Z" {...muscleProps('traps')}>
              <title>Upper Trapezius</title>
            </path>
            <path d="M145 66 L129 58 L129 72 L154 72 Z" {...muscleProps('traps')}>
              <title>Upper Trapezius</title>
            </path>

            {/* Front & Side Deltoids */}
            <ellipse cx="75" cy="78" rx="13" ry="11" {...muscleProps('front_deltoids')}>
              <title>Anterior Deltoid</title>
            </ellipse>
            <ellipse cx="165" cy="78" rx="13" ry="11" {...muscleProps('front_deltoids')}>
              <title>Anterior Deltoid</title>
            </ellipse>
            <ellipse cx="64" cy="82" rx="7" ry="11" {...muscleProps('side_deltoids')}>
              <title>Lateral Deltoid</title>
            </ellipse>
            <ellipse cx="176" cy="82" rx="7" ry="11" {...muscleProps('side_deltoids')}>
              <title>Lateral Deltoid</title>
            </ellipse>

            {/* Upper, Mid & Lower Chest */}
            <path d="M86 74 L118 74 L118 85 L84 85 Z" {...muscleProps('upper_chest')}>
              <title>Upper Chest</title>
            </path>
            <path d="M122 74 L154 74 L156 85 L122 85 Z" {...muscleProps('upper_chest')}>
              <title>Upper Chest</title>
            </path>
            <path d="M84 85 L118 85 L118 102 L86 100 Z" {...muscleProps('chest')}>
              <title>Pectoralis Major</title>
            </path>
            <path d="M122 85 L156 85 L154 100 L122 102 Z" {...muscleProps('chest')}>
              <title>Pectoralis Major</title>
            </path>
            <path d="M86 100 L118 102 L118 110 L92 108 Z" {...muscleProps('lower_chest')}>
              <title>Lower Chest</title>
            </path>
            <path d="M122 102 L154 100 L148 108 L122 110 Z" {...muscleProps('lower_chest')}>
              <title>Lower Chest</title>
            </path>

            {/* Biceps & Forearms */}
            <ellipse cx="63" cy="110" rx="8" ry="16" transform="rotate(14 63 110)" {...muscleProps('biceps')}>
              <title>Biceps Brachii</title>
            </ellipse>
            <ellipse cx="177" cy="110" rx="8" ry="16" transform="rotate(-14 177 110)" {...muscleProps('biceps')}>
              <title>Biceps Brachii</title>
            </ellipse>
            <ellipse cx="50" cy="154" rx="7" ry="19" transform="rotate(11 50 154)" {...muscleProps('forearms')}>
              <title>Forearms</title>
            </ellipse>
            <ellipse cx="190" cy="154" rx="7" ry="19" transform="rotate(-11 190 154)" {...muscleProps('forearms')}>
              <title>Forearms</title>
            </ellipse>

            {/* Abs & Obliques */}
            <rect x="104" y="112" width="32" height="42" rx="7" {...muscleProps('abs')}>
              <title>Rectus Abdominis (Abs)</title>
            </rect>
            <path d="M89 112 L102 112 L102 152 L90 148 Z" {...muscleProps('obliques')}>
              <title>Obliques</title>
            </path>
            <path d="M138 112 L151 112 L150 148 L138 152 Z" {...muscleProps('obliques')}>
              <title>Obliques</title>
            </path>

            {/* Quadriceps & Calves */}
            <ellipse cx="100" cy="228" rx="13" ry="34" {...muscleProps('quadriceps')}>
              <title>Quadriceps</title>
            </ellipse>
            <ellipse cx="140" cy="228" rx="13" ry="34" {...muscleProps('quadriceps')}>
              <title>Quadriceps</title>
            </ellipse>
            <ellipse cx="93" cy="298" rx="7" ry="20" {...muscleProps('calves')}>
              <title>Calves</title>
            </ellipse>
            <ellipse cx="147" cy="298" rx="7" ry="20" {...muscleProps('calves')}>
              <title>Calves</title>
            </ellipse>
          </g>
        ) : (
          <g>
            {/* Traps & Upper Back */}
            <polygon points="120,56 90,74 120,94 150,74" {...muscleProps('traps')}>
              <title>Trapezius</title>
            </polygon>
            <rect x="94" y="84" width="52" height="24" rx="8" {...muscleProps('upper_back')}>
              <title>Upper Back &amp; Rhomboids</title>
            </rect>

            {/* Rear & Side Deltoids */}
            <ellipse cx="75" cy="79" rx="13" ry="11" {...muscleProps('rear_deltoids')}>
              <title>Posterior Deltoid</title>
            </ellipse>
            <ellipse cx="165" cy="79" rx="13" ry="11" {...muscleProps('rear_deltoids')}>
              <title>Posterior Deltoid</title>
            </ellipse>

            {/* Lats & Lower Back */}
            <path d="M84 96 L114 106 L112 136 L90 130 Z" {...muscleProps('lats')}>
              <title>Latissimus Dorsi</title>
            </path>
            <path d="M156 96 L126 106 L128 136 L150 130 Z" {...muscleProps('lats')}>
              <title>Latissimus Dorsi</title>
            </path>
            <rect x="106" y="120" width="28" height="32" rx="6" {...muscleProps('lower_back')}>
              <title>Lower Back (Erectors)</title>
            </rect>

            {/* Triceps & Forearms */}
            <ellipse cx="63" cy="110" rx="8" ry="17" transform="rotate(14 63 110)" {...muscleProps('triceps')}>
              <title>Triceps Brachii</title>
            </ellipse>
            <ellipse cx="177" cy="110" rx="8" ry="17" transform="rotate(-14 177 110)" {...muscleProps('triceps')}>
              <title>Triceps Brachii</title>
            </ellipse>
            <ellipse cx="50" cy="154" rx="7" ry="19" transform="rotate(11 50 154)" {...muscleProps('forearms')}>
              <title>Forearms</title>
            </ellipse>
            <ellipse cx="190" cy="154" rx="7" ry="19" transform="rotate(-11 190 154)" {...muscleProps('forearms')}>
              <title>Forearms</title>
            </ellipse>

            {/* Glutes, Hamstrings & Calves */}
            <ellipse cx="104" cy="170" rx="15" ry="16" {...muscleProps('glutes')}>
              <title>Glutes</title>
            </ellipse>
            <ellipse cx="136" cy="170" rx="15" ry="16" {...muscleProps('glutes')}>
              <title>Glutes</title>
            </ellipse>
            <ellipse cx="100" cy="228" rx="12" ry="33" {...muscleProps('hamstrings')}>
              <title>Hamstrings</title>
            </ellipse>
            <ellipse cx="140" cy="228" rx="12" ry="33" {...muscleProps('hamstrings')}>
              <title>Hamstrings</title>
            </ellipse>
            <ellipse cx="94" cy="296" rx="9" ry="22" {...muscleProps('calves')}>
              <title>Calves</title>
            </ellipse>
            <ellipse cx="146" cy="296" rx="9" ry="22" {...muscleProps('calves')}>
              <title>Calves</title>
            </ellipse>
          </g>
        )}
      </svg>

      {selectedMuscle && (
        <div className="text-[11px] font-bold text-[#0B0F17] dark:text-[#F4F7FA] mt-0.5 text-center">
          {MUSCLE_METADATA[selectedMuscle]?.name || selectedMuscle.replace(/_/g, ' ')}
        </div>
      )}
    </div>
  );
};

interface ExerciseFallbackSvg2DProps {
  exerciseName: string;
  animationKey: ExerciseAnimationKey;
  targetMuscle: MuscleId;
  movementCue?: string;
  theme: 'dark' | 'light';
  compact?: boolean;
}

export const ExerciseFallbackSvg2D: React.FC<ExerciseFallbackSvg2DProps> = ({
  exerciseName,
  animationKey,
  targetMuscle,
  movementCue,
  theme,
  compact = false,
}) => {
  const isDark = theme === 'dark';
  const stroke = isDark ? '#94a3b8' : '#334155';
  const accent = '#E11D48';
  const lime = '#C6F432';

  const isHorizontal =
    animationKey === 'bench_press' ||
    animationKey === 'flat_db_press' ||
    animationKey === 'incline_db_press' ||
    animationKey === 'incline_barbell_press' ||
    animationKey === 'db_chest_fly' ||
    animationKey === 'floor_press' ||
    animationKey === 'skull_crusher' ||
    animationKey === 'plank' ||
    animationKey === 'side_plank' ||
    animationKey === 'mountain_climber' ||
    animationKey === 'shoulder_tap' ||
    animationKey === 'bird_dog' ||
    animationKey === 'cat_cow' ||
    animationKey === 'pushup' ||
    animationKey === 'incline_pushup' ||
    animationKey === 'decline_pushup' ||
    animationKey === 'close_pushup' ||
    animationKey === 'hindu_pushup' ||
    animationKey === 'glute_bridge' ||
    animationKey === 'single_leg_bridge' ||
    animationKey === 'hip_thrust' ||
    animationKey === 'lying_leg_raise' ||
    animationKey === 'dead_bug' ||
    animationKey === 'hollow_hold' ||
    animationKey === 'crunch' ||
    animationKey === 'bicycle_crunch' ||
    animationKey === 'thoracic_rotation' ||
    animationKey === 'leg_curl' ||
    animationKey === 'leg_extension' ||
    animationKey === 'prone_y_row';

  const isSquatOrHinge =
    animationKey === 'back_squat' ||
    animationKey === 'front_squat' ||
    animationKey === 'goblet_squat' ||
    animationKey === 'jump_squat' ||
    animationKey === 'deadlift' ||
    animationKey === 'sumo_deadlift' ||
    animationKey === 'romanian_deadlift' ||
    animationKey === 'standing_hamstring_stretch' ||
    animationKey === 'kettlebell_swing' ||
    animationKey === 'thruster' ||
    animationKey === 'lunges' ||
    animationKey === 'bulgarian_split_squat' ||
    animationKey === 'step_up' ||
    animationKey === 'goblet_lunge' ||
    animationKey === 'barbell_row' ||
    animationKey === 'single_arm_db_row' ||
    animationKey === 'tricep_kickback' ||
    animationKey === 'rear_delt_fly';

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-2.5 text-center select-none">
      <svg
        viewBox="0 0 160 110"
        className={compact ? 'w-20 h-14' : 'w-44 h-28'}
        role="img"
        aria-label={`${exerciseName} form diagram`}
      >
        <line x1="12" y1="98" x2="148" y2="98" stroke={stroke} strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />

        {isHorizontal ? (
          <g>
            {/* Supine / Prone Athlete Silhouette */}
            <circle cx="34" cy="70" r="8" fill={stroke} />
            <line x1="42" y1="74" x2="92" y2="76" stroke={accent} strokeWidth="7" strokeLinecap="round" />
            <line x1="92" y1="76" x2="132" y2="88" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="56" y1="72" x2="58" y2="42" stroke={lime} strokeWidth="4" strokeLinecap="round" />
            <line x1="44" y1="42" x2="72" y2="42" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" />
          </g>
        ) : isSquatOrHinge ? (
          <g>
            {/* Athletic Hinge / Squat Silhouette */}
            <circle cx="88" cy="24" r="8" fill={stroke} />
            <line x1="86" y1="32" x2="70" y2="62" stroke={accent} strokeWidth="7" strokeLinecap="round" />
            <line x1="70" y1="62" x2="98" y2="74" stroke={lime} strokeWidth="6" strokeLinecap="round" />
            <line x1="98" y1="74" x2="88" y2="96" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="82" y1="40" x2="96" y2="64" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            {/* Upright Press / Pull / Curl Silhouette */}
            <circle cx="80" cy="20" r="8" fill={stroke} />
            <line x1="80" y1="28" x2="80" y2="62" stroke={accent} strokeWidth="7" strokeLinecap="round" />
            <line x1="80" y1="62" x2="70" y2="96" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="80" y1="62" x2="90" y2="96" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="68" y1="34" x2="52" y2="24" stroke={lime} strokeWidth="4" strokeLinecap="round" />
            <line x1="92" y1="34" x2="108" y2="24" stroke={lime} strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
      </svg>

      {!compact ? (
        <div className="space-y-0.5 max-w-xs">
          <div className="font-display text-sm sm:text-base font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
            {exerciseName}
          </div>
          <div className="text-[11px] font-bold text-[#E11D48]">
            Target: {MUSCLE_METADATA[targetMuscle]?.name || targetMuscle.replace(/_/g, ' ')}
          </div>
          {movementCue && (
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] line-clamp-2">{movementCue}</p>
          )}
        </div>
      ) : (
        <div className="text-[10px] font-bold text-[#E11D48] line-clamp-1">
          {movementCue || MUSCLE_METADATA[targetMuscle]?.name || 'Form Guide'}
        </div>
      )}
    </div>
  );
};
