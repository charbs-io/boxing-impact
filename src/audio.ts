export type Blow = {
  side: -1 | 1;
  x: number;
  weight: number;
  outward: readonly [number, number, number];
  approach: number;
};

export class FightAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private room?: ConvolverNode;
  private muffle?: BiquadFilterNode;
  private output?: GainNode;
  enabled = false;

  toggle() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      const master = (this.master = ctx.createGain());
      master.gain.value = 0;

      const guard = ctx.createWaveShaper();
      const curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / 1024 - 1) * 2.5;
        const level = Math.abs(x);
        curve[i] =
          Math.sign(x) * (level < 0.6 ? level : 0.6 + 0.34 * Math.tanh((level - 0.6) / 0.34));
      }
      guard.curve = curve;
      guard.oversample = "2x";
      const trim = (this.output = ctx.createGain());
      trim.gain.value = 0.4;

      const muffle = (this.muffle = ctx.createBiquadFilter());
      muffle.type = "lowpass";
      muffle.frequency.value = 20000;
      muffle.Q.value = 0.5;
      master.connect(muffle).connect(trim).connect(guard).connect(ctx.destination);
      const room = (this.room = ctx.createConvolver());
      const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.25, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const channel = impulse.getChannelData(ch);
        for (let i = 1000; i < channel.length; i++) {
          channel[i] = (Math.random() * 2 - 1) * (1 - i / channel.length) ** 4;
        }
      }
      room.buffer = impulse;
      const mix = ctx.createGain();
      mix.gain.value = 0.37;
      room.connect(mix).connect(master);
      const noise = (this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate));
      const signal = noise.getChannelData(0);
      for (let i = 0; i < signal.length; i++) signal[i] = Math.random() * 2 - 1;
    }
    this.enabled = !this.enabled;
    void this.context.resume();
    this.master!.gain.setTargetAtTime(this.enabled ? 0.7 : 0, this.context.currentTime, 0.012);
  }

  stun(level: number) {
    if (!this.enabled || !this.context) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const cutoff = this.muffle!.frequency;
    cutoff.cancelScheduledValues(now);
    cutoff.setValueAtTime(Math.min(cutoff.value, 16000), now);
    cutoff.exponentialRampToValueAtTime(2600 - 2000 * level, now + 0.07);
    cutoff.setTargetAtTime(20000, now + 0.3 + 0.7 * level, 0.7 + 1.1 * level);

    for (const [freq, share] of [
      [5230, 1],
      [5262, 0.55],
    ]) {
      const tone = ctx.createOscillator();
      tone.frequency.value = freq;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.045 * level * share, now + 0.16);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.6 + 2.6 * level);
      tone.connect(envelope).connect(this.output!);
      tone.start(now);
      tone.stop(now + 1.7 + 2.6 * level);
    }
  }

  play(sound: "swing" | "land", rate: number, move: Blow, variation: number, wet = 0) {
    if (!this.enabled || !this.context) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const stretch = 1 / Math.sqrt(rate);
    const pitch = (1.025 - (move.weight - 1) * 0.74 + variation * 0.049) * Math.pow(rate, 0.32);
    const stereo = ctx.createStereoPanner();
    const side = move.side;
    stereo.pan.setValueAtTime(sound === "swing" ? side * 0.61 : move.x / 1160, now);
    stereo.pan.linearRampToValueAtTime(
      sound === "swing" ? move.x / 1160 : 0,
      now + 0.158 * stretch,
    );
    stereo.connect(this.master!);
    stereo.connect(this.room!);
    const feed = (node: AudioNode, delay: number, peak: number, attack: number, tail: number) => {
      const t = now + delay * stretch;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, t);
      envelope.gain.linearRampToValueAtTime(peak, t + attack * stretch);
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + (attack + tail) * stretch);
      node.connect(envelope);
      envelope.connect(stereo);
    };
    const burst = (freq: number, amount: number, rise: number, decay: number, delay = 0) => {
      const source = ctx.createBufferSource();
      source.buffer = this.noise!;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq * pitch;
      filter.Q.value = 0.87;
      source.connect(filter);
      feed(filter, delay, amount, rise, decay);
      source.start(now + delay * stretch, Math.random() * 0.28, (rise + decay) * stretch);
    };
    if (sound === "swing") {
      const width = 0.72 + 0.47 * Math.abs(move.outward[0]);
      const time = Math.min(0.144, move.approach * 0.64) / stretch / rate;
      burst(550, 0.215 * width, time, 0.19);
      burst(1380, 0.06 * width, time * 1.1, 0.138);
      return;
    }
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(153 * pitch, now);
    thump.frequency.exponentialRampToValueAtTime(50 * pitch, now + 0.082 * stretch);
    feed(thump, 0, 0.72 * move.weight, 0.004, 0.25);
    thump.start(now);
    thump.stop(now + 0.27 * stretch);
    burst(170, 0.93, 0.002, 0.33);
    burst(790, 0.9, 0.001, 0.139);
    burst(3570, 0.62 + move.outward[2] * 0.2, 0.001, 0.081);
    burst(1450, 0.27, 0.003, 0.093, 0.024);
    burst(630, 0.18, 0.069, 0.415, 0.073);

    burst(2350, 0.62 + 0.4 * wet, 0.0008, 0.05);
    burst(5200, 0.55 * move.weight, 0.0004, 0.016);

    if (move.weight > 1.05) {
      const knock = ctx.createOscillator();
      knock.type = "triangle";
      knock.frequency.setValueAtTime(410 * pitch, now);
      knock.frequency.exponentialRampToValueAtTime(240 * pitch, now + 0.03 * stretch);
      feed(knock, 0.001, 0.16 * (move.weight - 0.9), 0.0015, 0.05);
      knock.start(now);
      knock.stop(now + 0.07 * stretch);
    }

    if (move.weight > 0.95) {
      burst(760, 0.13 * move.weight, 0.018, 0.15, 0.022);
      burst(1650, 0.07 * move.weight, 0.014, 0.11, 0.026);
    }

    const ticks = Math.round(3 + 10 * wet);
    for (let i = 0; i < ticks && wet > 0.05; i++)
      burst(
        4200 + 2600 * Math.random(),
        (0.12 + 0.3 * Math.random()) * wet,
        0.0005,
        0.014,
        0.002 + 0.03 * Math.random() ** 1.6,
      );
  }
}
