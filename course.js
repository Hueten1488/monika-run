'use strict';

// World units are 10 m. Obstacle widths and jump windows are measured in seconds.
const course = (() => {
  const length=250, legs=4, finish=length*legs, sprint=finish-30;
  const jumpPeriod=.82, slidePeriod=.66, secondTap=.18;
  // Each leg ramps continuously from the old starting speed to its maximum.
  const initial=1.144, peak=4.064, slope=(peak-initial)/length;
  const legAt=x=>Math.min(legs-1,Math.floor(x/length));
  const pace=x=>initial+slope*(x-length*legAt(x));
  const doubleSeconds=30, treatsPerLeg=600, doubleTreats=150;
  const totalTreats=treatsPerLeg*legs;
  const jetSeconds=5, jetSpeed=4;
  const magnetSeconds=15;
  const clockSeconds=10, clockSpeed=.5;
  // Count down in real play time, but scale the whole simulation together.
  function clockStep(dt,remaining){
    const slowed=Math.min(dt,remaining);
    const left=remaining-slowed;
    return {dt:dt-slowed*(1-clockSpeed),left:left<1e-8 ? 0 : left};
  }
  // Analytic travel time for dx/dt = initial + slope*x within each leg.
  const legSeconds=Math.log(peak/initial)/slope;
  function timeAt(x){
    const leg=legAt(x);
    return leg*legSeconds+Math.log1p(slope*(x-leg*length)/initial)/slope;
  }
  function positionAt(t) {
    const leg=Math.min(legs-1,Math.floor(t/legSeconds));
    return leg*length+initial*Math.expm1(slope*(t-leg*legSeconds))/slope;
  }
  const sprintTime=timeAt(length-30), finishTime=legSeconds;
  const sprintGap=.92, sprintFirst=sprintTime+.50;
  const parabola=u=>u<=0 || u>=1 ? 0 : 4*u*(1-u);
  function height(remaining,boostAt=0) {
    const elapsed=jumpPeriod-remaining;
    const kick=boostAt ? .665*parabola((elapsed-boostAt)/(jumpPeriod-boostAt)) : 0;
    return parabola(elapsed/jumpPeriod)+kick;
  }
  // Give each control its own stretch of road before combining them.
  const lessons=[[8,'hurdle'],[14,'bee'],[21,'stack'],[33,'gate'],[48,'ball'],[62,'double']]
    .map(([x,kind])=>({t:timeAt(x),kind}));
  function obstacle(t,kind,rng,introduction=false,combo=false) {
    const x=positionAt(t), level=Math.min(1,x/210);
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
    return {kind,x,t,span:duration*pace(x),clearance,introduction,combo};
  }
  function distribute(items,count) {
    const each=count/items.length;
    items.forEach((item,i)=>{
      item.count=Math.round((i+1)*each)-Math.round(i*each);
    });
  }
  // Schedule the longer bonuses first. A jet covers 20 normal seconds,
  // while a clock covers five. Both must end before the final combinations.
  const slots=[], slotsPerSecond=25;
  for(let i=Math.ceil(17.75*slotsPerSecond);i/slotsPerSecond<sprintTime-1.6;i++) {
    const t=i/slotsPerSecond;
    if(lessons.every(l=>Math.abs(l.t-t)>2.35)) slots.push(t);
  }
  const flight=jetSeconds*jetSpeed, slow=clockSeconds*clockSpeed;
  const firstItemAfterGate=timeAt(35), lastLifeItem=timeAt(210), firstJet=timeAt(70);
  const jets=slots.filter(t=>t>=firstJet && t+flight<sprintTime-1.6);
  const flightsFor=note=>jets.filter(t=>t>note+doubleSeconds+2.2 || t+flight+2.9<note);
  const notes=slots.filter(t=>t>=firstItemAfterGate && t+doubleSeconds<sprintTime-.6 && flightsFor(t).length);
  // A late banknote may remain active in the sprint. Expire it between
  // bone arcs so the same 150 bones always count twice, even at 30 fps.
  for(let t=sprintFirst+sprintGap/2;t<finishTime-.6;t+=sprintGap) {
    if(flightsFor(t-doubleSeconds).length) notes.push(t-doubleSeconds);
  }
  function planLeg(rng,leg) {
    const pick=list=>list[Math.floor(rng()*list.length)];
    const note=pick(notes), expiry=note+doubleSeconds;
    const jet=pick(flightsFor(note)), landing=jet+flight;
    const outsideFlight=t=>t<jet-3.1 || t>landing+3.1;
    const clocks=slots.filter(t=>t+slow<sprintTime-.5 &&
      (t+slow<jet-.4 || t>landing+2.9) && (t+slow<note-.4 || t>expiry+.4));
    const apart=(a,b)=>Math.abs(a-b)>3.1;
    const separate=(c,m)=>c+slow<m-.4 || c>m+magnetSeconds+.4;
    const magnet=pick(slots.filter(t=>t>=firstItemAfterGate && t+magnetSeconds<sprintTime-.5 &&
      apart(t,note) && (t+magnetSeconds<jet-2 || t>landing+2.9) &&
      clocks.some(c=>separate(c,t))));
    const clock=pick(clocks.filter(c=>separate(c,magnet)));
    const spots=slots.filter(t=>t>=firstItemAfterGate && t<=lastLifeItem && outsideFlight(t) &&
      lessons.every(l=>apart(l.t,t)) && [note,magnet,clock].every(other=>apart(other,t)));
    const shield=pick(spots), heart=pick(spots.filter(t=>apart(t,shield)));
    const pickups=[note,jet,magnet,clock,shield,heart];
    const clear=t=>pickups.every(p=>Math.abs(t-p)>1.15) && Math.abs(t-landing)>1.45 &&
      Math.abs(t-expiry)>.56 && Math.abs(t-magnet-magnetSeconds)>.56;
    const track=[];
    const add=(t,kind,combo=false)=>track.push(obstacle(t,kind,rng,false,combo));
    const jumpKind=()=>pick(['hurdle','water','ball','double']);
    const pool=['water'];
    let t=timeAt(2.35);
    for(const lesson of lessons) {
      while(t<lesson.t-1.45) {
        if(clear(t)) add(t,pick(pool));
        t+=1.36+rng()*.26;
      }
      track.push(obstacle(lesson.t,lesson.kind,rng,true));
      pool.push(lesson.kind);
      t=lesson.t+1.55;
    }
    // Reserve all three positions together. Never split a combination
    // with an item, a landing or the transition into the final 300 m.
    const trio=()=>pick([[jumpKind(),'gate','stack'],['stack','gate',jumpKind()],
      ['gate','stack',jumpKind()],[jumpKind(),'gate',jumpKind()]]);
    const limit=sprintFirst-1;
    while(t<limit) {
      if(!clear(t)) {t+=.2;continue}
      const gap=t<timeAt(100) ? 1.03 : t<timeAt(150) ? .98 : .93;
      if(t+2*gap<limit && clear(t+gap) && clear(t+2*gap)) {
        const kinds=trio();
        kinds.forEach((kind,i)=>add(t+i*gap,kind,true));
        t+=2*gap;
      } else {
        const last=track[track.length-1].kind;
        add(t,pick(pool.filter(kind=>kind!==last)));
      }
      t+=gap+.07+rng()*.16;
    }
    const final=[jumpKind(),'gate','stack',...trio(),jumpKind(),'gate'];
    final.forEach((kind,i)=>add(sprintFirst+i*sprintGap,kind,true));
    const inside=item=>item.t>note && item.t<expiry;
    distribute(track.filter(inside),doubleTreats);
    distribute(track.filter(item=>!inside(item)),treatsPerLeg-(leg===0?3:0)-doubleTreats);
    return {track,noteX:positionAt(note),jetX:positionAt(jet),magnetX:positionAt(magnet),
      shieldX:positionAt(shield),heartX:positionAt(heart),clockX:positionAt(clock)};
  }
  function layout(rng=Math.random){
    const track=[],bonuses=[];
    for(let leg=0;leg<legs;leg++){
      const {track:part,...pickups}=planLeg(rng,leg);
      for(const item of part){
        item.x+=leg*length;
        item.t+=leg*legSeconds;
        if(leg) item.introduction=false;
        track.push(item);
      }
      for(const key of Object.keys(pickups)) pickups[key]+=leg*length;
      bonuses.push(pickups);
    }
    return {track,bonuses};
  }
  function landedStreak({flipStart,flipStreak,jumpHit,magnetPickup}) {
    if(jumpHit) return 0;
    if(flipStart) return flipStreak+1;
    return magnetPickup ? flipStreak : 0;
  }
  function activeStreak(run) {
    return run.flipStart ? landedStreak(run) : run.flipStreak;
  }
  function jetActive({jetUntil,time}) {
    return jetUntil>time+1e-8;
  }
  function magnetActive({magnetUntil,time}) {
    return magnetUntil>time+1e-8;
  }
  function boneValue(run) {
    const {flipStart,flipStreak=0,doubleUntil,time}=run;
    const automatic=jetActive(run) || magnetActive(run);
    const multiplier=flipStart ? 2+flipStreak : automatic ? 1+flipStreak : 1;
    return Math.min(5,multiplier)*(time<doubleUntil ? 2 : 1);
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
    const x=positionAt(item.t+elapsed-(high ? .45 : jumpPeriod/2));
    const y=item.kind==='gate' || item.kind==='bee' ? 0 : height(jumpPeriod-elapsed,high?secondTap:0);
    return {x,y};
  }
  function canCollect(seconds,liftDifference) {
    return Math.abs(seconds-.018)<.058 && Math.abs(liftDifference)<.245;
  }
  return {finish,sprint,length,legs,legAt,timeAt,doubleSeconds,doubleTreats,jetSeconds,jetSpeed,magnetSeconds,clockSeconds,clockSpeed,clockStep,
    jumpPeriod,slidePeriod,secondTap,pace,height,obstacle,hit,totalTreats,layout,trail,better,canCollect,
    boneValue,landedStreak,activeStreak,jetActive,magnetActive};
})();
if(typeof module!=='undefined') module.exports=course;
