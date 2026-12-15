const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const vm = require('node:vm');

const root=resolve(__dirname,'..');
const source=readFileSync(resolve(root,'updates.js'),'utf8');
const build='0123456789abcdef';
const entry='https://example.test/monika-run/?v=5#scores';

test('The published page matches the scripts, styles and assets',()=>{
  execFileSync(process.execPath,['bundle.mjs','--check'],{cwd:root});
  assert.match(readFileSync(resolve(root,'index.html'),'utf8'),/updates\.js\?v=[a-f0-9]{16}/);
});

function browser(href=entry) {
  const events={}, calls=[], visits=[];
  const on=(name,fn)=>{events[name]=fn};
  const page={
    window:{addEventListener:on}, document:{documentElement:{dataset:{build}},addEventListener:on},
    location:{href,hash:new URL(href).hash,protocol:'https:',replace:url=>visits.push(url)},
    history:{replaceState:(_,title,url)=>page.location.href=url.href},
    sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    mode:'home',player:null,board:{open:true},$:()=>({addEventListener(){}}),
    URL,AbortController,setTimeout,clearTimeout,
    fetch:async(url,options)=>{
      calls.push({url,options});
      return {ok:true,text:async()=>page.html};
    },
    html:'<html data-build="'+build+'">'
  };
  vm.runInNewContext(source,page);
  return {page,events,calls,visits};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('Tab restoration checks the network and postpones new code until the menu',async()=>{
  const {page,events,calls,visits}=browser();
  await settle();
  assert.equal(visits.length,0);
  assert.equal(calls[0].options.cache,'no-store');
  page.html='<html data-build="fedcba9876543210">';
  page.mode='pause';
  events.pageshow({persisted:true});
  await settle();
  assert.equal(calls.length,2);
  assert.equal(visits.length,0);
  page.mode='home';
  page.window.applyGameUpdate();
  page.window.applyGameUpdate();
  assert.equal(visits.length,1);
  assert.ok(visits[0].searchParams.has('_leagueUpdate'));
  const restored=browser(visits[0].href);
  await settle();
  assert.equal(restored.page.location.href,entry);
  assert.equal(restored.calls.length,0);
});

test('Bad responses and offline checks leave the current game running',async()=>{
  const {page,events,visits}=browser();
  await settle();
  page.html='<html>Unavailable</html>';
  await events.online();
  page.fetch=async()=>{throw Error('offline')};
  await events.online();
  assert.equal(visits.length,0);
});
