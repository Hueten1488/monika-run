'use strict';

// Distances are in 10 m units. Timing windows never depend on the aspect ratio.
const course = (() => {
  const finish = 250, recovery = 30, jumpPeriod = .83;
  const pace = x => .96 + .46*Math.min(1,x/33) + .43*Math.min(1,x/finish);
  const height = remaining => {
    const u = remaining/jumpPeriod;
    return 4*u*(1-u);
  };
  function obstacle(x, previous, rng=Math.random) {
    const speed = pace(x), level = Math.min(1,x/135);
    const roll = rng();
    // Introduce each new shape on its own before mixing it into a sequence.
    let kind = 'water';
    if (x>=10) {
      if (previous<10) kind = 'hurdle';
      else if (x>=25 && previous<25) kind = 'bee';
      else if (x>=40 && previous<40) kind = 'double';
      else if (x>=25 && roll<.18) kind = 'bee';
      else if (x>=40 && roll>.72) kind = 'double';
      else if (roll>.37) kind = 'hurdle';
    }
    const introduction = (previous<10 && x>=10) || (previous<25 && x>=25) || (previous<40 && x>=40);
    let span, clearance;
    if (kind==='bee') {
      span=.25; clearance=.34;
    } else if (kind==='hurdle') {
      span=.18+.045*level;
      clearance=.44+.24*level+.025*rng();
    } else if (kind==='double') {
      span=.445+.11*level+.03*rng(); clearance=.115;
    } else {
      span=.26+.19*level+.085*rng(); clearance=.115;
    }
    const gap = x<10 ? 1.77+rng()*.43 :
      introduction ? 1.64 : .954+.54*(1-level)**2 + (rng()<.34 ? .38 : 0)+rng()*.23;
    return {kind,x,span:span*speed,clearance,next:x+gap*speed,introduction};
  }
  // Every layout offers the same number of treats, including the three at the start.
  const totalTreats = 600;
  function layout(rng=Math.random) {
    const track=[];
    let previous=0;
    for(let x=2.35; x<finish-1.6;) {
      const item=obstacle(x,previous,rng);
      track.push(item);
      previous=x;
      x=item.next;
    }
    const perObstacle=(totalTreats-3)/track.length;
    track.forEach((item,i)=>{
      item.count=Math.round((i+1)*perObstacle)-Math.round(i*perObstacle);
    });
    return track;
  }
  function better(meters,treats,bestMeters,bestTreats) {
    return meters>bestMeters || (meters===finish*10 && meters===bestMeters &&
      (treats??-1)>(bestTreats??-1));
  }
  function hit(item,travel,lift) {
    if (Math.abs(item.x-travel)>item.span/2) return false;
    return item.kind==='bee' ? lift>item.clearance : lift<item.clearance;
  }
  return {finish,recovery,jumpPeriod,pace,height,obstacle,hit,totalTreats,layout,better};
})();
if(typeof module!=='undefined') module.exports=course;
