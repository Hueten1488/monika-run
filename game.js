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
let record = read('best');
let ready = false;
const dogs = {monika:'Моника',olympus:'Олимпус'};
function pref(key) {
  try {return localStorage.getItem('monika.'+key)} catch {return null}
}
function dogPref(key){return pref(key)==='olympus'?'olympus':'monika'}
let dog=dogPref('dog'), bestDog=dogPref('bestDog');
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
  jumpHeight = Math.min(height*.302, width*.365);
  stride = Math.min(width*.565,height*.95);
  if (ready) draw();
}
function setMode(next) {
  mode = next;
  $('app').dataset.mode = next;
  const home = next === 'home' || next === 'help';
  const dialog = !['home','run'].includes(next);
  $('home').hidden = $('best').hidden = !home;
  $('stats').hidden = home;
  $('race').hidden = next!=='run';
  $('reward').hidden = next!=='run' || !recovering();
  $('stop').hidden = next !== 'run';
  $('help').hidden = !home;
  $('openBoard').hidden = next !== 'end';
  $('record').textContent = record + ' м';
  $('shade').hidden = !dialog;
  $('home').inert = document.querySelector('header').inert = dialog;
  $('message').hidden = next !== 'run' || run.hint <= 0;
  if (dialog) {
    $('how').hidden = next !== 'help';
    $('result').hidden = next === 'help';
    $('back').hidden = next === 'help';
    $('heading').textContent = next === 'help' ? 'Как играть' :
      next === 'pause' ? 'Пауза' : run.finished ? 'Финиш!' : run.newBest ? 'Новый рекорд!' : 'Забег окончен';
    $('go').textContent = next === 'help' ? 'Играть' : next === 'pause' ? 'Продолжить' : 'Ещё раз';
    if (!home) {
      $('distance').textContent = Math.floor(run.meters) + ' м';
      $('recap').hidden=next!=='end';
      $('recap').textContent=run.finished ? (run.hits===0?'Без единой ошибки!':'Дистанция пройдена!') :
        ({bee:'Под пчелой беги без прыжка.',double:'Две лужи — один прыжок.',hurdle:'Пройди над барьером в верхней точке прыжка.',water:'Прыгай в начале дуги из косточек.'})[run.lastHit];
      $('total').textContent = run.treats;
      $('high').textContent = record + ' м';
    }
    $('go').focus({preventScroll:true});
  } else document.activeElement?.blur();
}
function recovering() {
  return run && run.life>0 && run.life<fullLife && !run.recovered;
}
function updateDistance() {
  const meters=Math.floor(run.meters);
  $('meters').textContent=meters+' м';
  $('progress').style.width=(meters/(course.finish*10)*100)+'%';
  $('track').setAttribute('aria-valuenow',meters);
}
function hud() {
  $('treats').textContent = run.treats;
  updateDistance();
  $('reward').hidden=!recovering();
  if (recovering()) $('reward').textContent='♥ '+run.recovery+' / '+course.recovery;
  $('lives').setAttribute('aria-label','Осталось сердечек — ' + run.life);
  [...$('lives').children].forEach((el,i) => el.classList.toggle('lost',i >= run.life));
}
function message(text, duration=1.35) {
  $('message').textContent = text;
  $('message').hidden = false;
  run.hint = duration;
}
function start() {
  if (!ready) return;
  enableAudio();
  particles = [];
  run = {life:fullLife,treats:0,meters:0,time:0,travel:0,jump:0,buffer:0,hurt:0,
    hint:0,speed:course.pace(0),objects:[],next:2.35,previous:0,step:0,newBest:false,
    hits:0,recovery:0,recovered:false,finished:false,celebration:0};
  for (let i=0; i<3; i++) addTreat(.64+i*.215,0);
  hud();
  setMode('run');
  melody([523,659,784]);
  message(matchMedia('(pointer:coarse)').matches ? 'Коснись экрана для прыжка' : 'Прыжок — пробел или клик',2.45);
}
function end() {
  run.newBest = Math.floor(run.meters) > record;
  if (run.newBest) {
    record = Math.floor(run.meters);
    bestDog=dog;
    write('bestDog',bestDog);
    write('best',record);
  }
  if (!run.finished) melody(run.newBest ? [523,659,784,1047] : [494,392,330]);
  setMode('end');
}
function jump() {
  if (mode !== 'run' || run.life === 0 || run.finished) return;
  if (run.jump > 0) {
    if (run.jump < .13) run.buffer = .14;
    return;
  }
  run.jump = jumpPeriod;
  run.buffer = 0;
  burst(playerX,road,'dust',5);
  tone(300,820,.2,.04,0,'triangle');
}
function air() {
  return course.height(run.jump);
}
// World positions stay in units of travel so rotating a phone preserves the jump timing.
function addTreat(x,y) {
  run.objects.push({kind:'treat',x,y});
}
function layoutTrack() {
  while (run.next-run.travel<width/stride+1 && run.next<course.finish-1.6) {
    const item=course.obstacle(run.next,run.previous);
    run.objects.push(item);
    const half=jumpPeriod*course.pace(item.x)/2;
    for (let i=-2; i<=2; i++) {
      const t=i*.405;
      addTreat(item.x+t*half,item.kind==='bee'?0:1-t*t);
    }
    run.previous=item.x;
    run.next=item.next;
  }
}
function introduce(item,dx) {
  if (!item.introduction || dx>1.17*run.speed) return;
  item.introduction=false;
  message({bee:'Пчела! Беги без прыжка',hurdle:'Перепрыгни барьер!',double:'Две лужи — один прыжок!'}[item.kind],1.28);
}
function celebrate() {
  run.finished=true;
  run.celebration=.95;
  run.jump=0;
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
  run.treats++;
  burst(x,y,'sparkle',6);
  const note = [659,784,880,988,1175][(run.treats-1)%5];
  tone(note,note*1.16,.145,.045);
  if (recovering() && ++run.recovery===course.recovery) {
    run.recovered=true;
    run.life++;
    message('+1 сердечко!');
    melody([660,880,1320]);
  }
  hud();
}
function splash(item) {
  item.used = true;
  run.life--;
  run.lastHit=item.kind;
  run.hits++;
  run.hurt=.48;
  burst(playerX+size*.12,road,item.kind==='water'||item.kind==='double'?'water':'dust',21);
  tone(260,72,.25,.095,0,'triangle');
  tone(420,135,.19,.04,.07);
  hud();
}
function tick(dt) {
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
  run.time+=dt;
  run.hint-=dt;
  if (run.hint<=0) $('message').hidden=true;
  run.jump=Math.max(0,run.jump-dt);
  run.buffer-=dt;
  if (run.buffer>0 && !run.jump) jump();
  run.speed=course.pace(run.travel);
  run.travel=Math.min(course.finish,run.travel+run.speed*dt);
  run.step += dt*(2.15+run.speed*.8);
  const lastMeter = Math.floor(run.meters);
  run.meters = run.travel*10;
  if (Math.floor(run.meters)!==lastMeter) {
    updateDistance();
    if (run.travel>=course.finish) {
      celebrate();
      return;
    }
    if (Math.floor(run.meters)%500===0 && run.hint<=0) {
      message(run.meters>=2000?'Финишная прямая!':Math.floor(run.meters)+' м! Браво, '+dogs[dog]+'!');
      melody([784,988,1175]);
    }
  }
  layoutTrack();
  for (const item of run.objects) {
    if (item.used) continue;
    const dx=item.x-run.travel;
    if (item.kind!=='treat') {
      introduce(item,dx);
      if (!run.hurt && course.hit(item,run.travel,air())) {
        splash(item);
        if (!run.life) break;
      }
    } else {
      const dy = (item.y-air())*jumpHeight;
      if (Math.abs(dx*stride-size*.09)<size*.42 && Math.abs(dy)<size*.41) {
        collect(item,playerX+dx*stride,road-item.y*jumpHeight-size*.34);
      }
    }
  }
  run.objects=run.objects.filter(item => item.x>run.travel-(playerX+size)/stride-(item.span||0)/2);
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
  const portrait=width<=height*1.1;
  const unit = Math.min(width*.61,height*(portrait ? .436 : .515));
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
function runner() {
  const t = air();
  const lift = t*jumpHeight;
  const frame = run.finished ? 2 : run.jump ? 0 : Math.floor(run.step*6)%6;
  const sheet = dog==='monika' ? pictures.run : pictures.pugRun;
  const fw = sheet.width/3, fh = sheet.height/2;
  const base = road - lift - [20,1,0,4,0,9][frame]*size/fw;
  shadow(playerX,road+size*.019,size*(1.07-.38*t));
  ctx.save();
  if (run.hurt && !reduceMotion && Math.floor(run.hurt*10)%2) ctx.globalAlpha=.52;
  ctx.translate(playerX,base-size*.34);
  if (run.jump) ctx.rotate(.35*(.5-run.jump/jumpPeriod));
  // The pug's last pose extends slightly left of its grid cell.
  const split = dog==='olympus' && frame>=4;
  const sx = split && frame===5 ? 1156 : frame%3*fw;
  const sw = split ? (frame===4 ? 1156-fw : sheet.width-1156) : fw;
  ctx.drawImage(sheet,sx,Math.floor(frame/3)*fh,sw,fh,-size*.5,-size*.35,size,size*fh/fw);
  ctx.restore();
}
function obstacleSprite(item,x) {
  const span=item.span*stride;
  if (item.kind==='bee') {
    const w=jumpHeight*.43, y=road-jumpHeight*.99;
    const phase=reduceMotion?0:Math.sin(animationTime*21);
    shadow(x,road,w);
    sprite(pictures.bee,x,y+phase*w*.035,w,w*.83,phase*.075);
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
  park(home ? 0 : run.travel*stride);
  if (home) {
    title();
    return;
  }
  finishLine(playerX+(course.finish-run.travel)*stride);
  for(const item of run.objects) {
    const x=playerX+(item.x-run.travel)*stride;
    const margin=item.span ? item.span*stride*.6 : size;
    if (x>width+margin || x<-margin) continue;
    if (item.kind!=='treat') obstacleSprite(item,x);
    else if (!item.used) treat(x,road-item.y*jumpHeight-size*.34,Math.min(size*.31,stride*.129),item.x*3);
  }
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
    animationTime+=dt;
    if (mode==='run') {
      // Small substeps prevent a skipped frame from passing through a collectible.
      const count = Math.ceil(dt*120);
      for(let i=0;i<count && mode==='run';i++) tick(dt/count);
    }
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
canvas.onpointerdown=e=>{
  if (e.isPrimary && e.button===0) {
    enableAudio();
    jump();
  }
};
window.addEventListener('keydown',e=>{
  if ($('board').open) return;
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code==='Escape' || e.code==='KeyP') {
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
Promise.all(['park.webp','monika.webp','run.webp','olympus.webp','pugRun.webp','puddle.svg','treat.svg','hurdle.svg','bee.svg','flag.svg'].map(async filename=>{
  const img = new Image();
  img.src = window.embeddedAssets?.[filename] || 'assets/'+filename;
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

// Shared leaderboard. No upload until the player explicitly submits their best.
const scoreURL='https://monika-run-scores.velvetycoin3.chatgpt.site/api/scores';
const board=$('board');
let myRow=null, pending=false;
function playerKey(){
  const key=pref('playerKey');
  if (key) return key;
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const generated=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
  write('playerKey',generated);
  return pref('playerKey');
}
function entry(tag,cls,value) {
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=value;
  return el;
}
function showScores(rows,action){
  const list=$('standings');
  myRow=rows.find(r=>r.mine);
  const items=rows.map(r=>{
    const row=entry('li',r.mine?'mine':'','');
    const name=entry('span','name',r.nick);
    name.append(entry('small','',dogs[r.dog]+(r.mine?' · ты':'')));
    row.append(entry('span','place',r.place),entry('span','portrait '+r.dog,''),name,entry('strong','',r.meters+' м'));
    return row;
  });
  const oldTop=list.scrollTop;
  list.replaceChildren(...items);
  list.scrollTop=action==='submit'?0:oldTop;
  if(action==='submit') list.querySelector('.mine')?.scrollIntoView({block:'nearest'});
  $('feedback').textContent=myRow ? 'Твоё место — '+myRow.place+' · '+myRow.meters+' м' :
    action==='remove'?'Результат убран. Личный рекорд сохранён.':
    !record?'Заверши забег, чтобы попасть в таблицу.':
    !rows.length?'Пока нет результатов. Открой счёт!':'';
  $('unlist').hidden=!myRow;
  $('submitBest').hidden=!record || record<40 || (myRow && myRow.meters>=record);
  $('nickname').disabled=$('nickname').hidden=$('nickLabel').hidden=!!myRow;
  $('publishScore').textContent=(myRow?'Обновить':'Опубликовать')+' · '+record+' м';
}
async function scores(action='mine'){
  if (pending) return;
  const key=action==='submit'?playerKey():pref('playerKey');
  if(action==='submit' && !key){
    $('feedback').textContent='Разреши сохранение данных в браузере, чтобы записать результат.';
    return;
  }
  const nick=myRow?.nick || $('nickname').value.trim().normalize('NFC');
  if (action==='submit' && !/^[a-zа-яё0-9][a-zа-яё0-9 _-]{0,15}$/i.test(nick)){
    $('feedback').textContent='Начни ник с буквы или цифры. Можно добавить пробел, дефис или подчёркивание.';
    return;
  }
  pending=true;
  const stop=new AbortController();
  const timer=setTimeout(()=>stop.abort(),12000);
  const controls=[$('publishScore'),$('refreshScores'),$('unlist')];
  controls.forEach(button=>button.disabled=true);
  $('feedback').textContent=action==='mine'?'Загружаем рекорды…':'Сохраняем…';
  try {
    const payload={key,action};
    if(action==='submit') Object.assign(payload,{nick,meters:record,dog:bestDog});
    const result=await fetch(scoreURL,{
      ...(key?{method:'POST',body:JSON.stringify(payload)}:{}),
      cache:'no-store',credentials:'omit',signal:stop.signal
    });
    if(result.status===409){
      $('feedback').textContent='Ник уже занят. Выбери другой.';
      return;
    }
    if(!result.ok) throw Error();
    const data=await result.json();
    showScores(data.rows,action);
  }catch{
    $('feedback').textContent='Нет связи с таблицей. Личный рекорд на месте. Попробуй обновить.';
  }finally{
    clearTimeout(timer);
    controls.forEach(button=>button.disabled=false);
    pending=false;
  }
}
function openScores(){
  $('localBest').textContent=record?'Личный рекорд · '+record+' м · '+dogs[bestDog]:'Общий зачёт по дистанции';
  board.showModal();
  board.scrollTop=0;
  if(location.origin!=='https://hueten1488.github.io'){
    $('refreshScores').hidden=true;
    const link=entry('a','','Открыть игру с общей таблицей');
    link.href='https://hueten1488.github.io/monika-run/#scores';
    $('feedback').replaceChildren(link);
    return;
  }
  scores();
}
$('best').onclick=$('openBoard').onclick=openScores;
$('refreshScores').onclick=()=>scores();
$('submitBest').onsubmit=e=>{e.preventDefault();scores('submit')};
$('unlist').onclick=()=>{
  if(confirm('Убрать результат из общей таблицы? Личный рекорд останется в этом браузере.')) scores('remove');
};
$('boardClose').onclick=()=>board.close();
board.onclose=()=>document.activeElement?.blur();
if(location.hash==='#scores') openScores();
