#!/usr/bin/env node
/**
 * Zero-dependency Anti-AI-Slop Static Quality Gate (sloplint)
 * Enforces Tier 1 Floor Gates (F01-F10) and Tier 2 Reflex Gates (R01-R07).
 *
 * Usage: node scripts/sloplint.mjs <srcDir> [--strict]
 */

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const targetArg = args.find((a) => !a.startsWith("-")) ?? "frontend/src";
const targetDir = path.resolve(targetArg);

if (!fs.existsSync(targetDir)) {
  console.error(`[sloplint] Target directory not found: ${targetDir}`);
  process.exit(1);
}

const failures = [];
const reflexes = [];

function addFail(gate, file, message) {
  failures.push({ gate, file: path.relative(process.cwd(), file), message });
}

function addReflex(gate, file, message) {
  reflexes.push({ gate, file: path.relative(process.cwd(), file), message });
}

function walk(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function parseHexLuminance(hex) {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = parseHexLuminance(hexA);
  const l2 = parseHexLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

const cssFiles = walk(targetDir, [".css"]);
const codeFiles = walk(targetDir, [".tsx", ".ts"]);
const tsxFiles = walk(targetDir, [".tsx"]);
const allFiles = [...cssFiles, ...codeFiles];

const indexCssPath = cssFiles.find((f) => path.basename(f) === "index.css");
if (!indexCssPath) {
  addFail("F01", targetDir, "Missing index.css with :root design tokens.");
} else {
  const css = fs.readFileSync(indexCssPath, "utf8");
  if (!css.includes(":root")) addFail("F01", indexCssPath, "Missing :root token block.");
  if (!css.includes("@theme inline")) addFail("F01", indexCssPath, "Missing @theme inline Tailwind token mapping.");
  if (!/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/.test(css)) {
    addFail("F05", indexCssPath, "Missing @media (prefers-reduced-motion: reduce) reset.");
  }
  if (!/:focus-visible[\s\S]*?outline\s*:\s*2px\s+solid/.test(css)) {
    addFail("F06", indexCssPath, "Missing :focus-visible 2px solid outline rule.");
  }
  if (!/overflow-x\s*:\s*clip/.test(css)) {
    addFail("F07", indexCssPath, "Missing overflow-x: clip on html/body.");
  }

  // F02: Parse :root hex tokens and validate WCAG 2.1 contrast math
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
  if (rootMatch) {
    const tokens = {};
    for (const m of rootMatch[1].matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g)) {
      tokens[m[1]] = m[2];
    }
    const surfaceKeys = ["--surface-canvas", "--surface-1", "--surface-2", "--surface-3"];
    const surfaces = surfaceKeys.map((k) => [k, tokens[k]]).filter(([, v]) => Boolean(v));
    if (surfaces.length < 4) {
      addFail("F02", indexCssPath, "All 4 stepped surface tokens (--surface-canvas, --surface-1..3) must be defined as hex.");
    } else {
      const checks = [
        ["--text-primary", 7.0],
        ["--text-secondary", 4.5],
        ["--text-muted", 4.5],
        ["--accent-navy", 4.5],
        ["--accent-teal", 4.5],
        ["--signal-positive", 4.5],
        ["--signal-warning", 4.5],
        ["--signal-critical", 4.5],
      ];
      for (const [fgKey, minRatio] of checks) {
        const fg = tokens[fgKey];
        if (!fg) {
          addFail("F02", indexCssPath, `Missing required color token ${fgKey}.`);
          continue;
        }
        for (const [bgKey, bg] of surfaces) {
          const ratio = contrastRatio(fg, bg);
          if (ratio < minRatio) {
            addFail("F02", indexCssPath, `Contrast ${fgKey} (${fg}) on ${bgKey} (${bg}) is ${ratio.toFixed(2)}:1 (< ${minRatio}:1).`);
          }
        }
      }
      if (tokens["--accent-on-solid"] && tokens["--accent-navy"]) {
        const r = contrastRatio(tokens["--accent-on-solid"], tokens["--accent-navy"]);
        if (r < 4.5) addFail("F02", indexCssPath, `Button foreground on --accent-navy is ${r.toFixed(2)}:1 (< 4.5:1).`);
      }
      if (tokens["--accent-on-solid"] && tokens["--accent-teal"]) {
        const r = contrastRatio(tokens["--accent-on-solid"], tokens["--accent-teal"]);
        if (r < 4.5) addFail("F02", indexCssPath, `Button foreground on --accent-teal is ${r.toFixed(2)}:1 (< 4.5:1).`);
      }
    }
  }
}

const slopPaletteRe = /\b(?:bg|text|border|ring|from|to|via)-(?:indigo|violet|purple|fuchsia)-\d{2,3}\b/;
const gradientOrGlowRe = /\bbg-gradient-to-[a-z]+\b|(?:linear|radial|conic)-gradient\(|\bbackdrop-blur\b|\bdrop-shadow-|\bshadow-(?:md|lg|xl|2xl)\b/;
const transitionAllRe = /\btransition-all\b|transition\s*:\s*all\b/;
const overflowHackRe = /\b100vw\b|w-screen\b/;
const emojiRe = /\p{Extended_Pictographic}/u;
const fakeLiveDotRe = /\banimate-ping\b/;
const puffyRadiusRe = /\brounded-(?:xl|2xl|3xl)\b/;
const eyebrowRe = /\buppercase\b[^\n"']*\btracking-(?:wide|wider|widest)\b|\btracking-(?:wide|wider|widest)\b[^\n"']*\buppercase\b/;
const rawSelectRe = /<select\b/;
const coloredLeftBorderRe = /\bborder-l-(?:2|4|8)\b|\bborder-l-(?:accent|signal|tint)-[a-z-]+\b/;
const extraFontSizeRe = /\btext-\[\d+px\]|\btext-(?:lg|xl|2xl|3xl|4xl)\b/;
const unusualCharsRe = /[\u00B7\u2013\u2014\u2018-\u201D\u2022\u2190-\u21FF\u2318]|&(?:ldquo|rdquo|mdash|ndash|middot);/;
const rawHexInTsxRe = /#[0-9a-fA-F]{6}\b/;
const fakeKpiRe = /\b(?:Lorem ipsum|TODO_KPI|FAKE_METRIC)\b/i;

let sawSearchLandmark = false;
let sawDialogElement = false;
let sawPopoverAttr = false;
let sawLivePolite = false;

for (const file of allFiles) {
  const content = fs.readFileSync(file, "utf8");
  const isTsx = file.endsWith(".tsx");

  if (slopPaletteRe.test(content)) {
    addFail("F01", file, "Default LLM slop palette utility (indigo/violet/purple/fuchsia) detected.");
  }
  if (isTsx && rawHexInTsxRe.test(content)) {
    addFail("F01", file, "Hardcoded hex color literal detected inside .tsx; route colors through CSS tokens.");
  }
  if (gradientOrGlowRe.test(content)) {
    addFail("F03", file, "Banned gradient, backdrop-blur, or heavy shadow/glow detected.");
  }
  if (transitionAllRe.test(content)) {
    addFail("F04", file, "Banned transition-all / transition: all detected; name exact properties.");
  }
  if (overflowHackRe.test(content)) {
    addFail("F07", file, "Banned 100vw / w-screen overflow hack detected.");
  }
  if (emojiRe.test(content)) {
    addFail("F08", file, "Decorative emoji detected in source; use geometric SVG icons.");
  }
  if (fakeLiveDotRe.test(content)) {
    addFail("F08", file, "Fake live pulsing dot (animate-ping) detected.");
  }
  if (isTsx && fakeKpiRe.test(content)) {
    addFail("F09", file, "Placeholder KPI or Lorem ipsum detected.");
  }
  if (puffyRadiusRe.test(content)) {
    addReflex("R01", file, "Puffy consumer radius (rounded-xl/2xl/3xl) detected; stay within 2px-6px.");
  }
  if (isTsx && eyebrowRe.test(content)) {
    addReflex("R03", file, "Uppercase tracked eyebrow label detected; use sentence-case SectionHeader.");
  }
  if (isTsx && rawSelectRe.test(content)) {
    addReflex("R04", file, "Raw <select> element detected; use TopLayerSelect (popover='manual').");
  }
  if (coloredLeftBorderRe.test(content)) {
    addReflex("R05", file, "Colored or thick left accent border detected; use flat full-perimeter surfaces.");
  }
  if (isTsx && extraFontSizeRe.test(content)) {
    addReflex("R06", file, "Font size outside strict 3-size scale (text-xs, text-sm, text-base) detected.");
  }
  if (unusualCharsRe.test(content)) {
    addReflex("R07", file, "Unusual punctuation/symbol character detected; use plain ASCII and layout gaps.");
  }

  if (content.includes("<search")) sawSearchLandmark = true;
  if (content.includes("<dialog")) sawDialogElement = true;
  if (content.includes("popover")) sawPopoverAttr = true;
  if (content.includes('aria-live="polite"')) sawLivePolite = true;
}

if (tsxFiles.length > 0) {
  if (!sawSearchLandmark) addFail("F10", targetDir, "Missing semantic <search> landmark in frontend/src.");
  if (!sawDialogElement) addFail("F10", targetDir, "Missing native <dialog> element in frontend/src.");
  if (!sawPopoverAttr) addFail("F10", targetDir, "Missing native popover attribute for top-layer Select.");
  if (!sawLivePolite) addFail("F10", targetDir, 'Missing role="status" aria-live="polite" live announcer.');
}

for (const f of failures) {
  console.error(`[FAIL ${f.gate}] ${f.file}: ${f.message}`);
}
for (const r of reflexes) {
  console.error(`[REFLEX ${r.gate}] ${r.file}: ${r.message}`);
}

const failCount = failures.length;
const reflexCount = reflexes.length;
const clean = failCount === 0 && (!strict || reflexCount === 0);
console.log(`FAIL=${failCount} REFLEX=${reflexCount} STATUS=${clean ? "CLEAN" : "BLOCKED"}`);
process.exit(clean ? 0 : 1);
