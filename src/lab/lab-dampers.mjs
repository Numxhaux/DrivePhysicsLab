import { clamp } from '../shared/core.mjs';

export const LAB_DAMPERS = Object.freeze({
  linear: { label: 'Chiziqli', description: 'Qarshilik shtok tezligiga mutanosib.' },
  digressive: { label: 'Digressiv gidravlik', description: 'Keskin zarbada klapan ochilib, qarshilik sekinroq ortadi.' },
  frequency: { label: 'Chastotaga sezgir', description: 'Tez-tez takrorlanadigan tebranishlarda aylanma klapan osmani yumshatadi.' },
  adaptive: { label: 'Adaptiv (AVS uslubi)', description: 'Har bir amortizator qarshiligini kuzovning shu burchagidagi harakatga qarab o‘zgartiradi.' },
});

export class LabDamper {
  constructor() {
    this.profile = 'linear';
    this.reset();
  }

  select(profile) {
    if (this.profile === profile) return;
    this.profile = profile;
    this.reset();
  }

  reset() {
    this.strokeDirection = 0;
    this.strokeTime = 0;
    this.valveGain = .55;
  }

  force(strokeSpeed, bodySpeed, { compression, rebound }, dt) {
    // Positive stroke speed is compression; the result is positive upward
    // on the body at the patch. Each curve dissipates relative suspension motion.
    const base = strokeSpeed >= 0 ? compression : rebound;
    if (this.profile === 'digressive') {
      const speed = Math.abs(strokeSpeed);
      const knee = .18;
      const slope = strokeSpeed >= 0 ? .32 : .42;
      const equivalentSpeed = Math.min(speed, knee) + slope * Math.max(0, speed - knee);
      return Math.sign(strokeSpeed) * base * equivalentSpeed;
    }

    if (this.profile === 'frequency') {
      // The hydraulic bypass starts open when the stroke reverses and closes
      // during a sustained stroke. A short stroke retains more bypass flow.
      const direction = Math.abs(strokeSpeed) > .001 ? Math.sign(strokeSpeed) : 0;
      this.strokeTime = direction && direction === this.strokeDirection ? this.strokeTime + dt : 0;
      this.strokeDirection = direction;
      const flow = Math.exp(-this.strokeTime / .08);
      return base * (1 - .58 * flow) * strokeSpeed;
    }

    if (this.profile === 'adaptive') {
      // Clipped skyhook: approximate a force opposing body motion while
      // keeping the commanded damping coefficient positive and bounded.
      const target = Math.abs(strokeSpeed) > .002 ? clamp(-2.2 * bodySpeed / strokeSpeed, .55, 2.2) : .55;
      this.valveGain += (target - this.valveGain) * (1 - Math.exp(-dt / .045));
      return base * this.valveGain * strokeSpeed;
    }

    return base * strokeSpeed;
  }
}
