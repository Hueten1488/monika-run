'use strict';

// World units are 10 m. Obstacle widths and jump windows are measured in seconds.
const course = (() => {
  const finish=250, jumpPeriod=.82, slidePeriod=.66, secondTap=.18;
  const slope=.94/finish;
  const pace=x=>1.04+.56*Math.min(1,x/33)+slope*Math.min(x,finish);
  const doubleSeconds=30, totalTreats=600, doubleTreats=150;
  const jetSeconds=5, jetSpeed=4;
  const magnetSeconds=15;
  const clockSeconds=10, clockSpeed=.5;
  // Count down in real play time, but scale the whole simulation together.
  function clockStep(dt,remaining){
    const slowed=Math.min(dt,remaining);
    const left=remaining-slowed;
    return {dt:dt-slowed*(1-clockSpeed),left:left<1e-8 ? 0 : left};
  }
  // After 330 m speed is linear in position. Solve dx/dt = pace(x).
  const advance=(x,seconds)=>x+pace(x)*Math.expm1(slope*seconds)/slope;
  const parabola=u=>u<=0 || u>=1 ? 0 : 4*u*(1-u);
  function height(remaining,boostAt=0) {
    const elapsed=jumpPeriod-remaining;
    const kick=boostAt ? .665*parabola((elapsed-boostAt)/(jumpPeriod-boostAt)) : 0;
    return parabola(elapsed/jumpPeriod)+kick;
  }
  // Give each control its own stretch of road before combining them.
  const lessons=[[8,'hurdle'],[14,'bee'],[21,'stack'],[33,'gate'],[48,'ball'],[62,'double']];
  function obstacle(x,previous,rng=Math.random,recent=[]) {
    const speed=pace(x), level=Math.min(1,x/210);
    const lesson=lessons.find(([at])=>previous<at && x>=at);
    const last=recent[recent.length-1]?.kind;
    const pool=['water',...lessons.filter(([at])=>x>=at).map(([,name])=>name)];
    if(pool.length>1 && last && (last==='stack' || last==='gate' || recent[recent.length-2]?.kind===last)) {
      pool.splice(pool.indexOf(last),1);
    }
    const kind=lesson?.[1] || pool[Math.floor(rng()*pool.length)];
    // Reserve room on either side of the first encounter.
    const intro=!!lesson;
    const teaching=lessons.some(([at])=>at>x && at-x<2*speed);
    const gap=x<8 ? 1.64+.29*rng() : intro || teaching ? 1.63 :
      .91+.52*(1-level)**2+(rng()<.23 ? .28 : 0)+rng()*.16;
    const shapes={
      water:[.32+.25*level+.04*rng(),.115],
      double:[.46+.15*level+.018*rng(),.115],
      hurdle:[.19+.062*level,.50+.268*level],
      stack:[.154+.036*level,1.19+.115*level],
      gate:[.22+.092*level,0],
      ball:[.22+.06*level,.51+.16*level],
      bee:[.27+.11*level,.27]
    };
    const [duration,clearance]=shapes[kind];
    return {kind,x,span:duration*speed,clearance,next:x+gap*speed,introduction:intro};
  }
  function distribute(items,count) {
    const each=count/items.length;
    items.forEach((item,i)=>{
      item.count=Math.round((i+1)*each)-Math.round(i*each);
    });
  }
  function layout(rng=Math.random) {
    const obstacles=[];
    let previous=0;
    for(let x=2.35; x<finish-1.6;) {
      const item=obstacle(x,previous,rng,obstacles);
      obstacles.push(item);
      previous=x;
      x=item.next;
    }
    // Replace one ordinary obstacle, leaving the lessons and their hints intact.
    // Even at 1,700 m there is time for the full bonus before the finish.
    const intros=obstacles.filter(item=>item.introduction);
    const choices=obstacles.filter(({x})=>x>=35 && x<=170 &&
      intros.every(item=>Math.abs(item.x-x)>1.8*pace(x)));
    const noteX=choices[Math.floor(rng()*choices.length)].x;
    const expiryX=advance(noteX,doubleSeconds);
    // Fly only after the lessons, with time to react to the next pickup.
    // Keep the entire flight outside the 150 doubled bones on every course.
    const flights=obstacles.filter(({x})=>{
      if(x<70) return false;
      const end=advance(x,jetSeconds*jetSpeed);
      const clear=end+2.6*pace(end);
      return clear<finish && (clear<noteX || x>expiryX+2.6*pace(expiryX));
    });
    const jetX=flights[Math.floor(rng()*flights.length)].x;
    const landing=advance(jetX,jetSeconds*jetSpeed);
    // The magnet can combine with doubled bones, but flight already collects them.
    const magnets=obstacles.filter(({x})=>{
      if(x<70 || Math.abs(x-noteX)<3*pace(noteX)) return false;
      const end=advance(x,magnetSeconds);
      return end<finish-pace(finish) &&
        (end<jetX-2*pace(jetX) || x>landing+2.6*pace(landing));
    });
    const magnetX=magnets[Math.floor(rng()*magnets.length)].x;
    const magnetEnd=advance(magnetX,magnetSeconds);
    // Sample every 5 m so even short gaps between timed bonuses are usable.
    // Ten seconds at half speed cover five seconds of the regular course.
    const clocks=[];
    for(let x=35;x<finish;x+=.5) {
      const end=advance(x,clockSeconds*clockSpeed);
      if(end>finish-.5*pace(finish)) break;
      if(intros.some(item=>Math.abs(x-item.x)<2.2*pace(x))) continue;
      if(end>=jetX-.25*pace(jetX) && x<=landing+2.6*pace(landing)) continue;
      if(end>=noteX-.25*pace(noteX) && x<=expiryX+.25*pace(expiryX)) continue;
      if(end>=magnetX-.25*pace(magnetX) && x<=magnetEnd+.25*pace(magnetEnd)) continue;
      clocks.push(x);
    }
    const clockX=clocks[Math.floor(rng()*clocks.length)];
    // Both defensive pickups need a clear jump outside the flight and other prompts.
    const spots=obstacles.filter(({x})=>x>=35 && x<=210 &&
      intros.every(item=>Math.abs(x-item.x)>3*pace(x)) &&
      Math.abs(x-clockX)>3*pace(clockX) &&
      Math.abs(x-noteX)>3*pace(noteX) && Math.abs(x-magnetX)>3*pace(magnetX) &&
      (x<jetX-3*pace(jetX) || x>landing+3*pace(landing)));
    const shieldX=spots[Math.floor(rng()*spots.length)].x;
    const hearts=spots.filter(({x})=>Math.abs(x-shieldX)>3*pace(shieldX));
    const heartX=hearts[Math.floor(rng()*hearts.length)].x;
    const track=obstacles.filter(({x})=>Math.abs(x-noteX)>1.1*pace(noteX) &&
      Math.abs(x-clockX)>1.1*pace(clockX) &&
      Math.abs(x-shieldX)>1.1*pace(shieldX) && Math.abs(x-heartX)>1.1*pace(heartX) &&
      Math.abs(x-expiryX)>.54*pace(expiryX) &&
      Math.abs(x-magnetX)>1.1*pace(magnetX) && Math.abs(x-magnetEnd)>.54*pace(magnetEnd) &&
      Math.abs(x-jetX)>1.1*pace(jetX) && Math.abs(x-landing)>1.4*pace(landing));
    const inside=item=>item.x>noteX && item.x<expiryX;
    distribute(track.filter(inside),doubleTreats);
    distribute(track.filter(item=>!inside(item)),totalTreats-3-doubleTreats);
    return {track,noteX,jetX,magnetX,shieldX,heartX,clockX};
  }
  function better(meters,treats,bestMeters,bestTreats) {
    return meters>bestMeters || (meters===finish*10 && meters===bestMeters &&
      (treats??-1)>(bestTreats??-1));
  }
  function hit(item,travel,lift,sliding=false) {
    if(Math.abs(item.x-travel)>item.span/2) return false;
    if(item.kind==='gate') return !sliding || lift>0;
    return item.kind==='bee' ? lift>item.clearance : lift<item.clearance;
  }
  // The bone trail traces the same parabola used by the running dog.
  function trail(item,i) {
    const high=item.kind==='stack';
    const elapsed=jumpPeriod*(.095+.81*i/(item.count-1));
    const dx=(elapsed-(high ? .45 : jumpPeriod/2))*pace(item.x);
    const y=item.kind==='gate' || item.kind==='bee' ? 0 : height(jumpPeriod-elapsed,high?secondTap:0);
    return {x:item.x+dx,y};
  }
  function canCollect(seconds,liftDifference) {
    return Math.abs(seconds-.018)<.058 && Math.abs(liftDifference)<.245;
  }
  return {finish,doubleSeconds,doubleTreats,jetSeconds,jetSpeed,magnetSeconds,clockSeconds,clockSpeed,clockStep,
    jumpPeriod,slidePeriod,secondTap,pace,height,obstacle,hit,totalTreats,layout,trail,better,canCollect};
})();
if(typeof module!=='undefined') module.exports=course;
