const test = require('node:test');
const assert = require('node:assert/strict');
const course = require('../course.js');

function generate(seed) {
  // Spread consecutive seeds over the full range of the first pickup draw.
  seed=Math.imul(seed,0x9e3779b1)>>>0;
  const rand = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
  return course.layout(rand);
}

test('Each obstacle has a safe action and punishes the wrong action',()=>{
  const seen=new Set();
  for(const item of generate(712).track) {
    seen.add(item.kind);
    const overhead=item.kind==='bee';
    const gate=item.kind==='gate';
    const stack=item.kind==='stack';
    const high=course.height(course.jumpPeriod-.45,course.secondTap);
    assert.equal(course.hit(item,item.x,0),!overhead);
    assert.equal(course.hit(item,item.x,1),overhead || gate || stack);
    assert.equal(course.hit(item,item.x,high),overhead || gate);
    assert.equal(course.hit(item,item.x,0,true),!overhead && !gate);
    assert.equal(course.hit(item,item.x+item.span,overhead?1:0),false);
  }
  assert.deepEqual([...seen],['water','hurdle','bee','stack','gate','ball','double']);
});

test('A second tap adds height only after the kick and always lands on time',()=>{
  const {height,jumpPeriod,secondTap}=course;
  assert.equal(height(jumpPeriod-.1,secondTap),height(jumpPeriod-.1));
  assert.ok(height(jumpPeriod-.45,secondTap)>1.6);
  assert.equal(height(0,secondTap),0);
  assert.equal(height(jumpPeriod-.3,.35),height(jumpPeriod-.3));
});

test('A backflip doubles each new bone independently of the banknote',()=>{
  const run={time:1,doubleUntil:0,flipStart:0,jump:.6,boostAt:.18};
  assert.equal(course.boneValue(run),1);
  run.flipStart=run.jump;
  assert.equal(course.boneValue(run),2);
  run.doubleUntil=1.2;
  assert.equal(course.boneValue(run),4);
  run.time=run.doubleUntil;
  assert.equal(course.boneValue(run),2);
  run.doubleUntil=2;
  run.flipStart=0;
  assert.equal(course.boneValue(run),2);
  run.time=2;
  assert.equal(course.boneValue(run),1);
});

test('Clean backflips build up to five times, with the banknote applied last',()=>{
  const run={flipStart:0,flipStreak:0,jumpHit:false,time:2,doubleUntil:0};
  for(const [index,value] of [2,3,4,5,5,5].entries()){
    run.flipStart=.56;
    assert.equal(course.boneValue(run),value);
    run.doubleUntil=20;
    assert.equal(course.boneValue(run),2*value);
    run.flipStreak=course.landedStreak(run);
    run.flipStart=0;
    assert.equal(run.flipStreak,index+1);
    assert.equal(course.boneValue(run),2);
    run.doubleUntil=0;
    assert.equal(course.boneValue(run),1);
  }
  assert.equal(course.landedStreak(run),0);
  run.flipStart=.42;
  run.jumpHit=true;
  assert.equal(course.landedStreak(run),0);
});

test('Jetpack keeps the displayed combo and its multiplier until touchdown',()=>{
  for(const streak of [0,1,2,3,4,8]){
    for(const flipStart of [0,.5]){
      const run={flipStart,flipStreak:streak,jumpHit:false,time:6,doubleUntil:0,jetUntil:0};
      const count=streak+(flipStart?1:0);
      const value=Math.min(5,count+1);
      if(flipStart) assert.equal(course.boneValue(run),value);
      run.flipStreak=course.activeStreak(run);
      run.flipStart=0;
      run.jetUntil=run.time+course.jetSeconds;
      assert.equal(run.flipStreak,count);
      assert.equal(course.boneValue(run),value);
      run.time=run.jetUntil-.001;
      assert.equal(course.boneValue(run),value);
      run.time=run.jetUntil;
      assert.equal(course.boneValue(run),1);
      assert.equal(course.activeStreak(run),count);
      run.flipStart=.5;
      assert.equal(course.boneValue(run),Math.min(5,value+1));
    }
  }
});

test('Magnet pickup preserves the streak and pulled bones follow its live multiplier',()=>{
  for(const streak of [0,1,2,3,4,8]){
    const run={flipStart:0,flipStreak:streak,magnetPickup:true,time:2,magnetUntil:17,doubleUntil:0};
    const value=Math.min(5,streak+1);
    assert.equal(course.boneValue(run),value);
    run.flipStreak=course.landedStreak(run);
    assert.equal(run.flipStreak,streak);
    assert.equal(course.boneValue(run),value);
    run.magnetPickup=false;
    run.doubleUntil=12;
    assert.equal(course.boneValue(run),value*2);
    run.flipStart=.5;
    const boosted=Math.min(5,streak+2);
    assert.equal(course.boneValue(run),boosted*2);
    run.flipStreak=course.landedStreak(run);
    run.flipStart=0;
    assert.equal(course.boneValue(run),boosted*2);
    run.time=12;
    assert.equal(course.boneValue(run),boosted);
    assert.equal(course.landedStreak(run),0);
    run.time=17;
    assert.equal(course.boneValue(run),1);
    assert.equal(run.flipStreak,streak+1);
  }
});

test('A flip catching a magnet counts once, and a hit still breaks the streak',()=>{
  const run={flipStart:.5,flipStreak:2,magnetPickup:true};
  assert.equal(course.landedStreak(run),3);
  run.jumpHit=true;
  assert.equal(course.landedStreak(run),0);
  run.flipStart=0;
  assert.equal(course.landedStreak(run),0);
});

test('A 30 fps player can score 3000 without flips on 200 courses',()=>{
  for(let seed=1;seed<=200;seed++){
    const {track:items,bonuses}=generate(seed);
    let index=0;
    const bones=[.64,.855,1.07].map(x=>({x,y:0}));
    for(const item of items) {
      for(let i=0;i<item.count;i++) bones.push(course.trail(item,i));
    }
    let remaining=0,duck=0,boost=0,travel=0,action=0,obstacle=0,bone=0;
    let noteJump=false,expires=0,ticks=0,extra=0;
    for(let frame=0;travel<course.finish;frame++){
      if(index<bonuses.length && !noteJump && course.timeAt(bonuses[index].noteX)-course.timeAt(travel)<=course.jumpPeriod/2+1/60){
        assert.equal(remaining,0);
        remaining=course.jumpPeriod;
        duck=boost=0;
        noteJump=true;
      }
      const target=items[action];
      if(target){
        const ahead=target.kind==='gate' ? .33 : target.kind==='stack' ? .45 : course.jumpPeriod/2;
        if(course.timeAt(target.x)-course.timeAt(travel)<=ahead+1/60){
          if(target.kind==='gate') {
            assert.equal(remaining,0);
            duck=course.slidePeriod;
          } else if(target.kind!=='bee') {
            assert.equal(remaining,0);
            remaining=course.jumpPeriod;
            boost=target.kind==='stack' ? course.secondTap : 0;
            duck=0;
          }
          action++;
        }
      }
      for(let j=0;j<4;j++) {
        remaining=Math.max(0,remaining-1/120);
        duck=Math.max(0,duck-1/120);
        const speed=course.pace(travel);
        travel+=speed/120;
        const lift=course.height(remaining,boost);
        ticks++;
        if(index<bonuses.length && travel>=bonuses[index].noteX) {
          index++;
          noteJump=false;
          assert.ok(lift>=.66);
          expires=ticks+120*course.doubleSeconds;
        }
        const item=items[obstacle];
        if(item) {
          assert.ok(!course.hit(item,travel,lift,duck>0));
          if(travel>item.x+item.span/2) obstacle++;
        }
        const treat=bones[bone];
        if(treat && course.canCollect((treat.x-travel)/speed,treat.y-lift)) {
          bone++;
          if(ticks<expires) extra++;
        }
      }
      assert.ok(frame<14000);
    }
    assert.equal(obstacle,items.length);
    assert.equal(bone,2400);
    assert.equal(extra,600);
    assert.equal(bone+extra,3000);
  }
});

test('The course accelerates and requires tighter timing at the end',()=>{
  assert.ok(course.pace(course.finish)>2.4*course.pace(0));
  const items=generate(12).track;
  for(const kind of ['water','hurdle','double','ball']){
    const group=items.filter(item=>item.kind===kind);
    const tolerance=item=>course.jumpPeriod*Math.sqrt(1-item.clearance)-item.span/course.pace(item.x);
    assert.ok(tolerance(group.at(-1))<tolerance(group[0]));
    assert.ok(group.every(item=>tolerance(item)>.135));
  }
});

function firstLeg(seed){
  const {track,bonuses}=generate(seed);
  return {track:track.filter(item=>item.x<course.length),...bonuses[0]};
}

test('Note varies between runs without blocking a lesson or changing the 600 bones',()=>{
  const locations=new Set();
  for(let seed=0;seed<500;seed++){
    const {track,noteX}=firstLeg(seed);
    locations.add(Math.floor(noteX*10));
    assert.ok(noteX>=35 && noteX<=170);
    assert.equal(track.filter(item=>item.introduction).length,6);
    assert.ok(track.every(item=>Math.abs(item.t-course.timeAt(noteX))>(item.introduction?1.8:1.1)));
    assert.equal(track.reduce((sum,item)=>sum+item.count,3),600);
    assert.ok(track.every(item=>item.count>=2));
  }
  assert.ok(locations.size>100);
  // At the faster pace, the last banknote still needs 30 s before the finish.
  assert.ok(Math.min(...locations)<450 && Math.max(...locations)>1350);
});

test('Treats only improve a personal best at the finish',()=>{
  assert.equal(course.better(1400,200,1400,100),false);
  assert.equal(course.better(9999,600,10000,10),false);
  assert.equal(course.better(10000,0,9999,500),true);
  assert.equal(course.better(10000,450,10000,null),true);
  assert.equal(course.better(10000,500,10000,499),true);
  assert.equal(course.better(10000,500,10000,500),false);
  assert.equal(course.better(10000,499,10000,500),false);
});

test('Random five-second jet flights have clear landings and never overlap the banknote bonus',()=>{
  const locations=new Set();
  assert.equal(course.jetSeconds,5);
  assert.equal(course.jetSpeed,4);
  let before=0;
  for(let seed=1;seed<=500;seed++){
    const {track,noteX,jetX}=firstLeg(seed);
    locations.add(Math.floor(jetX*10));
    let landing=jetX,expiry=noteX;
    for(let i=0;i<5*120;i++) landing+=course.pace(landing)*4/120;
    for(let i=0;i<30*120;i++) expiry+=course.pace(expiry)/120;
    if(jetX<noteX) before++;
    assert.ok(landing+2*course.pace(landing)<noteX || jetX>expiry+2*course.pace(expiry));
    assert.ok(landing+2*course.pace(landing)<course.finish);
    assert.ok(track.every(item=>Math.abs(item.t-course.timeAt(jetX))>1));
    assert.ok(track.every(item=>Math.abs(item.x-landing)>1.3*course.pace(landing)));
  }
  assert.ok(locations.size>80 && before>0 && before<500);
});

test('A random magnet lasts 15 seconds, can double bones and never wastes flight time',()=>{
  const locations=new Set();
  assert.equal(course.magnetSeconds,15);
  let overlaps=0;
  for(let seed=1;seed<=500;seed++){
    const {track,magnetX,noteX,jetX}=firstLeg(seed);
    locations.add(Math.floor(magnetX*10));
    assert.ok(magnetX>=35);
    assert.ok(track.every(item=>Math.abs(item.t-course.timeAt(magnetX))>1));
    assert.ok(Math.abs(magnetX-noteX)>2.5*course.pace(noteX));
    let end=magnetX,landing=jetX,expiry=noteX;
    for(let i=0;i<15*120;i++) end+=course.pace(end)/120;
    for(let i=0;i<5*120;i++) landing+=course.pace(landing)*4/120;
    for(let i=0;i<30*120;i++) expiry+=course.pace(expiry)/120;
    assert.ok(end<course.finish);
    assert.ok(end<jetX || magnetX>landing);
    if(end>noteX && magnetX<expiry) overlaps++;
  }
  assert.ok(locations.size>80 && overlaps>0 && overlaps<500);
});

test('Shield and heart can be jumped for separately, away from lessons and flights',()=>{
  const shields=new Set(), hearts=new Set();
  for(let seed=1;seed<=500;seed++){
    const {track,shieldX,heartX,noteX,magnetX,jetX}=firstLeg(seed);
    shields.add(Math.floor(shieldX));
    hearts.add(Math.floor(heartX));
    let landing=jetX;
    for(let i=0;i<5*120;i++) landing+=course.pace(landing)*4/120;
    assert.ok(Math.abs(heartX-shieldX)>2.5*course.pace(shieldX));
    for(const pickup of [shieldX,heartX]){
      assert.ok(pickup>=35 && pickup<=210);
      assert.ok(pickup<jetX-2.5*course.pace(jetX) || pickup>landing+2.5*course.pace(landing));
      for(const x of [noteX,magnetX]) assert.ok(Math.abs(pickup-x)>2.5*course.pace(x));
      assert.ok(track.every(item=>Math.abs(item.t-course.timeAt(pickup))>(item.introduction?2.5:1.1)));
      assert.ok(track.some(item=>item.x>pickup));
    }
  }
  assert.ok(shields.size>100 && hearts.size>100);
});

test('Clocks last ten active seconds at half speed and finish cleanly within a frame',()=>{
  assert.equal(course.clockSeconds,10);
  assert.equal(course.clockSpeed,.5);
  for(const fps of [30,60,120,144]) {
    let left=course.clockSeconds, simulated=0;
    for(let i=0;i<fps*10;i++){
      const step=course.clockStep(1/fps,left);
      simulated+=step.dt;
      left=step.left;
    }
    assert.equal(left,0);
    assert.ok(Math.abs(simulated-5)<1e-8);
  }
  assert.ok(Math.abs(course.clockStep(.01,.004).dt-.008)<1e-10);
  assert.equal(course.clockStep(.01,0).dt,.01);
});

test('A random clock has a clear jump and a full window apart from timed bonuses',()=>{
  const locations=new Set();
  for(let seed=1;seed<=1000;seed++){
    const {track,clockX,jetX,noteX,magnetX,heartX,shieldX}=firstLeg(seed);
    locations.add(Math.floor(clockX*10));
    function after(x,seconds) {
      for(let i=0;i<seconds*120;i++) x+=course.pace(x)/120;
      return x;
    }
    const end=after(clockX,5);
    assert.ok(end<course.finish);
    for(const [x,seconds] of [[jetX,20],[noteX,30],[magnetX,15]]) {
      assert.ok(end<x || clockX>after(x,seconds));
    }
    assert.ok(track.every(item=>Math.abs(item.t-course.timeAt(clockX))>(item.introduction?1.8:1.1)));
    assert.ok([heartX,shieldX].every(x=>Math.abs(x-clockX)>2.5*course.pace(clockX)));
  }
  assert.ok(locations.size>100);
});

test('Four continuous speed ramps, resetting after every 2500 m',()=>{
  assert.equal(course.finish,1000);
  assert.equal(course.sprint,970);
  assert.equal(course.better(2500,750,2500,500),false);
  for(let m=1;m<=10000;m++){
    const current=course.pace(m/10), previous=course.pace((m-1)/10);
    if(m%2500===0 && m<10000) assert.equal(current,course.pace(0));
    else assert.ok(current>previous);
  }
  assert.ok(Math.abs(course.pace(1000)-4.064)<1e-8);
});

test('All four legs have six random bonuses, 750 bones before flips and a clear sprint',()=>{
  for(let seed=1;seed<=500;seed++){
    const {track,bonuses}=generate(seed);
    assert.equal(bonuses.length,4);
    for(const [leg,items] of bonuses.entries()){
      const start=leg*250, end=start+250;
      assert.equal(Object.keys(items).length,6);
      assert.ok(Object.values(items).every(x=>x>start && x<end-30));
      const {noteX,jetX,clockX,magnetX}=items;
      const part=track.filter(o=>o.x>=start && o.x<end);
      const note=course.timeAt(noteX);
      assert.equal(part.reduce((sum,o)=>sum+o.count,leg===0?3:0),600);
      assert.equal(part.filter(o=>o.t>note && o.t<note+30).reduce((sum,o)=>sum+o.count,0),150);
      const final=part.filter(o=>o.x>=end-30);
      assert.equal(final.length,8);
      const outsideFlight=part.filter(o=>o.x<end-30 && o.combo &&
        (o.x<jetX || o.t>course.timeAt(jetX)+course.jetSeconds*course.jetSpeed));
      assert.ok(outsideFlight.length>=6);
      for(const [x,duration] of [[jetX,20],[clockX,5],[magnetX,15]]) {
        assert.ok(course.timeAt(x)+duration<course.timeAt(end-30));
      }
      assert.ok(final.every(o=>o.combo && o.kind!=='bee'));
      assert.ok(final.some((o,i)=>o.kind==='gate' && final[i+1]?.kind==='stack'));
      for(let i=1;i<final.length;i++){
        const gap=course.timeAt(final[i].x)-course.timeAt(final[i-1].x);
        assert.ok(Math.abs(gap-.92)<1e-8);
      }
    }
  }
});
