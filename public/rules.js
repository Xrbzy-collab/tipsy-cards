(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TipsyRules = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SUITS = [
    { id: 'spades', symbol: '♠', color: 'black', label: '黑桃' },
    { id: 'hearts', symbol: '♥', color: 'red', label: '红桃' },
    { id: 'clubs', symbol: '♣', color: 'black', label: '梅花' },
    { id: 'diamonds', symbol: '♦', color: 'red', label: '方块' }
  ];

  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  var TRACKING_TYPES = [
    {
      id: 'none',
      label: '无追踪 · 当场执行',
      shortLabel: '当场',
      description: '抽到后当场执行动作就结束，不在顶部状态栏记账（如 A、3、4、7、9、J、Q）。'
    },
    {
      id: 'exclusive',
      label: '独占身份 · 下张换人',
      shortLabel: '独占',
      description: '全场同时只有 1 位生效持有人；下一张同点数牌出现时自动顶替换人，同一人再抽算连任（如 2 小姐牌）。'
    },
    {
      id: 'consumable',
      label: '可攒持牌 · 用完核销',
      shortLabel: '可攒',
      description: '抽到后存进状态栏，多人可同时持有、同一人也可攒多张；随时找时机使用后点击「核销」划掉一张（如 5 照相机、6 免喝卡、8 厕所牌、10 神经病）。'
    },
    {
      id: 'cup',
      label: '公杯进度 · 1/3倒 2/4喝',
      shortLabel: '公杯',
      description: '按该点数被抽出的次序自动推进两轮公杯：第 1 张倒 1 号杯 → 第 2 张喝 1 号杯 → 第 3 张倒 2 号杯 → 第 4 张喝 2 号杯（如 K 中间公杯）。'
    }
  ];

  var TRACKING_MAP = TRACKING_TYPES.reduce(function (acc, item) {
    acc[item.id] = item;
    return acc;
  }, {});

  var DEFAULT_RULES = {
    A: {
      rank: 'A',
      title: '指定喝',
      icon: '🎯',
      tracking: 'none',
      theme: 'default',
      desc: '指定在座任意一人喝一口（或半杯）。'
    },
    '2': {
      rank: '2',
      title: '小姐牌',
      icon: '👑',
      tracking: 'exclusive',
      theme: 'lady',
      desc: '成为全场「小姐」：此后只要桌上有人喝酒，都要喊“大爷我陪你喝”并陪喝一口，直到下一张 2 出现换人。'
    },
    '3': {
      rank: '3',
      title: '逛三园',
      icon: '🍉',
      tracking: 'none',
      theme: 'default',
      desc: '喊“星期天逛三园（水果园/蔬菜园/动物园）”，顺时针轮流报出对应事物，卡壳或重复的人喝。'
    },
    '4': {
      rank: '4',
      title: '找人 PK',
      icon: '✊',
      tracking: 'none',
      theme: 'default',
      desc: '指定一人石头剪刀布（或划拳/比大小），输的人喝。'
    },
    '5': {
      rank: '5',
      title: '照相机',
      icon: '📸',
      tracking: 'consumable',
      theme: 'skill',
      desc: '可攒在手里！选好时机喊“照相机”，全场立刻定格不动，先动或笑出声的人喝（用完点状态栏核销）。'
    },
    '6': {
      rank: '6',
      title: '免喝卡',
      icon: '🛡️',
      tracking: 'consumable',
      theme: 'shield',
      desc: '可存在手里！轮到自己喝酒时亮出此牌即可免喝一次（用完点状态栏核销）。'
    },
    '7': {
      rank: '7',
      title: '逢七过',
      icon: '👏',
      tracking: 'none',
      theme: 'default',
      desc: '从 1 开始轮流报数，遇到含 7 或 7 的倍数拍手/敲桌跳过，报错或慢半拍的喝。'
    },
    '8': {
      rank: '8',
      title: '厕所牌',
      icon: '🚻',
      tracking: 'consumable',
      theme: 'pass',
      desc: '可存在手里！获得上厕所通行证，想去洗手间时出示并点状态栏核销（没牌偷溜回来罚杯）。'
    },
    '9': {
      rank: '9',
      title: '自己喝',
      icon: '🥃',
      tracking: 'none',
      theme: 'default',
      desc: '运气不好，乖乖自罚一杯。'
    },
    '10': {
      rank: '10',
      title: '神经病',
      icon: '🤪',
      tracking: 'consumable',
      theme: 'chaos',
      desc: '可攒在手里！选好时机亮出启动，谁跟你说话、搭理你谁就喝（用完点状态栏核销）。'
    },
    J: {
      rank: 'J',
      title: '左边喝',
      icon: '👈',
      tracking: 'none',
      theme: 'default',
      desc: '抽牌者左手边的人喝一口。'
    },
    Q: {
      rank: 'Q',
      title: '右边喝',
      icon: '👉',
      tracking: 'none',
      theme: 'default',
      desc: '抽牌者右手边的人喝一口。'
    },
    K: {
      rank: 'K',
      title: '中间公杯',
      icon: '🍺',
      tracking: 'cup',
      theme: 'king',
      desc: '第 1、3 张找容器倒任意量酒水；第 2 张喝掉第 1 张容器中的酒；第 4 张喝掉第 3 张容器中的酒。'
    }
  };

  var VALID_THEMES = {
    default: true,
    lady: true,
    skill: true,
    shield: true,
    pass: true,
    chaos: true,
    king: true
  };

  function clampText(value, fallback, maxLen) {
    if (typeof value !== 'string') {
      return fallback;
    }
    var trimmed = value.trim();
    if (!trimmed) {
      return fallback;
    }
    return trimmed.slice(0, maxLen);
  }

  function cloneDefaultRules() {
    var copy = {};
    for (var i = 0; i < RANKS.length; i++) {
      var rank = RANKS[i];
      var src = DEFAULT_RULES[rank];
      copy[rank] = {
        rank: src.rank,
        title: src.title,
        icon: src.icon,
        tracking: src.tracking,
        theme: src.theme,
        desc: src.desc
      };
    }
    return copy;
  }

  function normalizeRules(savedRules) {
    var base = cloneDefaultRules();
    if (!savedRules || typeof savedRules !== 'object') {
      return base;
    }
    for (var i = 0; i < RANKS.length; i++) {
      var rank = RANKS[i];
      var raw = savedRules[rank];
      if (!raw || typeof raw !== 'object') {
        continue;
      }
      var fallback = DEFAULT_RULES[rank];
      var tracking =
        typeof raw.tracking === 'string' && Object.prototype.hasOwnProperty.call(TRACKING_MAP, raw.tracking)
          ? raw.tracking
          : fallback.tracking;
      var theme =
        typeof raw.theme === 'string' && VALID_THEMES[raw.theme]
          ? raw.theme
          : fallback.theme;
      base[rank] = {
        rank: rank,
        title: clampText(raw.title, fallback.title, 12),
        icon: clampText(raw.icon, fallback.icon, 4),
        tracking: tracking,
        theme: theme,
        desc: clampText(raw.desc, fallback.desc, 160)
      };
    }
    return base;
  }

  function createDeck() {
    var deck = [];
    for (var s = 0; s < SUITS.length; s++) {
      var suit = SUITS[s];
      for (var r = 0; r < RANKS.length; r++) {
        var rank = RANKS[r];
        deck.push({
          id: suit.id + '-' + rank,
          suit: suit.id,
          symbol: suit.symbol,
          color: suit.color,
          rank: rank
        });
      }
    }
    // Fisher-Yates shuffle
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  function getCupStageInfo(step) {
    if (step === 1) {
      return {
        step: 1,
        cupNumber: 1,
        action: 'pour',
        badge: '第 1/4 张 · 1号杯倒酒',
        headline: '找 1 号容器倒酒！',
        detail: '找一个容器（1 号公杯），往里倒入任意量酒水，等第 2 张出现揭晓谁来喝。'
      };
    }
    if (step === 2) {
      return {
        step: 2,
        cupNumber: 1,
        action: 'drink',
        badge: '第 2/4 张 · 喝 1 号杯！',
        headline: '喝掉 1 号容器中的酒！',
        detail: '恭喜中奖！干掉第 1 张倒在 1 号容器里的全部酒水。'
      };
    }
    if (step === 3) {
      return {
        step: 3,
        cupNumber: 2,
        action: 'pour',
        badge: '第 3/4 张 · 2号杯倒酒',
        headline: '找 2 号容器倒酒！',
        detail: '找一个容器（2 号公杯），往里倒入任意量酒水，等第 4 张出现揭晓谁来喝。'
      };
    }
    return {
      step: 4,
      cupNumber: 2,
      action: 'drink',
      badge: '第 4/4 张 · 喝 2 号杯！',
      headline: '喝掉 2 号容器中的酒！',
      detail: '终极干杯！干掉第 3 张倒在 2 号容器里的全部酒水（牌局继续，直到抽完）。'
    };
  }

  function getNeighborTargets(players, drawerIndex) {
    if (
      !Array.isArray(players) ||
      players.length < 2 ||
      typeof drawerIndex !== 'number' ||
      drawerIndex < 0 ||
      drawerIndex >= players.length
    ) {
      return { left: null, right: null };
    }
    var n = players.length;
    return {
      left: players[(drawerIndex + 1) % n],
      right: players[(drawerIndex - 1 + n) % n]
    };
  }

  return {
    SUITS: SUITS,
    RANKS: RANKS,
    TRACKING_TYPES: TRACKING_TYPES,
    TRACKING_MAP: TRACKING_MAP,
    DEFAULT_RULES: DEFAULT_RULES,
    cloneDefaultRules: cloneDefaultRules,
    normalizeRules: normalizeRules,
    createDeck: createDeck,
    getCupStageInfo: getCupStageInfo,
    getNeighborTargets: getNeighborTargets
  };
});
