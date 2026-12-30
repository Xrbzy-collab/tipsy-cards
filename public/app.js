(function () {
  'use strict';

  var Rules = window.TipsyRules;
  var Sound = window.TipsySound;
  var STORAGE_KEY = 'tipsy_cards_v1';
  var EMOJI_PRESETS = ['🎯', '👑', '🍉', '✊', '📸', '🛡️', '👏', '🚻', '🥃', '🤪', '👈', '👉', '🍺', '🔥', '🎲', '🎤'];

  var isAnimating = false;
  var animTimers = [];
  var toastTimer = null;
  var selectedEditRank = 'A';
  var activeStatusRank = null;
  var pendingConfirmAction = null;
  var lastPulseRank = null;
  var playerDrawerOpen = false;

  var els = {
    fxCanvas: document.getElementById('fx-canvas'),
    btnOpenRules: document.getElementById('btn-open-rules'),
    btnOpenHistory: document.getElementById('btn-open-history'),
    btnToggleSound: document.getElementById('btn-toggle-sound'),
    soundIcon: document.getElementById('sound-icon'),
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
    rulesGrid: document.getElementById('rules-grid'),
    ruleEditorForm: document.getElementById('rule-editor-form'),
    editorRankBadge: document.getElementById('editor-rank-badge'),
    ruleTitleInput: document.getElementById('rule-title-input'),
    ruleIconInput: document.getElementById('rule-icon-input'),
    ruleEmojiChips: document.getElementById('rule-emoji-chips'),
    ruleDescInput: document.getElementById('rule-desc-input'),
    ruleTrackingOptions: document.getElementById('rule-tracking-options'),
    btnResetRules: document.getElementById('btn-reset-rules'),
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

  function createFreshState() {
    return {
      version: 1,
      rules: Rules.cloneDefaultRules(),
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

      var rules = Rules.normalizeRules(parsed.rules);
      var validSuitMap = Rules.SUITS.reduce(function (acc, s) {
        acc[s.id] = s;
        return acc;
      }, {});
      var validRankMap = Rules.RANKS.reduce(function (acc, r) {
        acc[r] = true;
        return acc;
      }, {});

      function isValidCard(c) {
        return (
          c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          validSuitMap[c.suit] &&
          validRankMap[c.rank]
        );
      }

      var deck = Array.isArray(parsed.deck) ? parsed.deck.filter(isValidCard) : Rules.createDeck();
      var drawHistory = Array.isArray(parsed.drawHistory)
        ? parsed.drawHistory.filter(function (entry) {
            return entry && typeof entry.id === 'string' && isValidCard(entry.card);
          })
        : [];

      // Guard against corrupted saves where total cards != 52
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

      return {
        version: 1,
        rules: rules,
        deck: deck,
        drawHistory: drawHistory,
        tokens: tokens,
        exclusiveOverrides:
          parsed.exclusiveOverrides && typeof parsed.exclusiveOverrides === 'object'
            ? parsed.exclusiveOverrides
            : {},
        cupOverrides:
          parsed.cupOverrides && typeof parsed.cupOverrides === 'object' ? parsed.cupOverrides : {},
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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore quota / privacy mode failures
    }
  }

  function clearPendingAnimations() {
    for (var i = 0; i < animTimers.length; i++) {
      window.clearTimeout(animTimers[i]);
    }
    animTimers = [];
  }

  function showToast(message) {
    if (toastTimer) window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    toastTimer = window.setTimeout(function () {
      els.toast.hidden = true;
    }, 2200);
  }

  function makeId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function getCardLabel(card) {
    return card.symbol + card.rank;
  }

  function getDefaultHolderLabel(entry) {
    return entry.drawerName || '第 ' + entry.seq + ' 抽';
  }

  function getExclusiveEntries(rank) {
    return state.drawHistory.filter(function (entry) {
      return entry.card.rank === rank;
    });
  }

  function getExclusiveHolder(entry) {
    if (Object.prototype.hasOwnProperty.call(state.exclusiveOverrides, entry.id)) {
      return state.exclusiveOverrides[entry.id];
    }
    return getDefaultHolderLabel(entry);
  }

  function getTokensForRank(rank) {
    var active = [];
    var redeemed = [];
    for (var i = 0; i < state.tokens.length; i++) {
      var token = state.tokens[i];
      if (token.rank !== rank) continue;
      if (token.redeemed) {
        redeemed.push(token);
      } else {
        active.push(token);
      }
    }
    return { active: active, redeemed: redeemed };
  }

  function getCupEntries(rank) {
    return state.drawHistory
      .filter(function (entry) {
        return entry.card.rank === rank;
      })
      .slice(0, 4);
  }

  function getCupEntryActor(entry) {
    if (Object.prototype.hasOwnProperty.call(state.cupOverrides, entry.id)) {
      return state.cupOverrides[entry.id];
    }
    return getDefaultHolderLabel(entry);
  }

  function getCupStepForEntry(entry) {
    var rank = entry.card.rank;
    var count = 0;
    for (var i = 0; i < state.drawHistory.length; i++) {
      var item = state.drawHistory[i];
      if (item.card.rank === rank) {
        count += 1;
      }
      if (item.id === entry.id) {
        return count;
      }
    }
    return count;
  }

  function getThemeClass(rule) {
    return rule.theme || 'default';
  }

  function clearEl(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function createEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === 'string') node.textContent = text;
    return node;
  }

  /* ---- Rendering ---- */

  function renderSoundButton() {
    els.soundIcon.textContent = state.soundMuted ? '🔇' : '🔊';
    els.btnToggleSound.setAttribute('aria-pressed', state.soundMuted ? 'true' : 'false');
    els.btnToggleSound.title = state.soundMuted ? '已静音（点击开启）' : '音效已开启（点击静音）';
  }

  function renderStatusBar() {
    clearEl(els.statusBar);
    var trackedRanks = Rules.RANKS.filter(function (rank) {
      return state.rules[rank].tracking !== 'none';
    });

    if (trackedRanks.length === 0) {
      els.statusBar.classList.add('is-empty');
      return;
    }
    els.statusBar.classList.remove('is-empty');

    for (var i = 0; i < trackedRanks.length; i++) {
      var rank = trackedRanks[i];
      var rule = state.rules[rank];
      var btn = createEl('button', 'status-cell');
      btn.type = 'button';
      btn.dataset.rank = rank;
      btn.dataset.theme = getThemeClass(rule);
      if (rank === lastPulseRank) {
        btn.classList.add('just-updated');
      }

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
        var count = grouped.active.length;
        if (count > 0) {
          btn.classList.add('is-active');
          btn.appendChild(createEl('span', 'status-value', '存 ' + count + ' 张'));
        } else {
          btn.appendChild(
            createEl('span', 'status-value is-muted', grouped.redeemed.length > 0 ? '已核销完' : '暂无')
          );
        }
      } else if (rule.tracking === 'cup') {
        var cupEntries = getCupEntries(rank);
        if (cupEntries.length > 0) {
          btn.classList.add('is-active');
        }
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
    var remaining = state.deck.length;
    els.deckCounter.textContent = '剩余 ' + remaining + ' / 52 张';

    els.cardDeckStack.classList.remove('level-low', 'level-tiny', 'level-empty');
    if (remaining === 0) {
      els.cardDeckStack.classList.add('level-empty');
    } else if (remaining <= 6) {
      els.cardDeckStack.classList.add('level-tiny');
    } else if (remaining <= 18) {
      els.cardDeckStack.classList.add('level-low');
    }

    if (state.players.length > 0) {
      var current = state.players[state.currentPlayerIndex];
      els.turnIndicator.textContent = '轮到：' + current.name + ' 抽牌';
    } else {
      els.turnIndicator.textContent = '自由抽牌';
    }

    els.btnUndo.disabled = state.drawHistory.length === 0;
    els.btnHistoryUndo.disabled = state.drawHistory.length === 0;

    if (remaining === 0) {
      els.btnDraw.textContent = '本局抽完 · 重新洗牌';
    } else if (state.drawHistory.length === 0) {
      els.btnDraw.textContent = '开始抽牌';
    } else {
      els.btnDraw.textContent = '抽下一张';
    }
  }

  function populateCardFront(card) {
    var rule = state.rules[card.rank];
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
    els.stageGlow.className = 'stage-glow';
    els.actionPanel.className = 'action-panel';
    els.actionBadge.hidden = true;
    els.actionBadge.className = 'action-badge';
    els.actionCallout.hidden = true;

    if (!entry) {
      els.actionTitle.textContent = '准备开局';
      els.actionDesc.textContent = '点击牌堆或下方按钮翻出第一张牌。手机放桌中央即可直接开玩。';
      return;
    }

    var card = entry.card;
    var rule = state.rules[card.rank];
    var theme = getThemeClass(rule);
    els.stageGlow.classList.add('theme-' + theme);

    var badgeText = '';
    var titleText = rule.icon + ' ' + rule.title;
    var descText = rule.desc;
    var calloutText = '';

    if (rule.tracking === 'exclusive') {
      badgeText = '独占身份 · 下张换人';
      els.actionBadge.classList.add('tone-' + theme);
      if (theme === 'lady') {
        els.actionPanel.classList.add('theme-lady');
      }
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
        ' · 当前场上共存 ' +
        activeCount +
        ' 张（用完点顶部状态栏核销）';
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
        calloutText = '已记入 ' + getCupEntryActor(entry) + ' · 等第 ' + (step + 1) + ' 张 ' + card.rank + ' 喝掉 ' + cupInfo.cupNumber + ' 号杯';
      }
    } else {
      if (card.rank === 'J' || card.rank === 'Q') {
        var neighbors = Rules.getNeighborTargets(state.players, entry.drawerIndexBefore);
        if (card.rank === 'J' && neighbors.left) {
          calloutText = entry.drawerName + ' 的左手边 → ' + neighbors.left.name + ' 喝';
        } else if (card.rank === 'Q' && neighbors.right) {
          calloutText = entry.drawerName + ' 的右手边 → ' + neighbors.right.name + ' 喝';
        } else if (state.players.length === 1) {
          calloutText = '至少录入 2 名玩家后可自动提示左右手目标';
        }
      } else if (entry.drawerName) {
        calloutText = '由 ' + entry.drawerName + ' 抽出（第 ' + entry.seq + ' 抽）';
      }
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
    var count = state.players.length;
    if (count === 0) {
      els.dockSummary.textContent = '未录入 · 点击添加按顺时针轮抽';
      els.playerChips.hidden = true;
      els.btnClearPlayers.hidden = true;
      clearEl(els.playerChips);
      return;
    }

    var current = state.players[state.currentPlayerIndex];
    els.dockSummary.textContent = count + ' 人 · 轮到 ' + current.name;
    els.playerChips.hidden = false;
    els.btnClearPlayers.hidden = false;
    clearEl(els.playerChips);

    for (var i = 0; i < count; i++) {
      var player = state.players[i];
      var chip = createEl('div', 'player-chip' + (i === state.currentPlayerIndex ? ' is-current' : ''));
      var labelBtn = createEl('span', '', player.name);
      labelBtn.setAttribute('role', 'button');
      labelBtn.tabIndex = 0;
      labelBtn.addEventListener(
        'click',
        (function (idx) {
          return function () {
            state.currentPlayerIndex = idx;
            saveState();
            renderDeckMeta();
            renderPlayers();
          };
        })(i)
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
        })(i)
      );

      chip.appendChild(labelBtn);
      chip.appendChild(removeBtn);
      els.playerChips.appendChild(chip);
    }
  }

  function renderAll(syncCardImmediate) {
    renderSoundButton();
    renderStatusBar();
    renderDeckMeta();
    renderPlayers();

    var latest = state.drawHistory.length > 0 ? state.drawHistory[state.drawHistory.length - 1] : null;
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

  /* ---- Core Game Actions ---- */

  function drawNextCard() {
    if (isAnimating) return;

    if (state.deck.length === 0) {
      reshuffleDeck(true);
      return;
    }

    var wasRevealed = els.cardFlipper.classList.contains('is-revealed');
    var card = state.deck.pop();
    var rule = state.rules[card.rank];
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
    if (rule.tracking !== 'none') {
      lastPulseRank = card.rank;
    }

    saveState();
    isAnimating = true;
    clearPendingAnimations();
    Sound.playFlip();

    function finishReveal() {
      renderStatusBar();
      renderDeckMeta();
      renderPlayers();
      renderGlowAndPanel(entry);

      if (rule.tracking === 'exclusive') {
        Sound.playExclusive();
      } else if (rule.tracking === 'consumable') {
        Sound.playConsumable();
      } else if (rule.tracking === 'cup') {
        if (cupStep === 2 || cupStep === 4) {
          Sound.playCupDrink();
          launchConfetti();
        } else {
          Sound.playCupPour();
        }
      }

      var unlockTimer = window.setTimeout(function () {
        isAnimating = false;
      }, 280);
      animTimers.push(unlockTimer);
    }

    if (wasRevealed) {
      els.cardFlipper.classList.add('is-closing');
      els.cardFlipper.classList.remove('is-revealed');

      var swapTimer = window.setTimeout(function () {
        populateCardFront(card);
        els.cardFlipper.classList.remove('is-closing');
        void els.cardFlipper.offsetWidth;
        els.cardFlipper.classList.add('is-revealed');
        finishReveal();
      }, 190);
      animTimers.push(swapTimer);
    } else {
      populateCardFront(card);
      void els.cardFlipper.offsetWidth;
      els.cardFlipper.classList.add('is-revealed');
      finishReveal();
    }
  }

  function undoLastDraw() {
    if (isAnimating || state.drawHistory.length === 0) return;

    clearPendingAnimations();
    var last = state.drawHistory.pop();
    state.deck.push(last.card);

    state.tokens = state.tokens.filter(function (token) {
      return token.drawId !== last.id;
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
    if (!els.modalHistory.hidden) {
      renderHistoryModal();
    }
    showToast('已撤销 ' + getCardLabel(last.card));
  }

  function reshuffleDeck(skipConfirm) {
    if (isAnimating) return;

    function performReshuffle() {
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

    if (!skipConfirm && state.drawHistory.length > 0) {
      openConfirm(
        '重新洗牌',
        '当前已抽 ' + state.drawHistory.length + ' 张，重洗会清空本局场上身份、存牌和公杯记录。确定重洗吗？',
        '确定重洗',
        performReshuffle
      );
      return;
    }

    performReshuffle();
  }

  /* ---- Players ---- */

  function addPlayer(name) {
    var trimmed = name.trim().slice(0, 12);
    if (!trimmed) return;
    if (state.players.length >= 24) {
      showToast('最多支持 24 位玩家');
      return;
    }
    state.players.push({ id: makeId('p'), name: trimmed });
    if (state.players.length === 1) {
      state.currentPlayerIndex = 0;
    }
    saveState();
    renderDeckMeta();
    renderPlayers();
    els.playerInput.value = '';
    showToast('已添加玩家：' + trimmed);
  }

  function removePlayer(idx) {
    var removed = state.players.splice(idx, 1)[0];
    if (state.players.length === 0) {
      state.currentPlayerIndex = 0;
    } else if (state.currentPlayerIndex >= state.players.length) {
      state.currentPlayerIndex = 0;
    }
    saveState();
    renderDeckMeta();
    renderPlayers();
    if (removed) showToast('已移除：' + removed.name);
  }

  /* ---- Modals ---- */

  function openModal(el) {
    el.hidden = false;
  }

  function closeModal(el) {
    el.hidden = true;
    if (el === els.modalConfirm) {
      pendingConfirmAction = null;
    }
    if (el === els.modalStatus) {
      activeStatusRank = null;
    }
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
    var rule = state.rules[rank];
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
      holderBox.appendChild(createEl('p', 'detail-section-label', '当前生效持有人 · ' + getCardLabel(latest.card) + '（第 ' + latest.seq + ' 抽）'));

      var editRow = createEl('div', 'holder-edit-row');
      var input = createEl('input', 'holder-edit-input');
      input.type = 'text';
      input.maxLength = 12;
      input.placeholder = '输入持有人昵称';
      input.value = getExclusiveHolder(latest) || '';

      var saveBtn = createEl('button', 'chip-action-btn', '保存');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', function () {
        var val = input.value.trim().slice(0, 12);
        state.exclusiveOverrides[latest.id] = val || null;
        saveState();
        renderStatusBar();
        renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
        renderStatusModal(rank);
        showToast(val ? '已更新持有人：' + val : '已清空持有人');
      });

      var clearBtn = createEl('button', 'chip-action-btn subtle', '清空');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        state.exclusiveOverrides[latest.id] = null;
        saveState();
        renderStatusBar();
        renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
        renderStatusModal(rank);
        showToast('已清空当前持有人');
      });

      editRow.appendChild(input);
      editRow.appendChild(saveBtn);
      editRow.appendChild(clearBtn);
      holderBox.appendChild(editRow);
      body.appendChild(holderBox);

      if (entries.length > 1) {
        body.appendChild(createEl('p', 'detail-section-label', '历史记录'));
        for (var i = entries.length - 2; i >= 0; i--) {
          var hist = entries[i];
          var row = createEl('div', 'token-item is-redeemed');
          var head = createEl('div', 'token-item-head');
          head.appendChild(
            createEl('span', 'token-card-tag' + (hist.card.color === 'red' ? ' is-red' : ''), getCardLabel(hist.card))
          );
          head.appendChild(createEl('span', 'token-meta', '第 ' + hist.seq + ' 抽 · ' + (getExclusiveHolder(hist) || '已清空')));
          row.appendChild(head);
          body.appendChild(row);
        }
      }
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
          head.appendChild(
            createEl('span', 'token-card-tag' + (token.cardColor === 'red' ? ' is-red' : ''), token.cardLabel)
          );
          head.appendChild(createEl('span', 'token-meta', '第 ' + token.seq + ' 抽'));
          card.appendChild(head);

          var row = createEl('div', 'holder-edit-row');
          var input = createEl('input', 'holder-edit-input');
          input.type = 'text';
          input.maxLength = 12;
          input.value = token.holder || '';
          input.placeholder = '持有人昵称';

          var saveHolderBtn = createEl('button', 'chip-action-btn subtle', '改名');
          saveHolderBtn.type = 'button';
          saveHolderBtn.addEventListener('click', function () {
            token.holder = input.value.trim().slice(0, 12) || '第 ' + token.seq + ' 抽';
            saveState();
            renderStatusBar();
            showToast('已更新为：' + token.holder);
          });

          var redeemBtn = createEl('button', 'chip-action-btn danger', '使用并核销');
          redeemBtn.type = 'button';
          redeemBtn.addEventListener('click', function () {
            token.holder = input.value.trim().slice(0, 12) || token.holder;
            token.redeemed = true;
            token.redeemedAt = Date.now();
            Sound.playRedeem();
            saveState();
            renderStatusBar();
            renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
            renderStatusModal(rank);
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
            token.redeemed = false;
            token.redeemedAt = null;
            saveState();
            renderStatusBar();
            renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
            renderStatusModal(rank);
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

        var pillText = '未开始';
        var pillCls = 'cup-state-pill';
        if (drinkEntry) {
          pillText = '已喝完';
          pillCls += ' is-drunk';
        } else if (pourEntry) {
          pillText = '待开喝';
          pillCls += ' is-filled';
        }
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
              state.cupOverrides[slot.entry.id] =
                input.value.trim().slice(0, 12) || getDefaultHolderLabel(slot.entry);
              saveState();
              renderGlowAndPanel(state.drawHistory[state.drawHistory.length - 1] || null);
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

  /* Rules Editor Modal */
  function openRulesModal() {
    var latest = state.drawHistory.length > 0 ? state.drawHistory[state.drawHistory.length - 1] : null;
    if (latest) {
      selectedEditRank = latest.card.rank;
    }
    renderRulesModal();
    openModal(els.modalRules);
  }

  function renderRulesModal() {
    clearEl(els.rulesGrid);
    Rules.RANKS.forEach(function (rank) {
      var rule = state.rules[rank];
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
        renderRulesModal();
      });
      els.rulesGrid.appendChild(tile);
    });

    var currentRule = state.rules[selectedEditRank];
    els.editorRankBadge.textContent = selectedEditRank;
    els.ruleTitleInput.value = currentRule.title;
    els.ruleIconInput.value = currentRule.icon;
    els.ruleDescInput.value = currentRule.desc;

    clearEl(els.ruleEmojiChips);
    EMOJI_PRESETS.forEach(function (emoji) {
      var chip = createEl('button', 'emoji-chip', emoji);
      chip.type = 'button';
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
      radio.addEventListener('change', function () {
        var all = els.ruleTrackingOptions.querySelectorAll('.tracking-option');
        for (var k = 0; k < all.length; k++) {
          all[k].classList.remove('is-checked');
        }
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

  function saveSelectedRule(ev) {
    ev.preventDefault();
    var rank = selectedEditRank;
    var existing = state.rules[rank];
    var checkedRadio = els.ruleTrackingOptions.querySelector('input[name="rule-tracking"]:checked');
    var nextTracking = checkedRadio ? checkedRadio.value : existing.tracking;

    var nextTitle = els.ruleTitleInput.value.trim().slice(0, 12) || Rules.DEFAULT_RULES[rank].title;
    var nextIcon = els.ruleIconInput.value.trim().slice(0, 4) || Rules.DEFAULT_RULES[rank].icon;
    var nextDesc = els.ruleDescInput.value.trim().slice(0, 160) || Rules.DEFAULT_RULES[rank].desc;

    state.rules[rank] = {
      rank: rank,
      title: nextTitle,
      icon: nextIcon,
      tracking: nextTracking,
      theme: existing.theme,
      desc: nextDesc
    };

    // If a rank was switched to consumable, ensure any already-drawn cards of that rank exist in tokens
    if (nextTracking === 'consumable') {
      var existingDrawIds = {};
      state.tokens.forEach(function (tok) {
        existingDrawIds[tok.drawId] = true;
      });
      state.drawHistory.forEach(function (entry) {
        if (entry.card.rank === rank && !existingDrawIds[entry.id]) {
          state.tokens.push({
            id: makeId('tok'),
            drawId: entry.id,
            rank: rank,
            cardLabel: getCardLabel(entry.card),
            cardColor: entry.card.color,
            seq: entry.seq,
            holder: getDefaultHolderLabel(entry),
            redeemed: false,
            redeemedAt: null
          });
        }
      });
    }

    saveState();
    renderRulesModal();
    renderAll(true);
    showToast('已保存 ' + rank + ' 的规则');
  }

  /* History Modal */
  function openHistoryModal() {
    renderHistoryModal();
    openModal(els.modalHistory);
  }

  function renderHistoryModal() {
    els.historyCount.textContent = '已抽 ' + state.drawHistory.length + ' 张';
    els.btnHistoryUndo.disabled = state.drawHistory.length === 0;
    clearEl(els.historyList);

    if (state.drawHistory.length === 0) {
      els.historyList.appendChild(createEl('p', 'empty-note', '还没有抽牌记录，快去翻第一张牌吧。'));
      return;
    }

    for (var i = state.drawHistory.length - 1; i >= 0; i--) {
      var entry = state.drawHistory[i];
      var rule = state.rules[entry.card.rank];
      var item = createEl('div', 'history-item');

      var pill = createEl(
        'span',
        'history-card-pill' + (entry.card.color === 'red' ? ' is-red' : ''),
        getCardLabel(entry.card)
      );
      var info = createEl('div', 'history-info');
      info.appendChild(createEl('div', 'history-title-line', rule.icon + ' ' + rule.title));

      var sub = entry.drawerName ? '抽牌人：' + entry.drawerName : '自由抽牌';
      if (rule.tracking === 'cup') {
        var step = getCupStepForEntry(entry);
        sub += ' · ' + Rules.getCupStageInfo(step).badge;
      }
      info.appendChild(createEl('div', 'history-sub', sub));

      item.appendChild(pill);
      item.appendChild(info);
      item.appendChild(createEl('span', 'history-seq', '#' + entry.seq));
      els.historyList.appendChild(item);
    }
  }

  /* ---- Gold Confetti Canvas Burst ---- */
  function launchConfetti() {
    var canvas = els.fxCanvas;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var w = (canvas.width = window.innerWidth);
    var h = (canvas.height = window.innerHeight);
    var colors = ['#f2cf8b', '#e4b86a', '#dc4a6d', '#faf5ea', '#d2944c'];
    var particles = [];

    for (var i = 0; i < 90; i++) {
      var angle = (Math.random() * Math.PI * 1.15) - Math.PI * 1.075;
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
        var alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (alive) {
        window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    }

    window.requestAnimationFrame(tick);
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

  els.btnOpenRules.addEventListener('click', openRulesModal);
  els.btnOpenHistory.addEventListener('click', openHistoryModal);
  els.ruleEditorForm.addEventListener('submit', saveSelectedRule);

  els.btnResetRules.addEventListener('click', function () {
    openConfirm('恢复默认规则', '将把 A~K 全部恢复为默认标题、图标、说明与追踪类型，当前牌局进度会保留。', '恢复默认', function () {
      state.rules = Rules.cloneDefaultRules();
      saveState();
      renderRulesModal();
      renderAll(true);
      showToast('已恢复默认规则');
    });
  });

  els.btnTogglePlayers.addEventListener('click', function () {
    playerDrawerOpen = !playerDrawerOpen;
    els.btnTogglePlayers.setAttribute('aria-expanded', playerDrawerOpen ? 'true' : 'false');
    els.playerDrawer.hidden = !playerDrawerOpen;
    if (playerDrawerOpen) {
      els.playerInput.focus();
    }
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

  els.btnConfirmCancel.addEventListener('click', function () {
    closeModal(els.modalConfirm);
  });

  els.btnConfirmOk.addEventListener('click', function () {
    var fn = pendingConfirmAction;
    closeModal(els.modalConfirm);
    if (typeof fn === 'function') {
      fn();
    }
  });

  // Modal close buttons & backdrop clicks
  document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('data-close-modal'));
      if (target) closeModal(target);
    });
  });

  [els.modalStatus, els.modalRules, els.modalHistory, els.modalConfirm].forEach(function (backdrop) {
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (!els.modalConfirm.hidden) {
        closeModal(els.modalConfirm);
      } else if (!els.modalStatus.hidden) {
        closeModal(els.modalStatus);
      } else if (!els.modalRules.hidden) {
        closeModal(els.modalRules);
      } else if (!els.modalHistory.hidden) {
        closeModal(els.modalHistory);
      }
      return;
    }

    if (ev.code === 'Space') {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      var anyModalOpen =
        !els.modalStatus.hidden ||
        !els.modalRules.hidden ||
        !els.modalHistory.hidden ||
        !els.modalConfirm.hidden;
      if (anyModalOpen || tag === 'input' || tag === 'textarea' || tag === 'button') {
        return;
      }
      ev.preventDefault();
      drawNextCard();
    }
  });

  // Initial paint
  renderAll(true);
})();
