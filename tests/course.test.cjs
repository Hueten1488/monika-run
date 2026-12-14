const test = require('node:test');
const assert = require('node:assert/strict');
const course = require('../course.js');

function generate(seed) {
  const rand = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
  const items = [];
  let previous=0;
  for(let x=2.35; x<course.finish-1.6;) {
    const item=course.obstacle(x,previous,rand);
    items.push(item);
    previous=x;
    x=item.next;
  }
  return items;
}

test('All obstacle types have a safe action and penalize the wrong one',()=>{
  const seen=new Set();
  for(const item of generate(712)) {
    seen.add(item.kind);
    const overhead=item.kind==='bee';
    assert.equal(course.hit(item,item.x,0),!overhead);
    assert.equal(course.hit(item,item.x,1),overhead);
    assert.equal(course.hit(item,item.x+item.span,overhead?1:0),false);
  }
  assert.deepEqual([...seen],['water','hurdle','bee','double']);
});

test('Even the fastest combinations allow centered jumps at 30 fps',()=>{
  for(let seed=1;seed<=200;seed++){
    const items=generate(seed);
    let remaining=0,travel=0,i=0;
    for(let frame=0;travel<course.finish;frame++){
      const target=items[i];
      if(target && target.kind!=='bee' && !remaining &&
         (target.x-travel)/course.pace(travel)<=course.jumpPeriod/2+1/60) {
        remaining=course.jumpPeriod;
      }
      for(let j=0;j<4;j++) {
        remaining=Math.max(0,remaining-1/120);
        travel+=course.pace(travel)/120;
        if(!target) continue;
        assert.ok(!course.hit(target,travel,course.height(remaining)));
        if(items[i]===target && travel>target.x+target.span/2)i++;
      }
      assert.ok(frame<5000);
    }
    assert.equal(i,items.length);
  }
});

test('The course accelerates and requires tighter timing at the end',()=>{
  assert.ok(course.pace(course.finish)>1.8*course.pace(0));
  const items=generate(12);
  for(const kind of ['water','hurdle','double']){
    const group=items.filter(item=>item.kind===kind);
    const tolerance=item=>course.jumpPeriod*Math.sqrt(1-item.clearance)-item.span/course.pace(item.x);
    assert.ok(tolerance(group.at(-1))<tolerance(group[0]));
    assert.ok(group.every(item=>tolerance(item)>.18));
  }
});

test('All tracks offer exactly 600 treats across the whole race',()=>{
  for(let seed=0;seed<500;seed++){
    let state=seed;
    const track=course.layout(()=> (state=(Math.imul(state,1664525)+1013904223)>>>0) / 4294967296);
    assert.equal(track.reduce((sum,item)=>sum+item.count,3),600);
    assert.ok(track.every(item=>item.count>=2));
  }
});

test('Treats only improve a personal best at the finish',()=>{
  assert.equal(course.better(1400,200,1400,100),false);
  assert.equal(course.better(2499,600,2500,10),false);
  assert.equal(course.better(2500,0,2499,500),true);
  assert.equal(course.better(2500,450,2500,null),true);
  assert.equal(course.better(2500,500,2500,499),true);
  assert.equal(course.better(2500,500,2500,500),false);
  assert.equal(course.better(2500,499,2500,500),false);
});
