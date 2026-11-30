import type { ConnectorElement, FrameElement, MindNode, NoteElement, ShapeElement, StickerElement, SurfaceElement, TextElement } from '@weave/model/types';
import { uid } from '@weave/core/id';
import { newBlock, newNote } from '@weave/store/store';

/**
 * Ready-made boards (templates) and stickers. Templates build their elements around (0, 0); the
 * canvas moves them to where they're placed.
 */

export interface Template {
  id: string;
  name: string;
  category: 'Planning' | 'Diagrams' | 'Brainstorming' | 'Strategy';
  keywords: string;
  build: () => SurfaceElement[];
}

const shape = (
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  kind: ShapeElement['shape'] = 'rounded',
  tone = 'blue',
  extra: Partial<ShapeElement> = {},
): ShapeElement => ({
  id: uid(),
  type: 'shape',
  shape: kind,
  x,
  y,
  w,
  h,
  fill: `var(--f-${tone})`,
  stroke: `var(--c-${tone})`,
  strokeWidth: 2,
  text,
  textColor: 'var(--c-ink)',
  fontSize: 16,
  ...extra,
});
const frame = (x: number, y: number, w: number, h: number, title: string, background = 'var(--frame-bg)'): FrameElement => ({
  id: uid(),
  type: 'frame',
  x,
  y,
  w,
  h,
  title,
  background,
});
const text = (x: number, y: number, t: string, size = 32, weight = 700): TextElement => ({
  id: uid(),
  type: 'text',
  x,
  y,
  w: t.length * size * 0.55,
  h: size * 1.3,
  text: t,
  color: 'var(--c-ink)',
  fontSize: size,
  weight,
});
const sticky = (x: number, y: number, t: string, bg = 'var(--note-yellow)'): NoteElement =>
  newNote([newBlock('paragraph', t)], { x, y, w: 200, h: 120, inPage: false, background: bg, shadow: 'sticker' } as Partial<NoteElement>);
const arrow = (a: SurfaceElement, b: SurfaceElement, label?: string): ConnectorElement => ({
  id: uid(),
  type: 'connector',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  source: { id: a.id, x: 0, y: 0 },
  target: { id: b.id, x: 0, y: 0 },
  stroke: 'var(--c-ink)',
  strokeWidth: 2,
  curved: false,
  arrow: true,
  mode: 'elbow',
  endStyle: 'arrow',
  ...(label ? { label } : {}),
});
const mind = (text: string, kids: string[]): MindNode => ({ id: uid(), text, children: kids.map((k) => ({ id: uid(), text: k, children: [] })) });

export const TEMPLATES: Template[] = [
  {
    id: 'flowchart',
    name: 'Flowchart',
    category: 'Diagrams',
    keywords: 'process steps decision diagram',
    build: () => {
      const start = shape(0, 0, 160, 64, 'Start', 'ellipse', 'green');
      const step = shape(0, 140, 180, 80, 'Do something', 'rounded', 'blue');
      const ask = shape(-10, 300, 200, 120, 'Did it work?', 'diamond', 'yellow');
      const yes = shape(0, 500, 180, 64, 'Done', 'ellipse', 'green');
      const no = shape(300, 320, 180, 80, 'Fix it', 'rounded', 'red');
      return [start, step, ask, yes, no, arrow(start, step), arrow(step, ask), arrow(ask, yes, 'Yes'), arrow(ask, no, 'No'), arrow(no, step)];
    },
  },
  {
    id: 'kanban',
    name: 'Kanban board',
    category: 'Planning',
    keywords: 'board columns todo doing done tasks',
    build: () => {
      const cols = ['To do', 'Doing', 'Done'];
      return cols.flatMap((c, i) => {
        const f = frame(i * 280, 0, 250, 520, c);
        return [
          f,
          sticky(
            i * 280 + 25,
            50,
            i === 0 ? 'A task' : i === 1 ? 'In progress' : 'Finished',
            ['var(--note-yellow)', 'var(--note-blue)', 'var(--note-green)'][i],
          ),
        ];
      });
    },
  },
  {
    id: 'swot',
    name: 'SWOT analysis',
    category: 'Strategy',
    keywords: 'strengths weaknesses opportunities threats',
    build: () => [
      text(0, -70, 'SWOT analysis'),
      shape(0, 0, 300, 220, 'Strengths', 'rect', 'green'),
      shape(320, 0, 300, 220, 'Weaknesses', 'rect', 'red'),
      shape(0, 240, 300, 220, 'Opportunities', 'rect', 'blue'),
      shape(320, 240, 300, 220, 'Threats', 'rect', 'orange'),
    ],
  },
  {
    id: 'retro',
    name: 'Retrospective',
    category: 'Planning',
    keywords: 'retro went well improve actions team',
    build: () =>
      ['Went well', 'To improve', 'Actions'].flatMap((c, i) => [
        frame(i * 300, 0, 270, 460, c, ['var(--f-green)', 'var(--f-orange)', 'var(--f-blue)'][i]),
        sticky(i * 300 + 35, 60, 'Add a note'),
      ]),
  },
  {
    id: 'brainstorm',
    name: 'Brainstorm',
    category: 'Brainstorming',
    keywords: 'ideas sticky notes cluster',
    build: () => {
      const centre = shape(0, 0, 220, 120, 'Big question?', 'ellipse', 'purple', { fontSize: 20, weight: 600 });
      const around = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return sticky(
          110 + Math.cos(a) * 340 - 100,
          60 + Math.sin(a) * 240 - 60,
          `Idea ${i + 1}`,
          ['var(--note-yellow)', 'var(--note-pink)', 'var(--note-blue)', 'var(--note-green)', 'var(--note-purple)', 'var(--note-yellow)'][i],
        );
      });
      return [centre, ...around];
    },
  },
  {
    id: 'mindmap',
    name: 'Mind map',
    category: 'Brainstorming',
    keywords: 'mindmap topics branches',
    build: () => [
      { id: uid(), type: 'mindmap', x: 0, y: 0, w: 1, h: 1, style: 1, layout: 'balance', root: mind('Project', ['Goals', 'People', 'Timeline', 'Risks']) },
    ],
  },
  {
    id: 'week',
    name: 'Weekly planner',
    category: 'Planning',
    keywords: 'week days schedule calendar',
    build: () => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => frame(i * 230, 0, 210, 420, d)),
  },
  {
    id: 'journey',
    name: 'User journey',
    category: 'Strategy',
    keywords: 'customer journey stages experience map',
    build: () => {
      const stages = ['Discover', 'Try', 'Buy', 'Use', 'Recommend'].map((s, i) =>
        shape(i * 220, 0, 180, 70, s, 'rounded', ['blue', 'teal', 'green', 'orange', 'purple'][i]),
      );
      const links = stages.slice(1).map((s, i) => ({ ...arrow(stages[i], s), mode: 'straight' as const }));
      return [
        ...stages,
        ...links,
        ...stages.map((s, i) => sticky(s.x - 10, 120, ['What do they need?', 'What helps?', 'What stops them?', 'What delights?', 'Why share?'][i])),
      ];
    },
  },
];

/* ---------- stickers ---------- */

export interface StickerDef {
  id: string;
  name: string;
  /** drawn in a 100×100 box */
  draw: () => React.ReactNode;
}

const star = (cx: number, cy: number, r: number, inner: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? inner : r;
    return `${cx + Math.cos(a) * rr},${cy + Math.sin(a) * rr}`;
  }).join(' ');

export const STICKERS: StickerDef[] = [
  { id: 'star', name: 'Star', draw: () => <polygon points={star(50, 52, 46, 20)} fill="#f8c537" stroke="#c98d0c" strokeWidth="3" strokeLinejoin="round" /> },
  {
    id: 'heart',
    name: 'Heart',
    draw: () => (
      <path
        d="M50 88 C20 66 6 50 6 32 C6 18 17 8 30 8 C39 8 46 13 50 20 C54 13 61 8 70 8 C83 8 94 18 94 32 C94 50 80 66 50 88 Z"
        fill="#f0567a"
        stroke="#b8264d"
        strokeWidth="3"
      />
    ),
  },
  {
    id: 'check',
    name: 'Done',
    draw: () => (
      <>
        <circle cx="50" cy="50" r="44" fill="#2fb26b" stroke="#1c7d48" strokeWidth="3" />
        <path d="M28 52 L44 68 L74 36" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  {
    id: 'cross',
    name: 'No',
    draw: () => (
      <>
        <circle cx="50" cy="50" r="44" fill="#ea4b48" stroke="#a82725" strokeWidth="3" />
        <path d="M33 33 L67 67 M67 33 L33 67" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'question',
    name: 'Question',
    draw: () => (
      <>
        <circle cx="50" cy="50" r="44" fill="#4c86f0" stroke="#2457b8" strokeWidth="3" />
        <path d="M37 38 C37 28 44 22 51 22 C60 22 66 28 66 36 C66 46 52 47 52 58" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
        <circle cx="52" cy="75" r="6" fill="#fff" />
      </>
    ),
  },
  {
    id: 'alert',
    name: 'Important',
    draw: () => (
      <>
        <path d="M50 8 L94 86 H6 Z" fill="#f8a531" stroke="#b86d09" strokeWidth="3" strokeLinejoin="round" />
        <path d="M50 36 V60" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
        <circle cx="50" cy="74" r="5.5" fill="#fff" />
      </>
    ),
  },
  {
    id: 'idea',
    name: 'Idea',
    draw: () => (
      <>
        <path
          d="M50 8 C30 8 18 23 18 40 C18 53 26 60 32 67 C35 71 36 74 36 78 H64 C64 74 65 71 68 67 C74 60 82 53 82 40 C82 23 70 8 50 8 Z"
          fill="#ffd84d"
          stroke="#c99a00"
          strokeWidth="3"
        />
        <rect x="37" y="80" width="26" height="12" rx="4" fill="#8a8f99" />
      </>
    ),
  },
  {
    id: 'pin',
    name: 'Pin',
    draw: () => (
      <>
        <path d="M50 94 C50 94 18 60 18 38 C18 20 32 6 50 6 C68 6 82 20 82 38 C82 60 50 94 50 94 Z" fill="#ea4b48" stroke="#a82725" strokeWidth="3" />
        <circle cx="50" cy="38" r="13" fill="#fff" />
      </>
    ),
  },
  {
    id: 'flag',
    name: 'Flag',
    draw: () => (
      <>
        <path d="M22 8 V94" stroke="#5d6472" strokeWidth="6" strokeLinecap="round" />
        <path d="M25 12 H82 L70 32 L82 52 H25 Z" fill="#2fb26b" stroke="#1c7d48" strokeWidth="3" strokeLinejoin="round" />
      </>
    ),
  },
  {
    id: 'thumbs',
    name: 'Thumbs up',
    draw: () => (
      <path
        d="M14 46 H30 V90 H14 Z M34 88 V46 L52 12 C60 12 64 18 62 28 L58 42 H82 C89 42 94 49 92 56 L84 82 C82 87 78 90 72 90 H40 C37 90 34 89 34 88 Z"
        fill="#f8c537"
        stroke="#c98d0c"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    ),
  },
  {
    id: 'arrow',
    name: 'Arrow',
    draw: () => <path d="M8 40 H58 V18 L94 50 L58 82 V60 H8 Z" fill="#7b55d6" stroke="#4f2fa3" strokeWidth="3" strokeLinejoin="round" />,
  },
  {
    id: 'smile',
    name: 'Smile',
    draw: () => (
      <>
        <circle cx="50" cy="50" r="44" fill="#ffd84d" stroke="#c99a00" strokeWidth="3" />
        <circle cx="36" cy="40" r="6" fill="#4a3b00" />
        <circle cx="64" cy="40" r="6" fill="#4a3b00" />
        <path d="M30 60 C38 74 62 74 70 60" fill="none" stroke="#4a3b00" strokeWidth="6" strokeLinecap="round" />
      </>
    ),
  },
];

/** Emoji stickers (drawn by the system's emoji font). */
export const EMOJI_STICKERS = ['👍', '🎉', '🔥', '🚀', '💡', '❤️', '⭐', '✅', '❌', '⚠️', '📌', '🎯', '🤔', '😀', '👀', '💬'];

export const stickerDef = (id: string) => STICKERS.find((s) => s.id === id);

export function newSticker(sticker: string, cx: number, cy: number): StickerElement {
  return { id: uid(), type: 'sticker', sticker, x: cx - 48, y: cy - 48, w: 96, h: 96 };
}
