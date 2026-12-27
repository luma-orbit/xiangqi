/**
 * 传统中国象棋 AI（适合老人家轻松对弈的三档难度）
 * - 休闲（easy）：走棋自然但留有破绽，老人家容易赢棋体验乐趣
 * - 适中（normal）：2 层搜索 + 1 层吃子静态搜索，有来有往
 * - 高手（hard）：3 层搜索 + 2 层吃子静态搜索，具有一定挑战性
 */

import {
  ROWS,
  COLS,
  SIDE,
  opponent,
  boardHash,
  cloneBoard,
  getAllLegalMoves,
  getPseudoMoves,
  isInCheck,
} from './rules.js';

const MATERIAL = {
  K: 10000,
  R: 900,
  C: 450,
  H: 400,
  A: 200,
  E: 200,
  P: 100,
};

// 红方视角位置加分表（r=0 为敌方底线，r=9 为红方底线），黑方自动上下镜像
const PST = {
  P: [
    [  9,  9,  9, 11, 13, 11,  9,  9,  9],
    [ 39, 49, 64, 74, 78, 74, 64, 49, 39],
    [ 36, 46, 58, 70, 74, 70, 58, 46, 36],
    [ 30, 40, 48, 56, 60, 56, 48, 40, 30],
    [ 22, 30, 36, 40, 44, 40, 36, 30, 22],
    [  7,  0, 12,  0, 16,  0, 12,  0,  7],
    [  0,  0, -2,  0,  6,  0, -2,  0,  0],
    [  0,  0,  0,  0,  0,  0,  0,  0,  0],
    [  0,  0,  0,  0,  0,  0,  0,  0,  0],
    [  0,  0,  0,  0,  0,  0,  0,  0,  0],
  ],
  H: [
    [  4,  8, 16, 12,  4, 12, 16,  8,  4],
    [  8, 22, 30, 24, 18, 24, 30, 22,  8],
    [ 14, 24, 36, 32, 36, 32, 36, 24, 14],
    [ 10, 22, 32, 38, 34, 38, 32, 22, 10],
    [ 10, 22, 28, 32, 34, 32, 28, 22, 10],
    [  8, 18, 24, 28, 24, 28, 24, 18,  8],
    [  4, 10, 20, 20, 16, 20, 20, 10,  4],
    [  0,  6, 14, 14, 12, 14, 14,  6,  0],
    [  0,  2,  8,  6,  2,  6,  8,  2,  0],
    [ -4, -4,  2,  2, -4,  2,  2, -4, -4],
  ],
  C: [
    [  6,  6,  4, 12, 18, 12,  4,  6,  6],
    [  8, 12,  8, 10, 16, 10,  8, 12,  8],
    [  8,  8, 12, 18, 22, 18, 12,  8,  8],
    [  6,  6,  6, 12, 20, 12,  6,  6,  6],
    [  4,  6,  6, 10, 14, 10,  6,  6,  4],
    [  4,  6,  4,  8, 12,  8,  4,  6,  4],
    [  2,  2,  2,  6, 12,  6,  2,  2,  2],
    [  4,  8,  6, 10, 28, 10,  6,  8,  4],
    [  0,  2,  2,  4,  8,  4,  2,  2,  0],
    [  0,  0,  4,  6,  6,  6,  4,  0,  0],
  ],
  R: [
    [ 14, 16, 14, 24, 20, 24, 14, 16, 14],
    [ 18, 22, 22, 28, 26, 28, 22, 22, 18],
    [ 16, 18, 20, 24, 22, 24, 20, 18, 16],
    [ 14, 18, 18, 22, 24, 22, 18, 18, 14],
    [ 14, 20, 18, 24, 24, 24, 18, 20, 14],
    [ 12, 18, 16, 20, 20, 20, 16, 18, 12],
    [  8, 12, 12, 18, 16, 18, 12, 12,  8],
    [  4, 12,  8, 16, 14, 16,  8, 12,  4],
    [  4, 10,  8, 14, 12, 14,  8, 10,  4],
    [ -2,  6,  4, 12,  8, 12,  4,  6, -2],
  ],
  A: [
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  6,  0,  6, 0, 0, 0],
    [ 0, 0, 0,  0, 16,  0, 0, 0, 0],
    [ 0, 0, 0,  8,  0,  8, 0, 0, 0],
  ],
  E: [
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0, 10, 0,  0, 0, 10, 0, 0],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 8, 0,  0, 0, 18, 0,  0, 0, 8],
    [ 0, 0,  0, 0,  0, 0,  0, 0, 0],
    [ 0, 0, 10, 0,  0, 0, 10, 0, 0],
  ],
  K: [
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0,  0,  0,  0, 0, 0, 0],
    [ 0, 0, 0, -6, -8, -6, 0, 0, 0],
    [ 0, 0, 0, -2,  2, -2, 0, 0, 0],
    [ 0, 0, 0,  4, 12,  4, 0, 0, 0],
  ],
};

function evaluateBoard(board, side) {
  let score = 0;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (!p) continue;
      const pr = p.side === SIDE.RED ? r : ROWS - 1 - r;
      const val = MATERIAL[p.type] + (PST[p.type]?.[pr]?.[c] ?? 0);
      score += p.side === side ? val : -val;
    }
  }
  return score;
}

function scoreMoveOrder(board, move) {
  const target = board[move.to.r][move.to.c];
  const moving = board[move.from.r][move.from.c];
  let order = 0;
  if (target) {
    order += 10000 + MATERIAL[target.type] * 10 - MATERIAL[moving.type];
  } else {
    const pr = moving.side === SIDE.RED ? move.to.r : ROWS - 1 - move.to.r;
    const fromR = moving.side === SIDE.RED ? move.from.r : ROWS - 1 - move.from.r;
    const table = PST[moving.type];
    if (table) {
      order += (table[pr][move.to.c] - table[fromR][move.from.c]) * 2;
    }
  }
  return order;
}

function applyFast(board, move) {
  const moving = board[move.from.r][move.from.c];
  const captured = board[move.to.r][move.to.c];
  board[move.from.r][move.from.c] = null;
  board[move.to.r][move.to.c] = moving;
  return { moving, captured };
}

function undoFast(board, move, rec) {
  board[move.from.r][move.from.c] = rec.moving;
  board[move.to.r][move.to.c] = rec.captured;
}

function getCaptureMoves(board, side) {
  const caps = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = board[r][c];
      if (!p || p.side !== side) continue;
      const pseudo = getPseudoMoves(board, r, c);
      for (const m of pseudo) {
        if (!board[m.to.r][m.to.c]) continue;
        const rec = applyFast(board, m);
        const safe = !isInCheck(board, side);
        undoFast(board, m, rec);
        if (safe) caps.push(m);
      }
    }
  }
  caps.sort((a, b) => scoreMoveOrder(board, b) - scoreMoveOrder(board, a));
  return caps;
}

function quiescence(board, qDepth, alpha, beta, turn, deadline) {
  const standPat = evaluateBoard(board, turn);
  if (qDepth <= 0 || Date.now() > deadline) return standPat;
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;

  const caps = getCaptureMoves(board, turn);
  for (const move of caps) {
    const rec = applyFast(board, move);
    const val = -quiescence(board, qDepth - 1, -beta, -alpha, opponent(turn), deadline);
    undoFast(board, move, rec);

    if (val >= beta) return beta;
    if (val > alpha) alpha = val;
    if (Date.now() > deadline) break;
  }
  return alpha;
}

function negamax(board, depth, qDepth, alpha, beta, turn, deadline) {
  if (Date.now() > deadline) {
    return evaluateBoard(board, turn);
  }
  if (depth === 0) {
    return qDepth > 0
      ? quiescence(board, qDepth, alpha, beta, turn, deadline)
      : evaluateBoard(board, turn);
  }

  const moves = getAllLegalMoves({ board, turn, status: 'playing' }, turn);
  if (moves.length === 0) {
    return -50000 - depth * 100;
  }

  moves.sort((a, b) => scoreMoveOrder(board, b) - scoreMoveOrder(board, a));

  let best = -Infinity;
  for (const move of moves) {
    const rec = applyFast(board, move);
    const val = -negamax(board, depth - 1, qDepth, -beta, -alpha, opponent(turn), deadline);
    undoFast(board, move, rec);

    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
    if (Date.now() > deadline) break;
  }
  return best;
}

const PRESETS = {
  easy: { depth: 1, qDepth: 0, jitter: 185, timeMs: 280 },
  normal: { depth: 2, qDepth: 1, jitter: 24, timeMs: 650 },
  hard: { depth: 3, qDepth: 2, jitter: 4, timeMs: 1200 },
};

/**
 * 为指定行棋方选择一步合法走法
 */
export function chooseBestMove(state, aiSide = state.turn, difficulty = 'easy') {
  const moves = getAllLegalMoves({ ...state, turn: aiSide }, aiSide);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const cfg = PRESETS[difficulty] ?? PRESETS.easy;
  const board = cloneBoard(state.board);
  const deadline = Date.now() + cfg.timeMs;
  const counts = state.positionCounts || {};

  moves.sort((a, b) => scoreMoveOrder(board, b) - scoreMoveOrder(board, a));

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const rec = applyFast(board, move);
    let score = -negamax(
      board,
      cfg.depth - 1,
      cfg.qDepth,
      -Infinity,
      Infinity,
      opponent(aiSide),
      deadline
    );

    if (isInCheck(board, opponent(aiSide))) {
      score += 22;
    }

    // 领先时适度惩罚重复局面，避免循环长打
    const hash = boardHash(board, opponent(aiSide));
    const seen = counts[hash] || 0;
    if (seen > 0 && score > 0) {
      score -= seen * 60;
    }

    undoFast(board, move, rec);

    if (cfg.jitter > 0) {
      score += (Math.random() - 0.5) * cfg.jitter;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }

    if (Date.now() > deadline && bestScore > -Infinity) break;
  }

  return bestMove;
}
