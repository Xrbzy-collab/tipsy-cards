(function () {
  'use strict';

  var Games = window.TipsyGames || { GAMES: [] };
  var Rules = window.TipsyRules;
  var Sound = window.TipsySound;
  var FB = window.TipsyFirebase || null;

  var STORAGE_KEY = 'tipsy_cards_v2';
  var ROOM_SESSION_KEY = 'tipsy_room_session_v1';
  var EMOJI_PRESETS = ['🎯', '👑', '🍉', '✊', '📸', '🛡️', '👏', '🚻', '🥃', '🤪', '👈', '👉', '🍺', '🔥', '🎲', '🎤'];

  var activeView = 'lobby';
  var isAnimating = false;
  var animTimers = [];
  var toastTimer = null;
  var selectedEditRank = 'A';
  var activeStatusRank = null;
  var pendingConfirmAction = null;
  var lastPulseRank = null;
  var playerDrawerOpen = false;
  var currentRulesTab = 'current';
  var plazaSortMode = 'likes';
  var plazaSearchText = '';
  var createTurnMode = 'free';

  var currentUser = null;
  var unsubMyRules = null;
  var unsubPlazaRules = null;
  var myRuleSets = [];
  var plazaRuleSets = [];
  var plazaLoading = false;
  var plazaError = '';

  // Active rule editing draft (in-memory only until saved to Firestore)
  var editorTargetId = null;
  var editorDraftRules = Rules.cloneDefaultRules();

  // Multiplayer room state
  var roomSession = null; // { code, memberId, nickname }
  var roomState = null;
  var roomEventSource = null;
  var lastRoomSeq = 0;

  var els = {
    fxCanvas: document.getElementById('fx-canvas'),
    viewLobby: document.getElementById('view-lobby'),
    viewTipsy: document.getElementById('view-tipsy'),
    viewAvalon: document.getElementById('view-avalon'),
    viewUndercover: document.getElementById('view-undercover'),
    btnLobbyJoinRoom: document.getElementById('btn-lobby-join-room'),
    btnLobbyAuth: document.getElementById('btn-lobby-auth'),
    lobbyAuthLabel: document.getElementById('lobby-auth-label'),
    lobbyRoomResume: document.getElementById('lobby-room-resume'),
    lobbyRoomResumeText: document.getElementById('lobby-room-resume-text'),
    btnLobbyResumeRoom: document.getElementById('btn-lobby-resume-room'),
    lobbyFeatured: document.getElementById('lobby-featured'),
    lobbyUpcomingGrid: document.getElementById('lobby-upcoming-grid'),
    btnBackLobby: document.getElementById('btn-back-lobby'),
    btnOpenRules: document.getElementById('btn-open-rules'),
    btnOpenRoom: document.getElementById('btn-open-room'),
    roomBtnLabel: document.getElementById('room-btn-label'),
    btnOpenHistory: document.getElementById('btn-open-history'),
    btnToggleSound: document.getElementById('btn-toggle-sound'),
    soundIcon: document.getElementById('sound-icon'),
    btnAuth: document.getElementById('btn-auth'),
    authBtnLabel: document.getElementById('auth-btn-label'),
    contextBar: document.getElementById('context-bar'),
    contextInfo: document.getElementById('context-info'),
    contextActions: document.getElementById('context-actions'),
    statusBar: document.getElementById('status-bar'),
    deckCounter: document.getElementById('deck-counter'),
    turnIndicator: document.getElementById('turn-indicator'),
    stageGlow: document.getElementById('stage-glow'),
    cardDeckStack: document.getElementById('card-deck-stack'),
    cardStage: document.getElementById('card-stage'),
    cardFlipper: document.getElementById('card-flipper'),
    cardFront: document.getElementById('card-front'),
    cardRankTop: document.getElementById('card-rank-top'),
    cardSuitTop: document.getElementById('card-suit-top'),
    cardEmblem: document.getElementById('card-emblem'),
    cardCenterSuit: document.getElementById('card-center-suit'),
    cardCenterTitle: document.getElementById('card-center-title'),
    cardRankBottom: document.getElementById('card-rank-bottom'),
    cardSuitBottom: document.getElementById('card-suit-bottom'),
    actionPanel: document.getElementById('action-panel'),
    actionBadge: document.getElementById('action-badge'),
    actionTitle: document.getElementById('action-title'),
    actionDesc: document.getElementById('action-desc'),
    actionCallout: document.getElementById('action-callout'),
    btnUndo: document.getElementById('btn-undo'),
    btnDraw: document.getElementById('btn-draw'),
    btnReshuffle: document.getElementById('btn-reshuffle'),
    btnTogglePlayers: document.getElementById('btn-toggle-players'),
    dockTitleText: document.getElementById('dock-title-text'),
    dockSummary: document.getElementById('dock-summary'),
    playerChips: document.getElementById('player-chips'),
    playerDrawer: document.getElementById('player-drawer'),
    playerForm: document.getElementById('player-form'),
    playerInput: document.getElementById('player-input'),
    btnClearPlayers: document.getElementById('btn-clear-players'),
    toast: document.getElementById('toast'),
    modalStatus: document.getElementById('modal-status'),
    modalStatusIcon: document.getElementById('modal-status-icon'),
    modalStatusTitle: document.getElementById('modal-status-title'),
    modalStatusSubtitle: document.getElementById('modal-status-subtitle'),
    modalStatusBody: document.getElementById('modal-status-body'),
    modalRules: document.getElementById('modal-rules'),
    tabBtnCurrent: document.getElementById('tab-btn-current'),
    tabBtnPlaza: document.getElementById('tab-btn-plaza'),
    tabBtnMine: document.getElementById('tab-btn-mine'),
    tabPanelCurrent: document.getElementById('tab-panel-current'),
    tabPanelPlaza: document.getElementById('tab-panel-plaza'),
    tabPanelMine: document.getElementById('tab-panel-mine'),
    editorGuestBanner: document.getElementById('editor-guest-banner'),
    btnEditorSignin: document.getElementById('btn-editor-signin'),
    editorSigninFallback: document.getElementById('editor-signin-fallback'),
    editorMetaBox: document.getElementById('editor-meta-box'),
    rulesetNameInput: document.getElementById('ruleset-name-input'),
    rulesetSummaryInput: document.getElementById('ruleset-summary-input'),
    rulesetPublicToggle: document.getElementById('ruleset-public-toggle'),
    rulesGrid: document.getElementById('rules-grid'),
    ruleEditorForm: document.getElementById('rule-editor-form'),
    editorRankBadge: document.getElementById('editor-rank-badge'),
    editorHeadText: document.getElementById('editor-head-text'),
    ruleTitleInput: document.getElementById('rule-title-input'),
    ruleIconInput: document.getElementById('rule-icon-input'),
    ruleEmojiChips: document.getElementById('rule-emoji-chips'),
    ruleDescInput: document.getElementById('rule-desc-input'),
    ruleTrackingOptions: document.getElementById('rule-tracking-options'),
    editorSignedinActions: document.getElementById('editor-signedin-actions'),
    btnSaveRule: document.getElementById('btn-save-rule'),
    btnSaveCloudNew: document.getElementById('btn-save-cloud-new'),
    btnSaveCloudUpdate: document.getElementById('btn-save-cloud-update'),
    btnResetRules: document.getElementById('btn-reset-rules'),
    btnSortLikes: document.getElementById('btn-sort-likes'),
    btnSortNew: document.getElementById('btn-sort-new'),
    btnRefreshPlaza: document.getElementById('btn-refresh-plaza'),
    plazaSearchInput: document.getElementById('plaza-search-input'),
    plazaList: document.getElementById('plaza-list'),
    mineSignedoutView: document.getElementById('mine-signedout-view'),
    mineSignedinView: document.getElementById('mine-signedin-view'),
    btnMineSignin: document.getElementById('btn-mine-signin'),
    mineSigninFallback: document.getElementById('mine-signin-fallback'),
    mineCount: document.getElementById('mine-count'),
    btnNewRuleset: document.getElementById('btn-new-ruleset'),
    mineList: document.getElementById('mine-list'),
    modalRoom: document.getElementById('modal-room'),
    roomLobbyView: document.getElementById('room-lobby-view'),
    roomActiveView: document.getElementById('room-active-view'),
    roomTabJoin: document.getElementById('room-tab-join'),
    roomTabCreate: document.getElementById('room-tab-create'),
    roomJoinForm: document.getElementById('room-join-form'),
    roomCodeInput: document.getElementById('room-code-input'),
    roomPreviewHint: document.getElementById('room-preview-hint'),
    roomJoinNick: document.getElementById('room-join-nick'),
    roomCreateForm: document.getElementById('room-create-form'),
    roomHostNick: document.getElementById('room-host-nick'),
    roomCreateRulesetName: document.getElementById('room-create-ruleset-name'),
    btnModeFree: document.getElementById('btn-mode-free'),
    btnModeTurn: document.getElementById('btn-mode-turn'),
    roomCodeDisplay: document.getElementById('room-code-display'),
    roomRuleDisplay: document.getElementById('room-rule-display'),
    roomQrBox: document.getElementById('room-qr-box'),
    btnCopyRoomLink: document.getElementById('btn-copy-room-link'),
    btnLeaveRoom: document.getElementById('btn-leave-room'),
    roomHostControls: document.getElementById('room-host-controls'),
    btnRoomToggleFree: document.getElementById('btn-room-toggle-free'),
    btnRoomToggleTurn: document.getElementById('btn-room-toggle-turn'),
    roomMembersLabel: document.getElementById('room-members-label'),
    roomMembersList: document.getElementById('room-members-list'),
    modalAccount: document.getElementById('modal-account'),
    accountSignedout: document.getElementById('account-signedout'),
    accountSignedin: document.getElementById('account-signedin'),
    btnAccountSignin: document.getElementById('btn-account-signin'),
    accountSigninFallback: document.getElementById('account-signin-fallback'),
    accountAvatar: document.getElementById('account-avatar'),
    accountName: document.getElementById('account-name'),
    accountEmail: document.getElementById('account-email'),
    btnAccountMyRules: document.getElementById('btn-account-my-rules'),
    btnAccountSignout: document.getElementById('btn-account-signout'),
    modalPreview: document.getElementById('modal-preview'),
    modalPreviewTitle: document.getElementById('modal-preview-title'),
    modalPreviewSubtitle: document.getElementById('modal-preview-subtitle'),
    modalPreviewBody: document.getElementById('modal-preview-body'),
    modalHistory: document.getElementById('modal-history'),
    historyCount: document.getElementById('history-count'),
    btnHistoryUndo: document.getElementById('btn-history-undo'),
    historyList: document.getElementById('history-list'),
    modalConfirm: document.getElementById('modal-confirm'),
    modalConfirmTitle: document.getElementById('modal-confirm-title'),
    modalConfirmMessage: document.getElementById('modal-confirm-message'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
    btnConfirmOk: document.getElementById('btn-confirm-ok')
  };

  /* ---- Local Single-Device State (No custom rule saving when logged out!) ---- */

  function createFreshState() {
    return {
      version: 2,
      activeRuleSource: 'default', // 'default' | 'plaza' | 'mine'
      activeRuleSetId: null,
      activeRuleSetName: '默认经典规则',
      activeRules: Rules.cloneDefaultRules(),
      deck: Rules.createDeck(),
      drawHistory: [],
      tokens: [],
      exclusiveOverrides: {},
      cupOverrides: {},
      players: [],
      currentPlayerIndex: 0,
      soundMuted: false
    };
  }

  function loadState() {
    var fallback = createFreshState();
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;

      var validSuitMap = Rules.SUITS.reduce(function (acc, s) {
        acc[s.id] = s;
        return acc;
      }, {});
      var validRankMap = Rules.RANKS.reduce(function (acc, r) {
        acc[r] = true;
        return acc;
      }, {});

      function isValidCard(c) {
        return c && typeof c === 'object' && typeof c.id === 'string' && validSuitMap[c.suit] && validRankMap[c.rank];
      }

      var deck = Array.isArray(parsed.deck) ? parsed.deck.filter(isValidCard) : Rules.createDeck();
      var drawHistory = Array.isArray(parsed.drawHistory)
        ? parsed.drawHistory.filter(function (entry) {
            return entry && typeof entry.id === 'string' && isValidCard(entry.card);
          })
        : [];
      if (deck.length + drawHistory.length !== 52) {
        deck = Rules.createDeck();
        drawHistory = [];
      }

      var tokens = Array.isArray(parsed.tokens)
        ? parsed.tokens.filter(function (t) {
            return t && typeof t.id === 'string' && typeof t.drawId === 'string' && validRankMap[t.rank];
          })
        : [];

      var players = Array.isArray(parsed.players)
        ? parsed.players
            .filter(function (p) {
              return p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim();
            })
            .slice(0, 24)
        : [];

      var currentPlayerIndex =
        typeof parsed.currentPlayerIndex === 'number' && players.length > 0
          ? Math.max(0, Math.min(players.length - 1, Math.floor(parsed.currentPlayerIndex)))
          : 0;

      // Never persist unauthenticated custom rules in localStorage: always start with default
      // (a Plaza ruleset ID is re-fetched cleanly from the server if present)
      return {
        version: 2,
        activeRuleSource: parsed.activeRuleSource === 'plaza' && parsed.activeRuleSetId ? 'plaza' : 'default',
        activeRuleSetId: parsed.activeRuleSource === 'plaza' ? parsed.activeRuleSetId || null : null,
        activeRuleSetName: parsed.activeRuleSource === 'plaza' ? parsed.activeRuleSetName || '广场规则' : '默认经典规则',
        activeRules: Rules.cloneDefaultRules(),
        deck: deck,
        drawHistory: drawHistory,
        tokens: tokens,
        exclusiveOverrides:
          parsed.exclusiveOverrides && typeof parsed.exclusiveOverrides === 'object' ? parsed.exclusiveOverrides : {},
        cupOverrides: parsed.cupOverrides && typeof parsed.cupOverrides === 'object' ? parsed.cupOverrides : {},
        players: players,
        currentPlayerIndex: currentPlayerIndex,
        soundMuted: Boolean(parsed.soundMuted)
      };
    } catch (_) {
      return fallback;
    }
  }

  var state = loadState();
  Sound.setMuted(state.soundMuted);

  function saveState() {
    try {
      var persisted = {
        version: 2,
        activeRuleSource: state.activeRuleSource === 'plaza' ? 'plaza' : 'default',
        activeRuleSetId: state.activeRuleSource === 'plaza' ? state.activeRuleSetId : null,
        activeRuleSetName: state.activeRuleSource === 'plaza' ? state.activeRuleSetName : '默认经典规则',
        deck: state.deck,
        drawHistory: state.drawHistory,
        tokens: state.tokens,
        exclusiveOverrides: state.exclusiveOverrides,
        cupOverrides: state.cupOverrides,
        players: state.players,
        currentPlayerIndex: state.currentPlayerIndex,
        soundMuted: state.soundMuted
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch (_) {
      // Ignore storage errors
    }
  }

  /* ---- Active Game View Helpers (Single-Device vs Live Room) ---- */

  function isInRoom() {
    return Boolean(roomSession && roomState);
  }

  function isRoomHost() {
    return isInRoom() && roomState.hostId === roomSession.memberId;
  }

  function getGame() {
    if (isInRoom()) {
      return {
        rules: roomState.rules,
        deckCount: roomState.deckCount,
        drawHistory: roomState.drawHistory,
        tokens: roomState.tokens,
        exclusiveOverrides: roomState.exclusiveOverrides || {},
        cupOverrides: roomState.cupOverrides || {},
        players: roomState.players || [],
        currentPlayerIndex: roomState.currentPlayerIndex || 0
      };
    }
    return {
      rules: state.activeRules,
      deckCount: state.deck.length,
      drawHistory: state.drawHistory,
      tokens: state.tokens,
      exclusiveOverrides: state.exclusiveOverrides,
      cupOverrides: state.cupOverrides,
      players: state.players,
      currentPlayerIndex: state.currentPlayerIndex
    };
  }

  function clearEl(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function createEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === 'string') node.textContent = text;
    return node;
  }

  function showToast(message) {
    if (toastTimer) window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    toastTimer = window.setTimeout(function () {
      els.toast.hidden = true;
    }, 2400);
  }

  function makeId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function clearPendingAnimations() {
    for (var i = 0; i < animTimers.length; i++) window.clearTimeout(animTimers[i]);
    animTimers = [];
  }

  function getCardLabel(card) {
    return card.symbol + card.rank;
  }

  function getDefaultHolderLabel(entry) {
    return entry.drawerName || '第 ' + entry.seq + ' 抽';
  }

  function getExclusiveEntries(rank) {
    return getGame().drawHistory.filter(function (entry) {
      return entry.card.rank === rank;
    });
  }

  function getExclusiveHolder(entry) {
    var map = getGame().exclusiveOverrides;
    if (Object.prototype.hasOwnProperty.call(map, entry.id)) {
      return map[entry.id];
    }
    return getDefaultHolderLabel(entry);
  }

  function getTokensForRank(rank) {
    var active = [];
    var redeemed = [];
    var tokens = getGame().tokens;
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (token.rank !== rank) continue;
      if (token.redeemed) redeemed.push(token);
      else active.push(token);
    }
    return { active: active, redeemed: redeemed };
  }

  function getCupEntries(rank) {
    return getGame()
      .drawHistory.filter(function (entry) {
        return entry.card.rank === rank;
      })
      .slice(0, 4);
  }

  function getCupEntryActor(entry) {
    var map = getGame().cupOverrides;
    if (Object.prototype.hasOwnProperty.call(map, entry.id)) {
      return map[entry.id];
    }
    return getDefaultHolderLabel(entry);
  }

  function getCupStepForEntry(entry) {
    var rank = entry.card.rank;
    var history = getGame().drawHistory;
    var count = 0;
    for (var i = 0; i < history.length; i++) {
      if (history[i].card.rank === rank) count += 1;
      if (history[i].id === entry.id) return count;
    }
    return count;
  }

  function getThemeClass(rule) {
    return (rule && rule.theme) || 'default';
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(function () {
          showToast(successMsg || '已复制链接');
        })
        .catch(function () {
          showToast('请手动复制：' + text);
        });
      return;
    }
    showToast('请手动复制：' + text);
  }

  /* ---- Rendering ---- */

  function renderAuthUI() {
    if (currentUser) {
      var displayName = (currentUser.displayName || '牌友').trim();
      var initial = displayName.slice(0, 1).toUpperCase();
      els.authBtnLabel.textContent = initial;
      els.btnAuth.classList.add('is-signedin');
      els.btnAuth.title = displayName + '（点击管理账号）';
      els.lobbyAuthLabel.textContent = initial;
      els.btnLobbyAuth.classList.add('is-signedin');
      els.btnLobbyAuth.title = displayName + '（点击管理账号）';
      els.accountSignedout.hidden = true;
      els.accountSignedin.hidden = false;
      els.accountAvatar.textContent = initial;
      els.accountName.textContent = displayName;
      els.accountEmail.textContent = currentUser.email || '';
      els.mineSignedoutView.hidden = true;
      els.mineSignedinView.hidden = false;
      if (!els.roomHostNick.value && displayName) {
        els.roomHostNick.value = displayName.slice(0, 12);
      }
      if (!els.roomJoinNick.value && displayName) {
        els.roomJoinNick.value = displayName.slice(0, 12);
      }
      if (window.TipsyAvalon && window.TipsyAvalon.prefillNick) {
        window.TipsyAvalon.prefillNick(displayName);
      }
    } else {
      els.authBtnLabel.textContent = '登录';
      els.btnAuth.classList.remove('is-signedin');
      els.btnAuth.title = '使用 Google 账号登录';
      els.lobbyAuthLabel.textContent = '登录';
      els.btnLobbyAuth.classList.remove('is-signedin');
      els.btnLobbyAuth.title = '使用 Google 账号登录';
      els.accountSignedout.hidden = false;
      els.accountSignedin.hidden = true;
      els.mineSignedoutView.hidden = false;
      els.mineSignedinView.hidden = true;
    }
  }

  function renderContextBar() {
    clearEl(els.contextInfo);
    clearEl(els.contextActions);

    if (isInRoom()) {
      els.lobbyRoomResume.hidden = false;
      els.lobbyRoomResume.dataset.resumeGame = 'tipsy-cards';
      els.lobbyRoomResumeText.textContent =
        '正在小姐牌房间 ' + roomState.code + '（' + roomState.players.length + ' 人在线）';
      els.btnOpenRoom.classList.add('is-live');
      els.roomBtnLabel.textContent = '房 ' + roomState.code;
      els.contextBar.hidden = false;
      els.contextBar.classList.add('is-room');
      var modeLabel = roomState.turnMode === 'turn' ? '轮流抽' : '自由抽';
      els.contextInfo.textContent =
        '🟢 房间 ' + roomState.code + ' · ' + roomState.players.length + ' 人 · ' + modeLabel + ' · ' + roomState.ruleSetName;

      var inviteBtn = createEl('button', 'context-link-btn', '二维码');
      inviteBtn.type = 'button';
      inviteBtn.addEventListener('click', openRoomModal);

      var leaveBtn = createEl('button', 'context-link-btn', '退房');
      leaveBtn.type = 'button';
      leaveBtn.addEventListener('click', confirmLeaveRoom);

      els.contextActions.appendChild(inviteBtn);
      els.contextActions.appendChild(leaveBtn);
      return;
    }

    var avalonSum = window.TipsyAvalon && window.TipsyAvalon.getSummary ? window.TipsyAvalon.getSummary() : null;
    var ucSum = window.TipsyUndercover && window.TipsyUndercover.getSummary ? window.TipsyUndercover.getSummary() : null;
    if (avalonSum) {
      els.lobbyRoomResume.hidden = false;
      els.lobbyRoomResume.dataset.resumeGame = 'avalon';
      els.lobbyRoomResumeText.textContent =
        '正在阿瓦隆房间 ' + avalonSum.code + '（' + avalonSum.count + ' 人在房）';
    } else if (ucSum) {
      els.lobbyRoomResume.hidden = false;
      els.lobbyRoomResume.dataset.resumeGame = 'undercover';
      els.lobbyRoomResumeText.textContent =
        '正在谁是卧底房间 ' + ucSum.code + '（' + ucSum.count + ' 人在房）';
    } else {
      els.lobbyRoomResume.hidden = true;
    }
    els.btnOpenRoom.classList.remove('is-live');
    els.roomBtnLabel.textContent = '联机';
    els.contextBar.classList.remove('is-room');

    if (state.activeRuleSource !== 'default') {
      els.contextBar.hidden = false;
      var prefix = state.activeRuleSource === 'plaza' ? '广场规则：' : '云端规则：';
      els.contextInfo.textContent = prefix + state.activeRuleSetName;
      var switchBtn = createEl('button', 'context-link-btn', '切换');
      switchBtn.type = 'button';
      switchBtn.addEventListener('click', function () {
        openRulesModal('plaza');
      });
      var resetBtn = createEl('button', 'context-link-btn', '用默认');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        applyRuleSetToGame('default', null, '默认经典规则', Rules.cloneDefaultRules());
      });
      els.contextActions.appendChild(switchBtn);
      els.contextActions.appendChild(resetBtn);
    } else {
      els.contextBar.hidden = true;
    }
  }

  function renderSoundButton() {
    els.soundIcon.textContent = state.soundMuted ? '🔇' : '🔊';
    els.btnToggleSound.setAttribute('aria-pressed', state.soundMuted ? 'true' : 'false');
    els.btnToggleSound.title = state.soundMuted ? '已静音（点击开启）' : '音效已开启（点击静音）';
  }

  function renderStatusBar() {
    clearEl(els.statusBar);
    var g = getGame();
    var trackedRanks = Rules.RANKS.filter(function (rank) {
      return g.rules[rank] && g.rules[rank].tracking !== 'none';
    });

    if (trackedRanks.length === 0) {
      els.statusBar.classList.add('is-empty');
      return;
    }
    els.statusBar.classList.remove('is-empty');

    for (var i = 0; i < trackedRanks.length; i++) {
      var rank = trackedRanks[i];
      var rule = g.rules[rank];
      var btn = createEl('button', 'status-cell');
      btn.type = 'button';
      btn.dataset.rank = rank;
      btn.dataset.theme = getThemeClass(rule);
      if (rank === lastPulseRank) btn.classList.add('just-updated');

      var top = createEl('div', 'status-cell-top');
      var nameWrap = createEl('span', 'status-name-wrap');
      nameWrap.appendChild(createEl('span', 'status-emoji', rule.icon));
      nameWrap.appendChild(createEl('span', 'status-name', rule.title));
      top.appendChild(nameWrap);
      top.appendChild(createEl('span', 'status-rank-tag', rank));
      btn.appendChild(top);

      if (rule.tracking === 'exclusive') {
        var entries = getExclusiveEntries(rank);
        var holder = entries.length > 0 ? getExclusiveHolder(entries[entries.length - 1]) : null;
        if (holder) {
          btn.classList.add('is-active');
          btn.appendChild(createEl('span', 'status-value', holder));
        } else {
          btn.appendChild(createEl('span', 'status-value is-muted', '未触发'));
        }
      } else if (rule.tracking === 'consumable') {
        var grouped = getTokensForRank(rank);
        if (grouped.active.length > 0) {
          btn.classList.add('is-active');
          btn.appendChild(createEl('span', 'status-value', '存 ' + grouped.active.length + ' 张'));
        } else {
          btn.appendChild(
            createEl('span', 'status-value is-muted', grouped.redeemed.length > 0 ? '已核销完' : '暂无')
          );
        }
      } else if (rule.tracking === 'cup') {
        var cupEntries = getCupEntries(rank);
        if (cupEntries.length > 0) btn.classList.add('is-active');
        var row = createEl('div', 'cup-indicators');
        var cup1 = createEl('span', 'cup-chip', cupEntries.length === 0 ? '1杯空' : cupEntries.length === 1 ? '1杯满' : '1杯干');
        if (cupEntries.length === 1) cup1.classList.add('is-filled');
        if (cupEntries.length >= 2) cup1.classList.add('is-drunk');
        var cup2 = createEl('span', 'cup-chip', cupEntries.length < 3 ? '2杯空' : cupEntries.length === 3 ? '2杯满' : '2杯干');
        if (cupEntries.length === 3) cup2.classList.add('is-filled');
        if (cupEntries.length >= 4) cup2.classList.add('is-drunk');
        row.appendChild(cup1);
        row.appendChild(cup2);
        btn.appendChild(row);
      }

      btn.addEventListener(
        'click',
        (function (r) {
          return function () {
            openStatusModal(r);
          };
        })(rank)
      );
      els.statusBar.appendChild(btn);
    }

    lastPulseRank = null;
  }

  function renderDeckMeta() {
    var g = getGame();
    var remaining = g.deckCount;
    els.deckCounter.textContent = '剩余 ' + remaining + ' / 52 张';

    els.cardDeckStack.classList.remove('level-low', 'level-tiny', 'level-empty');
    if (remaining === 0) els.cardDeckStack.classList.add('level-empty');
    else if (remaining <= 6) els.cardDeckStack.classList.add('level-tiny');
    else if (remaining <= 18) els.cardDeckStack.classList.add('level-low');

    if (isInRoom()) {
      if (roomState.turnMode === 'turn' && g.players.length > 0) {
        var cur = g.players[g.currentPlayerIndex] || g.players[0];
        var isMe = cur && cur.id === roomSession.memberId;
        els.turnIndicator.textContent = isMe ? '轮到你抽牌！' : '轮到：' + cur.name;
      } else {
        els.turnIndicator.textContent = '房间自由抽牌';
      }
    } else if (g.players.length > 0) {
      els.turnIndicator.textContent = '轮到：' + g.players[g.currentPlayerIndex].name + ' 抽牌';
    } else {
      els.turnIndicator.textContent = '自由抽牌';
    }

    els.btnUndo.disabled = g.drawHistory.length === 0;
    els.btnHistoryUndo.disabled = g.drawHistory.length === 0;

    if (remaining === 0) els.btnDraw.textContent = '本局抽完 · 重新洗牌';
    else if (g.drawHistory.length === 0) els.btnDraw.textContent = '开始抽牌';
    else els.btnDraw.textContent = '抽下一张';
  }

  function populateCardFront(card) {
    var g = getGame();
    var rule = g.rules[card.rank] || Rules.DEFAULT_RULES[card.rank];
    els.cardFront.classList.toggle('is-red', card.color === 'red');
    els.cardFront.classList.toggle('is-black', card.color !== 'red');
    els.cardRankTop.textContent = card.rank;
    els.cardSuitTop.textContent = card.symbol;
    els.cardRankBottom.textContent = card.rank;
    els.cardSuitBottom.textContent = card.symbol;
    els.cardEmblem.textContent = rule.icon;
    els.cardCenterSuit.textContent = card.symbol;
    els.cardCenterTitle.textContent = rule.title;
  }

  function renderGlowAndPanel(entry) {
    var g = getGame();
    els.stageGlow.className = 'stage-glow';
    els.actionPanel.className = 'action-panel';
    els.actionBadge.hidden = true;
    els.actionBadge.className = 'action-badge';
    els.actionCallout.hidden = true;

    if (!entry) {
      els.actionTitle.textContent = '准备开局';
      els.actionDesc.textContent = isInRoom()
        ? '同桌已连线，点牌堆或下方按钮即可全桌同步翻牌！'
        : '点击牌堆或下方按钮翻出第一张牌。免登录即可直接玩、逛规则广场或进房联机。';
      return;
    }

    var card = entry.card;
    var rule = g.rules[card.rank] || Rules.DEFAULT_RULES[card.rank];
    var theme = getThemeClass(rule);
    els.stageGlow.classList.add('theme-' + theme);

    var badgeText = '';
    var titleText = rule.icon + ' ' + rule.title;
    var descText = rule.desc;
    var calloutText = '';

    if (rule.tracking === 'exclusive') {
      badgeText = '独占身份 · 下张换人';
      els.actionBadge.classList.add('tone-' + theme);
      if (theme === 'lady') els.actionPanel.classList.add('theme-lady');
      var exEntries = getExclusiveEntries(card.rank);
      var currentHolder = getExclusiveHolder(entry);
      if (exEntries.length >= 2) {
        var prevHolder = getExclusiveHolder(exEntries[exEntries.length - 2]);
        if (prevHolder && prevHolder === currentHolder && entry.drawerName) {
          calloutText = currentHolder + ' 蝉联「' + rule.title + '」';
        } else {
          calloutText = '已换人 → 当前 ' + rule.title + '：' + (currentHolder || '未命名');
        }
      } else {
        calloutText = '已记录为 ' + (currentHolder || '第 ' + entry.seq + ' 抽') + '（点击顶部状态栏可改名）';
      }
    } else if (rule.tracking === 'consumable') {
      badgeText = '已存进状态栏 · 可攒核销';
      els.actionBadge.classList.add('tone-' + theme);
      var activeCount = getTokensForRank(card.rank).active.length;
      calloutText =
        '已记入 ' +
        getDefaultHolderLabel(entry) +
        ' · 共存 ' +
        activeCount +
        ' 张（点顶部核销）';
    } else if (rule.tracking === 'cup') {
      var step = getCupStepForEntry(entry);
      var cupInfo = Rules.getCupStageInfo(step);
      badgeText = cupInfo.badge;
      titleText = rule.icon + ' ' + cupInfo.headline;
      descText = cupInfo.detail;
      if (cupInfo.action === 'drink') {
        els.actionPanel.classList.add('theme-king-drink');
        var pourIdx = cupInfo.cupNumber === 1 ? 0 : 2;
        var cupEntries = getCupEntries(card.rank);
        var pourActor = cupEntries[pourIdx] ? getCupEntryActor(cupEntries[pourIdx]) : '';
        calloutText = pourActor
          ? cupInfo.cupNumber + ' 号杯由「' + pourActor + '」倒酒 → 现在由 ' + getCupEntryActor(entry) + ' 喝掉！'
          : '喝完后牌局继续，直到 52 张全部抽完';
      } else {
        calloutText =
          '已记入 ' +
          getCupEntryActor(entry) +
          ' · 等第 ' +
          (step + 1) +
          ' 张 ' +
          card.rank +
          ' 喝掉 ' +
          cupInfo.cupNumber +
          ' 号杯';
      }
    } else if (card.rank === 'J' || card.rank === 'Q') {
      var neighbors = Rules.getNeighborTargets(g.players, entry.drawerIndexBefore);
      if (card.rank === 'J' && neighbors.left) {
        calloutText = entry.drawerName + ' 的左手边 → ' + neighbors.left.name + ' 喝';
      } else if (card.rank === 'Q' && neighbors.right) {
        calloutText = entry.drawerName + ' 的右手边 → ' + neighbors.right.name + ' 喝';
      } else if (g.players.length === 1) {
        calloutText = '至少录入 2 名玩家后可自动提示左右手目标';
      }
    } else if (entry.drawerName) {
      calloutText = '由 ' + entry.drawerName + ' 抽出（第 ' + entry.seq + ' 抽）';
    }

    if (badgeText) {
      els.actionBadge.textContent = badgeText;
      els.actionBadge.hidden = false;
    }
    els.actionTitle.textContent = titleText;
    els.actionDesc.textContent = descText;
    if (calloutText) {
      els.actionCallout.textContent = calloutText;
      els.actionCallout.hidden = false;
    }
  }

  function renderPlayers() {
    var g = getGame();
    var count = g.players.length;

    if (isInRoom()) {
      els.dockTitleText.textContent = '同桌成员';
      els.dockSummary.textContent = count + ' 人在线 · 房号 ' + roomState.code;
      els.playerDrawer.hidden = true;
      playerDrawerOpen = false;
      els.btnTogglePlayers.setAttribute('aria-expanded', 'false');
      els.playerChips.hidden = count === 0;
      clearEl(els.playerChips);
      for (var i = 0; i < count; i++) {
        var member = g.players[i];
        var isCurrent = roomState.turnMode === 'turn' && i === g.currentPlayerIndex;
        var chip = createEl('div', 'player-chip' + (isCurrent ? ' is-current' : ''));
        var label = (member.id === roomState.hostId ? '👑 ' : '') + member.name;
        if (member.id === roomSession.memberId) label += '（我）';
        chip.textContent = label;
        els.playerChips.appendChild(chip);
      }
      return;
    }

    els.dockTitleText.textContent = '玩家轮转';
    if (count === 0) {
      els.dockSummary.textContent = '未录入 · 点击添加按顺时针轮抽';
      els.playerChips.hidden = true;
      els.btnClearPlayers.hidden = true;
      clearEl(els.playerChips);
      return;
    }

    var current = g.players[g.currentPlayerIndex];
    els.dockSummary.textContent = count + ' 人 · 轮到 ' + current.name;
    els.playerChips.hidden = false;
    els.btnClearPlayers.hidden = false;
    clearEl(els.playerChips);

    for (var j = 0; j < count; j++) {
      var player = g.players[j];
      var pChip = createEl('div', 'player-chip' + (j === g.currentPlayerIndex ? ' is-current' : ''));
      var labelSpan = createEl('span', '', player.name);
      labelSpan.setAttribute('role', 'button');
      labelSpan.tabIndex = 0;
      labelSpan.addEventListener(
        'click',
        (function (idx) {
          return function () {
            state.currentPlayerIndex = idx;
            saveState();
            renderDeckMeta();
            renderPlayers();
          };
        })(j)
      );

      var removeBtn = createEl('button', 'player-chip-remove', '×');
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', '移除玩家 ' + player.name);
      removeBtn.addEventListener(
        'click',
        (function (idx) {
          return function (ev) {
            ev.stopPropagation();
            removePlayer(idx);
          };
        })(j)
      );

      pChip.appendChild(labelSpan);
      pChip.appendChild(removeBtn);
      els.playerChips.appendChild(pChip);
    }
  }

  function renderAll(syncCardImmediate) {
    renderAuthUI();
    renderContextBar();
    renderSoundButton();
    renderStatusBar();
    renderDeckMeta();
    renderPlayers();

    var history = getGame().drawHistory;
    var latest = history.length > 0 ? history[history.length - 1] : null;
    if (syncCardImmediate) {
      if (latest) {
        populateCardFront(latest.card);
        els.cardFlipper.classList.add('is-revealed');
      } else {
        els.cardFlipper.classList.remove('is-revealed');
      }
      renderGlowAndPanel(latest);
    }
  }

  function playRevealAnimation(entry, rule, cupStep) {
    var wasRevealed = els.cardFlipper.classList.contains('is-revealed');
    if (rule.tracking !== 'none') lastPulseRank = entry.card.rank;

    isAnimating = true;
    clearPendingAnimations();
    Sound.playFlip();

    function finishReveal() {
      renderStatusBar();
      renderDeckMeta();
      renderPlayers();
      renderGlowAndPanel(entry);

      if (rule.tracking === 'exclusive') Sound.playExclusive();
      else if (rule.tracking === 'consumable') Sound.playConsumable();
      else if (rule.tracking === 'cup') {
        if (cupStep === 2 || cupStep === 4) {
          Sound.playCupDrink();
          launchConfetti();
        } else {
          Sound.playCupPour();
        }
      }

      animTimers.push(
        window.setTimeout(function () {
          isAnimating = false;
        }, 280)
      );
    }

    if (wasRevealed) {
      els.cardFlipper.classList.add('is-closing');
      els.cardFlipper.classList.remove('is-revealed');
      animTimers.push(
        window.setTimeout(function () {
          populateCardFront(entry.card);
          els.cardFlipper.classList.remove('is-closing');
          void els.cardFlipper.offsetWidth;
          els.cardFlipper.classList.add('is-revealed');
          finishReveal();
        }, 190)
      );
    } else {
      populateCardFront(entry.card);
      void els.cardFlipper.offsetWidth;
      els.cardFlipper.classList.add('is-revealed');
      finishReveal();
    }
  }

  /* ---- Core Game Actions (Single-Device or Live Room) ---- */

  function drawNextCard() {
    if (isAnimating) return;

    if (isInRoom()) {
      if (roomState.deckCount === 0) {
        sendRoomAction('reshuffle', {});
        return;
      }
      sendRoomAction('draw', {});
      return;
    }

    if (state.deck.length === 0) {
      reshuffleDeck(true);
      return;
    }

    var card = state.deck.pop();
    var rule = state.activeRules[card.rank] || Rules.DEFAULT_RULES[card.rank];
    var seq = state.drawHistory.length + 1;
    var drawerIndexBefore = state.players.length > 0 ? state.currentPlayerIndex : -1;
    var drawerName = drawerIndexBefore >= 0 ? state.players[drawerIndexBefore].name : '';

    var entry = {
      id: makeId('draw'),
      seq: seq,
      card: card,
      drawerName: drawerName,
      drawerIndexBefore: drawerIndexBefore,
      timestamp: Date.now()
    };
    state.drawHistory.push(entry);

    if (rule.tracking === 'consumable') {
      state.tokens.push({
        id: makeId('tok'),
        drawId: entry.id,
        rank: card.rank,
        cardLabel: getCardLabel(card),
        cardColor: card.color,
        seq: seq,
        holder: getDefaultHolderLabel(entry),
        redeemed: false,
        redeemedAt: null
      });
    }

    if (state.players.length > 0) {
      state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
    }

    var cupStep = rule.tracking === 'cup' ? getCupStepForEntry(entry) : 0;
    saveState();
    playRevealAnimation(entry, rule, cupStep);
  }

  function undoLastDraw() {
    if (isAnimating) return;
    if (isInRoom()) {
      sendRoomAction('undo', {});
      return;
    }
    if (state.drawHistory.length === 0) return;

    clearPendingAnimations();
    var last = state.drawHistory.pop();
    state.deck.push(last.card);
    state.tokens = state.tokens.filter(function (t) {
      return t.drawId !== last.id;
    });
    delete state.exclusiveOverrides[last.id];
    delete state.cupOverrides[last.id];

    if (state.players.length > 0 && last.drawerIndexBefore >= 0) {
      state.currentPlayerIndex = Math.max(0, Math.min(state.players.length - 1, last.drawerIndexBefore));
    } else if (state.players.length === 0) {
      state.currentPlayerIndex = 0;
    }

    Sound.playUndo();
    saveState();
    renderAll(true);
    if (!els.modalHistory.hidden) renderHistoryModal();
    showToast('已撤销 ' + getCardLabel(last.card));
  }

  function reshuffleDeck(skipConfirm) {
    if (isAnimating) return;
    var historyLen = getGame().drawHistory.length;

    function execute() {
      if (isInRoom()) {
        sendRoomAction('reshuffle', {});
        return;
      }
      clearPendingAnimations();
      state.deck = Rules.createDeck();
      state.drawHistory = [];
      state.tokens = [];
      state.exclusiveOverrides = {};
      state.cupOverrides = {};
      state.currentPlayerIndex = 0;
      saveState();

      Sound.playShuffle();
      els.cardFlipper.classList.remove('is-revealed');
      els.cardStage.classList.remove('is-shuffling');
      void els.cardStage.offsetWidth;
      els.cardStage.classList.add('is-shuffling');
      renderAll(true);
      showToast('已重新洗牌，52 张就绪');
    }

    if (!skipConfirm && historyLen > 0) {
      openConfirm(
        '重新洗牌',
        '当前已抽 ' + historyLen + ' 张，重洗会清空本局场上身份、存牌和公杯记录。确定重洗吗？',
        '确定重洗',
        execute
      );
      return;
    }
    execute();
  }

  function applyRuleSetToGame(source, id, name, rulesMap) {
    var normalized = Rules.normalizeRules(rulesMap);
    if (isInRoom()) {
      if (!isRoomHost()) {
        showToast('仅房主可切换当前房间规则');
        return;
      }
      sendRoomAction('applyRules', { ruleSetId: id, ruleSetName: name, rules: normalized });
      closeModal(els.modalRules);
      closeModal(els.modalPreview);
      return;
    }

    state.activeRuleSource = source;
    state.activeRuleSetId = id || null;
    state.activeRuleSetName = name || '默认经典规则';
    state.activeRules = normalized;
    saveState();
    renderAll(true);
    showToast('已套用规则：' + state.activeRuleSetName);
    closeModal(els.modalRules);
    closeModal(els.modalPreview);
  }

  /* ---- Players (Single-Device) ---- */

  function addPlayer(name) {
    var trimmed = name.trim().slice(0, 12);
    if (!trimmed) return;
    if (state.players.length >= 24) {
      showToast('最多支持 24 位玩家');
      return;
    }
    state.players.push({ id: makeId('p'), name: trimmed });
    if (state.players.length === 1) state.currentPlayerIndex = 0;
    saveState();
    renderDeckMeta();
    renderPlayers();
    els.playerInput.value = '';
    showToast('已添加玩家：' + trimmed);
  }

  function removePlayer(idx) {
    var removed = state.players.splice(idx, 1)[0];
    if (state.players.length === 0) state.currentPlayerIndex = 0;
    else if (state.currentPlayerIndex >= state.players.length) state.currentPlayerIndex = 0;
    saveState();
    renderDeckMeta();
    renderPlayers();
    if (removed) showToast('已移除：' + removed.name);
  }

  /* ---- Firebase Auth & Cloud Rules ---- */

  function showAuthFallback(linkEl, standaloneUrl) {
    if (!linkEl) return;
    linkEl.href = standaloneUrl || window.location.href;
    linkEl.hidden = false;
  }

  function hideAllAuthFallbacks() {
    els.editorSigninFallback.hidden = true;
    els.mineSigninFallback.hidden = true;
    els.accountSigninFallback.hidden = true;
  }

  async function handleGoogleSignIn(fallbackLinkEl) {
    if (!FB) {
      showToast('登录服务尚未就绪');
      return null;
    }
    var res = await FB.signInWithGoogle();
    if (res && res.ok) {
      hideAllAuthFallbacks();
      showToast('欢迎回来，' + (res.user.displayName || '牌友'));
      return res.user;
    }
    if (res && res.redirecting) return null;
    if (res && res.needsStandaloneTab) {
      showAuthFallback(fallbackLinkEl, res.standaloneUrl);
      showToast('当前环境拦截了登录弹窗，请点「在新窗口打开以登录」');
    } else if (res && res.errorCode) {
      showToast('登录未完成：' + res.errorCode);
    }
    return null;
  }

  function stopCloudListeners() {
    if (typeof unsubMyRules === 'function') {
      unsubMyRules();
      unsubMyRules = null;
    }
    if (typeof unsubPlazaRules === 'function') {
      unsubPlazaRules();
      unsubPlazaRules = null;
    }
  }

  async function fetchPublicPlazaViaApi() {
    plazaLoading = true;
    plazaError = '';
    if (!els.modalRules.hidden && currentRulesTab === 'plaza') renderPlazaTab();
    try {
      var res = await fetch('/api/plaza', { cache: 'no-store' });
      var data = await res.json();
      if (data && data.ok && Array.isArray(data.items)) {
        plazaRuleSets = data.items;
        plazaError = '';
      } else {
        plazaRuleSets = [];
        plazaError = (data && data.error) || '规则广场暂无内容';
      }
    } catch (_) {
      plazaRuleSets = [];
      plazaError = '网络波动，暂无法拉取规则广场';
    } finally {
      plazaLoading = false;
      if (!els.modalRules.hidden && currentRulesTab === 'plaza') renderPlazaTab();
    }
  }

  function initFirebaseListeners() {
    if (!FB) {
      fetchPublicPlazaViaApi();
      return;
    }
    FB.onAuthChange(function (user) {
      currentUser = user || null;
      stopCloudListeners();
      renderAuthUI();

      if (currentUser) {
        hideAllAuthFallbacks();
        unsubMyRules = FB.subscribeMyRuleSets(
          currentUser.uid,
          function (items) {
            myRuleSets = items;
            if (!els.modalRules.hidden && currentRulesTab === 'mine') renderMineTab();
          },
          function () {
            showToast('读取云端规则失败，请稍后重试');
          }
        );
        unsubPlazaRules = FB.subscribePlazaRuleSets(
          function (items) {
            plazaRuleSets = items;
            plazaError = '';
            if (!els.modalRules.hidden && currentRulesTab === 'plaza') renderPlazaTab();
          },
          function () {
            fetchPublicPlazaViaApi();
          }
        );
      } else {
        myRuleSets = [];
        editorTargetId = null;
        if (state.activeRuleSource === 'mine') {
          state.activeRuleSource = 'default';
          state.activeRuleSetId = null;
          state.activeRuleSetName = '默认经典规则';
          state.activeRules = Rules.cloneDefaultRules();
          editorDraftRules = Rules.cloneDefaultRules();
          saveState();
        }
        fetchPublicPlazaViaApi();
      }

      renderAll(true);
      if (!els.modalRules.hidden) renderRulesModal();
    });
  }

  /* ---- Multiplayer Room Networking ---- */

  function saveRoomSession() {
    try {
      if (roomSession) window.localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(roomSession));
      else window.localStorage.removeItem(ROOM_SESSION_KEY);
    } catch (_) {
      // ignore
    }
  }

  function disconnectRoomStream() {
    if (roomEventSource) {
      roomEventSource.close();
      roomEventSource = null;
    }
  }

  function connectRoomStream(code) {
    disconnectRoomStream();
    var es = new EventSource('/api/rooms/' + code + '/stream');
    roomEventSource = es;

    es.addEventListener('state', function (ev) {
      var nextRoom;
      try {
        nextRoom = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      var prevSeq = lastRoomSeq;
      var isInitial = prevSeq === 0;
      roomState = nextRoom;
      lastRoomSeq = nextRoom.eventSeq || 0;

      if (!isInitial && nextRoom.lastEvent && nextRoom.lastEvent.seq > prevSeq) {
        var evt = nextRoom.lastEvent;
        if (evt.type === 'draw' && nextRoom.drawHistory.length > 0) {
          var latestEntry = nextRoom.drawHistory[nextRoom.drawHistory.length - 1];
          var latestRule = nextRoom.rules[latestEntry.card.rank] || Rules.DEFAULT_RULES[latestEntry.card.rank];
          playRevealAnimation(latestEntry, latestRule, evt.cupStep || 0);
        } else if (evt.type === 'reshuffle') {
          Sound.playShuffle();
          els.cardFlipper.classList.remove('is-revealed');
          els.cardStage.classList.remove('is-shuffling');
          void els.cardStage.offsetWidth;
          els.cardStage.classList.add('is-shuffling');
          renderAll(true);
          showToast((evt.actorName || '房主') + ' 重新洗牌了');
        } else if (evt.type === 'undo') {
          Sound.playUndo();
          renderAll(true);
          showToast((evt.actorName || '成员') + ' 撤销了 ' + (evt.cardLabel || '上一张'));
        } else if (evt.type === 'redeem') {
          Sound.playRedeem();
          renderAll(true);
        } else if (evt.type === 'join') {
          renderAll(true);
          showToast(evt.actorName + ' 加入了房间');
        } else if (evt.type === 'applyRules') {
          renderAll(true);
          showToast('已切换规则：' + (evt.ruleSetName || ''));
        } else {
          renderAll(true);
        }
      } else {
        renderAll(true);
      }

      if (!els.modalRoom.hidden) renderRoomModal();
      if (!els.modalStatus.hidden && activeStatusRank) renderStatusModal(activeStatusRank);
      if (!els.modalHistory.hidden) renderHistoryModal();
    });

    es.onerror = function () {
      // Browser auto-reconnects SSE; verify room still exists quietly if dropped
      if (roomSession) {
        fetch('/api/rooms/' + roomSession.code)
          .then(function (r) {
            if (r.status === 404) {
              leaveRoomLocal('房间已解散或过期');
            }
          })
          .catch(function () {});
      }
    };
  }

  async function sendRoomAction(type, payload) {
    if (!roomSession) return;
    try {
      var res = await fetch('/api/rooms/' + roomSession.code + '/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: roomSession.memberId, type: type, payload: payload || {} })
      });
      var data = await res.json();
      if (!data.ok) {
        showToast(data.error || '操作失败');
        if (res.status === 403 && data.error && data.error.indexOf('不在该房间') >= 0) {
          leaveRoomLocal('已离开房间');
        }
      }
    } catch (_) {
      showToast('网络波动，请重试');
    }
  }

  function leaveRoomLocal(toastMsg) {
    disconnectRoomStream();
    roomSession = null;
    roomState = null;
    lastRoomSeq = 0;
    saveRoomSession();
    renderAll(true);
    if (!els.modalRoom.hidden) renderRoomModal();
    if (toastMsg) showToast(toastMsg);
  }

  function confirmLeaveRoom() {
    openConfirm('退出联机房间', '退出后你将返回单机桌面，不会影响房间内其他好友继续游玩。', '退出房间', function () {
      if (roomSession) {
        fetch('/api/rooms/' + roomSession.code + '/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: roomSession.memberId, type: 'leave' })
        }).catch(function () {});
      }
      leaveRoomLocal('已退出房间');
    });
  }

  async function createRoomSubmit(ev) {
    ev.preventDefault();
    var hostName = els.roomHostNick.value.trim().slice(0, 12);
    if (!hostName) return;
    try {
      var res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostName,
          turnMode: createTurnMode,
          ruleSetId: state.activeRuleSetId,
          ruleSetName: state.activeRuleSetName,
          rules: state.activeRules
        })
      });
      var data = await res.json();
      if (!data.ok) {
        showToast(data.error || '建房失败');
        return;
      }
      roomSession = { code: data.code, memberId: data.memberId, nickname: hostName };
      roomState = data.room;
      lastRoomSeq = data.room.eventSeq || 0;
      saveRoomSession();
      connectRoomStream(data.code);
      setActiveView('tipsy-cards', true);
      renderAll(true);
      renderRoomModal();
      showToast('房间 ' + data.code + ' 已创建');
    } catch (_) {
      showToast('建房失败，请检查网络');
    }
  }

  async function joinRoomSubmit(ev) {
    ev.preventDefault();
    var code = els.roomCodeInput.value.replace(/\D/g, '').slice(0, 4);
    var nickname = els.roomJoinNick.value.trim().slice(0, 12);
    if (code.length !== 4) {
      showToast('请输入 4 位数字房号');
      return;
    }
    if (!nickname) {
      showToast('请输入你的昵称');
      return;
    }
    try {
      var lookupRes = await fetch('/api/room-lookup/' + code);
      var lookupData = await lookupRes.json();
      if (lookupData.ok && lookupData.game === 'avalon') {
        closeModal(els.modalRoom);
        setActiveView('avalon', true);
        if (window.TipsyAvalon && window.TipsyAvalon.handleDeepLink) {
          window.TipsyAvalon.prefillNick(nickname);
          window.TipsyAvalon.handleDeepLink(code);
        }
        showToast('已识别为阿瓦隆房间 ' + code + '，点击「免登录进房」即可加入');
        return;
      }
      if (lookupData.ok && lookupData.game === 'undercover') {
        closeModal(els.modalRoom);
        setActiveView('undercover', true);
        if (window.TipsyUndercover && window.TipsyUndercover.handleDeepLink) {
          window.TipsyUndercover.prefillNick(nickname);
          window.TipsyUndercover.handleDeepLink(code);
        }
        showToast('已识别为谁是卧底房间 ' + code + '，点击「免登录进房」即可加入');
        return;
      }

      var res = await fetch('/api/rooms/' + code + '/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nickname })
      });
      var data = await res.json();
      if (!data.ok) {
        showToast(data.error || '进房失败');
        return;
      }
      roomSession = { code: data.code, memberId: data.memberId, nickname: nickname };
      roomState = data.room;
      lastRoomSeq = data.room.eventSeq || 0;
      saveRoomSession();
      connectRoomStream(data.code);
      setActiveView('tipsy-cards', true);
      renderAll(true);
      renderRoomModal();
      showToast('已进入房间 ' + data.code);
    } catch (_) {
      showToast('进房失败，请检查网络');
    }
  }

  async function lookupRoomPreview(code) {
    if (!/^\d{4}$/.test(code)) {
      els.roomPreviewHint.hidden = true;
      return;
    }
    try {
      var res = await fetch('/api/room-lookup/' + code);
      var data = await res.json();
      if (data.ok && data.game === 'tipsy-cards' && data.summary) {
        els.roomPreviewHint.textContent =
          '找到小姐牌房间 ' + code + ' · ' + data.summary.playerCount + ' 人在线 · 规则：' + data.summary.ruleSetName;
        els.roomPreviewHint.hidden = false;
      } else if (data.ok && data.game === 'avalon' && data.summary) {
        els.roomPreviewHint.textContent =
          '找到阿瓦隆房间 ' + code + ' · ' + data.summary.playerCount + ' / ' + data.summary.maxPlayers + ' 人（提交后自动进入阿瓦隆）';
        els.roomPreviewHint.hidden = false;
      } else if (data.ok && data.game === 'undercover' && data.summary) {
        els.roomPreviewHint.textContent =
          '找到谁是卧底房间 ' + code + ' · ' + data.summary.playerCount + ' / ' + data.summary.maxPlayers + ' 人（提交后自动进入谁是卧底）';
        els.roomPreviewHint.hidden = false;
      } else {
        els.roomPreviewHint.textContent = '暂未找到房间 ' + code;
        els.roomPreviewHint.hidden = false;
      }
    } catch (_) {
      els.roomPreviewHint.hidden = true;
    }
  }

  /* ---- Modals ---- */

  function openModal(el) {
    el.hidden = false;
  }

  function closeModal(el) {
    el.hidden = true;
    if (el === els.modalConfirm) pendingConfirmAction = null;
    if (el === els.modalStatus) activeStatusRank = null;
  }

  function openConfirm(title, message, okLabel, onConfirm) {
    els.modalConfirmTitle.textContent = title;
    els.modalConfirmMessage.textContent = message;
    els.btnConfirmOk.textContent = okLabel || '确定';
    pendingConfirmAction = onConfirm;
    openModal(els.modalConfirm);
  }

  /* Status Detail Modal */
  function openStatusModal(rank) {
    activeStatusRank = rank;
    renderStatusModal(rank);
    openModal(els.modalStatus);
  }

  function renderStatusModal(rank) {
    var g = getGame();
    var rule = g.rules[rank];
    if (!rule) return;
    els.modalStatusIcon.textContent = rule.icon;
    els.modalStatusTitle.textContent = rule.title + '（' + rank + '）';
    var trackMeta = Rules.TRACKING_MAP[rule.tracking];
    els.modalStatusSubtitle.textContent = trackMeta ? trackMeta.label : '';

    var body = els.modalStatusBody;
    clearEl(body);
    body.appendChild(createEl('p', 'detail-rule-note', rule.desc));

    if (rule.tracking === 'exclusive') {
      var entries = getExclusiveEntries(rank);
      if (entries.length === 0) {
        body.appendChild(createEl('p', 'empty-note', '本局还未抽到 ' + rank + '，抽到后这里会显示当前持有人。'));
        return;
      }
      var latest = entries[entries.length - 1];
      var holderBox = createEl('div', 'holder-box');
      holderBox.appendChild(
        createEl('p', 'detail-section-label', '当前生效持有人 · ' + getCardLabel(latest.card) + '（第 ' + latest.seq + ' 抽）')
      );
      var editRow = createEl('div', 'holder-edit-row');
      var input = createEl('input', 'holder-edit-input');
      input.type = 'text';
      input.maxLength = 12;
      input.value = getExclusiveHolder(latest) || '';
      var saveBtn = createEl('button', 'chip-action-btn', '保存');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', function () {
        var val = input.value.trim().slice(0, 12);
        if (isInRoom()) {
          sendRoomAction('setExclusiveHolder', { drawId: latest.id, holder: val });
        } else {
          state.exclusiveOverrides[latest.id] = val || null;
          saveState();
          renderStatusBar();
          renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
          renderStatusModal(rank);
        }
        showToast(val ? '已更新持有人：' + val : '已清空持有人');
      });
      var clearBtn = createEl('button', 'chip-action-btn subtle', '清空');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        if (isInRoom()) {
          sendRoomAction('setExclusiveHolder', { drawId: latest.id, holder: '' });
        } else {
          state.exclusiveOverrides[latest.id] = null;
          saveState();
          renderStatusBar();
          renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
          renderStatusModal(rank);
        }
        showToast('已清空当前持有人');
      });
      editRow.appendChild(input);
      editRow.appendChild(saveBtn);
      editRow.appendChild(clearBtn);
      holderBox.appendChild(editRow);
      body.appendChild(holderBox);
      return;
    }

    if (rule.tracking === 'consumable') {
      var grouped = getTokensForRank(rank);
      body.appendChild(createEl('p', 'detail-section-label', '可用存牌（' + grouped.active.length + ' 张）'));
      if (grouped.active.length === 0) {
        body.appendChild(createEl('p', 'empty-note', '当前没有未核销的 ' + rule.title + '。'));
      } else {
        grouped.active.forEach(function (token) {
          var card = createEl('div', 'token-item');
          var head = createEl('div', 'token-item-head');
          head.appendChild(createEl('span', 'token-card-tag' + (token.cardColor === 'red' ? ' is-red' : ''), token.cardLabel));
          head.appendChild(createEl('span', 'token-meta', '第 ' + token.seq + ' 抽'));
          card.appendChild(head);

          var row = createEl('div', 'holder-edit-row');
          var input = createEl('input', 'holder-edit-input');
          input.type = 'text';
          input.maxLength = 12;
          input.value = token.holder || '';

          var saveHolderBtn = createEl('button', 'chip-action-btn subtle', '改名');
          saveHolderBtn.type = 'button';
          saveHolderBtn.addEventListener('click', function () {
            var nextName = input.value.trim().slice(0, 12) || '第 ' + token.seq + ' 抽';
            if (isInRoom()) sendRoomAction('renameToken', { tokenId: token.id, holder: nextName });
            else {
              token.holder = nextName;
              saveState();
              renderStatusBar();
            }
            showToast('已更新为：' + nextName);
          });

          var redeemBtn = createEl('button', 'chip-action-btn danger', '使用并核销');
          redeemBtn.type = 'button';
          redeemBtn.addEventListener('click', function () {
            var nextName = input.value.trim().slice(0, 12) || token.holder;
            if (isInRoom()) {
              sendRoomAction('redeemToken', { tokenId: token.id, holder: nextName });
            } else {
              token.holder = nextName;
              token.redeemed = true;
              token.redeemedAt = Date.now();
              Sound.playRedeem();
              saveState();
              renderStatusBar();
              renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
              renderStatusModal(rank);
            }
            showToast('已核销 1 张' + rule.title);
          });

          row.appendChild(input);
          row.appendChild(saveHolderBtn);
          row.appendChild(redeemBtn);
          card.appendChild(row);
          body.appendChild(card);
        });
      }

      if (grouped.redeemed.length > 0) {
        body.appendChild(createEl('p', 'detail-section-label', '已核销（' + grouped.redeemed.length + ' 张 · 误点可恢复）'));
        grouped.redeemed.forEach(function (token) {
          var card = createEl('div', 'token-item is-redeemed');
          var head = createEl('div', 'token-item-head');
          head.appendChild(
            createEl(
              'span',
              'token-card-tag' + (token.cardColor === 'red' ? ' is-red' : ''),
              token.cardLabel + ' · ' + (token.holder || '第 ' + token.seq + ' 抽')
            )
          );
          var restoreBtn = createEl('button', 'chip-action-btn subtle', '恢复');
          restoreBtn.type = 'button';
          restoreBtn.addEventListener('click', function () {
            if (isInRoom()) sendRoomAction('restoreToken', { tokenId: token.id });
            else {
              token.redeemed = false;
              token.redeemedAt = null;
              saveState();
              renderStatusBar();
              renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
              renderStatusModal(rank);
            }
            showToast('已恢复 1 张' + rule.title);
          });
          head.appendChild(restoreBtn);
          card.appendChild(head);
          body.appendChild(card);
        });
      }
      return;
    }

    if (rule.tracking === 'cup') {
      var cupEntries = getCupEntries(rank);
      var grid = createEl('div', 'cup-grid');
      [0, 1].forEach(function (cupIdx) {
        var cupNum = cupIdx + 1;
        var pourEntry = cupEntries[cupIdx * 2] || null;
        var drinkEntry = cupEntries[cupIdx * 2 + 1] || null;

        var box = createEl('div', 'cup-step-card');
        var head = createEl('div', 'cup-card-header');
        head.appendChild(createEl('span', 'cup-card-title', cupNum + ' 号容器'));
        var pillText = drinkEntry ? '已喝完' : pourEntry ? '待开喝' : '未开始';
        var pillCls = 'cup-state-pill' + (drinkEntry ? ' is-drunk' : pourEntry ? ' is-filled' : '');
        head.appendChild(createEl('span', pillCls, pillText));
        box.appendChild(head);

        [
          { label: '第 ' + (cupIdx * 2 + 1) + ' 张 · 倒酒', entry: pourEntry },
          { label: '第 ' + (cupIdx * 2 + 2) + ' 张 · 喝掉', entry: drinkEntry }
        ].forEach(function (slot) {
          var wrap = createEl('div', '');
          wrap.appendChild(
            createEl(
              'div',
              'cup-step-label',
              slot.label + (slot.entry ? '（' + getCardLabel(slot.entry.card) + ' · 第 ' + slot.entry.seq + ' 抽）' : '')
            )
          );
          if (!slot.entry) {
            wrap.appendChild(createEl('span', 'token-meta', '尚未抽出'));
          } else {
            var editRow = createEl('div', 'holder-edit-row');
            var input = createEl('input', 'holder-edit-input');
            input.type = 'text';
            input.maxLength = 12;
            input.value = getCupEntryActor(slot.entry);
            var saveBtn = createEl('button', 'chip-action-btn subtle', '保存');
            saveBtn.type = 'button';
            saveBtn.addEventListener('click', function () {
              var actor = input.value.trim().slice(0, 12) || getDefaultHolderLabel(slot.entry);
              if (isInRoom()) {
                sendRoomAction('setCupActor', { drawId: slot.entry.id, actor: actor });
              } else {
                state.cupOverrides[slot.entry.id] = actor;
                saveState();
                renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
              }
              showToast('已更新记录');
            });
            editRow.appendChild(input);
            editRow.appendChild(saveBtn);
            wrap.appendChild(editRow);
          }
          box.appendChild(wrap);
        });
        grid.appendChild(box);
      });
      body.appendChild(grid);
      body.appendChild(createEl('p', 'token-meta', '提示：第 4 张 K 抽出后不会结束游戏，可继续抽完剩余牌。'));
    }
  }

  /* ---- Rules Hub Modal (Current / Plaza / My Rules) ---- */

  function openRulesModal(tabName) {
    if (tabName) currentRulesTab = tabName;
    if (currentUser && !editorTargetId) {
      editorDraftRules = Rules.normalizeRules(getGame().rules);
    }
    if (!currentUser) {
      editorDraftRules = Rules.normalizeRules(getGame().rules);
    }
    renderRulesModal();
    openModal(els.modalRules);
    if (currentRulesTab === 'plaza' && !currentUser && plazaRuleSets.length === 0) {
      fetchPublicPlazaViaApi();
    }
  }

  function switchRulesTab(tabName) {
    currentRulesTab = tabName;
    renderRulesModal();
    if (tabName === 'plaza' && !currentUser) {
      fetchPublicPlazaViaApi();
    }
  }

  function renderRulesModal() {
    var tabs = [
      { id: 'current', btn: els.tabBtnCurrent, panel: els.tabPanelCurrent },
      { id: 'plaza', btn: els.tabBtnPlaza, panel: els.tabPanelPlaza },
      { id: 'mine', btn: els.tabBtnMine, panel: els.tabPanelMine }
    ];
    tabs.forEach(function (t) {
      var active = t.id === currentRulesTab;
      t.btn.classList.toggle('is-active', active);
      t.btn.setAttribute('aria-selected', active ? 'true' : 'false');
      t.panel.hidden = !active;
    });

    if (currentRulesTab === 'current') renderCurrentRulesTab();
    else if (currentRulesTab === 'plaza') renderPlazaTab();
    else renderMineTab();
  }

  function renderCurrentRulesTab() {
    var canEdit = Boolean(currentUser);
    var displayRules = canEdit ? editorDraftRules : getGame().rules;

    els.editorGuestBanner.hidden = canEdit;
    els.editorMetaBox.hidden = !canEdit;
    els.editorSignedinActions.hidden = !canEdit;
    els.editorHeadText.textContent = canEdit ? '编辑此点数规则' : '只读预览（登录后可编辑保存）';
    els.btnSaveCloudUpdate.hidden = !canEdit || !editorTargetId;

    clearEl(els.rulesGrid);
    Rules.RANKS.forEach(function (rank) {
      var rule = displayRules[rank] || Rules.DEFAULT_RULES[rank];
      var tile = createEl('button', 'rule-tile' + (rank === selectedEditRank ? ' is-selected' : ''));
      tile.type = 'button';
      var top = createEl('div', 'rule-tile-top');
      top.appendChild(createEl('span', '', rank));
      top.appendChild(createEl('span', '', rule.icon));
      tile.appendChild(top);
      tile.appendChild(createEl('span', 'rule-tile-title', rule.title));
      tile.appendChild(createEl('span', 'rule-tile-track', Rules.TRACKING_MAP[rule.tracking].shortLabel));
      tile.addEventListener('click', function () {
        selectedEditRank = rank;
        renderCurrentRulesTab();
      });
      els.rulesGrid.appendChild(tile);
    });

    var currentRule = displayRules[selectedEditRank] || Rules.DEFAULT_RULES[selectedEditRank];
    els.editorRankBadge.textContent = selectedEditRank;
    els.ruleTitleInput.value = currentRule.title;
    els.ruleIconInput.value = currentRule.icon;
    els.ruleDescInput.value = currentRule.desc;

    els.ruleTitleInput.disabled = !canEdit;
    els.ruleIconInput.disabled = !canEdit;
    els.ruleDescInput.disabled = !canEdit;

    clearEl(els.ruleEmojiChips);
    EMOJI_PRESETS.forEach(function (emoji) {
      var chip = createEl('button', 'emoji-chip', emoji);
      chip.type = 'button';
      chip.disabled = !canEdit;
      chip.addEventListener('click', function () {
        els.ruleIconInput.value = emoji;
      });
      els.ruleEmojiChips.appendChild(chip);
    });

    clearEl(els.ruleTrackingOptions);
    Rules.TRACKING_TYPES.forEach(function (t) {
      var checked = currentRule.tracking === t.id;
      var label = createEl('label', 'tracking-option' + (checked ? ' is-checked' : ''));
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'rule-tracking';
      radio.value = t.id;
      radio.checked = checked;
      radio.disabled = !canEdit;
      radio.addEventListener('change', function () {
        var all = els.ruleTrackingOptions.querySelectorAll('.tracking-option');
        for (var k = 0; k < all.length; k++) all[k].classList.remove('is-checked');
        label.classList.add('is-checked');
      });

      var copy = createEl('span', 'tracking-opt-copy');
      copy.appendChild(createEl('span', 'tracking-opt-title', t.label));
      copy.appendChild(createEl('span', 'tracking-opt-desc', t.description));
      label.appendChild(radio);
      label.appendChild(copy);
      els.ruleTrackingOptions.appendChild(label);
    });
  }

  function commitCurrentRankDraft() {
    var rank = selectedEditRank;
    var existing = editorDraftRules[rank] || Rules.DEFAULT_RULES[rank];
    var checkedRadio = els.ruleTrackingOptions.querySelector('input[name="rule-tracking"]:checked');
    var nextTracking = checkedRadio ? checkedRadio.value : existing.tracking;
    editorDraftRules[rank] = {
      rank: rank,
      title: els.ruleTitleInput.value.trim().slice(0, 12) || Rules.DEFAULT_RULES[rank].title,
      icon: els.ruleIconInput.value.trim().slice(0, 4) || Rules.DEFAULT_RULES[rank].icon,
      tracking: nextTracking,
      theme: existing.theme || 'default',
      desc: els.ruleDescInput.value.trim().slice(0, 160) || Rules.DEFAULT_RULES[rank].desc
    };
  }

  function buildTrackedMiniTags(rulesMap) {
    var wrap = createEl('div', 'ruleset-tags');
    Rules.RANKS.forEach(function (rank) {
      var r = rulesMap && rulesMap[rank];
      if (!r || r.tracking === 'none') return;
      wrap.appendChild(createEl('span', 'mini-tag', rank + ' ' + r.icon + r.title));
    });
    return wrap;
  }

  function renderPlazaTab() {
    els.btnSortLikes.classList.toggle('is-active', plazaSortMode === 'likes');
    els.btnSortNew.classList.toggle('is-active', plazaSortMode === 'newest');

    clearEl(els.plazaList);
    if (plazaLoading) {
      els.plazaList.appendChild(createEl('p', 'empty-note', '正在加载规则广场...'));
      return;
    }

    var kw = plazaSearchText.trim().toLowerCase();
    var items = plazaRuleSets
      .filter(function (item) {
        if (!kw) return true;
        return (
          (item.name || '').toLowerCase().indexOf(kw) >= 0 ||
          (item.summary || '').toLowerCase().indexOf(kw) >= 0 ||
          (item.ownerName || '').toLowerCase().indexOf(kw) >= 0
        );
      })
      .slice();

    items.sort(function (a, b) {
      if (plazaSortMode === 'newest') return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      return (b.likesCount || 0) - (a.likesCount || 0) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
    });

    if (items.length === 0) {
      var msg = plazaError
        ? plazaError
        : kw
          ? '没有匹配的规则集，换个关键词试试。'
          : '规则广场暂时还是空的！登录后把你的规则勾选「发布到规则广场」就能抢占榜首 🏆';
      els.plazaList.appendChild(createEl('p', 'empty-note', msg));
      return;
    }

    items.forEach(function (item, idx) {
      var card = createEl('article', 'ruleset-card');
      var head = createEl('div', 'ruleset-card-head');
      var titleWrap = createEl('div', 'ruleset-card-title-wrap');
      if (plazaSortMode === 'likes') {
        var medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '#' + (idx + 1);
        titleWrap.appendChild(createEl('span', 'rank-medal', medal));
      }
      titleWrap.appendChild(createEl('span', 'ruleset-card-title', item.name));
      head.appendChild(titleWrap);

      var liked = Boolean(
        currentUser && Array.isArray(item.likedBy) && item.likedBy.indexOf(currentUser.uid) >= 0
      );
      var likeBtn = createEl('button', 'like-btn' + (liked ? ' is-liked' : ''), (liked ? '♥ ' : '♡ ') + (item.likesCount || 0));
      likeBtn.type = 'button';
      likeBtn.addEventListener('click', async function () {
        if (!currentUser) {
          var user = await handleGoogleSignIn(els.editorSigninFallback);
          if (!user) return;
          showToast('登录成功，请再点一次点赞');
          return;
        }
        try {
          var res = await FB.toggleLikeRuleSet(item);
          if (!res.ok) {
            showToast(res.errorMessage || '操作未完成');
          } else {
            showToast(res.liked ? '已点赞 ❤️' : '已取消点赞');
          }
        } catch (_) {
          showToast('点赞失败，请重试');
        }
      });
      head.appendChild(likeBtn);
      card.appendChild(head);

      if (item.summary) card.appendChild(createEl('p', 'ruleset-summary', item.summary));
      card.appendChild(createEl('div', 'ruleset-meta-line', '作者：' + (item.ownerName || '牌友')));
      card.appendChild(buildTrackedMiniTags(item.rules));

      var actions = createEl('div', 'ruleset-actions');
      var useBtn = createEl('button', 'chip-action-btn small', '套用开玩');
      useBtn.type = 'button';
      useBtn.addEventListener('click', function () {
        applyRuleSetToGame('plaza', item.id, item.name, item.rules);
      });

      var viewBtn = createEl('button', 'chip-action-btn subtle small', '查看 A~K');
      viewBtn.type = 'button';
      viewBtn.addEventListener('click', function () {
        openPreviewModal(item);
      });

      var shareBtn = createEl('button', 'chip-action-btn subtle small', '分享链接');
      shareBtn.type = 'button';
      shareBtn.addEventListener('click', function () {
        copyText(window.location.origin + '/?ruleset=' + encodeURIComponent(item.id), '已复制规则分享链接');
      });

      var forkBtn = createEl('button', 'chip-action-btn subtle small', '复刻');
      forkBtn.type = 'button';
      forkBtn.addEventListener('click', async function () {
        if (!currentUser) {
          await handleGoogleSignIn(els.mineSigninFallback);
          return;
        }
        editorTargetId = null;
        editorDraftRules = Rules.normalizeRules(item.rules);
        els.rulesetNameInput.value = (item.name + ' 副本').slice(0, 24);
        els.rulesetSummaryInput.value = item.summary || '';
        els.rulesetPublicToggle.checked = false;
        switchRulesTab('current');
        showToast('已复制到编辑器，修改后点「保存为云端新规则」');
      });

      actions.appendChild(useBtn);
      actions.appendChild(viewBtn);
      actions.appendChild(shareBtn);
      actions.appendChild(forkBtn);
      card.appendChild(actions);
      els.plazaList.appendChild(card);
    });
  }

  function renderMineTab() {
    if (!currentUser) return;
    els.mineCount.textContent = '共 ' + myRuleSets.length + ' 套云端规则';
    clearEl(els.mineList);

    if (myRuleSets.length === 0) {
      els.mineList.appendChild(
        createEl('p', 'empty-note', '你还没有保存过云端规则，点右上角「+ 新建规则」开始定制吧。')
      );
      return;
    }

    myRuleSets.forEach(function (item) {
      var card = createEl('article', 'ruleset-card');
      var head = createEl('div', 'ruleset-card-head');
      var titleWrap = createEl('div', 'ruleset-card-title-wrap');
      titleWrap.appendChild(createEl('span', 'ruleset-card-title', item.name));
      head.appendChild(titleWrap);
      head.appendChild(
        createEl('span', 'visibility-pill' + (item.isPublic ? ' is-public' : ''), item.isPublic ? '已发布 · ♥' + (item.likesCount || 0) : '仅自己')
      );
      card.appendChild(head);

      if (item.summary) card.appendChild(createEl('p', 'ruleset-summary', item.summary));
      card.appendChild(buildTrackedMiniTags(item.rules));

      var actions = createEl('div', 'ruleset-actions');
      var useBtn = createEl('button', 'chip-action-btn small', '套用');
      useBtn.type = 'button';
      useBtn.addEventListener('click', function () {
        applyRuleSetToGame('mine', item.id, item.name, item.rules);
      });

      var editBtn = createEl('button', 'chip-action-btn subtle small', '编辑');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () {
        editorTargetId = item.id;
        editorDraftRules = Rules.normalizeRules(item.rules);
        els.rulesetNameInput.value = item.name;
        els.rulesetSummaryInput.value = item.summary || '';
        els.rulesetPublicToggle.checked = Boolean(item.isPublic);
        switchRulesTab('current');
      });

      if (item.isPublic) {
        var shareBtn = createEl('button', 'chip-action-btn subtle small', '分享');
        shareBtn.type = 'button';
        shareBtn.addEventListener('click', function () {
          copyText(window.location.origin + '/?ruleset=' + encodeURIComponent(item.id), '已复制规则分享链接');
        });
        actions.appendChild(shareBtn);
      }

      var delBtn = createEl('button', 'chip-action-btn danger small', '删除');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        openConfirm('删除云端规则', '确定删除「' + item.name + '」吗？删除后无法恢复。', '删除', async function () {
          try {
            await FB.deleteRuleSet(item.id);
            if (editorTargetId === item.id) editorTargetId = null;
            showToast('已删除规则');
          } catch (_) {
            showToast('删除失败，请重试');
          }
        });
      });

      actions.insertBefore(editBtn, actions.firstChild);
      actions.insertBefore(useBtn, actions.firstChild);
      actions.appendChild(delBtn);
      card.appendChild(actions);
      els.mineList.appendChild(card);
    });
  }

  function openPreviewModal(item) {
    els.modalPreviewTitle.textContent = item.name;
    els.modalPreviewSubtitle.textContent = '作者：' + (item.ownerName || '牌友') + ' · ♥ ' + (item.likesCount || 0);
    var body = els.modalPreviewBody;
    clearEl(body);
    if (item.summary) body.appendChild(createEl('p', 'detail-rule-note', item.summary));

    var list = createEl('div', 'preview-rules-list');
    Rules.RANKS.forEach(function (rank) {
      var r = (item.rules && item.rules[rank]) || Rules.DEFAULT_RULES[rank];
      var row = createEl('div', 'preview-rule-row');
      row.appendChild(createEl('span', 'preview-rank', rank));
      var copy = createEl('div', 'preview-copy');
      var track = Rules.TRACKING_MAP[r.tracking] ? Rules.TRACKING_MAP[r.tracking].shortLabel : '';
      copy.appendChild(createEl('strong', '', r.icon + ' ' + r.title + (track ? '（' + track + '）' : '')));
      copy.appendChild(createEl('p', '', r.desc));
      row.appendChild(copy);
      list.appendChild(row);
    });
    body.appendChild(list);

    var useBtn = createEl('button', 'ctrl-btn primary', '套用这套规则开玩');
    useBtn.type = 'button';
    useBtn.addEventListener('click', function () {
      applyRuleSetToGame('plaza', item.id, item.name, item.rules);
    });
    body.appendChild(useBtn);
    openModal(els.modalPreview);
  }

  /* ---- Room Modal ---- */

  function openRoomModal() {
    els.roomCreateRulesetName.textContent = state.activeRuleSetName || '默认经典规则';
    renderRoomModal();
    openModal(els.modalRoom);
  }

  function switchRoomLobbyTab(tab) {
    var isJoin = tab === 'join';
    els.roomTabJoin.classList.toggle('is-active', isJoin);
    els.roomTabCreate.classList.toggle('is-active', !isJoin);
    els.roomJoinForm.hidden = !isJoin;
    els.roomCreateForm.hidden = isJoin;
  }

  function renderRoomModal() {
    if (!isInRoom()) {
      els.roomLobbyView.hidden = false;
      els.roomActiveView.hidden = true;
      return;
    }

    els.roomLobbyView.hidden = true;
    els.roomActiveView.hidden = false;
    els.roomCodeDisplay.textContent = roomState.code;
    els.roomRuleDisplay.textContent = '规则：' + roomState.ruleSetName;

    var inviteUrl = window.location.origin + '/?room=' + roomState.code;
    if (FB && typeof FB.generateQrSvg === 'function') {
      FB.generateQrSvg(inviteUrl)
        .then(function (svgString) {
          var parser = new DOMParser();
          var doc = parser.parseFromString(svgString, 'image/svg+xml');
          var svgEl = doc.documentElement;
          if (svgEl && svgEl.tagName && svgEl.tagName.toLowerCase() === 'svg') {
            clearEl(els.roomQrBox);
            els.roomQrBox.appendChild(document.importNode(svgEl, true));
          }
        })
        .catch(function () {});
    }

    var isHost = isRoomHost();
    els.roomHostControls.hidden = !isHost;
    els.btnRoomToggleFree.classList.toggle('is-active', roomState.turnMode !== 'turn');
    els.btnRoomToggleTurn.classList.toggle('is-active', roomState.turnMode === 'turn');

    els.roomMembersLabel.textContent = '同桌成员（' + roomState.players.length + ' 人）';
    clearEl(els.roomMembersList);
    roomState.players.forEach(function (member, idx) {
      var isTurn = roomState.turnMode === 'turn' && idx === roomState.currentPlayerIndex;
      var row = createEl('div', 'room-member-row' + (isTurn ? ' is-turn' : ''));
      var nameText = (member.id === roomState.hostId ? '👑 ' : '👤 ') + member.name;
      if (member.id === roomSession.memberId) nameText += '（我）';
      row.appendChild(createEl('span', '', nameText));

      if (isHost && roomState.turnMode === 'turn') {
        var setBtn = createEl('button', 'chip-action-btn subtle small', isTurn ? '当前轮到' : '设为抽牌人');
        setBtn.type = 'button';
        setBtn.disabled = isTurn;
        setBtn.addEventListener('click', function () {
          sendRoomAction('setCurrentTurn', { index: idx });
        });
        row.appendChild(setBtn);
      } else if (isTurn) {
        row.appendChild(createEl('span', 'token-meta', '轮到TA'));
      }
      els.roomMembersList.appendChild(row);
    });
  }

  /* ---- History Modal ---- */

  function openHistoryModal() {
    renderHistoryModal();
    openModal(els.modalHistory);
  }

  function renderHistoryModal() {
    var g = getGame();
    els.historyCount.textContent = '已抽 ' + g.drawHistory.length + ' 张';
    els.btnHistoryUndo.disabled = g.drawHistory.length === 0;
    clearEl(els.historyList);

    if (g.drawHistory.length === 0) {
      els.historyList.appendChild(createEl('p', 'empty-note', '还没有抽牌记录，快去翻第一张牌吧。'));
      return;
    }

    for (var i = g.drawHistory.length - 1; i >= 0; i--) {
      var entry = g.drawHistory[i];
      var rule = g.rules[entry.card.rank] || Rules.DEFAULT_RULES[entry.card.rank];
      var item = createEl('div', 'history-item');
      item.appendChild(
        createEl('span', 'history-card-pill' + (entry.card.color === 'red' ? ' is-red' : ''), getCardLabel(entry.card))
      );
      var info = createEl('div', 'history-info');
      info.appendChild(createEl('div', 'history-title-line', rule.icon + ' ' + rule.title));
      var sub = entry.drawerName ? '抽牌人：' + entry.drawerName : '自由抽牌';
      if (rule.tracking === 'cup') {
        sub += ' · ' + Rules.getCupStageInfo(getCupStepForEntry(entry)).badge;
      }
      info.appendChild(createEl('div', 'history-sub', sub));
      item.appendChild(info);
      item.appendChild(createEl('span', 'history-seq', '#' + entry.seq));
      els.historyList.appendChild(item);
    }
  }

  /* ---- Gold Confetti ---- */

  function launchConfetti() {
    var canvas = els.fxCanvas;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = (canvas.width = window.innerWidth);
    var h = (canvas.height = window.innerHeight);
    var colors = ['#f2cf8b', '#e4b86a', '#dc4a6d', '#faf5ea', '#d2944c'];
    var particles = [];
    for (var i = 0; i < 90; i++) {
      var angle = Math.random() * Math.PI * 1.15 - Math.PI * 1.075;
      var speed = 5 + Math.random() * 9;
      particles.push({
        x: w * 0.5 + (Math.random() - 0.5) * 60,
        y: h * 0.44,
        vx: Math.cos(angle) * speed * (0.7 + Math.random() * 0.6),
        vy: Math.sin(angle) * speed - 2.5,
        size: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 75 + Math.floor(Math.random() * 45)
      });
    }
    function tick() {
      ctx.clearRect(0, 0, w, h);
      var alive = false;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        p.life += 1;
        if (p.life > p.maxLife) continue;
        alive = true;
        p.vy += 0.26;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (alive) window.requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    }
    window.requestAnimationFrame(tick);
  }

  /* ---- Deep Links & Restore Room Session ---- */

  async function handleUrlParamsAndSession() {
    var params = new URLSearchParams(window.location.search);
    var sharedRuleId = params.get('ruleset');
    var roomParam = params.get('room');

    if (sharedRuleId && /^[A-Za-z0-9_-]{1,80}$/.test(sharedRuleId)) {
      try {
        var res = await fetch('/api/plaza/' + encodeURIComponent(sharedRuleId));
        var data = await res.json();
        if (data.ok && data.item) {
          state.activeRuleSource = 'plaza';
          state.activeRuleSetId = data.item.id;
          state.activeRuleSetName = data.item.name;
          state.activeRules = Rules.normalizeRules(data.item.rules);
          saveState();
          renderAll(true);
          showToast('已加载分享规则：' + data.item.name);
        }
      } catch (_) {
        // ignore
      }
    } else if (state.activeRuleSource === 'plaza' && state.activeRuleSetId) {
      try {
        var r2 = await fetch('/api/plaza/' + encodeURIComponent(state.activeRuleSetId));
        var d2 = await r2.json();
        if (d2.ok && d2.item) {
          state.activeRules = Rules.normalizeRules(d2.item.rules);
          state.activeRuleSetName = d2.item.name;
          renderAll(true);
        } else {
          state.activeRuleSource = 'default';
          state.activeRuleSetId = null;
          state.activeRuleSetName = '默认经典规则';
          state.activeRules = Rules.cloneDefaultRules();
          saveState();
          renderAll(true);
        }
      } catch (_) {
        // ignore
      }
    }

    var gameParam = params.get('game');
    if (gameParam === 'avalon' || window.location.pathname === '/avalon') {
      if (roomParam && /^\d{4}$/.test(roomParam) && window.TipsyAvalon && window.TipsyAvalon.handleDeepLink) {
        window.TipsyAvalon.handleDeepLink(roomParam);
      }
      return;
    }
    if (gameParam === 'undercover' || window.location.pathname === '/undercover') {
      if (roomParam && /^\d{4}$/.test(roomParam) && window.TipsyUndercover && window.TipsyUndercover.handleDeepLink) {
        window.TipsyUndercover.handleDeepLink(roomParam);
      }
      return;
    }

    if (roomParam && /^\d{4}$/.test(roomParam)) {
      els.roomCodeInput.value = roomParam;
      switchRoomLobbyTab('join');
      lookupRoomPreview(roomParam);
      openRoomModal();
      return;
    }

    // Reconnect saved room session silently if still alive
    try {
      var rawSess = window.localStorage.getItem(ROOM_SESSION_KEY);
      if (rawSess) {
        var sess = JSON.parse(rawSess);
        if (sess && /^\d{4}$/.test(sess.code) && sess.memberId) {
          var checkRes = await fetch('/api/rooms/' + sess.code);
          var checkData = await checkRes.json();
          if (
            checkData.ok &&
            checkData.room &&
            checkData.room.players.some(function (p) {
              return p.id === sess.memberId;
            })
          ) {
            roomSession = sess;
            roomState = checkData.room;
            lastRoomSeq = checkData.room.eventSeq || 0;
            connectRoomStream(sess.code);
            renderAll(true);
          } else {
            window.localStorage.removeItem(ROOM_SESSION_KEY);
          }
        }
      }
    } catch (_) {
      // ignore
    }
  }

  /* ---- Event Wiring ---- */

  els.cardStage.addEventListener('click', drawNextCard);
  els.btnDraw.addEventListener('click', drawNextCard);
  els.btnUndo.addEventListener('click', undoLastDraw);
  els.btnHistoryUndo.addEventListener('click', undoLastDraw);
  els.btnReshuffle.addEventListener('click', function () {
    reshuffleDeck(false);
  });

  els.btnToggleSound.addEventListener('click', function () {
    state.soundMuted = !state.soundMuted;
    Sound.setMuted(state.soundMuted);
    saveState();
    renderSoundButton();
    showToast(state.soundMuted ? '已静音' : '已开启音效');
  });

  els.btnOpenRules.addEventListener('click', function () {
    openRulesModal('current');
  });
  els.btnOpenRoom.addEventListener('click', openRoomModal);
  els.btnOpenHistory.addEventListener('click', openHistoryModal);
  els.btnAuth.addEventListener('click', function () {
    openModal(els.modalAccount);
  });

  // Auth buttons
  els.btnEditorSignin.addEventListener('click', function () {
    handleGoogleSignIn(els.editorSigninFallback);
  });
  els.btnMineSignin.addEventListener('click', function () {
    handleGoogleSignIn(els.mineSigninFallback);
  });
  els.btnAccountSignin.addEventListener('click', function () {
    handleGoogleSignIn(els.accountSigninFallback);
  });
  els.btnAccountMyRules.addEventListener('click', function () {
    closeModal(els.modalAccount);
    openRulesModal('mine');
  });
  els.btnAccountSignout.addEventListener('click', async function () {
    if (!FB) return;
    await FB.signOut();
    closeModal(els.modalAccount);
    showToast('已退出登录');
  });

  // Rules Hub Tabs
  document.querySelectorAll('[data-rules-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchRulesTab(btn.getAttribute('data-rules-tab'));
    });
  });

  // Rule Editor (signed-in only)
  els.ruleEditorForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!currentUser) {
      handleGoogleSignIn(els.editorSigninFallback);
      return;
    }
    commitCurrentRankDraft();
    renderCurrentRulesTab();
    showToast('已暂存 ' + selectedEditRank + ' 修改，请点「保存」存入云端');
  });

  function extractCloudErrorReason(err) {
    if (!err || !err.message) return '请检查网络后重试';
    try {
      var parsed = JSON.parse(err.message);
      if (parsed && typeof parsed.error === 'string' && parsed.error) {
        return parsed.error.slice(0, 60);
      }
    } catch (_) {
      // plain error string
    }
    return String(err.message).slice(0, 60);
  }

  var isSavingCloudRule = false;

  els.btnSaveCloudNew.addEventListener('click', async function () {
    if (isSavingCloudRule) return;
    if (!currentUser) {
      await handleGoogleSignIn(els.editorSigninFallback);
      return;
    }
    commitCurrentRankDraft();
    var name = els.rulesetNameInput.value.trim() || '我的规则';
    var summary = els.rulesetSummaryInput.value.trim();
    var isPublic = els.rulesetPublicToggle.checked;
    isSavingCloudRule = true;
    var origLabel = els.btnSaveCloudNew.textContent;
    els.btnSaveCloudNew.disabled = true;
    els.btnSaveCloudNew.textContent = '保存中...';
    try {
      var res = await FB.createRuleSet({ name: name, summary: summary, rules: editorDraftRules, isPublic: isPublic });
      if (res && res.ok) {
        editorTargetId = res.id;
        els.rulesetNameInput.value = name;
        state.activeRuleSource = 'mine';
        state.activeRuleSetId = res.id;
        state.activeRuleSetName = name;
        state.activeRules = Rules.normalizeRules(editorDraftRules);
        renderAll(true);
        renderCurrentRulesTab();
        showToast(isPublic ? '已保存到云端并发布到规则广场！' : '已保存到我的云端规则');
      } else if (res && res.errorMessage) {
        showToast('保存未完成：' + res.errorMessage);
      }
    } catch (err) {
      console.error('Save cloud rule failed:', err);
      showToast('保存失败：' + extractCloudErrorReason(err));
    } finally {
      isSavingCloudRule = false;
      els.btnSaveCloudNew.disabled = false;
      els.btnSaveCloudNew.textContent = origLabel;
    }
  });

  els.btnSaveCloudUpdate.addEventListener('click', async function () {
    if (isSavingCloudRule) return;
    if (!currentUser || !editorTargetId) return;
    commitCurrentRankDraft();
    var name = els.rulesetNameInput.value.trim() || '我的规则';
    var summary = els.rulesetSummaryInput.value.trim();
    var isPublic = els.rulesetPublicToggle.checked;
    isSavingCloudRule = true;
    var origLabel = els.btnSaveCloudUpdate.textContent;
    els.btnSaveCloudUpdate.disabled = true;
    els.btnSaveCloudUpdate.textContent = '更新中...';
    try {
      var res = await FB.updateRuleSet(editorTargetId, {
        name: name,
        summary: summary,
        rules: editorDraftRules,
        isPublic: isPublic
      });
      if (res && res.ok) {
        if (state.activeRuleSetId === editorTargetId) {
          state.activeRuleSetName = name;
          state.activeRules = Rules.normalizeRules(editorDraftRules);
          renderAll(true);
        }
        showToast('云端规则已更新');
      } else if (res && res.errorMessage) {
        showToast('更新未完成：' + res.errorMessage);
      }
    } catch (err) {
      console.error('Update cloud rule failed:', err);
      showToast('更新失败：' + extractCloudErrorReason(err));
    } finally {
      isSavingCloudRule = false;
      els.btnSaveCloudUpdate.disabled = false;
      els.btnSaveCloudUpdate.textContent = origLabel;
    }
  });

  els.btnResetRules.addEventListener('click', function () {
    if (!currentUser) return;
    openConfirm('重置编辑器为默认规则', '将编辑器中的 A~K 全部重置为默认内容（不会覆盖已保存的云端规则）。', '重置', function () {
      editorDraftRules = Rules.cloneDefaultRules();
      renderCurrentRulesTab();
      showToast('已重置为默认规则');
    });
  });

  els.btnNewRuleset.addEventListener('click', function () {
    editorTargetId = null;
    editorDraftRules = Rules.cloneDefaultRules();
    els.rulesetNameInput.value = '';
    els.rulesetSummaryInput.value = '';
    els.rulesetPublicToggle.checked = false;
    switchRulesTab('current');
  });

  // Plaza Controls
  els.btnSortLikes.addEventListener('click', function () {
    plazaSortMode = 'likes';
    renderPlazaTab();
  });
  els.btnSortNew.addEventListener('click', function () {
    plazaSortMode = 'newest';
    renderPlazaTab();
  });
  els.btnRefreshPlaza.addEventListener('click', function () {
    if (!currentUser) fetchPublicPlazaViaApi();
    else renderPlazaTab();
  });
  els.plazaSearchInput.addEventListener('input', function () {
    plazaSearchText = els.plazaSearchInput.value || '';
    renderPlazaTab();
  });

  // Room Controls
  document.querySelectorAll('[data-room-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchRoomLobbyTab(btn.getAttribute('data-room-tab'));
    });
  });
  els.roomCodeInput.addEventListener('input', function () {
    var clean = els.roomCodeInput.value.replace(/\D/g, '').slice(0, 4);
    els.roomCodeInput.value = clean;
    if (clean.length === 4) lookupRoomPreview(clean);
    else els.roomPreviewHint.hidden = true;
  });
  els.btnModeFree.addEventListener('click', function () {
    createTurnMode = 'free';
    els.btnModeFree.classList.add('is-active');
    els.btnModeTurn.classList.remove('is-active');
  });
  els.btnModeTurn.addEventListener('click', function () {
    createTurnMode = 'turn';
    els.btnModeTurn.classList.add('is-active');
    els.btnModeFree.classList.remove('is-active');
  });
  els.roomCreateForm.addEventListener('submit', createRoomSubmit);
  els.roomJoinForm.addEventListener('submit', joinRoomSubmit);
  els.btnCopyRoomLink.addEventListener('click', function () {
    if (!roomState) return;
    copyText(window.location.origin + '/?room=' + roomState.code, '已复制房间邀请链接');
  });
  els.btnLeaveRoom.addEventListener('click', confirmLeaveRoom);
  els.btnRoomToggleFree.addEventListener('click', function () {
    sendRoomAction('setTurnMode', { turnMode: 'free' });
  });
  els.btnRoomToggleTurn.addEventListener('click', function () {
    sendRoomAction('setTurnMode', { turnMode: 'turn' });
  });

  // Local Players Dock
  els.btnTogglePlayers.addEventListener('click', function () {
    if (isInRoom()) {
      openRoomModal();
      return;
    }
    playerDrawerOpen = !playerDrawerOpen;
    els.btnTogglePlayers.setAttribute('aria-expanded', playerDrawerOpen ? 'true' : 'false');
    els.playerDrawer.hidden = !playerDrawerOpen;
    if (playerDrawerOpen) els.playerInput.focus();
  });
  els.playerForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    addPlayer(els.playerInput.value);
  });
  els.btnClearPlayers.addEventListener('click', function () {
    openConfirm('清空玩家名单', '清空后将切换为自由抽牌模式（不自动记抽牌人）。', '清空', function () {
      state.players = [];
      state.currentPlayerIndex = 0;
      saveState();
      renderDeckMeta();
      renderPlayers();
      showToast('已切换为自由抽牌');
    });
  });

  // Confirm & Close
  els.btnConfirmCancel.addEventListener('click', function () {
    closeModal(els.modalConfirm);
  });
  els.btnConfirmOk.addEventListener('click', function () {
    var fn = pendingConfirmAction;
    closeModal(els.modalConfirm);
    if (typeof fn === 'function') fn();
  });

  document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('data-close-modal'));
      if (target) closeModal(target);
    });
  });

  [els.modalStatus, els.modalRules, els.modalRoom, els.modalAccount, els.modalPreview, els.modalHistory, els.modalConfirm].forEach(
    function (backdrop) {
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) closeModal(backdrop);
      });
    }
  );

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      var avModals = [
        document.getElementById('modal-av-room'),
        document.getElementById('modal-av-history'),
        document.getElementById('modal-av-rules')
      ];
      [els.modalConfirm, els.modalPreview, els.modalStatus, els.modalRoom, els.modalAccount, els.modalRules, els.modalHistory]
        .concat(avModals)
        .some(function (m) {
          if (m && !m.hidden) {
            closeModal(m);
            return true;
          }
          return false;
        });
      return;
    }
    if (ev.code === 'Space') {
      if (activeView !== 'tipsy-cards') return;
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      var anyOpen = [els.modalStatus, els.modalRules, els.modalRoom, els.modalAccount, els.modalPreview, els.modalHistory, els.modalConfirm].some(
        function (m) {
          return !m.hidden;
        }
      );
      if (anyOpen || tag === 'input' || tag === 'textarea' || tag === 'button') return;
      ev.preventDefault();
      drawNextCard();
    }
  });

  /* ---- Game Selection Lobby & View Routing ---- */

  function setActiveView(viewName, pushUrl) {
    if (viewName === 'tipsy-cards' || viewName === 'avalon' || viewName === 'undercover') {
      activeView = viewName;
    } else {
      activeView = 'lobby';
    }
    els.viewLobby.hidden = activeView !== 'lobby';
    els.viewTipsy.hidden = activeView !== 'tipsy-cards';
    if (els.viewAvalon) els.viewAvalon.hidden = activeView !== 'avalon';
    if (els.viewUndercover) els.viewUndercover.hidden = activeView !== 'undercover';

    if (activeView === 'tipsy-cards') {
      renderAll(true);
    } else if (activeView === 'undercover') {
      if (window.TipsyUndercover && window.TipsyUndercover.onViewShow) {
        window.TipsyUndercover.onViewShow();
      }
    } else if (activeView === 'lobby') {
      renderContextBar();
      renderAuthUI();
    }

    if (pushUrl && window.history && typeof window.history.pushState === 'function') {
      try {
        var nextUrl = new URL(window.location.href);
        if (activeView === 'tipsy-cards') {
          nextUrl.searchParams.set('game', 'tipsy-cards');
        } else if (activeView === 'avalon') {
          nextUrl.searchParams.set('game', 'avalon');
          nextUrl.searchParams.delete('ruleset');
        } else if (activeView === 'undercover') {
          nextUrl.searchParams.set('game', 'undercover');
          nextUrl.searchParams.delete('ruleset');
        } else {
          nextUrl.searchParams.delete('game');
          nextUrl.searchParams.delete('room');
          nextUrl.searchParams.delete('ruleset');
        }
        window.history.pushState({ view: activeView }, '', nextUrl.pathname + nextUrl.search);
      } catch (_) {
        // ignore URL update issues
      }
    }
  }

  function renderLobby() {
    clearEl(els.lobbyFeatured);
    clearEl(els.lobbyUpcomingGrid);
    var list = Array.isArray(Games.GAMES) ? Games.GAMES : [];

    list.forEach(function (game) {
      if (game.status === 'live') {
        var isAvalon = game.id === 'avalon';
        var isUndercover = game.id === 'undercover';
        var themeClass = isAvalon ? ' theme-avalon' : isUndercover ? ' theme-undercover' : '';
        var feat = createEl('article', 'featured-game-card' + themeClass);
        feat.addEventListener('click', function () {
          setActiveView(game.id, true);
        });

        var copy = createEl('div', 'featured-copy');
        var badges = createEl('div', 'featured-badges');
        badges.appendChild(createEl('span', 'live-pill', '● 可游玩'));
        badges.appendChild(createEl('span', 'meta-chip', game.tag));
        badges.appendChild(createEl('span', 'meta-chip', game.players));
        copy.appendChild(badges);
        copy.appendChild(createEl('h2', 'featured-title', game.icon + ' ' + game.name));
        copy.appendChild(createEl('p', 'featured-desc', game.desc));

        var actions = createEl('div', 'featured-actions');
        var playBtn = createEl('button', 'ctrl-btn primary', '立即开玩 →');
        playBtn.type = 'button';
        playBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          setActiveView(game.id, true);
        });
        actions.appendChild(playBtn);

        if (!isAvalon && !isUndercover) {
          var plazaBtn = createEl('button', 'ctrl-btn secondary', '🔥 规则广场');
          plazaBtn.type = 'button';
          plazaBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            setActiveView('tipsy-cards', true);
            openRulesModal('plaza');
          });
          actions.appendChild(plazaBtn);
        }
        copy.appendChild(actions);

        var art = createEl('div', 'featured-art');
        art.setAttribute('aria-hidden', 'true');
        if (isAvalon) {
          var crest = createEl('span', 'mini-crest');
          crest.appendChild(createEl('span', 'mini-crest-icon', '⚔️'));
          crest.appendChild(createEl('span', 'mini-crest-sub', 'AVALON'));
          art.appendChild(crest);
        } else if (isUndercover) {
          var ucCrest = createEl('span', 'mini-crest is-undercover');
          ucCrest.appendChild(createEl('span', 'mini-crest-icon', '🕵️'));
          ucCrest.appendChild(createEl('span', 'mini-crest-sub', 'SPY'));
          art.appendChild(ucCrest);
        } else {
          art.appendChild(createEl('span', 'mini-card mini-card-back', 'TC'));
          var front = createEl('span', 'mini-card mini-card-front', '2');
          front.appendChild(createEl('span', '', '♥'));
          art.appendChild(front);
        }

        feat.appendChild(copy);
        feat.appendChild(art);
        els.lobbyFeatured.appendChild(feat);
        return;
      }

      var card = createEl('button', 'game-card');
      card.type = 'button';
      card.dataset.accent = game.accent || 'brass';
      card.addEventListener('click', function () {
        showToast('「' + game.name + '」即将上线，敬请期待');
      });

      var top = createEl('div', 'game-card-top');
      top.appendChild(createEl('span', 'game-card-icon', game.icon));
      top.appendChild(createEl('span', 'soon-pill', '即将上线'));
      card.appendChild(top);

      var body = createEl('div', 'game-card-body');
      body.appendChild(createEl('h3', 'game-card-name', game.name));
      body.appendChild(createEl('p', 'game-card-desc', game.desc || '预留入口 · 即将上线'));
      card.appendChild(body);

      var foot = createEl('div', 'game-card-foot');
      foot.appendChild(createEl('span', '', game.tag));
      foot.appendChild(createEl('span', '', game.players));
      card.appendChild(foot);

      els.lobbyUpcomingGrid.appendChild(card);
    });
  }

  function resolveInitialView() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('game') === 'avalon' || window.location.pathname === '/avalon') {
      return 'avalon';
    }
    if (params.get('game') === 'undercover' || window.location.pathname === '/undercover') {
      return 'undercover';
    }
    if (
      params.has('room') ||
      params.has('ruleset') ||
      params.get('game') === 'tipsy-cards' ||
      window.location.pathname === '/tipsy-cards'
    ) {
      return 'tipsy-cards';
    }
    return 'lobby';
  }

  els.btnLobbyJoinRoom.addEventListener('click', function () {
    switchRoomLobbyTab('join');
    openRoomModal();
  });
  els.btnLobbyAuth.addEventListener('click', function () {
    openModal(els.modalAccount);
  });
  els.btnLobbyResumeRoom.addEventListener('click', function () {
    var target = els.lobbyRoomResume.dataset.resumeGame || 'tipsy-cards';
    setActiveView(target, true);
  });
  els.btnBackLobby.addEventListener('click', function () {
    setActiveView('lobby', true);
  });

  window.addEventListener('popstate', function () {
    setActiveView(resolveInitialView(), false);
  });

  window.TipsyRouter = {
    goLobby: function () {
      setActiveView('lobby', true);
    },
    goTipsy: function () {
      setActiveView('tipsy-cards', true);
    },
    goAvalon: function () {
      setActiveView('avalon', true);
    },
    goUndercover: function () {
      setActiveView('undercover', true);
    },
    showToast: showToast,
    openConfirm: openConfirm,
    onAvalonStateChange: function () {
      renderContextBar();
    },
    onUndercoverStateChange: function () {
      renderContextBar();
    }
  };

  // Boot
  renderLobby();
  setActiveView(resolveInitialView(), false);
  initFirebaseListeners();
  handleUrlParamsAndSession();
})();
