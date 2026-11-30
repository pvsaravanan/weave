/**
 * Illustrated whiteboard tools (original drawings). Each sits in an 80×64 box and is drawn so its
 * lower part hides below the toolbar's edge; the tray lifts it on hover and while in use.
 */

const box = { width: 80, height: 64, viewBox: '0 0 80 64', 'aria-hidden': true } as const;

/** Three tilted note cards: plain text, a heading and a checklist. */
export function NoteArt() {
  return (
    <svg {...box}>
      <g transform="rotate(-9 26 40)">
        <rect x="8" y="16" width="34" height="42" rx="5" fill="var(--note-blue, #dbe8ff)" stroke="rgba(15,15,30,0.12)" />
        <path d="M14 28h14M14 34h20M14 40h16" stroke="rgba(15,15,30,0.35)" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <g transform="rotate(8 56 38)">
        <rect x="40" y="14" width="34" height="44" rx="5" fill="var(--note-green, #dcf5e3)" stroke="rgba(15,15,30,0.12)" />
        <rect x="46" y="24" width="6" height="6" rx="1.5" fill="none" stroke="rgba(15,15,30,0.45)" strokeWidth="1.8" />
        <path d="M47.5 27l1.5 1.5 2.5-3" stroke="#2fb26b" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M56 27h12M46 37h6M56 37h10" stroke="rgba(15,15,30,0.35)" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <rect x="23" y="8" width="34" height="50" rx="5" fill="var(--note-yellow, #fff4c2)" stroke="rgba(15,15,30,0.14)" />
      <text x="29" y="26" fontSize="13" fontWeight="800" fill="rgba(15,15,30,0.78)" fontFamily="var(--font-sans)">
        H1
      </text>
      <path d="M29 34h22M29 40h16" stroke="rgba(15,15,30,0.3)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** A pencil whose lacquer is the current pen colour. */
export function PencilArt({ color }: { color: string }) {
  return (
    <svg {...box}>
      <g transform="translate(28 0)">
        <path d="M12 4 L19 20 H5 Z" fill="#f2d3a2" />
        <path d="M12 4 L14.6 10 H9.4 Z" fill="#2b2f36" />
        <rect x="5" y="20" width="14" height="48" fill={color} />
        <rect x="5" y="20" width="4.5" height="48" fill="rgba(255,255,255,0.28)" />
        <rect x="14.5" y="20" width="4.5" height="48" fill="rgba(0,0,0,0.14)" />
      </g>
    </svg>
  );
}

/** A chisel-tip highlighter in the current highlighter colour. */
export function MarkerArt({ color }: { color: string }) {
  return (
    <svg {...box}>
      <g transform="translate(26 0)">
        <path d="M9 6 L19 10 V20 H7 V10 Z" fill={color} opacity="0.85" />
        <rect x="5" y="20" width="18" height="9" rx="2" fill="#3a3f47" />
        <rect x="4" y="28" width="20" height="40" rx="5" fill="#f4f5f7" stroke="rgba(15,15,30,0.14)" />
        <rect x="8" y="34" width="12" height="20" rx="3" fill={color} opacity="0.55" />
      </g>
    </svg>
  );
}

/** An eraser: a soft cap over a striped sleeve (navy, white, blue). */
export function EraserArt() {
  return (
    <svg {...box}>
      <g transform="translate(22 0)">
        <rect x="2" y="8" width="34" height="26" rx="9" fill="#f2f3f5" stroke="rgba(15,15,30,0.1)" />
        <rect x="2" y="26" width="34" height="44" rx="4" fill="#ffffff" />
        <rect x="2" y="26" width="11" height="44" rx="2" fill="#1f2b45" />
        <rect x="25" y="26" width="11" height="44" rx="2" fill="#3f86df" />
        <rect x="2" y="26" width="34" height="44" rx="4" fill="none" stroke="rgba(15,15,30,0.14)" />
        <path d="M5 30 H33" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/** A square, a circle and a triangle, stacked. */
export function ShapesArt() {
  return (
    <svg {...box}>
      <rect x="22" y="6" width="34" height="34" rx="8" fill="#f8c94d" />
      <circle cx="26" cy="50" r="18" fill="#f0a63a" />
      <path d="M54 30 L74 66 H34 Z" fill="#e9b93c" stroke="rgba(15,15,30,0.08)" />
    </svg>
  );
}

/** A small mind map with a text tag (mind maps, text and pictures live here). */
export function MindArt() {
  return (
    <svg {...box}>
      <rect x="6" y="20" width="40" height="44" rx="6" fill="#dbe8ff" stroke="rgba(15,15,30,0.12)" transform="rotate(-8 26 42)" />
      <path d="M12 30 l6 0 M12 38 l14 0" stroke="#4c86f0" strokeWidth="3" strokeLinecap="round" transform="rotate(-8 26 42)" />
      <path d="M38 36 C46 36 46 18 54 18 M38 36 H54 M38 36 C46 36 46 54 54 54" fill="none" stroke="#7b55d6" strokeWidth="2.4" />
      <rect x="54" y="11" width="20" height="13" rx="4" fill="#fff" stroke="#7b55d6" strokeWidth="2" />
      <rect x="54" y="30" width="20" height="13" rx="4" fill="#fff" stroke="#cc3f86" strokeWidth="2" />
      <rect x="54" y="48" width="20" height="13" rx="4" fill="#fff" stroke="#f0a63a" strokeWidth="2" />
      <text x="10" y="58" fontSize="17" fontWeight="800" fontStyle="italic" fill="#7b55d6" fontFamily="var(--font-sans)">
        Aa
      </text>
    </svg>
  );
}

/** A couple of little boards: templates. */
export function TemplatesArt() {
  return (
    <svg {...box}>
      <rect x="10" y="8" width="44" height="34" rx="5" fill="#fff" stroke="rgba(15,15,30,0.14)" />
      <path d="M16 18h10M16 24h18" stroke="#4c86f0" strokeWidth="3" strokeLinecap="round" />
      <rect x="38" y="15" width="10" height="8" rx="2" fill="#a9c4fb" />
      <rect x="22" y="24" width="50" height="44" rx="5" fill="#fff" stroke="rgba(15,15,30,0.16)" />
      {[0, 1, 2].map((c) =>
        [0, 1, 2].map((r) => (
          <rect key={`${c}${r}`} x={27 + c * 14} y={30 + r * 10} width="11" height="7" rx="1.5" fill={['#f8c94d', '#9fc3ff', '#9be3b4'][(c + r) % 3]} />
        )),
      )}
    </svg>
  );
}
