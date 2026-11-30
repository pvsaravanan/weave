/**
 * Sticker sets (original drawings, each in a 100×100 box). Arrows are hand-drawn strokes;
 * doodles are bold outlines over an offset colour; paper stickers are flat shapes with a white
 * cut edge (added when drawn, see .sticker-paper).
 */

export interface StickerDef {
  id: string;
  name: string;
  draw: () => React.ReactNode;
}
export interface StickerSet {
  id: 'arrows' | 'doodles' | 'paper';
  name: string;
  items: StickerDef[];
}

/* ---------- arrows: a pencil line ---------- */

const pen = { fill: 'none', stroke: '#a3a8b0', strokeWidth: 3.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
/**
 * A pencil line: the stroke, then a fainter pass a hair off it, the way a pencil goes over a
 * line twice.
 */
const pencil = (art: React.ReactNode) => (
  <>
    <g {...pen}>{art}</g>
    <g {...pen} strokeWidth={1.8} opacity={0.5} transform="translate(1.1 0.8)">
      {art}
    </g>
  </>
);
const arrow = (id: string, name: string, d: string, extra?: React.ReactNode): StickerDef => ({
  id: `arrow-${id}`,
  name,
  draw: () =>
    pencil(
      <>
        <path d={d} />
        {extra}
      </>,
    ),
});

const ARROWS: StickerDef[] = [
  arrow('curve', 'Curved arrow', 'M18 80 C30 55 50 40 76 28 M60 24 L80 22 L74 42 Z'),
  arrow('swoop', 'Swoop', 'M16 78 C40 72 58 50 74 24 M62 30 L74 22 L84 36'),
  arrow('block', 'Block arrow', 'M30 82 L22 70 L54 40 L44 32 L80 18 L72 54 L64 46 L34 80 Z'),
  arrow('zigzag', 'Zigzag', 'M14 80 L30 56 L42 72 L74 26 M62 26 L76 22 L76 38'),
  arrow('double', 'Double line', 'M18 82 L72 28 M30 84 L78 36 M62 22 L82 18 L80 40'),
  arrow('bend', 'Bent arrow', 'M20 82 L22 66 C40 64 54 54 62 36 L52 34 L76 16 L80 46 L70 40 C62 62 44 78 20 82 Z'),
  arrow('cross', 'Crossed', 'M16 84 L74 26 M42 24 L80 22 L78 60 Z'),
  arrow('loop', 'Loop', 'M10 70 C24 84 44 74 40 60 C36 48 20 54 26 66 C34 82 66 76 76 30 M64 36 L76 26 L84 40'),
  arrow('plane', 'Paper plane', 'M84 16 L18 46 L44 52 L52 80 Z M44 52 L84 16'),
  arrow('check', 'Check arrow', 'M12 58 L30 78 L68 46 L70 58 L86 30 L54 32 L64 40 L32 64 L22 52 Z'),
  arrow(
    'spring',
    'Spring',
    'M14 82 C10 66 28 60 30 72 C32 84 16 82 22 66 C28 50 46 52 44 66 C42 80 30 74 36 58 C42 44 58 46 56 60 C54 72 46 64 52 50 C58 38 70 40 80 22 M72 26 L82 20 L82 32',
  ),
  arrow('rays', 'Rays', 'M16 86 L72 26 M24 86 L76 30 M68 20 L84 18 L84 34 M58 18 L84 16 L86 40'),
  arrow('fat', 'Fat arrow', 'M28 84 C22 60 34 44 50 40 L46 30 L76 34 L60 60 L56 50 C44 54 38 66 44 84 Z'),
  arrow('wedge', 'Wedge', 'M20 66 L70 28 L74 82', <path d="M70 28 L72 82" strokeWidth={8} />),
  arrow('dashed', 'Dashed', 'M14 80 C34 76 52 62 70 34 M58 38 L72 26 L80 42', undefined),
];
// the dashed one is drawn dashed
const dashed = ARROWS[ARROWS.length - 1];
dashed.draw = () =>
  pencil(
    <>
      <path d="M14 80 C34 76 52 62 70 34" strokeDasharray="9 9" />
      <path d="M58 38 L72 26 L80 42" />
    </>,
  );

/* ---------- doodles: a bold outline over an offset colour ---------- */

const ink = { fill: 'none', stroke: '#141414', strokeWidth: 6.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
/** The colour sits a little down and right of the outline, like a quick marker fill. */
const doodle = (id: string, name: string, color: string, fill: string, outline: React.ReactNode): StickerDef => ({
  id: `doodle-${id}`,
  name,
  draw: () => (
    <>
      {/* the colour a little off and a little larger than the outline, like a quick marker fill */}
      <g transform="translate(6 6) translate(50 50) scale(1.03) translate(-50 -50)">
        <path d={fill} fill={color} />
      </g>
      <g {...ink}>{outline}</g>
    </>
  ),
});

const DOODLES: StickerDef[] = [
  doodle(
    'eye',
    'All-seeing',
    '#c9ccd2',
    'M50 14 L88 84 H12 Z',
    <>
      <path d="M50 14 L88 84 H12 Z" />
      <path d="M30 62 Q50 44 70 62 Q50 78 30 62 Z" strokeWidth={4} />
      <circle cx="50" cy="62" r="5" fill="#111" />
    </>,
  ),
  doodle(
    'sparkle',
    'Sparkle',
    '#9db6ff',
    'M44 22 Q48 50 76 54 Q48 58 44 86 Q40 58 12 54 Q40 50 44 22 Z',
    <>
      <path d="M44 22 Q48 50 76 54 Q48 58 44 86 Q40 58 12 54 Q40 50 44 22 Z" />
      <path d="M78 10 Q79 20 88 22 Q79 24 78 34 Q77 24 68 22 Q77 20 78 10 Z" strokeWidth={4} />
    </>,
  ),
  doodle(
    'cat',
    'Cat',
    '#ffe07a',
    'M20 50 Q18 30 28 22 L36 34 Q50 30 64 34 L72 22 Q82 30 80 50 Q80 76 50 78 Q20 76 20 50 Z',
    <>
      <path d="M20 50 Q18 30 28 22 L36 34 Q50 30 64 34 L72 22 Q82 30 80 50 Q80 76 50 78 Q20 76 20 50 Z" />
      <path d="M38 50 v4 M62 50 v4 M42 62 q4 4 8 0 q4 4 8 0 M8 56 H26 M10 66 L26 62 M74 56 H92 M74 62 L90 66" strokeWidth={4} />
    </>,
  ),
  doodle(
    'cross',
    'Nope',
    '#f15b54',
    'M22 24 L50 46 L76 16 L86 28 L60 54 L84 80 L72 90 L48 64 L24 88 L14 76 L38 52 L12 32 Z',
    <path d="M22 24 L50 46 L76 16 L86 28 L60 54 L84 80 L72 90 L48 64 L24 88 L14 76 L38 52 L12 32 Z" />,
  ),
  doodle(
    'eyes',
    'Looking',
    '#c9ccd2',
    'M22 50 a14 20 0 1 0 28 0 a14 20 0 1 0 -28 0 M54 50 a14 20 0 1 0 28 0 a14 20 0 1 0 -28 0',
    <>
      <ellipse cx="36" cy="50" rx="14" ry="20" />
      <ellipse cx="66" cy="50" rx="14" ry="20" />
      <circle cx="40" cy="52" r="5" fill="#111" />
      <circle cx="70" cy="52" r="5" fill="#111" />
    </>,
  ),
  doodle(
    'fire',
    'On fire',
    '#f7b27a',
    'M50 12 Q56 30 66 22 Q84 44 78 64 Q72 86 50 86 Q26 86 22 64 Q18 44 34 32 Q36 44 42 40 Q40 24 50 12 Z',
    <>
      <path d="M50 12 Q56 30 66 22 Q84 44 78 64 Q72 86 50 86 Q26 86 22 64 Q18 44 34 32 Q36 44 42 40 Q40 24 50 12 Z" />
      <path d="M38 76 Q38 62 50 56 Q62 62 62 76" strokeWidth={4} />
    </>,
  ),
  doodle(
    'info',
    'Info',
    '#93abff',
    'M50 12 a38 38 0 1 0 0.1 0 Z',
    <>
      <circle cx="50" cy="50" r="38" />
      <path d="M50 44 V70" strokeWidth={9} />
      <circle cx="50" cy="31" r="3" fill="#111" strokeWidth={5} />
    </>,
  ),
  doodle('crown', 'Crown', '#ffe07a', 'M14 40 L32 58 L50 24 L68 58 L86 40 L80 78 H20 Z', <path d="M14 40 L32 58 L50 24 L68 58 L86 40 L80 78 H20 Z" />),
  doodle(
    'love',
    'In love',
    '#f8d79a',
    'M50 12 a38 38 0 1 0 0.1 0 Z',
    <>
      <circle cx="50" cy="50" r="38" />
      <path d="M34 42 l-4 -4 a3 3 0 0 1 4 -4 a3 3 0 0 1 4 4 Z M66 42 l-4 -4 a3 3 0 0 1 4 -4 a3 3 0 0 1 4 4 Z" strokeWidth={4} />
      <path d="M30 58 Q50 80 70 58" />
    </>,
  ),
  doodle(
    'heart',
    'Heart',
    '#f4a6a6',
    'M50 84 C22 66 12 50 14 34 C16 20 34 14 50 30 C66 14 84 20 86 34 C88 50 78 66 50 84 Z',
    <path d="M50 84 C22 66 12 50 14 34 C16 20 34 14 50 30 C66 14 84 20 86 34 C88 50 78 66 50 84 Z" />,
  ),
  doodle(
    'alert',
    'Heads up',
    '#ffe07a',
    'M50 14 C62 14 88 66 84 76 C80 86 20 86 16 76 C12 66 38 14 50 14 Z',
    <>
      <path d="M50 14 C62 14 88 66 84 76 C80 86 20 86 16 76 C12 66 38 14 50 14 Z" />
      <path d="M50 38 V58" strokeWidth={8} />
      <circle cx="50" cy="70" r="2.5" fill="#111" strokeWidth={5} />
    </>,
  ),
  doodle(
    'pin',
    'Pin',
    '#f4a6a6',
    'M58 18 L82 42 L70 46 L56 60 L54 70 L30 46 L40 44 L54 30 Z',
    <>
      <path d="M58 18 L82 42 L70 46 L56 60 L54 70 L30 46 L40 44 L54 30 Z" />
      <path d="M42 58 L18 86" />
    </>,
  ),
  doodle(
    'question',
    'Question',
    '#ffe07a',
    'M32 34 C32 18 46 12 56 14 C70 16 76 30 68 42 C62 50 52 52 52 64 H42 C42 48 56 44 58 36 C60 28 50 24 46 30 Z',
    <>
      <path d="M32 34 C32 18 46 12 56 14 C70 16 76 30 68 42 C62 50 52 52 52 64 H42 C42 48 56 44 58 36 C60 28 50 24 46 30 Z" />
      <circle cx="47" cy="80" r="5" fill="#111" />
    </>,
  ),
  doodle(
    'phew',
    'Phew',
    '#f8d79a',
    'M50 12 a38 38 0 1 0 0.1 0 Z',
    <>
      <circle cx="50" cy="50" r="38" />
      <path d="M28 44 q6 -6 12 0 M56 44 q6 -6 12 0 M36 66 q10 6 20 0" strokeWidth={4} />
      <path d="M78 22 C70 34 70 44 78 46 C86 44 86 34 78 22 Z" fill="#7ab8ff" strokeWidth={4} />
    </>,
  ),
  doodle(
    'stop',
    'Stop',
    '#f15b54',
    'M34 12 H66 L88 34 V66 L66 88 H34 L12 66 V34 Z',
    <>
      <path d="M34 12 H66 L88 34 V66 L66 88 H34 L12 66 V34 Z" />
      <path d="M50 30 V56" strokeWidth={9} />
      <circle cx="50" cy="70" r="3" fill="#111" strokeWidth={5} />
    </>,
  ),
];

/* ---------- paper: flat cut-outs ---------- */

const paper = (id: string, name: string, art: React.ReactNode): StickerDef => ({ id: `paper-${id}`, name, draw: () => <g className="sticker-paper">{art}</g> });

const PAPER: StickerDef[] = [
  paper(
    'plus-one',
    '+1',
    <>
      <path d="M22 44 h12 v-12 h8 v12 h12 v8 h-12 v12 h-8 v-12 h-12 Z" fill="#d9344f" />
      <path d="M14 70 h6 v-6 h5 v6 h6 v5 h-6 v6 h-5 v-6 h-6 Z" fill="#d9344f" />
      <path d="M62 24 L74 18 H82 V82 H70 V34 L62 38 Z" fill="#d9344f" />
    </>,
  ),
  paper(
    'huh',
    'Huh?',
    <g fill="#f5cf4a">
      <path d="M38 34 C38 22 48 16 56 16 C68 16 74 26 70 36 C66 44 58 46 58 56 H48 C48 44 58 40 60 34 C62 28 54 24 50 30 Z" />
      <rect x="47" y="62" width="11" height="11" rx="2" />
      <path d="M14 56 C14 48 20 44 26 44 C34 44 38 52 34 58 C32 62 28 64 28 70 H22 C22 62 28 60 28 56 C28 52 22 52 20 56 Z" />
      <path d="M72 50 C72 42 78 38 84 38 C92 38 96 46 92 52 C90 56 86 58 86 64 H80 C80 56 86 54 86 50 C86 46 80 46 78 50 Z" />
    </g>,
  ),
  paper(
    'wand',
    'Magic',
    <>
      <path d="M30 84 L66 34 L74 40 L38 90 Z" fill="#22262b" />
      <path d="M66 34 L74 40 L80 32 L72 26 Z" fill="#f1f2f4" />
      <path d="M80 10 l3 9 9 3 -9 3 -3 9 -3 -9 -9 -3 9 -3 Z" fill="#4aa3ff" />
      <path d="M26 24 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" fill="#f7a43a" />
      <path d="M78 52 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" fill="#8e44d8" />
    </>,
  ),
  paper('swoosh', 'Swoosh', <path d="M10 40 C34 58 58 60 72 50 L68 40 L92 54 L70 72 L72 62 C54 72 28 70 6 52 Z" fill="#f1a8ea" />),
  paper(
    'wow',
    'Wow!',
    <g fill="#e2524c">
      <path d="M44 14 H58 L54 62 H48 Z" />
      <rect x="45" y="68" width="12" height="12" rx="2" transform="rotate(45 51 74)" />
      <path d="M18 30 L28 26 L36 58 L32 60 Z" />
      <path d="M72 26 L82 30 L70 60 L66 58 Z" />
    </g>,
  ),
  paper(
    'screen',
    'Oops screen',
    <>
      <rect x="8" y="22" width="84" height="56" rx="3" fill="#2f5cf0" />
      <text x="18" y="48" fontSize="18" fontWeight="700" fill="#fff" fontFamily="var(--font-sans)">
        :(
      </text>
      <path d="M18 60 H70 M18 68 H52" stroke="#9db6ff" strokeWidth="3" strokeLinecap="round" />
    </>,
  ),
  paper(
    'burst',
    'Burst',
    <path
      d={
        Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const r = i % 2 ? 16 : 40;
          return `${i ? 'L' : 'M'}${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
        }).join(' ') + ' Z'
      }
      fill="#d9344f"
    />,
  ),
  paper(
    'shades',
    'Cool',
    <g fill="#111">
      <path d="M6 42 H94 V48 H90 V56 H86 V60 H62 V56 H58 V50 H44 V56 H40 V60 H16 V56 H12 V48 H6 Z" />
      <path d="M20 48 h4 v4 h-4 Z M28 52 h4 v4 h-4 Z M66 48 h4 v4 h-4 Z M74 52 h4 v4 h-4 Z" fill="#fff" />
    </g>,
  ),
  paper(
    'pixel-heart',
    'Pixel heart',
    <path
      d="M22 30 H38 V36 H44 V42 H56 V36 H62 V30 H78 V36 H84 V54 H78 V60 H72 V66 H66 V72 H60 V78 H40 V72 H34 V66 H28 V60 H22 V54 H16 V36 H22 Z"
      fill="#e2524c"
    />,
  ),
  paper(
    'chart',
    'Growth',
    <>
      <path d="M14 14 V84 H90" fill="none" stroke="#111" strokeWidth="5" strokeLinecap="round" />
      <path d="M84 78 L92 84 L84 90" fill="none" stroke="#111" strokeWidth="4" />
      <rect x="28" y="58" width="9" height="20" fill="#4aa3ff" />
      <rect x="44" y="48" width="9" height="30" fill="#f7a43a" />
      <rect x="60" y="34" width="9" height="44" fill="#4aa3ff" />
      <path d="M30 40 C44 26 58 24 70 22 L66 16 L80 22 L68 30 L68 26 C58 28 44 32 32 44 Z" fill="#3fbf6a" />
    </>,
  ),
  paper(
    'local-first',
    'Local first',
    <>
      <rect x="6" y="32" width="88" height="36" rx="4" fill="#f4f1ff" stroke="#222" strokeWidth="2.5" />
      <text x="50" y="56" textAnchor="middle" fontSize="15" fontWeight="700" fill="#222" fontFamily="var(--font-sans)">
        Local first
      </text>
    </>,
  ),
  paper(
    'medal',
    'Medal',
    <>
      <path d="M30 60 L18 88 L34 82 L42 94 L50 66 Z M70 60 L82 88 L66 82 L58 94 L50 66 Z" fill="#26407a" />
      <circle cx="50" cy="44" r="32" fill="#26407a" />
      <circle cx="50" cy="44" r="25" fill="#f2cf5b" />
    </>,
  ),
  paper(
    'stop',
    'Stop',
    <>
      <path d="M34 10 H66 L90 34 V66 L66 90 H34 L10 66 V34 Z" fill="#e2524c" />
      <path d="M46 26 H54 L52 58 H48 Z" fill="#fff" />
      <circle cx="50" cy="70" r="5" fill="#fff" />
    </>,
  ),
  paper(
    'pin',
    'Pushpin',
    <>
      <path d="M50 52 L26 88" stroke="#f1f2f4" strokeWidth="5" strokeLinecap="round" />
      <path d="M52 14 L84 46 L72 50 L60 62 L58 72 L28 42 L38 40 L50 28 Z" fill="#e2524c" />
    </>,
  ),
  paper('twinkle', 'Twinkle', <path d="M50 8 Q54 44 90 50 Q54 56 50 92 Q46 56 10 50 Q46 44 50 8 Z" fill="#3fbf6a" />),
];

export const STICKER_SETS: StickerSet[] = [
  { id: 'arrows', name: 'Arrows', items: ARROWS },
  { id: 'doodles', name: 'Doodles', items: DOODLES },
  { id: 'paper', name: 'Paper', items: PAPER },
];
