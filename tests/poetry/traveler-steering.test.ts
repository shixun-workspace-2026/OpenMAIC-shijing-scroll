import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, LineCurve3, Vector3 } from 'three';
import {
  buildTravelerSteering, sampleTravelerSteering, smoothTravelerSpeed,
  travelerBendSpeed, turnTravelerHeading, wrappedAngle,
} from '@/lib/poetry/traveler-steering';
import { travelerDirection, TRAVELER_DIRECTIONS } from '@/lib/poetry/traveler-motion';

const point = (x: number, z: number) => new Vector3(x, 0, z);

describe('traveler steering on water and land', () => {
  it.each([false, true])('keeps straight travel unchanged and safely handles endpoints and a zero-length stop (boat=%s)', (boat) => {
    const profile=buildTravelerSteering(new LineCurve3(point(0,0),point(20,0)),boat);
    for(const t of [-1,0,.4,1,2]){
      const sample=sampleTravelerSteering(profile,t);
      expect(sample.heading).toBeCloseTo(Math.PI/2);
      expect(travelerBendSpeed(sample.bend,boat)).toBe(1);
    }
    const stationary=buildTravelerSteering(new LineCurve3(point(2,3),point(2,3)),boat);
    expect(sampleTravelerSteering(stationary,.5)).toEqual({heading:Math.PI/2,bend:0});
    expect(turnTravelerHeading(null,Math.PI/2,0,boat)).toBeCloseTo(Math.PI/2);
    expect(turnTravelerHeading(0,1,0,boat)).toBe(0);
  });

  it.each([false,true])('uses a distance window independent of total route length and detects bends before the corner (boat=%s)', (boat) => {
    // Same corner at world distance 10, a different length of straight road after it.
    const route=(end:number)=>({
      getLength:()=>10+end,
      getPointAt:(t:number)=>{const d=t*(10+end);return d<=10?point(d,0):point(10,d-10);},
    });
    const short=buildTravelerSteering(route(10),boat);
    const long=buildTravelerSteering(route(50),boat);
    expect(short.lookDistance).toBe(long.lookDistance);
    const distance=10-short.lookDistance*.5;
    const a=sampleTravelerSteering(short,distance/20);
    const b=sampleTravelerSteering(long,distance/60);
    expect(a.bend).toBeGreaterThan(.1);
    expect(a.heading).toBeCloseTo(b.heading,1);
    expect(travelerBendSpeed(a.bend,boat)).toBeLessThan(1);
    const tiny=buildTravelerSteering(route(.01),boat);
    expect(sampleTravelerSteering(tiny,1).heading).toBeTypeOf('number');
  });

  it('detects both turns in an S-curve and leaves the actual path untouched', () => {
    const curve=new CatmullRomCurve3([point(0,0),point(2,0),point(2.3,1),point(3,1),point(3.4,0),point(6,0)],false,'centripetal');
    const before=curve.getSpacedPoints(50).map(p=>p.toArray());
    const profile=buildTravelerSteering(curve,true);
    expect(Math.max(...profile.bends.slice(0,profile.bends.length/2))).toBeGreaterThan(.4);
    expect(Math.max(...profile.bends.slice(profile.bends.length/2))).toBeGreaterThan(.4);
    expect(curve.getSpacedPoints(50).map(p=>p.toArray())).toEqual(before);
    // A long height change doesn't introduce a spurious turn on a straight map heading.
    const hill=new LineCurve3(new Vector3(0,0,0),new Vector3(20,80,0));
    expect(sampleTravelerSteering(buildTravelerSteering(hill,false),.5).heading).toBeCloseTo(Math.PI/2);
  });

  it.each([false,true])('turns through adjacent views rather than snapping across 180 degrees (boat=%s)', (boat) => {
    let yaw=0;
    let facing:typeof TRAVELER_DIRECTIONS[number]='s';
    const seen=new Set([facing]);
    const dt=1/60;
    for(let i=0;i<120;i++){
      const next=turnTravelerHeading(yaw,Math.PI,dt,boat);
      expect(Math.abs(wrappedAngle(next-yaw))).toBeLessThanOrEqual((boat?240:360)*Math.PI/180*dt+1e-9);
      const direction=travelerDirection(Math.sin(next),Math.cos(next),0,1,facing);
      const jump=Math.abs(TRAVELER_DIRECTIONS.indexOf(direction)-TRAVELER_DIRECTIONS.indexOf(facing));
      expect(Math.min(jump,8-jump)).toBeLessThanOrEqual(1);
      facing=direction;seen.add(direction);yaw=next;
    }
    expect(Math.abs(wrappedAngle(yaw-Math.PI))).toBeLessThan(.001);
    expect(seen.size).toBe(5);
  });

  it('crosses the signed angle boundary by the short turn and maintains camera-relative views', () => {
    const deg=Math.PI/180;
    const next=turnTravelerHeading(179*deg,-179*deg,.05,true);
    expect(Math.abs(wrappedAngle(next-179*deg))).toBeLessThan(2*deg);
    expect(next).toBeGreaterThan(179*deg);
    const worldYaw=Math.PI/2;
    expect(travelerDirection(Math.sin(worldYaw),Math.cos(worldYaw),0,1,'e')).toBe('e');
    expect(travelerDirection(Math.sin(worldYaw),Math.cos(worldYaw),0,-1,'w')).toBe('w');
  });

  it('brakes boats gently through bends and smoothly recovers without stopping or overshooting', () => {
    const boat=travelerBendSpeed(Math.PI,true),land=travelerBendSpeed(Math.PI,false);
    expect(boat).toBeCloseTo(.82);expect(land).toBeCloseTo(.76);
    let speed=1;
    for(let i=0;i<20;i++){
      const next=smoothTravelerSpeed(speed,boat,.02);
      expect(next).toBeLessThan(speed);expect(next).toBeGreaterThan(boat);speed=next;
    }
    for(let i=0;i<80;i++){
      const next=smoothTravelerSpeed(speed,1,.02);
      expect(next).toBeGreaterThan(speed);expect(next).toBeLessThan(1);speed=next;
    }
    expect(speed).toBeGreaterThan(.99);
    expect(smoothTravelerSpeed(speed,boat,0)).toBe(speed);
    expect(smoothTravelerSpeed(speed,boat,-1)).toBe(speed);
  });
});
