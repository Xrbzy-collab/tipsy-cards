(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TipsyGames = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var GAMES = [
    {
      id: 'tipsy-cards',
      name: '小姐牌',
      icon: '🃏',
      status: 'live',
      players: '2~24 人',
      tag: '扑克酒局',
      accent: 'brass',
      desc: '52 张标准牌、3D 翻牌、动态状态记账、云端规则广场与多人扫码联机。'
    },
    {
      id: 'werewolf',
      name: '狼人杀',
      icon: '🐺',
      status: 'soon',
      players: '6~12 人',
      tag: '身份推理',
      accent: 'rose',
      desc: '预留入口 · 即将上线'
    },
    {
      id: 'avalon',
      name: '阿瓦隆',
      icon: '⚔️',
      status: 'live',
      players: '5~10 人',
      tag: '阵营博弈',
      accent: 'ice',
      desc: '免闭眼私发身份与视野、暗投表决、秘密出任务与终局刺杀梅林。'
    },
    {
      id: 'undercover',
      name: '谁是卧底',
      icon: '🕵️',
      status: 'live',
      players: '3~12 人',
      tag: '词语推理',
      accent: 'amber',
      desc: '长按防偷看发词、单机传手机/联机暗收词、白板反杀、84 组词库与房主专属 AI 自动出词。'
    },
    {
      id: 'truth-or-dare',
      name: '真心话大冒险',
      icon: '🎲',
      status: 'soon',
      players: '2~16 人',
      tag: '破冰互动',
      accent: 'emerald',
      desc: '预留入口 · 即将上线'
    },
    {
      id: 'number-bomb',
      name: '数字炸弹',
      icon: '💣',
      status: 'soon',
      players: '2~12 人',
      tag: '快节奏',
      accent: 'berry',
      desc: '预留入口 · 即将上线'
    }
  ];

  return {
    GAMES: GAMES
  };
});
