/** Reduce fill cost only after sustained slow motion frames; restore detail once travel stops. */
export class MovingMapFrameQuality {
  private slowSeconds = 0;
  private idleSeconds = 0;
  private ratio: number;
  constructor(private readonly fullRatio: number) { this.ratio = fullRatio; }
  update(dt: number, moving: boolean, hidden = false) {
    if (hidden || dt <= 0 || !Number.isFinite(dt)) return this.ratio;
    const frameTime = Math.min(dt, .25);
    if (!moving) {
      this.slowSeconds = 0;
      this.idleSeconds += frameTime;
      if (this.idleSeconds >= .75) this.ratio = this.fullRatio;
    } else {
      this.idleSeconds = 0;
      this.slowSeconds = dt > .045 ? this.slowSeconds + frameTime : Math.max(0, this.slowSeconds - frameTime);
      if (this.slowSeconds >= 1.2) {
        this.ratio = Math.max(Math.min(1, this.fullRatio), this.ratio * .8);
        this.slowSeconds = 0;
      }
    }
    return this.ratio;
  }
}
