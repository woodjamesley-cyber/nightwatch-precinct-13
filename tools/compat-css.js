// Build-time CSS compatibility for older Android WebView (Chrome < 84/87).
// - Expands `inset` shorthand (Chromium 87+) into top/right/bottom/left.
// - Replaces `:focus-visible` (Chromium 86+) with `:focus` so selector lists stay valid.
// - Emits `.no-flex-gap` fallback margins for flex containers with `gap`
//   (flex gap shipped in Chromium 84; grid gap already works in Chromium 83).
// The inline script in index.html adds `no-flex-gap` to <html> only when the
// browser does not support gaps in flexbox. Modern browsers keep using `gap`.

const FLEX_DISPLAY = /^(inline-)?flex$/;
const GRID_DISPLAY = /^(inline-)?grid$/;
const FLEX_PREFIX = 'html.no-flex-gap ';

// Selectors whose gap comes from another class on the same element, or that
// are hidden by default and shown as flex by another rule.
const MANUAL_FLEX = new Map([
  ['.tile-small', { display: 'flex', dir: 'column', wrap: false }], // also has .tile
  ['.hud-score', { display: 'flex', dir: 'row', wrap: false }],
  ['.obj-next', { display: 'flex', dir: 'row', wrap: false }],
  ['.hud-flags', { display: 'flex', dir: 'row', wrap: false }],
  ['.hud-build', { display: 'flex', dir: 'column', wrap: false }],
  ['.bp-mats', { display: 'flex', dir: 'row', wrap: false }],
  ['.bp-aim', { display: 'flex', dir: 'row', wrap: false }],
  ['.touch-buildbar', { display: 'flex', dir: 'row', wrap: false }],
]);

// Row flex containers with a child that uses `margin-left: auto`. Use a
// right margin on all but the last child so auto margins keep working.
const ROW_RIGHT_FALLBACK = new Set(['.room-player', '.vit-nums']);

function splitTopLevel(text, separator) {
  const out = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && c === separator) {
      out.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(text.slice(start).trim());
  return out.filter(Boolean);
}

function splitValues(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && /\s/.test(c)) {
      if (i > start) parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  if (start < value.length) parts.push(value.slice(start));
  return parts;
}

function selectorParts(selector) {
  return splitTopLevel(selector, ',');
}

function subjectOf(selector) {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) start = i + 1;
  }
  return selector.slice(start).trim();
}

function parseGapValue(prop, value) {
  const clean = value.replace(/\s*!important\s*$/i, '').trim();
  if (prop === 'row-gap') return { row: clean, col: null, hasRow: true, hasCol: false };
  if (prop === 'column-gap') return { row: null, col: clean, hasRow: false, hasCol: true };
  const parts = splitValues(clean);
  if (parts.length === 1) return { row: parts[0], col: parts[0], hasRow: true, hasCol: true };
  if (parts.length >= 2) return { row: parts[0], col: parts.slice(1).join(' '), hasRow: true, hasCol: true };
  return { row: null, col: null, hasRow: false, hasCol: false };
}

function parseDirection(value) {
  return /^column/.test(value.trim()) ? 'column' : 'row';
}

function parseWrap(value) {
  return /^wrap/.test(value.trim());
}

function parseDisplay(value) {
  const v = value.trim();
  if (FLEX_DISPLAY.test(v)) return 'flex';
  if (GRID_DISPLAY.test(v)) return 'grid';
  if (v === 'none') return 'none';
  return 'other';
}

function resolveState(exact, subjectState, subject) {
  const manual = MANUAL_FLEX.get(subject);
  let display = exact.display || null;
  const fallback = { ...(manual || {}), ...(subjectState || {}) };
  if (display === 'none' || display === null) {
    if (manual && manual.display === 'flex') display = 'flex';
    else if (subjectState && subjectState.display === 'flex') display = 'flex';
    else if (subjectState && subjectState.display === 'grid') display = 'grid';
  }
  const dir = exact.dir || fallback.dir || 'row';
  const wrap = exact.wrap === true || exact.wrap === false ? exact.wrap : (fallback.wrap === true);
  const rowGap = exact.rowGap != null ? exact.rowGap : (fallback.rowGap != null ? fallback.rowGap : null);
  const colGap = exact.colGap != null ? exact.colGap : (fallback.colGap != null ? fallback.colGap : null);
  return { display, dir, wrap, rowGap, colGap };
}

function kindOf(resolved) {
  if (resolved.display === 'grid') return 'grid';
  if (resolved.display === 'flex') return 'flex';
  return 'other';
}

function modeOf(selector, resolved) {
  const subject = subjectOf(selector);
  if (resolved.dir === 'column') return 'col';
  if (resolved.wrap) return 'wrap';
  if (ROW_RIGHT_FALLBACK.has(subject)) return 'row-right';
  return 'row';
}

function addDecl(list, prop, value) {
  if (value == null) return;
  list.push({ prop, value: String(value) });
}

// Add the declarations that recreate `gap` with child margins for a mode.
// `axes` limits output to the gap axes that changed (or null for all axes).
function marginDeclsFor(mode, resolved, axes) {
  const decls = [];
  if (axes == null || axes.hasCol) {
    if (mode === 'row') addDecl(decls, 'margin-left', resolved.colGap);
    else if (mode === 'row-right') addDecl(decls, 'margin-right', resolved.colGap);
    else if (mode === 'wrap') addDecl(decls, 'margin-right', resolved.colGap);
  }
  if (axes == null || axes.hasRow) {
    if (mode === 'col') addDecl(decls, 'margin-top', resolved.rowGap);
    else if (mode === 'wrap') addDecl(decls, 'margin-bottom', resolved.rowGap);
  }
  return decls;
}

function resetDeclsFor(mode) {
  if (mode === 'row') return [{ prop: 'margin-left', value: '0' }];
  if (mode === 'row-right') return [{ prop: 'margin-right', value: '0' }];
  if (mode === 'col') return [{ prop: 'margin-top', value: '0' }];
  if (mode === 'wrap') return [{ prop: 'margin-right', value: '0' }, { prop: 'margin-bottom', value: '0' }];
  return [];
}

function childSuffixFor(mode) {
  if (mode === 'row') return ' > * + *';
  if (mode === 'row-right') return ' > *:not(:last-child)';
  if (mode === 'col') return ' > * + *';
  return ' > *'; // wrap
}

function emitFallback(rule, selectors, resetModes, marginsBySelector, pc) {
  // Group generated rules by pretty selector form so each part keeps its own margins.
  // selectors: array of selector parts; marginsBySelector: Map(sel -> {mode, decls})
  // resetModes: Map(sel -> Set(mode))
  let anchor = rule;
  for (const sel of selectors) {
    const info = marginsBySelector.get(sel);
    const resets = resetModes.get(sel);
    if (!info && (!resets || !resets.size)) continue;
    const bySuffix = new Map();
    const push = (suffix, decl) => {
      if (!bySuffix.has(suffix)) bySuffix.set(suffix, []);
      bySuffix.get(suffix).push(decl);
    };
    if (resets) {
      for (const mode of resets) {
        const suffix = childSuffixFor(mode);
        for (const d of resetDeclsFor(mode)) push(suffix, d);
      }
    }
    if (info && info.decls.length) {
      const suffix = childSuffixFor(info.mode);
      for (const d of info.decls) push(suffix, d);
    }
    // When switching to wrap from a nowrap mode, cancel non-first child margins.
    if (info && info.mode === 'wrap' && resets && resets.size) {
      if (!bySuffix.has(' > *')) bySuffix.set(' > *', []);
      bySuffix.get(' > *').unshift({ prop: 'margin-left', value: '0' });
    }
    // Merge duplicate suffix rules; resets first, margins after so margins win.
    for (const [suffix, decls] of bySuffix) {
      const merged = [];
      for (const d of decls) {
        const existing = merged.find((x) => x.prop === d.prop);
        if (existing) existing.value = d.value;
        else merged.push({ ...d });
      }
      const gen = pc.rule({ selector: `${FLEX_PREFIX}${sel}${suffix}` });
      for (const d of merged) gen.append(pc.decl({ prop: d.prop, value: d.value }));
      anchor.after(gen);
      anchor = gen;
    }
  }
}

function processRule(rule, baseState, mediaState, pc) {
  const decls = [];
  rule.walkDecls((d) => {
    if (d.prop === 'display') decls.push({ type: 'display', value: d.value });
    else if (d.prop === 'flex-direction') decls.push({ type: 'dir', value: d.value });
    else if (d.prop === 'flex-wrap') decls.push({ type: 'wrap', value: d.value });
    else if (d.prop === 'gap' || d.prop === 'row-gap' || d.prop === 'column-gap') {
      decls.push({ type: 'gap', prop: d.prop, value: d.value, parsed: parseGapValue(d.prop, d.value) });
    }
  });
  const gapEvents = decls.filter((d) => d.type === 'gap');
  const hasLayoutDecl = decls.some((d) => d.type !== 'gap');
  if (!gapEvents.length && !hasLayoutDecl) return;

  const parts = selectorParts(rule.selector);
  const resetModes = new Map();
  const marginsBySelector = new Map();
  const isInMedia = rule.parent && rule.parent.type === 'atrule' && rule.parent.name === 'media';
  const ctxMediaState = isInMedia ? mediaState.get(rule.parent) : null;

  for (const sel of parts) {
    const subject = subjectOf(sel);
    const evenSel = (baseState.get(sel) || {});
    const mediaSel = ctxMediaState ? (ctxMediaState.get(sel) || {}) : {};
    const prevExact = isInMedia ? { ...evenSel, ...mediaSel } : { ...evenSel };
    const subjectBase = (baseState.get(subject) || {});
    const prevResolved = resolveState(prevExact, subjectBase, subject);
    const prevKind = kindOf(prevResolved);
    const prevMode = prevKind === 'flex' ? modeOf(sel, prevResolved) : null;

    // Apply this rule's declarations to the exact selector state.
    const nextExact = { ...prevExact };
    for (const d of decls) {
      if (d.type === 'display') nextExact.display = parseDisplay(d.value);
      else if (d.type === 'dir') nextExact.dir = parseDirection(d.value);
      else if (d.type === 'wrap') nextExact.wrap = parseWrap(d.value);
      else if (d.type === 'gap') {
        if (d.parsed.hasRow) nextExact.rowGap = d.parsed.row;
        if (d.parsed.hasCol) nextExact.colGap = d.parsed.col;
      }
    }
    // If the display is hidden by default but known flex (manual/subject), keep
    // the resolved display for gap handling; store the raw display in state.
    const nextResolved = resolveState(nextExact, subjectBase, subject);
    const nextKind = kindOf(nextResolved);
    const nextMode = nextKind === 'flex' ? modeOf(sel, nextResolved) : null;

    const resets = new Set();
    let margins = null;

    const considerGap = () => {
      if (nextKind !== 'flex') {
        if (prevMode) resets.add(prevMode);
        return;
      }
      const modeChanged = prevMode !== nextMode;
      if (modeChanged && prevMode) resets.add(prevMode);
      // If the rule supplies gap values, emit margins for the axes it sets.
      if (gapEvents.length) {
        const axes = { hasRow: false, hasCol: false };
        for (const e of gapEvents) {
          axes.hasRow = axes.hasRow || e.parsed.hasRow;
          axes.hasCol = axes.hasCol || e.parsed.hasCol;
        }
        let d;
        if (nextMode === 'row' || nextMode === 'row-right') {
          d = marginDeclsFor(nextMode, nextResolved, { hasRow: false, hasCol: axes.hasCol });
        } else if (nextMode === 'col') {
          d = marginDeclsFor(nextMode, nextResolved, { hasRow: axes.hasRow, hasCol: false });
        } else {
          d = marginDeclsFor(nextMode, nextResolved, axes);
        }
        if (prevMode === nextMode && !modeChanged) {
          // Same direction: only emit axes changed by this rule.
          margins = { mode: nextMode, decls: d };
        } else {
          margins = { mode: nextMode, decls: marginDeclsFor(nextMode, nextResolved, null) };
        }
      } else if (modeChanged || !prevMode) {
        // No gap declaration but direction/wrap/display changed. Recreate the
        // effective gap with the new direction, or just reset if no gap exists.
        margins = { mode: nextMode, decls: marginDeclsFor(nextMode, nextResolved, null) };
      }
    };
    considerGap();

    // A new rule on a selector can switch between flex-gap rules and grid.
    if (resets.size) resetModes.set(sel, resets);
    if (margins && margins.decls.length) marginsBySelector.set(sel, margins);

    if (isInMedia) {
      let ctx = mediaState.get(rule.parent);
      if (!ctx) { ctx = new Map(); mediaState.set(rule.parent, ctx); }
      ctx.set(sel, nextExact);
    } else {
      baseState.set(sel, nextExact);
    }
  }

  if (!resetModes.size && !marginsBySelector.size) return;
  emitFallback(rule, parts, resetModes, marginsBySelector, pc);
}

export function nightwatchCompatCss() {
  return {
    postcssPlugin: 'nightwatch-compat-css',
    Once(root, helpers) {
      const pc = helpers;
      // 1. Replace :focus-visible so older WebView does not drop whole selector lists.
      root.walkRules((rule) => {
        if (rule.selector.includes(':focus-visible')) {
          rule.selector = rule.selector.replace(/:focus-visible/g, ':focus');
        }
      });
      // 2. Expand inset shorthand.
      root.walkDecls('inset', (decl) => {
        const parts = splitValues(decl.value);
        if (!parts.length) return;
        const [top, right = top, bottom = top, left = right] = parts;
        const mk = (prop, value) => pc.decl({ prop, value, important: decl.important });
        decl.replaceWith(mk('top', top), mk('right', right), mk('bottom', bottom), mk('left', left));
      });
      // 3. Fallback height for aspect-ratio (Chromium < 88) on the replay player.
      if (root.nodes.some((n) => n.type === 'rule' && n.selector === '.aar-player')) {
        const supports = pc.atRule({ name: 'supports', params: 'not (aspect-ratio: 16 / 9)' });
        const playerRule = pc.rule({ selector: '.aar-player' });
        playerRule.append(pc.decl({ prop: 'height', value: '30vh' }));
        supports.append(playerRule);
        root.append(supports);
      }
      // 4. Flex gap -> margin fallback for browsers without flex gap.
      const baseState = new Map();
      const mediaState = new Map();
      const rules = [];
      root.walkRules((rule) => {
        if (rule.parent && rule.parent.type === 'atrule' && rule.parent.name === 'keyframes') return;
        rules.push(rule);
      });
      for (const rule of rules) processRule(rule, baseState, mediaState, pc);
    },
  };
}
