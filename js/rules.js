/**
 * 传统中国象棋 (Xiangqi) 纯逻辑规则引擎
 * 零 DOM 依赖，同时兼容浏览器 ESM 与 Node.js 测试
 */

export const ROWS = 10;
export const COLS = 9;

export const SIDE = {
  RED: 'r',
  BLACK: 'b',
};

export const PIECE_LABELS = {
  r: { K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' },
  b: { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' },
};

export const PIECE_NAMES = {
  r: { K: '帅', A: '仕', E: '相', H: '马', R: '车', C: '炮', P: '兵' },
  b: { K: '将', A: '士', E: '象', H: '马', R: '车', C: '炮', P: '卒' },
};

export const PIECE_ORDER = ['R', 'H', 'C', 'A', 'E', 'P'];

const RED_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const BLACK_NUM = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function opponent(side) {
  return side === SIDE.RED ? SIDE.BLACK : SIDE.RED;
}

export function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

export function inPalace(r, c, side) {
  if (c < 3 || c > 5) return false;
  return side === SIDE.RED ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

export function hasCrossedRiver(r, side) {
  return side === SIDE.RED ? r <= 4 : r >= 5;
}

export function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

export function cloneBoard(board) {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function boardHash(board, turn) {
  let out = '';
  for (let r = 0; r < ROWS; r += 1) {
    let empty = 0;
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (!p) {
        empty += 1;
      } else {
        if (empty > 0) {
          out += empty;
          empty = 0;
        }
        out += p.side === SIDE.RED ? p.type : p.type.toLowerCase();
      }
    }
    if (empty > 0) out += empty;
    if (r < ROWS - 1) out += '/';
  }
  return `${out} ${turn}`;
}

const INITIAL_SETUP = [
  // 黑方
  [0, 0, 'b', 'R'], [0, 1, 'b', 'H'], [0, 2, 'b', 'E'], [0, 3, 'b', 'A'], [0, 4, 'b', 'K'],
  [0, 5, 'b', 'A'], [0, 6, 'b', 'E'], [0, 7, 'b', 'H'], [0, 8, 'b', 'R'],
  [2, 1, 'b', 'C'], [2, 7, 'b', 'C'],
  [3, 0, 'b', 'P'], [3, 2, 'b', 'P'], [3, 4, 'b', 'P'], [3, 6, 'b', 'P'], [3, 8, 'b', 'P'],
  // 红方
  [9, 0, 'r', 'R'], [9, 1, 'r', 'H'], [9, 2, 'r', 'E'], [9, 3, 'r', 'A'], [9, 4, 'r', 'K'],
  [9, 5, 'r', 'A'], [9, 6, 'r', 'E'], [9, 7, 'r', 'H'], [9, 8, 'r', 'R'],
  [7, 1, 'r', 'C'], [7, 7, 'r', 'C'],
  [6, 0, 'r', 'P'], [6, 2, 'r', 'P'], [6, 4, 'r', 'P'], [6, 6, 'r', 'P'], [6, 8, 'r', 'P'],
];

export function createInitialState() {
  const board = createEmptyBoard();
  let nextId = 1;
  for (const [r, c, side, type] of INITIAL_SETUP) {
    board[r][c] = { id: nextId++, side, type };
  }
  const initHash = boardHash(board, SIDE.RED);
  return {
    board,
    turn: SIDE.RED,
    history: [],
    captured: { r: [], b: [] }, // captured.r 为红方吃掉的黑子
    status: 'playing', // 'playing' | 'red_win' | 'black_win' | 'draw'
    endReason: '',
    inCheck: false,
    lastMove: null,
    moveCount: 0,
    noCapturePlies: 0,
    positionCounts: { [initHash]: 1 },
  };
}

export function findKing(board, side) {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'K') {
        return { r, c };
      }
    }
  }
  return null;
}

export function isKingsFacing(board) {
  const rk = findKing(board, SIDE.RED);
  const bk = findKing(board, SIDE.BLACK);
  if (!rk || !bk || rk.c !== bk.c) return false;
  const minR = Math.min(rk.r, bk.r);
  const maxR = Math.max(rk.r, bk.r);
  for (let r = minR + 1; r < maxR; r += 1) {
    if (board[r][rk.c]) return false;
  }
  return true;
}

/**
 * 计算单枚棋子的伪合法走法（暂不考虑自将与将帅照面）
 */
export function getPseudoMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];

  const { side, type } = piece;
  const moves = [];

  const tryPush = (nr, nc) => {
    if (!inBounds(nr, nc)) return;
    const target = board[nr][nc];
    if (!target || target.side !== side) {
      moves.push({ from: { r, c }, to: { r: nr, c: nc } });
    }
  };

  switch (type) {
    case 'K': {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (inPalace(nr, nc, side)) tryPush(nr, nc);
      }
      break;
    }

    case 'A': {
      for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (inPalace(nr, nc, side)) tryPush(nr, nc);
      }
      break;
    }

    case 'E': {
      for (const [dr, dc] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
        const nr = r + dr;
        const nc = c + dc;
        const eyeR = r + dr / 2;
        const eyeC = c + dc / 2;
        if (!inBounds(nr, nc)) continue;
        if (hasCrossedRiver(nr, side)) continue; // 传统象棋相/象不可过河
        if (board[eyeR][eyeC]) continue; // 塞象眼
        tryPush(nr, nc);
      }
      break;
    }

    case 'H': {
      const horseSteps = [
        [-2, -1, -1, 0], [-2, 1, -1, 0],
        [2, -1, 1, 0], [2, 1, 1, 0],
        [-1, -2, 0, -1], [1, -2, 0, -1],
        [-1, 2, 0, 1], [1, 2, 0, 1],
      ];
      for (const [dr, dc, lr, lc] of horseSteps) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        if (board[r + lr][c + lc]) continue; // 蹩马腿
        tryPush(nr, nc);
      }
      break;
    }

    case 'R': {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const target = board[nr][nc];
          if (!target) {
            moves.push({ from: { r, c }, to: { r: nr, c: nc } });
          } else {
            if (target.side !== side) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc } });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'C': {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let nr = r + dr;
        let nc = c + dc;
        let jumped = false;
        while (inBounds(nr, nc)) {
          const target = board[nr][nc];
          if (!jumped) {
            if (!target) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc } });
            } else {
              jumped = true;
            }
          } else if (target) {
            if (target.side !== side) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc } });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'P': {
      const forward = side === SIDE.RED ? -1 : 1;
      tryPush(r + forward, c);
      if (hasCrossedRiver(r, side)) {
        tryPush(r, c - 1);
        tryPush(r, c + 1);
      }
      break;
    }

    default:
      break;
  }

  return moves;
}

export function isSquareAttacked(board, targetR, targetC, attackerSide) {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (!p || p.side !== attackerSide) continue;
      const moves = getPseudoMoves(board, r, c);
      for (const m of moves) {
        if (m.to.r === targetR && m.to.c === targetC) return true;
      }
    }
  }
  return false;
}

export function isInCheck(board, side) {
  const king = findKing(board, side);
  if (!king) return true;
  if (isKingsFacing(board)) return true;
  return isSquareAttacked(board, king.r, king.c, opponent(side));
}

function simulateMoveBoard(board, move) {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c];
  next[move.from.r][move.from.c] = null;
  next[move.to.r][move.to.c] = piece;
  return next;
}

export function getLegalMoves(state, r, c) {
  const piece = state.board[r][c];
  if (!piece || piece.side !== state.turn || state.status !== 'playing') return [];
  const pseudo = getPseudoMoves(state.board, r, c);
  return pseudo.filter((move) => {
    const after = simulateMoveBoard(state.board, move);
    return !isInCheck(after, piece.side);
  });
}

export function getAllLegalMoves(state, side = state.turn) {
  if (state.status !== 'playing') return [];
  const all = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = state.board[r][c];
      if (!p || p.side !== side) continue;
      const pseudo = getPseudoMoves(state.board, r, c);
      for (const move of pseudo) {
        const after = simulateMoveBoard(state.board, move);
        if (!isInCheck(after, side)) {
          all.push(move);
        }
      }
    }
  }
  return all;
}

function fileNumber(c, side) {
  return side === SIDE.RED ? 9 - c : c + 1;
}

function formatNum(n, side) {
  return side === SIDE.RED ? RED_NUM[n] : BLACK_NUM[n];
}

/**
 * 生成标准中文象棋纵线记谱法（如：炮二平五、傌二进三、兵七进一、砲8平5）
 */
export function formatMoveNotation(boardBefore, move) {
  const { r: fr, c: fc } = move.from;
  const { r: tr, c: tc } = move.to;
  const piece = boardBefore[fr][fc];
  if (!piece) return '';

  const { side, type } = piece;
  const glyph = PIECE_LABELS[side][type];

  // 同列同种己方棋子消歧义
  const sameFileRows = [];
  for (let r = 0; r < ROWS; r += 1) {
    const p = boardBefore[r][fc];
    if (p && p.side === side && p.type === type) {
      sameFileRows.push(r);
    }
  }

  let prefix;
  if (sameFileRows.length >= 2) {
    // 站在行棋方视角，靠对方底线的为「前」
    sameFileRows.sort((a, b) => (side === SIDE.RED ? a - b : b - a));
    const idx = sameFileRows.indexOf(fr);
    if (sameFileRows.length === 2) {
      prefix = `${idx === 0 ? '前' : '后'}${glyph}`;
    } else if (sameFileRows.length === 3) {
      const label = idx === 0 ? '前' : idx === 1 ? '中' : '后';
      prefix = `${label}${glyph}`;
    } else {
      prefix = `${formatNum(idx + 1, side)}${glyph}`;
    }
  } else {
    prefix = `${glyph}${formatNum(fileNumber(fc, side), side)}`;
  }

  if (tr === fr) {
    return `${prefix}平${formatNum(fileNumber(tc, side), side)}`;
  }

  const isForward = side === SIDE.RED ? tr < fr : tr > fr;
  const action = isForward ? '进' : '退';
  const diagonalPiece = type === 'H' || type === 'A' || type === 'E';
  const targetStr = diagonalPiece
    ? formatNum(fileNumber(tc, side), side)
    : formatNum(Math.abs(tr - fr), side);

  return `${prefix}${action}${targetStr}`;
}

/**
 * 根据落子记录生成适老提示与语音播报文案
 * 普通走子（未吃子且未将军）返回空字符串，绝不误报「吃」
 */
export function formatMoveAnnouncement(moveEntry, inCheck, mode = 'ai') {
  if (!moveEntry) return { toast: '', voice: '', tone: '' };
  const captured = moveEntry.captured;
  if (captured) {
    const victimName = PIECE_NAMES[captured.side]?.[captured.type] ?? '';
    const prefix =
      mode === 'pvp'
        ? moveEntry.side === SIDE.RED
          ? '红方'
          : '黑方'
        : moveEntry.side === SIDE.BLACK
          ? '黑方'
          : '';
    const base = `${prefix}吃${victimName}`;
    if (inCheck) {
      return {
        toast: `${base}！将军！`,
        voice: `${base}，将军`,
        tone: 'check',
      };
    }
    return {
      toast: `${base}！`,
      voice: base,
      tone: moveEntry.side === SIDE.BLACK && mode === 'ai' ? 'ai-cap' : 'info',
    };
  }
  if (inCheck) {
    return {
      toast: '将军！',
      voice: mode === 'ai' && moveEntry.side === SIDE.BLACK ? '黑方将军' : '将军',
      tone: 'check',
    };
  }
  return { toast: '', voice: '', tone: '' };
}

export function hasAttackingMaterial(board) {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'R' || p.type === 'H' || p.type === 'C' || p.type === 'P') {
        return true;
      }
    }
  }
  return false;
}

export function applyMove(state, move) {
  const boardBefore = state.board;
  const notation = formatMoveNotation(boardBefore, move);
  const board = cloneBoard(boardBefore);
  const moving = board[move.from.r][move.from.c];
  if (!moving) {
    throw new Error(`Invalid move: empty source (${move.from.r},${move.from.c})`);
  }

  const target = board[move.to.r][move.to.c];
  const capturedRecord = target
    ? { id: target.id, side: target.side, type: target.type }
    : null;

  board[move.from.r][move.from.c] = null;
  board[move.to.r][move.to.c] = moving;

  const captured = {
    r: [...state.captured.r],
    b: [...state.captured.b],
  };
  if (capturedRecord) {
    captured[moving.side].push(capturedRecord);
  }

  const nextTurn = opponent(state.turn);
  const noCapturePlies = capturedRecord ? 0 : state.noCapturePlies + 1;
  const hash = boardHash(board, nextTurn);
  const positionCounts = { ...state.positionCounts };
  positionCounts[hash] = (positionCounts[hash] || 0) + 1;

  const moveEntry = {
    from: { r: move.from.r, c: move.from.c },
    to: { r: move.to.r, c: move.to.c },
    side: moving.side,
    pieceId: moving.id,
    type: moving.type,
    captured: capturedRecord,
    notation,
  };

  const nextState = {
    board,
    turn: nextTurn,
    history: [...state.history, moveEntry],
    captured,
    status: 'playing',
    endReason: '',
    inCheck: false,
    lastMove: moveEntry,
    moveCount: state.moveCount + 1,
    noCapturePlies,
    positionCounts,
  };

  const oppKing = findKing(board, nextTurn);
  if (!oppKing) {
    nextState.status = moving.side === SIDE.RED ? 'red_win' : 'black_win';
    nextState.endReason = '绝杀';
    return nextState;
  }

  nextState.inCheck = isInCheck(board, nextTurn);

  const oppMoves = getAllLegalMoves(nextState, nextTurn);
  if (oppMoves.length === 0) {
    nextState.status = moving.side === SIDE.RED ? 'red_win' : 'black_win';
    nextState.endReason = nextState.inCheck ? '绝杀' : '困毙';
    return nextState;
  }

  if (!hasAttackingMaterial(board)) {
    nextState.status = 'draw';
    nextState.endReason = '双方均无进攻子力';
    return nextState;
  }

  if (noCapturePlies >= 120) {
    nextState.status = 'draw';
    nextState.endReason = '60回合无吃子自然限着';
    return nextState;
  }

  if (positionCounts[hash] >= 3) {
    nextState.status = 'draw';
    nextState.endReason = '局面三次重复和棋';
    return nextState;
  }

  return nextState;
}

export function serializeState(state) {
  return JSON.stringify(state);
}

export function deserializeState(raw) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || !Array.isArray(parsed.board) || parsed.board.length !== ROWS) return null;
    if (parsed.board.some((row) => !Array.isArray(row) || row.length !== COLS)) return null;
    if (parsed.turn !== SIDE.RED && parsed.turn !== SIDE.BLACK) return null;
    if (!parsed.captured || !Array.isArray(parsed.captured.r) || !Array.isArray(parsed.captured.b)) return null;
    if (!Array.isArray(parsed.history)) return null;
    if (!parsed.positionCounts || typeof parsed.positionCounts !== 'object') return null;
    if (!findKing(parsed.board, SIDE.RED) || !findKing(parsed.board, SIDE.BLACK)) return null;
    return parsed;
  } catch {
    return null;
  }
}
