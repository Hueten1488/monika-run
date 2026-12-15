'use strict';

function bindGestures(canvas,enabled,tap,hold) {
  const holdMs=150;
  let press=null;
  function reset() {
    if(!press) return;
    clearTimeout(press.timer);
    press=null;
  }
  canvas.onpointerdown=e=>{
    if(press || !e.isPrimary || e.button!==0 || !enabled()) return;
    canvas.setPointerCapture(e.pointerId);
    press={id:e.pointerId,start:e.timeStamp,held:false};
    press.timer=setTimeout(()=>{
      if(!enabled()) return reset();
      press.held=true;
      hold();
    },holdMs);
  };
  canvas.onpointerup=e=>{
    if(press?.id!==e.pointerId) return;
    // A busy frame can delay the timer past the release of a long press.
    const short=!press.held && e.timeStamp-press.start<holdMs;
    reset();
    if(short && enabled()) tap();
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(press?.id===e.pointerId) reset();
  };
  canvas.oncontextmenu=e=>{if(enabled()) e.preventDefault()};
  return {reset,get held(){return !!press?.held}};
}
if(typeof module!=='undefined') module.exports=bindGestures;
