/**
 * Web Audio API 合成温润木质棋子音效 + 可选中文语音播报
 * 零外部音频文件依赖，浏览器不支持或静音时安全跳过
 */

class SoundManager {
  constructor() {
    this.enabled = true;
    this.voiceEnabled = true;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  woodTap(freq = 280, duration = 0.08, gainVal = 0.24, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(58, freq * 0.35), t + duration);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(gainVal, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.01);
  }

  playSelect() {
    this.woodTap(460, 0.04, 0.1);
  }

  playMove() {
    this.woodTap(305, 0.08, 0.24);
    this.woodTap(610, 0.035, 0.085);
  }

  playCapture() {
    this.woodTap(185, 0.13, 0.34, 0);
    this.woodTap(510, 0.05, 0.16, 0);
  }

  playUndo() {
    this.woodTap(340, 0.05, 0.13, 0);
    this.woodTap(250, 0.06, 0.12, 0.05);
  }

  playCheck() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.06;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.09);
      gain.gain.setValueAtTime(0.001, t + idx * 0.09);
      gain.gain.linearRampToValueAtTime(0.15, t + idx * 0.09 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.3);
    });
  }

  playWin() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.08;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.11);
      gain.gain.setValueAtTime(0.001, t + idx * 0.11);
      gain.gain.linearRampToValueAtTime(0.17, t + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.11 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.11);
      osc.stop(t + idx * 0.11 + 0.45);
    });
  }

  playLose() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.08;
    [440, 392, 329.63].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.14);
      gain.gain.setValueAtTime(0.001, t + idx * 0.14);
      gain.gain.linearRampToValueAtTime(0.14, t + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.14 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.14);
      osc.stop(t + idx * 0.14 + 0.4);
    });
  }

  playDraw() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.08;
    [440, 523.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.12);
      gain.gain.setValueAtTime(0.001, t + idx * 0.12);
      gain.gain.linearRampToValueAtTime(0.12, t + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.12 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.12);
      osc.stop(t + idx * 0.12 + 0.34);
    });
  }

  speak(text) {
    if (!text || !this.enabled || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 0.95;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {
      // 忽略语音播报不可用的情况
    }
  }
}

export const sound = new SoundManager();
