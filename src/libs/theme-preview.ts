import { contrastRatio, parseColor, toRgb255 } from "~/libs/theme";
import { GLYPH_ADVANCES, GLYPH_ALPHA, GLYPH_ORIGIN, GLYPH_SIZE } from "~/libs/theme-preview-font";

import type { ColorFormat, ThemeConstraint, ThemeVariable } from "~/libs/theme";

const PADDING = 16;
const LINE_HEIGHT = GLYPH_SIZE;
const SWATCH_WIDTH = 96;
const SWATCH_HEIGHT = 44;
const ROW_HEIGHT = 52;
const LABEL_OFFSET = SWATCH_WIDTH + 12;
const SETTING_HEIGHT = 32;
const BAND_HEIGHT = 40;
const BAND_BODY_HEIGHT = 34;
const SECTION_GAP = 12;
const COLUMN_GAP = 20;
const MAX_ROWS = 64;
const MIN_WIDTH = 360;
const MAX_WIDTH = 900;

const CANVAS_COLOR: [number, number, number] = [24, 24, 28];
const OUTLINE_COLOR: [number, number, number] = [72, 72, 80];
const NAME_COLOR: [number, number, number] = [232, 232, 236];
const VALUE_COLOR: [number, number, number] = [148, 148, 156];
const FAIL_COLOR: [number, number, number] = [255, 128, 128];
const CHECKER_COLORS: [number, number, number][] = [
  [90, 90, 96],
  [46, 46, 52],
];

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

const buildChunk = (type: string, data: Uint8Array): Uint8Array => {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index++) {
    chunk[4 + index] = type.charCodeAt(index);
  }
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (let index = 4; index < chunk.length - 4; index++) {
    crc = CRC_TABLE[(crc ^ chunk[index]) & 0xff] ^ (crc >>> 8);
  }
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
};

const glyphAlpha = Uint8Array.from(atob(GLYPH_ALPHA), (char) => char.charCodeAt(0));

const toGlyphs = (text: string) =>
  Array.from(text, (char) => {
    const index = char.charCodeAt(0) - 32;
    return index >= 0 && index < GLYPH_ADVANCES.length ? index : "?".charCodeAt(0) - 32;
  });

const measure = (text: string) =>
  toGlyphs(text).reduce((total, glyph) => total + GLYPH_ADVANCES[glyph], 0);

const swatch = (value: string | undefined, format: ColorFormat) => {
  const color = parseColor(value ?? "", format);
  return color ? toRgb255(color) : null;
};

export const renderThemePreview = async (
  variables: ThemeVariable[],
  values: Record<string, string>,
  constraints: ThemeConstraint[],
  format: ColorFormat,
): Promise<Uint8Array<ArrayBuffer>> => {
  const shown = variables.slice(0, MAX_ROWS);
  const rows = shown
    .filter((variable) => (variable.kind ?? "color") === "color")
    .map((variable) => {
      const rgb = swatch(values[variable.name], format);
      return {
        name: variable.name,
        rgb,
        value: rgb ? (values[variable.name] ?? "") : "no value",
      };
    });
  const settings = shown
    .filter((variable) => variable.kind === "number" || variable.kind === "enum")
    .map((variable) => ({
      name: variable.name,
      value: values[variable.name] ?? "no value",
    }));

  const bands = constraints
    .filter((constraint) => constraint.type === "contrast")
    .slice(0, MAX_ROWS)
    .map((constraint) => {
      const foreground = parseColor(values[constraint.foreground] ?? "", format);
      const background = parseColor(values[constraint.background] ?? "", format);
      const ratio = foreground && background ? contrastRatio(foreground, background) : null;
      return {
        label: `${constraint.foreground} on ${constraint.background}`,
        foreground: foreground && toRgb255(foreground),
        background: background && toRgb255(background),
        // 基準未満の値が四捨五入で基準ちょうどに見えないよう切り捨てる
        ratio: ratio === null ? "-" : `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`,
        required: `min ${constraint.min}:1`,
        passed: ratio !== null && ratio >= constraint.min,
      };
    });

  const settingOffset =
    Math.max(0, ...settings.map((setting) => measure(setting.name))) + COLUMN_GAP;
  const bandWidth = Math.max(0, ...bands.map((band) => measure(band.label))) + 20;
  const ratioWidth = Math.max(0, ...bands.map((band) => measure(band.ratio)));
  const requiredWidth = Math.max(0, ...bands.map((band) => measure(band.required)));
  const width = Math.min(
    MAX_WIDTH,
    Math.max(
      MIN_WIDTH,
      ...rows.map(
        (row) => PADDING * 2 + LABEL_OFFSET + Math.max(measure(row.name), measure(row.value)),
      ),
      ...settings.map((setting) => PADDING * 2 + settingOffset + measure(setting.value)),
      bands.length === 0
        ? 0
        : PADDING * 2 + bandWidth + ratioWidth + requiredWidth + measure("PASS") + COLUMN_GAP * 3,
    ),
  );
  const settingsTop =
    PADDING + rows.length * ROW_HEIGHT + (rows.length > 0 && settings.length > 0 ? SECTION_GAP : 0);
  const bandsTop =
    settingsTop +
    settings.length * SETTING_HEIGHT +
    (rows.length + settings.length > 0 && bands.length > 0 ? SECTION_GAP : 0);
  const height = bandsTop + bands.length * BAND_HEIGHT + PADDING;

  const pixels = new Uint8Array(width * height * 3);
  for (let index = 0; index < width * height; index++) {
    pixels.set(CANVAS_COLOR, index * 3);
  }

  const fillRect = (
    left: number,
    top: number,
    rectWidth: number,
    rectHeight: number,
    color: [number, number, number],
  ) => {
    for (let y = Math.max(0, top); y < Math.min(height, top + rectHeight); y++) {
      for (let x = Math.max(0, left); x < Math.min(width, left + rectWidth); x++) {
        pixels.set(color, (y * width + x) * 3);
      }
    }
  };

  const fillChecker = (left: number, top: number, rectWidth: number, rectHeight: number) => {
    for (let y = 0; y < rectHeight; y += 6) {
      for (let x = 0; x < rectWidth; x += 6) {
        fillRect(
          left + x,
          top + y,
          Math.min(6, rectWidth - x),
          Math.min(6, rectHeight - y),
          CHECKER_COLORS[((x + y) / 6) % 2],
        );
      }
    }
  };

  const drawText = (text: string, left: number, top: number, color: [number, number, number]) => {
    let origin = left - GLYPH_ORIGIN;
    for (const glyph of toGlyphs(text)) {
      for (let index = 0; index < GLYPH_SIZE * GLYPH_SIZE; index++) {
        const position = glyph * GLYPH_SIZE * GLYPH_SIZE + index;
        const byte = glyphAlpha[position >> 1];
        const alpha = (position % 2 === 0 ? byte >> 4 : byte & 15) / 15;
        const x = origin + (index % GLYPH_SIZE);
        const y = top + Math.floor(index / GLYPH_SIZE);
        if (alpha === 0 || x < 0 || x >= width || y >= height) {
          continue;
        }
        const pixel = (y * width + x) * 3;
        for (let channel = 0; channel < 3; channel++) {
          pixels[pixel + channel] = Math.round(
            pixels[pixel + channel] * (1 - alpha) + color[channel] * alpha,
          );
        }
      }
      origin += GLYPH_ADVANCES[glyph];
    }
  };

  rows.forEach((row, index) => {
    const top = PADDING + index * ROW_HEIGHT;
    fillRect(PADDING - 1, top - 1, SWATCH_WIDTH + 2, SWATCH_HEIGHT + 2, OUTLINE_COLOR);
    if (row.rgb) {
      fillRect(PADDING, top, SWATCH_WIDTH, SWATCH_HEIGHT, row.rgb);
    } else {
      fillChecker(PADDING, top, SWATCH_WIDTH, SWATCH_HEIGHT);
    }
    drawText(row.name, PADDING + LABEL_OFFSET, top - 2, NAME_COLOR);
    drawText(row.value, PADDING + LABEL_OFFSET, top - 2 + LINE_HEIGHT, VALUE_COLOR);
  });

  settings.forEach((setting, index) => {
    const top = settingsTop + index * SETTING_HEIGHT;
    drawText(setting.name, PADDING, top, NAME_COLOR);
    drawText(setting.value, PADDING + settingOffset, top, VALUE_COLOR);
  });

  bands.forEach((band, index) => {
    const top = bandsTop + index * BAND_HEIGHT;
    const textTop = top + (BAND_BODY_HEIGHT - LINE_HEIGHT) / 2;
    fillRect(PADDING - 1, top - 1, bandWidth + 2, BAND_BODY_HEIGHT + 2, OUTLINE_COLOR);
    if (band.background && band.foreground) {
      fillRect(PADDING, top, bandWidth, BAND_BODY_HEIGHT, band.background);
      drawText(band.label, PADDING + 10, textTop, band.foreground);
    } else {
      fillChecker(PADDING, top, bandWidth, BAND_BODY_HEIGHT);
    }
    const ratioRight = PADDING + bandWidth + COLUMN_GAP + ratioWidth;
    drawText(band.ratio, ratioRight - measure(band.ratio), textTop, NAME_COLOR);
    drawText(band.required, ratioRight + COLUMN_GAP, textTop, VALUE_COLOR);
    drawText(
      band.passed ? "PASS" : "FAIL",
      ratioRight + COLUMN_GAP + requiredWidth + COLUMN_GAP,
      textTop,
      band.passed ? NAME_COLOR : FAIL_COLOR,
    );
  });

  const stride = width * 3 + 1;
  const scanlines = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    scanlines.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * stride + 1);
  }
  const compressed = new Uint8Array(
    await new Response(
      new Blob([scanlines]).stream().pipeThrough(new CompressionStream("deflate")),
    ).arrayBuffer(),
  );

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);

  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    buildChunk("IHDR", header),
    buildChunk("IDAT", compressed),
    buildChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
};
