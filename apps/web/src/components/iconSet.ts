import {
  Activity, Anchor, Apple, Archive, Atom, Award, Baby, Bell, Bike, Bird, Book, BookOpen, Bookmark, Box, Brain, Briefcase, Brush, Bug,
  Building2, Calendar, CalendarDays, Camera, Car, Cat, ChartBar, ChartLine, ChartPie, CheckSquare, Circle, CircleCheck, ClipboardCheck,
  ClipboardList, Clock3, Cloud, CloudSun, Code, Coffee, Coins, Compass, Contact, Cpu, CreditCard, Crown, Database, Dices, Dog, DollarSign,
  Dumbbell, File, FileText, Files, Film, Fish, Flag, Flame, FlaskConical, Flower2, Folder, FolderOpen, Footprints, Gamepad2, Gem, Gift,
  Globe, GraduationCap, Grid3x3, Hammer, Handshake, Headphones, Heart, HeartPulse, Hexagon, Home, Hourglass, Image, Infinity, Kanban,
  Key, Landmark, Laptop, Layers, Layout, Leaf, Lightbulb, Link, ListTodo, Lock, Mail, Map, MapPin, Megaphone, MessageCircle, MessageSquare,
  Mic, Microscope, Monitor, Moon, Mountain, Music, Notebook, NotebookPen, Package, Palette, PartyPopper, PawPrint, Pencil, PenTool, Phone,
  PiggyBank, Pill, Pizza, Plane, Presentation, Puzzle, Receipt, Rocket, School, Send, Server, Settings, Shapes, Shield, ShieldCheck,
  ShoppingCart, Smartphone, Smile, Snowflake, Sparkles, Square, Star, Stethoscope, StickyNote, Store, Sun, Table, Tag, Tags, Target,
  Terminal, Timer, Train, Trees, TrendingUp, Triangle, Trophy, Umbrella, Unlock, User, UserCircle, Users, UtensilsCrossed, Video, Wallet,
  Wifi, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CalloutColor } from '@weave/model/types';

/**
 * Line icons a doc can use as its icon (imported one by one, so the rest of the icon library
 * isn't bundled). The key is what's stored on the doc; a few extra search words help the filter.
 */
export const DOC_ICONS: Record<string, { icon: LucideIcon; words?: string }> = {
  FileText: { icon: FileText, words: 'page document' }, File: { icon: File }, Files: { icon: Files }, Folder: { icon: Folder },
  FolderOpen: { icon: FolderOpen }, Book: { icon: Book, words: 'read' }, BookOpen: { icon: BookOpen, words: 'read docs' },
  Bookmark: { icon: Bookmark }, Notebook: { icon: Notebook, words: 'journal' }, NotebookPen: { icon: NotebookPen, words: 'journal write' },
  StickyNote: { icon: StickyNote, words: 'note memo' }, ClipboardList: { icon: ClipboardList, words: 'checklist' },
  ClipboardCheck: { icon: ClipboardCheck, words: 'done' }, ListTodo: { icon: ListTodo, words: 'task todo' },
  CheckSquare: { icon: CheckSquare, words: 'task done' }, CircleCheck: { icon: CircleCheck, words: 'done ok' },
  Calendar: { icon: Calendar, words: 'date plan' }, CalendarDays: { icon: CalendarDays, words: 'date schedule' },
  Clock3: { icon: Clock3, words: 'time' }, Timer: { icon: Timer, words: 'time' }, Hourglass: { icon: Hourglass, words: 'wait' },
  Target: { icon: Target, words: 'goal' }, Flag: { icon: Flag, words: 'milestone' }, Rocket: { icon: Rocket, words: 'launch ship' },
  Lightbulb: { icon: Lightbulb, words: 'idea' }, Sparkles: { icon: Sparkles, words: 'magic new' }, Star: { icon: Star, words: 'favorite' },
  Heart: { icon: Heart, words: 'love' }, Zap: { icon: Zap, words: 'fast lightning' }, Flame: { icon: Flame, words: 'fire hot' },
  Trophy: { icon: Trophy, words: 'win' }, Award: { icon: Award, words: 'prize' }, Gem: { icon: Gem, words: 'diamond' },
  Crown: { icon: Crown }, Gift: { icon: Gift, words: 'present' }, PartyPopper: { icon: PartyPopper, words: 'celebrate party' },
  Briefcase: { icon: Briefcase, words: 'work job' }, Building2: { icon: Building2, words: 'company office' },
  Landmark: { icon: Landmark, words: 'bank government' }, Store: { icon: Store, words: 'shop' },
  ShoppingCart: { icon: ShoppingCart, words: 'shop buy' }, Wallet: { icon: Wallet, words: 'money' },
  CreditCard: { icon: CreditCard, words: 'payment' }, PiggyBank: { icon: PiggyBank, words: 'savings budget' },
  Coins: { icon: Coins, words: 'money' }, DollarSign: { icon: DollarSign, words: 'money price' }, Receipt: { icon: Receipt, words: 'invoice' },
  ChartBar: { icon: ChartBar, words: 'stats report' }, ChartLine: { icon: ChartLine, words: 'stats trend' },
  ChartPie: { icon: ChartPie, words: 'stats' }, TrendingUp: { icon: TrendingUp, words: 'growth' },
  Presentation: { icon: Presentation, words: 'slides whiteboard' }, Kanban: { icon: Kanban, words: 'board' },
  Table: { icon: Table, words: 'database grid' }, Database: { icon: Database, words: 'data' }, Server: { icon: Server },
  Cloud: { icon: Cloud }, Code: { icon: Code, words: 'dev programming' }, Terminal: { icon: Terminal, words: 'shell cli' },
  Bug: { icon: Bug, words: 'issue' }, Cpu: { icon: Cpu, words: 'chip hardware' }, Laptop: { icon: Laptop, words: 'computer' },
  Monitor: { icon: Monitor, words: 'screen' }, Smartphone: { icon: Smartphone, words: 'phone mobile' }, Wifi: { icon: Wifi },
  Globe: { icon: Globe, words: 'web world' }, Link: { icon: Link, words: 'url' }, Lock: { icon: Lock, words: 'private secure' },
  Unlock: { icon: Unlock }, Key: { icon: Key, words: 'password' }, Shield: { icon: Shield, words: 'security' },
  ShieldCheck: { icon: ShieldCheck, words: 'security' }, Settings: { icon: Settings, words: 'gear config' },
  Wrench: { icon: Wrench, words: 'tool fix' }, Hammer: { icon: Hammer, words: 'build tool' }, PenTool: { icon: PenTool, words: 'design' },
  Pencil: { icon: Pencil, words: 'edit write' }, Palette: { icon: Palette, words: 'art design colour' }, Brush: { icon: Brush, words: 'paint' },
  Image: { icon: Image, words: 'picture photo' }, Camera: { icon: Camera, words: 'photo' }, Video: { icon: Video, words: 'film' },
  Film: { icon: Film, words: 'movie' }, Music: { icon: Music, words: 'song' }, Headphones: { icon: Headphones, words: 'audio' },
  Mic: { icon: Mic, words: 'podcast audio' }, Mail: { icon: Mail, words: 'email' }, MessageSquare: { icon: MessageSquare, words: 'chat' },
  MessageCircle: { icon: MessageCircle, words: 'chat' }, Phone: { icon: Phone, words: 'call' }, Send: { icon: Send },
  Bell: { icon: Bell, words: 'notification' }, Megaphone: { icon: Megaphone, words: 'announcement marketing' },
  Users: { icon: Users, words: 'team people' }, User: { icon: User, words: 'person' }, UserCircle: { icon: UserCircle, words: 'profile' },
  Contact: { icon: Contact, words: 'person' }, Handshake: { icon: Handshake, words: 'deal partner' }, Home: { icon: Home, words: 'house' },
  MapPin: { icon: MapPin, words: 'location place' }, Map: { icon: Map }, Compass: { icon: Compass, words: 'direction explore' },
  Plane: { icon: Plane, words: 'travel trip' }, Train: { icon: Train, words: 'travel' }, Car: { icon: Car, words: 'travel drive' },
  Bike: { icon: Bike, words: 'cycle' }, Mountain: { icon: Mountain, words: 'outdoors' }, Trees: { icon: Trees, words: 'nature forest' },
  Leaf: { icon: Leaf, words: 'nature plant' }, Flower2: { icon: Flower2, words: 'nature' }, Sun: { icon: Sun, words: 'day' },
  Moon: { icon: Moon, words: 'night' }, CloudSun: { icon: CloudSun, words: 'weather' }, Snowflake: { icon: Snowflake, words: 'winter' },
  Umbrella: { icon: Umbrella, words: 'rain' }, Coffee: { icon: Coffee }, Pizza: { icon: Pizza, words: 'food' },
  Apple: { icon: Apple, words: 'food fruit' }, UtensilsCrossed: { icon: UtensilsCrossed, words: 'food recipe' },
  GraduationCap: { icon: GraduationCap, words: 'study school learn' }, School: { icon: School, words: 'education' },
  FlaskConical: { icon: FlaskConical, words: 'experiment science' }, Microscope: { icon: Microscope, words: 'research science' },
  Atom: { icon: Atom, words: 'science physics' }, Brain: { icon: Brain, words: 'think mind' }, Puzzle: { icon: Puzzle, words: 'piece' },
  Gamepad2: { icon: Gamepad2, words: 'game play' }, Dices: { icon: Dices, words: 'game random' }, Anchor: { icon: Anchor },
  Box: { icon: Box, words: 'package' }, Package: { icon: Package, words: 'box delivery' }, Archive: { icon: Archive },
  Tag: { icon: Tag, words: 'label' }, Tags: { icon: Tags, words: 'labels' }, Layers: { icon: Layers, words: 'stack' },
  Layout: { icon: Layout, words: 'design' }, Grid3x3: { icon: Grid3x3, words: 'grid' }, Shapes: { icon: Shapes },
  Circle: { icon: Circle }, Square: { icon: Square }, Triangle: { icon: Triangle }, Hexagon: { icon: Hexagon },
  Infinity: { icon: Infinity, words: 'loop' }, Activity: { icon: Activity, words: 'pulse health' },
  HeartPulse: { icon: HeartPulse, words: 'health' }, Stethoscope: { icon: Stethoscope, words: 'health medical doctor' },
  Pill: { icon: Pill, words: 'health medicine' }, Dumbbell: { icon: Dumbbell, words: 'fitness gym' },
  Footprints: { icon: Footprints, words: 'walk steps' }, Baby: { icon: Baby, words: 'child' }, Dog: { icon: Dog, words: 'pet animal' },
  Cat: { icon: Cat, words: 'pet animal' }, Bird: { icon: Bird, words: 'animal' }, Fish: { icon: Fish, words: 'animal' },
  PawPrint: { icon: PawPrint, words: 'pet animal' }, Smile: { icon: Smile, words: 'happy face' },
};

/** Icon colours (the same palette as callouts and the canvas). */
export const ICON_COLORS: CalloutColor[] = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

/** CSS colour for an icon colour name (unknown names fall back to the default text colour). */
export const iconColor = (c: string) => (ICON_COLORS.includes(c as CalloutColor) ? `var(--c-${c})` : 'currentColor');

/** "ChartLine" → "chart line", for searching. */
export const iconLabel = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z]{2,})(\d)/g, '$1 $2') // "Flower2" → "Flower 2", but "3x3" stays together
    .toLowerCase();
