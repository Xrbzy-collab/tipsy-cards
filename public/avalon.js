(function () {
  'use strict';

  var ARules = window.AvalonRules;
  var Sound = window.TipsySound;
  var FB = window.TipsyFirebase || null;
  var STORAGE_KEY = 'avalon_room_session_v1';

  var session = null; // { code, memberId, nickname }
  var room = null;
  var eventSource = null;
  var lastEventSeq = 0;
  var identityVisible = false;
  var selectedTeamIds = [];
  var selectedAssassinTargetId = '';
  var lastRenderedQrCode = '';
  var lastLobbySeatsSig = '';
  var roleToggleButtons = null;
  var configPendingTimer = null;
  var configInFlight = false;
  var configVersion = 0;
  var configSyncedVersion = 0;
  var optimisticRoleConfig = null;
  var configFlushResolvers = [];

  var els = {
    view: document.getElementById('view-avalon'),
    btnBackLobby: document.getElementById('av-btn-back-lobby'),
    btnRoomBadge: document.getElementById('av-btn-room-badge'),
    roomBadgeLabel: document.getElementById('av-room-badge-label'),
    btnHistory: document.getElementById('av-btn-history'),
    btnRules: document.getElementById('av-btn-rules'),
    entryView: document.getElementById('av-entry-view'),
    activeView: document.getElementById('av-active-view'),
    tabCreate: document.getElementById('av-tab-create'),
    tabJoin: document.getElementById('av-tab-join'),
    createForm: document.getElementById('av-create-form'),
    hostNick: document.getElementById('av-host-nick'),
    joinForm: document.getElementById('av-join-form'),
    codeInput: document.getElementById('av-code-input'),
    previewHint: document.getElementById('av-preview-hint'),
    joinNick: document.getElementById('av-join-nick'),
    lobbyStage: document.getElementById('av-lobby-stage'),
    lobbyCode: document.getElementById('av-lobby-code'),
    lobbyCountText: document.getElementById('av-lobby-count-text'),
    lobbyQr: document.getElementById('av-lobby-qr'),
    btnCopyLink: document.getElementById('av-btn-copy-link'),
    btnLeaveLobby: document.getElementById('av-btn-leave-lobby'),
    btnShuffleSeats: document.getElementById('av-btn-shuffle-seats'),
    lobbyPlayers: document.getElementById('av-lobby-players'),
    configRatio: document.getElementById('av-config-ratio'),
    btnResetConfig: document.getElementById('av-btn-reset-config'),
    roleToggles: document.getElementById('av-role-toggles'),
    configFillers: document.getElementById('av-config-fillers'),
    configAlert: document.getElementById('av-config-alert'),
    btnStartGame: document.getElementById('av-btn-start-game'),
    waitHostStart: document.getElementById('av-wait-host-start'),
    gameStage: document.getElementById('av-game-stage'),
    missionTrack: document.getElementById('av-mission-track'),
    rejectDots: document.getElementById('av-reject-dots'),
    rejectText: document.getElementById('av-reject-text'),
    identityToggle: document.getElementById('av-identity-toggle'),
    identityToggleText: document.getElementById('av-identity-toggle-text'),
    identityChevron: document.getElementById('av-identity-chevron'),
    identityCard: document.getElementById('av-identity-card'),
    phasePanel: document.getElementById('av-phase-panel'),
    gameSeats: document.getElementById('av-game-seats'),
    modalRoom: document.getElementById('modal-av-room'),
    modalCode: document.getElementById('av-modal-code'),
    modalMeta: document.getElementById('av-modal-meta'),
    modalQr: document.getElementById('av-modal-qr'),
    modalCopy: document.getElementById('av-modal-copy'),
    modalLeave: document.getElementById('av-modal-leave'),
    modalRestart: document.getElementById('av-modal-restart'),
    modalHistory: document.getElementById('modal-av-history'),
    historyBody: document.getElementById('av-history-body'),
    modalRules: document.getElementById('modal-av-rules'),
    rulesBody: document.getElementById('av-rules-body')
  };

  function router() {
    return window.TipsyRouter || null;
  }

  function toast(msg) {
    if (router() && router().showToast) router().showToast(msg);
  }

  function confirmDialog(title, msg, okLabel, onOk) {
    if (router() && router().openConfirm) router().openConfirm(title, msg, okLabel, onOk);
    else if (typeof onOk === 'function') onOk();
  }

  function clearEl(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function getInviteUrl(code) {
    return window.location.origin + '/?game=avalon&room=' + encodeURIComponent(code);
  }

  function copyLink(code) {
    var url = getInviteUrl(code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(function () {
          toast('已复制阿瓦隆房间邀请链接');
        })
        .catch(function () {
          toast('请手动复制：' + url);
        });
    } else {
      toast('请手动复制：' + url);
    }
  }

  function renderQrInto(container, code) {
    if (!container || !FB || typeof FB.generateQrSvg !== 'function') return;
    var url = getInviteUrl(code);
    FB.generateQrSvg(url)
      .then(function (svgString) {
        var parser = new DOMParser();
        var doc = parser.parseFromString(svgString, 'image/svg+xml');
        var svgEl = doc.documentElement;
        if (svgEl && svgEl.tagName && svgEl.tagName.toLowerCase() === 'svg') {
          clearEl(container);
          container.appendChild(document.importNode(svgEl, true));
        }
      })
      .catch(function () {});
  }

  function saveSession() {
    try {
      if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      // ignore
    }
  }

  function closeStream() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  }

  function resetPendingConfigSync() {
    if (configPendingTimer) {
      window.clearTimeout(configPendingTimer);
      configPendingTimer = null;
    }
    configInFlight = false;
    configVersion = 0;
    configSyncedVersion = 0;
    optimisticRoleConfig = null;
    var waiters = configFlushResolvers.splice(0);
    waiters.forEach(function (fn) {
      fn();
    });
  }

  function resolveConfigWaitersIfSettled() {
    if (!configPendingTimer && !configInFlight && configVersion === configSyncedVersion) {
      var waiters = configFlushResolvers.splice(0);
      waiters.forEach(function (fn) {
        fn();
      });
    }
  }

  function applyIncomingRoom(next, fromStream) {
    if (!next) return;
    var nextSeq = next.eventSeq || 0;
    if (room && nextSeq > 0 && nextSeq <= lastEventSeq) {
      return;
    }

    var prevPhase = room ? room.phase : null;
    var prevSeq = lastEventSeq;

    if (optimisticRoleConfig && next.phase === 'lobby' && next.self && next.self.isHost) {
      next = Object.assign({}, next, {
        roleConfig: Object.assign({}, optimisticRoleConfig),
        configStatus: ARules.validateRoleConfig(next.players.length, optimisticRoleConfig)
      });
    } else if (next.phase !== 'lobby') {
      resetPendingConfigSync();
    }

    room = next;
    if (nextSeq > lastEventSeq) lastEventSeq = nextSeq;

    if (prevPhase !== next.phase) {
      selectedTeamIds = [];
      selectedAssassinTargetId = '';
      if (next.phase === 'reveal') {
        identityVisible = false;
      }
    }

    if (fromStream && prevSeq > 0 && next.lastEvent && next.lastEvent.seq > prevSeq) {
      var t = next.lastEvent.type;
      if (t === 'startGame' && Sound) Sound.playShuffle();
      else if (t === 'proposeTeam' && Sound) Sound.playFlip();
      else if (t === 'voteResult' && Sound) {
        if (next.lastEvent.approved) Sound.playConsumable();
        else Sound.playUndo();
      } else if (t === 'missionResult' && Sound) {
        if (next.lastEvent.success) Sound.playExclusive();
        else Sound.playCupPour();
      } else if (t === 'gameover' && Sound) {
        Sound.playCupDrink();
      }
    }

    render();
    if (router() && router().onAvalonStateChange) router().onAvalonStateChange();
  }

  function connectStream(code, memberId) {
    closeStream();
    var es = new EventSource(
      '/api/avalon/rooms/' + encodeURIComponent(code) + '/stream?memberId=' + encodeURIComponent(memberId)
    );
    eventSource = es;

    es.addEventListener('state', function (ev) {
      var next;
      try {
        next = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      applyIncomingRoom(next, true);
    });

    es.onerror = function () {
      if (session) {
        fetch('/api/avalon/rooms/' + session.code)
          .then(function (r) {
            if (r.status === 404) {
              clearRoomState('阿瓦隆房间已解散或过期');
            }
          })
          .catch(function () {});
      }
    };
  }

  function clearRoomState(msg) {
    closeStream();
    resetPendingConfigSync();
    session = null;
    room = null;
    lastEventSeq = 0;
    lastRenderedQrCode = '';
    lastLobbySeatsSig = '';
    identityVisible = false;
    selectedTeamIds = [];
    selectedAssassinTargetId = '';
    saveSession();
    els.modalRoom.hidden = true;
    els.modalHistory.hidden = true;
    render();
    if (router() && router().onAvalonStateChange) router().onAvalonStateChange();
    if (msg) toast(msg);
  }

  async function syncRoleConfigNow() {
    if (configPendingTimer) {
      window.clearTimeout(configPendingTimer);
      configPendingTimer = null;
    }
    if (!session || !room || room.phase !== 'lobby' || !optimisticRoleConfig) {
      resolveConfigWaitersIfSettled();
      return;
    }
    if (configInFlight) return;

    configInFlight = true;
    var sendingVersion = configVersion;
    var payload = Object.assign({}, optimisticRoleConfig);

    try {
      var res = await fetch('/api/avalon/rooms/' + session.code + '/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: session.memberId, type: 'updateConfig', payload: payload })
      });
      var data = await res.json();
      configInFlight = false;

      if (!data.ok) {
        optimisticRoleConfig = null;
        configSyncedVersion = configVersion;
        toast(data.error || '板子保存失败');
        if (data.room) applyIncomingRoom(data.room, false);
        resolveConfigWaitersIfSettled();
        return;
      }

      configSyncedVersion = Math.max(configSyncedVersion, sendingVersion);
      if (configVersion > configSyncedVersion && optimisticRoleConfig) {
        syncRoleConfigNow();
        return;
      }

      optimisticRoleConfig = null;
      if (data.room) {
        var nextSeq = data.room.eventSeq || 0;
        if (nextSeq > lastEventSeq) {
          room = data.room;
          lastEventSeq = nextSeq;
          renderRoleConfigSection();
        }
      }
      resolveConfigWaitersIfSettled();
    } catch (_) {
      configInFlight = false;
      optimisticRoleConfig = null;
      configSyncedVersion = configVersion;
      toast('网络波动，板子同步失败');
      resolveConfigWaitersIfSettled();
    }
  }

  function scheduleRoleConfigSync() {
    if (configPendingTimer) window.clearTimeout(configPendingTimer);
    configPendingTimer = window.setTimeout(function () {
      configPendingTimer = null;
      syncRoleConfigNow();
    }, 180);
  }

  function flushPendingConfig() {
    if (!configPendingTimer && !configInFlight && configVersion === configSyncedVersion) {
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      configFlushResolvers.push(resolve);
      syncRoleConfigNow();
    });
  }

  function toggleRoleOptimistic(roleId) {
    if (!room || room.phase !== 'lobby' || !room.self || !room.self.isHost) return;
    var base = optimisticRoleConfig || room.roleConfig || ARules.getDefaultRoleConfig(room.players.length || 5);
    var nextCfg = Object.assign({}, base);
    nextCfg[roleId] = !base[roleId];
    nextCfg = ARules.normalizeRoleConfig(nextCfg);

    optimisticRoleConfig = nextCfg;
    configVersion += 1;
    room.roleConfig = nextCfg;
    room.configStatus = ARules.validateRoleConfig(room.players.length, nextCfg);

    renderRoleConfigSection();
    scheduleRoleConfigSync();
  }

  async function sendAction(type, payload) {
    if (!session) return;
    try {
      var res = await fetch('/api/avalon/rooms/' + session.code + '/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: session.memberId, type: type, payload: payload || {} })
      });
      var data = await res.json();
      if (!data.ok) {
        toast(data.error || '操作失败');
        return false;
      }
      if (data.deleted) {
        clearRoomState('已退出阿瓦隆房间');
        return true;
      }
      if (data.room) {
        applyIncomingRoom(data.room, false);
      }
      return true;
    } catch (_) {
      toast('网络波动，请重试');
      return false;
    }
  }

  /* ---- Rendering ---- */

  function render() {
    var inRoom = Boolean(session && room);
    els.entryView.hidden = inRoom;
    els.activeView.hidden = !inRoom;
    els.btnRoomBadge.hidden = !inRoom;
    els.btnHistory.hidden = !inRoom || room.phase === 'lobby';

    if (!inRoom) return;

    els.roomBadgeLabel.textContent = '房 ' + room.code;
    var isLobby = room.phase === 'lobby';
    els.lobbyStage.hidden = !isLobby;
    els.gameStage.hidden = isLobby;

    if (isLobby) {
      renderLobbyPhase();
    } else {
      renderGamePhase();
    }

    if (!els.modalRoom.hidden) renderRoomModal();
    if (!els.modalHistory.hidden) renderHistoryModal();
  }

  function ensureRoleToggleButtons() {
    if (roleToggleButtons) return roleToggleButtons;
    roleToggleButtons = {};
    clearEl(els.roleToggles);
    var toggleIds = ['percival', 'morgana', 'mordred', 'oberon'];
    toggleIds.forEach(function (roleId) {
      var meta = ARules.ROLES[roleId];
      var btn = createEl('button', 'av-role-toggle ' + (meta.team === 'good' ? 'is-good' : 'is-evil'));
      btn.type = 'button';
      btn.setAttribute('data-role-id', roleId);
      var labelSpan = createEl('span', 'av-role-name', meta.icon + ' ' + meta.name);
      var stateSpan = createEl('span', 'av-role-state', '未选');
      btn.appendChild(labelSpan);
      btn.appendChild(stateSpan);
      btn.addEventListener('click', function () {
        toggleRoleOptimistic(roleId);
      });
      els.roleToggles.appendChild(btn);
      roleToggleButtons[roleId] = { btn: btn, stateSpan: stateSpan, team: meta.team };
    });
    return roleToggleButtons;
  }

  function renderRoleConfigSection() {
    if (!room) return;
    var isHost = Boolean(room.self && room.self.isHost);
    var count = room.players.length;
    var activeConfig = optimisticRoleConfig || room.roleConfig || {};
    var status = optimisticRoleConfig
      ? ARules.validateRoleConfig(count, activeConfig)
      : room.configStatus || ARules.validateRoleConfig(count, activeConfig);
    var quota = ARules.TEAM_COUNTS[count];

    els.configRatio.textContent = quota
      ? count + ' 人局 · 蓝方 ' + quota.good + ' 好人 vs 红方 ' + quota.evil + ' 坏人'
      : '当前 ' + count + ' 人 · 集齐 5~10 人后自动匹配官方板子';
    els.btnResetConfig.hidden = !isHost;

    var buttons = ensureRoleToggleButtons();
    ['percival', 'morgana', 'mordred', 'oberon'].forEach(function (roleId) {
      var entry = buttons[roleId];
      if (!entry) return;
      var on = Boolean(activeConfig[roleId]);
      entry.btn.disabled = !isHost;
      entry.btn.classList.toggle('is-on', on);
      entry.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      entry.stateSpan.textContent = on ? '已开启' : '未选';
    });

    if (status.valid && status.counts) {
      var servants = status.counts.servant || 0;
      var minions = status.counts.minion || 0;
      els.configFillers.textContent =
        '系统自动补齐：亚瑟忠臣 ×' + servants + '，莫德雷德爪牙 ×' + minions + '。';
    } else {
      els.configFillers.textContent = '梅林与刺客默认锁定开启，其余名额将按人数自动补齐忠臣与爪牙。';
    }

    if (!status.valid && status.error) {
      els.configAlert.textContent = status.error;
      els.configAlert.classList.add('is-error');
      els.configAlert.hidden = false;
    } else if (status.warning) {
      els.configAlert.textContent = status.warning;
      els.configAlert.classList.remove('is-error');
      els.configAlert.hidden = false;
    } else {
      els.configAlert.hidden = true;
    }

    els.btnStartGame.hidden = !isHost;
    els.btnStartGame.disabled = !status.valid;
    els.btnStartGame.textContent = status.valid ? '开始发牌（' + count + ' 人局）' : '等待凑齐 5~10 人开局';
    els.waitHostStart.hidden = isHost;
  }

  function renderLobbyPhase() {
    var isHost = Boolean(room.self && room.self.isHost);
    els.lobbyCode.textContent = room.code;
    var count = room.players.length;
    els.lobbyCountText.textContent =
      count < ARules.MIN_PLAYERS
        ? '当前 ' + count + ' 人 · 还差 ' + (ARules.MIN_PLAYERS - count) + ' 人即可开局（5~10 人）'
        : '当前 ' + count + ' 人 · 已满足 5~10 人开局条件';

    if (lastRenderedQrCode !== room.code) {
      lastRenderedQrCode = room.code;
      renderQrInto(els.lobbyQr, room.code);
    }

    els.btnShuffleSeats.hidden = !isHost || count < 2;

    var selfId = room.self ? room.self.id : '';
    var seatsSig = room.players
      .map(function (p) {
        return p.seat + ':' + p.id + ':' + p.name + ':' + (p.isHost ? '1' : '0') + ':' + (p.id === selfId ? '1' : '0');
      })
      .join('|');
    if (seatsSig !== lastLobbySeatsSig) {
      lastLobbySeatsSig = seatsSig;
      clearEl(els.lobbyPlayers);
      room.players.forEach(function (p) {
        var card = createEl('div', 'av-seat-card');
        var left = createEl('span', 'av-seat-left');
        left.appendChild(createEl('span', 'av-seat-num', String(p.seat)));
        left.appendChild(createEl('span', 'av-seat-name', p.name + (p.id === selfId ? '(我)' : '')));
        card.appendChild(left);
        if (p.isHost) card.appendChild(createEl('span', 'av-host-badge', '👑 房主'));
        els.lobbyPlayers.appendChild(card);
      });
    }

    renderRoleConfigSection();
  }

  function renderMissionBoard() {
    clearEl(els.missionTrack);
    var plan = room.missionPlan || [];
    var historyByRound = {};
    (room.missionHistory || []).forEach(function (m) {
      historyByRound[m.roundIndex] = m;
    });

    plan.forEach(function (slot, idx) {
      var hist = historyByRound[idx];
      var cls = 'av-mission-disc';
      if (hist) cls += hist.success ? ' is-good' : ' is-evil';
      else if (idx === room.roundIndex && room.phase !== 'gameover' && room.phase !== 'assassinate') cls += ' is-current';

      var disc = createEl('div', cls);
      disc.appendChild(createEl('span', 'av-disc-round', '第' + slot.round + '轮'));
      disc.appendChild(createEl('span', 'av-disc-size', hist ? (hist.success ? '蓝' : '红') : slot.size + '人'));
      var sub = hist
        ? hist.failCount > 0
          ? hist.failCount + '败'
          : '全胜'
        : slot.failsRequired >= 2
          ? '2败保护'
          : '1败即负';
      disc.appendChild(createEl('span', 'av-disc-tag', sub));
      els.missionTrack.appendChild(disc);
    });

    clearEl(els.rejectDots);
    for (var i = 0; i < 5; i++) {
      els.rejectDots.appendChild(createEl('span', 'av-reject-dot' + (i < room.rejectTrack ? ' is-filled' : '')));
    }
    els.rejectText.textContent = room.rejectTrack + ' / 5';
  }

  function renderIdentityDrawer() {
    var self = room.self;
    if (!self || !self.role) {
      els.identityCard.hidden = true;
      return;
    }

    els.identityToggle.setAttribute('aria-expanded', identityVisible ? 'true' : 'false');
    els.identityChevron.textContent = identityVisible ? '▴' : '▾';
    els.identityToggleText.textContent = identityVisible
      ? '👁️ 点击立刻隐藏身份（防邻座偷瞄）'
      : '🔒 点击查看我的身份与视野（防偷看）';

    els.identityCard.hidden = !identityVisible;
    els.identityCard.className = 'av-identity-card ' + (self.role.team === 'good' ? 'is-good' : 'is-evil');
    clearEl(els.identityCard);

    if (!identityVisible) return;

    var head = createEl('div', 'av-id-head');
    head.appendChild(createEl('div', 'av-id-title', self.role.icon + ' ' + self.role.name));
    head.appendChild(
      createEl(
        'span',
        'av-role-chip ' + (self.role.team === 'good' ? 'is-good' : 'is-evil'),
        self.role.team === 'good' ? '蓝方 · 好人阵营' : '红方 · 坏人阵营'
      )
    );
    els.identityCard.appendChild(head);
    els.identityCard.appendChild(createEl('p', 'av-phase-sub', self.role.shortDesc));

    if (self.vision) {
      var vBox = createEl('div', 'av-vision-box');
      vBox.appendChild(createEl('div', 'av-vision-headline', self.vision.headline));
      if (self.vision.targets && self.vision.targets.length > 0) {
        var tWrap = createEl('div', 'av-vision-targets');
        self.vision.targets.forEach(function (t) {
          tWrap.appendChild(createEl('span', 'av-role-chip is-evil', t.seat + '号 ' + t.name));
        });
        vBox.appendChild(tWrap);
      }
      if (self.vision.note) vBox.appendChild(createEl('p', 'token-meta', self.vision.note));
      els.identityCard.appendChild(vBox);
    }
  }

  function renderGameSeats() {
    clearEl(els.gameSeats);
    room.players.forEach(function (p) {
      var cls = 'av-seat-pill';
      if (p.isLeader) cls += ' is-leader';
      if (p.onTeam) cls += ' is-team';
      var text = p.seat + '号 ' + p.name;
      if (p.isLeader) text = '⭐ ' + text;
      if (p.onTeam) text += ' 🛡️';
      if (room.phase === 'reveal' && p.acked) text += ' ✓';
      if (room.phase === 'vote' && p.voted) text += ' ✓';
      if (room.phase === 'mission' && p.onTeam && p.missionSubmitted) text += ' ✓';
      els.gameSeats.appendChild(createEl('span', cls, text));
    });
  }

  function renderGamePhase() {
    renderMissionBoard();
    renderIdentityDrawer();
    renderGameSeats();

    var panel = els.phasePanel;
    clearEl(panel);
    var self = room.self || {};
    var isHost = Boolean(self.isHost);
    var roundNum = room.roundIndex + 1;
    var rule = room.currentMissionRule || { size: 2, failsRequired: 1 };

    if (room.phase === 'reveal') {
      panel.appendChild(createEl('h3', 'av-phase-title', '步骤 1 · 请秘密查看你的身份'));
      panel.appendChild(
        createEl(
          'p',
          'av-phase-sub',
          '点击上方「查看我的身份与视野」确认角色与视野后再次收起。全员确认后自动进入第 1 轮选队（已确认 ' +
            room.ackProgress.confirmed +
            ' / ' +
            room.ackProgress.total +
            ' 人）。'
        )
      );
      if (!self.acked) {
        var ackBtn = createEl('button', 'ctrl-btn primary', '我已记住身份，准备开始');
        ackBtn.type = 'button';
        ackBtn.addEventListener('click', function () {
          identityVisible = false;
          sendAction('ackReveal', {});
        });
        panel.appendChild(ackBtn);
      } else {
        panel.appendChild(createEl('p', 'token-meta centered-note', '✓ 你已确认身份，等待其他玩家确认…'));
      }
      if (isHost) {
        var skipBtn = createEl('button', 'ctrl-btn secondary', '房主直接进入第 1 轮选队 →');
        skipBtn.type = 'button';
        skipBtn.addEventListener('click', function () {
          sendAction('nextPhase', {});
        });
        panel.appendChild(skipBtn);
      }
      return;
    }

    if (room.phase === 'propose') {
      var protectHint = rule.failsRequired >= 2 ? '（本轮为双败保护轮：需 2 张失败才失败）' : '';
      if (self.isLeader) {
        panel.appendChild(createEl('h3', 'av-phase-title', '⭐ 你是第 ' + roundNum + ' 轮队长'));
        panel.appendChild(
          createEl(
            'p',
            'av-phase-sub',
            '请勾选 ' + rule.size + ' 名出任务队员' + protectHint + '，点「确认提名」后全桌同步开始投票。'
          )
        );
        var grid = createEl('div', 'av-seat-grid');
        room.players.forEach(function (p) {
          var selected = selectedTeamIds.indexOf(p.id) >= 0;
          var btn = createEl('button', 'av-seat-card is-selectable' + (selected ? ' is-selected' : ''));
          btn.type = 'button';
          var left = createEl('span', '', '');
          left.style.display = 'inline-flex';
          left.style.alignItems = 'center';
          left.style.gap = '6px';
          left.appendChild(createEl('span', 'av-seat-num', String(p.seat)));
          left.appendChild(createEl('span', '', p.name));
          btn.appendChild(left);
          btn.appendChild(createEl('span', '', selected ? '🛡️' : ''));
          btn.addEventListener('click', function () {
            var idx = selectedTeamIds.indexOf(p.id);
            if (idx >= 0) {
              selectedTeamIds.splice(idx, 1);
            } else if (selectedTeamIds.length < rule.size) {
              selectedTeamIds.push(p.id);
            } else {
              toast('本轮最多选择 ' + rule.size + ' 人，请先取消 1 位');
              return;
            }
            renderGamePhase();
          });
          grid.appendChild(btn);
        });
        panel.appendChild(grid);

        var submitBtn = createEl(
          'button',
          'ctrl-btn primary',
          '确认提名（已选 ' + selectedTeamIds.length + ' / ' + rule.size + ' 人）'
        );
        submitBtn.type = 'button';
        submitBtn.disabled = selectedTeamIds.length !== rule.size;
        submitBtn.addEventListener('click', function () {
          sendAction('proposeTeam', { teamIds: selectedTeamIds.slice() });
        });
        panel.appendChild(submitBtn);
      } else {
        panel.appendChild(createEl('h3', 'av-phase-title', '第 ' + roundNum + ' 轮 · 等待队长提名'));
        panel.appendChild(
          createEl(
            'p',
            'av-phase-sub',
            '当前队长「' +
              room.leaderName +
              '」正在挑选 ' +
              rule.size +
              ' 名队员' +
              protectHint +
              '。确认提名后全桌将同时进入表决。'
          )
        );
      }
      return;
    }

    if (room.phase === 'vote') {
      panel.appendChild(createEl('h3', 'av-phase-title', '第 ' + roundNum + ' 轮 · 全员暗投表决'));
      panel.appendChild(
        createEl(
          'p',
          'av-phase-sub',
          '队长「' +
            room.leaderName +
            '」提名以下 ' +
            room.proposedTeamIds.length +
            ' 人出任务（已投 ' +
            room.voteProgress.submitted +
            ' / ' +
            room.voteProgress.total +
            '）：'
        )
      );
      var teamChips = createEl('div', 'av-vote-chips');
      room.players.forEach(function (p) {
        if (p.onTeam) teamChips.appendChild(createEl('span', 'av-role-chip is-good', '🛡️ ' + p.seat + '号 ' + p.name));
      });
      panel.appendChild(teamChips);

      if (!self.hasVoted) {
        var actions = createEl('div', 'av-vote-actions');
        var yesBtn = createEl('button', 'ctrl-btn av-btn-approve', '✅ 同意发车');
        yesBtn.type = 'button';
        yesBtn.addEventListener('click', function () {
          sendAction('castVote', { approve: true });
        });
        var noBtn = createEl('button', 'ctrl-btn av-btn-reject', '❌ 反对');
        noBtn.type = 'button';
        noBtn.addEventListener('click', function () {
          sendAction('castVote', { approve: false });
        });
        actions.appendChild(yesBtn);
        actions.appendChild(noBtn);
        panel.appendChild(actions);
      } else {
        panel.appendChild(
          createEl(
            'p',
            'av-alert',
            '你已投票：' + (self.myVote ? '✅ 同意发车' : '❌ 反对') + ' · 等待全员投齐后同时亮票…'
          )
        );
      }
      return;
    }

    if (room.phase === 'vote_result' && room.lastVoteResult) {
      var vr = room.lastVoteResult;
      panel.appendChild(
        createEl(
          'h3',
          'av-phase-title',
          vr.approved
            ? '✅ 组队通过！（' + vr.approveCount + ' 同意 : ' + vr.rejectCount + ' 反对）'
            : '❌ 组队流局（' + vr.approveCount + ' 同意 : ' + vr.rejectCount + ' 反对 · 连续流局 ' + vr.rejectTrackAfter + '/5）'
        )
      );
      panel.appendChild(createEl('p', 'av-phase-sub', '提名阵容：' + vr.teamNames.join('、')));
      var chips = createEl('div', 'av-vote-chips');
      vr.details.forEach(function (d) {
        chips.appendChild(
          createEl(
            'span',
            'av-vote-chip ' + (d.approve ? 'is-approve' : 'is-reject'),
            d.seat + '号 ' + d.name + (d.approve ? ' ✓' : ' ✕')
          )
        );
      });
      panel.appendChild(chips);

      if (isHost) {
        var nextBtn = createEl(
          'button',
          'ctrl-btn primary',
          vr.approved ? '进入出任务阶段 →' : '移交下一位队长重新提名 →'
        );
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', function () {
          sendAction('nextPhase', {});
        });
        panel.appendChild(nextBtn);
      } else {
        panel.appendChild(createEl('p', 'token-meta centered-note', '等待房主点击进入下一步…'));
      }
      return;
    }

    if (room.phase === 'mission') {
      panel.appendChild(createEl('h3', 'av-phase-title', '第 ' + roundNum + ' 轮 · 秘密执行任务'));
      panel.appendChild(
        createEl(
          'p',
          'av-phase-sub',
          '出队成员秘密提交任务牌（已提交 ' + room.missionProgress.submitted + ' / ' + room.missionProgress.total + '）：'
        )
      );
      var mChips = createEl('div', 'av-vote-chips');
      room.players.forEach(function (p) {
        if (p.onTeam) {
          mChips.appendChild(
            createEl('span', 'av-role-chip is-good', '🛡️ ' + p.seat + '号 ' + p.name + (p.missionSubmitted ? ' ✓' : ''))
          );
        }
      });
      panel.appendChild(mChips);

      if (self.onTeam && !self.hasSubmittedMission) {
        var isEvil = Boolean(self.role && self.role.team === 'evil');
        var mActions = createEl('div', 'av-mission-actions');
        var succBtn = createEl('button', 'ctrl-btn av-btn-mission-good', '');
        succBtn.type = 'button';
        succBtn.appendChild(createEl('span', '', '🛡️'));
        succBtn.appendChild(createEl('span', '', '任务成功'));
        succBtn.addEventListener('click', function () {
          sendAction('castMission', { success: true });
        });
        mActions.appendChild(succBtn);

        var failBtn = createEl('button', 'ctrl-btn av-btn-mission-evil', '');
        failBtn.type = 'button';
        failBtn.disabled = !isEvil;
        failBtn.appendChild(createEl('span', '', '🗡️'));
        failBtn.appendChild(createEl('span', '', isEvil ? '任务失败' : '好人不可投失败'));
        failBtn.addEventListener('click', function () {
          if (!isEvil) return;
          sendAction('castMission', { success: false });
        });
        mActions.appendChild(failBtn);
        panel.appendChild(mActions);
      } else if (self.onTeam && self.hasSubmittedMission) {
        panel.appendChild(createEl('p', 'av-alert', '✓ 你已提交任务牌，等待其他队员提交…'));
      } else {
        panel.appendChild(createEl('p', 'token-meta centered-note', '你本轮未出队，请等待出队成员完成任务…'));
      }
      return;
    }

    if (room.phase === 'mission_result' && room.lastMissionResult) {
      var mr = room.lastMissionResult;
      panel.appendChild(
        createEl(
          'h3',
          'av-phase-title',
          mr.success
            ? '🛡️ 第 ' + mr.round + ' 轮任务成功！（蓝方 +1）'
            : '🗡️ 第 ' + mr.round + ' 轮任务失败！（红方 +1）'
        )
      );
      panel.appendChild(
        createEl(
          'p',
          'av-phase-sub',
          '共 ' +
            mr.successCount +
            ' 张成功、' +
            mr.failCount +
            ' 张失败' +
            (mr.failsRequired >= 2 ? '（本轮需 ≥ 2 张失败才判定失败）' : '') +
            ' · 当前比分 蓝 ' +
            room.goodWins +
            ' : ' +
            room.evilWins +
            ' 红'
        )
      );

      var cardRow = createEl('div', 'av-revealed-cards');
      (mr.cards || []).forEach(function (c) {
        var tile = createEl('div', 'av-mission-card-tile ' + (c === 'success' ? 'is-success' : 'is-fail'));
        tile.appendChild(createEl('span', '', c === 'success' ? '🛡️' : '🗡️'));
        tile.appendChild(createEl('span', '', c === 'success' ? '成功' : '失败'));
        cardRow.appendChild(tile);
      });
      panel.appendChild(cardRow);

      if (isHost) {
        var nextLabel =
          room.evilWins >= 3
            ? '揭晓终局结果 →'
            : room.goodWins >= 3
              ? '进入刺客刺杀梅林阶段 →'
              : '进入第 ' + (room.roundIndex + 2) + ' 轮 →';
        var mNextBtn = createEl('button', 'ctrl-btn primary', nextLabel);
        mNextBtn.type = 'button';
        mNextBtn.addEventListener('click', function () {
          sendAction('nextPhase', {});
        });
        panel.appendChild(mNextBtn);
      } else {
        panel.appendChild(createEl('p', 'token-meta centered-note', '等待房主点击进入下一步…'));
      }
      return;
    }

    if (room.phase === 'assassinate') {
      panel.appendChild(createEl('h3', 'av-phase-title', '🗡️ 终局阶段 · 刺客刺杀梅林'));
      if (self.role && self.role.id === 'assassin') {
        panel.appendChild(
          createEl('p', 'av-phase-sub', '蓝方已完成 3 次任务！请与队友商议后锁定 1 名玩家行刺，刺中梅林即可反败为胜！')
        );
        var tGrid = createEl('div', 'av-seat-grid');
        (self.assassinTargets || []).forEach(function (t) {
          var picked = selectedAssassinTargetId === t.id;
          var btn = createEl('button', 'av-seat-card is-selectable' + (picked ? ' is-danger-selected' : ''));
          btn.type = 'button';
          var left = createEl('span', '', '');
          left.style.display = 'inline-flex';
          left.style.alignItems = 'center';
          left.style.gap = '6px';
          left.appendChild(createEl('span', 'av-seat-num', String(t.seat)));
          left.appendChild(createEl('span', '', t.name));
          btn.appendChild(left);
          btn.appendChild(createEl('span', '', picked ? '🎯' : ''));
          btn.addEventListener('click', function () {
            selectedAssassinTargetId = t.id;
            renderGamePhase();
          });
          tGrid.appendChild(btn);
        });
        panel.appendChild(tGrid);

        var killBtn = createEl('button', 'ctrl-btn av-btn-reject', '🗡️ 确认刺杀所选目标');
        killBtn.type = 'button';
        killBtn.disabled = !selectedAssassinTargetId;
        killBtn.addEventListener('click', function () {
          var target = (self.assassinTargets || []).find(function (x) {
            return x.id === selectedAssassinTargetId;
          });
          if (!target) return;
          confirmDialog(
            '确认落刀刺杀',
            '确定刺杀「' + target.seat + '号 ' + target.name + '」吗？落刀后立即结算本局胜负。',
            '确认刺杀',
            function () {
              sendAction('assassinate', { targetId: target.id });
            }
          );
        });
        panel.appendChild(killBtn);
      } else {
        panel.appendChild(
          createEl('p', 'av-phase-sub', '蓝方已达成 3 次任务成功！等待红方刺客商议并指定梅林目标…')
        );
      }
      return;
    }

    if (room.phase === 'gameover') {
      var goodWon = room.winner === 'good';
      var banner = createEl('div', 'av-winner-banner ' + (goodWon ? 'is-good' : 'is-evil'));
      banner.appendChild(createEl('h3', '', goodWon ? '🏆 蓝方（亚瑟阵营）获胜！' : '🔥 红方（莫德雷德阵营）获胜！'));
      var reasonMap = {
        merlin_survived: '蓝方完成 3 次任务，且梅林成功躲过刺杀！',
        merlin_assassinated: '刺客精准刺中梅林，红方反败为胜！',
        three_fails: '红方成功破坏 3 轮任务！',
        consecutive_rejects: '同一轮连续 5 次组队流局，红方直接获胜！'
      };
      banner.appendChild(createEl('p', '', reasonMap[room.winReason] || '本局已结束'));
      panel.appendChild(banner);

      if (room.assassination) {
        panel.appendChild(
          createEl(
            'p',
            'detail-rule-note',
            '🗡️ 刺杀结果：' +
              room.assassination.assassinName +
              ' 刺杀了 ' +
              room.assassination.targetName +
              '（真实身份：' +
              room.assassination.targetRoleName +
              '）'
          )
        );
      }

      panel.appendChild(createEl('p', 'detail-section-label', '全员身份揭晓'));
      var revealGrid = createEl('div', 'av-seat-grid');
      room.players.forEach(function (p) {
        var r = p.role;
        var row = createEl('div', 'av-seat-card');
        var left = createEl('span', '', '');
        left.style.display = 'inline-flex';
        left.style.alignItems = 'center';
        left.style.gap = '6px';
        left.appendChild(createEl('span', 'av-seat-num', String(p.seat)));
        left.appendChild(createEl('span', '', p.name));
        row.appendChild(left);
        if (r) {
          row.appendChild(
            createEl('span', 'av-role-chip ' + (r.team === 'good' ? 'is-good' : 'is-evil'), r.icon + ' ' + r.name)
          );
        }
        revealGrid.appendChild(row);
      });
      panel.appendChild(revealGrid);

      if (isHost) {
        var againBtn = createEl('button', 'ctrl-btn primary', '原班人马再来一局');
        againBtn.type = 'button';
        againBtn.addEventListener('click', function () {
          sendAction('restart', {});
        });
        panel.appendChild(againBtn);
      } else {
        panel.appendChild(createEl('p', 'token-meta centered-note', '等待房主开启下一局…'));
      }
    }
  }

  /* ---- Modals ---- */

  function renderRoomModal() {
    if (!room) return;
    els.modalCode.textContent = room.code;
    els.modalMeta.textContent = room.players.length + ' 人在房 · ' + (room.phase === 'lobby' ? '等待开局' : '对局进行中');
    renderQrInto(els.modalQr, room.code);
    els.modalRestart.hidden = !(room.self && room.self.isHost && room.phase !== 'lobby');
  }

  function renderHistoryModal() {
    var body = els.historyBody;
    clearEl(body);
    if (!room) return;

    var mList = room.missionHistory || [];
    var vList = room.voteHistory || [];
    if (mList.length === 0 && vList.length === 0) {
      body.appendChild(createEl('p', 'empty-note', '本局暂无投票或任务记录。'));
      return;
    }

    if (mList.length > 0) {
      body.appendChild(createEl('p', 'detail-section-label', '已完成任务（' + mList.length + ' 轮）'));
      for (var i = mList.length - 1; i >= 0; i--) {
        var m = mList[i];
        var card = createEl('div', 'av-history-card');
        card.appendChild(
          createEl(
            'strong',
            '',
            '第 ' +
              m.round +
              ' 轮：' +
              (m.success ? '🛡️ 蓝方成功' : '🗡️ 红方破坏') +
              '（' +
              m.successCount +
              '成 / ' +
              m.failCount +
              '败）'
          )
        );
        card.appendChild(createEl('span', 'token-meta', '出队成员：' + m.teamNames.join('、')));
        body.appendChild(card);
      }
    }

    if (vList.length > 0) {
      body.appendChild(createEl('p', 'detail-section-label', '全部组队票型（共 ' + vList.length + ' 次）'));
      for (var j = vList.length - 1; j >= 0; j--) {
        var v = vList[j];
        var vCard = createEl('div', 'av-history-card');
        vCard.appendChild(
          createEl(
            'strong',
            '',
            '第 ' +
              v.round +
              ' 轮 · 队长 ' +
              v.leaderName +
              ' → ' +
              (v.approved ? '✅ 通过' : '❌ 流局') +
              '（' +
              v.approveCount +
              ':' +
              v.rejectCount +
              '）'
          )
        );
        vCard.appendChild(createEl('span', 'token-meta', '提名：' + v.teamNames.join('、')));
        var row = createEl('div', 'av-vote-chips');
        v.details.forEach(function (d) {
          row.appendChild(
            createEl('span', 'av-vote-chip ' + (d.approve ? 'is-approve' : 'is-reject'), d.seat + '号' + (d.approve ? '✓' : '✕'))
          );
        });
        vCard.appendChild(row);
        body.appendChild(vCard);
      }
    }
  }

  function renderRulesModal() {
    var body = els.rulesBody;
    clearEl(body);

    body.appendChild(createEl('p', 'detail-section-label', '5~10 人官方任务人数表（* 第4轮需 2 张失败）'));
    var table = createEl('table', 'av-rules-table');
    var thead = document.createElement('thead');
    var htr = document.createElement('tr');
    ['人数', '好:坏', 'R1', 'R2', 'R3', 'R4', 'R5'].forEach(function (col) {
      htr.appendChild(createEl('th', '', col));
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    [5, 6, 7, 8, 9, 10].forEach(function (n) {
      var tr = document.createElement('tr');
      var q = ARules.TEAM_COUNTS[n];
      var m = ARules.MISSIONS_BY_PLAYERS[n];
      [n + '人', q.good + ':' + q.evil, m[0], m[1], m[2], n >= 7 ? m[3] + '*' : m[3], m[4]].forEach(function (val) {
        tr.appendChild(createEl('td', '', String(val)));
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.appendChild(table);

    body.appendChild(createEl('p', 'detail-section-label', '8 大角色与视野说明'));
    var rList = createEl('div', 'preview-rules-list');
    ['merlin', 'percival', 'servant', 'assassin', 'morgana', 'mordred', 'oberon', 'minion'].forEach(function (id) {
      var r = ARules.ROLES[id];
      var row = createEl('div', 'preview-rule-row');
      row.appendChild(createEl('span', 'preview-rank', r.icon));
      var copy = createEl('div', 'preview-copy');
      copy.appendChild(createEl('strong', '', r.name + '（' + (r.team === 'good' ? '蓝方好人' : '红方坏人') + '）'));
      copy.appendChild(createEl('p', '', r.shortDesc));
      row.appendChild(copy);
      rList.appendChild(row);
    });
    body.appendChild(rList);
  }

  /* ---- Entry Form Handlers ---- */

  function switchEntryTab(tab) {
    var isCreate = tab === 'create';
    els.tabCreate.classList.toggle('is-active', isCreate);
    els.tabJoin.classList.toggle('is-active', !isCreate);
    els.createForm.hidden = !isCreate;
    els.joinForm.hidden = isCreate;
  }

  async function lookupPreview(code) {
    if (!/^\d{4}$/.test(code)) {
      els.previewHint.hidden = true;
      return;
    }
    try {
      var res = await fetch('/api/avalon/rooms/' + code);
      var data = await res.json();
      if (data.ok && data.summary) {
        els.previewHint.textContent =
          '找到阿瓦隆房间 ' +
          code +
          ' · ' +
          data.summary.playerCount +
          ' / ' +
          data.summary.maxPlayers +
          ' 人（' +
          (data.summary.phase === 'lobby' ? '等待开局' : '对局中') +
          '）';
        els.previewHint.hidden = false;
      } else {
        els.previewHint.textContent = '未找到阿瓦隆房间 ' + code;
        els.previewHint.hidden = false;
      }
    } catch (_) {
      els.previewHint.hidden = true;
    }
  }

  els.createForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var hostName = els.hostNick.value.trim().slice(0, 12);
    if (!hostName) return;
    try {
      var res = await fetch('/api/avalon/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: hostName })
      });
      var data = await res.json();
      if (!data.ok) {
        toast(data.error || '建房失败');
        return;
      }
      session = { code: data.code, memberId: data.memberId, nickname: hostName };
      room = data.room;
      lastEventSeq = data.room.eventSeq || 0;
      saveSession();
      connectStream(data.code, data.memberId);
      render();
      if (router() && router().onAvalonStateChange) router().onAvalonStateChange();
      toast('阿瓦隆房间 ' + data.code + ' 已创建');
    } catch (_) {
      toast('建房失败，请检查网络');
    }
  });

  els.joinForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var code = els.codeInput.value.replace(/\D/g, '').slice(0, 4);
    var nick = els.joinNick.value.trim().slice(0, 12);
    if (code.length !== 4) {
      toast('请输入 4 位数字房号');
      return;
    }
    if (!nick) {
      toast('请输入你的昵称');
      return;
    }
    try {
      var res = await fetch('/api/avalon/rooms/' + code + '/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nick })
      });
      var data = await res.json();
      if (!data.ok) {
        toast(data.error || '进房失败');
        return;
      }
      session = { code: data.code, memberId: data.memberId, nickname: nick };
      room = data.room;
      lastEventSeq = data.room.eventSeq || 0;
      saveSession();
      connectStream(data.code, data.memberId);
      render();
      if (router() && router().onAvalonStateChange) router().onAvalonStateChange();
      toast('已进入阿瓦隆房间 ' + data.code);
    } catch (_) {
      toast('进房失败，请检查网络');
    }
  });

  function confirmLeave() {
    els.modalRoom.hidden = true;
    confirmDialog('退出阿瓦隆房间', '确定离开当前阿瓦隆房间吗？', '退出房间', function () {
      closeStream();
      sendAction('leave', {}).then(function () {
        if (session) clearRoomState('已退出阿瓦隆房间');
      });
    });
  }

  /* ---- Event Wiring ---- */

  els.btnBackLobby.addEventListener('click', function () {
    if (router() && router().goLobby) router().goLobby();
  });

  document.querySelectorAll('[data-av-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchEntryTab(btn.getAttribute('data-av-tab'));
    });
  });

  els.codeInput.addEventListener('input', function () {
    var clean = els.codeInput.value.replace(/\D/g, '').slice(0, 4);
    els.codeInput.value = clean;
    if (clean.length === 4) lookupPreview(clean);
    else els.previewHint.hidden = true;
  });

  els.btnCopyLink.addEventListener('click', function () {
    if (room) copyLink(room.code);
  });
  els.modalCopy.addEventListener('click', function () {
    if (room) copyLink(room.code);
  });
  els.btnLeaveLobby.addEventListener('click', confirmLeave);
  els.modalLeave.addEventListener('click', confirmLeave);
  els.modalRestart.addEventListener('click', function () {
    els.modalRoom.hidden = true;
    confirmDialog('结束本局', '将终止当前对局并把全员带回等待页重新发牌，确定吗？', '重回等待页', function () {
      sendAction('restart', {});
    });
  });
  els.btnShuffleSeats.addEventListener('click', function () {
    sendAction('shuffleSeats', {});
  });
  els.btnResetConfig.addEventListener('click', function () {
    if (!room || room.phase !== 'lobby' || !room.self || !room.self.isHost) return;
    var targetCount = Math.max(ARules.MIN_PLAYERS, Math.min(ARules.MAX_PLAYERS, room.players.length || 5));
    var defaultCfg = ARules.getDefaultRoleConfig(targetCount);
    optimisticRoleConfig = defaultCfg;
    configVersion += 1;
    room.roleConfig = defaultCfg;
    room.configStatus = ARules.validateRoleConfig(room.players.length, defaultCfg);
    renderRoleConfigSection();
    if (configPendingTimer) {
      window.clearTimeout(configPendingTimer);
      configPendingTimer = null;
    }
    var sendingVersion = configVersion;
    sendAction('resetConfig', {}).then(function (ok) {
      if (ok && configVersion === sendingVersion) {
        configSyncedVersion = sendingVersion;
        optimisticRoleConfig = null;
        resolveConfigWaitersIfSettled();
      } else if (ok && configVersion > sendingVersion && optimisticRoleConfig) {
        syncRoleConfigNow();
      }
    });
  });
  els.btnStartGame.addEventListener('click', async function () {
    await flushPendingConfig();
    sendAction('startGame', {});
  });
  els.identityToggle.addEventListener('click', function () {
    identityVisible = !identityVisible;
    renderIdentityDrawer();
  });
  els.btnRoomBadge.addEventListener('click', function () {
    renderRoomModal();
    els.modalRoom.hidden = false;
  });
  els.btnHistory.addEventListener('click', function () {
    renderHistoryModal();
    els.modalHistory.hidden = false;
  });
  els.btnRules.addEventListener('click', function () {
    renderRulesModal();
    els.modalRules.hidden = false;
  });

  [els.modalRoom, els.modalHistory, els.modalRules].forEach(function (backdrop) {
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.hidden = true;
    });
  });

  async function restoreSavedSession() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || !/^\d{4}$/.test(saved.code) || !saved.memberId) return;
      var res = await fetch(
        '/api/avalon/rooms/' + saved.code + '?memberId=' + encodeURIComponent(saved.memberId)
      );
      var data = await res.json();
      if (data.ok && data.room) {
        session = saved;
        room = data.room;
        lastEventSeq = data.room.eventSeq || 0;
        connectStream(saved.code, saved.memberId);
        render();
        if (router() && router().onAvalonStateChange) router().onAvalonStateChange();
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {
      // ignore
    }
  }

  function handleDeepLink(roomCode) {
    if (roomCode && /^\d{4}$/.test(roomCode)) {
      if (session && session.code === roomCode && room) {
        render();
        return;
      }
      els.codeInput.value = roomCode;
      switchEntryTab('join');
      lookupPreview(roomCode);
    }
    render();
  }

  window.TipsyAvalon = {
    handleDeepLink: handleDeepLink,
    isInRoom: function () {
      return Boolean(session && room);
    },
    getSummary: function () {
      if (!session || !room) return null;
      return { code: room.code, count: room.players.length };
    },
    prefillNick: function (name) {
      if (!name) return;
      if (!els.hostNick.value) els.hostNick.value = name.slice(0, 12);
      if (!els.joinNick.value) els.joinNick.value = name.slice(0, 12);
    }
  };

  render();
  restoreSavedSession().then(function () {
    var params = new URLSearchParams(window.location.search);
    var roomParam = params.get('room');
    if (
      (params.get('game') === 'avalon' || window.location.pathname === '/avalon') &&
      roomParam &&
      /^\d{4}$/.test(roomParam)
    ) {
      handleDeepLink(roomParam);
    }
  });
})();
