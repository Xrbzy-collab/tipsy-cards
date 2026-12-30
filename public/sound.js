(function (root) {
  'use strict';

  var audioCtx = null;
  var muted = false;

  function ensureContext() {
    if (muted) return null;
    try {
      var Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playTone(ctx, freq, startOffset, duration, type, volume, freqEnd) {
    var now = ctx.currentTime + (startOffset || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoiseBurst(ctx, startOffset, duration, centerFreq, volume) {
    var now = ctx.currentTime + (startOffset || 0);
    var sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    var buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;

    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq || 1400, now);
    filter.Q.setValueAtTime(1.1, now);

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.07, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  var TipsySound = {
    setMuted: function (value) {
      muted = Boolean(value);
    },
    isMuted: function () {
      return muted;
    },
    playFlip: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playNoiseBurst(ctx, 0, 0.11, 1650, 0.075);
      playTone(ctx, 320, 0.02, 0.09, 'triangle', 0.04, 180);
    },
    playShuffle: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      for (var i = 0; i < 6; i++) {
        playNoiseBurst(ctx, i * 0.055, 0.06, 1200 + i * 190, 0.055);
      }
    },
    playExclusive: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playTone(ctx, 523.25, 0.06, 0.24, 'triangle', 0.075);
      playTone(ctx, 659.25, 0.15, 0.26, 'triangle', 0.07);
      playTone(ctx, 783.99, 0.24, 0.34, 'sine', 0.085);
    },
    playConsumable: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playTone(ctx, 587.33, 0.04, 0.14, 'sine', 0.065);
      playTone(ctx, 880, 0.12, 0.22, 'triangle', 0.055);
    },
    playRedeem: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playTone(ctx, 740, 0, 0.12, 'sine', 0.055);
      playTone(ctx, 987.77, 0.07, 0.22, 'triangle', 0.065);
    },
    playCupPour: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playTone(ctx, 310, 0.04, 0.18, 'sine', 0.06, 520);
      playTone(ctx, 390, 0.18, 0.22, 'sine', 0.055, 640);
    },
    playCupDrink: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      var notes = [392, 493.88, 587.33, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        playTone(ctx, notes[i], 0.04 + i * 0.075, 0.42, i >= 3 ? 'triangle' : 'sine', 0.08);
      }
      playNoiseBurst(ctx, 0.28, 0.22, 2600, 0.04);
    },
    playUndo: function () {
      var ctx = ensureContext();
      if (!ctx) return;
      playTone(ctx, 420, 0, 0.11, 'triangle', 0.055, 250);
    }
  };

  root.TipsySound = TipsySound;
})(typeof window !== 'undefined' ? window : globalThis);
