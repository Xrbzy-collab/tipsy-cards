'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TipsyRules = require('./public/rules.js');
const { createAvalonManager } = require('./lib/avalon-rooms.js');
const { createUndercoverManager } = require('./lib/undercover-rooms.js');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const CONFIG_PATH = path.resolve(__dirname, 'firebase-applet-config.json');

const MAX_BODY_BYTES = 64 * 1024;
const MAX_ROOMS = 200;
const MAX_PLAYERS = 24;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

/* ---- Firebase Admin (Public Plaza Read + Owner ID Token Verification) ---- */
let adminDb = null;
let adminAuth = null;
try {
  if (fs.existsSync(CONFIG_PATH)) {
    const firebaseConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    if (firebaseConfig.projectId) {
      const { initializeApp, getApps } = require('firebase-admin/app');
      const { getFirestore } = require('firebase-admin/firestore');
      const { getAuth } = require('firebase-admin/auth');
      const adminApp =
        getApps().length > 0 ? getApps()[0] : initializeApp({ projectId: firebaseConfig.projectId });
      adminAuth = getAuth(adminApp);
      if (firebaseConfig.firestoreDatabaseId) {
        adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
      }
    }
  }
} catch (err) {
  console.warn('Firebase Admin init skipped:', err && err.message ? err.message : err);
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts._seconds === 'number') return ts._seconds * 1000;
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

function sanitizePublicRuleSet(id, data) {
  let rawRules = data.rules;
  if (typeof data.rulesJson === 'string') {
    try {
      const parsed = JSON.parse(data.rulesJson);
      if (parsed && typeof parsed === 'object') rawRules = parsed;
    } catch (_) {
      // Fallback to legacy rules or defaults inside normalizeRules
    }
  }
  return {
    id,
    ownerName: typeof data.ownerName === 'string' && data.ownerName.trim() ? data.ownerName.trim() : '牌友',
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : '未命名规则',
    summary: typeof data.summary === 'string' ? data.summary : '',
    rules: TipsyRules.normalizeRules(rawRules),
    isPublic: true,
    likesCount: typeof data.likesCount === 'number' && data.likesCount >= 0 ? Math.floor(data.likesCount) : 0,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt)
  };
}

/* ---- Ephemeral In-Memory Multiplayer Rooms + SSE ---- */
const rooms = new Map();

function makeTokenId(prefix) {
  return prefix + '-' + crypto.randomBytes(5).toString('hex');
}

function clampName(val, fallback, maxLen) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

let avalonManager = null;
let undercoverManager = null;

function generateRoomCode() {
  for (let i = 0; i < 80; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (
      !rooms.has(code) &&
      !(avalonManager && avalonManager.hasRoom(code)) &&
      !(undercoverManager && undercoverManager.hasRoom(code))
    ) {
      return code;
    }
  }
  return null;
}

function pruneOldRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.updatedAt > ROOM_TTL_MS && room.clients.size === 0) {
      rooms.delete(code);
    }
  }
  if (avalonManager) avalonManager.prune();
  if (undercoverManager) undercoverManager.prune();
}

setInterval(pruneOldRooms, 15 * 60 * 1000).unref();

function getCupStepForEntry(room, entry) {
  const rank = entry.card.rank;
  let count = 0;
  for (const item of room.drawHistory) {
    if (item.card.rank === rank) count += 1;
    if (item.id === entry.id) return count;
  }
  return count;
}

function serializeRoom(room) {
  return {
    code: room.code,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    hostId: room.hostId,
    turnMode: room.turnMode,
    ruleSetId: room.ruleSetId,
    ruleSetName: room.ruleSetName,
    rules: room.rules,
    deckCount: room.deck.length,
    drawHistory: room.drawHistory,
    tokens: room.tokens,
    exclusiveOverrides: room.exclusiveOverrides,
    cupOverrides: room.cupOverrides,
    players: room.players.map((p) => ({ id: p.id, name: p.name })),
    currentPlayerIndex: room.currentPlayerIndex,
    eventSeq: room.eventSeq,
    lastEvent: room.lastEvent
  };
}

function broadcastRoom(room) {
  const payload = `event: state\ndata: ${JSON.stringify(serializeRoom(room))}\n\n`;
  for (const res of room.clients) {
    try {
      res.write(payload);
    } catch (_) {
      room.clients.delete(res);
    }
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function touchEvent(room, type, actorName, extra) {
  room.updatedAt = Date.now();
  room.eventSeq += 1;
  room.lastEvent = {
    seq: room.eventSeq,
    type,
    actorName: actorName || '',
    at: room.updatedAt,
    ...(extra || {})
  };
}

function applyRoomAction(room, member, type, payload) {
  const isHost = member.id === room.hostId;
  const p = payload && typeof payload === 'object' ? payload : {};

  if (type === 'draw') {
    if (room.deck.length === 0) {
      return { error: '本局 52 张牌已抽完，请先重新洗牌', status: 409 };
    }
    if (room.turnMode === 'turn' && room.players.length > 0) {
      const current = room.players[room.currentPlayerIndex];
      if (current && current.id !== member.id && !isHost) {
        return { error: `当前轮到「${current.name}」抽牌`, status: 403 };
      }
    }
    const card = room.deck.pop();
    const rule = room.rules[card.rank];
    const seq = room.drawHistory.length + 1;
    const drawerIndexBefore = room.players.findIndex((pl) => pl.id === member.id);
    const entry = {
      id: makeTokenId('draw'),
      seq,
      card,
      drawerName: member.name,
      drawerIndexBefore: drawerIndexBefore >= 0 ? drawerIndexBefore : room.currentPlayerIndex,
      timestamp: Date.now()
    };
    room.drawHistory.push(entry);

    if (rule.tracking === 'consumable') {
      room.tokens.push({
        id: makeTokenId('tok'),
        drawId: entry.id,
        rank: card.rank,
        cardLabel: card.symbol + card.rank,
        cardColor: card.color,
        seq,
        holder: member.name,
        redeemed: false,
        redeemedAt: null
      });
    }

    if (room.players.length > 0) {
      if (room.turnMode === 'turn') {
        room.currentPlayerIndex = (room.currentPlayerIndex + 1) % room.players.length;
      } else {
        const idx = room.players.findIndex((pl) => pl.id === member.id);
        room.currentPlayerIndex = idx >= 0 ? (idx + 1) % room.players.length : 0;
      }
    }

    const cupStep = rule.tracking === 'cup' ? getCupStepForEntry(room, entry) : 0;
    touchEvent(room, 'draw', member.name, {
      cardRank: card.rank,
      cardLabel: card.symbol + card.rank,
      tracking: rule.tracking,
      cupStep
    });
    return { ok: true };
  }

  if (type === 'undo') {
    if (room.drawHistory.length === 0) {
      return { error: '暂无可撤销的抽牌记录', status: 409 };
    }
    const last = room.drawHistory.pop();
    room.deck.push(last.card);
    room.tokens = room.tokens.filter((t) => t.drawId !== last.id);
    delete room.exclusiveOverrides[last.id];
    delete room.cupOverrides[last.id];
    if (room.players.length > 0 && last.drawerIndexBefore >= 0) {
      room.currentPlayerIndex = Math.max(0, Math.min(room.players.length - 1, last.drawerIndexBefore));
    }
    touchEvent(room, 'undo', member.name, { cardLabel: last.card.symbol + last.card.rank });
    return { ok: true };
  }

  if (type === 'reshuffle') {
    room.deck = TipsyRules.createDeck();
    room.drawHistory = [];
    room.tokens = [];
    room.exclusiveOverrides = {};
    room.cupOverrides = {};
    room.currentPlayerIndex = 0;
    touchEvent(room, 'reshuffle', member.name);
    return { ok: true };
  }

  if (type === 'redeemToken') {
    const token = room.tokens.find((t) => t.id === p.tokenId);
    if (!token) return { error: '存牌记录不存在', status: 404 };
    if (typeof p.holder === 'string' && p.holder.trim()) {
      token.holder = p.holder.trim().slice(0, 12);
    }
    token.redeemed = true;
    token.redeemedAt = Date.now();
    touchEvent(room, 'redeem', member.name, { tokenId: token.id, rank: token.rank });
    return { ok: true };
  }

  if (type === 'restoreToken') {
    const token = room.tokens.find((t) => t.id === p.tokenId);
    if (!token) return { error: '存牌记录不存在', status: 404 };
    token.redeemed = false;
    token.redeemedAt = null;
    touchEvent(room, 'restore', member.name, { tokenId: token.id, rank: token.rank });
    return { ok: true };
  }

  if (type === 'renameToken') {
    const token = room.tokens.find((t) => t.id === p.tokenId);
    if (!token) return { error: '存牌记录不存在', status: 404 };
    token.holder = clampName(p.holder, '第 ' + token.seq + ' 抽', 12);
    touchEvent(room, 'renameToken', member.name, { tokenId: token.id });
    return { ok: true };
  }

  if (type === 'setExclusiveHolder') {
    const drawId = typeof p.drawId === 'string' ? p.drawId : '';
    const exists = room.drawHistory.some((e) => e.id === drawId);
    if (!exists) return { error: '抽牌记录不存在', status: 404 };
    room.exclusiveOverrides[drawId] =
      typeof p.holder === 'string' && p.holder.trim() ? p.holder.trim().slice(0, 12) : null;
    touchEvent(room, 'renameExclusive', member.name, { drawId });
    return { ok: true };
  }

  if (type === 'setCupActor') {
    const drawId = typeof p.drawId === 'string' ? p.drawId : '';
    const entry = room.drawHistory.find((e) => e.id === drawId);
    if (!entry) return { error: '抽牌记录不存在', status: 404 };
    room.cupOverrides[drawId] = clampName(p.actor, entry.drawerName || '第 ' + entry.seq + ' 抽', 12);
    touchEvent(room, 'renameCup', member.name, { drawId });
    return { ok: true };
  }

  if (type === 'setTurnMode') {
    if (!isHost) return { error: '仅房主可切换抽牌模式', status: 403 };
    room.turnMode = p.turnMode === 'turn' ? 'turn' : 'free';
    touchEvent(room, 'turnMode', member.name, { turnMode: room.turnMode });
    return { ok: true };
  }

  if (type === 'setCurrentTurn') {
    if (!isHost) return { error: '仅房主可指定当前抽牌人', status: 403 };
    const idx = Number(p.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= room.players.length) {
      return { error: '玩家索引无效', status: 400 };
    }
    room.currentPlayerIndex = idx;
    touchEvent(room, 'setTurn', member.name, { targetName: room.players[idx].name });
    return { ok: true };
  }

  if (type === 'applyRules') {
    if (!isHost) return { error: '仅房主可切换房间规则', status: 403 };
    room.rules = TipsyRules.normalizeRules(p.rules);
    room.ruleSetId = typeof p.ruleSetId === 'string' ? p.ruleSetId.slice(0, 80) : null;
    room.ruleSetName = clampName(p.ruleSetName, '默认经典规则', 24);
    touchEvent(room, 'applyRules', member.name, { ruleSetName: room.ruleSetName });
    return { ok: true };
  }

  if (type === 'leave') {
    const idx = room.players.findIndex((pl) => pl.id === member.id);
    if (idx >= 0) {
      room.players.splice(idx, 1);
      if (room.players.length === 0) {
        for (const res of room.clients) {
          try {
            res.end();
          } catch (_) {
            // ignore
          }
        }
        rooms.delete(room.code);
        return { ok: true, deleted: true };
      }
      if (room.currentPlayerIndex >= room.players.length) {
        room.currentPlayerIndex = 0;
      }
      if (room.hostId === member.id) {
        room.hostId = room.players[0].id;
      }
      touchEvent(room, 'leave', member.name);
    }
    return { ok: true };
  }

  return { error: '未知操作类型', status: 400 };
}

avalonManager = createAvalonManager({
  isCodeTaken: (code) => rooms.has(code) || (undercoverManager && undercoverManager.hasRoom(code)),
  makeTokenId,
  clampName,
  readJsonBody,
  sendJson,
  maxRooms: MAX_ROOMS,
  roomTtlMs: ROOM_TTL_MS
});

undercoverManager = createUndercoverManager({
  isCodeTaken: (code) => rooms.has(code) || (avalonManager && avalonManager.hasRoom(code)),
  makeTokenId,
  clampName,
  readJsonBody,
  sendJson,
  adminAuth,
  maxRooms: MAX_ROOMS,
  roomTtlMs: ROOM_TTL_MS
});

async function handleApi(req, res, rawUrl, method) {
  if (rawUrl === '/healthz') {
    sendJson(res, 200, { ok: true });
    return true;
  }

  /* ---- Cross-Game Room Code Lookup ---- */
  const lookupMatch = rawUrl.match(/^\/api\/room-lookup\/(\d{4})$/);
  if (lookupMatch && method === 'GET') {
    const code = lookupMatch[1];
    if (rooms.has(code)) {
      const r = rooms.get(code);
      sendJson(res, 200, {
        ok: true,
        game: 'tipsy-cards',
        summary: {
          game: 'tipsy-cards',
          code: r.code,
          playerCount: r.players.length,
          ruleSetName: r.ruleSetName
        }
      });
      return true;
    }
    const avalonSummary = avalonManager.getRoomSummary(code);
    if (avalonSummary) {
      sendJson(res, 200, { ok: true, game: 'avalon', summary: avalonSummary });
      return true;
    }
    const ucSummary = undercoverManager.getRoomSummary(code);
    if (ucSummary) {
      sendJson(res, 200, { ok: true, game: 'undercover', summary: ucSummary });
      return true;
    }
    sendJson(res, 404, { ok: false, error: '未找到该房间或已解散' });
    return true;
  }

  /* ---- Avalon Multiplayer Rooms + Per-Member SSE ---- */
  if (rawUrl.startsWith('/api/avalon/')) {
    return avalonManager.handleRequest(req, res, rawUrl, req.url || rawUrl, method);
  }

  /* ---- Undercover Multiplayer Rooms + Owner-Only Gemini AI ---- */
  if (rawUrl.startsWith('/api/undercover/')) {
    return undercoverManager.handleRequest(req, res, rawUrl, req.url || rawUrl, method);
  }

  /* ---- Public Plaza API (Read-only, non-PII, works without Google Login) ---- */
  if (rawUrl === '/api/plaza' && method === 'GET') {
    if (!adminDb) {
      sendJson(res, 200, { ok: false, items: [], error: '云端广场暂未连接' });
      return true;
    }
    try {
      const snap = await adminDb.collection('ruleSets').where('isPublic', '==', true).limit(100).get();
      const items = snap.docs
        .map((d) => sanitizePublicRuleSet(d.id, d.data() || {}))
        .sort((a, b) => b.likesCount - a.likesCount || b.updatedAtMs - a.updatedAtMs);
      sendJson(res, 200, { ok: true, items });
    } catch (err) {
      console.warn('GET /api/plaza failed:', err && err.message ? err.message : err);
      sendJson(res, 200, { ok: false, items: [], error: '暂无法读取云端规则广场' });
    }
    return true;
  }

  const plazaIdMatch = rawUrl.match(/^\/api\/plaza\/([A-Za-z0-9_-]{1,80})$/);
  if (plazaIdMatch && method === 'GET') {
    if (!adminDb) {
      sendJson(res, 503, { ok: false, error: '云端广场暂未连接' });
      return true;
    }
    try {
      const docSnap = await adminDb.collection('ruleSets').doc(plazaIdMatch[1]).get();
      if (!docSnap.exists || !docSnap.data() || docSnap.data().isPublic !== true) {
        sendJson(res, 404, { ok: false, error: '未找到该公开规则或已被作者设为私有' });
        return true;
      }
      sendJson(res, 200, { ok: true, item: sanitizePublicRuleSet(docSnap.id, docSnap.data()) });
    } catch (err) {
      console.warn('GET /api/plaza/:id failed:', err && err.message ? err.message : err);
      sendJson(res, 500, { ok: false, error: '读取规则失败' });
    }
    return true;
  }

  /* ---- Multiplayer Room REST + SSE ---- */
  if (rawUrl === '/api/rooms' && method === 'POST') {
    pruneOldRooms();
    if (rooms.size >= MAX_ROOMS) {
      sendJson(res, 429, { ok: false, error: '当前活跃房间已满，请稍后再试' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      return true;
    }
    const code = generateRoomCode();
    if (!code) {
      sendJson(res, 503, { ok: false, error: '生成房号失败，请重试' });
      return true;
    }
    const hostName = clampName(body.hostName, '房主', 12);
    const hostMember = { id: makeTokenId('m'), name: hostName, joinedAt: Date.now() };
    const room = {
      code,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      hostId: hostMember.id,
      turnMode: body.turnMode === 'turn' ? 'turn' : 'free',
      ruleSetId: typeof body.ruleSetId === 'string' ? body.ruleSetId.slice(0, 80) : null,
      ruleSetName: clampName(body.ruleSetName, '默认经典规则', 24),
      rules: TipsyRules.normalizeRules(body.rules),
      deck: TipsyRules.createDeck(),
      drawHistory: [],
      tokens: [],
      exclusiveOverrides: {},
      cupOverrides: {},
      players: [hostMember],
      currentPlayerIndex: 0,
      eventSeq: 1,
      lastEvent: { seq: 1, type: 'create', actorName: hostName, at: Date.now() },
      clients: new Set()
    };
    rooms.set(code, room);
    sendJson(res, 201, { ok: true, code, memberId: hostMember.id, room: serializeRoom(room) });
    return true;
  }

  const roomMatch = rawUrl.match(/^\/api\/rooms\/(\d{4})$/);
  if (roomMatch && method === 'GET') {
    const room = rooms.get(roomMatch[1]);
    if (!room) {
      sendJson(res, 404, { ok: false, error: '未找到该房间或房间已过期' });
      return true;
    }
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return true;
  }

  const joinMatch = rawUrl.match(/^\/api\/rooms\/(\d{4})\/join$/);
  if (joinMatch && method === 'POST') {
    const room = rooms.get(joinMatch[1]);
    if (!room) {
      sendJson(res, 404, { ok: false, error: '未找到该房间或房间已解散' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      return true;
    }
    const nickname = clampName(body.nickname, '', 12);
    if (!nickname) {
      sendJson(res, 400, { ok: false, error: '请填写你的昵称' });
      return true;
    }
    if (typeof body.memberId === 'string') {
      const existing = room.players.find((p) => p.id === body.memberId);
      if (existing) {
        existing.name = nickname;
        touchEvent(room, 'rejoin', nickname);
        broadcastRoom(room);
        sendJson(res, 200, { ok: true, code: room.code, memberId: existing.id, room: serializeRoom(room) });
        return true;
      }
    }
    if (room.players.length >= MAX_PLAYERS) {
      sendJson(res, 409, { ok: false, error: '房间人数已满（上限 24 人）' });
      return true;
    }
    const member = { id: makeTokenId('m'), name: nickname, joinedAt: Date.now() };
    room.players.push(member);
    touchEvent(room, 'join', nickname);
    broadcastRoom(room);
    sendJson(res, 200, { ok: true, code: room.code, memberId: member.id, room: serializeRoom(room) });
    return true;
  }

  const streamMatch = rawUrl.match(/^\/api\/rooms\/(\d{4})\/stream$/);
  if (streamMatch && method === 'GET') {
    const room = rooms.get(streamMatch[1]);
    if (!room) {
      sendJson(res, 404, { ok: false, error: '未找到该房间' });
      return true;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(': connected\n\n');
    res.write(`event: state\ndata: ${JSON.stringify(serializeRoom(room))}\n\n`);
    room.clients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        clearInterval(heartbeat);
        room.clients.delete(res);
      }
    }, 20000);
    heartbeat.unref();

    req.on('close', () => {
      clearInterval(heartbeat);
      room.clients.delete(res);
    });
    return true;
  }

  const actionMatch = rawUrl.match(/^\/api\/rooms\/(\d{4})\/action$/);
  if (actionMatch && method === 'POST') {
    const room = rooms.get(actionMatch[1]);
    if (!room) {
      sendJson(res, 404, { ok: false, error: '未找到该房间或已解散' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      return true;
    }
    const member = room.players.find((pl) => pl.id === body.memberId);
    if (!member) {
      sendJson(res, 403, { ok: false, error: '你已不在该房间内，请重新加入' });
      return true;
    }
    const result = applyRoomAction(room, member, body.type, body.payload);
    if (result.error) {
      sendJson(res, result.status || 400, { ok: false, error: result.error });
      return true;
    }
    if (!result.deleted) {
      broadcastRoom(room);
      sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    } else {
      sendJson(res, 200, { ok: true, deleted: true });
    }
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const rawUrl = (req.url || '/').split('?')[0];

  if (rawUrl === '/healthz' || rawUrl.startsWith('/api/')) {
    try {
      const handled = await handleApi(req, res, rawUrl, method);
      if (!handled) {
        sendJson(res, 404, { ok: false, error: 'Not Found' });
      }
    } catch (err) {
      console.error('API Error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'Internal Server Error' });
      }
    }
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawUrl);
  } catch (_) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolvedPath = path.resolve(PUBLIC_DIR, relativePath);

  if (resolvedPath !== PUBLIC_DIR && !resolvedPath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolvedPath, (err, stats) => {
    const filePath = !err && stats.isFile() ? resolvedPath : path.join(PUBLIC_DIR, 'index.html');
    if (err && path.extname(relativePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' || ext === '.css' || ext === '.js' ? 'no-cache' : 'public, max-age=86400'
    };

    res.writeHead(200, headers);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Tipsy Cards listening on http://localhost:${PORT}`);
});
