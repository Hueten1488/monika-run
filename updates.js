// A cached Pages entry and a tab restored by Safari both need a fresh check.
// Run after game.js. The portable game has no update script.
(() => {
  if (!/^https?:$/.test(location.protocol)) return;
  const build=document.documentElement.dataset.build;
  const url=new URL(location.href);
  const marker='_leagueUpdate';
  const restored=url.searchParams.get(marker);
  const storageKey='monika.update.'+url.pathname;
  let checking=null, next='', replacing=false, lastCheck=0;

  // Replace only this history entry. Keep the public link, query and #scores.
  if(restored) {
    url.searchParams.delete(marker);
    history.replaceState(history.state,'',url);
    try {
      const state=JSON.parse(sessionStorage.getItem(storageKey));
      sessionStorage.removeItem(storageKey);
      if(state?.token===restored) {
        $('nickname').value=state.nick;
        updatePrevious();
        $('importBest').checked=state.importBest;
        if(!state.signedIn && (state.nick!==pref('lastNick') || state.importBest)) {
          $('login').dataset.draft='1';
        }
      }
    } catch { /* The ordinary sign-in screen also works without session storage. */ }
  }

  function apply() {
    if(!next || replacing || document.hidden) return;
    if(typeof mode!=='undefined' && (mode!=='home' || $('enter').disabled ||
      player?.sending || (board.open && location.hash!=='#scores') ||
      $('refreshScores').disabled || document.activeElement===$('nickname'))) return;
    const dest=new URL(location.href);
    const token=next+'-'+Date.now();
    dest.searchParams.set(marker,token);
    try {
      const signedIn=!!player && !signingIn;
      const nick=signedIn ? player.nick : $('nickname').value;
      sessionStorage.setItem(storageKey,JSON.stringify({token,nick,signedIn,importBest:$('importBest').checked}));
    } catch { /* Storage restrictions should not pin a browser to an old build. */ }
    replacing=true;
    location.replace(dest);
  }
  window.applyGameUpdate=apply;
  $('nickname')?.addEventListener('blur',()=>setTimeout(apply,0));

  async function check() {
    if(checking || replacing || document.hidden) return;
    if(next) return apply();
    const now=Date.now();
    lastCheck=now;
    const stop=new AbortController();
    checking=stop;
    const timer=setTimeout(()=>stop.abort(),7000);
    try {
      const response=await fetch('./index.html?check='+now,{
        cache:'no-store',credentials:'omit',signal:stop.signal
      });
      if(!response.ok) return;
      const found=(await response.text()).match(/<html\b[^>]*\bdata-build="([a-f0-9]{16})"/i)?.[1];
      if(!stop.signal.aborted && found && found!==build) next=found;
    } catch { /* Keep the loaded game playable until the next check. */ }
    finally { clearTimeout(timer); if(checking===stop) checking=null; }
    apply();
  }
  window.addEventListener('pageshow',e=>{if(e.persisted) check()});
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden) return check();
    // Discard requests suspended with the page, even on a quick tab switch.
    checking?.abort();
    checking=null;
  });
  window.addEventListener('focus',()=>{if(Date.now()-lastCheck>750) check()});
  window.addEventListener('online',check);
  // A fresh navigation has already bypassed the cache. Never chain reloads.
  if(restored) lastCheck=Date.now();
  else check();
})();
