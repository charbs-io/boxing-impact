const firstFastBudget = 1600000;

export class PlaybackQuality {
  private budget = 3600000;
  private active = false;
  private fast = false;
  private fastBudget = firstFastBudget;
  private samples = 0;
  private sum = 0;
  private skip = 0;
  private width = 0;
  private height = 0;
  private density = 1;
  private previous = 0;
  private change: (w: number, h: number, ratio: number) => void;
  constructor(apply: (w: number, h: number, ratio: number) => void) {
    this.change = apply;
  }
  private update(force = false) {
    if (!this.width || !this.height) return;
    const pixels = this.width * this.height;
    const max = this.active ? (this.fast ? this.fastBudget : this.budget) : 3600000;
    const scale = Math.min(this.density, 2, Math.sqrt(max / pixels));
    if (!force && Math.abs(this.previous - scale) < 0.018) return;
    this.previous = scale;
    this.change(this.width, this.height, scale);
    this.skip = 5;
  }
  resize(width: number, height: number, density: number) {
    this.width = width;
    this.height = height;
    this.density = density;
    this.budget = 3600000;
    this.fastBudget = firstFastBudget;
    this.samples = this.sum = 0;
    this.update(true);
  }
  playback(adapt: boolean, fast = false) {
    if (this.active === adapt && this.fast === fast) return;
    this.active = adapt;
    this.fast = fast;
    this.samples = this.sum = 0;
    this.update();
  }
  get rapid() {
    return this.active && this.fast;
  }
  observe(ms: number) {
    if (!this.active || ms < 1 || ms > 90) return;
    if (this.skip > 0) {
      this.skip--;
      return;
    }
    this.sum += ms;
    if (++this.samples < (this.fast ? 15 : 21)) return;
    const mean = this.sum / this.samples;
    this.samples = this.sum = 0;
    const rendered = this.previous ** 2 * this.width * this.height;

    const pixels = this.width * this.height;
    const floor = this.fast
      ? Math.min(1120000, Math.max(650000, 0.55 * pixels))
      : Math.min(1750000, Math.max(920000, pixels));
    if (mean > 21.6 && rendered > floor * 1.07) {
      const target = Math.max(floor, rendered * Math.max(0.41, 16.25 / mean));
      if (this.fast) {
        this.fastBudget = Math.min(this.fastBudget, target);
      } else {
        this.budget = target;
        this.update();
      }
    }
  }
}
