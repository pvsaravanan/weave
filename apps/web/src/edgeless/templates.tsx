import type { ConnectorElement, FrameElement, MindNode, NoteElement, ShapeElement, StickerElement, SurfaceElement, TextElement } from '@weave/model/types';
import { uid } from '@weave/core/id';
import { newBlock, newNote } from '@weave/store/store';
import { STICKER_SETS } from './stickers';
export { STICKER_SETS } from './stickers';

/**
 * Ready-made boards (templates) and stickers. Templates build their elements around (0, 0); the
 * canvas moves them to where they're placed.
 */

/** Template categories, in the panel's order. */
export const TEMPLATE_CATEGORIES = ['Brainstorming', 'Marketing', 'Presentation', 'Project Management'] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface Template {
  id: string;
  name: string;
  category: TemplateCategory;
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

const label = (x: number, y: number, t: string, size: number, color: string, font?: 'hand'): TextElement => ({
  ...text(x, y, t, size, 600),
  color,
  ...(font ? { font } : {}),
});
const box = (x: number, y: number, w: number, h: number, fill: string, extra: Partial<ShapeElement> = {}): ShapeElement => ({
  ...shape(x, y, w, h, '', 'rounded', 'blue'),
  fill,
  stroke: fill,
  ...extra,
});
const curve = (a: SurfaceElement, b: SurfaceElement, stroke: string): ConnectorElement => ({ ...arrow(a, b), mode: 'curve', stroke });

/** A slide deck: four 16:9 frames with simple layouts in one colour. */
function deck(name: string, tone: string, light: string, layouts: ((x: number, y: number) => SurfaceElement[])[]): SurfaceElement[] {
  return layouts.flatMap((lay, i) => {
    const x = (i % 2) * 1000;
    const y = Math.floor(i / 2) * 600;
    return [
      frame(x, y, 960, 540, `${name} ${i + 1}`, tone),
      ...lay(x, y).map((e) => (e.type === 'shape' && e.fill === 'light' ? { ...e, fill: light, stroke: light } : e)),
    ];
  });
}

export const TEMPLATES: Template[] = [
  /* ---------- brainstorming ---------- */
  {
    id: '5w2h',
    name: '5W2H',
    category: 'Brainstorming',
    keywords: 'who what where when why how how much questions',
    build: () =>
      ['Who', 'What', 'Where', 'When', 'Why', 'How', 'How much'].flatMap((q, i) => {
        const tone = ['pink', 'purple', 'orange', 'green', 'yellow', 'red', 'blue'][i];
        return [label(0, i * 90 + 18, q, 30, `var(--c-${tone})`, 'hand'), box(180, i * 90, 760, 64, `var(--f-${tone})`)];
      }),
  },
  {
    id: 'idea-tree',
    name: 'Idea tree',
    category: 'Brainstorming',
    keywords: 'flow branches ideas causes',
    build: () => {
      const root = box(0, 200, 140, 90, 'var(--c-red)');
      const a = box(260, 40, 120, 80, 'var(--c-green)');
      const b = box(260, 360, 120, 80, 'var(--c-yellow)');
      const a1 = box(480, 40, 100, 70, 'var(--f-green)');
      const b1 = box(480, 240, 100, 70, 'var(--c-pink)');
      const b2 = box(480, 420, 100, 70, 'var(--c-yellow)');
      const c1 = box(680, 180, 90, 60, 'var(--c-pink)');
      const c2 = box(680, 300, 90, 60, 'var(--c-pink)');
      const c3 = box(680, 420, 90, 60, 'var(--c-yellow)');
      return [
        root,
        a,
        b,
        a1,
        b1,
        b2,
        c1,
        c2,
        c3,
        curve(root, a, 'var(--c-red)'),
        curve(root, b, 'var(--c-red)'),
        curve(a, a1, 'var(--c-green)'),
        curve(b, b1, 'var(--c-yellow)'),
        curve(b, b2, 'var(--c-yellow)'),
        curve(b1, c1, 'var(--c-pink)'),
        curve(b1, c2, 'var(--c-pink)'),
        curve(b2, c3, 'var(--c-yellow)'),
      ];
    },
  },
  {
    id: 'decision',
    name: 'Decision map',
    category: 'Brainstorming',
    keywords: 'decision diamond options choices',
    build: () => {
      const start = box(0, 220, 150, 70, 'var(--c-yellow)');
      const d1 = shape(220, 205, 100, 100, '?', 'diamond', 'purple', { fill: 'var(--c-purple)', stroke: 'var(--c-purple)', textColor: '#fff' });
      const o1 = box(400, 110, 150, 70, 'var(--c-yellow)');
      const o2 = box(400, 340, 150, 70, 'var(--c-green)');
      const d2 = shape(620, 95, 100, 100, '?', 'diamond', 'purple', { fill: 'var(--c-purple)', stroke: 'var(--c-purple)', textColor: '#fff' });
      const r1 = box(800, 20, 150, 70, 'var(--c-purple)');
      const r2 = box(800, 190, 150, 70, 'var(--c-purple)');
      return [start, d1, o1, o2, d2, r1, r2, arrow(start, d1), arrow(d1, o1, 'Yes'), arrow(d1, o2, 'No'), arrow(o1, d2), arrow(d2, r1), arrow(d2, r2)];
    },
  },
  {
    id: 'smart',
    name: 'SMART goals',
    category: 'Brainstorming',
    keywords: 'specific measurable achievable relevant time-bound goals objectives',
    build: () =>
      ['S', 'M', 'A', 'R', 'T'].flatMap((l, i) => {
        const tone = ['green', 'pink', 'purple', 'yellow', 'orange'][i];
        const word = ['Specific', 'Measurable', 'Achievable', 'Relevant', 'Time-bound'][i];
        return [
          shape(i * 190, 0, 170, 200, l, 'rect', tone, {
            fill: `var(--f-${tone})`,
            stroke: `var(--c-${tone})`,
            fontSize: 72,
            weight: 800,
            textColor: `var(--c-${tone})`,
          }),
          label(i * 190 + 10, 220, word, 20, 'var(--c-ink)'),
          sticky(i * 190 - 15, 270, 'Your goal'),
        ];
      }),
  },
  {
    id: 'four-box',
    name: 'Four boxes',
    category: 'Brainstorming',
    keywords: 'quadrant grid 2x2 matrix compare',
    build: () =>
      [0, 1, 2, 3].flatMap((i) => {
        const tone = ['purple', 'orange', 'blue', 'green'][i];
        const x = (i % 2) * 460;
        const y = Math.floor(i / 2) * 320;
        return [
          box(x + 30, y, 400, 22, `var(--c-${tone})`, { shape: 'rounded' }),
          shape(x + 30, y + 40, 400, 230, '', 'rounded', tone, { fill: 'transparent', stroke: `var(--c-${tone})`, strokeWidth: 4 }),
          box(x, y + 40, 16, 230, `var(--c-${['blue', 'blue', 'green', 'green'][i]})`),
        ];
      }),
  },
  {
    id: 'flowchart',
    name: 'Flowchart',
    category: 'Project Management',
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
    category: 'Project Management',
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
    category: 'Marketing',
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
    category: 'Project Management',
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
    category: 'Project Management',
    keywords: 'week days schedule calendar',
    build: () => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => frame(i * 230, 0, 210, 420, d)),
  },
  {
    id: 'journey',
    name: 'User journey',
    category: 'Marketing',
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
  /* ---------- marketing ---------- */
  {
    id: 'quadrants',
    name: 'Audience quadrants',
    category: 'Marketing',
    keywords: 'segments audience channels quadrant',
    build: () =>
      [0, 1, 2, 3].flatMap((i) => {
        const tone = ['green', 'blue', 'orange', 'red'][i];
        const x = (i % 2) * 520;
        const y = Math.floor(i / 2) * 340;
        return [
          frame(x, y, 500, 320, ['Early adopters', 'Mainstream', 'Partners', 'Everyone else'][i], `var(--f-${tone})`),
          ...[0, 1, 2].map((k) => box(x + 30 + k * 110, y + 40, 90, 70, `var(--c-${tone})`)),
        ];
      }),
  },
  {
    id: 'steps',
    name: 'Five steps',
    category: 'Marketing',
    keywords: 'process steps launch campaign 01 02 03',
    build: () =>
      ['01', '02', '03', '04', '05'].map((n, i) => {
        const tone = ['green', 'purple', 'orange', 'pink', 'gray'][i];
        return shape((i % 3) * 230, Math.floor(i / 3) * 170, 210, 150, n, 'rounded', tone, {
          fill: `var(--f-${tone})`,
          stroke: `var(--c-${tone})`,
          textColor: `var(--c-${tone})`,
          fontSize: 28,
          weight: 700,
          align: 'left',
        });
      }),
  },
  {
    id: 'roadmap',
    name: 'Roadmap',
    category: 'Marketing',
    keywords: 'timeline quarters milestones plan lanes',
    build: () => {
      const lanes = ['Product', 'Marketing', 'Milestones', 'Sales'];
      return lanes.flatMap((l, i) => [
        shape(0, i * 110, 140, 96, l, 'rect', 'blue', { fill: 'var(--c-blue)', stroke: 'var(--c-blue)', textColor: '#fff', weight: 600 }),
        box(150, i * 110, 860, 96, i === 2 ? 'var(--c-ink)' : 'var(--f-blue)', { shape: 'rect' }),
        ...(i === 2
          ? [0, 1, 2, 3, 4].map((k) =>
              shape(200 + k * 180, i * 110 + 34, 28, 28, '', 'ellipse', 'yellow', { fill: 'var(--c-yellow)', stroke: 'var(--c-yellow)' }),
            )
          : [box(260 + i * 160, i * 110 + 24, 60, 48, ['var(--c-red)', 'var(--c-orange)', '', 'var(--c-purple)'][i])]),
      ]);
    },
  },
  /* ---------- presentation ---------- */
  {
    id: 'deck-pitch',
    name: 'Pitch deck',
    category: 'Presentation',
    keywords: 'slides pitch present frames',
    build: () =>
      deck('Pitch', 'var(--c-purple)', 'light', [
        (x, y) => [label(x + 60, y + 60, 'Our idea', 40, '#fff'), ...[0, 1, 2].map((k) => box(x + 60 + k * 290, y + 170, 260, 300, 'light'))],
        (x, y) => [...[0, 1, 2, 3].map((k) => box(x + 80 + k * 210, y + 120, 160, 160, 'light')), box(x + 80, y + 380, 800, 10, 'light')],
        (x, y) =>
          [0, 1, 2, 3, 4].map((k) => shape(x + 120 + k * 170, y + 180 + (k % 2) * 140, 60, 60, '', 'ellipse', 'gray', { fill: 'light', stroke: 'light' })),
        (x, y) => [box(x + 60, y + 80, 380, 380, 'light'), ...[0, 1, 2, 3].map((k) => box(x + 500, y + 120 + k * 80, 380, 26, 'light'))],
      ]),
  },
  {
    id: 'deck-report',
    name: 'Report deck',
    category: 'Presentation',
    keywords: 'slides report results charts present',
    build: () =>
      deck('Report', 'var(--c-orange)', 'light', [
        (x, y) => [
          label(x + 60, y + 60, 'Results', 40, '#fff'),
          ...[0, 1, 2, 3, 4].map((k) => box(x + 420 + k * 90, y + 460 - k * 70, 60, 40 + k * 70, 'light')),
        ],
        (x, y) => [label(x + 60, y + 60, 'Trend', 40, '#fff'), box(x + 60, y + 460, 840, 6, 'light'), box(x + 60, y + 140, 6, 326, 'light')],
        (x, y) =>
          [0, 1, 2, 3, 4, 5].map((k) =>
            shape(x + 100 + k * 130, y + 160 + (k % 3) * 90, 40 + (k % 3) * 30, 40 + (k % 3) * 30, '', 'ellipse', 'gray', { fill: 'light', stroke: 'light' }),
          ),
        (x, y) => [0, 1, 2].map((k) => shape(x + 90 + k * 280, y + 170, 220, 220, '', 'ellipse', 'gray', { fill: 'light', stroke: 'light' })),
      ]),
  },
  {
    id: 'deck-plan',
    name: 'Plan deck',
    category: 'Presentation',
    keywords: 'slides plan agenda present',
    build: () =>
      deck('Plan', 'var(--c-green)', 'light', [
        (x, y) => [label(x + 330, y + 220, 'The plan', 48, '#fff')],
        (x, y) => [...[0, 1, 2, 3, 4].map((k) => box(x + 80, y + 120 + k * 60, 520, 24, 'light')), box(x + 680, y, 280, 540, 'light')],
        (x, y) => [box(x, y, 960, 120, 'light'), label(x + 60, y + 36, 'Agenda', 40, 'var(--c-ink)')],
        (x, y) => [box(x + 60, y + 160, 360, 220, 'light'), ...[0, 1, 2].map((k) => box(x + 480, y + 180 + k * 70, 400, 24, 'light'))],
      ]),
  },
  /* ---------- project management ---------- */
  {
    id: 'fishbone',
    name: 'Fishbone',
    category: 'Project Management',
    keywords: 'cause effect ishikawa root cause problem',
    build: () => {
      const spine = box(80, 300, 720, 8, 'var(--c-gray)', { shape: 'rect' });
      const head = shape(800, 244, 140, 120, 'Problem', 'triangle', 'gray', { fill: 'var(--c-gray)', stroke: 'var(--c-gray)', textColor: '#fff', rotate: 90 });
      const tail = shape(0, 264, 90, 80, '', 'triangle', 'gray', { fill: 'var(--c-gray)', stroke: 'var(--c-gray)', rotate: 90 });
      const bones = [0, 1, 2].flatMap((k) => [
        shape(180 + k * 210, 60, 130, 56, ['People', 'Process', 'Tools'][k], 'rounded', 'gray', { fill: 'var(--f-gray)', stroke: 'var(--c-gray)' }),
        shape(180 + k * 210, 490, 130, 56, ['Materials', 'Measures', 'Place'][k], 'rounded', 'gray', { fill: 'var(--f-gray)', stroke: 'var(--c-gray)' }),
      ]);
      return [spine, head, tail, ...bones];
    },
  },
  {
    id: 'gantt',
    name: 'Gantt chart',
    category: 'Project Management',
    keywords: 'timeline schedule tasks weeks bars',
    build: () => {
      const weeks = Array.from({ length: 6 }, (_, k) =>
        shape(160 + k * 140, 0, 136, 50, `Week ${k + 1}`, 'rect', 'yellow', { fill: 'var(--c-yellow)', stroke: 'var(--c-yellow)', fontSize: 14 }),
      );
      const rows = ['Plan', 'Design', 'Build', 'Launch'].flatMap((r, i) => {
        const tone = ['orange', 'purple', 'blue', 'green'][i];
        return [
          shape(0, 60 + i * 90, 156, 82, r, 'rect', tone, { fill: `var(--c-${tone})`, stroke: `var(--c-${tone})`, textColor: '#fff', weight: 600 }),
          box(160, 60 + i * 90, 836, 82, `var(--f-${tone})`, { shape: 'rect' }),
          box(180 + i * 150, 84 + i * 90, 240, 32, `var(--c-${tone})`),
        ];
      });
      return [...weeks, ...rows];
    },
  },
  {
    id: 'schedule',
    name: 'Schedule grid',
    category: 'Project Management',
    keywords: 'calendar grid timetable plan',
    build: () => {
      const head = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d, k) =>
        shape(k * 150, 0, 146, 50, d, 'rect', 'orange', { fill: 'var(--c-orange)', stroke: 'var(--c-orange)', textColor: '#fff', weight: 600 }),
      );
      const cells = [0, 1, 2, 3].flatMap((r) => [
        shape(0, 54 + r * 84, 146, 80, `${9 + r * 2}:00`, 'rect', 'orange', { fill: 'var(--c-orange)', stroke: 'var(--c-orange)', textColor: '#fff' }),
        ...[1, 2, 3, 4, 5].map((k) => box(k * 150, 54 + r * 84, 146, 80, 'var(--f-yellow)', { shape: 'rect' })),
      ]);
      const marks = [
        [1, 0, 'blue'],
        [3, 1, 'purple'],
        [2, 2, 'red'],
        [5, 2, 'green'],
        [1, 3, 'purple'],
        [4, 3, 'red'],
      ].map(([k, r, tone]) => box((k as number) * 150 + 30, 54 + (r as number) * 84 + 26, 86, 28, `var(--c-${tone})`));
      return [...head, ...cells, ...marks];
    },
  },
  {
    id: 'swimlanes',
    name: 'Swimlanes',
    category: 'Project Management',
    keywords: 'lanes teams columns sticky notes',
    build: () =>
      [0, 1, 2, 3].flatMap((i) => [
        frame(i * 240, 0, 230, 600, ['Team A', 'Team B', 'Team C', 'Team D'][i], i % 2 ? 'var(--f-blue)' : 'var(--f-purple)'),
        sticky(
          i * 240 + 15,
          60 + (i % 2) * 120,
          ['Idea', 'Task', 'Review', 'Ship'][i],
          ['var(--note-blue)', 'var(--note-pink)', 'var(--note-yellow)', 'var(--note-white)'][i],
        ),
      ]),
  },
  /* ---------- more brainstorming ---------- */
  {
    id: 'affinity',
    name: 'Affinity map',
    category: 'Brainstorming',
    keywords: 'cluster group themes sticky notes research',
    build: () =>
      ['Theme 1', 'Theme 2', 'Theme 3'].flatMap((th, i) => [
        frame(i * 380, 0, 350, 460, th, ['var(--f-yellow)', 'var(--f-pink)', 'var(--f-blue)'][i]),
        ...[0, 1, 2, 3].map((k) =>
          sticky(i * 380 + 20 + (k % 2) * 160, 50 + Math.floor(k / 2) * 150, 'Insight', ['var(--note-yellow)', 'var(--note-pink)', 'var(--note-blue)'][i]),
        ),
      ]),
  },
  {
    id: 'starburst',
    name: 'Starbursting',
    category: 'Brainstorming',
    keywords: 'questions who what when where why how star',
    build: () => {
      const centre = shape(260, 200, 200, 120, 'The idea', 'diamond', 'yellow', { fill: 'var(--c-yellow)', stroke: 'var(--c-yellow)', weight: 700 });
      const qs = ['Who?', 'What?', 'When?', 'Where?', 'Why?', 'How?'].map((q, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const tone = ['red', 'orange', 'green', 'blue', 'purple', 'pink'][i];
        return shape(360 + Math.cos(a) * 300 - 70, 260 + Math.sin(a) * 220 - 35, 140, 70, q, 'rounded', tone, {
          fill: `var(--c-${tone})`,
          stroke: `var(--c-${tone})`,
          textColor: '#fff',
          weight: 700,
        });
      });
      return [centre, ...qs, ...qs.map((q) => ({ ...arrow(centre, q), mode: 'straight' as const, endStyle: 'none' as const }))];
    },
  },
  {
    id: 'pros-cons',
    name: 'Pros and cons',
    category: 'Brainstorming',
    keywords: 'compare decide advantages disadvantages',
    build: () => [
      label(0, -60, 'Should we…?', 34, 'var(--c-ink)'),
      frame(0, 0, 400, 460, 'Pros', 'var(--f-green)'),
      frame(430, 0, 400, 460, 'Cons', 'var(--f-red)'),
      sticky(30, 50, 'A plus', 'var(--note-green)'),
      sticky(460, 50, 'A minus', 'var(--note-pink)'),
    ],
  },
  {
    id: 'hmw',
    name: 'How might we',
    category: 'Brainstorming',
    keywords: 'hmw question reframe design thinking',
    build: () => [
      shape(0, 0, 900, 120, 'How might we…?', 'rounded', 'purple', {
        fill: 'var(--c-purple)',
        stroke: 'var(--c-purple)',
        textColor: '#fff',
        fontSize: 34,
        weight: 700,
      }),
      ...Array.from({ length: 8 }, (_, i) =>
        sticky(
          (i % 4) * 230,
          160 + Math.floor(i / 4) * 160,
          'Idea',
          ['var(--note-yellow)', 'var(--note-blue)', 'var(--note-pink)', 'var(--note-green)'][i % 4],
        ),
      ),
    ],
  },
  {
    id: 'crazy-8s',
    name: 'Crazy 8s',
    category: 'Brainstorming',
    keywords: 'sketch eight ideas fast design sprint',
    build: () => Array.from({ length: 8 }, (_, i) => frame((i % 4) * 260, Math.floor(i / 4) * 300, 240, 280, `${i + 1}`)),
  },
  {
    id: 'empathy',
    name: 'Empathy map',
    category: 'Brainstorming',
    keywords: 'says thinks does feels user research persona',
    build: () => [
      ...['Says', 'Thinks', 'Does', 'Feels'].map((q, i) =>
        frame((i % 2) * 420, Math.floor(i / 2) * 320, 400, 300, q, [`var(--f-blue)`, `var(--f-purple)`, `var(--f-green)`, `var(--f-orange)`][i]),
      ),
      shape(320, 240, 180, 140, 'User', 'ellipse', 'gray', { fill: 'var(--c-gray)', stroke: 'var(--c-gray)', textColor: '#fff', weight: 700 }),
    ],
  },
  /* ---------- more marketing ---------- */
  {
    id: 'persona',
    name: 'Persona',
    category: 'Marketing',
    keywords: 'customer profile audience user',
    build: () => [
      shape(0, 0, 200, 200, 'Photo', 'ellipse', 'gray', { fill: 'var(--f-gray)', stroke: 'var(--c-gray)' }),
      label(240, 40, 'Name, role', 34, 'var(--c-ink)'),
      label(240, 100, 'Age · place · a line about them', 20, 'var(--c-gray)'),
      ...['Goals', 'Frustrations', 'Habits', 'Channels'].map((h, i) =>
        frame((i % 2) * 460, 260 + Math.floor(i / 2) * 260, 440, 240, h, [`var(--f-green)`, `var(--f-red)`, `var(--f-blue)`, `var(--f-yellow)`][i]),
      ),
    ],
  },
  {
    id: 'funnel',
    name: 'Marketing funnel',
    category: 'Marketing',
    keywords: 'awareness interest decision action aida conversion',
    build: () =>
      ['Awareness', 'Interest', 'Consideration', 'Decision', 'Loyalty'].map((s, i) => {
        const tone = ['blue', 'teal', 'green', 'orange', 'red'][i];
        const w = 800 - i * 130;
        return shape((800 - w) / 2, i * 100, w, 86, s, 'rounded', tone, {
          fill: `var(--c-${tone})`,
          stroke: `var(--c-${tone})`,
          textColor: '#fff',
          fontSize: 20,
          weight: 700,
        });
      }),
  },
  {
    id: 'content-calendar',
    name: 'Content calendar',
    category: 'Marketing',
    keywords: 'posts social channels weeks schedule',
    build: () => {
      const cols = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
      const rows = ['Blog', 'Social', 'Email', 'Video'];
      return [
        ...cols.map((c, k) =>
          shape(160 + k * 220, 0, 216, 50, c, 'rect', 'purple', { fill: 'var(--c-purple)', stroke: 'var(--c-purple)', textColor: '#fff', weight: 600 }),
        ),
        ...rows.flatMap((r, i) => [
          shape(0, 54 + i * 130, 156, 126, r, 'rect', 'purple', { fill: 'var(--f-purple)', stroke: 'var(--c-purple)', weight: 600 }),
          ...cols.map((_, k) => box(160 + k * 220, 54 + i * 130, 216, 126, 'var(--f-gray)', { shape: 'rect' })),
        ]),
      ];
    },
  },
  {
    id: 'competitors',
    name: 'Competitor map',
    category: 'Marketing',
    keywords: 'positioning matrix axes market landscape',
    build: () => [
      box(0, 296, 640, 8, 'var(--c-ink)', { shape: 'rect' }),
      box(316, 0, 8, 600, 'var(--c-ink)', { shape: 'rect' }),
      label(500, 314, 'Price →', 18, 'var(--c-gray)'),
      label(330, 0, 'Quality ↑', 18, 'var(--c-gray)'),
      ...[
        [120, 120, 'blue'],
        [420, 80, 'red'],
        [460, 400, 'green'],
        [160, 440, 'orange'],
      ].map(([x, y, tone]) =>
        shape(x as number, y as number, 90, 90, 'Rival', 'ellipse', tone as string, {
          fill: `var(--c-${tone})`,
          stroke: `var(--c-${tone})`,
          textColor: '#fff',
        }),
      ),
      shape(260, 160, 110, 110, 'Us', 'ellipse', 'purple', { fill: 'var(--c-purple)', stroke: 'var(--c-purple)', textColor: '#fff', weight: 800 }),
    ],
  },
  {
    id: 'lean-canvas',
    name: 'Lean canvas',
    category: 'Marketing',
    keywords: 'business model problem solution channels revenue',
    build: () => {
      const W = 200;
      const cell = (x: number, y: number, w: number, h: number, t: string, tone: string) => frame(x, y, w, h, t, `var(--f-${tone})`);
      return [
        cell(0, 0, W, 400, 'Problem', 'red'),
        cell(W + 10, 0, W, 195, 'Solution', 'green'),
        cell(W + 10, 205, W, 195, 'Key metrics', 'green'),
        cell(2 * W + 20, 0, W, 400, 'Value proposition', 'purple'),
        cell(3 * W + 30, 0, W, 195, 'Unfair advantage', 'blue'),
        cell(3 * W + 30, 205, W, 195, 'Channels', 'blue'),
        cell(4 * W + 40, 0, W, 400, 'Customers', 'orange'),
        cell(0, 420, 2.5 * W + 15, 180, 'Costs', 'gray'),
        cell(2.5 * W + 25, 420, 2.5 * W + 15, 180, 'Revenue', 'yellow'),
      ];
    },
  },
  /* ---------- more presentation ---------- */
  {
    id: 'deck-workshop',
    name: 'Workshop deck',
    category: 'Presentation',
    keywords: 'slides workshop agenda exercises present',
    build: () =>
      deck('Workshop', 'var(--c-pink)', 'light', [
        (x, y) => [label(x + 60, y + 200, 'Workshop', 56, '#fff'), label(x + 60, y + 290, 'Date · team', 24, '#fff')],
        (x, y) => [0, 1, 2].map((k) => sticky(x + 80 + k * 280, y + 160, `Exercise ${k + 1}`, 'var(--note-white)')),
        (x, y) => [box(x + 60, y + 60, 840, 70, 'light'), ...[0, 1, 2, 3].map((k) => box(x + 60 + k * 215, y + 180, 195, 300, 'light'))],
        (x, y) => [label(x + 330, y + 220, 'Thank you', 48, '#fff')],
      ]),
  },
  {
    id: 'deck-review',
    name: 'Quarterly review deck',
    category: 'Presentation',
    keywords: 'slides quarter results kpi metrics review',
    build: () =>
      deck('Review', 'var(--c-blue)', 'light', [
        (x, y) => [label(x + 60, y + 60, 'Q review', 44, '#fff'), ...[0, 1, 2].map((k) => box(x + 60 + k * 290, y + 200, 260, 140, 'light'))],
        (x, y) => [0, 1, 2, 3, 4, 5].map((k) => box(x + 100 + k * 130, y + 460 - (40 + k * 50), 80, 40 + k * 50, 'light')),
        (x, y) => [box(x + 60, y + 80, 400, 380, 'light'), ...[0, 1, 2, 3, 4].map((k) => box(x + 520, y + 100 + k * 70, 380, 26, 'light'))],
        (x, y) => [...[0, 1, 2].map((k) => shape(x + 100 + k * 280, y + 170, 200, 200, '', 'ellipse', 'gray', { fill: 'light', stroke: 'light' }))],
      ]),
  },
  {
    id: 'deck-story',
    name: 'Story deck',
    category: 'Presentation',
    keywords: 'slides story narrative beginning middle end present',
    build: () =>
      deck('Story', 'var(--c-teal)', 'light', [
        (x, y) => [label(x + 60, y + 200, 'Once upon a time…', 48, '#fff')],
        (x, y) => [box(x + 60, y + 60, 540, 420, 'light'), ...[0, 1, 2].map((k) => box(x + 640, y + 80 + k * 70, 260, 26, 'light'))],
        (x, y) => [
          box(x + 60, y + 260, 840, 8, 'light'),
          ...[0, 1, 2, 3, 4].map((k) => shape(x + 80 + k * 190, y + 240, 48, 48, '', 'ellipse', 'gray', { fill: 'light', stroke: 'light' })),
        ],
        (x, y) => [label(x + 300, y + 220, 'The end?', 48, '#fff')],
      ]),
  },
  {
    id: 'deck-dark',
    name: 'Dark deck',
    category: 'Presentation',
    keywords: 'slides dark minimal keynote present',
    build: () =>
      deck('Slide', 'var(--c-ink)', 'light', [
        (x, y) => [label(x + 60, y + 220, 'Big idea', 64, '#ffffff')],
        (x, y) => [box(x + 60, y + 80, 6, 380, 'light'), ...[0, 1, 2, 3].map((k) => box(x + 100, y + 100 + k * 90, 600, 30, 'light'))],
        (x, y) => [0, 1, 2, 3].map((k) => box(x + 60 + k * 215, y + 140, 195, 260, 'light')),
        (x, y) => [label(x + 60, y + 220, '“A quote that sticks.”', 44, '#ffffff')],
      ]),
  },
  /* ---------- more project management ---------- */
  {
    id: 'raci',
    name: 'RACI matrix',
    category: 'Project Management',
    keywords: 'responsible accountable consulted informed roles',
    build: () => {
      const roles = ['Lead', 'Design', 'Eng', 'Ops'];
      const tasks = ['Plan', 'Design', 'Build', 'Launch'];
      const letters = ['A', 'R', 'C', 'I'];
      const tones: Record<string, string> = { R: 'blue', A: 'purple', C: 'green', I: 'gray' };
      return [
        ...roles.map((r, k) =>
          shape(170 + k * 150, 0, 146, 50, r, 'rect', 'blue', { fill: 'var(--c-blue)', stroke: 'var(--c-blue)', textColor: '#fff', weight: 600 }),
        ),
        ...tasks.flatMap((tk, i) => [
          shape(0, 54 + i * 84, 166, 80, tk, 'rect', 'blue', { fill: 'var(--f-blue)', stroke: 'var(--c-blue)', weight: 600 }),
          ...roles.map((_, k) => {
            const l = letters[(i + k) % 4];
            return shape(170 + k * 150, 54 + i * 84, 146, 80, l, 'rect', tones[l], {
              fill: `var(--f-${tones[l]})`,
              stroke: `var(--c-${tones[l]})`,
              fontSize: 28,
              weight: 800,
              textColor: `var(--c-${tones[l]})`,
            });
          }),
        ]),
      ];
    },
  },
  {
    id: 'sprint',
    name: 'Sprint board',
    category: 'Project Management',
    keywords: 'scrum backlog sprint review agile',
    build: () =>
      ['Backlog', 'This sprint', 'In review', 'Done'].flatMap((c, i) => [
        frame(i * 270, 0, 250, 560, c, ['var(--f-gray)', 'var(--f-blue)', 'var(--f-yellow)', 'var(--f-green)'][i]),
        sticky(
          i * 270 + 25,
          50,
          ['Story', 'Task', 'PR', 'Shipped'][i],
          ['var(--note-white)', 'var(--note-blue)', 'var(--note-yellow)', 'var(--note-green)'][i],
        ),
      ]),
  },
  {
    id: 'eisenhower',
    name: 'Eisenhower matrix',
    category: 'Project Management',
    keywords: 'urgent important priority do decide delegate delete',
    build: () =>
      [
        ['Do first', 'Urgent · important', 'red'],
        ['Schedule', 'Important · not urgent', 'blue'],
        ['Delegate', 'Urgent · not important', 'orange'],
        ['Drop', 'Neither', 'gray'],
      ].flatMap(([t, sub, tone], i) => [
        frame((i % 2) * 440, Math.floor(i / 2) * 340, 420, 320, t, `var(--f-${tone})`),
        label((i % 2) * 440 + 20, Math.floor(i / 2) * 340 + 30, sub, 18, `var(--c-${tone})`),
      ]),
  },
  {
    id: 'risk-register',
    name: 'Risk register',
    category: 'Project Management',
    keywords: 'risks likelihood impact owner mitigation table',
    build: () => {
      const cols = ['Risk', 'Likelihood', 'Impact', 'Owner', 'Plan'];
      return [
        ...cols.map((c, k) => shape(k * 190, 0, 186, 50, c, 'rect', 'red', { fill: 'var(--c-red)', stroke: 'var(--c-red)', textColor: '#fff', weight: 600 })),
        ...[0, 1, 2, 3].flatMap((i) => cols.map((_, k) => box(k * 190, 54 + i * 74, 186, 70, i % 2 ? 'var(--f-gray)' : 'var(--f-red)', { shape: 'rect' }))),
      ];
    },
  },
  {
    id: 'milestones',
    name: 'Project timeline',
    category: 'Project Management',
    keywords: 'milestones timeline phases dates',
    build: () => {
      const line = box(0, 196, 1000, 8, 'var(--c-gray)', { shape: 'rect' });
      const points = ['Kick-off', 'Design', 'Build', 'Test', 'Launch'].flatMap((m, i) => {
        const tone = ['purple', 'blue', 'teal', 'orange', 'green'][i];
        const x = 60 + i * 220;
        return [
          shape(x - 20, 180, 40, 40, '', 'ellipse', tone, { fill: `var(--c-${tone})`, stroke: `var(--c-${tone})` }),
          shape(x - 80, i % 2 ? 250 : 60, 160, 80, m, 'rounded', tone, { fill: `var(--f-${tone})`, stroke: `var(--c-${tone})`, weight: 600 }),
        ];
      });
      return [line, ...points];
    },
  },
  {
    id: 'org-chart',
    name: 'Org chart',
    category: 'Project Management',
    keywords: 'team structure roles hierarchy people',
    build: () => {
      const lead = shape(330, 0, 200, 80, 'Lead', 'rounded', 'purple', { fill: 'var(--c-purple)', stroke: 'var(--c-purple)', textColor: '#fff', weight: 700 });
      const mid = ['Design', 'Engineering', 'Marketing'].map((t, i) =>
        shape(i * 300 + 30, 160, 200, 70, t, 'rounded', 'blue', { fill: 'var(--c-blue)', stroke: 'var(--c-blue)', textColor: '#fff', weight: 600 }),
      );
      const leaves = mid.flatMap((_, i) =>
        [0, 1].map((k) => shape(i * 300 + k * 120, 300, 110, 60, 'Person', 'rounded', 'gray', { fill: 'var(--f-gray)', stroke: 'var(--c-gray)' })),
      );
      return [
        lead,
        ...mid,
        ...leaves,
        ...mid.map((m) => ({ ...arrow(lead, m), endStyle: 'none' as const })),
        ...leaves.map((l, j) => ({ ...arrow(mid[Math.floor(j / 2)], l), endStyle: 'none' as const })),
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
export const EMOJI_STICKERS = [
  // reactions
  '👍',
  '👎',
  '👏',
  '🙌',
  '🙏',
  '💪',
  '🤝',
  '👋',
  '👀',
  '💯',
  // faces
  '😀',
  '😂',
  '🥹',
  '😍',
  '🤩',
  '😎',
  '🤔',
  '🧐',
  '😅',
  '😬',
  '😮',
  '😢',
  '😡',
  '🥳',
  '😴',
  '🤯',
  // marks and symbols
  '✅',
  '❌',
  '⚠️',
  '❓',
  '❗',
  '⭐',
  '✨',
  '💡',
  '🎯',
  '📌',
  '🔖',
  '🏷️',
  '🔥',
  '💥',
  '❤️',
  '💜',
  '💙',
  '💚',
  '🧡',
  '💛',
  // work
  '🚀',
  '🎉',
  '🏆',
  '🥇',
  '📈',
  '📉',
  '📊',
  '🗓️',
  '⏰',
  '⏳',
  '📝',
  '📎',
  '🔗',
  '💬',
  '📣',
  '🔔',
  '🔒',
  '🔑',
  '🧩',
  '🛠️',
  '🐛',
  '💰',
  '📦',
  '🧪',
  // nature and fun
  '🌱',
  '🌈',
  '☀️',
  '🌙',
  '⚡',
  '❄️',
  '🍕',
  '☕',
  '🎨',
  '🎵',
  '🐶',
  '🐱',
  '🦄',
  '🐢',
];

const ALL_STICKERS = [...STICKERS, ...STICKER_SETS.flatMap((s) => s.items)];
export const stickerDef = (id: string) => ALL_STICKERS.find((s) => s.id === id);

export function newSticker(sticker: string, cx: number, cy: number): StickerElement {
  return { id: uid(), type: 'sticker', sticker, x: cx - 48, y: cy - 48, w: 96, h: 96 };
}
