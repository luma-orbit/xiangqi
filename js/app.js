/**
 * 中国象棋 · 适老清雅版 前端渲染与交互控制器
 */

import {
  ROWS,
  COLS,
  SIDE,
  PIECE_LABELS,
  PIECE_NAMES,
  PIECE_ORDER,
  createInitialState,
  getLegalMoves,
  applyMove,
  formatMoveAnnouncement,
  findKing,
  deserializeState,
} from './rules.js';
import { chooseBestMove } from './ai.js';
import { sound } from './sound.js';

const STORAGE_KEY = 'xiangqi_elder_v1';
const SETTINGS_VERSION = 2;
const MAX_UNDO_STORED = 60;

const CELL = 60;
const PAD_X = 30;
const PAD_Y = 30;
const PIECE_R = 27;
const SVG_NS = 'http://www.w3.org/2000/svg';

const DIFF_LABELS = {
  easy: '休闲',
  normal: '有来有回',
  hard: '高手',
};

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

const ui = {
  svg: document.getElementById('board-svg'),
  modePillText: document.getElementById('mode-pill-text'),
  btnModePill: document.getElementById('btn-mode-pill'),
  btnSoundTop: document.getElementById('btn-sound-top'),
  soundTopLabel: document.getElementById('sound-top-label'),
  btnRulesTop: document.getElementById('btn-rules-top'),

  topEmblem: document.getElementById('top-emblem'),
  topName: document.getElementById('top-name'),
  topTurnPill: document.getElementById('top-turn-pill'),
  capTop: document.getElementById('cap-top'),

  stripBottom: document.getElementById('strip-bottom'),
  bottomEmblem: document.getElementById('bottom-emblem'),
  guideText: document.getElementById('guide-text'),
  capBottom: document.getElementById('cap-bottom'),
  moveCounter: document.getElementById('move-counter'),

  boardToast: document.getElementById('board-toast'),

  deskTurnDot: document.getElementById('desk-turn-dot'),
  deskTurnTitle: document.getElementById('desk-turn-title'),
  deskMoveCounter: document.getElementById('desk-move-counter'),
  deskGuideNote: document.getElementById('desk-guide-note'),
  deskDiffRow: document.getElementById('desk-diff-row'),
  sheetDiffRow: document.getElementById('sheet-diff-row'),
  mobileDiffPills: document.getElementById('mobile-diff-pills'),
  mobilePvpState: document.getElementById('mobile-pvp-state'),
  historyList: document.getElementById('history-list'),
  historyModalList: document.getElementById('history-modal-list'),

  undoBtns: [document.getElementById('dock-undo'), document.getElementById('desk-undo')],
  hintBtns: [document.getElementById('dock-hint'), document.getElementById('desk-hint')],
  restartBtns: [document.getElementById('dock-restart'), document.getElementById('desk-restart')],
  dockSettings: document.getElementById('dock-settings'),
  deskRules: document.getElementById('desk-rules'),
  sheetHistoryBtn: document.getElementById('sheet-history-btn'),
  sheetRulesBtn: document.getElementById('sheet-rules-btn'),
  btnConfirmRestart: document.getElementById('btn-confirm-restart'),
  btnGameoverUndo: document.getElementById('btn-gameover-undo'),
  btnGameoverRestart: document.getElementById('btn-gameover-restart'),
  gameoverBadge: document.getElementById('gameover-badge'),
  gameoverTitle: document.getElementById('gameover-title'),
  gameoverDesc: document.getElementById('gameover-desc'),

  settingsModal: document.getElementById('settings-modal'),
  historyModal: document.getElementById('history-modal'),
  restartModal: document.getElementById('restart-modal'),
  rulesModal: document.getElementById('rules-modal'),
  gameoverModal: document.getElementById('gameover-modal'),
};

const defaultSettings = {
  mode: 'ai', // 'ai' | 'pvp'
  difficulty: 'normal', // 'easy' | 'normal' | 'hard'
  sound: true,
  voice: true,
  showHints: true,
  flipped: false,
};

let settings = { ...defaultSettings };
let state = createInitialState();
let undoStack = [];
let selected = null; // { r, c }
let legalMoves = [];
let hintMove = null;
let animMove = null; // { pieceId, from, to }
let aiThinking = false;
let aiTimer = null;
let gameToken = 0;
let toastTimer = null;

function boardX(c) {
  const dc = settings.flipped ? COLS - 1 - c : c;
  return PAD_X + dc * CELL;
}

function boardY(r) {
  const dr = settings.flipped ? ROWS - 1 - r : r;
  return PAD_Y + dr * CELL;
}

function cancelAI() {
  gameToken += 1;
  if (aiTimer) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  aiThinking = false;
}

function showToast(text, variant = 'check', duration = 1150) {
  ui.boardToast.textContent = text;
  ui.boardToast.className = `board-toast ${variant}`;
  void ui.boardToast.offsetWidth;
  ui.boardToast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.boardToast.classList.remove('show');
  }, duration);
}

function saveToStorage() {
  try {
    const trimmedUndo = undoStack.slice(-MAX_UNDO_STORED);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        settingsVersion: SETTINGS_VERSION,
        state,
        undoStack: trimmedUndo,
        settings,
      })
    );
  } catch {
    // 忽略存储空间不足或隐私模式限制
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.settings && typeof data.settings === 'object') {
      settings = {
        ...defaultSettings,
        ...data.settings,
        mode: data.settings.mode === 'pvp' ? 'pvp' : 'ai',
        difficulty: ['easy', 'normal', 'hard'].includes(data.settings.difficulty)
          ? data.settings.difficulty
          : 'normal',
        sound: Boolean(data.settings.sound),
        voice: data.settings.voice !== undefined ? Boolean(data.settings.voice) : true,
        showHints: data.settings.showHints !== false,
        flipped: Boolean(data.settings.flipped),
      };
      // 旧版本存档迁移一次：默认开启语音播报并切换到「有来有回」
      if (data.settingsVersion !== SETTINGS_VERSION) {
        settings.voice = true;
        settings.difficulty = 'normal';
      }
    }
    const restored = deserializeState(data.state);
    if (restored) {
      state = restored;
      undoStack = Array.isArray(data.undoStack)
        ? data.undoStack.map((s) => deserializeState(s)).filter(Boolean)
        : [];
    }
  } catch {
    // 数据损坏时回退到新开局
  }
}

function openModal(modalEl) {
  if (!modalEl) return;
  modalEl.hidden = false;
}

function closeModal(modalEl) {
  if (!modalEl) return;
  modalEl.hidden = true;
}

/* ==================== SVG 棋盘绘制 ==================== */

function buildDefs(svg) {
  const defs = el('defs', {}, svg);

  const boardGrad = el('linearGradient', { id: 'woodBoardGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#f2d9a8' }, boardGrad);
  el('stop', { offset: '55%', 'stop-color': '#e7c587' }, boardGrad);
  el('stop', { offset: '100%', 'stop-color': '#dcb26e' }, boardGrad);

  const ivoryGrad = el('radialGradient', { id: 'ivoryDiscGrad', cx: '34%', cy: '28%', r: '74%' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#fffef8' }, ivoryGrad);
  el('stop', { offset: '68%', 'stop-color': '#f5e4c3' }, ivoryGrad);
  el('stop', { offset: '100%', 'stop-color': '#dcc08d' }, ivoryGrad);

  const pieceShadow = el('filter', { id: 'pieceShadow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs);
  el('feDropShadow', { dx: '0', dy: '2.5', stdDeviation: '2', 'flood-color': '#2e1b0a', 'flood-opacity': '0.38' }, pieceShadow);

  const marker = el('marker', {
    id: 'hintArrowHead',
    viewBox: '0 0 10 10',
    refX: '6.5',
    refY: '5',
    markerWidth: '6.5',
    markerHeight: '6.5',
    orient: 'auto-start-reverse',
  }, defs);
  el('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: '#d97706' }, marker);
}

function drawCornerTicks(parent, x, y, drawLeft, drawRight) {
  const gap = 5;
  const len = 10;
  const stroke = { stroke: '#543519', 'stroke-width': 1.5, fill: 'none', 'stroke-linecap': 'square' };
  if (drawLeft) {
    el('path', { d: `M ${x - gap - len} ${y - gap} H ${x - gap} V ${y - gap - len}`, ...stroke }, parent);
    el('path', { d: `M ${x - gap - len} ${y + gap} H ${x - gap} V ${y + gap + len}`, ...stroke }, parent);
  }
  if (drawRight) {
    el('path', { d: `M ${x + gap + len} ${y - gap} H ${x + gap} V ${y - gap - len}`, ...stroke }, parent);
    el('path', { d: `M ${x + gap + len} ${y + gap} H ${x + gap} V ${y + gap + len}`, ...stroke }, parent);
  }
}

function drawBoardLines(svg) {
  const g = el('g', {}, svg);

  el('rect', { x: 0, y: 0, width: 540, height: 600, rx: 10, fill: 'url(#woodBoardGrad)' }, g);

  // 淡雅木纹
  for (let i = 0; i < 24; i += 1) {
    const y = i * 26 + (i % 3) * 2;
    el('path', {
      d: `M 0 ${y} Q 180 ${y + (i % 2 === 0 ? 4 : -4)} 360 ${y} T 540 ${y + 2}`,
      stroke: 'rgba(110, 68, 28, 0.055)',
      'stroke-width': 1.2,
      fill: 'none',
    }, g);
  }

  const left = PAD_X;
  const right = PAD_X + (COLS - 1) * CELL;
  const top = PAD_Y;
  const bottom = PAD_Y + (ROWS - 1) * CELL;

  // 外框双线
  el('rect', {
    x: left - 7,
    y: top - 7,
    width: right - left + 14,
    height: bottom - top + 14,
    fill: 'none',
    stroke: '#4b2d13',
    'stroke-width': 3.2,
  }, g);

  el('rect', {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    fill: 'none',
    stroke: '#543519',
    'stroke-width': 1.7,
  }, g);

  // 10 条横线
  for (let r = 0; r < ROWS; r += 1) {
    const y = top + r * CELL;
    el('line', { x1: left, y1: y, x2: right, y2: y, stroke: '#543519', 'stroke-width': 1.45 }, g);
  }

  // 9 条竖线（中间 7 条在楚河汉界处断开）
  const riverTop = top + 4 * CELL;
  const riverBot = top + 5 * CELL;
  for (let c = 0; c < COLS; c += 1) {
    const x = left + c * CELL;
    if (c === 0 || c === COLS - 1) {
      el('line', { x1: x, y1: top, x2: x, y2: bottom, stroke: '#543519', 'stroke-width': 1.6 }, g);
    } else {
      el('line', { x1: x, y1: top, x2: x, y2: riverTop, stroke: '#543519', 'stroke-width': 1.45 }, g);
      el('line', { x1: x, y1: riverBot, x2: x, y2: bottom, stroke: '#543519', 'stroke-width': 1.45 }, g);
    }
  }

  // 九宫斜线
  const palaces = [
    [0, 3, 2, 5], [0, 5, 2, 3],
    [7, 3, 9, 5], [7, 5, 9, 3],
  ];
  for (const [r1, c1, r2, c2] of palaces) {
    el('line', {
      x1: left + c1 * CELL,
      y1: top + r1 * CELL,
      x2: left + c2 * CELL,
      y2: top + r2 * CELL,
      stroke: '#543519',
      'stroke-width': 1.45,
    }, g);
  }

  // 炮位 / 兵位十字花角标
  const ticks = [
    [2, 1], [2, 7], [7, 1], [7, 7],
    [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
    [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
  ];
  for (const [r, c] of ticks) {
    drawCornerTicks(g, left + c * CELL, top + r * CELL, c > 0, c < COLS - 1);
  }

  // 楚河汉界文字
  const riverY = top + 4.5 * CELL + 1;
  const riverTextStyle = {
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    fill: '#5c3818',
    'font-size': 31,
    'font-weight': 700,
    'font-family': '"Kaiti SC", "STKaiti", "Noto Serif SC", "PingFang SC", serif',
    'letter-spacing': '0.18em',
    opacity: 0.88,
  };
  const leftLabel = settings.flipped ? '漢 界' : '楚 河';
  const rightLabel = settings.flipped ? '楚 河' : '漢 界';
  const t1 = el('text', { x: left + 2 * CELL, y: riverY, ...riverTextStyle }, g);
  t1.textContent = leftLabel;
  const t2 = el('text', { x: left + 6 * CELL, y: riverY, ...riverTextStyle }, g);
  t2.textContent = rightLabel;
}

function drawBrackets(parent, x, y, color, radius = PIECE_R + 3, len = 10) {
  const stroke = { stroke: color, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' };
  el('path', { d: `M ${x - radius} ${y - radius + len} V ${y - radius} H ${x - radius + len}`, ...stroke }, parent);
  el('path', { d: `M ${x + radius - len} ${y - radius} H ${x + radius} V ${y - radius + len}`, ...stroke }, parent);
  el('path', { d: `M ${x - radius} ${y + radius - len} V ${y + radius} H ${x - radius + len}`, ...stroke }, parent);
  el('path', { d: `M ${x + radius - len} ${y + radius} H ${x + radius} V ${y + radius - len}`, ...stroke }, parent);
}

function drawLastMoveAndHint(svg) {
  const g = el('g', {}, svg);

  if (state.lastMove) {
    const fx = boardX(state.lastMove.from.c);
    const fy = boardY(state.lastMove.from.r);
    const tx = boardX(state.lastMove.to.c);
    const ty = boardY(state.lastMove.to.r);
    el('circle', {
      cx: fx,
      cy: fy,
      r: 8.5,
      fill: 'rgba(180, 83, 9, 0.25)',
      stroke: '#b45309',
      'stroke-width': 2.2,
      'stroke-dasharray': '4 3',
    }, g);
    drawBrackets(g, tx, ty, '#b45309', PIECE_R + 3.2, 11);
  }

  if (hintMove) {
    const fx = boardX(hintMove.from.c);
    const fy = boardY(hintMove.from.r);
    const tx = boardX(hintMove.to.c);
    const ty = boardY(hintMove.to.r);

    el('circle', {
      cx: fx,
      cy: fy,
      r: PIECE_R + 4.5,
      fill: 'none',
      stroke: '#d97706',
      'stroke-width': 3.5,
      'stroke-dasharray': '7 4',
    }, g);
    el('circle', {
      cx: tx,
      cy: ty,
      r: 14,
      fill: 'rgba(245, 158, 11, 0.28)',
      stroke: '#d97706',
      'stroke-width': 2.8,
    }, g);

    const dx = tx - fx;
    const dy = ty - fy;
    const dist = Math.hypot(dx, dy) || 1;
    const startPad = PIECE_R * 0.65;
    const endPad = 14;
    el('line', {
      x1: fx + (dx / dist) * startPad,
      y1: fy + (dy / dist) * startPad,
      x2: tx - (dx / dist) * endPad,
      y2: ty - (dy / dist) * endPad,
      stroke: '#d97706',
      'stroke-width': 5,
      'stroke-linecap': 'round',
      'marker-end': 'url(#hintArrowHead)',
      opacity: 0.92,
    }, g);
  }
}

function drawCheckHighlight(svg) {
  if (!state.inCheck || state.status === 'draw') return;
  const kingPos = findKing(state.board, state.turn);
  if (!kingPos) return;
  el('circle', {
    cx: boardX(kingPos.c),
    cy: boardY(kingPos.r),
    r: PIECE_R + 5,
    fill: 'rgba(220, 38, 38, 0.14)',
    stroke: '#dc2626',
    'stroke-width': 3.6,
    class: 'capture-ring',
  }, svg);
}

function drawPieces(svg) {
  const g = el('g', {}, svg);
  let movingNode = null;
  let movingStartTransform = '';

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = state.board[r][c];
      if (!piece) continue;

      const x = boardX(c);
      const y = boardY(r);
      const isSelected = Boolean(selected && selected.r === r && selected.c === c);

      const outer = el('g', { class: 'board-piece' }, g);
      const isAnimated = Boolean(animMove && animMove.pieceId === piece.id);
      if (isAnimated) {
        const dx = boardX(animMove.from.c) - x;
        const dy = boardY(animMove.from.r) - y;
        outer.classList.add('is-moving');
        movingStartTransform = `translate(${dx}px, ${dy}px)`;
        outer.style.transform = movingStartTransform;
        movingNode = outer;
      }

      if (isSelected) {
        el('circle', {
          cx: x,
          cy: y,
          r: PIECE_R + 5.5,
          fill: 'rgba(245, 158, 11, 0.28)',
          stroke: '#d97706',
          'stroke-width': 3.2,
        }, outer);
      }

      const body = el('g', {
        transform: isSelected ? `translate(${x} ${y}) scale(1.07) translate(${-x} ${-y})` : '',
        filter: 'url(#pieceShadow)',
      }, outer);

      const mainColor = piece.side === SIDE.RED ? '#b91c1c' : '#18202c';
      const innerColor = piece.side === SIDE.RED ? 'rgba(185, 28, 28, 0.56)' : 'rgba(24, 32, 44, 0.52)';

      // 木边底座厚度感
      el('circle', {
        cx: x,
        cy: y + 2.2,
        r: PIECE_R,
        fill: piece.side === SIDE.RED ? '#822019' : '#1f2937',
      }, body);

      // 棋子正面
      el('circle', {
        cx: x,
        cy: y,
        r: PIECE_R,
        fill: 'url(#ivoryDiscGrad)',
        stroke: mainColor,
        'stroke-width': 2.5,
      }, body);

      // 内圈刻线
      el('circle', {
        cx: x,
        cy: y,
        r: PIECE_R - 4.2,
        fill: 'none',
        stroke: innerColor,
        'stroke-width': 1.25,
      }, body);

      // 大号高清汉字
      const t = el('text', {
        x,
        y: y + 1,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: mainColor,
        'font-size': 34,
        'font-weight': 800,
        'font-family': '"Kaiti SC", "STKaiti", "Noto Serif SC", "PingFang SC", serif',
      }, body);
      t.textContent = PIECE_LABELS[piece.side][piece.type];
    }
  }

  if (movingNode && movingStartTransform) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        movingNode.style.transform = 'translate(0px, 0px)';
      });
    });
  }
}

function drawMoveIndicators(svg) {
  if (!settings.showHints || !selected || legalMoves.length === 0) return;
  const g = el('g', { style: 'pointer-events: none;' }, svg);

  for (const move of legalMoves) {
    const x = boardX(move.to.c);
    const y = boardY(move.to.r);
    const target = state.board[move.to.r][move.to.c];

    if (target) {
      el('circle', {
        cx: x,
        cy: y,
        r: PIECE_R + 3.2,
        fill: 'rgba(220, 38, 38, 0.14)',
        stroke: '#dc2626',
        'stroke-width': 3.5,
        class: 'capture-ring',
      }, g);
    } else {
      el('circle', {
        cx: x,
        cy: y,
        r: 9.8,
        fill: '#16a34a',
        stroke: '#ffffff',
        'stroke-width': 2.6,
        opacity: 0.94,
      }, g);
    }
  }
}

function drawHitTargets(svg) {
  const g = el('g', {}, svg);
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const rect = el('rect', {
        x: boardX(c) - CELL / 2,
        y: boardY(r) - CELL / 2,
        width: CELL,
        height: CELL,
        class: 'piece-hit',
        'data-r': r,
        'data-c': c,
      }, g);
      rect.addEventListener('click', () => handleCellClick(r, c));
    }
  }
}

function renderBoard() {
  ui.svg.innerHTML = '';
  buildDefs(ui.svg);
  drawBoardLines(ui.svg);
  drawLastMoveAndHint(ui.svg);
  drawCheckHighlight(ui.svg);
  drawPieces(ui.svg);
  drawMoveIndicators(ui.svg);
  drawHitTargets(ui.svg);
  animMove = null;
}

/* ==================== 吃子与界面状态渲染 ==================== */

function renderCapturedStrip(container, capturedList, maxGlyphs = 4) {
  container.innerHTML = '';
  if (!capturedList || capturedList.length === 0) return;

  const sorted = [...capturedList].sort(
    (a, b) => PIECE_ORDER.indexOf(a.type) - PIECE_ORDER.indexOf(b.type)
  );
  const shown = sorted.slice(0, maxGlyphs);
  for (const p of shown) {
    const span = document.createElement('span');
    span.className = `cap-glyph ${p.side}`;
    span.textContent = PIECE_LABELS[p.side][p.type];
    container.appendChild(span);
  }
  const count = document.createElement('span');
  count.className = 'cap-count-text';
  count.textContent = `吃${capturedList.length}子`;
  container.appendChild(count);
}

function buildGuidanceText() {
  if (state.status === 'red_win') return `红方胜（${state.endReason}）`;
  if (state.status === 'black_win') return `黑方胜（${state.endReason}）`;
  if (state.status === 'draw') return `和棋（${state.endReason}）`;

  if (settings.mode === 'ai' && state.turn === SIDE.BLACK) {
    return aiThinking ? '电脑思考中，请稍候…' : '轮到电脑走棋';
  }

  if (state.inCheck) {
    return '被将军了，请应将！';
  }

  if (selected) {
    const p = state.board[selected.r][selected.c];
    if (p) {
      const name = PIECE_NAMES[p.side][p.type];
      if (legalMoves.length === 0) return `「${name}」无路可走`;
      return settings.showHints
        ? `已选「${name}」，点绿点落子`
        : `已选「${name}」，点目标格落子`;
    }
  }

  if (settings.mode === 'ai') return '轮到您走棋';
  return state.turn === SIDE.RED ? '轮到红方走棋' : '轮到黑方走棋';
}

function renderHistory(container) {
  if (state.history.length === 0) {
    container.textContent = '尚未落子。';
    return;
  }
  container.innerHTML = '';
  const totalPairs = Math.ceil(state.history.length / 2);
  const startPair = container === ui.historyList ? Math.max(0, totalPairs - 10) : 0;

  for (let i = startPair; i < totalPairs; i += 1) {
    const redMove = state.history[i * 2];
    const blackMove = state.history[i * 2 + 1];
    const pair = document.createElement('span');
    pair.className = 'history-pair';

    const num = document.createElement('span');
    num.className = 'history-num';
    num.textContent = `${i + 1}.`;
    pair.appendChild(num);

    if (redMove) {
      const rm = document.createElement('span');
      rm.className = 'move-r';
      rm.textContent = redMove.notation;
      pair.appendChild(rm);
    }
    if (blackMove) {
      const bm = document.createElement('span');
      bm.className = 'move-b';
      bm.textContent = blackMove.notation;
      pair.appendChild(bm);
    }
    container.appendChild(pair);
  }
  container.scrollTop = container.scrollHeight;
}

function syncUI() {
  // 模式角标
  ui.modePillText.textContent =
    settings.mode === 'ai' ? `人机 · ${DIFF_LABELS[settings.difficulty]}` : '双人同屏';

  // 顶部声音按钮
  ui.btnSoundTop.classList.toggle('is-muted', !settings.sound);
  ui.soundTopLabel.textContent = settings.sound ? '声音开' : '已静音';

  // 棋盘上下方身份条
  const topSide = settings.flipped ? SIDE.RED : SIDE.BLACK;
  const botSide = settings.flipped ? SIDE.BLACK : SIDE.RED;

  ui.topEmblem.className = `emblem ${topSide}`;
  ui.topEmblem.textContent = topSide === SIDE.BLACK ? '將' : '帥';
  ui.topName.textContent =
    settings.mode === 'ai' && topSide === SIDE.BLACK
      ? '电脑 · 黑方'
      : topSide === SIDE.BLACK
        ? '黑方'
        : '红方';

  ui.bottomEmblem.className = `emblem ${botSide}`;
  ui.bottomEmblem.textContent = botSide === SIDE.RED ? '帥' : '將';

  const topIsActive = state.status === 'playing' && state.turn === topSide;
  if (topIsActive && aiThinking && settings.mode === 'ai') {
    ui.topTurnPill.hidden = false;
    ui.topTurnPill.textContent = '思考中…';
    ui.topTurnPill.classList.add('thinking');
  } else if (topIsActive && settings.mode === 'pvp') {
    ui.topTurnPill.hidden = false;
    ui.topTurnPill.textContent = '行棋中';
    ui.topTurnPill.classList.remove('thinking');
  } else {
    ui.topTurnPill.hidden = true;
  }

  const maxCap = window.innerWidth >= 880 ? 5 : 4;
  renderCapturedStrip(ui.capTop, state.captured[topSide], maxCap);
  renderCapturedStrip(ui.capBottom, state.captured[botSide], 3);

  const guidance = buildGuidanceText();
  ui.guideText.textContent = guidance;
  ui.stripBottom.classList.toggle('is-check', state.status === 'playing' && state.inCheck);

  const rounds = Math.ceil(state.moveCount / 2);
  ui.moveCounter.textContent = `第 ${rounds} 回合`;
  ui.deskMoveCounter.textContent = `第 ${rounds} 回合`;

  // 桌面侧栏状态
  ui.deskTurnDot.className = `turn-dot ${state.turn}`;
  if (state.status !== 'playing') {
    ui.deskTurnTitle.textContent =
      state.status === 'red_win'
        ? '红方获胜'
        : state.status === 'black_win'
          ? '黑方获胜'
          : '本局和棋';
  } else {
    ui.deskTurnTitle.textContent = state.turn === SIDE.RED ? '红方走棋' : '黑方走棋';
  }
  ui.deskGuideNote.textContent = guidance;

  // 按钮可用态
  const canUndo = undoStack.length > 0;
  for (const btn of ui.undoBtns) btn.disabled = !canUndo;

  const canHint =
    state.status === 'playing' &&
    !aiThinking &&
    !(settings.mode === 'ai' && state.turn === SIDE.BLACK);
  for (const btn of ui.hintBtns) btn.disabled = !canHint;

  // 模式/难度高亮与隐藏
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === settings.mode);
  });
  document.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.diff === settings.difficulty);
  });
  ui.deskDiffRow.hidden = settings.mode !== 'ai';
  ui.sheetDiffRow.hidden = settings.mode !== 'ai';
  if (ui.mobileDiffPills) ui.mobileDiffPills.hidden = settings.mode !== 'ai';
  if (ui.mobilePvpState) ui.mobilePvpState.hidden = settings.mode === 'ai';

  // 开关同步
  document.querySelectorAll('[data-setting]').forEach((input) => {
    input.checked = Boolean(settings[input.dataset.setting]);
  });

  renderHistory(ui.historyList);
  renderHistory(ui.historyModalList);
}

/* ==================== 交互逻辑 ==================== */

function presentGameOver() {
  const { status, endReason } = state;
  if (status === 'playing') return;

  let badge = '终局';
  let badgeClass = 'gameover-badge';
  let title = '本局结束';
  let desc = endReason;
  let allowUndoRetry = false;

  if (status === 'draw') {
    badge = '和棋';
    title = '势均力敌，本局和棋！';
    desc = `${endReason}。`;
    sound.playDraw();
    sound.speak('本局和棋');
  } else if (settings.mode === 'ai') {
    if (status === 'red_win') {
      badge = '恭喜';
      title = '您赢啦！';
      desc = `${endReason}，棋艺高超！`;
      sound.playWin();
      sound.speak('恭喜您赢了');
    } else {
      badge = '再接再厉';
      badgeClass = 'gameover-badge lose';
      title = '电脑赢了这局';
      desc = `${endReason}。您可以悔棋重试，或者再来一局。`;
      allowUndoRetry = undoStack.length > 0;
      sound.playLose();
      sound.speak('棋差一招，再接再厉');
    }
  } else {
    badge = '恭喜';
    title = status === 'red_win' ? '红方获胜！' : '黑方获胜！';
    desc = `${endReason}，精彩对局！`;
    sound.playWin();
    sound.speak(status === 'red_win' ? '红方获胜' : '黑方获胜');
  }

  ui.gameoverBadge.textContent = badge;
  ui.gameoverBadge.className = badgeClass;
  ui.gameoverTitle.textContent = title;
  ui.gameoverDesc.textContent = desc;
  ui.btnGameoverUndo.hidden = !allowUndoRetry;

  setTimeout(() => {
    if (state.status !== 'playing') openModal(ui.gameoverModal);
  }, 420);
}

function performMove(move) {
  undoStack.push(state);
  const movingPiece = state.board[move.from.r][move.from.c];
  animMove = movingPiece ? { pieceId: movingPiece.id, from: move.from, to: move.to } : null;

  state = applyMove(state, move);
  selected = null;
  legalMoves = [];
  hintMove = null;

  if (state.status !== 'playing') {
    if (state.status === 'red_win' || state.status === 'black_win') {
      showToast(state.endReason === '困毙' ? '困毙！' : '绝杀！', 'win', 1500);
    } else {
      showToast('和棋', 'info', 1400);
    }
  } else {
    const ann = formatMoveAnnouncement(state.lastMove, state.inCheck, settings.mode);
    if (state.inCheck) {
      sound.playCheck();
    } else if (state.lastMove?.captured) {
      sound.playCapture();
    } else {
      sound.playMove();
    }
    if (ann.voice) sound.speak(ann.voice);
    if (ann.toast) {
      showToast(ann.toast, ann.tone || 'info', state.inCheck ? 1300 : 950);
    }
  }

  saveToStorage();
  renderBoard();
  syncUI();

  if (state.status !== 'playing') {
    presentGameOver();
    return;
  }

  if (settings.mode === 'ai' && state.turn === SIDE.BLACK) {
    scheduleAIMove();
  }
}

function scheduleAIMove() {
  cancelAI();
  aiThinking = true;
  const myToken = gameToken;
  syncUI();

  aiTimer = setTimeout(() => {
    if (myToken !== gameToken || state.status !== 'playing' || state.turn !== SIDE.BLACK) return;
    const aiMove = chooseBestMove(state, SIDE.BLACK, settings.difficulty);
    if (myToken !== gameToken) return;
    aiThinking = false;
    aiTimer = null;
    if (aiMove) {
      performMove(aiMove);
    } else {
      syncUI();
    }
  }, 560);
}

function handleCellClick(r, c) {
  if (state.status !== 'playing' || aiThinking) return;
  if (settings.mode === 'ai' && state.turn === SIDE.BLACK) return;

  const clickedPiece = state.board[r][c];

  // 如果已选中己方棋子，且点击的是合法目标格
  if (selected) {
    const move = legalMoves.find((m) => m.to.r === r && m.to.c === c);
    if (move) {
      performMove(move);
      return;
    }
    // 再次点击同一颗棋子取消选中
    if (selected.r === r && selected.c === c) {
      selected = null;
      legalMoves = [];
      renderBoard();
      syncUI();
      return;
    }
  }

  // 选中己方棋子
  if (clickedPiece && clickedPiece.side === state.turn) {
    sound.playSelect();
    selected = { r, c };
    legalMoves = getLegalMoves(state, r, c);
    hintMove = null;
    renderBoard();
    syncUI();
    return;
  }

  // 点击空白处或无法吃的敌子：取消选中
  if (selected) {
    selected = null;
    legalMoves = [];
    renderBoard();
    syncUI();
  }
}

function handleUndo() {
  if (undoStack.length === 0) return;
  const wasThinking = aiThinking;
  cancelAI();
  closeModal(ui.gameoverModal);

  let stepsToPop = 1;
  if (settings.mode === 'ai' && !wasThinking) {
    if (state.turn === SIDE.RED && undoStack.length >= 2) {
      stepsToPop = 2;
    }
  }

  for (let i = 0; i < stepsToPop && undoStack.length > 0; i += 1) {
    state = undoStack.pop();
  }

  selected = null;
  legalMoves = [];
  hintMove = null;
  animMove = null;

  sound.playUndo();
  showToast('已悔棋', 'info', 900);
  saveToStorage();
  renderBoard();
  syncUI();
}

function handleHint() {
  if (state.status !== 'playing' || aiThinking) return;
  if (settings.mode === 'ai' && state.turn === SIDE.BLACK) return;

  const suggestion = chooseBestMove(state, state.turn, 'normal');
  if (!suggestion) return;

  hintMove = suggestion;
  selected = { r: suggestion.from.r, c: suggestion.from.c };
  legalMoves = getLegalMoves(state, suggestion.from.r, suggestion.from.c);
  sound.playSelect();
  renderBoard();
  syncUI();
}

function restartGame() {
  cancelAI();
  state = createInitialState();
  undoStack = [];
  selected = null;
  legalMoves = [];
  hintMove = null;
  animMove = null;
  closeModal(ui.restartModal);
  closeModal(ui.gameoverModal);
  sound.playMove();
  showToast('新开一局', 'info', 900);
  saveToStorage();
  renderBoard();
  syncUI();
}

function requestRestart() {
  if (state.moveCount === 0 && state.status === 'playing') {
    showToast('已经是开局了', 'info', 900);
    return;
  }
  openModal(ui.restartModal);
}

/* ==================== 事件绑定 ==================== */

function bindEvents() {
  for (const btn of ui.undoBtns) btn.addEventListener('click', handleUndo);
  for (const btn of ui.hintBtns) btn.addEventListener('click', handleHint);
  for (const btn of ui.restartBtns) btn.addEventListener('click', requestRestart);

  ui.btnConfirmRestart.addEventListener('click', restartGame);
  ui.btnGameoverRestart.addEventListener('click', restartGame);
  ui.btnGameoverUndo.addEventListener('click', handleUndo);

  ui.btnModePill.addEventListener('click', () => openModal(ui.settingsModal));
  ui.dockSettings.addEventListener('click', () => openModal(ui.settingsModal));
  ui.btnRulesTop.addEventListener('click', () => openModal(ui.rulesModal));
  ui.deskRules.addEventListener('click', () => openModal(ui.rulesModal));

  ui.sheetHistoryBtn.addEventListener('click', () => {
    closeModal(ui.settingsModal);
    openModal(ui.historyModal);
  });
  ui.sheetRulesBtn.addEventListener('click', () => {
    closeModal(ui.settingsModal);
    openModal(ui.rulesModal);
  });

  ui.btnSoundTop.addEventListener('click', () => {
    settings.sound = !settings.sound;
    sound.enabled = settings.sound;
    sound.voiceEnabled = settings.voice;
    if (settings.sound) sound.playSelect();
    else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    saveToStorage();
    syncUI();
  });

  // 模式切换
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === settings.mode) return;
      settings.mode = nextMode;
      cancelAI();
      saveToStorage();
      syncUI();
      showToast(nextMode === 'ai' ? '已切回人机对弈' : '已切换双人同屏', 'info', 900);
      if (settings.mode === 'ai' && state.status === 'playing' && state.turn === SIDE.BLACK) {
        scheduleAIMove();
      }
    });
  });

  // 难度切换
  document.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDiff = btn.dataset.diff;
      if (nextDiff === settings.difficulty) return;
      settings.difficulty = nextDiff;
      sound.playSelect();
      saveToStorage();
      syncUI();
      showToast(`已切换：${DIFF_LABELS[nextDiff]}`, 'info', 850);
    });
  });

  // 开关切换
  document.querySelectorAll('[data-setting]').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.setting;
      settings[key] = input.checked;
      if (key === 'sound') {
        sound.enabled = settings.sound;
        if (settings.sound) sound.playSelect();
      } else if (key === 'voice') {
        sound.voiceEnabled = settings.voice;
        if (settings.voice) sound.speak('语音播报已开启');
      }
      saveToStorage();
      renderBoard();
      syncUI();
    });
  });

  // 关闭弹窗按钮与遮罩点击
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal(document.getElementById(btn.dataset.close));
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeModal(backdrop);
    });
  });
}

/* ==================== 启动 ==================== */

loadFromStorage();
sound.enabled = settings.sound;
sound.voiceEnabled = settings.voice;
bindEvents();
renderBoard();
syncUI();

// 若刷新页面时恰好轮到人机黑方走棋，则自动续接
if (settings.mode === 'ai' && state.status === 'playing' && state.turn === SIDE.BLACK) {
  scheduleAIMove();
}
