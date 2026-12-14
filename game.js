'use strict';

const $ = id => document.getElementById(id);
const canvas = $('park');
const ctx = canvas.getContext('2d', {alpha:false});
const pictures = {};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const random = (lo, hi) => lo + Math.random() * (hi - lo);
const jumpPeriod = 0.83;
const fullLife = 3;
let width, height, road, size, playerX, jumpHeight, stride;
let mode = 'home', animationTime = 0, lastTime = 0;
let run, particles = [], audio, muted = read('mute') === 1;
let record = read('best');
let ready = false;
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
  $('stop').hidden = next !== 'run';
  $('help').hidden = !home;
  $('record').textContent = record + ' м';
  $('shade').hidden = !dialog;
  $('home').inert = document.querySelector('header').inert = dialog;
  $('message').hidden = next !== 'run' || run.hint <= 0;
  if (dialog) {
    $('how').hidden = next !== 'help';
    $('result').hidden = next === 'help';
    $('back').hidden = next === 'help';
    $('heading').textContent = next === 'help' ? 'Как играть' :
      next === 'pause' ? 'Пауза' : run.newBest ? 'Новый рекорд!' : 'Забег окончен';
    $('go').textContent = next === 'help' ? 'Играть' : next === 'pause' ? 'Продолжить' : 'Ещё раз';
    if (!home) {
      $('distance').textContent = Math.floor(run.meters) + ' м';
      $('total').textContent = run.treats;
      $('high').textContent = record + ' м';
    }
    $('go').focus({preventScroll:true});
  } else document.activeElement?.blur();
}
function hud() {
  $('treats').textContent = run.treats;
  $('meters').textContent = Math.floor(run.meters) + ' м';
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
    hint:0,speed:.82,objects:[],next:2.08,step:0,newBest:false};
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
    write('best',record);
  }
  melody(run.newBest ? [523,659,784,1047] : [494,392,330]);
  setMode('end');
}
function jump() {
  if (mode !== 'run' || run.life === 0) return;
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
  const u = run.jump / jumpPeriod;
  return 4*u*(1-u);
}
// World positions stay in units of travel so rotating a phone preserves the jump timing.
function addTreat(x,y) {
  run.objects.push({kind:'treat',x,y});
}
function layoutTrack() {
  while (run.next - run.travel < width/stride + 1) {
    const x = run.next;
    const speed = Math.min(1.39, .82+x*.011);
    const half = jumpPeriod * speed / 2;
    const spread = random(.19,.27);
    run.objects.push({kind:'water',x,span:spread*speed});
    for (let i=-2; i<=2; i++) {
      const t = i*.405;
      addTreat(x+t*half, 1-t*t);
    }
    const gap = random(1.48,2.38) + Math.max(.0,.45 - x*.012);
    if (gap>1.86) {
      for (let i=-1; i<=1; i++) addTreat(x+(gap/2+i*.2)*speed,0);
    }
    run.next += gap*speed;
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
  if (run.treats%15===0 && run.life<fullLife) {
    run.life++;
    message('+1 сердечко!');
    melody([660,880,1320]);
  }
  hud();
}
function splash(item) {
  item.used = true;
  run.life--;
  run.hurt = .85;
  burst(playerX+size*.12,road,'water',21);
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
  if (!run.life) {
    if (run.hurt < .30) end();
    return;
  }
  run.time+=dt;
  run.hint-=dt;
  if (run.hint<=0) $('message').hidden=true;
  run.jump=Math.max(0,run.jump-dt);
  run.buffer-=dt;
  if (run.buffer>0 && !run.jump) jump();
  run.speed = Math.min(1.39,.82+run.travel*.011);
  run.travel += run.speed*dt;
  run.step += dt*(2.15+run.speed*.8);
  const lastMeter = Math.floor(run.meters);
  run.meters = run.travel*10;
  if (Math.floor(run.meters)!==lastMeter) {
    $('meters').textContent = Math.floor(run.meters)+' м';
    if (Math.floor(run.meters)%100===0 && run.hint<=0) {
      message(Math.floor(run.meters)+' м! Молодец, Моника!');
      melody([784,988,1175]);
    }
  }
  layoutTrack();
  for (const item of run.objects) {
    if (item.used) continue;
    const dx = (item.x-run.travel)*stride;
    if (item.kind==='water') {
      if (!run.hurt && Math.abs(dx)<item.span*stride*.41+size*.105 && air()<.11) splash(item);
    } else {
      const dy = (item.y-air())*jumpHeight;
      if (Math.abs(dx-size*.09)<size*.42 && Math.abs(dy)<size*.41) {
        collect(item,playerX+dx,road-item.y*jumpHeight-size*.34);
      }
    }
  }
  run.objects=run.objects.filter(item => item.x>run.travel-(playerX+size)/stride);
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
  const unit = Math.min(width*.61,height*.515);
  const x = width*.5-unit*.33;
  const y = height*.564;
  const wave = reduceMotion ? 0 : Math.sin(animationTime*2.7);
  const bone = Math.min(height*.095,width*.098);
  const cx = x+unit*.55+bone*1.65;
  shadow(x,height*.738,unit*.85);
  sprite(pictures.puddle,cx,height*.727,bone*3.1);
  sprite(pictures.monika,x,y+wave*unit*.013,unit,unit*2/3,-.055+wave*.018);
  for(let i=-1;i<=1;i++) treat(cx+i*bone*1.27,y+(i*i*.85-.48)*bone-Math.max(0,height-width)*.07,bone,i+1);
}
function runner() {
  const t = air();
  const lift = t*jumpHeight;
  const frame = run.jump ? 0 : Math.floor(run.step*6)%6;
  const fw = pictures.run.width/3, fh = pictures.run.height/2;
  const base = road - lift - [20,1,0,4,0,9][frame]*size/fw;
  shadow(playerX,road+size*.019,size*(1.07-.38*t));
  ctx.save();
  if (run.hurt && !reduceMotion && Math.floor(run.hurt*10)%2) ctx.globalAlpha=.52;
  ctx.translate(playerX,base-size*.34);
  if (run.jump) ctx.rotate(.35*(.5-run.jump/jumpPeriod));
  ctx.drawImage(pictures.run,frame%3*fw,Math.floor(frame/3)*fh,fw,fh,-size*.5,-size*.35,size,size*fh/fw);
  ctx.restore();
}
function draw() {
  const home = mode==='home' || mode==='help';
  park(home ? 0 : run.travel*stride);
  if (home) {
    title();
    return;
  }
  for(const item of run.objects) {
    const x = playerX+(item.x-run.travel)*stride;
    if (x>width+size || x<-size) continue;
    if (item.kind==='water') sprite(pictures.puddle,x,road,Math.max(size*.65,item.span*stride));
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
  if (mode==='run' || (mode==='home' && !reduceMotion)) {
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
  if (mode==='run' && run.life) setMode('pause');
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
Promise.all(['park.webp','monika.webp','run.webp','puddle.svg','treat.svg'].map(async filename=>{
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
