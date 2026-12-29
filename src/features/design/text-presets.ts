import type { FontId, PageLike, TextBlock } from "./layout-model";
import { motionBounds } from "./editing-geometry";
export const TEXT_CATEGORIES = [
  "Travel",
  "Wedding",
  "Family",
  "Baby",
  "Celebrations",
  "Everyday",
] as const;
export type TextCategory = (typeof TEXT_CATEGORIES)[number];
export type PresetLine = {
  text: string;
  font: FontId;
  fontSize: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
};
export type TextPreset = {
  id: string;
  name: string;
  category: TextCategory;
  lines: readonly PresetLine[];
};
const line = (
  text: string,
  font: FontId,
  fontSize: number,
  color = "#3a2e2a",
  bold = false,
): PresetLine => ({ text, font, fontSize, color, bold });
export const TEXT_PRESETS: readonly TextPreset[] = [
  {
    id: "wander-more",
    name: "Wander more",
    category: "Travel",
    lines: [
      line("Wander more", "caveat", 52, "#42685b"),
      line("WONDER ALWAYS", "montserrat", 16),
    ],
  },
  {
    id: "postcards",
    name: "Postcards",
    category: "Travel",
    lines: [
      line("POSTCARDS", "bebas-neue", 52, "#365985"),
      line("from our favourite places", "lora", 20),
    ],
  },
  {
    id: "wherever-we-go",
    name: "Wherever we go",
    category: "Travel",
    lines: [
      line("Wherever we go", "playfair-display", 40),
      line("a little adventure follows", "quicksand", 18),
    ],
  },
  {
    id: "little-escape",
    name: "A little escape",
    category: "Travel",
    lines: [
      line("A little escape", "dancing-script", 50, "#a96936"),
      line("MEMORIES TO KEEP", "open-sans", 16),
    ],
  },
  {
    id: "forever-us",
    name: "Forever us",
    category: "Wedding",
    lines: [
      line("Forever us", "great-vibes", 54, "#a96936"),
      line("OUR NEXT CHAPTER", "montserrat", 16),
    ],
  },
  {
    id: "love-story",
    name: "Our love story",
    category: "Wedding",
    lines: [
      line("Our love story", "cormorant-garamond", 48),
      line("written in little moments", "dancing-script", 24, "#b2385d"),
    ],
  },
  {
    id: "best-day",
    name: "The best day",
    category: "Wedding",
    lines: [
      line("THE", "raleway", 14),
      line("Best day ever", "playfair-display", 42),
      line("TOGETHER, ALWAYS", "open-sans", 14),
    ],
  },
  {
    id: "just-married",
    name: "Just married",
    category: "Wedding",
    lines: [
      line("JUST MARRIED", "libre-baskerville", 32),
      line("and the adventure begins", "caveat", 26, "#b2385d"),
    ],
  },
  {
    id: "our-people",
    name: "Our people",
    category: "Family",
    lines: [
      line("Our people", "merriweather", 38, "#42685b"),
      line("OUR FAVOURITE PLACE TO BE", "nunito", 15),
    ],
  },
  {
    id: "everyday-magic",
    name: "Everyday magic",
    category: "Family",
    lines: [
      line("Everyday magic", "pacifico", 38, "#b2385d"),
      line("IN THE LITTLE MOMENTS", "poppins", 15),
    ],
  },
  {
    id: "home-together",
    name: "Home is together",
    category: "Family",
    lines: [
      line("HOME", "oswald", 50),
      line("is wherever we are together", "lora", 18, "#42685b"),
    ],
  },
  {
    id: "family-time",
    name: "Family time",
    category: "Family",
    lines: [
      line("Family time", "cormorant-garamond", 48, "#a96936"),
      line("THE GOOD STUFF", "quicksand", 16),
    ],
  },
  {
    id: "hello-world",
    name: "Hello world",
    category: "Baby",
    lines: [
      line("Hello, world", "quicksand", 44, "#365985", true),
      line("our newest little adventure", "caveat", 25),
    ],
  },
  {
    id: "tiny-moments",
    name: "Tiny moments",
    category: "Baby",
    lines: [
      line("Tiny moments", "dancing-script", 50, "#b2385d"),
      line("BIG LOVE", "nunito", 20, "#3a2e2a", true),
    ],
  },
  {
    id: "little-love",
    name: "Little love",
    category: "Baby",
    lines: [
      line("little love", "pacifico", 42, "#a96936"),
      line("YOU ARE OUR EVERYTHING", "poppins", 14),
    ],
  },
  {
    id: "first-chapter",
    name: "The first chapter",
    category: "Baby",
    lines: [
      line("The first chapter", "eb-garamond", 44),
      line("a lifetime of little wonders", "raleway", 17),
    ],
  },
  {
    id: "make-a-wish",
    name: "Make a wish",
    category: "Celebrations",
    lines: [
      line("Make a wish", "caveat", 54, "#b2385d"),
      line("AND KEEP THIS MOMENT", "montserrat", 15),
    ],
  },
  {
    id: "celebrate-us",
    name: "Celebrate us",
    category: "Celebrations",
    lines: [
      line("CELEBRATE", "bebas-neue", 52, "#a96936"),
      line("the moments that make us", "dancing-script", 25),
    ],
  },
  {
    id: "good-times",
    name: "Good times",
    category: "Celebrations",
    lines: [
      line("GOOD TIMES", "oswald", 48, "#365985"),
      line("with our favourite people", "nunito", 19),
    ],
  },
  {
    id: "cheers-to-this",
    name: "Cheers to this",
    category: "Celebrations",
    lines: [
      line("Cheers to this", "playfair-display", 42),
      line("A DAY WORTH REMEMBERING", "open-sans", 14),
    ],
  },
  {
    id: "little-things",
    name: "The little things",
    category: "Everyday",
    lines: [
      line("The little things", "lora", 40, "#42685b"),
      line("turn out to be the big things", "caveat", 25),
    ],
  },
  {
    id: "our-story",
    name: "Our story",
    category: "Everyday",
    lines: [
      line("OUR STORY", "montserrat", 40, "#3a2e2a", true),
      line("one page at a time", "great-vibes", 30, "#b2385d"),
    ],
  },
  {
    id: "life-lately",
    name: "Life lately",
    category: "Everyday",
    lines: [
      line("Life lately", "cormorant-garamond", 50),
      line("ORDINARY DAYS, LOVELY MEMORIES", "raleway", 13),
    ],
  },
  {
    id: "simply-happy",
    name: "Simply happy",
    category: "Everyday",
    lines: [
      line("simply happy", "poppins", 36, "#a96936", true),
      line("more moments like these", "eb-garamond", 22),
    ],
  },
];
/** Make a bounded, editable composition; callers append all boxes in one history entry. */
export function presetTextBlocks(
  preset: TextPreset,
  page: PageLike,
  widthIn = 8,
  ratio = 1,
  makeId = () => crypto.randomUUID(),
): TextBlock[] | null {
  if (
    page.locked ||
    (page.textBlocks?.length ?? 0) + preset.lines.length > 20 ||
    !preset.lines.length
  )
    return null;
  const bounds = motionBounds(page),
    width = Math.min(80, bounds.width),
    heightIn = Math.max(1, widthIn) / Math.max(0.1, ratio);
  const sizes = preset.lines.map((line) =>
    Math.max(8, Math.min(96, (line.fontSize * Math.max(1, widthIn)) / 8)),
  );
  const heights = sizes.map((size) =>
    Math.max(6, (size / (heightIn * 72)) * 180),
  );
  const gap = 1.5,
    total = heights.reduce((a, b) => a + b, 0) + gap * (heights.length - 1),
    scale = Math.min(1, bounds.height / total);
  let y = bounds.y + (bounds.height - total * scale) / 2;
  return preset.lines.map((line, index) => {
    const height = heights[index] * scale;
    const block: TextBlock = {
      id: makeId(),
      text: line.text,
      font: line.font,
      fontSize: Math.max(8, Math.min(96, sizes[index] * scale)),
      color: line.color ?? "#3a2e2a",
      bold: !!line.bold,
      italic: !!line.italic,
      align: "center",
      x: bounds.x + (bounds.width - width) / 2,
      y,
      width,
      height,
      zIndex: 30 + (page.textBlocks?.length ?? 0) + index,
    };
    y += height + gap * scale;
    return block;
  });
}
