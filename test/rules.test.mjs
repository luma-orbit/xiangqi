import assert from 'node:assert/strict';
import {
  ROWS,
  COLS,
  SIDE,
  createEmptyBoard,
  createInitialState,
  getPseudoMoves,
  getLegalMoves,
  getAllLegalMoves,
  applyMove,
  isKingsFacing,
  formatMoveNotation,
  formatMoveAnnouncement,
  boardHash,
  serializeState,
  deserializeState,
} from '../js/rules.js';
import { chooseBestMove } from '../js/ai.js';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

function makeCustomState(pieces, turn = SIDE.RED) {
  const board = createEmptyBoard();
  let id = 1;
  for (const [r, c, side, type] of pieces) {
    board[r][c] = { id: id++, side, type };
  }
  return {
    board,
    turn,
    history: [],
    captured: { r: [], b: [] },
    status: 'playing',
    endReason: '',
    inCheck: false,
    lastMove: null,
    moveCount: 0,
    noCapturePlies: 0,
    positionCounts: { [boardHash(board, turn)]: 1 },
  };
}

test('开局 32 枚棋子布局完整且红方先行', () => {
  const state = createInitialState();
  let rCount = 0;
  let bCount = 0;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const p = state.board[r][c];
      if (!p) continue;
      if (p.side === SIDE.RED) rCount += 1;
      else bCount += 1;
    }
  }
  assert.equal(rCount, 16);
  assert.equal(bCount, 16);
  assert.equal(state.turn, SIDE.RED);
  assert.equal(state.status, 'playing');
  assert.equal(state.board[9][4].type, 'K');
  assert.equal(state.board[0][4].type, 'K');
  // 开局红方合法走法应为 44 步
  assert.equal(getAllLegalMoves(state, SIDE.RED).length, 44);
});

test('七种棋子基础规则：马腿、象眼、象不过河、炮隔山打牛、兵过河前后、士帅九宫', () => {
  // 马被蹩马腿
  const horseState = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [5, 4, 'r', 'H'],
    [4, 4, 'b', 'P'], // 蹩上方两步
  ]);
  const hMoves = getPseudoMoves(horseState.board, 5, 4).map((m) => `${m.to.r},${m.to.c}`);
  assert.ok(!hMoves.includes('3,3'));
  assert.ok(!hMoves.includes('3,5'));
  assert.ok(hMoves.includes('7,3'));
  assert.ok(hMoves.includes('6,6'));

  // 象不能过河 & 塞象眼
  const elephantState = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [5, 2, 'r', 'E'], // 河界前排
    [6, 3, 'r', 'P'], // 塞右下象眼
  ]);
  const eMoves = getPseudoMoves(elephantState.board, 5, 2).map((m) => `${m.to.r},${m.to.c}`);
  assert.ok(!eMoves.includes('3,0'), '象不能过河');
  assert.ok(!eMoves.includes('3,4'), '象不能过河');
  assert.ok(!eMoves.includes('7,4'), '塞象眼不能飞');
  assert.ok(eMoves.includes('7,0'), '未塞眼可退回底边');

  // 炮：隔山打牛，不隔不能吃
  const cannonState = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [7, 1, 'r', 'C'],
    [4, 1, 'b', 'P'], // 炮架
    [2, 1, 'b', 'R'], // 隔山目标
    [1, 1, 'b', 'H'], // 隔两子不可吃
  ]);
  const cMoves = getPseudoMoves(cannonState.board, 7, 1).map((m) => `${m.to.r},${m.to.c}`);
  assert.ok(!cMoves.includes('4,1'), '炮不能直接吃无炮架的棋子');
  assert.ok(cMoves.includes('2,1'), '炮应能隔一子吃车');
  assert.ok(!cMoves.includes('1,1'), '炮不能隔两子吃马');

  // 兵过河前只能进，过河后可左右不可退
  const pawnBefore = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [6, 4, 'r', 'P'],
    [4, 4, 'r', 'P'],
  ]);
  assert.deepEqual(
    getPseudoMoves(pawnBefore.board, 6, 4).map((m) => `${m.to.r},${m.to.c}`),
    ['5,4']
  );
  const crossedPawn = getPseudoMoves(pawnBefore.board, 4, 4).map((m) => `${m.to.r},${m.to.c}`).sort();
  assert.deepEqual(crossedPawn, ['3,4', '4,3', '4,5']);

  // 士与帅不离九宫
  const palaceState = makeCustomState([
    [7, 4, 'r', 'K'],
    [7, 3, 'r', 'A'],
    [0, 3, 'b', 'K'],
  ]);
  const kMoves = getPseudoMoves(palaceState.board, 7, 4).map((m) => `${m.to.r},${m.to.c}`);
  assert.ok(!kMoves.includes('6,4'), '帅不能出九宫');
  const aMoves = getPseudoMoves(palaceState.board, 7, 3).map((m) => `${m.to.r},${m.to.c}`);
  assert.deepEqual(aMoves, ['8,4']);
});

test('将帅照面过滤与主动送将过滤', () => {
  const state = makeCustomState([
    [9, 4, 'r', 'K'],
    [5, 4, 'r', 'R'], // 唯一挡在中间的车
    [0, 4, 'b', 'K'],
  ]);
  assert.equal(isKingsFacing(state.board), false);
  const rookMoves = getLegalMoves(state, 5, 4);
  // 车只能沿中线上下移动，不能横走导致将帅照面
  assert.ok(rookMoves.every((m) => m.to.c === 4));
  assert.equal(rookMoves.length, 8);
});

test('绝杀与困毙胜负判定', () => {
  // 绝杀：双车底线夹击黑将
  const checkmateSetup = makeCustomState([
    [9, 3, 'r', 'K'],
    [0, 4, 'b', 'K'],
    [1, 0, 'r', 'R'],
    [2, 8, 'r', 'R'],
  ]);
  // 红车从 (2,8) 进到 (0,8) 绝杀
  const afterMate = applyMove(checkmateSetup, { from: { r: 2, c: 8 }, to: { r: 0, c: 8 } });
  assert.equal(afterMate.status, 'red_win');
  assert.equal(afterMate.inCheck, true);
  assert.equal(afterMate.endReason, '绝杀');

  // 标准困毙：黑将 (0,3)，红车 (1,0) 封死第 1 行，红帅 (9,4) 控第 4 列；
  // 红车从 (3,1) 平到 (3,2) 封锁 (0,2)，黑将不被将军但无合法走法
  const trueStale = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [1, 0, 'r', 'R'],
    [3, 1, 'r', 'R'],
  ]);
  const afterStale = applyMove(trueStale, { from: { r: 3, c: 1 }, to: { r: 3, c: 2 } });
  assert.equal(afterStale.inCheck, false);
  assert.equal(afterStale.status, 'red_win');
  assert.equal(afterStale.endReason, '困毙');
});

test('和棋判定：无进攻子力 & 三次重复局面', () => {
  // 仍有过河兵时不应判和
  const noAttackState = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [4, 4, 'r', 'P'],
    [5, 4, 'b', 'P'],
  ]);
  const afterCap = applyMove(noAttackState, { from: { r: 4, c: 4 }, to: { r: 5, c: 4 } });
  assert.equal(afterCap.status, 'playing', '红方仍有过河兵');

  // 红帅吃掉最后一枚进攻子力（双方仅剩将帅士）→ 判和
  const bare = makeCustomState([
    [9, 4, 'r', 'K'],
    [9, 3, 'r', 'A'],
    [0, 3, 'b', 'K'],
    [8, 4, 'b', 'P'],
  ]);
  const drawRes = applyMove(bare, { from: { r: 9, c: 4 }, to: { r: 8, c: 4 } });
  assert.equal(drawRes.status, 'draw');
  assert.equal(drawRes.endReason, '双方均无进攻子力');

  // 三次重复局面和棋
  let s = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [5, 0, 'r', 'R'],
    [4, 8, 'b', 'R'],
  ]);
  // 来回走 2 个完整周期回到初始局面共出现 3 次
  for (let i = 0; i < 2; i += 1) {
    s = applyMove(s, { from: { r: 5, c: 0 }, to: { r: 5, c: 1 } });
    s = applyMove(s, { from: { r: 4, c: 8 }, to: { r: 4, c: 7 } });
    s = applyMove(s, { from: { r: 5, c: 1 }, to: { r: 5, c: 0 } });
    s = applyMove(s, { from: { r: 4, c: 7 }, to: { r: 4, c: 8 } });
  }
  assert.equal(s.status, 'draw');
  assert.equal(s.endReason, '局面三次重复和棋');
});

test('标准中文记谱法（含红黑数字与前后消歧义）', () => {
  const init = createInitialState();
  assert.equal(formatMoveNotation(init.board, { from: { r: 7, c: 7 }, to: { r: 7, c: 4 } }), '炮二平五');
  assert.equal(formatMoveNotation(init.board, { from: { r: 9, c: 7 }, to: { r: 7, c: 6 } }), '傌二进三');
  assert.equal(formatMoveNotation(init.board, { from: { r: 6, c: 2 }, to: { r: 5, c: 2 } }), '兵七进一');
  assert.equal(formatMoveNotation(init.board, { from: { r: 2, c: 7 }, to: { r: 2, c: 4 } }), '砲8平5');

  // 同列双炮消歧义
  const dup = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [6, 4, 'r', 'C'],
    [8, 4, 'r', 'C'],
  ]);
  assert.equal(formatMoveNotation(dup.board, { from: { r: 6, c: 4 }, to: { r: 6, c: 2 } }), '前炮平七');
  assert.equal(formatMoveNotation(dup.board, { from: { r: 8, c: 4 }, to: { r: 8, c: 6 } }), '后炮平三');
});

test('AI 三档难度返回合法走法、能吃白送之车且能主动应将', () => {
  const init = createInitialState();
  for (const diff of ['easy', 'normal', 'hard']) {
    const move = chooseBestMove(init, SIDE.RED, diff);
    assert.ok(move, `${diff} 应返回有效走法`);
    const legals = getLegalMoves(init, move.from.r, move.from.c);
    assert.ok(legals.some((m) => m.to.r === move.to.r && m.to.c === move.to.c), `${diff} 必须合法`);
  }

  // 黑车白送给红车
  const freeRook = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [5, 0, 'r', 'R'],
    [5, 6, 'b', 'R'],
  ]);
  const capMove = chooseBestMove(freeRook, SIDE.RED, 'normal');
  assert.equal(capMove.to.r, 5);
  assert.equal(capMove.to.c, 6);

  // 被将军时必须合法应将
  const inCheckState = makeCustomState([
    [9, 4, 'r', 'K'],
    [0, 3, 'b', 'K'],
    [2, 4, 'b', 'R'],
    [8, 0, 'r', 'R'],
  ]);
  inCheckState.inCheck = true;
  const escape = chooseBestMove(inCheckState, SIDE.RED, 'hard');
  assert.ok(escape);
  const afterEscape = applyMove(inCheckState, escape);
  assert.equal(afterEscape.board.some((row) => row.some((p) => p && p.side === 'r' && p.type === 'K')), true);
});

test('状态序列化与反序列化往返一致', () => {
  let s = createInitialState();
  s = applyMove(s, { from: { r: 7, c: 7 }, to: { r: 7, c: 4 } });
  const restored = deserializeState(serializeState(s));
  assert.ok(restored);
  assert.equal(restored.moveCount, 1);
  assert.equal(restored.turn, SIDE.BLACK);
  assert.equal(restored.lastMove.notation, '炮二平五');
});

test('适老播报文案：区分吃子名称与黑方前缀，普通走子绝不误报「吃」', () => {
  // 普通走子（未吃子且未将军）
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.RED, captured: null }, false, 'ai'),
    { toast: '', voice: '', tone: '' }
  );

  // 玩家（红方）吃黑马
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.RED, captured: { side: SIDE.BLACK, type: 'H' } }, false, 'ai'),
    { toast: '吃马！', voice: '吃马', tone: 'info' }
  );

  // 电脑（黑方）吃红马
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.BLACK, captured: { side: SIDE.RED, type: 'H' } }, false, 'ai'),
    { toast: '黑方吃马！', voice: '黑方吃马', tone: 'ai-cap' }
  );

  // 红方吃黑车并将军
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.RED, captured: { side: SIDE.BLACK, type: 'R' } }, true, 'ai'),
    { toast: '吃车！将军！', voice: '吃车，将军', tone: 'check' }
  );

  // 电脑（黑方）无吃子将军
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.BLACK, captured: null }, true, 'ai'),
    { toast: '将军！', voice: '黑方将军', tone: 'check' }
  );

  // 双人同屏红方吃黑炮
  assert.deepEqual(
    formatMoveAnnouncement({ side: SIDE.RED, captured: { side: SIDE.BLACK, type: 'C' } }, false, 'pvp'),
    { toast: '红方吃炮！', voice: '红方吃炮', tone: 'info' }
  );
});

console.log(`\n全部通过：${passed} 组测试`);
