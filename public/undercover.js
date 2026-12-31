(function () {
  'use strict';

  var URules = window.UndercoverRules;
  var Sound = window.TipsySound || {};
  var FB = window.TipsyFirebase || null;
  var STORAGE_KEY = 'undercover_room_session_v1';

  var mode = 'local'; // 'local' | 'online'
  var session = null; // { code, memberId, nickname }
  var room = null;
  var eventSource = null;
  var lastRenderedQrCode = '';

  var aiStatus = {
    checked: false,
    authenticated: false,
    isOwner: false,
    aiConfigured: false,
    email: '',
    message: '',
    generating: false
  };

  var local = {
    phase: 'setup', // 'setup' | 'reveal' | 'describe' | 'vote' | 'tiebreak' | 'blank_guess' | 'result'
    round: 1,
    players: ['阿哲', '小满', '老K', '嘉嘉'],
    settings: {
      undercoverCount: 1,
      blankCount: 0,
      hostIsModerator: false,
      timerSeconds: 20,
      penaltyMode: 'bar',
      category: 'all',
      blankCanGuess: true
    },
    wordSource: 'bank', // 'bank' | 'ai' | 'custom'
    aiTheme: 'bar',
    aiDifficulty: 'medium',
    aiWordPool: [],
    usedWordKeys: [],
    wordPair: null,
    participants: [],
    revealIndex: 0,
    firstSpeakerId: null,
    selectedVoteId: null,
    tieCandidates: [],
    lastEliminated: null,
    blankGuessCandidateId: null,
    winner: null
  };

  var timerHandle = null;
  var timerLeft = 20;
  var timerRunning = false;
  var peekPlayerId = null;

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    view: $('view-undercover'),
    btnBackLobby: $('uc-btn-back-lobby'),
    btnModeToggle: $('uc-btn-mode-toggle'),
    modeLabel: $('uc-mode-label'),
    btnRules: $('uc-btn-rules'),
    btnReset: $('uc-btn-reset'),
    tabLocal: $('uc-tab-local'),
    tabOnline: $('uc-tab-online'),
    onlineEntry: $('uc-online-entry'),
    roomTabCreate: $('uc-room-tab-create'),
    roomTabJoin: $('uc-room-tab-join'),
    createRoomForm: $('uc-create-room-form'),
    hostNick: $('uc-host-nick'),
    joinRoomForm: $('uc-join-room-form'),
    codeInput: $('uc-code-input'),
    previewHint: $('uc-preview-hint'),
    joinNick: $('uc-join-nick'),
    onlineRoomCard: $('uc-online-room-card'),
    lobbyCode: $('uc-lobby-code'),
    lobbyCountText: $('uc-lobby-count-text'),
    lobbyQr: $('uc-lobby-qr'),
    btnCopyLink: $('uc-btn-copy-link'),
    btnLeaveRoom: $('uc-btn-leave-room'),
    stageSetup: $('uc-stage-setup'),
    playerCount: $('uc-player-count'),
    playerTip: $('uc-player-tip'),
    playerChips: $('uc-player-chips'),
    localAddRow: $('uc-local-add-row'),
    newPlayerInput: $('uc-new-player-input'),
    btnAddPlayer: $('uc-btn-add-player'),
    moderatorRow: $('uc-moderator-row'),
    hostModerator: $('uc-host-moderator'),
    btnAutoBalance: $('uc-btn-auto-balance'),
    minusUc: $('uc-minus-undercover'),
    plusUc: $('uc-plus-undercover'),
    ucVal: $('uc-undercover-val'),
    minusBlank: $('uc-minus-blank'),
    plusBlank: $('uc-plus-blank'),
    blankVal: $('uc-blank-val'),
    timerGroup: $('uc-timer-group'),
    penaltyGroup: $('uc-penalty-group'),
    blankCanGuess: $('uc-blank-can-guess'),
    wordSourcePanel: $('uc-word-source-panel'),
    aiPoolBadge: $('uc-ai-pool-badge'),
    sourceTabs: $('uc-source-tabs'),
    panelBank: $('uc-panel-bank'),
    panelAi: $('uc-panel-ai'),
    panelCustom: $('uc-panel-custom'),
    catChips: $('uc-cat-chips'),
    aiGate: $('uc-ai-gate'),
    aiGateDesc: $('uc-ai-gate-desc'),
    btnAiLogin: $('uc-btn-ai-login'),
    aiStandaloneLink: $('uc-ai-standalone-link'),
    aiGateErr: $('uc-ai-gate-err'),
    aiOwnerBox: $('uc-ai-owner-box'),
    ownerEmail: $('uc-owner-email'),
    btnAiLogout: $('uc-btn-ai-logout'),
    aiKeyWarn: $('uc-ai-key-warn'),
    aiThemeChips: $('uc-ai-theme-chips'),
    aiCustomPrompt: $('uc-ai-custom-prompt'),
    aiDiffGroup: $('uc-ai-diff-group'),
    btnAiGenerate: $('uc-btn-ai-generate'),
    aiPoolBox: $('uc-ai-pool-box'),
    aiPoolVal: $('uc-ai-pool-val'),
    btnClearAiPool: $('uc-btn-clear-ai-pool'),
    customCivilian: $('uc-custom-civilian'),
    customUndercover: $('uc-custom-undercover'),
    btnStart: $('uc-btn-start'),
    waitHostNote: $('uc-wait-host-note'),
    stageReveal: $('uc-stage-reveal'),
    revealProgress: $('uc-reveal-progress'),
    revealPrompt: $('uc-reveal-prompt'),
    revealSub: $('uc-reveal-sub'),
    holdCard: $('uc-hold-card'),
    holdMask: $('uc-hold-mask'),
    holdRevealed: $('uc-hold-revealed'),
    revealedTag: $('uc-revealed-tag'),
    revealedWord: $('uc-revealed-word'),
    revealedTip: $('uc-revealed-tip'),
    btnConfirmSeen: $('uc-btn-confirm-seen'),
    onlineSeenList: $('uc-online-seen-list'),
    btnForceDescribe: $('uc-btn-force-describe'),
    modBox1: $('uc-moderator-box-1'),
    stageDescribe: $('uc-stage-describe'),
    lastElimBanner: $('uc-last-elim-banner'),
    roundPill: $('uc-round-pill'),
    firstSpeaker: $('uc-first-speaker'),
    timerBox: $('uc-timer-box'),
    timerDisplay: $('uc-timer-display'),
    btnTimerToggle: $('uc-btn-timer-toggle'),
    btnTimerReset: $('uc-btn-timer-reset'),
    aliveOrder: $('uc-alive-order'),
    btnPeekAgain: $('uc-btn-peek-again'),
    btnGoVote: $('uc-btn-go-vote'),
    modBox2: $('uc-moderator-box-2'),
    stageVote: $('uc-stage-vote'),
    votePill: $('uc-vote-pill'),
    voteTitle: $('uc-vote-title'),
    voteDesc: $('uc-vote-desc'),
    voteGrid: $('uc-vote-grid'),
    voteLocalActions: $('uc-vote-local-actions'),
    btnConfirmElim: $('uc-btn-confirm-elim'),
    btnTriggerTie: $('uc-btn-trigger-tie'),
    voteOnlineActions: $('uc-vote-online-actions'),
    onlineVoteProgress: $('uc-online-vote-progress'),
    btnHostFinalize: $('uc-btn-host-finalize'),
    stageBlankGuess: $('uc-stage-blank-guess'),
    blankGuessTitle: $('uc-blank-guess-title'),
    blankGuessInput: $('uc-blank-guess-input'),
    btnSubmitBlank: $('uc-btn-submit-blank'),
    btnSkipBlank: $('uc-btn-skip-blank'),
    stageResult: $('uc-stage-result'),
    resultTrophy: $('uc-result-trophy'),
    resultTitle: $('uc-result-title'),
    resultReason: $('uc-result-reason'),
    resCivilian: $('uc-res-civilian'),
    resUndercover: $('uc-res-undercover'),
    resSource: $('uc-res-source'),
    penaltySummary: $('uc-penalty-summary'),
    resultRoster: $('uc-result-roster'),
    btnPlayAgain: $('uc-btn-play-again'),
    btnBackSetup: $('uc-btn-back-setup'),
    modalRules: $('modal-uc-rules'),
    modalPeek: $('modal-uc-peek'),
    peekPickerWrap: $('uc-peek-picker-wrap'),
    peekPlayerChips: $('uc-peek-player-chips'),
    modalHoldCard: $('uc-modal-hold-card'),
    modalHoldMask: $('uc-modal-hold-mask'),
    modalHoldRevealed: $('uc-modal-hold-revealed'),
    modalRevealedTag: $('uc-modal-revealed-tag'),
    modalRevealedWord: $('uc-modal-revealed-word')
  };

  function router() { return window.TipsyRouter || null; }
  function toast(msg) { if (router() && router().showToast) router().showToast(msg); }
  function playFx(name) {
    if (Sound && typeof Sound[name] === 'function') {
      try { Sound[name](); } catch (_) {}
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isOnlineConnected() {
    return mode === 'online' && Boolean(session && room);
  }

  function isOnlineHost() {
    return isOnlineConnected() && room.hostId === session.memberId;
  }

  function notifyRouterState() {
    if (router() && router().onUndercoverStateChange) {
      router().onUndercoverStateChange();
    }
  }

  function saveSession() {
    try {
      if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  async function apiJson(url, opts) {
    var res = await fetch(url, opts || {});
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var err = new Error(data.error || '请求失败，请稍后重试');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /* ---- Owner AI Status Sync via existing TipsyFirebase ---- */

  async function refreshAiStatus() {
    try {
      var user = FB && FB.getCurrentUser ? FB.getCurrentUser() : null;
      var headers = {};
      if (user && FB.getIdToken) {
        var token = await FB.getIdToken(false);
        if (token) headers.Authorization = 'Bearer ' + token;
      }
      var res = await fetch('/api/undercover/ai-status', { headers: headers });
      var data = await res.json().catch(function () { return {}; });
      aiStatus.checked = true;
      aiStatus.authenticated = Boolean(data.authenticated);
      aiStatus.isOwner = Boolean(data.isOwner);
      aiStatus.aiConfigured = Boolean(data.aiConfigured);
      aiStatus.email = data.email || (user && user.email) || '';
      aiStatus.message = data.message || '';
    } catch (_) {
      aiStatus.checked = true;
      aiStatus.isOwner = false;
    }
    renderAiPanel();
  }

  function renderAiPanel() {
    var user = FB && FB.getCurrentUser ? FB.getCurrentUser() : null;
    if (user && aiStatus.isOwner) {
      els.aiGate.hidden = true;
      els.aiOwnerBox.hidden = false;
      els.ownerEmail.textContent = aiStatus.email || user.email || '';
      els.aiKeyWarn.hidden = Boolean(aiStatus.aiConfigured);
    } else {
      els.aiGate.hidden = false;
      els.aiOwnerBox.hidden = true;
      if (user && aiStatus.checked && !aiStatus.isOwner) {
        els.aiGateDesc.textContent =
          '当前账号（' + (user.email || '') + '）不在房主白名单中，无法触发 AI 出词。请换用房主账号登录，或使用内置精选词库。';
        els.btnAiLogin.textContent = '🔄 切换房主 Google 账号';
      } else {
        els.aiGateDesc.textContent =
          '为防止他人消耗你的额度，AI 自动出词仅对你本人绑定的 Google 账号开放；生成后的词池可供全桌免登录畅玩。';
        els.btnAiLogin.textContent = '🔑 房主 Google 登录';
      }
    }

    els.btnAiGenerate.disabled = aiStatus.generating;
    els.btnAiGenerate.textContent = aiStatus.generating ? '⏳ AI 正在构思词组…' : '✨ AI 批量生成 5 组词池';
  }

  async function handleOwnerLogin() {
    if (!FB || !FB.signInWithGoogle) {
      toast('登录服务未就绪');
      return;
    }
    els.aiGateErr.hidden = true;
    els.aiStandaloneLink.hidden = true;
    var res = await FB.signInWithGoogle();
    if (!res.ok) {
      if (res.redirecting) return;
      els.aiGateErr.textContent =
        res.errorCode === 'auth/unauthorized-domain'
          ? '当前域名尚未授权生效，请稍等片刻刷新或在新窗口重试。'
          : '浏览器拦截了登录弹窗，请允许弹窗或点击下方按钮在新标签页打开登录。';
      els.aiGateErr.hidden = false;
      if (res.needsStandaloneTab && res.standaloneUrl) {
        els.aiStandaloneLink.href = res.standaloneUrl;
        els.aiStandaloneLink.hidden = false;
      }
      return;
    }
    await refreshAiStatus();
    if (aiStatus.isOwner) {
      playFx('playExclusive');
      toast('✨ 房主身份验证通过！');
    } else {
      toast('当前账号不在房主白名单中，仅限房主触发 AI 出词');
    }
  }

  async function handleAiGenerate() {
    if (!aiStatus.isOwner || !FB || !FB.getIdToken) {
      toast('仅房主本人登录后可触发 AI 出词');
      return;
    }
    aiStatus.generating = true;
    renderAiPanel();
    try {
      var token = await FB.getIdToken(false);
      if (!token) throw new Error('登录状态已过期，请重新登录');
      var customPrompt = (els.aiCustomPrompt.value || '').trim();
      var excludeWords = local.usedWordKeys
        .concat(local.aiWordPool.map(function (p) { return p.civilianWord + '|' + p.undercoverWord; }))
        .reduce(function (acc, k) { return acc.concat(k.split('|')); }, []);

      var data = await apiJson('/api/undercover/ai-words', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({
          theme: local.aiTheme,
          customPrompt: customPrompt,
          difficulty: local.aiDifficulty,
          count: 5,
          excludeWords: excludeWords,
          roomCode: isOnlineConnected() ? session.code : null
        })
      });

      if (!isOnlineConnected() && Array.isArray(data.pairs)) {
        local.aiWordPool = local.aiWordPool.concat(data.pairs);
      }
      local.wordSource = 'ai';
      playFx('playExclusive');
      toast('✨ 已生成 ' + data.pairs.length + ' 组 AI 词对加入词池！（今日保护余 ' + data.remainingToday + ' 次）');
    } catch (err) {
      toast(err.message || 'AI 生成失败，可先用内置词库');
    } finally {
      aiStatus.generating = false;
      renderAll();
    }
  }

  /* ---- Timer Helpers ---- */

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
    timerRunning = false;
  }

  function resetTimer(sec) {
    stopTimer();
    timerLeft = Number(sec) || 0;
    updateTimerUI();
  }

  function updateTimerUI() {
    els.timerDisplay.textContent = timerLeft + 's';
    els.timerDisplay.classList.toggle('is-urgent', timerLeft > 0 && timerLeft <= 5);
    els.btnTimerToggle.textContent = timerRunning ? '⏸ 暂停' : '▶ 开始计时';
  }

  function toggleTimer() {
    var activeSettings = isOnlineConnected() ? room.settings : local.settings;
    var maxSec = activeSettings.timerSeconds || 20;
    if (timerRunning) {
      stopTimer();
      updateTimerUI();
      return;
    }
    if (timerLeft <= 0) timerLeft = maxSec;
    timerRunning = true;
    updateTimerUI();
    timerHandle = setInterval(function () {
      timerLeft -= 1;
      if (timerLeft > 0 && timerLeft <= 5) playFx('playFlip');
      if (timerLeft <= 0) {
        timerLeft = 0;
        stopTimer();
        playFx('playCupDrink');
        toast('⏰ 发言时间到！超时自罚一口！');
      }
      updateTimerUI();
    }, 1000);
  }

  /* ---- Online Room SSE ---- */

  function disconnectStream() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  }

  function connectStream(code, memberId) {
    disconnectStream();
    var url = '/api/undercover/rooms/' + encodeURIComponent(code) + '/stream?memberId=' + encodeURIComponent(memberId);
    eventSource = new EventSource(url);
    eventSource.addEventListener('state', function (ev) {
      try {
        var prevPhase = room ? room.phase : null;
        room = JSON.parse(ev.data);
        if (prevPhase && prevPhase !== room.phase) {
          if (room.phase === 'result') playFx('playCupDrink');
          else if (room.phase === 'describe' && room.lastEliminated) playFx('playUndo');
          else if (room.phase === 'reveal') playFx('playShuffle');
        }
        renderAll();
        notifyRouterState();
      } catch (_) {}
    });
  }

  async function sendOnlineAction(type, payload) {
    if (!isOnlineConnected()) return;
    try {
      await apiJson('/api/undercover/rooms/' + session.code + '/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: session.memberId,
          type: type,
          payload: payload || {}
        })
      });
    } catch (err) {
      toast(err.message);
    }
  }

  async function renderRoomQr(code) {
    if (!code || code === lastRenderedQrCode) return;
    lastRenderedQrCode = code;
    if (FB && FB.generateQrSvg) {
      try {
        var u = new URL(window.location.href);
        u.searchParams.set('game', 'undercover');
        u.searchParams.set('room', code);
        u.searchParams.delete('ruleset');
        els.lobbyQr.innerHTML = await FB.generateQrSvg(u.toString());
      } catch (_) {}
    }
  }

  /* ---- Render All Stages ---- */

  function getActiveState() {
    if (isOnlineConnected()) return room;
    return local;
  }

  function clampLocalCounts() {
    var count = isOnlineConnected() ? room.players.length : local.players.length;
    var settings = isOnlineConnected() ? room.settings : local.settings;
    var eligible = Math.max(3, isOnlineConnected() && settings.hostIsModerator ? count - 1 : count);
    var maxUc = Math.max(1, Math.floor((eligible - 1) / 2));
    local.settings.undercoverCount = Math.max(1, Math.min(maxUc, local.settings.undercoverCount));
    var maxBlank = Math.max(0, Math.min(2, eligible - local.settings.undercoverCount - 1));
    local.settings.blankCount = Math.max(0, Math.min(maxBlank, local.settings.blankCount));
  }

  function renderAll() {
    var connected = isOnlineConnected();
    els.tabLocal.classList.toggle('is-active', mode === 'local');
    els.tabOnline.classList.toggle('is-active', mode === 'online');
    els.modeLabel.textContent = connected ? '房 ' + session.code : mode === 'online' ? '联机模式' : '单机桌面';

    // When online mode selected but not in a room yet -> show room create/join entry
    if (mode === 'online' && !connected) {
      els.onlineEntry.hidden = false;
      els.onlineRoomCard.hidden = true;
      els.stageSetup.hidden = true;
      els.stageReveal.hidden = true;
      els.stageDescribe.hidden = true;
      els.stageVote.hidden = true;
      els.stageBlankGuess.hidden = true;
      els.stageResult.hidden = true;
      els.btnReset.hidden = true;
      return;
    }

    els.onlineEntry.hidden = true;
    var st = getActiveState();
    var phase = connected ? (st.phase === 'lobby' ? 'setup' : st.phase) : st.phase;

    els.onlineRoomCard.hidden = !(connected && phase === 'setup');
    els.stageSetup.hidden = phase !== 'setup';
    els.stageReveal.hidden = phase !== 'reveal';
    els.stageDescribe.hidden = phase !== 'describe';
    els.stageVote.hidden = phase !== 'vote' && phase !== 'tiebreak';
    els.stageBlankGuess.hidden = phase !== 'blank_guess';
    els.stageResult.hidden = phase !== 'result';
    els.btnReset.hidden = phase === 'setup' || (connected && !isOnlineHost());

    if (connected && phase === 'setup') {
      els.lobbyCode.textContent = room.code;
      els.lobbyCountText.textContent = '当前 ' + room.players.length + ' 人 · 需 3~12 人开局';
      renderRoomQr(room.code);
    }

    if (phase === 'setup') renderSetup();
    if (phase === 'reveal') renderReveal();
    if (phase === 'describe') renderDescribe();
    if (phase === 'vote' || phase === 'tiebreak') renderVote();
    if (phase === 'blank_guess') renderBlankGuess();
    if (phase === 'result') renderResult();
  }

  function renderSetup() {
    var connected = isOnlineConnected();
    var canEdit = !connected || isOnlineHost();
    var players = connected
      ? room.players.map(function (p) { return p.name + (p.isHost ? ' 👑' : ''); })
      : local.players;
    var settings = connected ? room.settings : local.settings;

    els.playerCount.textContent = '(' + players.length + ' 人)';
    els.playerTip.textContent = connected ? '扫码/输房号自动加入' : '3~12 人传手机开局';
    els.localAddRow.hidden = connected;
    els.moderatorRow.hidden = !connected || !canEdit;

    els.playerChips.innerHTML = players.map(function (name, idx) {
      return '<span class="uc-chip">' + escapeHtml(name) +
        (!connected && players.length > 3
          ? '<button type="button" class="uc-chip-del" data-del-idx="' + idx + '">×</button>'
          : '') +
        '</span>';
    }).join('');

    if (!connected) {
      els.playerChips.querySelectorAll('[data-del-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          local.players.splice(Number(btn.dataset.delIdx), 1);
          clampLocalCounts();
          renderSetup();
        });
      });
    }

    if (!connected) clampLocalCounts();
    els.ucVal.textContent = settings.undercoverCount;
    els.blankVal.textContent = settings.blankCount;
    els.hostModerator.checked = Boolean(settings.hostIsModerator);
    els.blankCanGuess.checked = Boolean(settings.blankCanGuess);

    els.minusUc.disabled = !canEdit;
    els.plusUc.disabled = !canEdit;
    els.minusBlank.disabled = !canEdit;
    els.plusBlank.disabled = !canEdit;
    els.btnAutoBalance.hidden = !canEdit;
    els.blankCanGuess.disabled = !canEdit;

    els.timerGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.dataset.timer) === Number(settings.timerSeconds));
      b.disabled = !canEdit;
    });
    els.penaltyGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.penalty === settings.penaltyMode);
      b.disabled = !canEdit;
    });

    // Word source panel only editable by local player or online host
    els.wordSourcePanel.hidden = !canEdit;
    els.btnStart.hidden = !canEdit;
    els.waitHostNote.hidden = canEdit;

    if (canEdit) {
      els.sourceTabs.querySelectorAll('.uc-source-tab').forEach(function (t) {
        t.classList.toggle('is-active', t.dataset.source === local.wordSource);
      });
      els.panelBank.hidden = local.wordSource !== 'bank';
      els.panelAi.hidden = local.wordSource !== 'ai';
      els.panelCustom.hidden = local.wordSource !== 'custom';

      els.catChips.innerHTML = URules.CATEGORIES.map(function (c) {
        return '<button type="button" class="uc-chip ' + (settings.category === c.id ? 'is-active' : '') + '" data-cat="' + c.id + '">' + escapeHtml(c.label) + '</button>';
      }).join('');
      els.catChips.querySelectorAll('[data-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (connected) sendOnlineAction('updateSettings', { category: btn.dataset.cat });
          else { local.settings.category = btn.dataset.cat; renderSetup(); }
        });
      });

      els.aiThemeChips.innerHTML = URules.CATEGORIES.map(function (c) {
        return '<button type="button" class="uc-chip ' + (local.aiTheme === c.id ? 'is-active' : '') + '" data-ai-theme="' + c.id + '">' + escapeHtml(c.label) + '</button>';
      }).join('');
      els.aiThemeChips.querySelectorAll('[data-ai-theme]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          local.aiTheme = btn.dataset.aiTheme;
          renderSetup();
        });
      });

      els.aiDiffGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
        b.classList.toggle('is-active', b.dataset.diff === local.aiDifficulty);
      });

      var poolCount = connected ? room.aiWordPoolCount : local.aiWordPool.length;
      els.aiPoolBadge.textContent = '✨ AI 词池余 ' + poolCount + ' 组';
      els.aiPoolBadge.hidden = poolCount === 0;
      els.aiPoolVal.textContent = poolCount;
      els.aiPoolBox.hidden = poolCount === 0;

      renderAiPanel();
    }
  }

  function fillHoldCard(tagEl, wordEl, tipEl, isBlank, word) {
    if (isBlank) {
      tagEl.textContent = '⚠️ 特殊身份';
      wordEl.textContent = '⬜ 白板';
      if (tipEl) tipEl.textContent = '你没有词语！仔细听前人描述现编伪装，撑到最后或出局反杀！';
    } else {
      tagEl.textContent = '你的本局词语';
      wordEl.textContent = word || '—';
      if (tipEl) tipEl.textContent = '牢记词语，描述时禁止说出词中任意单字';
    }
  }

  function hideHoldCard(card, mask, rev) {
    card.classList.remove('is-holding');
    mask.hidden = false;
    rev.hidden = true;
  }

  function renderModeratorBox(boxEl) {
    if (!isOnlineConnected() || !room.isModerator) {
      boxEl.hidden = true;
      return;
    }
    boxEl.hidden = false;
    var rows = room.participants.map(function (p) {
      var label = p.role === 'undercover' ? '🕵️ 卧底' : p.role === 'blank' ? '⬜ 白板' : '👤 平民';
      return '<div class="uc-roster-row"><span>' + escapeHtml(p.name) + (p.alive ? '' : '（已出局）') + '</span><span class="uc-role-tag uc-role-' + p.role + '">' + label + ' · ' + escapeHtml(p.word || '无词') + '</span></div>';
    }).join('');
    boxEl.innerHTML = '<span class="detail-section-label">👁 上帝视角（仅你可见，注意防偷看）</span><div class="uc-roster-list" style="margin-top:8px">' + rows + '</div>';
  }

  function renderReveal() {
    var connected = isOnlineConnected();
    hideHoldCard(els.holdCard, els.holdMask, els.holdRevealed);

    if (connected) {
      var seenCount = room.participants.filter(function (p) { return p.seen; }).length;
      els.revealProgress.textContent = '全桌看词进度 ' + seenCount + ' / ' + room.participants.length;
      if (room.isModerator) {
        els.revealPrompt.textContent = '你是本局上帝 / 裁判';
        els.revealSub.textContent = '等待玩家们在各自手机上查看词语';
        els.holdCard.hidden = true;
        els.btnConfirmSeen.hidden = true;
      } else if (room.mySecret) {
        els.holdCard.hidden = false;
        els.btnConfirmSeen.hidden = false;
        els.revealPrompt.textContent = '你的专属身份牌已送达';
        els.revealSub.textContent = '确认邻座没有偷看，按住下方卡牌记住你的词';
        fillHoldCard(els.revealedTag, els.revealedWord, els.revealedTip, room.mySecret.isBlank, room.mySecret.word);
        els.btnConfirmSeen.textContent = room.mySecret.seen ? '✅ 已确认，等待其他玩家…' : '我记住了，准备发言 ✓';
        els.btnConfirmSeen.disabled = Boolean(room.mySecret.seen);
      } else {
        els.holdCard.hidden = true;
        els.btnConfirmSeen.hidden = true;
        els.revealPrompt.textContent = '你正在观战本局';
        els.revealSub.textContent = '本局结束后可加入下一局';
      }
      els.onlineSeenList.hidden = false;
      els.onlineSeenList.innerHTML = room.participants.map(function (p) {
        return '<span class="uc-chip ' + (p.seen ? 'is-ready' : '') + '">' + (p.seen ? '✓ ' : '… ') + escapeHtml(p.name) + '</span>';
      }).join('');
      els.btnForceDescribe.hidden = !isOnlineHost();
      renderModeratorBox(els.modBox1);
      return;
    }

    els.onlineSeenList.hidden = true;
    els.btnForceDescribe.hidden = true;
    els.modBox1.hidden = true;
    els.holdCard.hidden = false;
    els.btnConfirmSeen.hidden = false;
    els.btnConfirmSeen.disabled = false;

    var p = local.participants[local.revealIndex];
    if (!p) return;
    els.revealProgress.textContent = '看词进度 ' + (local.revealIndex + 1) + ' / ' + local.participants.length;
    els.revealPrompt.textContent = '请将手机递给【' + p.name + '】';
    els.revealSub.textContent = '确认周围无人偷看后，按住下方卡牌查看你的词语';
    fillHoldCard(els.revealedTag, els.revealedWord, els.revealedTip, p.role === 'blank', p.word);
    var isLast = local.revealIndex >= local.participants.length - 1;
    els.btnConfirmSeen.textContent = isLast ? '全员已看词，开始发言！ 🎤' : '我记住了，传给下一位 →';
  }

  function renderDescribe() {
    var st = getActiveState();
    els.roundPill.textContent = '第 ' + st.round + ' 轮发言';
    var alive = st.participants.filter(function (p) { return p.alive; });
    var first = alive.find(function (p) { return p.id === st.firstSpeakerId; }) || alive[0];
    els.firstSpeaker.textContent = first ? '🎤 请【' + first.name + '】率先发言' : '轮流发言阶段';

    if (st.lastEliminated) {
      var roleText = st.lastEliminated.role === 'undercover' ? '🕵️ 卧底' : st.lastEliminated.role === 'blank' ? '⬜ 白板' : '👤 平民';
      var drinkText = st.settings.penaltyMode === 'bar' ? '先自罚一口酒！' : '喝一口饮料或来个小惩罚！';
      els.lastElimBanner.textContent = '上轮【' + st.lastEliminated.name + '】被淘汰 · 身份：' + roleText + '（' + drinkText + '）';
      els.lastElimBanner.hidden = false;
    } else {
      els.lastElimBanner.hidden = true;
    }

    var startIdx = Math.max(0, alive.findIndex(function (p) { return first && p.id === first.id; }));
    var ordered = alive.slice(startIdx).concat(alive.slice(0, startIdx));
    els.aliveOrder.innerHTML = ordered.map(function (p, i) {
      return '<span class="uc-chip ' + (i === 0 ? 'is-active' : '') + '">' + (i + 1) + '. ' + escapeHtml(p.name) + '</span>';
    }).join('');

    var sec = st.settings.timerSeconds || 0;
    els.timerBox.hidden = sec <= 0;
    if (sec > 0 && !timerRunning) resetTimer(sec);

    els.btnGoVote.hidden = isOnlineConnected() && !isOnlineHost();
    renderModeratorBox(els.modBox2);
  }

  function renderVote() {
    var connected = isOnlineConnected();
    var st = getActiveState();
    var isTie = st.phase === 'tiebreak';

    els.votePill.textContent = isTie ? '⚖️ 平票 PK 复投' : '🗳️ 第 ' + st.round + ' 轮投票淘汰';
    els.voteTitle.textContent = isTie ? '平票玩家补充一句后，再次投票！' : '谁最像卧底？投出最可疑的一人';

    var candidates = st.participants.filter(function (p) {
      return p.alive && (!isTie || st.tieCandidates.indexOf(p.id) !== -1);
    });

    if (connected) {
      els.voteLocalActions.hidden = true;
      els.voteOnlineActions.hidden = false;
      var canVote = Boolean(room.mySecret && room.mySecret.alive);
      var myVote = room.mySecret ? room.mySecret.myVote : null;
      els.voteDesc.textContent = canVote
        ? '在自己手机上秘密点击怀疑对象，全员投完自动开票！'
        : '你已出局或正在观战，等待存活玩家完成投票。';

      els.voteGrid.innerHTML = candidates.map(function (p) {
        return '<button type="button" class="uc-vote-btn ' + (myVote === p.id ? 'is-selected' : '') + '" data-vote-id="' + escapeHtml(p.id) + '" ' + (canVote ? '' : 'disabled') + '>' +
          '<span>' + escapeHtml(p.name) + '</span>' +
          '<span class="token-meta">' + (myVote === p.id ? '✓ 已投 TA' : p.hasVoted ? '已投票' : '等待中') + '</span>' +
          '</button>';
      }).join('');

      if (canVote) {
        els.voteGrid.querySelectorAll('.uc-vote-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            playFx('playFlip');
            sendOnlineAction('vote', { targetId: btn.dataset.voteId });
          });
        });
      }

      var alive = room.participants.filter(function (p) { return p.alive; });
      var votedCount = alive.filter(function (p) { return p.hasVoted; }).length;
      els.onlineVoteProgress.textContent = '投票进度：' + votedCount + ' / ' + alive.length;
      els.btnHostFinalize.hidden = !isOnlineHost() || votedCount === 0;
      return;
    }

    els.voteLocalActions.hidden = false;
    els.voteOnlineActions.hidden = true;
    els.voteDesc.textContent = isTie
      ? '平票玩家各补充一句后大家再次指认，由桌长点选出局者。'
      : '全桌喊“3-2-1”同时指认！桌长点选最高票者确认出局。';

    els.voteGrid.innerHTML = candidates.map(function (p) {
      return '<button type="button" class="uc-vote-btn ' + (local.selectedVoteId === p.id ? 'is-selected' : '') + '" data-vote-id="' + escapeHtml(p.id) + '">' +
        '<span>' + escapeHtml(p.name) + '</span>' +
        '<span class="token-meta">' + (local.selectedVoteId === p.id ? '已选中淘汰' : '点击选中') + '</span>' +
        '</button>';
    }).join('');

    els.voteGrid.querySelectorAll('.uc-vote-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        local.selectedVoteId = btn.dataset.voteId;
        renderVote();
      });
    });

    els.btnConfirmElim.disabled = !local.selectedVoteId;
    els.btnTriggerTie.hidden = isTie || candidates.length <= 2;
  }

  function renderBlankGuess() {
    var st = getActiveState();
    var blank = st.participants.find(function (p) { return p.id === st.blankGuessCandidateId; });
    els.blankGuessTitle.textContent = '白板【' + (blank ? blank.name : '玩家') + '】出局！获得最后猜词机会';
    els.blankGuessInput.value = '';
  }

  function renderResult() {
    var st = getActiveState();
    var win = st.winner || { winner: 'civilian', reason: '本局结束' };
    var titles = { civilian: '🎉 平民阵营获胜！', undercover: '🕵️ 卧底阵营获胜！', blank: '⬜ 白板绝杀翻盘！' };
    var trophies = { civilian: '🎉', undercover: '🕵️', blank: '⚡' };
    els.resultTrophy.textContent = trophies[win.winner] || '🎉';
    els.resultTitle.textContent = titles[win.winner] || '游戏结束';
    els.resultReason.textContent = win.reason;

    var wp = st.wordPair || { civilianWord: '—', undercoverWord: '—', source: 'bank' };
    els.resCivilian.textContent = wp.civilianWord;
    els.resUndercover.textContent = wp.undercoverWord;
    els.resSource.textContent = wp.source === 'ai' ? '✨ 房主专属 AI 生成词对' : wp.source === 'custom' ? '✍️ 裁判手动出词' : '📚 精选词库';

    var losers = st.participants.filter(function (p) {
      if (win.winner === 'civilian') return p.role !== 'civilian';
      if (win.winner === 'undercover') return p.role !== 'undercover';
      return p.role !== 'blank';
    });
    var loserNames = losers.map(function (p) { return p.name; }).join('、') || '无';
    els.penaltySummary.innerHTML = st.settings.penaltyMode === 'bar'
      ? '<strong>🍺 罚酒名单：</strong>' + escapeHtml(loserNames) + '<br/>输方每人喝 <strong>1 杯（或半杯）</strong>，赢家指定一位输家交代刚才最心虚的一句描述！'
      : '<strong>🧃 温和惩罚名单：</strong>' + escapeHtml(loserNames) + '<br/>输方每人喝一大口饮料，或由赢家指定回答一题<strong>真心话 / 搞怪挑战</strong>！';

    els.resultRoster.innerHTML = st.participants.map(function (p) {
      var roleLabel = p.role === 'undercover' ? '🕵️ 卧底' : p.role === 'blank' ? '⬜ 白板' : '👤 平民';
      var statusText = p.alive ? '存活至终局' : '第 ' + (p.eliminatedRound || 1) + ' 轮出局';
      return '<div class="uc-roster-row"><div><strong>' + escapeHtml(p.name) + '</strong> <span class="token-meta">· ' + statusText + '</span></div>' +
        '<div><span class="uc-role-tag uc-role-' + p.role + '">' + roleLabel + '</span> <span class="token-meta" style="margin-left:4px">' + escapeHtml(p.word || '无词') + '</span></div></div>';
    }).join('');

    var canRestart = !isOnlineConnected() || isOnlineHost();
    els.btnPlayAgain.hidden = !canRestart;
    els.btnBackSetup.hidden = !canRestart;
  }

  /* ---- Game Flow Triggers ---- */

  async function startRound() {
    var connected = isOnlineConnected();
    var settings = connected ? room.settings : local.settings;
    var customCiv = (els.customCivilian.value || '').trim();
    var customSpy = (els.customUndercover.value || '').trim();

    if (local.wordSource === 'custom' && (!customCiv || !customSpy)) {
      toast('请先填写平民词与卧底词，或切回精选词库');
      return;
    }

    var poolCount = connected ? room.aiWordPoolCount : local.aiWordPool.length;
    if (local.wordSource === 'ai' && poolCount === 0) {
      toast('AI 词池为空，请先点击「AI 批量生成 5 组词池」或切换精选词库');
      return;
    }

    if (connected) {
      await sendOnlineAction('start', {
        undercoverCount: settings.undercoverCount,
        blankCount: settings.blankCount,
        hostIsModerator: settings.hostIsModerator,
        timerSeconds: settings.timerSeconds,
        penaltyMode: settings.penaltyMode,
        category: settings.category,
        blankCanGuess: settings.blankCanGuess,
        wordSource: local.wordSource,
        customCivilian: local.wordSource === 'custom' ? customCiv : '',
        customUndercover: local.wordSource === 'custom' ? customSpy : ''
      });
      return;
    }

    if (local.players.length < 3) {
      toast('至少需要 3 名玩家才能开局');
      return;
    }

    var wordPair;
    if (local.wordSource === 'custom') {
      wordPair = { id: 'custom-' + Date.now(), civilianWord: customCiv, undercoverWord: customSpy, category: 'custom', source: 'custom' };
    } else if (local.wordSource === 'ai' && local.aiWordPool.length > 0) {
      wordPair = local.aiWordPool.shift();
    } else {
      wordPair = URules.pickLocalWordPair(local.settings.category, local.usedWordKeys);
    }

    local.usedWordKeys.push(wordPair.civilianWord + '|' + wordPair.undercoverWord);
    if (local.usedWordKeys.length > 100) local.usedWordKeys.shift();

    var roles = [];
    for (var i = 0; i < local.settings.undercoverCount; i++) roles.push('undercover');
    for (var j = 0; j < local.settings.blankCount; j++) roles.push('blank');
    while (roles.length < local.players.length) roles.push('civilian');
    var shuffled = URules.shuffleArray(roles);

    local.participants = local.players.map(function (name, idx) {
      var role = shuffled[idx];
      return {
        id: 'lp-' + idx,
        name: name,
        role: role,
        word: role === 'civilian' ? wordPair.civilianWord : role === 'undercover' ? wordPair.undercoverWord : null,
        alive: true,
        seen: false,
        eliminatedRound: null
      };
    });

    var nonBlanks = local.participants.filter(function (p) { return p.role !== 'blank'; });
    var pool = nonBlanks.length ? nonBlanks : local.participants;
    local.firstSpeakerId = pool[Math.floor(Math.random() * pool.length)].id;
    local.wordPair = wordPair;
    local.round = 1;
    local.revealIndex = 0;
    local.selectedVoteId = null;
    local.tieCandidates = [];
    local.lastEliminated = null;
    local.blankGuessCandidateId = null;
    local.winner = null;
    local.phase = 'reveal';

    playFx('playShuffle');
    renderAll();
  }

  function confirmLocalElimination() {
    var target = local.participants.find(function (p) { return p.id === local.selectedVoteId && p.alive; });
    if (!target) return;
    target.alive = false;
    target.eliminatedRound = local.round;
    local.lastEliminated = { id: target.id, name: target.name, role: target.role, round: local.round };
    local.selectedVoteId = null;
    local.tieCandidates = [];
    playFx('playUndo');

    if (target.role === 'blank' && local.settings.blankCanGuess) {
      var check = URules.evaluateOutcome(local.participants);
      if (!check || check.winner === 'civilian') {
        local.blankGuessCandidateId = target.id;
        local.phase = 'blank_guess';
        renderAll();
        return;
      }
    }

    var outcome = URules.evaluateOutcome(local.participants);
    if (outcome) {
      local.winner = outcome;
      local.phase = 'result';
      playFx('playCupDrink');
    } else {
      local.round += 1;
      var alive = local.participants.filter(function (p) { return p.alive; });
      if (alive.length) local.firstSpeakerId = alive[Math.floor(Math.random() * alive.length)].id;
      local.phase = 'describe';
    }
    renderAll();
  }

  async function submitBlankGuess(skip) {
    var guess = skip ? '' : (els.blankGuessInput.value || '').trim();
    if (isOnlineConnected()) {
      await sendOnlineAction('blankGuess', { guess: guess });
      return;
    }
    var answer = local.wordPair ? String(local.wordPair.civilianWord || '').trim().replace(/\s+/g, '') : '';
    if (guess && answer && guess.replace(/\s+/g, '') === answer) {
      local.winner = {
        winner: 'blank',
        reason: '白板在出局瞬间精准猜中平民词「' + answer + '」，极限反杀获胜！'
      };
      local.phase = 'result';
      playFx('playCupDrink');
    } else {
      if (guess) toast('差一点点！没有猜中平民词～');
      var outcome = URules.evaluateOutcome(local.participants);
      if (outcome) {
        local.winner = outcome;
        local.phase = 'result';
        playFx('playCupDrink');
      } else {
        local.round += 1;
        local.phase = 'describe';
      }
    }
    local.blankGuessCandidateId = null;
    renderAll();
  }

  function openPeekModal() {
    hideHoldCard(els.modalHoldCard, els.modalHoldMask, els.modalHoldRevealed);
    if (isOnlineConnected()) {
      els.peekPickerWrap.hidden = true;
      if (!room.mySecret) {
        toast('你当前未参与分牌');
        return;
      }
      fillHoldCard(els.modalRevealedTag, els.modalRevealedWord, null, room.mySecret.isBlank, room.mySecret.word);
      els.modalPeek.hidden = false;
      return;
    }

    var alive = local.participants.filter(function (p) { return p.alive; });
    if (!alive.length) return;
    peekPlayerId = alive[0].id;
    els.peekPickerWrap.hidden = false;
    var renderPicker = function () {
      els.peekPlayerChips.innerHTML = alive.map(function (p) {
        return '<button type="button" class="uc-chip ' + (peekPlayerId === p.id ? 'is-active' : '') + '" data-pid="' + p.id + '">' + escapeHtml(p.name) + '</button>';
      }).join('');
      var chosen = alive.find(function (p) { return p.id === peekPlayerId; }) || alive[0];
      fillHoldCard(els.modalRevealedTag, els.modalRevealedWord, null, chosen.role === 'blank', chosen.word);
      els.peekPlayerChips.querySelectorAll('[data-pid]').forEach(function (b) {
        b.addEventListener('click', function () {
          peekPlayerId = b.dataset.pid;
          hideHoldCard(els.modalHoldCard, els.modalHoldMask, els.modalHoldRevealed);
          renderPicker();
        });
      });
    };
    renderPicker();
    els.modalPeek.hidden = false;
  }

  function bindHoldReveal(card, mask, rev) {
    var tapped = false;
    var show = function () {
      playFx('playFlip');
      card.classList.add('is-holding');
      mask.hidden = true;
      rev.hidden = false;
    };
    var hide = function () {
      card.classList.remove('is-holding');
      mask.hidden = false;
      rev.hidden = true;
    };
    card.addEventListener('pointerdown', function (e) { e.preventDefault(); tapped = false; show(); });
    card.addEventListener('pointerup', function () { if (!tapped) hide(); });
    card.addEventListener('pointerleave', function () { if (!tapped) hide(); });
    card.addEventListener('pointercancel', hide);
    card.addEventListener('keydown', function (e) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (card.classList.contains('is-holding')) { tapped = false; hide(); }
        else { tapped = true; show(); }
      }
    });
  }

  /* ---- Bind Events ---- */

  function bindEvents() {
    els.btnBackLobby.addEventListener('click', function () {
      stopTimer();
      if (router() && router().goLobby) router().goLobby();
    });

    els.btnRules.addEventListener('click', function () { els.modalRules.hidden = false; });
    els.btnModeToggle.addEventListener('click', function () {
      mode = mode === 'local' ? 'online' : 'local';
      renderAll();
    });
    els.tabLocal.addEventListener('click', function () { mode = 'local'; renderAll(); });
    els.tabOnline.addEventListener('click', function () { mode = 'online'; renderAll(); });

    els.btnReset.addEventListener('click', function () {
      stopTimer();
      if (isOnlineConnected()) sendOnlineAction('setPhase', { phase: 'lobby' });
      else { local.phase = 'setup'; renderAll(); }
    });

    // Online room entry tabs
    els.roomTabCreate.addEventListener('click', function () {
      els.roomTabCreate.classList.add('is-active');
      els.roomTabJoin.classList.remove('is-active');
      els.createRoomForm.hidden = false;
      els.joinRoomForm.hidden = true;
    });
    els.roomTabJoin.addEventListener('click', function () {
      els.roomTabJoin.classList.add('is-active');
      els.roomTabCreate.classList.remove('is-active');
      els.createRoomForm.hidden = true;
      els.joinRoomForm.hidden = false;
    });

    els.createRoomForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var nick = (els.hostNick.value || '').trim().slice(0, 12);
      if (!nick) { toast('请填写房主昵称'); return; }
      try {
        var data = await apiJson('/api/undercover/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostName: nick })
        });
        session = { code: data.code, memberId: data.memberId, nickname: nick };
        room = data.room;
        lastRenderedQrCode = '';
        saveSession();
        connectStream(data.code, data.memberId);
        renderAll();
        notifyRouterState();
        toast('卧底房间 ' + data.code + ' 已创建！');
      } catch (err) {
        toast(err.message);
      }
    });

    els.joinRoomForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var code = (els.codeInput.value || '').replace(/\D/g, '').slice(0, 4);
      var nick = (els.joinNick.value || '').trim().slice(0, 12);
      if (code.length !== 4) { toast('请输入 4 位数字房号'); return; }
      if (!nick) { toast('请填写你的昵称'); return; }
      try {
        var data = await apiJson('/api/undercover/rooms/' + code + '/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nickname: nick })
        });
        session = { code: data.code, memberId: data.memberId, nickname: nick };
        room = data.room;
        lastRenderedQrCode = '';
        saveSession();
        connectStream(data.code, data.memberId);
        renderAll();
        notifyRouterState();
        toast('已加入卧底房间 ' + data.code);
      } catch (err) {
        toast(err.message);
      }
    });

    els.btnCopyLink.addEventListener('click', async function () {
      if (!isOnlineConnected()) return;
      var u = new URL(window.location.href);
      u.searchParams.set('game', 'undercover');
      u.searchParams.set('room', room.code);
      u.searchParams.delete('ruleset');
      try {
        await navigator.clipboard.writeText(u.toString());
        toast('卧底邀请链接已复制，发到微信群即可秒进！');
      } catch (_) {
        toast('房间号：' + room.code);
      }
    });

    els.btnLeaveRoom.addEventListener('click', async function () {
      if (!isOnlineConnected()) return;
      await sendOnlineAction('leave', {});
      disconnectStream();
      session = null;
      room = null;
      lastRenderedQrCode = '';
      saveSession();
      notifyRouterState();
      renderAll();
      toast('已退出卧底房间');
    });

    // Local player add
    var addLocalPlayer = function () {
      var val = (els.newPlayerInput.value || '').trim();
      if (!val) return;
      if (local.players.length >= 12) { toast('最多 12 名玩家'); return; }
      local.players.push(val.slice(0, 10));
      els.newPlayerInput.value = '';
      renderSetup();
    };
    els.btnAddPlayer.addEventListener('click', addLocalPlayer);
    els.newPlayerInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addLocalPlayer(); }
    });

    els.btnAutoBalance.addEventListener('click', function () {
      var count = isOnlineConnected() ? room.players.length : local.players.length;
      var rec = URules.getRecommendedSetup(count);
      if (isOnlineConnected()) sendOnlineAction('updateSettings', rec);
      else {
        local.settings.undercoverCount = rec.undercoverCount;
        local.settings.blankCount = rec.blankCount;
        renderSetup();
      }
      toast('已推荐 ' + count + ' 人配比：' + rec.undercoverCount + ' 卧底 / ' + rec.blankCount + ' 白板');
    });

    var adjustSetting = function (key, delta) {
      if (isOnlineConnected()) {
        var cur = Number(room.settings[key]) || 0;
        var patch = {};
        patch[key] = cur + delta;
        sendOnlineAction('updateSettings', patch);
      } else {
        local.settings[key] += delta;
        clampLocalCounts();
        renderSetup();
      }
    };
    els.minusUc.addEventListener('click', function () { adjustSetting('undercoverCount', -1); });
    els.plusUc.addEventListener('click', function () { adjustSetting('undercoverCount', 1); });
    els.minusBlank.addEventListener('click', function () { adjustSetting('blankCount', -1); });
    els.plusBlank.addEventListener('click', function () { adjustSetting('blankCount', 1); });

    els.hostModerator.addEventListener('change', function (e) {
      if (isOnlineConnected()) sendOnlineAction('updateSettings', { hostIsModerator: e.target.checked });
    });
    els.blankCanGuess.addEventListener('change', function (e) {
      if (isOnlineConnected()) sendOnlineAction('updateSettings', { blankCanGuess: e.target.checked });
      else local.settings.blankCanGuess = e.target.checked;
    });

    els.timerGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var sec = Number(b.dataset.timer);
        if (isOnlineConnected()) sendOnlineAction('updateSettings', { timerSeconds: sec });
        else { local.settings.timerSeconds = sec; renderSetup(); }
      });
    });

    els.penaltyGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var pm = b.dataset.penalty;
        if (isOnlineConnected()) sendOnlineAction('updateSettings', { penaltyMode: pm });
        else { local.settings.penaltyMode = pm; renderSetup(); }
      });
    });

    els.sourceTabs.querySelectorAll('.uc-source-tab').forEach(function (t) {
      t.addEventListener('click', function () {
        local.wordSource = t.dataset.source;
        if (local.wordSource === 'ai') refreshAiStatus();
        renderSetup();
      });
    });

    els.aiDiffGroup.querySelectorAll('.uc-seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        local.aiDifficulty = b.dataset.diff;
        renderSetup();
      });
    });

    els.btnAiLogin.addEventListener('click', handleOwnerLogin);
    els.btnAiLogout.addEventListener('click', async function () {
      if (FB && FB.signOut) await FB.signOut();
      aiStatus.isOwner = false;
      aiStatus.authenticated = false;
      renderAiPanel();
    });
    els.btnAiGenerate.addEventListener('click', handleAiGenerate);
    els.btnClearAiPool.addEventListener('click', function () {
      if (isOnlineConnected()) sendOnlineAction('clearAiPool', {});
      else { local.aiWordPool = []; renderSetup(); }
      toast('已清空 AI 词池');
    });

    els.btnStart.addEventListener('click', startRound);

    bindHoldReveal(els.holdCard, els.holdMask, els.holdRevealed);
    bindHoldReveal(els.modalHoldCard, els.modalHoldMask, els.modalHoldRevealed);

    els.btnConfirmSeen.addEventListener('click', function () {
      if (isOnlineConnected()) {
        sendOnlineAction('seen', {});
        return;
      }
      local.participants[local.revealIndex].seen = true;
      if (local.revealIndex < local.participants.length - 1) local.revealIndex += 1;
      else local.phase = 'describe';
      renderAll();
    });

    els.btnForceDescribe.addEventListener('click', function () {
      sendOnlineAction('setPhase', { phase: 'describe' });
    });

    els.btnTimerToggle.addEventListener('click', toggleTimer);
    els.btnTimerReset.addEventListener('click', function () {
      var st = getActiveState();
      resetTimer(st.settings.timerSeconds || 20);
    });
    els.btnPeekAgain.addEventListener('click', openPeekModal);
    els.btnGoVote.addEventListener('click', function () {
      stopTimer();
      if (isOnlineConnected()) sendOnlineAction('setPhase', { phase: 'vote' });
      else {
        local.selectedVoteId = null;
        local.tieCandidates = [];
        local.phase = 'vote';
        renderAll();
      }
    });

    els.btnConfirmElim.addEventListener('click', confirmLocalElimination);
    els.btnTriggerTie.addEventListener('click', function () {
      var alive = local.participants.filter(function (p) { return p.alive; });
      var inp = window.prompt(
        '请输入平票玩家编号（逗号分隔，如 1,2）：\n' +
          alive.map(function (p, i) { return (i + 1) + '. ' + p.name; }).join('\n')
      );
      if (!inp) return;
      var ids = [];
      inp.split(/[,，\s]+/).forEach(function (n) {
        var idx = Number(n) - 1;
        if (idx >= 0 && idx < alive.length && ids.indexOf(alive[idx].id) === -1) ids.push(alive[idx].id);
      });
      if (ids.length < 2) { toast('请至少选择 2 位平票玩家'); return; }
      local.tieCandidates = ids;
      local.selectedVoteId = null;
      local.phase = 'tiebreak';
      renderVote();
    });

    els.btnHostFinalize.addEventListener('click', function () {
      sendOnlineAction('finalizeVote', {});
    });

    els.btnSubmitBlank.addEventListener('click', function () { submitBlankGuess(false); });
    els.btnSkipBlank.addEventListener('click', function () { submitBlankGuess(true); });

    els.btnPlayAgain.addEventListener('click', function () {
      var connected = isOnlineConnected();
      var poolCount = connected ? room.aiWordPoolCount : local.aiWordPool.length;
      if (local.wordSource === 'ai' && poolCount === 0) {
        local.wordSource = 'bank';
        toast('AI 词池已用完，本局自动切回精选词库');
      }
      startRound();
    });

    els.btnBackSetup.addEventListener('click', function () {
      if (isOnlineConnected()) sendOnlineAction('setPhase', { phase: 'lobby' });
      else { local.phase = 'setup'; renderAll(); }
    });

    // Modal close buttons inside Undercover modals
    [els.modalRules, els.modalPeek].forEach(function (m) {
      if (!m) return;
      m.addEventListener('click', function (ev) {
        if (ev.target === m || (ev.target.dataset && ev.target.dataset.closeModal)) {
          m.hidden = true;
        }
      });
    });
  }

  async function tryRestoreSession() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || !/^\d{4}$/.test(saved.code) || !saved.memberId) return;
      var data = await apiJson('/api/undercover/rooms/' + saved.code + '/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: saved.memberId, nickname: saved.nickname || '玩家' })
      });
      session = { code: data.code, memberId: data.memberId, nickname: saved.nickname || '玩家' };
      room = data.room;
      mode = 'online';
      connectStream(data.code, data.memberId);
      notifyRouterState();
      renderAll();
    } catch (_) {
      session = null;
      saveSession();
    }
  }

  window.TipsyUndercover = {
    getSummary: function () {
      if (!isOnlineConnected()) return null;
      return { code: room.code, count: room.players.length };
    },
    prefillNick: function (nick) {
      if (nick && els.joinNick) els.joinNick.value = nick;
    },
    handleDeepLink: function (code) {
      mode = 'online';
      if (els.codeInput) els.codeInput.value = code;
      els.roomTabJoin.click();
      renderAll();
    },
    onViewShow: function () {
      refreshAiStatus();
      renderAll();
    }
  };

  if (FB && FB.onAuthChange) {
    FB.onAuthChange(function () {
      refreshAiStatus();
    });
  }

  bindEvents();
  renderAll();
  tryRestoreSession();
})();
