'use strict';

const crypto = require('node:crypto');
const UndercoverRules = require('../public/undercover-rules.js');

let GoogleGenAI = null;
let Type = null;
try {
  const genai = require('@google/genai');
  GoogleGenAI = genai.GoogleGenAI;
  Type = genai.Type;
} catch (err) {
  console.warn('[Undercover AI] @google/genai not loaded:', err && err.message ? err.message : err);
}

function createUndercoverManager(opts) {
  const {
    isCodeTaken,
    makeTokenId,
    clampName,
    readJsonBody,
    sendJson,
    adminAuth,
    maxRooms = 200,
    roomTtlMs = 6 * 60 * 60 * 1000
  } = opts;

  const MAX_PLAYERS = 12;
  const rooms = new Map();

  // Owner whitelist & quota protection
  const ownerEmails = (process.env.AI_OWNER_EMAIL || 'w1422514237@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const dailyLimit = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 40);
  const perMinuteLimit = Math.max(1, Number(process.env.AI_PER_MINUTE_LIMIT) || 4);

  const quotaState = {
    dayKey: new Date().toISOString().slice(0, 10),
    dailyCount: 0,
    recentTimestamps: []
  };

  function isAiConfigured() {
    return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() && GoogleGenAI);
  }

  function checkAndRecordQuota() {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    if (quotaState.dayKey !== today) {
      quotaState.dayKey = today;
      quotaState.dailyCount = 0;
    }
    quotaState.recentTimestamps = quotaState.recentTimestamps.filter((ts) => now - ts < 60_000);
    if (quotaState.recentTimestamps.length >= perMinuteLimit) {
      return { ok: false, status: 429, error: '操作太频繁，请稍等 1 分钟再试（防止手抖消耗额度）。' };
    }
    if (quotaState.dailyCount >= dailyLimit) {
      return { ok: false, status: 429, error: `今日 AI 出词已达保护上限（${dailyLimit} 次），请先使用内置精选词库。` };
    }
    quotaState.recentTimestamps.push(now);
    quotaState.dailyCount += 1;
    return { ok: true, remainingToday: dailyLimit - quotaState.dailyCount };
  }

  async function verifyOwnerToken(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: '请先登录房主 Google 账号。' };
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return { ok: false, status: 401, error: '登录凭证为空，请重新登录。' };
    }
    if (!adminAuth) {
      return { ok: false, status: 503, error: '服务端认证服务未就绪。' };
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const email = String(decoded.email || '').toLowerCase();
      const isOwner = Boolean(decoded.email_verified && email && ownerEmails.includes(email));
      return {
        ok: true,
        uid: decoded.uid,
        email,
        emailVerified: Boolean(decoded.email_verified),
        isOwner
      };
    } catch (_) {
      return { ok: false, status: 401, error: '登录状态已失效，请重新登录 Google 账号。' };
    }
  }

  async function generateAiPairs({ theme, customPrompt, difficulty, count, excludeWords }) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || !GoogleGenAI) {
      const err = new Error('AI 密钥尚未配置');
      err.code = 'AI_NOT_CONFIGURED';
      throw err;
    }

    const ai = new GoogleGenAI({ apiKey });
    const targetCount = Math.max(1, Math.min(5, Number(count) || 5));
    const diffMap = {
      easy: '轻松上手（两词区别较清晰，适合热场与新手）',
      medium: '经典烧脑（高关联、微差异、极易产生戏剧化误判）',
      hard: '极难高阶（非常接近但有明确区分点，适合老手飙演技）'
    };
    const diffText = diffMap[difficulty] || diffMap.medium;
    const catObj = UndercoverRules.CATEGORIES.find((c) => c.id === theme);
    const themeLabel = catObj ? catObj.label : '聚会综合';
    const excludeList = Array.isArray(excludeWords)
      ? excludeWords.slice(-60).map((s) => String(s).slice(0, 20))
      : [];

    const promptLines = [
      `你是一位资深酒吧/KTV聚会桌游策划，现在要为聚会游戏「谁是卧底」设计 ${targetCount} 组极高质量的中文词对。`,
      `主题方向：${themeLabel}`,
      customPrompt ? `玩家补充定制场景：${String(customPrompt).slice(0, 120)}` : '',
      `难度要求：${diffText}`,
      '严格要求：',
      '1. 每组包含 civilianWord（平民词）和 undercoverWord（卧底词），简体中文，2~6 个字，最好字数一致或相近。',
      '2. 两词属于同一大类、有明显共同特征（方便前两轮伪装），但绝不能是完全同义词（必须有可分辨的差异点）。',
      '3. 贴合年轻人聚会/酒桌语境，有趣、接地气、易口头描述，避免生僻词与低俗词。',
      '4. 同一批词对互不重复、不雷同。',
      excludeList.length ? `5. 绝不重复以下已用词语：${excludeList.join('、')}` : '',
      '请严格按照 JSON Schema 输出。'
    ].filter(Boolean).join('\n');

    const schema = Type
      ? {
          type: Type.OBJECT,
          properties: {
            pairs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  civilianWord: { type: Type.STRING },
                  undercoverWord: { type: Type.STRING },
                  tag: { type: Type.STRING }
                },
                required: ['civilianWord', 'undercoverWord']
              }
            }
          },
          required: ['pairs']
        }
      : undefined;

    const modelCandidates = [
      process.env.GEMINI_MODEL,
      'gemini-3.5-flash-lite',
      'gemini-helium'
    ].filter(Boolean);

    let lastErr = null;
    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptLines,
          config: {
            temperature: 0.95,
            responseMimeType: 'application/json',
            ...(schema ? { responseSchema: schema } : {})
          }
        });
        const rawText = (response && response.text ? response.text : '').trim();
        const parsed = JSON.parse(rawText);
        const rawPairs = Array.isArray(parsed) ? parsed : Array.isArray(parsed.pairs) ? parsed.pairs : [];
        const seen = new Set(excludeList);
        const cleaned = [];
        for (const item of rawPairs) {
          const cw = String(item.civilianWord || '').trim().replace(/\s+/g, '');
          const uw = String(item.undercoverWord || '').trim().replace(/\s+/g, '');
          if (!cw || !uw || cw === uw || cw.length > 10 || uw.length > 10) continue;
          const k1 = cw + '|' + uw;
          const k2 = uw + '|' + cw;
          if (seen.has(cw) || seen.has(uw) || seen.has(k1) || seen.has(k2)) continue;
          seen.add(k1);
          cleaned.push({
            id: 'ai-' + crypto.randomBytes(4).toString('hex'),
            civilianWord: cw,
            undercoverWord: uw,
            category: theme || 'ai',
            tag: String(item.tag || 'AI 定制').slice(0, 12),
            source: 'ai'
          });
        }
        if (cleaned.length > 0) {
          return { pairs: cleaned, model };
        }
      } catch (err) {
        lastErr = err;
        const msg = String(err && err.message ? err.message : err);
        if (/not found|404|unsupported|does not exist/i.test(msg)) continue;
        throw err;
      }
    }

    throw lastErr || new Error('AI 未能生成有效词组，请稍后重试。');
  }

  function generateCode() {
    for (let i = 0; i < 80; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!rooms.has(code) && !(isCodeTaken && isCodeTaken(code))) return code;
    }
    return null;
  }

  function hasRoom(code) {
    return rooms.has(code);
  }

  function getRoomSummary(code) {
    const r = rooms.get(code);
    if (!r) return null;
    return {
      game: 'undercover',
      code: r.code,
      playerCount: r.players.length,
      maxPlayers: MAX_PLAYERS,
      phase: r.phase
    };
  }

  function prune() {
    const now = Date.now();
    for (const [code, r] of rooms.entries()) {
      if (now - r.updatedAt > roomTtlMs && r.clients.size === 0) {
        rooms.delete(code);
      }
    }
  }

  function serializeForMember(room, viewerId) {
    const isResult = room.phase === 'result';
    const isModerator = Boolean(room.moderatorId && room.moderatorId === viewerId);
    const viewerPart = room.participants.find((p) => p.id === viewerId) || null;

    const publicParticipants = room.participants.map((p) => {
      const showRole = isResult || isModerator || !p.alive;
      const showWord = isResult || isModerator;
      return {
        id: p.id,
        name: p.name,
        alive: p.alive,
        seen: p.seen,
        eliminatedRound: p.eliminatedRound || null,
        role: showRole ? p.role : null,
        word: showWord ? p.word : null,
        hasVoted: Boolean(room.votes[p.id])
      };
    });

    let mySecret = null;
    if (viewerPart) {
      mySecret = {
        id: viewerPart.id,
        isBlank: viewerPart.role === 'blank',
        word: viewerPart.role === 'blank' ? null : viewerPart.word,
        alive: viewerPart.alive,
        seen: viewerPart.seen,
        myVote: room.votes[viewerPart.id] || null
      };
    }

    return {
      code: room.code,
      hostId: room.hostId,
      phase: room.phase,
      round: room.round,
      settings: room.settings,
      players: room.players.map((p) => ({ id: p.id, name: p.name, isHost: p.id === room.hostId })),
      aiWordPoolCount: room.aiWordPool.length,
      wordSource: room.wordPair ? room.wordPair.source : null,
      wordPair: isResult || isModerator ? room.wordPair : null,
      participants: publicParticipants,
      moderatorId: room.moderatorId,
      isModerator,
      mySecret,
      firstSpeakerId: room.firstSpeakerId,
      tieCandidates: room.tieCandidates,
      lastEliminated: room.lastEliminated,
      blankGuessCandidateId: room.blankGuessCandidateId,
      winner: room.winner,
      eventSeq: room.eventSeq,
      lastEvent: room.lastEvent
    };
  }

  function broadcast(room) {
    room.updatedAt = Date.now();
    for (const [cid, client] of room.clients.entries()) {
      try {
        const snap = serializeForMember(room, client.memberId);
        client.res.write(`event: state\ndata: ${JSON.stringify(snap)}\n\n`);
      } catch (_) {
        room.clients.delete(cid);
      }
    }
  }

  function touch(room, type, actorName) {
    room.eventSeq += 1;
    room.updatedAt = Date.now();
    room.lastEvent = { seq: room.eventSeq, type, actorName: actorName || '', at: room.updatedAt };
  }

  function startRound(room, options, actorName) {
    const hostIsModerator =
      options.hostIsModerator !== undefined ? Boolean(options.hostIsModerator) : room.settings.hostIsModerator;
    const eligible = room.players.filter((p) => !(hostIsModerator && p.id === room.hostId));
    if (eligible.length < 3) {
      return {
        error: hostIsModerator
          ? '上帝模式下至少还需要 3 名参战玩家（共 4 人）才能发词'
          : '至少需要 3 名玩家才能开始「谁是卧底」',
        status: 400
      };
    }

    const maxUc = Math.max(1, Math.floor((eligible.length - 1) / 2));
    const undercoverCount = Math.max(
      1,
      Math.min(maxUc, Number(options.undercoverCount) || room.settings.undercoverCount || 1)
    );
    const blankCount = Math.max(
      0,
      Math.min(
        eligible.length - undercoverCount - 1,
        Number(options.blankCount !== undefined ? options.blankCount : room.settings.blankCount) || 0
      )
    );

    room.settings = Object.assign({}, room.settings, {
      undercoverCount,
      blankCount,
      hostIsModerator,
      timerSeconds: options.timerSeconds !== undefined ? Number(options.timerSeconds) : room.settings.timerSeconds,
      penaltyMode: options.penaltyMode === 'gentle' ? 'gentle' : options.penaltyMode === 'bar' ? 'bar' : room.settings.penaltyMode,
      category: typeof options.category === 'string' ? options.category : room.settings.category,
      blankCanGuess: options.blankCanGuess !== undefined ? Boolean(options.blankCanGuess) : room.settings.blankCanGuess
    });

    let wordPair = null;
    if (options.wordSource === 'custom' && options.customCivilian && options.customUndercover) {
      wordPair = {
        id: 'custom-' + Date.now(),
        civilianWord: clampName(options.customCivilian, '', 12),
        undercoverWord: clampName(options.customUndercover, '', 12),
        category: 'custom',
        source: 'custom'
      };
    } else if (options.wordSource === 'ai' && room.aiWordPool.length > 0) {
      wordPair = room.aiWordPool.shift();
    } else {
      wordPair = UndercoverRules.pickLocalWordPair(room.settings.category, room.usedWordKeys);
    }

    if (!wordPair || !wordPair.civilianWord || !wordPair.undercoverWord) {
      return { error: '词源配置无效，请重新选择或填写词语', status: 400 };
    }

    room.usedWordKeys.push(wordPair.civilianWord + '|' + wordPair.undercoverWord);
    if (room.usedWordKeys.length > 100) room.usedWordKeys.shift();

    const roles = [];
    for (let i = 0; i < undercoverCount; i++) roles.push('undercover');
    for (let i = 0; i < blankCount; i++) roles.push('blank');
    while (roles.length < eligible.length) roles.push('civilian');
    const shuffled = UndercoverRules.shuffleArray(roles);

    room.participants = eligible.map((p, idx) => {
      const role = shuffled[idx];
      return {
        id: p.id,
        name: p.name,
        role,
        word: role === 'civilian' ? wordPair.civilianWord : role === 'undercover' ? wordPair.undercoverWord : null,
        alive: true,
        seen: false,
        eliminatedRound: null
      };
    });

    const nonBlanks = room.participants.filter((p) => p.role !== 'blank');
    const speakerPool = nonBlanks.length ? nonBlanks : room.participants;
    room.firstSpeakerId = speakerPool[Math.floor(Math.random() * speakerPool.length)].id;
    room.moderatorId = hostIsModerator ? room.hostId : null;
    room.wordPair = wordPair;
    room.round = 1;
    room.votes = {};
    room.tieCandidates = [];
    room.lastEliminated = null;
    room.blankGuessCandidateId = null;
    room.winner = null;
    room.phase = 'reveal';

    touch(room, 'start', actorName);
    return { ok: true };
  }

  function finalizeVotes(room, actorName) {
    const tally = new Map();
    for (const [, targetId] of Object.entries(room.votes)) {
      tally.set(targetId, (tally.get(targetId) || 0) + 1);
    }
    if (tally.size === 0) {
      return { error: '还没有玩家完成投票', status: 400 };
    }
    let maxVotes = 0;
    for (const c of tally.values()) if (c > maxVotes) maxVotes = c;
    const topIds = [];
    for (const [tid, c] of tally.entries()) if (c === maxVotes) topIds.push(tid);

    if (topIds.length > 1) {
      room.tieCandidates = topIds;
      room.votes = {};
      room.phase = 'tiebreak';
      touch(room, 'tiebreak', actorName);
      return { ok: true };
    }

    const eliminated = room.participants.find((p) => p.id === topIds[0]);
    if (!eliminated) return { error: '目标玩家不存在', status: 404 };
    eliminated.alive = false;
    eliminated.eliminatedRound = room.round;
    room.lastEliminated = {
      id: eliminated.id,
      name: eliminated.name,
      role: eliminated.role,
      votesCount: maxVotes,
      round: room.round
    };
    room.votes = {};
    room.tieCandidates = [];

    if (eliminated.role === 'blank' && room.settings.blankCanGuess) {
      const check = UndercoverRules.evaluateOutcome(room.participants);
      if (!check || check.winner === 'civilian') {
        room.blankGuessCandidateId = eliminated.id;
        room.phase = 'blank_guess';
        touch(room, 'blank_guess', actorName);
        return { ok: true };
      }
    }

    const outcome = UndercoverRules.evaluateOutcome(room.participants);
    if (outcome) {
      room.winner = outcome;
      room.phase = 'result';
      touch(room, 'result', actorName);
    } else {
      room.round += 1;
      const alive = room.participants.filter((p) => p.alive);
      if (alive.length) room.firstSpeakerId = alive[Math.floor(Math.random() * alive.length)].id;
      room.phase = 'describe';
      touch(room, 'eliminate', actorName);
    }
    return { ok: true };
  }

  async function handleRequest(req, res, rawUrl, fullUrl, method) {
    // 1. Owner AI status check
    if (rawUrl === '/api/undercover/ai-status' && method === 'GET') {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        sendJson(res, 200, {
          ok: true,
          authenticated: false,
          isOwner: false,
          aiConfigured: isAiConfigured()
        });
        return true;
      }
      const verified = await verifyOwnerToken(req);
      if (!verified.ok) {
        sendJson(res, verified.status, { ok: false, authenticated: false, isOwner: false, error: verified.error });
        return true;
      }
      sendJson(res, 200, {
        ok: true,
        authenticated: true,
        email: verified.email,
        isOwner: verified.isOwner,
        aiConfigured: isAiConfigured(),
        message: verified.isOwner
          ? isAiConfigured()
            ? '已验证房主身份 · AI 自动出词已解锁'
            : '已验证房主身份 · 待服务端配置 GEMINI_API_KEY 后即可实时生成'
          : '该账号不在房主白名单中，仅限房主触发 AI 出词'
      });
      return true;
    }

    // 2. Owner-Only AI word generation
    if (rawUrl === '/api/undercover/ai-words' && method === 'POST') {
      const verified = await verifyOwnerToken(req);
      if (!verified.ok) {
        sendJson(res, verified.status, { ok: false, error: verified.error });
        return true;
      }
      if (!verified.isOwner) {
        sendJson(res, 403, {
          ok: false,
          error: '仅房主本人账号可触发 AI 自动出词，避免消耗他人额度。请切换精选词库游玩！'
        });
        return true;
      }
      if (!isAiConfigured()) {
        sendJson(res, 503, {
          ok: false,
          aiNotConfigured: true,
          error: '房主身份已验证通过，但服务端尚未配置 GEMINI_API_KEY 环境变量（可先使用 84 组内置精选词库）。'
        });
        return true;
      }

      const quota = checkAndRecordQuota();
      if (!quota.ok) {
        sendJson(res, quota.status, { ok: false, error: quota.error });
        return true;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }

      try {
        const result = await generateAiPairs({
          theme: body.theme || 'all',
          customPrompt: body.customPrompt || '',
          difficulty: body.difficulty || 'medium',
          count: body.count || 5,
          excludeWords: body.excludeWords || []
        });

        if (body.roomCode && rooms.has(String(body.roomCode))) {
          const r = rooms.get(String(body.roomCode));
          r.aiWordPool.push(...result.pairs);
          touch(r, 'ai_pool', 'AI');
          broadcast(r);
        }

        sendJson(res, 200, {
          ok: true,
          pairs: result.pairs,
          remainingToday: quota.remainingToday
        });
      } catch (err) {
        console.error('[Undercover AI] generation error:', err);
        sendJson(res, 502, {
          ok: false,
          error: err && err.message ? 'AI 生成词组失败：' + err.message : 'AI 生成词组失败，请稍后重试或使用精选词库。'
        });
      }
      return true;
    }

    // 3. Create Undercover Room
    if (rawUrl === '/api/undercover/rooms' && method === 'POST') {
      prune();
      if (rooms.size >= maxRooms) {
        sendJson(res, 429, { ok: false, error: '当前房间已满，请稍后再试' });
        return true;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }
      const code = generateCode();
      if (!code) {
        sendJson(res, 503, { ok: false, error: '生成房号失败，请重试' });
        return true;
      }
      const hostName = clampName(body.hostName, '房主', 12);
      const hostMember = { id: makeTokenId('uc'), name: hostName, joinedAt: Date.now() };
      const room = {
        code,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        hostId: hostMember.id,
        phase: 'lobby', // 'lobby' | 'reveal' | 'describe' | 'vote' | 'tiebreak' | 'blank_guess' | 'result'
        round: 1,
        settings: {
          undercoverCount: 1,
          blankCount: 0,
          hostIsModerator: false,
          timerSeconds: 20,
          penaltyMode: 'bar',
          category: 'all',
          blankCanGuess: true
        },
        usedWordKeys: [],
        aiWordPool: [],
        wordPair: null,
        players: [hostMember],
        participants: [],
        moderatorId: null,
        firstSpeakerId: null,
        votes: {},
        tieCandidates: [],
        lastEliminated: null,
        blankGuessCandidateId: null,
        winner: null,
        eventSeq: 1,
        lastEvent: { seq: 1, type: 'create', actorName: hostName, at: Date.now() },
        clients: new Map()
      };
      rooms.set(code, room);
      sendJson(res, 201, {
        ok: true,
        code,
        memberId: hostMember.id,
        room: serializeForMember(room, hostMember.id)
      });
      return true;
    }

    // 4. Join Undercover Room
    const joinMatch = rawUrl.match(/^\/api\/undercover\/rooms\/(\d{4})\/join$/);
    if (joinMatch && method === 'POST') {
      const room = rooms.get(joinMatch[1]);
      if (!room) {
        sendJson(res, 404, { ok: false, error: '未找到该卧底房间或已解散' });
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
          touch(room, 'rejoin', nickname);
          broadcast(room);
          sendJson(res, 200, { ok: true, code: room.code, memberId: existing.id, room: serializeForMember(room, existing.id) });
          return true;
        }
      }
      if (room.players.length >= MAX_PLAYERS) {
        sendJson(res, 409, { ok: false, error: '卧底房间最多 12 人，当前已满' });
        return true;
      }
      const member = { id: makeTokenId('uc'), name: nickname, joinedAt: Date.now() };
      room.players.push(member);
      touch(room, 'join', nickname);
      broadcast(room);
      sendJson(res, 200, { ok: true, code: room.code, memberId: member.id, room: serializeForMember(room, member.id) });
      return true;
    }

    // 5. Per-Member SSE Stream (Strict Secret Isolation)
    const streamMatch = rawUrl.match(/^\/api\/undercover\/rooms\/(\d{4})\/stream$/);
    if (streamMatch && method === 'GET') {
      const room = rooms.get(streamMatch[1]);
      if (!room) {
        sendJson(res, 404, { ok: false, error: '未找到该房间' });
        return true;
      }
      const parsed = new URL(fullUrl, 'http://localhost');
      const memberId = parsed.searchParams.get('memberId') || '';
      const validMember = room.players.find((p) => p.id === memberId) ? memberId : null;

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      const cid = makeTokenId('sse');
      room.clients.set(cid, { res, memberId: validMember });
      res.write(': connected\n\n');
      res.write(`event: state\ndata: ${JSON.stringify(serializeForMember(room, validMember))}\n\n`);

      const hb = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (_) {
          clearInterval(hb);
          room.clients.delete(cid);
        }
      }, 20_000);
      hb.unref();

      req.on('close', () => {
        clearInterval(hb);
        room.clients.delete(cid);
      });
      return true;
    }

    // 6. Room Actions
    const actionMatch = rawUrl.match(/^\/api\/undercover\/rooms\/(\d{4})\/action$/);
    if (actionMatch && method === 'POST') {
      const room = rooms.get(actionMatch[1]);
      if (!room) {
        sendJson(res, 404, { ok: false, error: '房间不存在或已解散' });
        return true;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }
      const member = room.players.find((p) => p.id === body.memberId);
      if (!member) {
        sendJson(res, 403, { ok: false, error: '你已不在该房间内，请重新加入' });
        return true;
      }
      const isHost = member.id === room.hostId;
      const type = body.type;
      const p = body.payload && typeof body.payload === 'object' ? body.payload : {};

      if (type === 'leave') {
        room.players = room.players.filter((x) => x.id !== member.id);
        if (room.players.length === 0) {
          for (const c of room.clients.values()) {
            try { c.res.end(); } catch (_) {}
          }
          rooms.delete(room.code);
          sendJson(res, 200, { ok: true, deleted: true });
          return true;
        }
        if (room.hostId === member.id) room.hostId = room.players[0].id;
        touch(room, 'leave', member.name);
        broadcast(room);
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (type === 'updateSettings') {
        if (!isHost) {
          sendJson(res, 403, { ok: false, error: '仅房主可修改房间规则配置' });
          return true;
        }
        room.settings = Object.assign({}, room.settings, {
          undercoverCount: p.undercoverCount !== undefined ? Math.max(1, Math.min(4, Number(p.undercoverCount) || 1)) : room.settings.undercoverCount,
          blankCount: p.blankCount !== undefined ? Math.max(0, Math.min(2, Number(p.blankCount) || 0)) : room.settings.blankCount,
          hostIsModerator: p.hostIsModerator !== undefined ? Boolean(p.hostIsModerator) : room.settings.hostIsModerator,
          timerSeconds: p.timerSeconds !== undefined ? Number(p.timerSeconds) : room.settings.timerSeconds,
          penaltyMode: p.penaltyMode === 'gentle' ? 'gentle' : p.penaltyMode === 'bar' ? 'bar' : room.settings.penaltyMode,
          category: typeof p.category === 'string' ? p.category : room.settings.category,
          blankCanGuess: p.blankCanGuess !== undefined ? Boolean(p.blankCanGuess) : room.settings.blankCanGuess
        });
        touch(room, 'settings', member.name);
        broadcast(room);
        sendJson(res, 200, { ok: true, room: serializeForMember(room, member.id) });
        return true;
      }

      if (type === 'clearAiPool') {
        if (!isHost) {
          sendJson(res, 403, { ok: false, error: '仅房主可清空 AI 词池' });
          return true;
        }
        room.aiWordPool = [];
        touch(room, 'clear_ai_pool', member.name);
        broadcast(room);
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (type === 'start') {
        if (!isHost) {
          sendJson(res, 403, { ok: false, error: '仅房主可发起新局发词' });
          return true;
        }
        const r = startRound(room, p, member.name);
        if (r.error) {
          sendJson(res, r.status || 400, { ok: false, error: r.error });
          return true;
        }
        broadcast(room);
        sendJson(res, 200, { ok: true, room: serializeForMember(room, member.id) });
        return true;
      }

      if (type === 'seen') {
        const part = room.participants.find((x) => x.id === member.id);
        if (part) {
          part.seen = true;
          if (room.phase === 'reveal' && room.participants.every((x) => x.seen)) {
            room.phase = 'describe';
          }
          touch(room, 'seen', member.name);
          broadcast(room);
        }
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (type === 'setPhase') {
        if (!isHost) {
          sendJson(res, 403, { ok: false, error: '仅房主可切换阶段' });
          return true;
        }
        if (p.phase === 'lobby' || p.phase === 'describe' || p.phase === 'vote') {
          room.phase = p.phase;
          if (p.phase === 'vote') {
            room.votes = {};
            room.tieCandidates = [];
          }
          touch(room, 'phase_' + p.phase, member.name);
          broadcast(room);
          sendJson(res, 200, { ok: true });
          return true;
        }
        sendJson(res, 400, { ok: false, error: '无效阶段' });
        return true;
      }

      if (type === 'vote') {
        if (room.phase !== 'vote' && room.phase !== 'tiebreak') {
          sendJson(res, 400, { ok: false, error: '当前不在投票阶段' });
          return true;
        }
        const voter = room.participants.find((x) => x.id === member.id && x.alive);
        if (!voter) {
          sendJson(res, 400, { ok: false, error: '你已出局或正在观战，无法投票' });
          return true;
        }
        const target = room.participants.find((x) => x.id === p.targetId && x.alive);
        if (!target) {
          sendJson(res, 400, { ok: false, error: '投票对象无效' });
          return true;
        }
        if (room.phase === 'tiebreak' && !room.tieCandidates.includes(target.id)) {
          sendJson(res, 400, { ok: false, error: '平票 PK 轮只能投给平票候选人' });
          return true;
        }
        room.votes[voter.id] = target.id;
        const aliveCount = room.participants.filter((x) => x.alive).length;
        if (Object.keys(room.votes).length >= aliveCount) {
          finalizeVotes(room, member.name);
        } else {
          touch(room, 'vote', member.name);
        }
        broadcast(room);
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (type === 'finalizeVote') {
        if (!isHost) {
          sendJson(res, 403, { ok: false, error: '仅房主可提前开票' });
          return true;
        }
        const r = finalizeVotes(room, member.name);
        if (r.error) {
          sendJson(res, r.status || 400, { ok: false, error: r.error });
          return true;
        }
        broadcast(room);
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (type === 'blankGuess') {
        if (room.phase !== 'blank_guess') {
          sendJson(res, 400, { ok: false, error: '当前不在白板猜词阶段' });
          return true;
        }
        const guess = String(p.guess || '').trim().replace(/\s+/g, '');
        const answer = room.wordPair ? String(room.wordPair.civilianWord || '').trim().replace(/\s+/g, '') : '';
        if (guess && answer && guess === answer) {
          room.winner = {
            winner: 'blank',
            reason: `白板在出局瞬间精准猜中平民词「${answer}」，极限反杀获胜！`
          };
          room.phase = 'result';
          touch(room, 'result', member.name);
        } else {
          const outcome = UndercoverRules.evaluateOutcome(room.participants);
          if (outcome) {
            room.winner = outcome;
            room.phase = 'result';
            touch(room, 'result', member.name);
          } else {
            room.round += 1;
            room.phase = 'describe';
            touch(room, 'blank_miss', member.name);
          }
        }
        room.blankGuessCandidateId = null;
        broadcast(room);
        sendJson(res, 200, { ok: true });
        return true;
      }

      sendJson(res, 400, { ok: false, error: '未知操作类型' });
      return true;
    }

    return false;
  }

  return {
    hasRoom,
    getRoomSummary,
    prune,
    handleRequest
  };
}

module.exports = { createUndercoverManager };
