'use strict';

const AvalonRules = require('../public/avalon-rules.js');

function createAvalonManager(deps) {
  const rooms = new Map();
  const MAX_ROOMS = deps.maxRooms || 200;
  const ROOM_TTL_MS = deps.roomTtlMs || 6 * 60 * 60 * 1000;

  function hasRoom(code) {
    return rooms.has(code);
  }

  function getRoomSummary(code) {
    const room = rooms.get(code);
    if (!room) return null;
    const host = room.players.find((p) => p.id === room.hostId) || room.players[0];
    return {
      game: 'avalon',
      code: room.code,
      phase: room.phase,
      playerCount: room.players.length,
      minPlayers: AvalonRules.MIN_PLAYERS,
      maxPlayers: AvalonRules.MAX_PLAYERS,
      hostName: host ? host.name : ''
    };
  }

  function prune() {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.updatedAt > ROOM_TTL_MS && room.clients.size === 0) {
        rooms.delete(code);
      }
    }
  }

  function generateCode() {
    for (let i = 0; i < 80; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!rooms.has(code) && !deps.isCodeTaken(code)) {
        return code;
      }
    }
    return null;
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

  function refreshSeats(room) {
    room.players.forEach((p, idx) => {
      p.seat = idx + 1;
    });
  }

  function syncDefaultConfigIfAuto(room) {
    if (room.customConfig) return;
    const count = room.players.length;
    if (count >= AvalonRules.MIN_PLAYERS && count <= AvalonRules.MAX_PLAYERS) {
      room.roleConfig = AvalonRules.getDefaultRoleConfig(count);
    }
  }

  function serializeForMember(room, viewerMemberId) {
    const isGameOver = room.phase === 'gameover';
    const leader = room.players[room.leaderIndex] || null;
    const teamSet = new Set(room.proposedTeamIds);
    const missionPlan =
      room.players.length >= AvalonRules.MIN_PLAYERS && room.players.length <= AvalonRules.MAX_PLAYERS
        ? AvalonRules.getMissionPlan(room.players.length)
        : AvalonRules.getMissionPlan(5);
    const currentMissionRule =
      room.phase !== 'lobby' ? AvalonRules.getMissionRule(room.players.length, room.roundIndex) : null;

    const validation =
      room.players.length >= AvalonRules.MIN_PLAYERS && room.players.length <= AvalonRules.MAX_PLAYERS
        ? AvalonRules.validateRoleConfig(room.players.length, room.roleConfig)
        : {
            valid: false,
            error: `需要 ${AvalonRules.MIN_PLAYERS}~${AvalonRules.MAX_PLAYERS} 人才能开局（当前 ${room.players.length} 人）`
          };

    const viewer = room.players.find((p) => p.id === viewerMemberId) || null;
    const viewerRole = viewer && viewer.roleId ? AvalonRules.ROLES[viewer.roleId] : null;
    const assassinTargets =
      room.phase === 'assassinate' && viewer && viewer.roleId === 'assassin'
        ? AvalonRules.getAssassinTargets(viewer, room.players)
        : [];

    const playersPublic = room.players.map((p) => {
      const rObj = isGameOver && p.roleId ? AvalonRules.ROLES[p.roleId] : null;
      return {
        id: p.id,
        name: p.name,
        seat: p.seat,
        isHost: p.id === room.hostId,
        isLeader: Boolean(leader && p.id === leader.id && room.phase !== 'lobby'),
        onTeam: teamSet.has(p.id),
        acked: room.acks.has(p.id),
        voted: Object.prototype.hasOwnProperty.call(room.votes, p.id),
        missionSubmitted: Object.prototype.hasOwnProperty.call(room.missionCards, p.id),
        role: rObj
          ? { id: rObj.id, name: rObj.name, team: rObj.team, icon: rObj.icon }
          : null
      };
    });

    const selfPayload = viewer
      ? {
          id: viewer.id,
          name: viewer.name,
          seat: viewer.seat,
          isHost: viewer.id === room.hostId,
          isLeader: Boolean(leader && viewer.id === leader.id && room.phase !== 'lobby'),
          onTeam: teamSet.has(viewer.id),
          role: viewerRole
            ? {
                id: viewerRole.id,
                name: viewerRole.name,
                team: viewerRole.team,
                icon: viewerRole.icon,
                shortDesc: viewerRole.shortDesc,
                visionDesc: viewerRole.visionDesc
              }
            : null,
          vision: viewer.vision || null,
          acked: room.acks.has(viewer.id),
          hasVoted: Object.prototype.hasOwnProperty.call(room.votes, viewer.id),
          myVote: Object.prototype.hasOwnProperty.call(room.votes, viewer.id)
            ? room.votes[viewer.id]
            : null,
          hasSubmittedMission: Object.prototype.hasOwnProperty.call(room.missionCards, viewer.id),
          assassinTargets
        }
      : null;

    return {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      roleConfig: room.roleConfig,
      customConfig: room.customConfig,
      configStatus: {
        valid: Boolean(validation.valid),
        error: validation.error || '',
        warning: validation.warning || '',
        goodCount: validation.goodCount || 0,
        evilCount: validation.evilCount || 0,
        counts: validation.counts || null
      },
      missionPlan,
      currentMissionRule,
      roundIndex: room.roundIndex,
      rejectTrack: room.rejectTrack,
      goodWins: room.goodWins,
      evilWins: room.evilWins,
      leaderId: leader && room.phase !== 'lobby' ? leader.id : null,
      leaderName: leader && room.phase !== 'lobby' ? leader.name : '',
      proposedTeamIds: room.proposedTeamIds,
      voteProgress: {
        submitted: Object.keys(room.votes).length,
        total: room.players.length
      },
      missionProgress: {
        submitted: Object.keys(room.missionCards).length,
        total: room.proposedTeamIds.length
      },
      ackProgress: {
        confirmed: room.acks.size,
        total: room.players.length
      },
      lastVoteResult: room.phase === 'vote_result' || isGameOver ? room.lastVoteResult : null,
      lastMissionResult: room.phase === 'mission_result' || isGameOver ? room.lastMissionResult : null,
      voteHistory: room.voteHistory,
      missionHistory: room.missionHistory,
      assassination: isGameOver ? room.assassination : null,
      winner: isGameOver ? room.winner : null,
      winReason: isGameOver ? room.winReason : null,
      players: playersPublic,
      self: selfPayload,
      eventSeq: room.eventSeq,
      lastEvent: room.lastEvent
    };
  }

  function broadcast(room) {
    for (const client of room.clients) {
      try {
        const data = JSON.stringify(serializeForMember(room, client.memberId));
        client.res.write(`event: state\ndata: ${data}\n\n`);
      } catch (_) {
        room.clients.delete(client);
      }
    }
  }

  function applyAction(room, member, type, payload) {
    const isHost = member.id === room.hostId;
    const p = payload && typeof payload === 'object' ? payload : {};

    if (type === 'updateConfig') {
      if (!isHost) return { error: '仅房主可调整角色板子', status: 403 };
      if (room.phase !== 'lobby') return { error: '对局已开始，无法更改角色板子', status: 409 };
      room.roleConfig = AvalonRules.normalizeRoleConfig({
        ...room.roleConfig,
        ...p
      });
      room.customConfig = true;
      touchEvent(room, 'config', member.name);
      return { ok: true };
    }

    if (type === 'resetConfig') {
      if (!isHost) return { error: '仅房主可恢复默认板子', status: 403 };
      if (room.phase !== 'lobby') return { error: '对局已开始', status: 409 };
      room.customConfig = false;
      const targetCount = Math.max(AvalonRules.MIN_PLAYERS, Math.min(AvalonRules.MAX_PLAYERS, room.players.length || 5));
      room.roleConfig = AvalonRules.getDefaultRoleConfig(targetCount);
      touchEvent(room, 'config', member.name);
      return { ok: true };
    }

    if (type === 'shuffleSeats') {
      if (!isHost) return { error: '仅房主可打乱座位顺序', status: 403 };
      if (room.phase !== 'lobby') return { error: '对局已开始，无法调座位', status: 409 };
      room.players = AvalonRules.shuffleArray(room.players);
      refreshSeats(room);
      touchEvent(room, 'shuffleSeats', member.name);
      return { ok: true };
    }

    if (type === 'startGame') {
      if (!isHost) return { error: '仅房主可以开始游戏', status: 403 };
      if (room.phase !== 'lobby') return { error: '当前已在对局中', status: 409 };
      const assigned = AvalonRules.assignRoles(room.players, room.roleConfig);
      if (!assigned.valid) {
        return { error: assigned.error || '人数或角色配置不符合开局条件', status: 400 };
      }

      const roleById = new Map(assigned.assignments.map((a) => [a.id, a.roleId]));
      room.players.forEach((pl, idx) => {
        pl.seat = idx + 1;
        pl.roleId = roleById.get(pl.id);
      });
      room.players.forEach((pl) => {
        pl.vision = AvalonRules.computePlayerVision(pl, room.players);
      });

      room.phase = 'reveal';
      room.roundIndex = 0;
      room.rejectTrack = 0;
      room.goodWins = 0;
      room.evilWins = 0;
      room.leaderIndex = Math.floor(Math.random() * room.players.length);
      room.proposedTeamIds = [];
      room.votes = {};
      room.missionCards = {};
      room.acks = new Set();
      room.voteHistory = [];
      room.missionHistory = [];
      room.lastVoteResult = null;
      room.lastMissionResult = null;
      room.assassination = null;
      room.winner = null;
      room.winReason = null;

      touchEvent(room, 'startGame', member.name);
      return { ok: true };
    }

    if (type === 'ackReveal') {
      if (room.phase !== 'reveal') return { error: '当前不在查看身份阶段', status: 409 };
      room.acks.add(member.id);
      if (room.acks.size >= room.players.length) {
        room.phase = 'propose';
        touchEvent(room, 'phasePropose', member.name);
      } else {
        touchEvent(room, 'ackReveal', member.name);
      }
      return { ok: true };
    }

    if (type === 'proposeTeam') {
      if (room.phase !== 'propose') return { error: '当前不在队长选队阶段', status: 409 };
      const leader = room.players[room.leaderIndex];
      if (!leader || leader.id !== member.id) {
        return { error: `当前由队长「${leader ? leader.name : ''}」选队`, status: 403 };
      }
      const rule = AvalonRules.getMissionRule(room.players.length, room.roundIndex);
      if (!rule) return { error: '任务轮次异常', status: 400 };

      const rawIds = Array.isArray(p.teamIds) ? p.teamIds : [];
      const uniqueIds = Array.from(new Set(rawIds.filter((id) => typeof id === 'string')));
      const validPlayerIds = new Set(room.players.map((pl) => pl.id));
      if (uniqueIds.length !== rule.size || uniqueIds.some((id) => !validPlayerIds.has(id))) {
        return { error: `本轮必须准确选择 ${rule.size} 名在座玩家出任务`, status: 400 };
      }

      room.proposedTeamIds = uniqueIds;
      room.votes = {};
      room.phase = 'vote';
      touchEvent(room, 'proposeTeam', member.name, { teamCount: uniqueIds.length });
      return { ok: true };
    }

    if (type === 'castVote') {
      if (room.phase !== 'vote') return { error: '当前不在表决阶段', status: 409 };
      if (typeof p.approve !== 'boolean') return { error: '投票参数无效', status: 400 };
      if (Object.prototype.hasOwnProperty.call(room.votes, member.id)) {
        return { error: '你已完成本轮投票', status: 409 };
      }
      room.votes[member.id] = p.approve;

      if (Object.keys(room.votes).length >= room.players.length) {
        let approveCount = 0;
        let rejectCount = 0;
        const details = room.players.map((pl) => {
          const ok = Boolean(room.votes[pl.id]);
          if (ok) approveCount += 1;
          else rejectCount += 1;
          return { id: pl.id, name: pl.name, seat: pl.seat, approve: ok };
        });

        const approved = approveCount > rejectCount;
        if (!approved) {
          room.rejectTrack += 1;
        }

        const leader = room.players[room.leaderIndex];
        const teamNames = room.proposedTeamIds.map((tid) => {
          const found = room.players.find((pl) => pl.id === tid);
          return found ? `${found.seat}号 ${found.name}` : tid;
        });

        const record = {
          id: deps.makeTokenId('avote'),
          roundIndex: room.roundIndex,
          round: room.roundIndex + 1,
          attempt: room.rejectTrack + (approved ? 1 : 0),
          leaderId: leader ? leader.id : '',
          leaderName: leader ? `${leader.seat}号 ${leader.name}` : '',
          teamIds: room.proposedTeamIds.slice(),
          teamNames,
          approveCount,
          rejectCount,
          approved,
          rejectTrackAfter: room.rejectTrack,
          details
        };

        room.voteHistory.push(record);
        room.lastVoteResult = record;

        if (!approved && room.rejectTrack >= 5) {
          room.phase = 'gameover';
          room.winner = 'evil';
          room.winReason = 'consecutive_rejects';
          touchEvent(room, 'gameover', member.name, { winner: 'evil', winReason: 'consecutive_rejects' });
        } else {
          room.phase = 'vote_result';
          touchEvent(room, 'voteResult', member.name, { approved });
        }
      } else {
        touchEvent(room, 'castVote', member.name);
      }
      return { ok: true };
    }

    if (type === 'castMission') {
      if (room.phase !== 'mission') return { error: '当前不在出任务阶段', status: 409 };
      if (!room.proposedTeamIds.includes(member.id)) {
        return { error: '你不在本轮出任务队员名单中', status: 403 };
      }
      if (typeof p.success !== 'boolean') return { error: '任务牌参数无效', status: 400 };
      if (Object.prototype.hasOwnProperty.call(room.missionCards, member.id)) {
        return { error: '你已提交任务牌', status: 409 };
      }

      const role = AvalonRules.ROLES[member.roleId];
      if (role && role.team === 'good' && p.success === false) {
        return { error: '好人阵营只能选择「任务成功」', status: 403 };
      }

      room.missionCards[member.id] = p.success;

      if (Object.keys(room.missionCards).length >= room.proposedTeamIds.length) {
        let successCount = 0;
        let failCount = 0;
        const cardPool = [];
        for (const tid of room.proposedTeamIds) {
          if (room.missionCards[tid]) {
            successCount += 1;
            cardPool.push('success');
          } else {
            failCount += 1;
            cardPool.push('fail');
          }
        }
        const evalRes = AvalonRules.evaluateMission(room.players.length, room.roundIndex, failCount);
        if (evalRes.success) room.goodWins += 1;
        else room.evilWins += 1;

        const teamNames = room.proposedTeamIds.map((tid) => {
          const found = room.players.find((pl) => pl.id === tid);
          return found ? `${found.seat}号 ${found.name}` : tid;
        });

        const record = {
          id: deps.makeTokenId('amiss'),
          roundIndex: room.roundIndex,
          round: room.roundIndex + 1,
          teamIds: room.proposedTeamIds.slice(),
          teamNames,
          successCount,
          failCount,
          failsRequired: evalRes.failsRequired,
          success: evalRes.success,
          cards: AvalonRules.shuffleArray(cardPool)
        };
        room.missionHistory.push(record);
        room.lastMissionResult = record;
        room.phase = 'mission_result';
        touchEvent(room, 'missionResult', member.name, { success: evalRes.success, failCount });
      } else {
        touchEvent(room, 'castMission', member.name);
      }
      return { ok: true };
    }

    if (type === 'nextPhase') {
      if (!isHost) return { error: '仅房主可推进下一阶段', status: 403 };

      if (room.phase === 'reveal') {
        room.phase = 'propose';
        touchEvent(room, 'phasePropose', member.name);
        return { ok: true };
      }

      if (room.phase === 'vote_result') {
        if (room.lastVoteResult && room.lastVoteResult.approved) {
          room.rejectTrack = 0;
          room.missionCards = {};
          room.phase = 'mission';
          touchEvent(room, 'phaseMission', member.name);
        } else {
          room.leaderIndex = (room.leaderIndex + 1) % room.players.length;
          room.proposedTeamIds = [];
          room.votes = {};
          room.phase = 'propose';
          touchEvent(room, 'phasePropose', member.name);
        }
        return { ok: true };
      }

      if (room.phase === 'mission_result') {
        if (room.evilWins >= 3) {
          room.phase = 'gameover';
          room.winner = 'evil';
          room.winReason = 'three_fails';
          touchEvent(room, 'gameover', member.name, { winner: 'evil', winReason: 'three_fails' });
        } else if (room.goodWins >= 3) {
          room.phase = 'assassinate';
          touchEvent(room, 'phaseAssassinate', member.name);
        } else {
          room.roundIndex += 1;
          room.rejectTrack = 0;
          room.leaderIndex = (room.leaderIndex + 1) % room.players.length;
          room.proposedTeamIds = [];
          room.votes = {};
          room.missionCards = {};
          room.phase = 'propose';
          touchEvent(room, 'phasePropose', member.name);
        }
        return { ok: true };
      }

      return { error: '当前阶段无需手动推进', status: 409 };
    }

    if (type === 'assassinate') {
      if (room.phase !== 'assassinate') return { error: '当前不在刺杀梅林阶段', status: 409 };
      if (member.roleId !== 'assassin') return { error: '仅刺客可以执行刺杀', status: 403 };
      const targetId = typeof p.targetId === 'string' ? p.targetId : '';
      const allowed = AvalonRules.getAssassinTargets(member, room.players);
      if (!allowed.some((t) => t.id === targetId)) {
        return { error: '刺杀目标无效', status: 400 };
      }
      const target = room.players.find((pl) => pl.id === targetId);
      const hitMerlin = Boolean(target && target.roleId === 'merlin');
      room.assassination = {
        assassinId: member.id,
        assassinName: `${member.seat}号 ${member.name}`,
        targetId: target.id,
        targetName: `${target.seat}号 ${target.name}`,
        targetRoleName: AvalonRules.ROLES[target.roleId] ? AvalonRules.ROLES[target.roleId].name : '',
        hitMerlin
      };
      room.winner = hitMerlin ? 'evil' : 'good';
      room.winReason = hitMerlin ? 'merlin_assassinated' : 'merlin_survived';
      room.phase = 'gameover';
      touchEvent(room, 'gameover', member.name, { winner: room.winner, winReason: room.winReason });
      return { ok: true };
    }

    if (type === 'restart') {
      if (!isHost) return { error: '仅房主可以重开对局', status: 403 };
      room.phase = 'lobby';
      room.roundIndex = 0;
      room.rejectTrack = 0;
      room.goodWins = 0;
      room.evilWins = 0;
      room.proposedTeamIds = [];
      room.votes = {};
      room.missionCards = {};
      room.acks = new Set();
      room.voteHistory = [];
      room.missionHistory = [];
      room.lastVoteResult = null;
      room.lastMissionResult = null;
      room.assassination = null;
      room.winner = null;
      room.winReason = null;
      room.players.forEach((pl) => {
        pl.roleId = null;
        pl.vision = null;
      });
      syncDefaultConfigIfAuto(room);
      touchEvent(room, 'restart', member.name);
      return { ok: true };
    }

    if (type === 'leave') {
      if (room.phase === 'lobby' || room.phase === 'gameover') {
        const idx = room.players.findIndex((pl) => pl.id === member.id);
        if (idx >= 0) {
          room.players.splice(idx, 1);
          for (const client of room.clients) {
            if (client.memberId === member.id) {
              try {
                client.res.end();
              } catch (_) {
                // ignore
              }
              room.clients.delete(client);
            }
          }
          if (room.players.length === 0) {
            rooms.delete(room.code);
            return { ok: true, deleted: true };
          }
          refreshSeats(room);
          if (room.hostId === member.id) {
            room.hostId = room.players[0].id;
          }
          syncDefaultConfigIfAuto(room);
          touchEvent(room, 'leave', member.name);
        }
        return { ok: true };
      }

      // Mid-game leave: close caller's SSE stream & transfer host if needed, without corrupting 5-10 player game state
      for (const client of room.clients) {
        if (client.memberId === member.id) {
          try {
            client.res.end();
          } catch (_) {
            // ignore
          }
          room.clients.delete(client);
        }
      }
      if (room.hostId === member.id) {
        const nextHost = room.players.find((pl) => pl.id !== member.id);
        if (nextHost) room.hostId = nextHost.id;
      }
      if (room.clients.size === 0 && room.players.length <= 1) {
        rooms.delete(room.code);
        return { ok: true, deleted: true };
      }
      touchEvent(room, 'leaveMidGame', member.name);
      return { ok: true };
    }

    return { error: '未知操作类型', status: 400 };
  }

  async function handleRequest(req, res, rawUrl, fullUrl, method) {
    if (rawUrl === '/api/avalon/rooms' && method === 'POST') {
      prune();
      if (rooms.size >= MAX_ROOMS) {
        deps.sendJson(res, 429, { ok: false, error: '当前阿瓦隆房间已满，请稍后再试' });
        return true;
      }
      let body;
      try {
        body = await deps.readJsonBody(req);
      } catch (err) {
        deps.sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }
      const code = generateCode();
      if (!code) {
        deps.sendJson(res, 503, { ok: false, error: '生成房号失败，请重试' });
        return true;
      }
      const hostName = deps.clampName(body.hostName, '房主', 12);
      const host = { id: deps.makeTokenId('avm'), name: hostName, seat: 1, roleId: null, vision: null };
      const room = {
        code,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        hostId: host.id,
        phase: 'lobby',
        roleConfig: AvalonRules.getDefaultRoleConfig(5),
        customConfig: false,
        roundIndex: 0,
        rejectTrack: 0,
        goodWins: 0,
        evilWins: 0,
        leaderIndex: 0,
        proposedTeamIds: [],
        votes: {},
        missionCards: {},
        acks: new Set(),
        voteHistory: [],
        missionHistory: [],
        lastVoteResult: null,
        lastMissionResult: null,
        assassination: null,
        winner: null,
        winReason: null,
        players: [host],
        eventSeq: 1,
        lastEvent: { seq: 1, type: 'create', actorName: hostName, at: Date.now() },
        clients: new Set()
      };
      rooms.set(code, room);
      deps.sendJson(res, 201, {
        ok: true,
        code,
        memberId: host.id,
        room: serializeForMember(room, host.id)
      });
      return true;
    }

    const previewMatch = rawUrl.match(/^\/api\/avalon\/rooms\/(\d{4})$/);
    if (previewMatch && method === 'GET') {
      const code = previewMatch[1];
      const room = rooms.get(code);
      if (!room) {
        deps.sendJson(res, 404, { ok: false, error: '未找到该阿瓦隆房间或已解散' });
        return true;
      }
      const parsedUrl = new URL(fullUrl, 'http://localhost');
      const memberId = parsedUrl.searchParams.get('memberId');
      if (memberId && room.players.some((pl) => pl.id === memberId)) {
        deps.sendJson(res, 200, { ok: true, room: serializeForMember(room, memberId) });
        return true;
      }
      deps.sendJson(res, 200, { ok: true, summary: getRoomSummary(code) });
      return true;
    }

    const joinMatch = rawUrl.match(/^\/api\/avalon\/rooms\/(\d{4})\/join$/);
    if (joinMatch && method === 'POST') {
      const room = rooms.get(joinMatch[1]);
      if (!room) {
        deps.sendJson(res, 404, { ok: false, error: '未找到该阿瓦隆房间或已解散' });
        return true;
      }
      let body;
      try {
        body = await deps.readJsonBody(req);
      } catch (err) {
        deps.sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }
      const nickname = deps.clampName(body.nickname, '', 12);
      if (!nickname) {
        deps.sendJson(res, 400, { ok: false, error: '请填写你的昵称' });
        return true;
      }
      if (typeof body.memberId === 'string') {
        const existing = room.players.find((pl) => pl.id === body.memberId);
        if (existing) {
          if (room.phase === 'lobby') existing.name = nickname;
          touchEvent(room, 'rejoin', existing.name);
          broadcast(room);
          deps.sendJson(res, 200, {
            ok: true,
            code: room.code,
            memberId: existing.id,
            room: serializeForMember(room, existing.id)
          });
          return true;
        }
      }
      if (room.phase !== 'lobby') {
        deps.sendJson(res, 409, { ok: false, error: '该房间对局已开始，请等下一局或使用原设备重连' });
        return true;
      }
      if (room.players.length >= AvalonRules.MAX_PLAYERS) {
        deps.sendJson(res, 409, { ok: false, error: `阿瓦隆人数已满（上限 ${AvalonRules.MAX_PLAYERS} 人）` });
        return true;
      }
      const member = {
        id: deps.makeTokenId('avm'),
        name: nickname,
        seat: room.players.length + 1,
        roleId: null,
        vision: null
      };
      room.players.push(member);
      syncDefaultConfigIfAuto(room);
      touchEvent(room, 'join', nickname);
      broadcast(room);
      deps.sendJson(res, 200, {
        ok: true,
        code: room.code,
        memberId: member.id,
        room: serializeForMember(room, member.id)
      });
      return true;
    }

    const streamMatch = rawUrl.match(/^\/api\/avalon\/rooms\/(\d{4})\/stream$/);
    if (streamMatch && method === 'GET') {
      const room = rooms.get(streamMatch[1]);
      if (!room) {
        deps.sendJson(res, 404, { ok: false, error: '未找到该阿瓦隆房间' });
        return true;
      }
      const parsedUrl = new URL(fullUrl, 'http://localhost');
      const memberId = parsedUrl.searchParams.get('memberId') || '';
      if (!room.players.some((pl) => pl.id === memberId)) {
        deps.sendJson(res, 403, { ok: false, error: '请先加入该房间' });
        return true;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(': connected\n\n');
      res.write(`event: state\ndata: ${JSON.stringify(serializeForMember(room, memberId))}\n\n`);

      const client = { res, memberId };
      room.clients.add(client);

      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (_) {
          clearInterval(heartbeat);
          room.clients.delete(client);
        }
      }, 20000);
      heartbeat.unref();

      req.on('close', () => {
        clearInterval(heartbeat);
        room.clients.delete(client);
      });
      return true;
    }

    const actionMatch = rawUrl.match(/^\/api\/avalon\/rooms\/(\d{4})\/action$/);
    if (actionMatch && method === 'POST') {
      const room = rooms.get(actionMatch[1]);
      if (!room) {
        deps.sendJson(res, 404, { ok: false, error: '未找到该房间或已解散' });
        return true;
      }
      let body;
      try {
        body = await deps.readJsonBody(req);
      } catch (err) {
        deps.sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return true;
      }
      const member = room.players.find((pl) => pl.id === body.memberId);
      if (!member) {
        deps.sendJson(res, 403, { ok: false, error: '你已不在该房间内' });
        return true;
      }
      const result = applyAction(room, member, body.type, body.payload);
      if (result.error) {
        deps.sendJson(res, result.status || 400, { ok: false, error: result.error });
        return true;
      }
      if (!result.deleted) {
        broadcast(room);
        deps.sendJson(res, 200, { ok: true, room: serializeForMember(room, member.id) });
      } else {
        deps.sendJson(res, 200, { ok: true, deleted: true });
      }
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

module.exports = { createAvalonManager };
