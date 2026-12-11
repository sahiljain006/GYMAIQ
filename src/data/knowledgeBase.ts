import { GoalLabGuide } from '../types/gym';

export interface KnowledgeCard {
  id: string;
  title: string;
  readTime: string;
  keyTakeaway: string;
  visualDiagramType: 'overload' | 'hypertrophy' | 'recovery' | 'protein' | 'splits' | 'fatloss';
  bullets: string[];
  evidenceNote: string;
}

export const KNOWLEDGE_CARDS: KnowledgeCard[] = [
  {
    id: 'progressive-overload',
    title: 'Progressive Overload',
    readTime: '60 sec',
    keyTakeaway: 'Muscles adapt only when mechanical tension gradually increases over weeks.',
    visualDiagramType: 'overload',
    bullets: [
      'Add 1–2 reps before adding weight (Double Progression).',
      'Increase load by 2.5–5% only when top rep targets stay crisp.',
      'Maintain identical range of motion—shorter reps are not progression.',
    ],
    evidenceNote: 'ACSM Resistance Training Progression Model',
  },
  {
    id: 'muscle-hypertrophy',
    title: 'Muscle Hypertrophy',
    readTime: '60 sec',
    keyTakeaway: 'Hypertrophy is driven by high mechanical tension taken close to muscular failure (1–3 RIR).',
    visualDiagramType: 'hypertrophy',
    bullets: [
      '10–20 quality hard sets per muscle group per week is optimal for most lifters.',
      'Hypertrophy occurs across 5–30 reps when sets approach failure.',
      'Control the eccentric (lowering) phase for 2–3 seconds.',
    ],
    evidenceNote: 'Schoenfeld et al. Resistance Volume Consensus',
  },
  {
    id: 'recovery-science',
    title: 'Recovery & Supercompensation',
    readTime: '60 sec',
    keyTakeaway: 'Training creates the stimulus; sleep, protein, and rest build the tissue.',
    visualDiagramType: 'recovery',
    bullets: [
      'Target 7–9 hours of consistent sleep per night.',
      'Allow 48–72 hours before heavily reloading the same muscle group.',
      'Soreness (DOMS) is not a reliable indicator of workout effectiveness.',
    ],
    evidenceNote: 'NSCA Recovery & Adaptation Principles',
  },
  {
    id: 'protein-synthesis',
    title: 'Daily Protein Distribution',
    readTime: '60 sec',
    keyTakeaway: 'Distributing 1.6–2.2 g/kg/day across 3–5 meals maximizes muscle protein synthesis.',
    visualDiagramType: 'protein',
    bullets: [
      'Aim for 25–40g high-quality protein per feeding.',
      'Indian veg options: paneer, soya chunks, curd, dal + rice, milk.',
      'Total daily intake matters far more than a narrow 30-minute post-workout window.',
    ],
    evidenceNote: 'ISSN Position Stand on Protein & Exercise',
  },
  {
    id: 'training-splits',
    title: 'Choosing Your Training Split',
    readTime: '60 sec',
    keyTakeaway: 'The best split matches your weekly schedule so you train each muscle 2×/week.',
    visualDiagramType: 'splits',
    bullets: [
      '3 days/week: Full Body (highest frequency per day).',
      '4 days/week: Upper / Lower (balanced recovery & volume).',
      '5–6 days/week: Push / Pull / Legs (specialized hypertrophy volume).',
    ],
    evidenceNote: 'NASM Program Design Guidelines',
  },
  {
    id: 'fat-loss-truth',
    title: 'Sustainable Fat Loss Mechanics',
    readTime: '60 sec',
    keyTakeaway: 'Fat loss requires a consistent calorie deficit—spot reduction from crunches is impossible.',
    visualDiagramType: 'fatloss',
    bullets: [
      'Target a modest 300–500 kcal daily deficit to preserve lean muscle.',
      'Keep resistance training heavy and protein high while cutting.',
      'Daily step count (NEAT) often burns more energy than a 30-minute jog.',
    ],
    evidenceNote: 'WHO & ACSM Energy Balance Guidelines',
  },
];

export const GOAL_LAB_GUIDES: GoalLabGuide[] = [
  {
    id: 'visible-abs',
    title: 'Visible Abs',
    tagline: 'Core hypertrophy paired with sustainable fat loss',
    targetMuscles: ['abs', 'obliques'],
    train: [
      'Train abs directly 2–3×/week using weighted flexion & anti-rotation (cable crunches, hanging leg raises, planks).',
      'Keep full-body resistance training 3–5×/week to maintain muscle mass while dieting.',
      'Aim for 7,500–10,000 daily steps to raise daily energy expenditure without fatigue.',
    ],
    eat: [
      'Moderate 300–450 kcal daily energy deficit.',
      '1.6–2.2 g protein per kg bodyweight (eggs, chicken, paneer, soya chunks, curd).',
      'High-fiber vegetables and whole grains for satiety.',
    ],
    avoid: [
      'Do NOT perform 500 daily sit-ups expecting belly spot-reduction.',
      'Do NOT crash diet below healthy caloric needs—this causes muscle loss and rebound.',
      'Do NOT rely on fat-burner pills, detox teas, or waist trainers.',
    ],
    recover: [
      '7.5–9 hours sleep nightly to keep hunger hormones (ghrelin/leptin) and cortisol balanced.',
      'Avoid taxing lower-back spinal flexion when lumbar erectors are fatigued.',
    ],
    expect:
      'Abdominal visibility depends on starting body composition, adherence, and genetics. Focus on waist measurements, strength stability, and steady energy rather than fixed calendar promises.',
    keyExerciseIds: ['cable-crunch', 'hanging-leg-raise', 'russian-twist', 'forearm-plank'],
  },
  {
    id: 'bigger-chest',
    title: 'Bigger Chest',
    tagline: 'Clavicular & sternal pectoral development through full stretch',
    targetMuscles: ['upper_chest', 'chest', 'lower_chest'],
    train: [
      '10–16 hard sets per week split across 2 chest sessions (48–72h apart).',
      'Combine flat compound pressing, 30° incline pressing, and a stretched fly variation.',
      'Pause cleanly near chest level and control the 2-second lowering phase.',
    ],
    eat: [
      'Maintenance calories or slight surplus (+200–300 kcal/day).',
      '1.6–2.2 g/kg daily protein plus carbs before sessions for pressing output.',
    ],
    avoid: [
      'Do NOT bounce the barbell off your sternum.',
      'Do NOT flare elbows 90° outward; tuck ~45° to protect shoulder capsules.',
      'Do NOT train heavy chest on consecutive days.',
    ],
    recover: [
      '48–72 hours between heavy pressing sessions.',
      'Warm up scapular retraction and rotator cuffs before benching.',
    ],
    expect:
      'Pressing strength typically improves within early weeks of consistent practice, while visible muscle thickness builds gradually over months of progressive overload.',
    keyExerciseIds: ['barbell-bench-press', 'incline-dumbbell-press', 'cable-chest-fly', 'push-up'],
  },
  {
    id: 'stronger-arms',
    title: 'Stronger Arms',
    tagline: 'Balanced biceps brachii, brachialis, triceps & forearm strength',
    targetMuscles: ['biceps', 'triceps', 'forearms'],
    train: [
      'Remember triceps make up ~60% of upper arm mass—include overhead extensions and pushdowns.',
      'Hit biceps across supinated curls and neutral hammer curls for brachialis thickness.',
      'Train arms 2–3×/week in the 8–15 rep range with strict elbow anchoring.',
    ],
    eat: [
      'Steady daily protein (1.6–2.0 g/kg) split evenly across 3–4 meals.',
      'Sufficient hydration (3–3.5L) for joint lubrication and muscle pump.',
    ],
    avoid: [
      'Do NOT swing your lower back to cheat curls upward.',
      'Do NOT lock elbows aggressively under heavy skull crusher loads.',
    ],
    recover: [
      'Note that rows, pull-ups, and bench presses already tax arms—monitor elbow tendon soreness.',
      'Allow 48 hours between dedicated arm days.',
    ],
    expect:
      'Consistent arm isolation added onto compound push/pull work yields steady rep and weight progression across months without overtraining.',
    keyExerciseIds: ['dumbbell-bicep-curl', 'dumbbell-hammer-curl', 'cable-tricep-pushdown', 'dumbbell-skull-crusher'],
  },
  {
    id: 'wider-shoulders',
    title: 'Wider Shoulders',
    tagline: 'Anterior, lateral & posterior deltoid symmetry',
    targetMuscles: ['side_deltoids', 'front_deltoids', 'rear_deltoids'],
    train: [
      'Prioritize lateral raises (12–20 reps) and rear delt flyes since front delts get heavy work from chest pressing.',
      'Keep scapulae depressed on lateral raises so upper traps do not take over.',
      'Include one controlled vertical press pattern weekly.',
    ],
    eat: [
      'Clean muscle-building nutrition with adequate micronutrients and protein (1.6–2.0 g/kg).',
    ],
    avoid: [
      'Do NOT use oversized dumbbells that force torso swinging.',
      'Do NOT skip rear delts—forward-rounded shoulders increase impingement risk.',
    ],
    recover: [
      'Stop any overhead movement immediately if sharp anterior shoulder pinching occurs.',
      'Rotate palms slightly downward only within pain-free range.',
    ],
    expect:
      'Lateral and rear delts respond well to disciplined, high-frequency moderate loads over consistent training blocks.',
    keyExerciseIds: ['overhead-dumbbell-press', 'dumbbell-lateral-raise', 'rear-delt-cable-fly', 'pike-shoulder-pushup'],
  },
  {
    id: 'stronger-legs',
    title: 'Stronger Legs',
    tagline: 'Quad, hamstring, glute & calf strength foundation',
    targetMuscles: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
    train: [
      'Train legs 2×/week: pair a knee-dominant pattern (squat/leg press) with a hip-hinge pattern (RDL/hip thrust).',
      'Use full, controlled depth and track weight progression session by session.',
      'Finish with paused standing calf raises (stretch 2s at bottom).',
    ],
    eat: [
      'Prioritize complex carbs (rice, chapati, oats, bananas) 60–90 min pre-session.',
      'Hit 1.6–2.2 g/kg protein + electrolytes/water.',
    ],
    avoid: [
      'Do NOT overload partial quarter-squats.',
      'Do NOT let knees collapse inward (valgus) out of the bottom.',
    ],
    recover: [
      'Heavy lower-body days place high systemic CNS demand—protect 7.5–9 hours sleep and 72h recovery.',
    ],
    expect:
      'Lower-body strength advances rapidly as coordination improves; track squat/RDL numbers and balance left-to-right symmetry.',
    keyExerciseIds: ['barbell-back-squat', 'romanian-deadlift', 'leg-press', 'standing-calf-raise'],
  },
  {
    id: 'muscle-gain',
    title: 'Muscle Gain',
    tagline: 'Whole-body hypertrophy via progressive overload & lean surplus',
    targetMuscles: ['chest', 'lats', 'quadriceps', 'side_deltoids'],
    train: [
      'Accumulate 10–18 hard sets per major muscle per week (1–3 reps shy of failure).',
      'Choose 3–5 compound lifts first each session, then 1–2 targeted isolations.',
      'Log every set, weight, and rep to systematically beat prior marks.',
    ],
    eat: [
      'Lean surplus of +200–350 kcal above maintenance.',
      '1.6–2.2 g/kg protein (paneer, eggs, chicken, soya chunks, fish, dal + rice).',
    ],
    avoid: [
      'Do NOT "dirty bulk" with excessive fried sugar calories—excess fat does not speed muscle growth.',
      'Do NOT hop programs every two weeks.',
    ],
    recover: [
      'Schedule 2–3 rest days per week; muscle tissue synthesizes while sleeping.',
    ],
    expect:
      'Track gym logbook strength and bodyweight trend gently upward alongside steady waist stability.',
    keyExerciseIds: ['barbell-bench-press', 'lat-pulldown', 'barbell-back-squat', 'overhead-dumbbell-press'],
  },
  {
    id: 'fat-loss',
    title: 'Fat Loss',
    tagline: 'Lean tissue preservation with sustainable energy deficit',
    targetMuscles: ['quadriceps', 'lats', 'chest', 'abs'],
    train: [
      'Lift weights 3–4×/week to signal your body to keep lean muscle.',
      'Add low-impact cardio / daily walking to widen calorie expenditure without hurting recovery.',
    ],
    eat: [
      'Modest 300–500 kcal daily deficit.',
      'High protein (1.8–2.2 g/kg) and fibrous Indian home staples (moong dal, sambar, curd, veggies).',
    ],
    avoid: [
      'Do NOT eliminate entire macronutrients or skip strength training for endless exhausting cardio.',
      'Do NOT judge progress by single-day water weight swings.',
    ],
    recover: [
      'Prioritize sleep and hydration—fatigue increases cravings for hyper-palatable snacks.',
    ],
    expect:
      'Monitor 7-day rolling bodyweight averages and waist tape rather than daily scale fluctuations.',
    keyExerciseIds: ['kettlebell-swing', 'goblet-squat', 'push-up', 'walking-lunges'],
  },
  {
    id: 'strength',
    title: 'Strength',
    tagline: 'Maximal force output & neuromuscular efficiency',
    targetMuscles: ['quadriceps', 'glutes', 'chest', 'upper_back'],
    train: [
      'Focus main compounds in the 4–8 rep range with crisp bar speed and 90–180s rest.',
      'Brace core intra-abdominally before initiating every squat, bench, row, and hinge.',
    ],
    eat: [
      'Maintenance or slight surplus with generous carbohydrates and 1.6–2.0 g/kg protein.',
    ],
    avoid: [
      'Do NOT grind maximal 1RM attempts every week at the expense of spine safety.',
      'Do NOT rush rest periods on heavy sets.',
    ],
    recover: [
      'Deload intensity every 5–8 weeks when bar speed slows across consecutive sessions.',
    ],
    expect:
      'Strength rises via neural efficiency first, followed by structural tendon and muscle reinforcement over consistent cycles.',
    keyExerciseIds: ['barbell-back-squat', 'barbell-bench-press', 'romanian-deadlift', 'barbell-bent-over-row'],
  },
  {
    id: 'endurance',
    title: 'Endurance',
    tagline: 'Muscular stamina, aerobic recovery & work capacity',
    targetMuscles: ['quadriceps', 'calves', 'abs', 'shoulders'],
    train: [
      'Circuit and higher-rep sets (15–25 reps) with crisp 30–45s rest intervals.',
      'Blend compound calisthenics, kettlebell swings, and tempo lunges.',
    ],
    eat: [
      'Balanced complex carbohydrates around sessions + electrolytes and hydration (3–4L).',
      '1.4–1.8 g/kg protein to support mitochondrial & muscular repair.',
    ],
    avoid: [
      'Do NOT let posture collapse into rounded-back exhaustion late in circuits.',
      'Do NOT skip electrolyte hydration after heavy sweating.',
    ],
    recover: [
      'Include active recovery walks and mobility between intense circuit days.',
    ],
    expect:
      'Notice faster heart-rate recovery between sets and higher total clean work volume over time.',
    keyExerciseIds: ['kettlebell-swing', 'walking-lunges', 'push-up', 'forearm-plank'],
  },
];

export const FITNESS_MYTHS = [
  {
    question: 'Does sweating more mean I am burning more fat?',
    verdict: 'Myth',
    explanation: 'Sweat is your body cooling itself down via water and electrolyte loss—not fat oxidation. You lose water weight temporarily, which returns once you rehydrate. Fat loss comes from sustained caloric deficit.',
  },
  {
    question: 'Do I need protein powder or supplements to build muscle?',
    verdict: 'Not Required',
    explanation: 'Supplements are simply convenient food. Whole foods like paneer, eggs, chicken, fish, dal, curd, milk, and soya chunks provide identical amino acids. Creatine monohydrate is optional and evidence-backed, never mandatory.',
  },
  {
    question: 'Can I lose belly fat by doing crunches every day?',
    verdict: 'Myth (Spot Reduction Impossible)',
    explanation: 'Crunches strengthen and thicken abdominal muscles underneath fat, but your body mobilizes stored fat systemically based on total energy deficit and genetics—not from the muscle you are contracting.',
  },
  {
    question: 'Is training 7 days a week better for faster results?',
    verdict: 'Counterproductive',
    explanation: 'Muscle tissue repairs and grows during rest and sleep, not while lifting. Training without rest days impairs recovery, elevates injury risk, and stalls strength progression. 3–6 structured days is optimal.',
  },
  {
    question: 'Does lifting weights stunt height growth in teenagers?',
    verdict: 'Myth (When Supervised)',
    explanation: 'Pediatric sports medicine consensus (ACSM/NSCA) confirms properly supervised resistance training with good form does NOT damage growth plates or stunt height; it improves bone density and coordination.',
  },
];
