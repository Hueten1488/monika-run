const test = require('node:test');
const assert = require('node:assert/strict');
const bindGestures = require('../gestures.js');

function setup() {
  const actions=[];
  const canvas={setPointerCapture(id){assert.equal(id,1)}};
  const controls=bindGestures(canvas,()=>true,()=>actions.push('jump'),()=>actions.push('slide'));
  const send=(type,x=0,y=0,time=0,id=1)=>canvas['onpointer'+type]({
    isPrimary:id===1,pointerId:id,button:0,clientX:x,clientY:y,timeStamp:time
  });
  return {canvas,controls,actions,send};
}

test('Both taps jump immediately on contact, never on release',()=>{
  const {actions,send}=setup();
  send('down');
  assert.deepEqual(actions,['jump']);
  send('up',0,0,50);
  send('down',0,0,110);
  assert.deepEqual(actions,['jump','jump']);
  send('up',0,0,900);
  assert.deepEqual(actions,['jump','jump']);
});

test('A downward swipe converts the jump into one slide before release',()=>{
  const {actions,send}=setup();
  send('down',150,340);
  send('move',151,348,15);
  assert.deepEqual(actions,['jump']);
  send('move',160,370,50);
  assert.deepEqual(actions,['jump','slide']);
  send('move',168,415,80);
  send('up',168,435,100);
  assert.deepEqual(actions,['jump','slide']);
});

test('A fast swipe can finish before the first move event',()=>{
  const {actions,send}=setup();
  send('down',80,240);
  send('up',79,285,45);
  assert.deepEqual(actions,['jump','slide']);
});

test('Holding, drifting, swiping sideways or up, and other fingers do not slide',()=>{
  for(const [x,y,t] of [[0,0,750],[0,60,800],[5,10,60],[55,28,40],[0,-60,50]]) {
    const {actions,send}=setup();
    send('down');
    send('down',0,0,10,2);
    send('move',0,50,20,2);
    send('up',0,60,25,2);
    send('move',x,y,t);
    send('up',x,y,t+5);
    assert.deepEqual(actions,['jump']);
  }
});

test('Pause, cancellation and lost capture discard unfinished swipes',()=>{
  for(const stop of ['cancel','lostpointercapture','pause']) {
    const {canvas,controls,actions,send}=setup();
    send('down');
    if(stop==='pause') controls.reset();
    else if(stop==='lostpointercapture') canvas.onlostpointercapture({pointerId:1});
    else send('cancel');
    send('move',0,60,100);
    send('up',0,70,120);
    send('down',0,0,150);
    assert.deepEqual(actions,['jump','jump']);
  }
});
