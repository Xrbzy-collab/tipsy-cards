(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.UndercoverRules = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CATEGORIES = [
    { id: 'all', label: '🎲 综合随机' },
    { id: 'bar', label: '🍻 酒吧夜生活' },
    { id: 'food', label: '🍜 吃货日常' },
    { id: 'entertainment', label: '🎬 影视娱乐' },
    { id: 'spicy', label: '🔥 熟人微醺高能' },
    { id: 'work', label: '💼 职场社畜' },
    { id: 'life', label: '🏡 生活日常' }
  ];

  var WORD_BANK = [
    // 🍻 酒吧夜生活 (14)
    { id: 'bar-01', category: 'bar', civilian: '鸡尾酒', undercover: '果酒' },
    { id: 'bar-02', category: 'bar', civilian: '威士忌', undercover: '白兰地' },
    { id: 'bar-03', category: 'bar', civilian: '清吧', undercover: '夜店' },
    { id: 'bar-04', category: 'bar', civilian: 'KTV', undercover: 'Livehouse' },
    { id: 'bar-05', category: 'bar', civilian: '莫吉托', undercover: '长岛冰茶' },
    { id: 'bar-06', category: 'bar', civilian: '精酿啤酒', undercover: '扎啤' },
    { id: 'bar-07', category: 'bar', civilian: '调酒师', undercover: '咖啡师' },
    { id: 'bar-08', category: 'bar', civilian: '微醺', undercover: '宿醉' },
    { id: 'bar-09', category: 'bar', civilian: '骰盅', undercover: '扑克牌' },
    { id: 'bar-10', category: 'bar', civilian: '香槟', undercover: '起泡酒' },
    { id: 'bar-11', category: 'bar', civilian: '大排档', undercover: '小酒馆' },
    { id: 'bar-12', category: 'bar', civilian: '真心话', undercover: '大冒险' },
    { id: 'bar-13', category: 'bar', civilian: '代驾', undercover: '网约车' },
    { id: 'bar-14', category: 'bar', civilian: '蹦迪', undercover: '广场舞' },

    // 🍜 吃货日常 (15)
    { id: 'food-01', category: 'food', civilian: '珍珠奶茶', undercover: '杨枝甘露' },
    { id: 'food-02', category: 'food', civilian: '火锅', undercover: '麻辣烫' },
    { id: 'food-03', category: 'food', civilian: '麦当劳', undercover: '肯德基' },
    { id: 'food-04', category: 'food', civilian: '螺蛳粉', undercover: '酸辣粉' },
    { id: 'food-05', category: 'food', civilian: '烤冷面', undercover: '手抓饼' },
    { id: 'food-06', category: 'food', civilian: '饺子', undercover: '馄饨' },
    { id: 'food-07', category: 'food', civilian: '美式咖啡', undercover: '拿铁' },
    { id: 'food-08', category: 'food', civilian: '烧烤', undercover: '铁板烧' },
    { id: 'food-09', category: 'food', civilian: '可乐', undercover: '雪碧' },
    { id: 'food-10', category: 'food', civilian: '西瓜', undercover: '哈密瓜' },
    { id: 'food-11', category: 'food', civilian: '刺身', undercover: '寿司' },
    { id: 'food-12', category: 'food', civilian: '泡面', undercover: '自热火锅' },
    { id: 'food-13', category: 'food', civilian: '臭豆腐', undercover: '榴莲' },
    { id: 'food-14', category: 'food', civilian: '小龙虾', undercover: '大闸蟹' },
    { id: 'food-15', category: 'food', civilian: '蛋挞', undercover: '布丁' },

    // 🎬 影视娱乐 (14)
    { id: 'ent-01', category: 'entertainment', civilian: '剧本杀', undercover: '密室逃脱' },
    { id: 'ent-02', category: 'entertainment', civilian: '狼人杀', undercover: '谁是卧底' },
    { id: 'ent-03', category: 'entertainment', civilian: '王者荣耀', undercover: '英雄联盟' },
    { id: 'ent-04', category: 'entertainment', civilian: '脱口秀', undercover: '相声' },
    { id: 'ent-05', category: 'entertainment', civilian: '电影院', undercover: '私人影院' },
    { id: 'ent-06', category: 'entertainment', civilian: '演唱会', undercover: '音乐节' },
    { id: 'ent-07', category: 'entertainment', civilian: '周杰伦', undercover: '林俊杰' },
    { id: 'ent-08', category: 'entertainment', civilian: '抖音', undercover: '小红书' },
    { id: 'ent-09', category: 'entertainment', civilian: '麻将', undercover: '斗地主' },
    { id: 'ent-10', category: 'entertainment', civilian: '孙悟空', undercover: '哪吒' },
    { id: 'ent-11', category: 'entertainment', civilian: '柯南', undercover: '福尔摩斯' },
    { id: 'ent-12', category: 'entertainment', civilian: '游乐园', undercover: '动物园' },
    { id: 'ent-13', category: 'entertainment', civilian: '露营', undercover: '野餐' },
    { id: 'ent-14', category: 'entertainment', civilian: 'B站', undercover: '微博' },

    // 🔥 熟人微醺高能 (14)
    { id: 'sp-01', category: 'spicy', civilian: '暧昧', undercover: '暗恋' },
    { id: 'sp-02', category: 'spicy', civilian: '前任', undercover: '初恋' },
    { id: 'sp-03', category: 'spicy', civilian: '海王', undercover: '舔狗' },
    { id: 'sp-04', category: 'spicy', civilian: '表白', undercover: '求婚' },
    { id: 'sp-05', category: 'spicy', civilian: '相亲', undercover: '约会' },
    { id: 'sp-06', category: 'spicy', civilian: '备胎', undercover: '男闺蜜' },
    { id: 'sp-07', category: 'spicy', civilian: '恋爱脑', undercover: '社恐' },
    { id: 'sp-08', category: 'spicy', civilian: '发酒疯', undercover: '断片' },
    { id: 'sp-09', category: 'spicy', civilian: '撒娇', undercover: '吃醋' },
    { id: 'sp-10', category: 'spicy', civilian: '冷战', undercover: '分手' },
    { id: 'sp-11', category: 'spicy', civilian: '朋友圈分组', undercover: '拉黑' },
    { id: 'sp-12', category: 'spicy', civilian: '社死', undercover: '尴尬' },
    { id: 'sp-13', category: 'spicy', civilian: '土味情话', undercover: '彩虹屁' },
    { id: 'sp-14', category: 'spicy', civilian: '一见钟情', undercover: '日久生情' },

    // 💼 职场社畜 (13)
    { id: 'wk-01', category: 'work', civilian: '摸鱼', undercover: '带薪拉屎' },
    { id: 'wk-02', category: 'work', civilian: '加班', undercover: '出差' },
    { id: 'wk-03', category: 'work', civilian: '年终奖', undercover: '加班费' },
    { id: 'wk-04', category: 'work', civilian: 'PPT', undercover: 'Excel' },
    { id: 'wk-05', category: 'work', civilian: '画大饼', undercover: 'PUA' },
    { id: 'wk-06', category: 'work', civilian: '团建', undercover: '年会' },
    { id: 'wk-07', category: 'work', civilian: '请假', undercover: '旷工' },
    { id: 'wk-08', category: 'work', civilian: '辞职', undercover: '裁员' },
    { id: 'wk-09', category: 'work', civilian: '实习生', undercover: '管培生' },
    { id: 'wk-10', category: 'work', civilian: '钉钉', undercover: '企业微信' },
    { id: 'wk-11', category: 'work', civilian: '内卷', undercover: '躺平' },
    { id: 'wk-12', category: 'work', civilian: '周报', undercover: '复盘' },
    { id: 'wk-13', category: 'work', civilian: '老板', undercover: '甲方' },

    // 🏡 生活日常 (14)
    { id: 'lf-01', category: 'life', civilian: '微信', undercover: 'QQ' },
    { id: 'lf-02', category: 'life', civilian: '空调', undercover: '电风扇' },
    { id: 'lf-03', category: 'life', civilian: '高铁', undercover: '飞机' },
    { id: 'lf-04', category: 'life', civilian: '口红', undercover: '润唇膏' },
    { id: 'lf-05', category: 'life', civilian: '猫', undercover: '狗' },
    { id: 'lf-06', category: 'life', civilian: '外卖', undercover: '快递' },
    { id: 'lf-07', category: 'life', civilian: '充电宝', undercover: '数据线' },
    { id: 'lf-08', category: 'life', civilian: '墨镜', undercover: '近视眼镜' },
    { id: 'lf-09', category: 'life', civilian: '健身房', undercover: '游泳馆' },
    { id: 'lf-10', category: 'life', civilian: '酒店', undercover: '民宿' },
    { id: 'lf-11', category: 'life', civilian: '口罩', undercover: '围巾' },
    { id: 'lf-12', category: 'life', civilian: '洗衣机', undercover: '烘干机' },
    { id: 'lf-13', category: 'life', civilian: '香水', undercover: '花露水' },
    { id: 'lf-14', category: 'life', civilian: '耳机', undercover: '音响' }
  ];

  function shuffleArray(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function getRecommendedSetup(playerCount) {
    var n = Math.max(3, Math.min(12, Number(playerCount) || 4));
    if (n <= 5) return { undercoverCount: 1, blankCount: 0 };
    if (n <= 8) return { undercoverCount: 2, blankCount: 0 };
    return { undercoverCount: 2, blankCount: 1 };
  }

  function pickLocalWordPair(category, usedKeys) {
    var used = new Set(Array.isArray(usedKeys) ? usedKeys : []);
    var pool = WORD_BANK.filter(function (item) {
      return !category || category === 'all' || item.category === category;
    });
    if (pool.length === 0) pool = WORD_BANK.slice();

    var fresh = pool.filter(function (item) {
      var k1 = item.civilian + '|' + item.undercover;
      var k2 = item.undercover + '|' + item.civilian;
      return !used.has(k1) && !used.has(k2) && !used.has(item.id);
    });
    if (fresh.length === 0) fresh = pool;

    var chosen = fresh[Math.floor(Math.random() * fresh.length)];
    var swap = Math.random() < 0.5;
    return {
      id: chosen.id,
      category: chosen.category,
      civilianWord: swap ? chosen.undercover : chosen.civilian,
      undercoverWord: swap ? chosen.civilian : chosen.undercover,
      source: 'bank'
    };
  }

  function evaluateOutcome(participants) {
    var alive = participants.filter(function (p) { return p.alive; });
    var aliveCivilians = alive.filter(function (p) { return p.role === 'civilian'; });
    var aliveUndercovers = alive.filter(function (p) { return p.role === 'undercover'; });
    var aliveBlanks = alive.filter(function (p) { return p.role === 'blank'; });
    var totalPlayers = participants.length;
    var totalUndercovers = participants.filter(function (p) { return p.role === 'undercover'; }).length;

    if (aliveUndercovers.length === 0 && aliveBlanks.length === 0) {
      return {
        winner: 'civilian',
        reason: '所有卧底与白板已被成功揪出，平民阵营获胜！'
      };
    }

    if (aliveUndercovers.length === 0 && aliveBlanks.length > 0) {
      if (alive.length <= 2 || aliveBlanks.length >= aliveCivilians.length) {
        return {
          winner: 'blank',
          reason: '白板成功伪装到最后，逆天翻盘获胜！'
        };
      }
    }

    if (aliveUndercovers.length > 0) {
      if (alive.length <= 2 || aliveUndercovers.length >= aliveCivilians.length) {
        return {
          winner: 'undercover',
          reason: '卧底潜伏至终局并反客为主，卧底阵营获胜！'
        };
      }
      if (totalPlayers >= 6 && totalUndercovers === 1 && alive.length <= 3 && aliveBlanks.length === 0) {
        return {
          winner: 'undercover',
          reason: '大局仅剩 3 人而卧底依然屹立不倒，卧底阵营获胜！'
        };
      }
    }

    return null;
  }

  return {
    CATEGORIES: CATEGORIES,
    WORD_BANK: WORD_BANK,
    shuffleArray: shuffleArray,
    getRecommendedSetup: getRecommendedSetup,
    pickLocalWordPair: pickLocalWordPair,
    evaluateOutcome: evaluateOutcome
  };
});
