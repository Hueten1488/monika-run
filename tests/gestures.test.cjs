const test = require('node:test');
const assert = require('node:assert/strict');
const bindGestures = require('../gestures.js');

function setup(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  let now=0;
  const actions=[];
  const canvas={setPointerCapture(id){assert.equal(id,1)}};
  const controls=bindGestures(canvas,()=>true,()=>actions.push('jump'),()=>actions.push('slide'));
  const send=(type,id=1)=>canvas['on'+type]({isPrimary:id===1,pointerId:id,button:0,timeStamp:now});
  const wait=ms=>{now+=ms;t.mock.timers.tick(ms)};
  return {controls,actions,send,wait};
}

test('Two short taps jump twice, without waiting for a double-tap timeout',t=>{
  const {controls,actions,send,wait}=setup(t);
  for(let i=1;i<=2;i++) {
    send('pointerdown'); wait(75); send('pointerup');
    assert.equal(actions.length,i);
    wait(60);
  }
  wait(500);
  assert.deepEqual(actions,['jump','jump']);
  assert.equal(controls.held,false);
});

test('A long hold slides once until release and never jumps',t=>{
  const {controls,actions,send,wait}=setup(t);
  send('pointerdown'); wait(149);
  assert.deepEqual(actions,[]);
  wait(1);
  assert.equal(controls.held,true);
  send('pointerdown',2);send('pointerup',2);wait(1500);
  assert.equal(controls.held,true);
  send('pointerup');
  assert.equal(controls.held,false);
  assert.deepEqual(actions,['slide']);
});

test('Interruption before or during a slide clears the gesture without jumping',t=>{
  const {controls,actions,send,wait}=setup(t);
  for(const stop of ['pointercancel','lostpointercapture','pause']) {
    for(const duration of [50,250]) {
      send('pointerdown');wait(duration);
      if(stop==='pause') controls.reset();
      else send(stop);
      send('pointerup');wait(500);
      assert.equal(controls.held,false);
      assert.deepEqual(actions.splice(0),duration===50?[]:['slide']);
    }
  }
});
