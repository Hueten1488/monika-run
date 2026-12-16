'use strict';

const $ = id => document.getElementById(id);
const canvas = $('park');
const ctx = canvas.getContext('2d', {alpha:false});
const pictures = {};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const random = (lo, hi) => lo + Math.random() * (hi - lo);
const {jumpPeriod} = course;
const fullLife = 3;
let width, height, road, size, playerX, jumpHeight, stride;
let mode = 'home', animationTime = 0, lastTime = 0;
let run, particles = [], audio, muted = read('mute') === 1;
let player=null, record=0, bestTreats=null;
let signingIn=false;
const onlineGame=location.origin==='https://hueten1488.github.io';
let ready = false;
const dogs = {monika:'Моника',olympus:'Олимпус',thomas:'Томас',dusya:'Дуся'};
const sheets = {monika:'run',olympus:'pugRun',thomas:'thomasRun',dusya:'dusyaRun'};
function pref(key) {
  try {return localStorage.getItem('monika.'+key)} catch {return null}
}
function dogPref(key){
  const saved=pref(key);
  return Object.prototype.hasOwnProperty.call(dogs,saved) ? saved : 'monika';
}
let dog=dogPref('dog'), bestDog=dog;
function chooseDog(id){
  dog=id;
  for (const btn of document.querySelectorAll('.dog')) btn.setAttribute('aria-pressed',String(btn.dataset.dog===dog));
  if (ready) {
    write('dog',dog);
    draw();
  }
}
for(const button of document.querySelectorAll('.dog')) button.onclick=()=>chooseDog(button.dataset.dog);
chooseDog(dog);
function read(key) {
  try { return Math.max(0,Number(localStorage.getItem('monika.' + key)) || 0); }
  catch { return 0; }
}
function write(key, value) {
  try { localStorage.setItem('monika.' + key, value); } catch {}
}
function forgetNick(id) {
  if(pref('lastNick')?.toLowerCase()===id) write('lastNick','');
}
function enableAudio() {
  if (muted || !window.AudioContext) return;
  if (!audio) audio = new AudioContext();
  if (audio.state === 'suspended') audio.resume();
}
function tone(start, end, length, volume=.06, delay=0, type='sine') {
  if (muted || !audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(start,t);
  osc.frequency.exponentialRampToValueAtTime(end,t+length);
  gain.gain.setValueAtTime(.0001,t);
  gain.gain.exponentialRampToValueAtTime(volume,t+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,t+length);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t+length+.01);
}
function melody(notes) {
  notes.forEach((note,i) => tone(note,note,.31,.06,i*.103,'triangle'));
}
function updateSound() {
  $('sound').querySelector('use').setAttribute('href',muted ? '#quiet' : '#volume');
  $('sound').setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
}
function resize() {
  const scale = Math.min(2,window.devicePixelRatio || 1, 2600 / innerWidth);
  width = innerWidth;
  height = innerHeight;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.setTransform(scale,0,0,scale,0,0);
  road = height*.792;
  size = Math.min(height*.245,width*.231);
  playerX = width*.215;
  jumpHeight = Math.min(height*.238, width*.337);
  stride = Math.min(width*.52,height*.95);
  if (ready) draw();
}
function setMode(next) {
  gestures.reset();
  mode = next;
  $('app').dataset.mode = next;
  const home = next === 'home' || next === 'help';
  const dialog = !['home','run'].includes(next);
  $('home').hidden = $('best').hidden = !home;
  $('stats').hidden = home;
  $('race').hidden = next!=='run';
  updateBonus();
  $('stop').hidden = next !== 'run';
  $('help').hidden = !home;
  $('openBoard').hidden = next !== 'end';
  $('sync').hidden=true;
  $('profile').hidden=!home || !player || signingIn;
  $('record').hidden=!player || signingIn;
  $('record').textContent=record+' м';
  $('shade').hidden = !dialog;
  $('home').inert = document.querySelector('header').inert = dialog;
  $('message').hidden = next !== 'run' || run.hint <= 0;
  if (dialog) {
    $('how').hidden = next !== 'help';
    $('result').hidden = next === 'help';
    $('back').hidden = next === 'help';
    $('heading').textContent = next === 'help' ? 'Как играть' :
      next === 'pause' ? 'Пауза' : run.finished ? 'Финиш!' : run.newBest ? 'Новый рекорд!' : 'Забег окончен';
    $('go').textContent = next === 'help' ? (!player || signingIn ? 'Понятно' : 'Играть') : next === 'pause' ? 'Продолжить' : 'Ещё раз';
    if (!home) {
      $('distance').textContent = Math.floor(run.meters) + ' м';
      $('recap').hidden=next!=='end';
      $('recap').textContent=run.finished ? (run.hits===0?'Без единой ошибки!':'Дистанция пройдена!') :
        ({bee:'Под пчелой беги без прыжка.',double:'Обе лужи нужно перепрыгнуть за раз.',hurdle:'На вершине прыжка окажись над барьером.',water:'Прыгай в начале дуги из косточек.',
          stack:'Перед ящиками быстро нажми дважды.',gate:'Перед воротами быстро проведи пальцем вниз.',
          ball:'Мяч катится навстречу. Прыгай по дуге косточек.'})[run.lastHit];
      $('total').textContent = run.treats;
      $('high').textContent=bestTreats==null ? record+' м' : boneCount(bestTreats);
    }
    $('go').focus({preventScroll:true});
  } else document.activeElement?.blur();
  if(next==='home') queueMicrotask(()=>window.applyGameUpdate?.());
}
function doubling() {
  return run.doubleUntil>run.time;
}
function flying() {
  return course.jetActive(run);
}
function magnetized() {
  return course.magnetActive(run);
}
function updateBonus() {
  const active=mode==='run' && run.life>0;
  const jet=active && flying(), double=active && doubling();
  const magnet=active && magnetized();
  const slow=active && run.slowLeft>0;
  $('clockReward').hidden=!slow;
  if(slow) $('clockTimer').textContent='×0,5 · '+Math.max(1,Math.ceil(run.slowLeft-1e-8))+' с';
  $('magnetReward').hidden=!magnet;
  if(magnet) $('magnetTimer').textContent=Math.ceil(run.magnetUntil-run.time-1e-8)+' с';
  $('reward').hidden=!jet && !double;
  $('jetIcon').hidden=!jet;
  $('noteIcon').hidden=!double;
  const value=active ? course.boneValue(run) : 1;
  $('treats').parentElement.classList.toggle('doubled',value>1);
  $('treatMultiplier').hidden=!(active && value>1 && (run.flipStart || jet || magnet));
  $('treatMultiplier').textContent='×'+value;
  const count=active ? course.activeStreak(run) : 0;
  $('combo').hidden=!count;
  if(count){
    $('comboCount').textContent=count;
    $('combo').classList.toggle('maxed',count>=4);
    [...$('comboStars').children].forEach((el,i)=>el.classList.toggle('lit',i<count));
  }
  if(jet) $('timer').textContent='Скорость ×4 · '+Math.ceil(run.jetUntil-run.time-1e-8)+' с';
  if(double) $('timer').textContent='×2 · '+Math.min(course.doubleSeconds,Math.ceil(run.doubleUntil-run.time))+' с';
}
function checkClock(previous) {
  if(previous<run.clockX && run.travel>=run.clockX) {
    if(air()<.66) return;
    run.clockTaken=true;
    run.slowLeft=course.clockSeconds;
    burst(playerX,road-air()*jumpHeight-size*.34,'sparkle',18);
    tone(1047,262,.6,.055,0,'triangle');
    message('Вдвое медленнее на 10 секунд!',1);
    updateBonus();
  } else if(!run.clockWarned && run.travel<run.clockX && run.clockX-run.travel<1.6*run.speed) {
    run.clockWarned=true;
    message('Поймай часы в прыжке!',1.58);
  }
}
function checkHeart(previous) {
  if(previous<run.heartX && run.travel>=run.heartX) {
    if(air()<.66) return;
    run.heartTaken=true;
    if(run.life===fullLife) {
      message('Все сердечки на месте!');
      return;
    }
    run.life++;
    hud();
    burst(playerX,road-air()*jumpHeight-size*.34,'sparkle',16);
    melody([523,659,784,1047]);
    message('+1 жизнь!');
  } else if(!run.heartWarned && run.life<fullLife && run.travel<run.heartX && run.heartX-run.travel<1.6*run.speed) {
    run.heartWarned=true;
    message('Поймай сердечко в прыжке!',1.58);
  }
}
function checkShield(previous) {
  if(run.shield==='active') return;
  if(previous<run.shieldX && run.travel>=run.shieldX) {
    if(air()<.66) return;
    run.shield='active';
    burst(playerX,road-air()*jumpHeight-size*.34,'sparkle',16);
    melody([523,784,1047]);
    message('Щит защитит от одного удара!');
    hud();
  } else if(!run.shieldWarned && run.travel<run.shieldX && run.shieldX-run.travel<1.6*run.speed) {
    run.shieldWarned=true;
    message('Поймай щит в прыжке!',1.58);
  }
}
function checkMagnet(previous) {
  if(previous<run.magnetX && run.travel>=run.magnetX) {
    if(air()<.66) return;
    run.magnetPickup=true;
    run.magnetUntil=run.time+course.magnetSeconds;
    burst(playerX,road-air()*jumpHeight-size*.34,'sparkle',16);
    melody([659,988,1319,988]);
    message('Магнит! Косточки летят к тебе');
    updateBonus();
  } else if(!run.magnetWarned && run.travel<run.magnetX && run.magnetX-run.travel<1.6*run.speed) {
    run.magnetWarned=true;
    message('Поймай магнит в прыжке!',1.58);
  }
}
function checkJet(previous) {
  if(previous<run.jetX && run.travel>=run.jetX) {
    if(air()<.66) return;
    run.takeoff=air();
    run.jetUntil=run.time+course.jetSeconds;
    // Bank a flip in progress once. An ordinary takeoff keeps the previous streak.
    run.flipStreak=course.activeStreak(run);
    run.jump=run.buffer=run.duck=run.boostAt=run.flipStart=run.landing=0;
    gestures.reset();
    burst(playerX,road-jumpHeight*run.takeoff-size*.34,'sparkle',22);
    tone(100,820,.54,.07,0,'triangle');
    melody([392,587,784,1175]);
    message('Джетпак! Скорость ×4',1.25);
    updateBonus();
  } else if(!run.jetWarned && run.travel<run.jetX && run.jetX-run.travel<1.6*run.speed) {
    run.jetWarned=true;
    message('Поймай джетпак в прыжке!',1.58);
  }
}
function checkNote(previous) {
  if(previous<run.noteX && run.travel>=run.noteX) {
    if(air()>=.66) {
      run.doubleUntil=run.time+course.doubleSeconds;
      burst(playerX,road-jumpHeight-size*.34,'sparkle',22);
      melody([523,784,1047,1568]);
      message('Косточки ×2 на 30 секунд!');
      updateBonus();
    }
  } else if(!run.warned && run.travel<run.noteX && run.noteX-run.travel<1.6*run.speed) {
    run.warned=true;
    message('Поймай 5 000 ₽ в прыжке!',1.58);
  }
}
function updateDistance() {
  const meters=Math.floor(run.meters);
  $('meters').textContent=meters+' м';
  $('progress').style.width=(meters/(course.finish*10)*100)+'%';
  $('track').setAttribute('aria-valuenow',meters);
  $('track').classList.toggle('sprint',run.travel>=course.sprint);
}
function hud() {
  $('treats').textContent = run.treats;
  updateDistance();
  const protectedNow=run.shield==='active';
  $('lives').classList.toggle('protected',protectedNow);
  $('lives').setAttribute('aria-label','Осталось сердечек — ' + run.life + (protectedNow ? '. Щит активен.' : ''));
  [...$('lives').children].forEach((el,i) => el.classList.toggle('lost',i >= run.life));
}
function message(text, duration=1.35) {
  $('message').textContent = text;
  $('message').hidden = false;
  run.hint = duration;
}
function beginLeg(leg){
  Object.assign(run,run.bonuses[leg],{
    leg,doubleUntil:0,warned:false,jetUntil:0,jetWarned:false,
    magnetUntil:0,magnetWarned:false,shieldWarned:false,
    heartTaken:false,heartWarned:false,slowLeft:0,clockTaken:false,clockWarned:false
  });
  if(run.shield!=='active') run.shield='available';
  if(leg){
    updateBonus();
    message('Отрезок '+(leg+1)+' из '+course.legs+' · Новый разгон!',1.55);
    melody([784,988,1175]);
  }
}
function start() {
  if (!ready || !player || signingIn) return;
  enableAudio();
  particles = [];
  run = {life:fullLife,treats:0,meters:0,time:0,travel:0,jump:0,boostAt:0,duck:0,buffer:0,hurt:0,
    hint:0,speed:course.pace(0),viewSpeed:course.pace(0),objects:[],...course.layout(),cursor:0,step:0,newBest:false,
    hits:0,scroll:0,nextChime:0,finished:false,celebration:0,flipStart:0,landing:0,
    flipStreak:0,jumpHit:false,magnetPickup:false};
  beginLeg(0);
  for (let i=0; i<3; i++) addTreat(.64+i*.215,0);
  hud();
  setMode('run');
  melody([523,659,784]);
  message(matchMedia('(pointer:coarse)').matches ? 'Касание — прыжок, свайп вниз — подкат' : 'Прыжок — пробел, подкат — ↓',2.45);
}
function end() {
  rollover();
  const meters=Math.floor(run.meters);
  const treats=run.finished ? run.treats : null;
  run.newBest=course.better(meters,treats,record,bestTreats);
  if (!run.finished) melody(run.newBest ? [523,659,784,1047] : [494,392,330]);
  if (run.newBest) {
    setBest({meters,treats,dog});
    player.pending=onlineGame;
    saveProfile(player);
  }
  setMode('end');
  if (player.pending) syncBest(player);
}
function jump() {
  if (mode !== 'run' || run.life === 0 || run.finished || flying()) return;
  if (run.jump > 0) {
    const elapsed=jumpPeriod-run.jump;
    if (!run.boostAt && elapsed<.43) {
      run.boostAt=Math.max(course.secondTap,elapsed);
      tone(540,1250,.19,.05);
    } else if (run.boostAt && !run.flipStart && elapsed<=.48) {
      // Score from this press onward without changing the double jump's arc.
      run.flipStart=run.jump;
      updateBonus();
      tone(880,1760,.16,.038,0,'triangle');
      tone(1320,2093,.18,.027,.075);
    } else if (run.jump < .095) run.buffer = .105;
    return;
  }
  run.duck=0;
  run.jumpHit=false;
  // Only the jump that caught the magnet is exempt from the usual reset.
  run.magnetPickup=false;
  run.boostAt=run.flipStart=run.landing=0;
  run.jump = jumpPeriod;
  run.buffer = 0;
  burst(playerX,road,'dust',5);
  tone(300,820,.2,.04,0,'triangle');
}
function air() {
  if(flying()) {
    const left=run.jetUntil-run.time;
    const climb=Math.min(1,(course.jetSeconds-left)/.24);
    const cruise=1.57+(reduceMotion?0:.055*Math.sin(run.time*8));
    const lift=cruise+(run.takeoff-cruise)*(1-climb)**2;
    return lift*Math.min(1,left/.26);
  }
  return course.height(run.jump,run.boostAt);
}
function slide() {
  if(mode!=='run' || !run.life || run.finished || flying() || run.duck>.16) return;
  // Touch starts a jump before the downward swipe is recognized.
  // Cancelling that jump is neither a failed flip nor a successful one.
  run.jump=run.buffer=run.boostAt=run.flipStart=run.landing=0;
  run.duck=course.slidePeriod;
  updateBonus();
  burst(playerX,road,'dust',9);
  tone(360,125,.22,.05);
}
// World positions stay in units of travel so rotating a phone preserves the jump timing.
function addTreat(x,y) {
  run.objects.push({kind:'treat',x,y});
}
function layoutTrack() {
  while (run.cursor<run.track.length) {
    const item=run.track[run.cursor];
    if(item.x-run.travel>=width/viewScale()+1) break;
    run.cursor++;
    run.objects.push(item);
    for (let i=0; i<item.count; i++) {
      const {x,y}=course.trail(item,i);
      addTreat(x,y);
    }
  }
}
function introduce(item,dx) {
  if (!item.introduction || dx<0 || dx>1.42*run.speed) return;
  item.introduction=false;
  message({bee:'Пчела! Беги без прыжка',hurdle:'Перепрыгни барьер!',double:'Две лужи — один прыжок!',
    stack:'Ящики! Нажми дважды для прыжка',gate:'Ворота! Проведи пальцем вниз',
    ball:'Мяч! Прыгай по косточкам'}[item.kind],1.52);
}
function celebrate() {
  gestures.reset();
  run.finished=true;
  run.celebration=.95;
  run.jump=run.flipStart=run.landing=0;
  updateBonus();
  $('message').hidden=true;
  melody([523,659,784,1047,784,1047]);
  if (!reduceMotion) {
    for(let i=0;i<6;i++) burst(width*(i+.5)/6,road-size*.6,'sparkle',12);
  }
}
function burst(x,y,kind,count) {
  for (let i=0;i<count;i++) particles.push({
    kind,x,y,vx:random(-1,kind==='dust' ? -.35 : 1)*size,
    vy:random(-1.35,-.28)*size,life:1,scale:random(.027,.073)*size
  });
}
function collect(item,x,y) {
  item.used = true;
  const value=course.boneValue(run);
  run.treats+=value;
  $('treats').textContent=run.treats;
  // Keep the dog visible during automatic collection and limit rapid chimes.
  if(flying() || magnetized()) {
    if(run.time<run.nextChime) return;
    run.nextChime=run.time+.11;
    burst(x+size*.48,y+size*.18,'sparkle',2);
  } else {
    burst(x,y,'sparkle',value>1?10:6);
  }
  const note = [659,784,880,988,1175][(run.treats-1)%5];
  tone(note,note*1.16,.145,.045);
}
function splash(item) {
  // Consume the whole obstacle, including both halves of a double puddle.
  item.used = true;
  run.hits++;
  if(run.shield==='active') {
    run.shield=run.travel<run.shieldX?'available':'spent';
    burst(playerX,road-air()*jumpHeight-size*.34,'sparkle',24);
    tone(1160,450,.24,.06);
    tone(880,330,.26,.04,.05);
    if(run.hint<=0) message(run.flipStreak ? 'Щит сохранил комбо!' : 'Щит спас сердечко!',1);
    updateBonus();
    hud();
    return;
  }
  run.flipStreak=0;
  run.jumpHit=true;
  run.life--;
  if(!run.life) gestures.reset();
  run.lastHit=item.kind;
  run.hurt=.48;
  updateBonus();
  burst(playerX+size*.12,road,item.kind==='water'||item.kind==='double'?'water':'dust',21);
  tone(260,72,.25,.095,0,'triangle');
  tone(420,135,.19,.04,.07);
  hud();
}
function tick(dt) {
  if(run.slowLeft>0 && run.life && !run.finished) {
    const seconds=Math.ceil(run.slowLeft-1e-8);
    const step=course.clockStep(dt,run.slowLeft);
    dt=step.dt;
    run.slowLeft=step.left;
    if(Math.ceil(run.slowLeft-1e-8)!==seconds) updateBonus();
    if(!run.slowLeft) tone(392,784,.2,.04);
  }
  animationTime+=dt;
  for (const p of particles) {
    p.x+=p.vx*dt;
    p.y+=p.vy*dt;
    p.vy+=size*4*dt;
    p.life-=dt*2.35;
  }
  particles = particles.filter(p => p.life>0);
  run.hurt = Math.max(0,run.hurt-dt);
  if (run.finished) {
    run.celebration-=dt;
    if (run.celebration<=0) end();
    return;
  }
  if (!run.life) {
    if (!run.hurt) end();
    return;
  }
  const flightTime=Math.min(dt,Math.max(0,run.jetUntil-run.time));
  const jetSeconds=Math.ceil(run.jetUntil-run.time-1e-8);
  const magnetSeconds=Math.ceil(run.magnetUntil-run.time-1e-8);
  const seconds=Math.ceil(run.doubleUntil-run.time);
  run.time+=dt;
  if(seconds>0 && Math.ceil(run.doubleUntil-run.time)!==seconds) updateBonus();
  if(magnetSeconds>0 && Math.ceil(run.magnetUntil-run.time-1e-8)!==magnetSeconds) updateBonus();
  if(jetSeconds>0 && Math.ceil(run.jetUntil-run.time-1e-8)!==jetSeconds) {
    updateBonus();
    if(!flying()) burst(playerX,road,'dust',12);
  }
  run.hint-=dt;
  if (run.hint<=0) $('message').hidden=true;
  run.landing=Math.max(0,run.landing-dt);
  const wasAirborne=run.jump>0;
  run.jump=Math.max(0,run.jump-dt);
  if(wasAirborne && !run.jump){
    // Resolve before any buffered jump. Running on the ground keeps the count.
    run.flipStreak=course.landedStreak(run);
    if(run.flipStart){
      run.landing=.13;
      if(!reduceMotion){
        for(const side of [-1,1]) burst(playerX+side*size*.29,road,'sparkle',4);
      }
    }
    run.flipStart=0;
    updateBonus();
  }
  if(run.duck>0) run.duck=Math.max(0,run.duck-dt);
  run.buffer-=dt;
  if (run.buffer>0 && !run.jump) jump();
  const previous=run.travel;
  run.speed=course.pace(previous);
  // Ease the camera across speed changes without altering the input windows.
  run.viewSpeed+=(run.speed-run.viewSpeed)*(1-Math.exp(-dt*6));
  run.travel=Math.min(course.finish,run.travel+run.speed*(dt+flightTime*(course.jetSpeed-1)));
  run.scroll+=(run.travel-previous)*viewScale()/width;
  checkNote(previous);
  checkJet(previous);
  checkMagnet(previous);
  checkShield(previous);
  checkHeart(previous);
  checkClock(previous);
  run.step += dt*(2.15+run.speed*.8);
  const lastMeter = Math.floor(run.meters);
  run.meters = run.travel*10;
  if (Math.floor(run.meters)!==lastMeter) {
    updateDistance();
    if (run.travel>=course.finish) {
      celebrate();
      return;
    }
    if (previous<course.sprint && run.travel>=course.sprint) {
      message('Последние 300 м без новых бонусов!',1.5);
      melody([784,988,1175,1568]);
    } else if(course.legAt(run.travel)!==run.leg) {
      beginLeg(course.legAt(run.travel));
    }
  }
  layoutTrack();
  for (const item of run.objects) {
    if (item.used) continue;
    const dx=item.x-run.travel;
    if (item.kind!=='treat') {
      introduce(item,dx);
      if (!flying() && !run.hurt && course.hit(item,run.travel,air(),run.duck>0)) {
        splash(item);
        if (!run.life) break;
      }
    } else {
      // Test in world units so phone orientation cannot change the score.
      if (flying() || magnetized()) {
        if(item.x>previous && dx<=0) collect(item,playerX,road-air()*jumpHeight-size*.34);
      } else if (course.canCollect(dx/run.speed,item.y-air())) {
        collect(item,playerX+dx*viewScale(),road-item.y*jumpHeight-size*.34);
      }
    }
  }
  const left=run.travel-(playerX+size)/viewScale();
  run.objects=run.objects.filter(item => item.x>left-(item.span||0)/2);
}

function sprite(img,x,y,w,h=w*img.height/img.width,angle=0) {
  ctx.save();
  ctx.translate(x,y);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(img,-w/2,-h/2,w,h);
  ctx.restore();
}
function parkLayer(top,bottom,offset) {
  const bg = pictures.park;
  const tile = Math.max(width,height*1.52);
  const x = (width-tile)*.5 - offset%(tile*2);
  const y = Math.floor(height*top);
  const h = Math.ceil(height*bottom)-y;
  for(let i=0; x+i*tile<width; i++) {
    if (x+(i+1)*tile<0) continue;
    ctx.save();
    ctx.translate(x+(i+i%2)*tile,y);
    ctx.scale(i%2?-1:1,1);
    ctx.drawImage(bg,0,top*bg.height,bg.width,(bottom-top)*bg.height,-.5,0,tile+1,h);
    ctx.restore();
  }
}
function park(distance) {
  if (!distance) parkLayer(0,1,0);
  else {
    parkLayer(0,.676,distance*.178);
    parkLayer(.676,.905,distance);
    parkLayer(.905,1,distance*1.18);
  }
  if (reduceMotion) return;
  const unit = Math.min(width,height);
  for (let i=0;i<22;i++) {
    const t = animationTime*(.05+(i%5)*.006);
    const x = ((i*.283+t*.55+Math.sin(t*7+i)*.04)%1)*width;
    const y = ((i*.569+t)%1)*height*.87;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(t*13+i);
    ctx.beginPath();
    ctx.ellipse(0,0,unit*(.005+.004*(i%3)),unit*.004,0,0,Math.PI*2);
    ctx.fillStyle = i%2 ? '#ffc2ccc9' : '#fff6e3cb';
    ctx.fill();
    ctx.restore();
  }
}
function shadow(x,y,w) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(1,.125);
  const grad = ctx.createRadialGradient(0,0,0,0,0,w/2);
  grad.addColorStop(0,'#853b1866');
  grad.addColorStop(1,'#963e1300');
  ctx.fillStyle = grad;
  ctx.fillRect(-w/2,-w/2,w,w);
  ctx.restore();
}
function star(x,y,r) {
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();
  ctx.moveTo(0,-r);
  for (let i=0;i<4;i++) {
    ctx.quadraticCurveTo(r*.12,-r*.12,r,0);
    ctx.rotate(Math.PI/2);
  }
  ctx.fillStyle = '#fffbd0';
  ctx.strokeStyle = '#ffae13';
  ctx.lineWidth=r*.16;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
function treat(x,y,w,phase) {
  const a = reduceMotion ? 0 : Math.sin(animationTime*4+phase);
  y+=w*a*.055;
  const glow = ctx.createRadialGradient(x,y,0,x,y,w*.77);
  glow.addColorStop(0,'#fff380');
  glow.addColorStop(.55,'#fff09a91');
  glow.addColorStop(1,'#ffec8700');
  ctx.fillStyle = glow;
  ctx.fillRect(x-w,y-w,2*w,2*w);
  sprite(pictures.treat,x,y,w,w*.66,-.48+a*.08);
  star(x-w*.37,y-w*.39,w*(.137+.046*a));
  star(x+w*.41,y+w*.25,w*(.09-.03*a));
}
function title() {
  if (!player || signingIn) {
    const compact=width/height<=1.18;
    const narrow=!compact && height<=520;
    const stacked=width<height*.64;
    const w=stacked ? Math.min(width*.448,height*.21) : compact ? Math.min(width*.25,height*.25) : Math.min(width*(narrow ? .19 : .24),height*.36);
    const lift=reduceMotion?0:Math.sin(animationTime*2.7)*w*.015;
    const group=['monika','thomas','dusya','olympus'];
    for(let i=0;i<group.length;i++){
      const right=i>=2, inner=i===1||i===2;
      const edge=stacked ? width/2-(inner ? .48 : .58)*w : compact ? width/2-(inner ? .5 : 1.47)*w :
        width*(narrow ? .113 : .154)+(inner ? .085 : -.085)*w;
      const x=right ? width-edge : edge;
      const y=height*(stacked ? .44 : compact ? .445 : .59)+(inner ? 1 : -1)*w*(compact && !stacked ? .08 : .33);
      ctx.save();
      ctx.translate(x,y+(i%2 ? lift : -lift));
      if(right) ctx.scale(-1,1);
      sprite(pictures[group[i]],0,0,w);
      ctx.restore();
    }
    return;
  }
  const portrait=width<=height*1.1;
  const unit = Math.min(width*.58,height*(portrait ? .397 : .515));
  const x = width*.5-unit*.33;
  const y = height*(portrait ? .534 : .564);
  const wave = reduceMotion ? 0 : Math.sin(animationTime*2.7);
  const bone = Math.min(height*(portrait ? .083 : .095),width*.098);
  const cx = x+unit*.55+bone*1.65;
  if (!portrait) {
    shadow(x,height*.738,unit*.85);
    sprite(pictures.puddle,cx,height*.727,bone*3.1);
  }
  sprite(pictures[dog],x,y+wave*unit*.013,unit,unit*2/3,-.055+wave*.018);
  for(let i=-1;i<=1;i++) treat(cx+i*bone*1.27,y+(i*i*.85-.48)*bone-Math.max(0,height-width)*.07,bone,i+1);
}
function jetFlame() {
  const wave=reduceMotion?0:Math.sin(run.time*43);
  ctx.save();
  ctx.translate(-size*.29,size*.005);
  ctx.scale(size,size);
  const glow=ctx.createRadialGradient(-.2,0,0,-.2,0,.4);
  glow.addColorStop(0,'#ffb319ca');
  glow.addColorStop(1,'#ff4a0000');
  ctx.fillStyle=glow;
  ctx.fillRect(-.65,-.4,.85,.8);
  for(const [scale,color] of [[1,'#de3211'],[.87,'#ff8612'],[.65,'#ffe536'],[.39,'#fffce2']]) {
    ctx.save();
    ctx.scale(scale*(1+wave*.07),scale);
    ctx.beginPath();
    ctx.moveTo(.04,0);
    ctx.quadraticCurveTo(-.04,-.23,-.43,-.14+wave*.03);
    ctx.lineTo(-.32,-.082);
    ctx.lineTo(-.63,.036*wave);
    ctx.lineTo(-.34,.064);
    ctx.lineTo(-.49,.147+wave*.023);
    ctx.quadraticCurveTo(-.08,.22,.04,0);
    ctx.fillStyle=color;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function shieldBubble(x,y) {
  const r=size*(.55+(reduceMotion ? 0 : .012*Math.sin(run.time*5)));
  ctx.save();
  ctx.translate(x,y);
  const glow=ctx.createRadialGradient(0,0,r*.5,0,0,r);
  glow.addColorStop(0,'#d7c6ff15');
  glow.addColorStop(.82,'#a575ff70');
  glow.addColorStop(1,'#ffeaffd9');
  ctx.beginPath();
  ctx.arc(0,0,r,0,Math.PI*2);
  ctx.fillStyle=glow;
  ctx.fill();
  ctx.strokeStyle='#7d39de';
  ctx.lineWidth=size*.034;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0,0,r*.88,3.8,4.52);
  ctx.lineCap='round';
  ctx.strokeStyle='#fff9df';
  ctx.lineWidth=size*.045;
  ctx.stroke();
  star(.72*r,-.68*r,r*.18);
  ctx.restore();
}
function magnetField(x,y) {
  ctx.save();
  ctx.lineWidth=size*.026;
  for(let i=0;i<2;i++) {
    const phase=reduceMotion ? .55 : (run.time*1.6+i*.5)%1;
    const radius=size*(.55+.28*(1-phase));
    ctx.globalAlpha=Math.sin(phase*Math.PI)*.82;
    ctx.strokeStyle=i ? '#20d4ff' : '#f1ffff';
    ctx.beginPath();
    ctx.ellipse(x,y,radius,radius*.79,0,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();
}
// A ribbon follows the turn. Its tip travels counterclockwise with the
// dog's nose, then the tail catches up as the paws reach for the ground.
function flipTrail(turn) {
  const sweep=Math.sin(Math.PI*turn);
  if(reduceMotion || sweep<.01) return;
  const tip=-2*Math.PI*turn-.38;
  ctx.save();
  ctx.scale(size,size);
  ctx.globalAlpha*=Math.min(1,sweep*3);
  function ribbon(radius,start,length,thickness,color) {
    ctx.beginPath();
    for(let i=0;i<=24;i++) {
      const u=i/24, angle=start+length*u;
      const r=radius+thickness*Math.sqrt(1-u);
      ctx.lineTo(r*Math.cos(angle),r*Math.sin(angle));
    }
    ctx.arc(0,0,radius,start+length,start,true);
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.fill();
  }
  const arc=3.55*sweep;
  ribbon(.53,tip,arc,.083,'#ff577b');
  ribbon(.55,tip,arc,.05,'#fff6b0');
  ribbon(.64,tip+.22,arc*.65,.024,'#ffb51f');
  ribbon(.48,tip+Math.PI,arc*.56,.03,'#fffde5');
  star(.57*Math.cos(tip),.57*Math.sin(tip),.12);
  for(let i=0;i<6;i++) {
    const a=tip+i*1.04+.45, r=.67+.075*Math.sin(i*4+turn*7);
    star(r*Math.cos(a),r*Math.sin(a),.045+.03*Math.cos(i*3+turn*10));
  }
  ctx.restore();
}
function runner() {
  const duck=run.duck>0;
  const jet=flying();
  const t = air();
  const lift = t*jumpHeight;
  let frame = run.finished || duck || run.landing ? 2 : run.jump || jet ? 0 : Math.floor(run.step*6)%6;
  let turn=0;
  if(run.flipStart){
    // Reserve the first push-off and the last 65 ms for an upright landing.
    const start=Math.min(.70,run.flipStart);
    const u=clamp((start-run.jump)/(start-.065),0,1);
    turn=u*u*(3-2*u);
    // Extend, pull the back legs in, tuck all four paws, then reach forward.
    frame=u<.09 ? 0 : u<.22 ? 4 : u<.78 ? 3 : u<.90 ? 2 : 1;
  }
  const sheet = pictures[sheets[dog]];
  const fw = sheet.width/3, fh = sheet.height/2;
  const base = road - lift - [20,1,0,4,0,9][run.flipStart?0:frame]*size/fw;
  shadow(playerX,road+size*.019,size*(1.07-.38*t));
  ctx.save();
  if (run.hurt && !reduceMotion && Math.floor(run.hurt*10)%2) ctx.globalAlpha=.52;
  if(duck) {
    ctx.strokeStyle='#fff5cf';ctx.lineWidth=size*.025;ctx.lineCap='round';
    for(let i=0;i<3;i++){
      const y=road-size*(.06+i*.095);
      ctx.beginPath();ctx.moveTo(playerX-size*(.68+i*.08),y);ctx.lineTo(playerX-size*.44,y);ctx.stroke();
    }
    ctx.translate(playerX,road);
    ctx.scale(1,.8);
    ctx.translate(0,-size*.34);
  } else {
    ctx.translate(playerX,base);
    if(run.landing && !reduceMotion){
      const bend=Math.sin(Math.PI*run.landing/.13);
      ctx.scale(1+.045*bend,1-.10*bend);
    }
    ctx.translate(0,-size*.34);
  }
  if(jet) {
    ctx.rotate(-.08+(reduceMotion?0:.03*Math.sin(run.time*8)));
    jetFlame();
  }
  if(run.flipStart) flipTrail(turn);
  if(run.jump){
    const pitch=.35*(.5-run.jump/jumpPeriod);
    const spin=reduceMotion ? -.22*Math.sin(Math.PI*turn) : -2*Math.PI*turn;
    ctx.rotate(pitch+spin);
  }
  // The pug's last pose extends slightly left of its grid cell.
  const split = dog==='olympus' && frame>=4;
  const sx = split && frame===5 ? 1156 : frame%3*fw;
  const sw = split ? (frame===4 ? 1156-fw : sheet.width-1156) : fw;
  ctx.drawImage(sheet,sx,Math.floor(frame/3)*fh,sw,fh,-size*.5,-size*.35,size,size*fh/fw);
  ctx.restore();
}
// Widen the view gradually so a fast obstacle is still visible before take-off.
function viewScale(){
  return Math.min(stride,width*(.61/run.viewSpeed+.135));
}
function pickup(x,image) {
  const bill=image===pictures.note;
  const w=size*(bill ? 1.25 : .85);
  if(x>width+w || x<-w) return;
  const wave=reduceMotion ? 0 : Math.sin(animationTime*5);
  const y=road-jumpHeight*1.04-size*.34+wave*w*.04;
  const glow=ctx.createRadialGradient(x,y,0,x,y,w*.88);
  glow.addColorStop(0,'#fffebe');
  glow.addColorStop(.55,'#ffec5d9c');
  glow.addColorStop(1,'#ffd43c00');
  ctx.fillStyle=glow;
  ctx.fillRect(x-w,y-w,2*w,2*w);
  sprite(image,x,y,w,bill ? w*.49 : w,(bill ? -.13 : .14)+.075*wave);
  star(x-w*.48,y-w*.28,w*.113);
  star(x+w*.43,y+w*.25,w*.092);
}
function obstacleSprite(item,x,scale) {
  const span=item.span*scale;
  if (item.kind==='bee') {
    const w=jumpHeight*.43, y=road-jumpHeight*.99;
    const phase=reduceMotion?0:Math.sin(animationTime*21);
    shadow(x,road,w);
    sprite(pictures.bee,x,y+phase*w*.035,w,w*.83,phase*.075);
  } else if(item.kind==='stack'){
    const h=item.clearance*jumpHeight;
    shadow(x,road,h*.85);
    sprite(pictures.stack,x,road-h*.49,h*.58,h);
  } else if(item.kind==='gate'){
    const h=size*1.41;
    shadow(x,road,h*1.22);
    sprite(pictures.gate,x,road-h*.45,h*1.08,h);
  } else if(item.kind==='ball'){
    const w=jumpHeight*item.clearance;
    const shift=(x-playerX)*Math.min(.27,.58/run.viewSpeed);
    const bounce=reduceMotion ? 0 : Math.abs(Math.sin(shift/w*5))*w*.115;
    shadow(x+shift,road,w*1.2);
    sprite(pictures.ball,x+shift,road-w*.47-bounce,w,w,reduceMotion ? 0 : 2*shift/w);
  } else if (item.kind==='hurdle') {
    const h=item.clearance*jumpHeight;
    shadow(x,road,span*1.35);
    sprite(pictures.hurdle,x,road-h*.46,span,h*1.08);
  } else {
    const puddleW=item.kind==='double'?span*.48:span;
    const h=Math.min(puddleW*.34,height*.083);
    if(item.kind==='double') {
      sprite(pictures.puddle,x-span*.27,road,puddleW,h);
      sprite(pictures.puddle,x+span*.27,road,puddleW,h);
    } else sprite(pictures.puddle,x,road,puddleW,h);
  }
}
function finishLine(x) {
  const tile=Math.min(size*.12,height*.035);
  if (x>width+tile*2) return;
  ctx.save();
  ctx.translate(x,road);
  for(let i=-1;i<1;i++) for(let j=-3;j<3;j++){
    ctx.fillStyle=(i+j)%2?'#59372c':'#fffadf';
    ctx.fillRect(i*tile,j*tile,tile+.5,tile+.5);
  }
  sprite(pictures.flag,2*tile,-5.7*tile,6.6*tile);
  ctx.restore();
}
function draw() {
  const home = mode==='home' || mode==='help';
  park(home ? 0 : run.scroll*width);
  if (home) {
    title();
    return;
  }
  const scale=viewScale();
  finishLine(playerX+(course.finish-run.travel)*scale);
  if(!run.doubleUntil) pickup(playerX+(run.noteX-run.travel)*scale,pictures.note);
  if(!run.jetUntil) pickup(playerX+(run.jetX-run.travel)*scale,pictures.jetpack);
  if(!run.magnetUntil) pickup(playerX+(run.magnetX-run.travel)*scale,pictures.magnet);
  if(run.shield==='available') pickup(playerX+(run.shieldX-run.travel)*scale,pictures.shield);
  if(!run.heartTaken) pickup(playerX+(run.heartX-run.travel)*scale,pictures.heart);
  if(!run.clockTaken) pickup(playerX+(run.clockX-run.travel)*scale,pictures.clock);
  const magnetic=magnetized();
  const lift=air();
  if(magnetic) magnetField(playerX,road-lift*jumpHeight-size*.34);
  for(const item of run.objects) {
    const x=playerX+(item.x-run.travel)*scale;
    const margin=Math.max(size,(item.span||0)*scale*.6);
    if (x>width+margin || x<-margin) continue;
    if (item.kind!=='treat') obstacleSprite(item,x,scale);
    else if (!item.used) {
      const ahead=(item.x-run.travel)/run.speed;
      const attract=magnetic && ahead>=0 && ahead<run.magnetUntil-run.time;
      const phase=attract ? clamp(1-ahead/.58,0,1) : 0;
      const pull=flying() ? clamp(1-ahead,0,1)**2 : phase**2;
      const arc=reduceMotion ? 0 : .18*Math.sin(Math.PI*phase);
      const y=road-(item.y+pull*(lift-item.y)+arc)*jumpHeight-size*.34;
      treat(x,y,Math.min(size*.30,scale*.128),item.x*3);
    }
  }
  if(run.shield==='active') shieldBubble(playerX,road-lift*jumpHeight-size*.34);
  runner();
  for(const p of particles) {
    ctx.globalAlpha=p.life;
    if (p.kind==='sparkle') star(p.x,p.y,p.scale);
    else {
      ctx.fillStyle = p.kind==='water' ? '#6fd9ff' : '#fff3d4';
      ctx.beginPath();
      ctx.ellipse(p.x,p.y,p.scale*.7,p.scale,p.vx*.01,0,2*Math.PI);
      ctx.fill();
    }
  }
  ctx.globalAlpha=1;
}
function frame(time) {
  const dt = Math.min(.075,(time-lastTime)/1000);
  lastTime = time;
  if (mode==='run' || (mode==='home' && !reduceMotion && !$('board').open)) {
    if (mode==='run') {
      // Small substeps prevent a skipped frame from passing through a collectible.
      const count = Math.ceil(dt*120);
      for(let i=0;i<count && mode==='run';i++) tick(dt/count);
    } else animationTime+=dt;
    draw();
  }
  requestAnimationFrame(frame);
}

function closeDialog() {
  setMode(mode==='pause'?'run':'home');
  draw();
}
function proceed() {
  if (mode==='pause') setMode('run');
  else if (!player || signingIn) closeDialog();
  else start();
}
function pause() {
  if (mode==='run' && run.life && !run.finished) setMode('pause');
}
$('go').onclick=proceed;
$('start').onclick=start;
$('stop').onclick=pause;
$('close').onclick=closeDialog;
$('back').onclick=()=>{setMode('home');draw()};
$('help').onclick=()=>setMode('help');
$('sound').onclick=()=>{
  muted=!muted;
  write('mute',Number(muted));
  updateSound();
  enableAudio();
  tone(660,970,.19);
  $('sound').blur();
};
const gestures=bindGestures(canvas,()=>mode==='run' && run.life>0 && !run.finished && !flying(),jump,slide);
window.addEventListener('keydown',e=>{
  if ($('board').open || e.target.tagName==='INPUT') return;
  if (mode==='home' && (!player || signingIn)) return;
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if(mode==='run' && ['ArrowDown','KeyS'].includes(e.code)){
    e.preventDefault();
    if(run.jump<=.16) slide();
  } else if (e.code==='Escape' || e.code==='KeyP') {
    if (mode==='run') pause();
    else if (mode!=='home') closeDialog();
  } else if (['Space','ArrowUp','KeyW'].includes(e.code)) {
    if (e.code==='Space' && e.target.tagName==='BUTTON') return;
    e.preventDefault();
    if (mode==='run') jump();
    else if (mode==='home') start();
    else if (mode==='pause') proceed();
  }
});
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden) pause()});
window.addEventListener('resize',resize);
updateSound();
resize();
setMode('home');
const dogImages=[...Object.keys(dogs),...Object.values(sheets)].map(id=>id+'.webp');
Promise.all(['park.webp',...dogImages,'puddle.svg','treat.svg','hurdle.svg','bee.svg','flag.svg','stack.svg','gate.svg','ball.svg','note.svg','jetpack.svg','magnet.svg','shield.svg','heart.svg','clock.svg'].map(async filename=>{
  const img = new Image();
  img.src = window.embeddedAssets?.[filename] || 'assets/'+filename+'?v='+document.documentElement.dataset.assets;
  await img.decode();
  pictures[filename.split('.')[0]]=img;
})).then(()=>{
  ready=true;
  $('start').disabled=false;
  draw();
  requestAnimationFrame(frame);
}).catch(()=>{
  $('message').textContent='Не удалось загрузить картинки. Обнови страницу.';
  $('message').hidden=false;
});

// A nickname is reserved by a random browser key. Only the server sees the key.
// Only scores are seasonal. Keep the saved nick and browser key across resets.
const season=3;
const weekLength=7*86400000;
const scoreKey=id=>onlineGame ? 'score.s'+season+'.10km.'+id : 'score.10km.'+id;
const scoreURL='https://monika-run-scores.velvetycoin3.chatgpt.site/api/scores';
const board=$('board');
let boardRequest=0, historyView=false, activeWeek=0, nextMonday=0, resetTimer;
const dayLabel=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',year:'numeric'});
function period(week){
  const last=week+6*86400000;
  return dayLabel.formatRange ? dayLabel.formatRange(week,last) : dayLabel.format(week)+' — '+dayLabel.format(last);
}
// Derive the deadline from the server so a phone in another time zone
// uses the same week, including when a suspended tab wakes up.
function setWeek(week,now){
  if(!week || week<activeWeek) return;
  if(player && player.week<week) {
    player.week=week;
    player.pending=false;
    setBest({meters:0,treats:null,dog});
    saveProfile(player);
    if(mode==='end') {
      $('high').textContent='0 м';
      syncStatus(player,'Новая неделя! Рейтинг начался заново.');
    }
  }
  activeWeek=week;
  nextMonday=Date.now()+week+weekLength-now;
  clearTimeout(resetTimer);
  resetTimer=setTimeout(rollover,Math.max(1,nextMonday-Date.now()+10));
}
function rollover(){
  if(!nextMonday || Date.now()<nextMonday) return;
  const now=activeWeek+weekLength+(Date.now()-nextMonday);
  setWeek(activeWeek+Math.floor((now-activeWeek)/weekLength)*weekLength,now);
  if(board.open) selectBoard(historyView);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden) rollover()});
window.addEventListener('pageshow',rollover);
function boneCount(n) {
  const word=n%100>=11 && n%100<=14 ? 'косточек' :
    n%10===1 ? 'косточка' : n%10>=2 && n%10<=4 ? 'косточки' : 'косточек';
  return n+' '+word;
}
function scoreText(score) {
  return score.meters+' м'+(score.treats==null?'':' · '+boneCount(score.treats));
}
function setBest(score) {
  record=score.meters;
  bestTreats=score.treats;
  bestDog=score.dog;
  player.best={meters:record,treats:bestTreats,dog:bestDog};
  $('record').textContent=record+' м';
}
function saveProfile(p) {
  write(scoreKey(p.id),JSON.stringify({week:p.week,best:p.best,pending:p.pending}));
}
function getKey(id) {
  const name='key.'+id;
  let key=pref(name);
  if (!key) {
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    key=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
    write(name,key);
  }
  if (pref(name)!==key) throw Error('storage');
  return key;
}
async function request(payload,archive=false) {
  const stop=new AbortController();
  const timer=setTimeout(()=>stop.abort(),12000);
  try {
    const result=await fetch(scoreURL+(archive?'?history=1':''),{
      ...(payload?{method:'POST',body:JSON.stringify(payload)}:{}),
      cache:'no-store',credentials:'omit',signal:stop.signal
    });
    const data=await result.json();
    if(!result.ok && data.error!=='week') throw Error(String(result.status));
    setWeek(data.week,data.now);
    return data;
  } finally {clearTimeout(timer)}
}
function switchProfile(open) {
  signingIn=open;
  $('app').classList.toggle('signing',open);
  $('login').hidden=!open;
  $('roster').hidden=$('start').hidden=open;
  $('loginError').hidden=true;
  $('cancelLogin').hidden=!player;
  $('nickname').value=player?.nick || pref('lastNick') || '';
  $('who').textContent=player?.nick || '';
  setMode('home');
  if (ready) draw();
}
// Recover pre-login identities even when their old scores are no longer ranked.
async function restoreOldKey(){
  const key=pref('playerKey');
  if (!onlineGame || !key || pref('migrated')) return;
  const {player:old}=await request({action:'profile',key});
  if(old) {
    write('key.'+old.nick.toLowerCase(),key);
    if(!pref('lastNick')) write('lastNick',old.nick);
    if(!$('nickname').value && !player) $('nickname').value=old.nick;
  }
  write('migrated',1);
}
function loginError(text){
  $('loginError').textContent=text;
  $('loginError').hidden=false;
}
const oldKey=restoreOldKey().catch(()=>false);
async function signIn(savedKey=null) {
  if ($('enter').disabled) return;
  const nick=$('nickname').value.trim().normalize('NFC');
  if (!/^[a-zа-яё0-9][a-zа-яё0-9 _-]{0,15}$/i.test(nick)) {
    loginError('Начни с буквы или цифры. Можно добавить пробел, дефис или подчёркивание.');
    return;
  }
  const id=nick.toLowerCase();
  $('loginError').hidden=true;
  $('login').hidden=!!savedKey;
  $('resuming').hidden=!savedKey;
  $('nickname').disabled=$('cancelLogin').disabled=$('enter').disabled=true;
  $('enter').textContent='Входим…';
  try {
    if(await oldKey===false) await restoreOldKey();
    const key=savedKey || getKey(id);
    const action=savedKey?'resume':'login';
    const remote=onlineGame ? (await request({action,key,nick})).player : null;
    if(onlineGame && !remote) {
      forgetNick(id);
      loginError('Профиль не найден. Введи ник, чтобы войти.');
      return;
    }
    let local;
    try{local=JSON.parse(pref(scoreKey(id)))}catch{}
    const best=local?.best;
    const pending=!!(onlineGame && local?.week===activeWeek && local.pending && best &&
      course.better(best.meters,best.treats,remote.meters,remote.treats));
    player={nick:remote?.nick||nick,id,key,pending,week:activeWeek};
    setBest((pending || !onlineGame ? best : remote) || {meters:0,treats:null,dog});
    saveProfile(player);
    write('lastNick',player.nick);
    switchProfile(false);
    if (player.pending) syncBest(player);
    if (onlineGame && board.open) scores();
  } catch(err) {
    loginError(err.message==='409'?'Ник занят в другом браузере. Выбери другой.':
      err.message==='storage'?'Разреши сохранение данных в браузере для входа.':'Не удалось войти. Проверь связь и попробуй ещё раз.');
  } finally {
    $('resuming').hidden=true;
    $('login').hidden=!signingIn;
    $('nickname').disabled=$('cancelLogin').disabled=$('enter').disabled=false;
    $('enter').textContent='Войти';
    window.applyGameUpdate?.();
  }
}
$('login').onsubmit=e=>{
  e.preventDefault();
  signIn();
};
$('profile').onclick=()=>{switchProfile(true);$('nickname').select()};
$('cancelLogin').onclick=()=>switchProfile(false);
if(!onlineGame) $('loginNote').textContent='Локальная игра. Рекорды останутся в этом браузере.';

function syncStatus(p,text){
  if(player!==p || mode!=='end') return;
  $('sync').textContent=text;
  $('sync').hidden=false;
}
function syncBest(p) {
  if(!onlineGame || !p?.pending) return;
  if(p.sending) return p.sending;
  p.sending=(async()=>{
    syncStatus(p,'Отправляем рекорд…');
    try {
      while(p.pending) {
        const sent=p.best;
        const data=await request({action:'submit',season,week:p.week,key:p.key,nick:p.nick,...sent});
        if(data.error==='week'){
          // A fresh run may have superseded a delayed upload while it was in flight.
          if(p.pending && sent!==p.best) continue;
          if(data.week<p.week) throw Error('week');
          p.pending=false;
          if(player===p && data.player) setBest(data.player);
          saveProfile(p);
          syncStatus(p,'Неделя завершена. Начался новый зачёт!');
          break;
        }
        if(sent!==p.best) continue;
        if(course.better(sent.meters,sent.treats,data.player.meters,data.player.treats)) throw Error('stale');
        if(player===p) setBest(data.player);
        p.pending=false;
        saveProfile(p);
        const mine=data.rows.find(r=>r.mine);
        syncStatus(p,'Рекорд в таблице · место '+mine.place);
      }
    } catch {
      syncStatus(p,'Рекорд на устройстве. Повторим отправку, когда появится связь.');
    } finally {
      p.sending=null;
      window.applyGameUpdate?.();
    }
  })();
  return p.sending;
}
window.addEventListener('online',()=>{rollover();if(board.open) scores(); else syncBest(player)});

function entry(tag,cls,value) {
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=value;
  return el;
}
function showScores(rows){
  const list=$('standings');
  const mine=rows.find(r=>r.mine);
  const items=[];
  let lastWeek;
  for(const r of rows){
    if(historyView && lastWeek!==r.week){
      items.push(entry('li','period',period(r.week)));
      lastWeek=r.week;
    }
    const row=entry('li',r.mine?'mine':'','');
    const name=entry('span','name',r.nick);
    name.append(entry('small','',dogs[r.dog]+(r.mine?' · ты':'')));
    const points=entry('strong','points',r.meters+' м');
    if(r.treats!=null){
      const bones=entry('span','bones',r.treats);
      bones.setAttribute('aria-label',boneCount(r.treats));
      const icon=$('stats').querySelector('img').cloneNode();
      icon.alt='';
      bones.prepend(icon);
      points.append(bones);
    }
    const place=entry('span','place',r.place || '');
    if(historyView) {
      const cup=$('boardTitle').querySelector('img').cloneNode();
      cup.className='cup';
      cup.alt='Первое место';
      place.append(cup);
    }
    row.append(place,entry('span','portrait '+r.dog,''),name,points);
    items.push(row);
  }
  const oldTop=list.scrollTop;
  list.replaceChildren(...items);
  list.scrollTop=oldTop;
  if(historyView){
    $('feedback').textContent=rows.length?'':'После первой недели с забегами здесь появятся победители.';
    return;
  }
  $('weekDates').textContent=period(activeWeek);
  $('localBest').textContent=record?'Твой рекорд недели · '+scoreText(player.best)+' · '+dogs[bestDog]:'';
  $('feedback').textContent=player?.pending?'Рекорд ждёт отправки. Нажми «Обновить».':
    mine ? 'Твоё место — '+mine.place+' · '+scoreText(mine):
    !rows.length?'Пока нет результатов. Открой счёт!':'';
  $('unlist').hidden=!player;
  $('unlist').textContent=mine?'Убрать мой счёт':'Освободить ник';
}
async function scores(remove=false){
  const seq=++boardRequest;
  if(remove) $('weekTab').disabled=$('historyTab').disabled=true;
  const archive=historyView && !remove;
  const p=player;
  $('refreshScores').disabled=$('unlist').disabled=true;
  $('feedback').textContent='Загружаем рекорды…';
  try {
    if(remove) await p.sending;
    else if(!archive) await syncBest(p);
    if(seq!==boardRequest) return;
    const result=await request(!archive && p ? {action:remove?'remove':'mine',key:p.key} : null,archive);
    if(remove && p===player){
      p.pending=false;
      saveProfile(p);
      forgetNick(p.id);
      player=null;
      record=0;
      bestTreats=null;
      switchProfile(true);
      board.close();
      return;
    }
    if(seq!==boardRequest || player!==p) return;
    showScores(result.rows);
  }catch{
    if(seq===boardRequest) $('feedback').textContent='Нет связи с таблицей. Попробуй обновить.';
  }finally{
    if(remove) $('weekTab').disabled=$('historyTab').disabled=false;
    if(seq===boardRequest) $('refreshScores').disabled=$('unlist').disabled=false;
    window.applyGameUpdate?.();
  }
}
function selectBoard(archive){
  historyView=archive;
  $('weekTab').setAttribute('aria-pressed',String(!archive));
  $('historyTab').setAttribute('aria-pressed',String(archive));
  $('weekDates').hidden=$('rule').hidden=$('localBest').hidden=archive;
  $('weekDates').textContent=activeWeek?period(activeWeek):'';
  $('localBest').textContent='';
  $('schedule').textContent=archive?'Победители прошлых недель':'Каждый понедельник в 00:00 по Москве — новый зачёт';
  $('standings').setAttribute('aria-label',archive?'Победители прошлых недель':'Рекорды недели');
  $('standings').replaceChildren();
  $('unlist').hidden=true;
  scores();
}
$('weekTab').onclick=()=>selectBoard(false);
$('historyTab').onclick=()=>selectBoard(true);
function openScores(){
  rollover();
  $('localBest').textContent=record?'Личный рекорд · '+scoreText(player.best)+' · '+dogs[bestDog]:'';
  $('standings').replaceChildren();
  $('unlist').hidden=true;
  board.showModal();
  board.scrollTop=0;
  if (!onlineGame){
    $('refreshScores').hidden=true;
    const link=entry('a','','Открыть игру с общей таблицей');
    link.href='https://hueten1488.github.io/monika-run/#scores';
    $('feedback').replaceChildren(link);
    return;
  }
  $('boardTabs').hidden=$('schedule').hidden=false;
  selectBoard(false);
}
$('best').onclick=$('openBoard').onclick=openScores;
$('refreshScores').onclick=()=>scores();
$('unlist').onclick=()=>{
  if(confirm('Освободить ник «'+player.nick+'» и удалить рекорд этой недели? Прошлые победы останутся в истории.')) scores(true);
};
$('boardClose').onclick=()=>board.close();
board.onclose=()=>{
  document.activeElement?.blur();
  window.applyGameUpdate?.();
};
switchProfile(true);
if(pref('lastNick')) $('login').hidden=true;
// Wait for updates.js to restore any unfinished nickname edit before resuming.
document.addEventListener('DOMContentLoaded',async()=>{
  const nick=pref('lastNick');
  const key=nick && pref('key.'+nick.toLowerCase());
  $('login').hidden=false;
  if(!$('login').dataset.draft && key && /^[0-9a-f]{64}$/.test(key)){
    $('nickname').value=nick;
    await signIn(key);
  }
  if(location.hash==='#scores' && !board.open) openScores();
});
