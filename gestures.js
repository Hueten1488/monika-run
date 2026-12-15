'use strict';

function bindGestures(canvas,enabled,jump,slide) {
  let press=null;
  function reset() { press=null }
  canvas.onpointerdown=e=>{
    if(press || !e.isPrimary || e.button!==0 || !enabled()) return;
    canvas.setPointerCapture(e.pointerId);
    press={id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp};
    jump();
  };
  function swipe(e) {
    if(press?.id!==e.pointerId) return;
    if(!enabled() || e.timeStamp-press.start>350) return reset();
    const dy=e.clientY-press.y;
    if(dy>=20 && dy>Math.abs(e.clientX-press.x)*1.15) {
      reset();
      slide();
    }
  }
  canvas.onpointermove=swipe;
  canvas.onpointerup=e=>{
    if(press?.id!==e.pointerId) return;
    swipe(e);
    reset();
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(press?.id===e.pointerId) reset();
  };
  canvas.oncontextmenu=e=>{if(enabled()) e.preventDefault()};
  return {reset};
}
if(typeof module!=='undefined') module.exports=bindGestures;
