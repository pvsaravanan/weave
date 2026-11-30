export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bulleted'
  | 'numbered'
  | 'todo'
  | 'quote'
  | 'callout'
  | 'code'
  | 'divider'
  | 'image'
  | 'table'
  | 'linked'
  | 'database'
  /** an uploaded file: a card, or an inline preview (PDF, image, video, audio, text) */
  | 'file'
  /** a link to a web resource, shown as a card */
  | 'bookmark'
  /** a display equation; `text` holds its LaTeX source */
  | 'equation'
  /** a web embed (see `embed` for which kind); `url` holds the pasted link */
  | 'embed';

/** The kinds of embed block: any page in a frame, or a YouTube / GitHub / Figma / Loom card. */
export const EMBED_PROVIDERS = ['iframe', 'youtube', 'github', 'figma', 'loom'] as const;
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];

/** A doc's icon: an emoji, or a named line icon in one of the palette colours. */
export type DocIconData = { type: 'emoji'; unicode: string } | { type: 'icon'; name: string; color: CalloutColor };

/** Callout backgrounds, from the canvas fill palette. */
export const CALLOUT_COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const;
export type CalloutColor = (typeof CALLOUT_COLORS)[number];

export interface Block {
  id: string;
  type: BlockType;
  /** Inline HTML for rich-text blocks, plain text for code. */
  text: string;
  indent?: number;
  checked?: boolean;
  language?: string;
  src?: string;
  /** image caption, quote attribution, bookmark title */
  caption?: string;
  /** file and image blocks: metadata of the stored file (bytes in IndexedDB, see store/files) */
  file?: DbAttachment;
  /** file blocks: compact card or inline preview */
  view?: 'card' | 'preview';
  /** file blocks: preview height in px (PDF, text) */
  height?: number;
  /** PDF previews: show the browser's PDF toolbar (page controls, zoom, print). Off = just the pages. */
  pdfTools?: boolean;
  /** bookmark blocks */
  url?: string;
  rows?: string[][];
  docId?: string;
  emoji?: string;
  /** callout background (unset: the neutral default) */
  color?: CalloutColor;
  /** embed blocks: which kind of embed */
  embed?: EmbedProvider;
  /** text blocks: horizontal alignment (unset: left) */
  align?: 'center' | 'right';
  db?: Database;
}

export type DbColumnType =
  | 'title'
  | 'text'
  | 'number'
  | 'select'
  | 'multi'
  | 'checkbox'
  | 'date'
  | 'formula'
  | 'relation'
  | 'rollup'
  /** people from the workspace (values are person ids) */
  | 'person'
  /** 1–10, shown as a colored badge */
  | 'priority';

/** Points at a database block: the doc it lives in and the block's id. */
export interface DbRef {
  docId: string;
  blockId: string;
}

export type RollupFn =
  | 'show_original'
  | 'count'
  | 'count_values'
  | 'count_unique'
  | 'count_empty'
  | 'percent_not_empty'
  | 'sum'
  | 'average'
  | 'median'
  | 'min'
  | 'max'
  | 'range'
  | 'checked'
  | 'unchecked'
  | 'percent_checked'
  | 'earliest'
  | 'latest'
  | 'date_range';

export interface RollupConfig {
  /** id of a relation column in the same database */
  relation: string;
  /**
   * What to read from each linked item: '__title', or — for relations to a database — a column
   * id in that database; for relations to docs, a column *name* looked up on docs that are rows.
   */
  prop: string;
  fn: RollupFn;
}

export interface DbOption {
  id: string;
  name: string;
  color: string;
}

export interface DbColumn {
  id: string;
  name: string;
  type: DbColumnType;
  /** choices for select / multi-select columns */
  options?: DbOption[];
  /** expression for formula columns, e.g. prop("Points") * 2 */
  formula?: string;
  /** relation columns: link rows of a database instead of docs (values are then row ids) */
  relation?: {
    db?: DbRef;
    /** two-way: id of the reverse column created in the target database */
    pair?: string;
    /**
     * Set on the reverse side of a two-way relation: the id of the source column in the target
     * database. Its values are derived ("rows there that link to this row"), never stored.
     */
    reverseOf?: string;
  };
  rollup?: RollupConfig;
}

/**
 * select → option id, multi → option ids, checkbox → boolean, number → number,
 * date → yyyy-mm-dd, relation → doc ids (or row ids when it targets a database).
 * Formula and rollup cells are computed, never stored.
 */
export type DbValue = string | number | boolean | string[] | null;

/** A file attached to a record. The bytes live in IndexedDB under the same id (see store/files). */
export interface DbAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  addedAt: number;
}

export interface DbComment {
  id: string;
  text: string;
  /** display name at the time of writing */
  author: string;
  createdAt: number;
  editedAt?: number;
}

export interface DbRow {
  id: string;
  cells: Record<string, DbValue>;
  /** the row's own full doc, if it has been opened as one */
  docId?: string;
  attachments?: DbAttachment[];
  comments?: DbComment[];
}

export type FilterOp =
  | 'contains'
  | 'not_contains'
  | 'is'
  | 'is_not'
  | 'empty'
  | 'not_empty'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'before'
  | 'after'
  | 'checked'
  | 'unchecked';

export interface DbFilter {
  id: string;
  col: string;
  op: FilterOp;
  value?: DbValue;
}

export type DbViewKind = 'table' | 'kanban';

/** Settings that each view keeps separately. */
export interface DbViewSettings {
  hidden?: string[];
  /** table column widths in px */
  widths?: Record<string, number>;
  filters?: DbFilter[];
  filterMode?: 'and' | 'or';
  sort?: { col: string; dir: 'asc' | 'desc' };
  /** kanban: lanes added by hand for text / number / date / relation groupings, by column id (kept when empty) */
  lanes?: Record<string, string[]>;
  /** kanban: custom lane order by column id (lane keys; '__none' is the "no value" lane) */
  laneOrder?: Record<string, string[]>;
}

export interface Database {
  title: string;
  columns: DbColumn[];
  rows: DbRow[];
  view: DbViewKind;
  /** select, multi-select or checkbox column used to group kanban cards */
  groupBy?: string;
  views?: Partial<Record<DbViewKind, DbViewSettings>>;
  /** @deprecated legacy table sort; read as the table view's sort when that is unset */
  sort?: { col: string; dir: 'asc' | 'desc' };
}

export type ShapeKind = 'rect' | 'ellipse' | 'diamond' | 'triangle' | 'rounded';

interface ElementBase {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees clockwise about the centre (shapes, text, images, drawings, stickers) */
  rotate?: number;
  /** can't be moved, resized, restyled or deleted until unlocked */
  locked?: boolean;
  /** the group element this belongs to */
  groupId?: string;
}

/** Canvas text fonts (system fonts, so nothing is downloaded). */
export const CANVAS_FONTS = ['sans', 'serif', 'mono', 'hand', 'rounded'] as const;
export type CanvasFont = (typeof CANVAS_FONTS)[number];
export type TextAlign = 'left' | 'center' | 'right';
export type LineStyle = 'solid' | 'dash' | 'dot';
/** How a connector end looks. */
export const CONNECTOR_CAPS = ['none', 'arrow', 'triangle', 'circle', 'diamond'] as const;
export type ConnectorCap = (typeof CONNECTOR_CAPS)[number];
export type ConnectorMode = 'straight' | 'curve' | 'elbow';
export const NOTE_SHADOWS = ['none', 'box', 'float', 'paper', 'sticker'] as const;
export type NoteShadow = (typeof NOTE_SHADOWS)[number];

/** Text settings shared by text elements and the text inside shapes. */
interface TextStyle {
  font?: CanvasFont;
  italic?: boolean;
  /** 300–800 (unset: 400, or 700 for the older `bold`) */
  weight?: number;
  align?: TextAlign;
}

export interface NoteElement extends ElementBase {
  type: 'note';
  blocks: Block[];
  background: string;
  /** Whether the note's content appears in page mode. */
  inPage: boolean;
  /** canvas look (unset: the default soft shadow, no border, 8px corners) */
  shadow?: NoteShadow;
  border?: 'none' | LineStyle;
  radius?: number;
}

export interface ShapeElement extends ElementBase, TextStyle {
  type: 'shape';
  strokeStyle?: LineStyle;
  shadow?: boolean;
  /** drawn with a hand-sketched outline */
  sketch?: boolean;
  shape: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  text: string;
  textColor: string;
  fontSize: number;
}

export interface TextElement extends ElementBase, TextStyle {
  type: 'text';
  text: string;
  color: string;
  fontSize: number;
  bold?: boolean;
}

export interface BrushElement extends ElementBase {
  type: 'brush';
  /** Points relative to element origin. */
  points: [number, number][];
  color: string;
  width: number;
  /** a see-through highlighter stroke */
  highlighter?: boolean;
}

export interface ConnectorEnd {
  id?: string;
  x: number;
  y: number;
}

export interface ConnectorElement extends ElementBase {
  type: 'connector';
  source: ConnectorEnd;
  target: ConnectorEnd;
  stroke: string;
  strokeWidth: number;
  /** @deprecated read through `mode` (unset mode: curve when true, else straight) */
  curved: boolean;
  /** @deprecated read through `endStyle` (unset: an arrow when true) */
  arrow: boolean;
  mode?: ConnectorMode;
  startStyle?: ConnectorCap;
  endStyle?: ConnectorCap;
  lineStyle?: LineStyle;
  label?: string;
}

/** A named set of elements that select and move together (members point here with `groupId`). */
export interface GroupElement extends ElementBase {
  type: 'group';
  title: string;
}

export interface MindNode {
  id: string;
  text: string;
  children: MindNode[];
  collapsed?: boolean;
  /** moved by hand from where the layout puts it (its branch moves with it) */
  dx?: number;
  dy?: number;
  /** made bigger by hand (never smaller than its text) */
  w?: number;
  h?: number;
}

export const MINDMAP_STYLES = [1, 2, 3, 4] as const;
export type MindmapStyle = (typeof MINDMAP_STYLES)[number];

/** A mind map: a tree laid out automatically from `x, y` (the root's top-left). */
export interface MindmapElement extends ElementBase {
  type: 'mindmap';
  root: MindNode;
  style: MindmapStyle;
  layout: 'right' | 'left' | 'balance';
  /** the whole map drawn larger or smaller (unset: 1) */
  scale?: number;
}

/** A built-in sticker (drawn by the app) or an emoji. */
export interface StickerElement extends ElementBase {
  type: 'sticker';
  sticker: string;
}

export interface FrameElement extends ElementBase {
  type: 'frame';
  title: string;
  background: string;
}

export interface ImageElement extends ElementBase {
  type: 'image';
  /** URL of an external / older inline image ('' when the image is a stored file) */
  src: string;
  /** the image's bytes in IndexedDB (see store/files), for images added from this device */
  file?: DbAttachment;
}

export type SurfaceElement =
  | NoteElement
  | ShapeElement
  | TextElement
  | BrushElement
  | ConnectorElement
  | FrameElement
  | ImageElement
  | GroupElement
  | MindmapElement
  | StickerElement;

export type DocMode = 'page' | 'edgeless';

/** Value types of the properties a workspace adds to its docs. */
export const DOC_PROP_TYPES = ['text', 'number', 'checkbox', 'date', 'url'] as const;
export type DocPropType = (typeof DOC_PROP_TYPES)[number];

/** A property every doc in a workspace can have (values live on each doc, in `Doc.props`). */
export interface DocPropDef {
  id: string;
  name: string;
  type: DocPropType;
}

/** The properties every doc has, in the order the Info section lists them. */
export const BUILTIN_DOC_PROPS = ['tags', 'mode', 'journal', 'template', 'created', 'updated', 'createdBy', 'edgelessTheme', 'pageWidth'] as const;
export type BuiltinDocProp = (typeof BUILTIN_DOC_PROPS)[number];

/** When a property shows in the Info section (the rest show after "Show more properties"). */
export type PropVisibility = 'always' | 'hide-empty' | 'hide';

/** text → string, number → number, checkbox → boolean, date → yyyy-mm-dd, url → string */
export type DocPropValue = string | number | boolean;

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Doc {
  id: string;
  workspaceId: string;
  title: string;
  mode: DocMode;
  createdAt: number;
  updatedAt: number;
  trashed: boolean;
  favorite: boolean;
  tags: string[];
  journal?: string; // yyyy-mm-dd
  /** an emoji or a coloured line icon shown with the doc's title (sidebar, lists, search, links) */
  icon?: DocIconData;
  elements: SurfaceElement[];
  /**
   * Page order of the in-page notes (ids), set the first time the canvas z-order changes so that
   * z-order and page order stay independent. Unset: page order is element order (see pageNotes).
   */
  pageOrder?: string[];
  viewport?: Viewport;
  fullWidth?: boolean;
  /** offered under "New from template"; new docs made from it are copies of it */
  template?: boolean;
  /** the name set in Settings when the doc was created (unset: no name was set) */
  createdBy?: string;
  /** the canvas theme in edgeless mode (unset: follows the app theme) */
  edgelessTheme?: 'light' | 'dark';
  /** values of the workspace's own properties, by property id */
  props?: Record<string, DocPropValue>;
  /** presentation order of the frames (ids); frames not listed follow in canvas order */
  frameOrder?: string[];
  /** files attached to the doc itself (bytes in IndexedDB, see store/files) */
  attachments?: DbAttachment[];
  comments?: DbComment[];
}

/** Someone things can be assigned to. People belong to a workspace and are shared by its databases. */
export interface Person {
  id: string;
  name: string;
  color: string;
}

export interface Workspace {
  id: string;
  name: string;
  color: string;
  createdAt: number;
  people?: Person[];
  /** properties added to every doc in this workspace, in display order */
  docProps?: DocPropDef[];
  /** per property (built-in name or custom id): when it shows in the Info section */
  propVisibility?: Record<string, PropVisibility>;
}

export interface Tag {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
}

export interface Collection {
  id: string;
  workspaceId: string;
  name: string;
  docIds: string[];
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  /** signs comments (no accounts in a local-first app) */
  userName?: string;
  fullWidth: boolean;
  sidebarOpen: boolean;
  /** line numbers in code blocks (default on) */
  codeLineNumbers?: boolean;
  /** icon picker: skin tone for emoji that have them (0–4, light to dark; unset = default yellow) */
  emojiSkin?: number;
  /** icon picker: recently used emoji and icons, most recent first */
  recentEmoji?: string[];
  recentIcons?: string[];
  /** a doc's Info section (properties under the title) is folded away */
  docInfoCollapsed?: boolean;
  /** two docs side by side: the left doc's share of the width (unset: half) */
  splitRatio?: number;
  /** presenting frames: on a black background, with the slide bar hidden until hovered */
  presentBlack?: boolean;
  presentHideBar?: boolean;
  /** colours picked with the custom colour picker, most recent first */
  customColors?: string[];
}
