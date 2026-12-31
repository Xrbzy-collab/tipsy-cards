(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AvalonRules = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MIN_PLAYERS = 5;
  var MAX_PLAYERS = 10;

  var TEAM_COUNTS = {
    5: { good: 3, evil: 2 },
    6: { good: 4, evil: 2 },
    7: { good: 4, evil: 3 },
    8: { good: 5, evil: 3 },
    9: { good: 6, evil: 3 },
    10: { good: 6, evil: 4 }
  };

  var MISSIONS_BY_PLAYERS = {
    5: [2, 3, 2, 3, 3],
    6: [2, 3, 4, 3, 4],
    7: [2, 3, 3, 4, 4],
    8: [3, 4, 4, 5, 5],
    9: [3, 4, 4, 5, 5],
    10: [3, 4, 4, 5, 5]
  };

  var ROLES = {
    merlin: {
      id: 'merlin',
      name: '梅林',
      team: 'good',
      icon: '🧙',
      required: true,
      toggleable: false,
      shortDesc: '知晓除莫德雷德外的所有坏人，但必须隐藏身份防止终局被刺杀。',
      visionDesc: '你可以看到所有坏人（莫德雷德除外，能看到奥伯伦）'
    },
    percival: {
      id: 'percival',
      name: '派西维尔',
      team: 'good',
      icon: '🛡️',
      required: false,
      toggleable: true,
      shortDesc: '能看到梅林与莫甘娜，需要通过发言辨别真假并掩护梅林。',
      visionDesc: '你可以看到梅林与莫甘娜（顺序随机，需自行分辨真假）'
    },
    servant: {
      id: 'servant',
      name: '忠臣',
      team: 'good',
      icon: '⚔️',
      required: false,
      toggleable: false,
      shortDesc: '亚瑟的忠臣，没有特殊视野，通过发言、投票与任务结果找出坏人。',
      visionDesc: '你没有额外视野，请通过发言与票型判断局势'
    },
    assassin: {
      id: 'assassin',
      name: '刺客',
      team: 'evil',
      icon: '🗡️',
      required: true,
      toggleable: false,
      shortDesc: '若好人先赢 3 轮任务，你有一次刺杀梅林反败为胜的机会。',
      visionDesc: '你可以认出除奥伯伦外的全部坏人队友'
    },
    morgana: {
      id: 'morgana',
      name: '莫甘娜',
      team: 'evil',
      icon: '🔮',
      required: false,
      toggleable: true,
      shortDesc: '在派西维尔视野中伪装成梅林，误导好人阵营。',
      visionDesc: '你可以认出除奥伯伦外的全部坏人队友'
    },
    mordred: {
      id: 'mordred',
      name: '莫德雷德',
      team: 'evil',
      icon: '👑',
      required: false,
      toggleable: true,
      shortDesc: '梅林看不到你的邪恶身份，是最难被察觉的潜伏领袖。',
      visionDesc: '你可以认出除奥伯伦外的全部坏人队友（梅林看不到你）'
    },
    oberon: {
      id: 'oberon',
      name: '奥伯伦',
      team: 'evil',
      icon: '🌑',
      required: false,
      toggleable: true,
      shortDesc: '孤狼坏人：看不到队友，队友也看不到你，但梅林能看到你。',
      visionDesc: '孤狼视角：看不到坏人队友，队友也看不到你'
    },
    minion: {
      id: 'minion',
      name: '爪牙',
      team: 'evil',
      icon: '💀',
      required: false,
      toggleable: false,
      shortDesc: '莫德雷德的爪牙，与坏人队友互相知晓身份并配合破坏任务。',
      visionDesc: '你可以认出除奥伯伦外的全部坏人队友'
    }
  };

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

  function getMissionRule(playerCount, roundIndex) {
    var sizes = MISSIONS_BY_PLAYERS[playerCount];
    if (!sizes || roundIndex < 0 || roundIndex >= sizes.length) {
      return null;
    }
    var failsRequired = playerCount >= 7 && roundIndex === 3 ? 2 : 1;
    return {
      round: roundIndex + 1,
      size: sizes[roundIndex],
      failsRequired: failsRequired
    };
  }

  function getMissionPlan(playerCount) {
    var sizes = MISSIONS_BY_PLAYERS[playerCount];
    if (!sizes) return [];
    return sizes.map(function (size, idx) {
      return {
        round: idx + 1,
        size: size,
        failsRequired: playerCount >= 7 && idx === 3 ? 2 : 1
      };
    });
  }

  function getDefaultRoleConfig(playerCount) {
    if (playerCount === 7) {
      return { percival: true, morgana: true, mordred: false, oberon: true };
    }
    if (playerCount === 9) {
      return { percival: true, morgana: true, mordred: true, oberon: false };
    }
    if (playerCount === 10) {
      return { percival: true, morgana: true, mordred: true, oberon: true };
    }
    return { percival: true, morgana: true, mordred: false, oberon: false };
  }

  function normalizeRoleConfig(config) {
    var raw = config && typeof config === 'object' ? config : {};
    return {
      percival: Boolean(raw.percival),
      morgana: Boolean(raw.morgana),
      mordred: Boolean(raw.mordred),
      oberon: Boolean(raw.oberon)
    };
  }

  function validateRoleConfig(playerCount, config) {
    var quota = TEAM_COUNTS[playerCount];
    if (!quota) {
      return {
        valid: false,
        error: '阿瓦隆仅支持 ' + MIN_PLAYERS + '~' + MAX_PLAYERS + ' 人开局（当前 ' + playerCount + ' 人）'
      };
    }

    var cfg = normalizeRoleConfig(config);
    var goodRoles = ['merlin'];
    if (cfg.percival) goodRoles.push('percival');
    if (goodRoles.length > quota.good) {
      return { valid: false, error: '特殊好人数量超过上限（' + quota.good + ' 人）' };
    }
    while (goodRoles.length < quota.good) {
      goodRoles.push('servant');
    }

    var evilRoles = ['assassin'];
    if (cfg.morgana) evilRoles.push('morgana');
    if (cfg.mordred) evilRoles.push('mordred');
    if (cfg.oberon) evilRoles.push('oberon');
    if (evilRoles.length > quota.evil) {
      return {
        valid: false,
        error: playerCount + ' 人局最多选择 ' + (quota.evil - 1) + ' 个额外坏人角色（当前超出 ' + (evilRoles.length - quota.evil) + ' 个）'
      };
    }
    while (evilRoles.length < quota.evil) {
      evilRoles.push('minion');
    }

    var roles = goodRoles.concat(evilRoles);
    var counts = {};
    roles.forEach(function (id) {
      counts[id] = (counts[id] || 0) + 1;
    });

    var warning = '';
    if (cfg.morgana && !cfg.percival) {
      warning = '提示：当前开启了莫甘娜但未开启派西维尔，莫甘娜的伪装技能不会触发。';
    } else if (cfg.percival && !cfg.morgana) {
      warning = '提示：当前未开启莫甘娜，派西维尔将直接认出真梅林。';
    }

    return {
      valid: true,
      config: cfg,
      goodCount: quota.good,
      evilCount: quota.evil,
      roles: roles,
      counts: counts,
      warning: warning
    };
  }

  function assignRoles(players, config) {
    if (!Array.isArray(players)) {
      return { valid: false, error: '玩家列表无效' };
    }
    var check = validateRoleConfig(players.length, config);
    if (!check.valid) return check;

    var shuffled = shuffleArray(check.roles);
    var assignments = players.map(function (player, idx) {
      return {
        id: player.id,
        name: player.name,
        seat: idx + 1,
        roleId: shuffled[idx]
      };
    });

    return {
      valid: true,
      config: check.config,
      goodCount: check.goodCount,
      evilCount: check.evilCount,
      assignments: assignments
    };
  }

  function computePlayerVision(player, allAssigned) {
    var role = ROLES[player.roleId];
    if (!role) {
      return { headline: '无视野信息', note: '', targets: [] };
    }

    if (role.id === 'merlin') {
      var visibleEvil = allAssigned
        .filter(function (other) {
          var r = ROLES[other.roleId];
          return other.id !== player.id && r && r.team === 'evil' && other.roleId !== 'mordred';
        })
        .map(function (p) {
          return { id: p.id, name: p.name, seat: p.seat };
        });
      var hasMordred = allAssigned.some(function (o) {
        return o.roleId === 'mordred';
      });
      return {
        headline: '你看到的坏人阵营（' + visibleEvil.length + ' 人）',
        note: hasMordred ? '注意：本局有莫德雷德，TA 对你隐身。' : '本局全部坏人均已在下方列出，注意隐藏身份防刺杀。',
        targets: visibleEvil
      };
    }

    if (role.id === 'percival') {
      var suspects = shuffleArray(
        allAssigned
          .filter(function (other) {
            return other.id !== player.id && (other.roleId === 'merlin' || other.roleId === 'morgana');
          })
          .map(function (p) {
            return { id: p.id, name: p.name, seat: p.seat };
          })
      );
      return {
        headline: suspects.length > 1 ? '疑似梅林（其中 1 位是莫甘娜）' : '真梅林确认',
        note:
          suspects.length > 1
            ? '顺序已随机打乱，请通过线下发言辨别真梅林并加以掩护。'
            : '本局未加入莫甘娜，下方即为真梅林。',
        targets: suspects
      };
    }

    if (role.id === 'oberon') {
      return {
        headline: '孤狼坏人（无队友视野）',
        note: '你看不到其他坏人队友，他们也看不到你；但梅林能看到你。',
        targets: []
      };
    }

    if (role.team === 'evil') {
      var mates = allAssigned
        .filter(function (other) {
          var r = ROLES[other.roleId];
          return other.id !== player.id && r && r.team === 'evil' && other.roleId !== 'oberon';
        })
        .map(function (p) {
          return { id: p.id, name: p.name, seat: p.seat };
        });
      var hasOberon = allAssigned.some(function (o) {
        return o.roleId === 'oberon';
      });
      return {
        headline: '你的坏人队友（' + mates.length + ' 人）',
        note: hasOberon ? '注意：本局还有 1 名奥伯伦未在此名单中，TA 也不知道你是队友。' : '请与队友默契配合，破坏 3 轮任务或锁定梅林。',
        targets: mates
      };
    }

    return {
      headline: '普通好人视角（无特殊视野）',
      note: '请仔细观察发言、提名和赞反票型，帮助亚瑟阵营完成 3 次任务。',
      targets: []
    };
  }

  function evaluateMission(playerCount, roundIndex, failCount) {
    var rule = getMissionRule(playerCount, roundIndex);
    var failsRequired = rule ? rule.failsRequired : 1;
    return {
      success: failCount < failsRequired,
      failsRequired: failsRequired
    };
  }

  function getAssassinTargets(assassinPlayer, allAssigned) {
    return allAssigned
      .filter(function (other) {
        if (other.id === assassinPlayer.id) return false;
        var r = ROLES[other.roleId];
        // Assassin knows all evil teammates except Oberon, so exclude known evil teammates
        if (r && r.team === 'evil' && other.roleId !== 'oberon') return false;
        return true;
      })
      .map(function (p) {
        return { id: p.id, name: p.name, seat: p.seat };
      });
  }

  return {
    MIN_PLAYERS: MIN_PLAYERS,
    MAX_PLAYERS: MAX_PLAYERS,
    TEAM_COUNTS: TEAM_COUNTS,
    MISSIONS_BY_PLAYERS: MISSIONS_BY_PLAYERS,
    ROLES: ROLES,
    shuffleArray: shuffleArray,
    getMissionRule: getMissionRule,
    getMissionPlan: getMissionPlan,
    getDefaultRoleConfig: getDefaultRoleConfig,
    normalizeRoleConfig: normalizeRoleConfig,
    validateRoleConfig: validateRoleConfig,
    assignRoles: assignRoles,
    computePlayerVision: computePlayerVision,
    evaluateMission: evaluateMission,
    getAssassinTargets: getAssassinTargets
  };
});
