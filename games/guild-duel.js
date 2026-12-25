
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const ITEMS={
  glass:{i:'🔍',n:'真視水晶',d:'偷看第一發子彈'},
  saw:{i:'⚡',n:'超載核心',d:'下一發傷害 ×2'},
  potion:{i:'🧪',n:'治療藥水',d:'回復 1 滴血'},
  freeze:{i:'❄️',n:'冰凍術',d:'對手跳過下回合'},
  rev:{i:'🔄',n:'元素轉換',d:'反轉當前子彈'},
  ward:{i:'🛡️',n:'魔法結界',d:'擋下一次傷害'}
};
const KEYS=Object.keys(ITEMS);
const SHOP=[
  {k:'crystal',i:'❤️',n:'生命擴充水晶',d:'初始血量 +1（最多買 3 個）',max:3},
  {k:'coin',i:'🪙',n:'命運先手硬幣',d:'必定先手（雙方都買則隨機）',max:1},
  {k:'box',i:'🎁',n:'戰術補給箱',d:'開戰時多 1 個隨機道具',max:1}
];
let S=null,muted=false,ac=null,confirmTimer=null,toastTimer=null;
let aiTurnTimer=null,aiLockWatchdog=null,aiNoProgressCount=0;
// 二十一點使用獨立的非同步 AI 控制器，避免與其他遊戲共用計時器互相干擾。
let ai21Timer=null,ai21Watchdog=null,ai21Running=false,ai21RunId=0;
const AI_LOCK_TIMEOUT=15000;
const AI21_MAX_ITEMS_PER_TURN=6;
const buy=[{crystal:0,coin:0,box:0},{crystal:0,coin:0,box:0}];

/* ---------- audio (Web Audio synth) ---------- */
function A(){if(!ac)ac=new(window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();return ac}
function tone(f,d,type,v,to,delay){if(muted)return;try{const c=A(),o=c.createOscillator(),g=c.createGain(),s=c.currentTime+(delay||0);o.type=type||'sine';o.frequency.setValueAtTime(f,s);if(to)o.frequency.exponentialRampToValueAtTime(to,s+d);g.gain.setValueAtTime(v||.2,s);g.gain.exponentialRampToValueAtTime(.001,s+d);o.connect(g);g.connect(c.destination);o.start(s);o.stop(s+d+.03)}catch(e){}}
function noise(d,v,fq,delay){if(muted)return;try{const c=A(),n=Math.floor(c.sampleRate*d),b=c.createBuffer(1,n,c.sampleRate),a=b.getChannelData(0);for(let i=0;i<n;i++)a[i]=(Math.random()*2-1)*(1-i/n);const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='lowpass';f.frequency.value=fq||1200;g.gain.value=v||.4;s.connect(f);f.connect(g);g.connect(c.destination);s.start(c.currentTime+(delay||0))}catch(e){}}
const SFX={
  click:()=>tone(720,.07,'square',.1),
  load:()=>{for(let i=0;i<6;i++){tone(260+i*45,.06,'square',.13,0,i*.13);noise(.04,.15,3000,i*.13)}},
  shuffle:()=>{for(let i=0;i<8;i++)noise(.07,.15,2500,i*.07)},
  blank:()=>{tone(190,.05,'square',.3);tone(110,.09,'square',.25,0,.07)},
  boom:()=>{noise(.8,.8,900);tone(140,.55,'sawtooth',.45,30)},
  supply:()=>[523,659,784,1047,1319].forEach((f,i)=>tone(f,.3,'triangle',.2,0,i*.09)),
  win:()=>[523,659,784,1047,784,1047,1319,1568].forEach((f,i)=>tone(f,.35,'triangle',.25,0,i*.14)),
  bad:()=>tone(150,.2,'sawtooth',.15),
  freeze:()=>[1800,1400,1000,700].forEach((f,i)=>tone(f,.25,'triangle',.18,f/2,i*.07)),
  shatter:()=>{noise(.5,.5,6000);[1500,2200,900].forEach((f,i)=>tone(f,.15,'square',.1,0,i*.05))},
  heal:()=>[523,659,784,1047].forEach((f,i)=>tone(f,.25,'sine',.2,0,i*.08)),
  chain:()=>{for(let i=0;i<5;i++){noise(.05,.3,5000,i*.08);tone(200,.06,'square',.15,0,i*.08)}},
  power:()=>tone(150,.6,'sawtooth',.25,1000),
  shield:()=>{tone(500,.1,'square',.2);tone(900,.3,'triangle',.2,0,.1)},
  coin:()=>{tone(1200,.08,'square',.15);tone(1700,.25,'square',.15,0,.08)}
};
function toggleMute(){muted=!muted;$('#muteBtn').textContent=muted?'🔇 音效：已靜音（點擊開啟）':'🔊 音效：開啟（點擊靜音）';if(!muted)SFX.click()}

/* ---------- setup / shop ---------- */
function pts(g){return Math.max(0,parseInt($('#p'+g).value)||0)}
function cost(k){return Math.max(0,parseInt($('#c'+['crystal','coin','box'].indexOf(k)).value)||0)}
function spent(g){return SHOP.reduce((s,x)=>s+buy[g][x.k]*cost(x.k),0)}
function renderShop(){
  for(let g=0;g<2;g++){
    const rest=pts(g)-spent(g);
    $('#shop'+g).innerHTML=SHOP.map(x=>`<div class="row"><div class="t"><b>${x.i} ${x.n}（${cost(x.k)} 點）</b><small>${x.d}</small></div>
      <button class="sq" onclick="shop(${g},'${x.k}',-1)" ${buy[g][x.k]<=0?'disabled':''} aria-label="退回">−</button>
      <span class="q">${buy[g][x.k]}</span>
      <button class="sq" onclick="shop(${g},'${x.k}',1)" ${(buy[g][x.k]>=x.max||rest<cost(x.k))?'disabled':''} aria-label="購買">＋</button></div>`).join('');
    $('#left'+g).textContent='剩餘點數：'+rest+(rest<0?'（超出，請調整）':'');
  }
}
function shop(g,k,d){SFX.click();buy[g][k]+=d;renderShop()}
['p0','p1','c0','c1','c2'].forEach(id=>document.addEventListener('input',e=>{if(e.target.id===id){for(let g=0;g<2;g++){while(pts(g)-spent(g)<0){const x=SHOP.slice().reverse().find(s=>buy[g][s.k]>0);if(!x)break;buy[g][x.k]--}}renderShop()}}));
function clearAISchedulers(){
  if(aiTurnTimer!==null){clearTimeout(aiTurnTimer);aiTurnTimer=null}
  if(aiLockWatchdog!==null){clearTimeout(aiLockWatchdog);aiLockWatchdog=null}
  if(ai21Timer!==null){clearTimeout(ai21Timer);ai21Timer=null}
  if(ai21Watchdog!==null){clearTimeout(ai21Watchdog);ai21Watchdog=null}
  ai21RunId++;ai21Running=false;aiNoProgressCount=0;
  if(S&&S.g==='21'){S.actionSeq=(S.actionSeq||0)+1;S.activeAction=null;}
}
function toSetup(){clearAISchedulers();$('#win').classList.remove('show');$('#game').style.display='none';$('#setup').style.display='flex';$('#gear').style.display='none';$('#gm').classList.remove('show');buy.forEach(b=>{b.crystal=b.coin=b.box=0});S=null;renderShop()}

/* ---------- game core ---------- */
const n=p=>esc(S.names[p]);
const rnd=m=>Math.floor(Math.random()*m);
function startGame(){
  clearAISchedulers();
  if (parentBridge?.enabled) parentBridge.resultSent = false;
  A();SFX.click();
  const names=[0,1].map(g=>($('#n'+g).value.trim()||('公會 '+'AB'[g])));
  const num=(id,d)=>{const v=parseFloat($(id).value);return isNaN(v)||v<0?d:v};
  const mode=$('#mode').value,ai=$('#opp').value==='1';
  if(ai&&names[1]==='公會 B')names[1]='暗影魔王';
  const cfg={hp:[0,1].map(g=>Math.max(1,Math.round(num('#hp'+g,5)))),items:[0,1].map(g=>Math.round(num('#it'+g,mode==='21'?1:2))),dmg:[0,1].map(g=>num('#dm'+g,1))};
  Object.assign(cfg,{R:Math.min(12,Math.max(2,Math.round(num('#gr',5)))),C:Math.min(12,Math.max(2,Math.round(num('#gc',5)))),V:Math.max(1,Math.round(num('#gv',3))),nm:$('#gn')?.value||'std',M:Math.max(1,Math.round(num('#gm-count',6))),T:Math.max(0,Math.round(num('#gt',5)))});
  const cap=cfg.R*cfg.C-2;if(cfg.M+cfg.T>cap){cfg.M=Math.min(cfg.M,Math.max(1,cap-cfg.T));cfg.T=Math.min(cfg.T,Math.max(0,cap-cfg.M));}
  const hp=[0,1].map(g=>cfg.hp[g]+buy[g].crystal);
  let first;
  if(buy[0].coin&&!buy[1].coin)first=0;else if(buy[1].coin&&!buy[0].coin)first=1;else first=rnd(2);
  S={names,hp,max:hp.slice(),actionSeq:0,activeAction:null,items:[[],[]],mag:[],orig:{l:0,b:0},fired:[],turn:first,saw:false,frozen:[false,false],lastFroze:[false,false],usedFreeze:false,lock:true,over:false,round:0,confirm:-1,logs:[],g:mode,ai,lvl:+$('#lvl').value,cfg,sh:[0,0],thaw:-1,carry:0,busy:false,aiPeek:null};
  $('#setup').style.display='none';$('#game').style.display='grid';$('#gear').style.display='block';
  log(`⚔️ 對決開始！${n(first)} 取得先手`+(buy[first].coin?'（命運先手硬幣）':''));
  for(let g=0;g<2;g++)if(buy[g].box){giveItem(g,true);log(`🎁 ${n(g)} 的戰術補給箱開啟，獲得額外道具`)}
  if(mode==='21'){start21();return}
  if(mode==='22'){start22();return}
  setBtns();reload();
}
function log(m){S.logs.unshift(m);if(S.logs.length>12)S.logs.pop();const l=$('#log');if(l)l.innerHTML=S.logs.map(x=>`<div>${x}</div>`).join('')}
function giveItem(p,quiet){
  if(S.items[p].length>=6)return false;
  const K=S.g==='21'?K21:S.g==='22'?K22:KEYS,k=K[rnd(K.length)];S.items[p].push(k);
  if(!quiet)log(`🎁 ${n(p)} 獲得 ${IT(k).i}${IT(k).n}`);
  return k;
}
async function reload(){
  S.lock=true;S.round++;
  const total=3+rnd(4),l=1+rnd(total-1),b=total-l;
  S.orig={l,b};S.fired=[];
  S.mag=[...Array(l).fill('L'),...Array(b).fill('B')];
  render();
  $('#ovT').textContent=`第 ${S.round} 輪裝填：共 ${total} 發`;
  $('#ovN').innerHTML=`<span class="fire">🔥 ${l}</span>　<span class="mist">💨 ${b}</span>`;
  $('#ovS').textContent='烈焰爆裂彈　／　迷霧啞彈　（請記住數量！）';
  $('#ov').classList.add('show');SFX.load();
  log(`🔫 第 ${S.round} 輪裝填：🔥爆裂彈 ${l} 發、💨啞彈 ${b} 發`);
  await wait(3500);
  for(let i=S.mag.length-1;i>0;i--){const j=rnd(i+1);[S.mag[i],S.mag[j]]=[S.mag[j],S.mag[i]]}
  $('#ovT').textContent='彈匣洗牌中…';$('#ovN').textContent='🔀';$('#ovS').textContent='順序已隱藏';SFX.shuffle();
  await wait(1100);
  $('#ov').classList.remove('show');
  S.newIt=[0,0];for(let p=0;p<2;p++)for(let i=0;i<S.cfg.items[p];i++)if(giveItem(p))S.newIt[p]++;toast('🎁 雙方獲得新道具！',1500);SFX.supply();
  S.lock=false;render();
}
async function fire(self){
  if(!S||S.lock||S.over)return;
  S.lock=true;const p=S.turn,t=self?p:1-p;
  SFX.click();log(`🎯 ${n(p)} 對${self?'自己':'「'+n(t)+'」'}扣下扳機…`);toast(`🎯 ${n(p)} 對${self?'自己':'「'+n(t)+'」'}扣下扳機…`,1000);render();
  await wait(1000);
  const b=S.mag.shift();S.fired.push(b);S.aiPeek=null;
  let extra=false;
  if(b==='L'){
    const d=Math.max(1,Math.round((S.saw?2:1)*S.cfg.dmg[p]));S.saw=false;
    const blocked=S.sh[t]>0;if(blocked)S.sh[t]--;
    flash(d>1?'#ff8a2a':'');SFX.boom();
    S.hp[t]=Math.max(0,S.hp[t]-(blocked?0:d));
    log(blocked?`🛡️ 結界擋下了 ${n(t)} 的傷害`:`🔥 烈焰爆裂彈！${n(t)} 受到 ${d} 點傷害`+(d>1?'（傷害 ×'+d+'）':''));
    if(blocked){S.fx=[t];S.fxe='🛡️'}else S.fxd=t;
    toast(blocked?`🛡️ 結界擋下爆裂彈！<br>${n(t)} 毫髮無傷`:`🔥 烈焰爆裂彈！<br>${n(t)} −${d} ❤️`,1700);
  }else{
    S.saw=false;SFX.blank();toast('💨 迷霧啞彈！<br><small style="font-size:.55em">'+(self?n(p)+' 獲得額外回合':n(t)+' 毫髮無傷')+'</small>',1700);
    if(self){extra=true;log(`💨 ${n(p)} 對自己施放迷霧啞彈，獲得額外回合！`)}
    else log(`💨 迷霧啞彈，${n(t)} 毫髮無傷`);
  }
  render();
  await wait(1800);
  if(S.hp[t]<=0){win(1-t);return}
  if(!extra)endTurn();
  if(S.mag.length===0){render();await reload()}
  S.lock=false;render();
}
function endTurn(){
  const p=S.turn,o=1-p;
  S.lastFroze[p]=S.usedFreeze;S.usedFreeze=false;S.saw=false;
  if(S.frozen[o]){S.frozen[o]=false;S.thaw=o;SFX.shatter();log(`❄️ ${n(o)} 被冰凍，跳過回合！${n(p)} 繼續行動`)}
  else{S.turn=o;log(`➡️ 輪到 ${n(o)}`)}
}
function useItem(p,idx){
  if(!S||S.lock||S.over||S.turn!==p)return;
  if(S.g==='21'){use21(p,idx);return}
  if(S.g==='22'){use22(p,idx);return}
  const k=S.items[p][idx];if(!k)return;
  const o=1-p;let msg='';
  if(k==='glass'){const r=S.mag[0]==='L'?'🔥 烈焰爆裂彈':'💨 迷霧啞彈';toast('🔍 '+n(p)+' 偷看子彈：<br>'+r,2000);msg='使用真視水晶偷看了子彈'}
  else if(k==='saw'){if(S.saw)return deny('超載核心已啟動');S.saw=true;msg='啟動超載核心，下一發傷害 ×2'}
  else if(k==='potion'){if(S.hp[p]>=S.max[p])return deny('血量已滿');S.hp[p]++;msg='喝下治療藥水，回復 1 滴血'}
  else if(k==='freeze'){if(S.frozen[o])return deny('對手已被冰凍');if(S.lastFroze[p])return deny('不可連續兩回合使用冰凍術');S.frozen[o]=true;S.usedFreeze=true;msg=`對「${n(o)}」施放冰凍術`}
  else if(k==='ward'){if(S.sh[p]>0)return deny('結界已啟動');S.sh[p]=1;msg='展開魔法結界，擋下下一次傷害'}
  else if(k==='rev'){S.mag[0]=S.mag[0]==='L'?'B':'L';msg='使用元素轉換，反轉了當前子彈屬性'}
  S.items[p].splice(idx,1);sk(k);
  log(`${ITEMS[k].i} ${n(p)} ${msg}`);S.fx=k==='freeze'?[o]:[p];
  if(k!=='glass')toast(`${ITEMS[k].i} ${n(p)} 使用「${ITEMS[k].n}」<br><small style="font-size:.55em;color:var(--dim)">${msg}</small>`,1900);
  S.lock=true;render();setTimeout(()=>{if(S&&!S.over){S.lock=false;render()}},1900);
}
function deny(m){SFX.bad();toast('⚠️ '+m,1200);}
function airdrop(p){
  if(!S||S.over||S.lock)return;
  if(S.confirm!==p){S.confirm=p;clearTimeout(confirmTimer);confirmTimer=setTimeout(()=>{S.confirm=-1;render()},3000);SFX.click();render();return}
  S.confirm=-1;clearTimeout(confirmTimer);sk('supply');S.fx=[p];
  const k=giveItem(p,true);
  if(k){log(`🌟 ${n(p)} 獲得老師空投補給：${IT(k).i}${IT(k).n}`);toast(`🌟 ${n(p)} 空投補給！<br>${IT(k).i} ${IT(k).n}`,2000)}
  else{S.hp[p]=Math.min(S.max[p],S.hp[p]+1);log(`🌟 ${n(p)} 道具欄已滿，空投改為回復 1 滴血`);toast(`🌟 ${n(p)} 空投補給！<br>道具欄已滿，回復 ❤️ 1`,2000)}
  render();
}
function win(w){
  clearAISchedulers();
  S.over=true;S.lock=true;render();
  $('#winT').innerHTML=`🎉 ${n(w)} 贏得${({'21':'二十一點','22':'魔窟探險'})[S.g]||'魔導輪盤'}對決！ 🎉`;
  $('#win').classList.add('show');SFX.win();
  for(let i=0;i<40;i++){const e=document.createElement('div');e.className='conf';e.textContent=['🎉','✨','⭐','🏆','🔥'][rnd(5)];e.style.left=rnd(100)+'vw';e.style.animationDuration=(2+Math.random()*3)+'s';e.style.animationDelay=Math.random()*1.5+'s';document.body.appendChild(e);setTimeout(()=>e.remove(),6500)}
  sendParentResult(Number(w));
}
function sendParentResult(winnerIndex){
  if(parentBridge?.enabled && parentBridge.matchId && !parentBridge.resultSent){
    parentBridge.resultSent = true;
    window.parent.postMessage({type:'guild-war-result',matchId:parentBridge.matchId,winnerIndex:Number(winnerIndex),mode:String(S?.g ?? ''),ai:Boolean(S?.ai)}, '*');
  }
}
/* ---------- fx ---------- */
function flash(c){const f=$('#flash');f.style.background=c||'#fff';f.classList.remove('go');void f.offsetWidth;f.classList.add('go');const g=document.body;g.classList.remove('shake');void g.offsetWidth;g.classList.add('shake');setTimeout(()=>g.classList.remove('shake'),650)}
function toast(h,ms){const t=$('#toast');t.innerHTML=h;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),ms)}
/* ---------- GM ---------- */
function gmToggle(){$('#gm').classList.toggle('show');if(S){$('#gmA').innerHTML=n(0);$('#gmB').innerHTML=n(1)}}
function gmHp(p,d){
  if(!S||S.over)return;
  S.hp[p]=Math.max(0,S.hp[p]+d);if(S.hp[p]>S.max[p])S.max[p]=S.hp[p];
  log(`🛠️ 老師調整：${n(p)} 血量 ${d>0?'+1':'−1'}`);SFX.click();render();
  if(S.hp[p]<=0)win(1-p);
}
async function gmReload(){
  if(!S||S.over||S.lock)return;
  if(S.g==='22'){toast('魔窟探險不需重新裝填',1200);return}
  if(S.g==='21'){log('🛠️ 老師重開本局');$('#gm').classList.remove('show');new21();return}
  S.mag=[];log('🛠️ 老師強制重新裝填彈匣');$('#gm').classList.remove('show');await reload();
}
function gmSwitch(){
  if(!S||S.over||S.lock)return;
  S.usedFreeze=false;S.saw=false;S.turn=1-S.turn;log(`🛠️ 老師強制切換回合：輪到 ${n(S.turn)}`);SFX.click();render();
}
/* ---------- render ---------- */
function render(){
  if(!S)return;
  if(S.g==='21')return render21();
  if(S.g==='22')return render22();
  const can=!S.lock&&!S.over,fx=S.fx||[],ni=S.newIt||[0,0],dm=S.fxd,th=S.thaw,fe=S.fxe;S.fx=null;S.newIt=null;S.fxd=-1;S.thaw=-1;S.fxe=null;
  for(let p=0;p<2;p++){
    let h='';for(let i=0;i<S.max[p];i++)h+=i<S.hp[p]?'❤️':'🖤';
    const bd=[S.frozen[p]?'<span>❄️ 被冰凍</span>':'',(S.saw&&S.turn===p)?'<span>⚡ 超載 ×2</span>':'',S.sh[p]?'<span>🛡️ 結界</span>':'',S.cfg.dmg[p]>1?`<span>🔥 傷害 ×${S.cfg.dmg[p]}</span>`:''].join('');
    let it='';
    for(let i=0;i<6;i++){
      const k=S.items[p][i];
      if(k){const d=ITEMS[k];const dis=!can||S.turn!==p||(S.ai&&p===1);it+=`<button class="it${ni[p]&&i>=S.items[p].length-ni[p]?' new':''}" onclick="useItem(${p},${i})" ${dis?'disabled':''}><span class="i">${d.i}</span><b>${d.n}</b><small>${d.d}</small></button>`}
      else it+='<div class="it empty">空</div>';
    }
    const sure=S.confirm===p;
    $('#pn'+p).className='panel '+'AB'[p]+(S.turn===p&&!S.over?' on':'')+(fx.includes(p)?' fx':'')+(dm===p?' dmg':'')+(S.frozen[p]?' frozen':'')+(S.thaw===p?' thaw':'')+(((S.saw&&S.turn===p)||S.cfg.dmg[p]>1)?' boost':'');
    $('#pn'+p).innerHTML=`<h2 class="serif">${n(p)}</h2><div class="hearts" aria-label="血量 ${S.hp[p]}／${S.max[p]}">${h}</div><div class="badges">${bd}</div><div class="items">${it}</div><button class="air ${sure?'sure':''}" onclick="airdrop(${p})" ${(!can)?'disabled':''}>${sure?'⚠️ 再按一次確認空投':'🌟 表現加碼：空投道具'}</button>`;
  }
  const c=S.turn===0?'var(--a)':'var(--b)';
  $('#banner').style.setProperty('--c',c);$('#banner').style.color=c;
  $('#banner').innerHTML=`輪到：${n(S.turn)}`;
  $('#rinfo').innerHTML=`第 ${S.round} 輪　本輪原始：🔥 ${S.orig.l}　💨 ${S.orig.b}`;
  $('#chips').innerHTML=S.mag.map(()=>'<div class="chip">❓</div>').join('')||'<span style="color:var(--dim)">彈匣已空</span>';
  $('#hist').innerHTML=S.fired.length?'已擊發：'+S.fired.map(x=>x==='L'?'🔥':'💨').join(' '):'尚未擊發';
  const hum=can&&!(S.ai&&S.turn===1);$('#bAtk').disabled=!hum;$('#bSelf').disabled=!hum;
  const l=$('#log');l.innerHTML=S.logs.map(x=>`<div>${x}</div>`).join('');
  $('#gmA').innerHTML=n(0);$('#gmB').innerHTML=n(1);fx.forEach(p=>burst(p,fe));if(dm>=0)burst(dm,'💥');kick();
}

/* ===== AI、二十一點 ===== */
const I21={bet:{i:'💥',n:'加註',d:'對手賭注 +1'},shield:{i:'🛡️',n:'護盾',d:'自己賭注 −1'},t17:{i:'🎯',n:'目標 17',d:'本局目標改 17'},t24:{i:'🎯',n:'目標 24',d:'本局目標改 24'},t27:{i:'🎯',n:'目標 27',d:'本局目標改 27'},redraw:{i:'♻️',n:'重抽',d:'棄最後明牌再抽'},back:{i:'⏪',n:'回收',d:'最後明牌洗回牌堆'},swap:{i:'🔀',n:'換牌',d:'互換最後明牌'},force:{i:'⛓️',n:'強迫抽牌',d:'對手必須抽牌'},purge:{i:'🗑️',n:'剔除',d:'對手最後明牌洗回'}};
const I22={m_shield:{i:'🛡️',n:'結界',d:'擋下一次魔物傷害'},m_potion:{i:'🧪',n:'治療藥水',d:'回復 1 血'},m_freeze:{i:'❄️',n:'冰凍術',d:'對手跳過下回合'},m_scan:{i:'🔦',n:'探照燈',d:'點一格，顯示其數字'},m_exo:{i:'👻',n:'驅魔',d:'點一格，魔物會被消滅'},m_gold:{i:'💰',n:'點金手',d:'下個寶物金幣 ×2'}};
const K21=Object.keys(I21),K22=Object.keys(I22),IT=k=>ITEMS[k]||I21[k]||I22[k],ALL=[1,2,3,4,5,6,7,8,9,10,11];
const SFXK={potion:'heal',m_potion:'heal',freeze:'freeze',m_freeze:'freeze',saw:'power',bet:'power',m_gold:'coin',ward:'shield',m_shield:'shield',shield:'shield',force:'chain'};
const sk=k=>(SFX[SFXK[k]]||SFX.supply)();
function burst(p,e){const el=$('#pn'+p);if(!el||!e)return;for(let i=0;i<10;i++){const b=document.createElement('span');b.className='bst';b.textContent=e;b.style.left=(8+Math.random()*84)+'%';b.style.animationDelay=(Math.random()*.4)+'s';el.appendChild(b);setTimeout(()=>b.remove(),2000)}}
const sum=a=>a.reduce((x,y)=>x+y,0),tot=p=>sum(S.open[p])+S.hid[p],bust21=()=>tot(0)>S.target||tot(1)>S.target;
function shuf(a){for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function setBtns(){const mm=S.g==='22',r=S.g!=='21';$('#chm').style.display=mm?'none':'';$('#acts').style.display=mm?'none':'';$('#board').style.display=mm?'grid':'none';$('#bAtk').textContent=r?'⚔️ 攻擊對手公會':'🃏 抽牌';$('#bSelf').textContent=r?'🌀 對自己施放':'✋ 停牌';$('#bAtk').onclick=r?()=>fire(false):()=>draw21();$('#bSelf').onclick=r?()=>fire(true):()=>stand21()}
function aiStateSignature(){
  if(!S)return '';
  return JSON.stringify({
    turn:S.turn,round:S.round,target:S.target,hp:S.hp,items:S.items,mag:S.mag?.length,
    deck:S.deck?.length,open:S.open,hid:S.hid,stood:S.stood,bet:S.bet,forced:S.forced,
    op:S.op,coins:S.coins,mhid:S.mhid,thid:S.thid,ty:S.ty,over:S.over
  });
}
function aiFallbackAction(reason){
  if(!S||!S.ai||S.over||S.turn!==1||S.lock)return;
  aiNoProgressCount=0;
  console.warn('[Guild Duel AI] 執行安全替代行動：',reason||'AI 無有效動作');
  log('🛠️ 系統協助 AI 完成下一步行動。');
  try{
    if(S.g==='21'){
      if(!S.deck.length){show21();return}
      if(S.forced[1])draw21();else stand21();
    }else if(S.g==='22'){
      const hidden=[];for(let i=0;i<S.ty.length;i++)if(!S.op[i])hidden.push(i);
      if(hidden.length)open22(hidden[rnd(hidden.length)]);else end22();
    }else{
      if(S.mag.length)fire(false);else reload();
    }
  }catch(err){console.error('[Guild Duel AI] 替代行動亦失敗：',err);}
}
function armAILockWatchdog(){
  if(!S||!S.ai||S.turn!==1||S.over||!S.lock||aiLockWatchdog!==null)return;
  const game=S;
  aiLockWatchdog=setTimeout(()=>{
    aiLockWatchdog=null;
    if(S!==game||!S||!S.ai||S.turn!==1||S.over||!S.lock)return;
    console.warn(`[Guild Duel AI] AI 回合鎖定超過 ${AI_LOCK_TIMEOUT}ms，啟動復原。`);
    S.lock=false;S.busy=false;
    if(S.pick&&S.pick.p===1)S.pick=null;
    log('🛠️ 系統偵測到 AI 行動逾時，已解除鎖定並重新安排行動。');
    render();
    setTimeout(()=>{if(S===game)kick()},250);
  },AI_LOCK_TIMEOUT);
}
function clearAI21Watchdog(){
  if(ai21Watchdog!==null){clearTimeout(ai21Watchdog);ai21Watchdog=null;}
}
function armAI21Watchdog(){
  if(!S||!S.ai||S.g!=='21'||S.turn!==1||S.over||!S.lock||ai21Watchdog!==null)return;
  const game=S;
  ai21Watchdog=setTimeout(()=>{
    ai21Watchdog=null;
    if(S!==game||!S||!S.ai||S.g!=='21'||S.turn!==1||S.over||!S.lock)return;
    console.warn(`[Guild Duel AI21] 動作鎖定超過 ${AI_LOCK_TIMEOUT}ms，重建 AI 回合流程。`);
    // 使仍在等待中的舊 AI 流程失效，避免舊 Promise 醒來後重複操作。
    ai21RunId++;
    ai21Running=false;
    game.actionSeq=(game.actionSeq||0)+1;
    game.activeAction=null;
    game.lock=false;
    game.busy=false;
    if(game.pick&&game.pick.p===1)game.pick=null;
    log('🛠️ 二十一點 AI 動作逾時，已重建回合流程。');
    render();
    setTimeout(()=>{if(S===game)kickAI21()},250);
  },AI_LOCK_TIMEOUT);
}
function kickAI21(){
  if(!S||!S.ai||S.g!=='21'||S.over||S.turn!==1){
    if(ai21Timer!==null){clearTimeout(ai21Timer);ai21Timer=null;}
    clearAI21Watchdog();
    ai21RunId++;
    ai21Running=false;
    return;
  }
  if(S.lock){armAI21Watchdog();return;}
  clearAI21Watchdog();
  if(ai21Running||ai21Timer!==null)return;
  const game=S;
  ai21Timer=setTimeout(()=>{
    ai21Timer=null;
    if(S===game)runAI21(game);
  },550);
}
async function runAI21(game){
  if(S!==game||!game.ai||game.g!=='21'||game.over||game.turn!==1||ai21Running)return;
  const runId=++ai21RunId;
  ai21Running=true;
  clearAI21Watchdog();
  let itemActions=0;
  try{
    while(S===game&&runId===ai21RunId&&game.ai&&game.g==='21'&&!game.over&&game.turn===1){
      if(game.lock){armAI21Watchdog();return;}
      const before=aiStateSignature();
      const usedItem=await ai21();
      if(S!==game||runId!==ai21RunId)return;
      if(game.over||game.turn!==1)break;
      if(game.lock){armAI21Watchdog();return;}
      if(!usedItem)break;
      itemActions++;
      const changed=before!==aiStateSignature();
      if(!changed){
        console.warn('[Guild Duel AI21] 道具流程沒有改變遊戲狀態，改走基本動作。');
        break;
      }
      if(itemActions>=AI21_MAX_ITEMS_PER_TURN){
        log('🛠️ AI 已達單回合道具使用上限，改執行抽牌／停牌。');
        if(game.forced[1]&&game.deck.length)await draw21();
        else await stand21();
        break;
      }
      await wait(300);
    }
  }catch(err){
    console.error('[Guild Duel AI21] 回合流程發生錯誤：',err);
    if(S===game&&runId===ai21RunId&&game.ai&&!game.over&&game.turn===1){
      // 若錯誤發生在動畫／畫面更新期間，先使舊動作失效並釋放鎖定，再執行合法替代動作。
      if(game.lock){game.actionSeq=(game.actionSeq||0)+1;game.activeAction=null;game.lock=false;}
      log('🛠️ AI 判斷遇到錯誤，改執行安全動作。');
      if(game.deck.length&&game.forced[1])await draw21();
      else await stand21();
    }
  }finally{
    if(runId===ai21RunId){
      ai21Running=false;
      if(S===game&&game.ai&&game.g==='21'&&!game.over&&game.turn===1&&!game.lock){
        ai21Timer=setTimeout(()=>{ai21Timer=null;if(S===game)kickAI21()},450);
      }
    }
  }
}
function kick(){
  // 二十一點由獨立控制器管理，其餘遊戲沿用原有 AI 流程。
  if(S&&S.g==='21'){kickAI21();return;}
  if(!S||!S.ai||S.over||S.turn!==1){
    if(aiTurnTimer!==null){clearTimeout(aiTurnTimer);aiTurnTimer=null;}
    if(aiLockWatchdog!==null){clearTimeout(aiLockWatchdog);aiLockWatchdog=null;}
    if(S)S.busy=false;
    aiNoProgressCount=0;
    return;
  }
  if(S.lock){armAILockWatchdog();return;}
  if(aiLockWatchdog!==null){clearTimeout(aiLockWatchdog);aiLockWatchdog=null;}
  if(S.busy||aiTurnTimer!==null)return;
  const game=S;
  S.busy=true;
  aiTurnTimer=setTimeout(()=>{
    aiTurnTimer=null;
    if(S!==game||!S||!S.ai||S.over||S.turn!==1){if(S===game)S.busy=false;return;}
    S.busy=false;
    const before=aiStateSignature();
    try{
      if(S.g==='22')ai22();else ai20();
    }catch(err){
      console.error('[Guild Duel AI] 決策發生錯誤：',err);
      aiFallbackAction(err?.message||String(err));
    }
    if(S!==game||!S.ai||S.over||S.turn!==1)return;
    if(S.lock){armAILockWatchdog();return;}
    const after=aiStateSignature();
    if(before===after){
      aiNoProgressCount++;
      if(aiNoProgressCount>=2){
        aiFallbackAction('連續兩次未能完成有效行動');
        return;
      }
    }else{
      aiNoProgressCount=0;
    }
    aiTurnTimer=setTimeout(()=>{aiTurnTimer=null;if(S===game)kick();},450);
  },750);
}
function ai20(){
  const it=S.items[1],has=k=>it.indexOf(k),lv=S.lvl,rem=S.mag.length,L=S.orig.l-S.fired.filter(x=>x==='L').length;
  const cur=lv===3?S.mag[0]:S.aiPeek;let pL=rem?L/rem:0;if(cur)pL=cur==='L'?1:0;
  if(S.hp[1]<S.max[1]&&has('potion')>=0)return useItem(1,has('potion'));
  if(!S.sh[1]&&has('ward')>=0&&Math.random()<.6)return useItem(1,has('ward'));
  if(!cur&&lv>=1&&rem>1&&has('glass')>=0){const i=has('glass');S.aiPeek=S.mag[0];return useItem(1,i)}
  if(cur==='L'&&has('rev')>=0){S.aiPeek='B';return useItem(1,has('rev'))}
  if(cur==='L'&&!S.saw&&has('saw')>=0)return useItem(1,has('saw'));
  if(!S.frozen[0]&&!S.lastFroze[1]&&has('freeze')>=0&&Math.random()<.6)return useItem(1,has('freeze'));
  fire(pL<[.34,.5,.6,.5][lv]);
}
function pb(base,pool,h){let b=0,t=0;for(const x of(h?[h]:pool))for(const c of pool){if(c===x)continue;t++;if(base+x+c>S.target)b++}return t?b/t:0}
function pool21(){const k=[...S.open[0],...S.open[1],...S.dead];return ALL.filter(c=>!k.includes(c))}
async function ai21(){
  const lv=S.lvl,T=S.target,ch=lv===3,mine=sum(S.open[1]),it=S.items[1];
  const pbd=ch?pb(mine,S.deck,S.hid[1]):pb(mine,pool21(),0),last=S.open[1][S.open[1].length-1]||0;
  const use=async k=>{const i=it.indexOf(k);return i>=0?await use21(1,i,true):false};
  // 每次只執行一個道具，等待動畫、狀態更新與解除鎖定後，再由 runAI21 判斷下一步。
  if(S.bet[1]>=2&&await use('shield'))return true;
  if(Math.random()<.5&&await use('bet'))return true;
  if(pbd>.5&&T<24){if(await use('t27'))return true;if(await use('t24'))return true;}
  if(last>=9&&Math.random()<.5){if(await use('redraw'))return true;if(await use('back'))return true;}
  if(Math.random()<.25){if(await use('force'))return true;if(await use('purge'))return true;if(await use('swap'))return true;}
  let draw;
  if(ch){const mo=tot(0),ma=tot(1);draw=mo>T?false:(ma>mo&&ma<=T)?false:pbd<.75}
  else draw=pbd<[.3,.45,.6][lv];
  if(S.forced[1])draw=true;
  if(!S.deck.length)draw=false;
  if(draw)await draw21();else await stand21();
  return false;
}
function start21(){S.starter=S.turn;setBtns();S.round=0;new21()}
function new21(){
  if(S.round>0)S.starter=1-S.starter;
  S.round++;S.actionSeq=(S.actionSeq||0)+1;S.activeAction=null;S.turn=S.starter;S.target=21;S.deck=shuf(ALL.slice());S.dead=[];
  S.hid=[S.deck.pop(),S.deck.pop()];S.open=[[S.deck.pop()],[S.deck.pop()]];
  S.bet=[1+S.carry,1+S.carry];S.stood=0;S.forced=[false,false];S.rev=false;S.lock=false;
  S.newIt=[0,0];for(let p=0;p<2;p++)for(let i=0;i<S.cfg.items[p];i++)if(giveItem(p))S.newIt[p]++;S.fresh={all:true};SFX.load();toast(`🃏 第 ${S.round} 局發牌！<br><small style="font-size:.55em">每人一張暗牌、一張明牌，並獲得王牌</small>`,1800);
  log(`🃏 第 ${S.round} 局開始：每人一張暗牌，目標 21，賭注 ${S.bet[0]}`);render();
}
async function draw21(){
  if(!S||S.lock||S.over||!S.deck.length)return false;
  const game=S,p=game.turn,actionId=++game.actionSeq;game.activeAction=actionId;game.lock=true;SFX.click();
  const c=game.deck.pop();game.open[p].push(c);game.forced[p]=false;game.stood=0;
  log(`🃏 ${n(p)} 抽到 ${c}`);game.fresh={ps:[p]};tone(500,.08,'square',.15);tone(800,.12,'triangle',.2,0,.08);toast(`🃏 ${n(p)} 抽到 <span style="font-size:1.7em">${c}</span>`,1400);render();await wait(1500);
  if(S!==game||game.over||game.activeAction!==actionId)return true;
  if(!game.deck.length){await show21();return true;}
  game.turn=1-p;game.activeAction=null;game.lock=false;render();return true;
}
async function stand21(){
  if(!S||S.lock||S.over||(S.forced[S.turn]&&S.deck.length))return false;
  const game=S,p=game.turn,actionId=++game.actionSeq;game.activeAction=actionId;game.lock=true;SFX.click();game.stood++;log(`✋ ${n(p)} 停牌`);toast(`✋ ${n(p)} 停牌`,1100);render();await wait(1200);
  if(S!==game||game.over||game.activeAction!==actionId)return true;
  if(game.stood>=2){await show21();return true;}
  game.turn=1-p;game.activeAction=null;game.lock=false;render();return true;
}
async function use21(p,idx,q){
  if(!S||S.lock||S.over||S.turn!==p)return false;
  const game=S,k=game.items[p][idx];if(!k)return false;
  const actionId=++game.actionSeq;game.activeAction=actionId;
  const o=1-p,op=game.open[p],oo=game.open[o];let m;
  const no=t=>{if(game.activeAction===actionId)game.activeAction=null;if(!q)deny(t);return false};
  if(k==='bet'){game.bet[o]++;m=`對「${n(o)}」加註，賭注變 ${game.bet[o]}`;}
  else if(k==='shield'){if(game.bet[p]<=0)return no('賭注已是 0');game.bet[p]--;m='張開護盾，賭注 −1';}
  else if(k[0]==='t'){const v=+k.slice(1);if(game.target===v)return no('目標已是 '+v);game.target=v;m=`將目標點數改為 ${v}`;}
  else if(k==='redraw'){if(!op.length||!game.deck.length)return no('無法重抽');game.dead.push(op.pop());const c=game.deck.pop();op.push(c);m=`重抽，換成 ${c}`;}
  else if(k==='back'){if(!op.length)return no('沒有明牌可回收');game.deck.push(op.pop());shuf(game.deck);m='將最後一張明牌洗回牌堆';}
  else if(k==='swap'){if(!op.length||!oo.length)return no('雙方都需要有明牌');const a=op.pop(),b=oo.pop();op.push(b);oo.push(a);m='與對手互換最後一張明牌';}
  else if(k==='force'){game.forced[o]=true;m=`強迫「${n(o)}」下次必須抽牌`;}
  else if(k==='purge'){if(!oo.length)return no('對手沒有明牌');game.deck.push(oo.pop());shuf(game.deck);m='將對手最後一張明牌洗回牌堆';}
  else {if(game.activeAction===actionId)game.activeAction=null;return false;}
  game.items[p].splice(idx,1);sk(k);log(`${I21[k].i} ${n(p)} ${m}`);
  game.fx=k==='bet'||k==='force'||k==='purge'?[o]:k==='swap'?[0,1]:[p];
  game.fxe=I21[k].i;
  if(k==='redraw')game.fresh={ps:[p]};if(k==='swap')game.fresh={ps:[0,1]};
  toast(`${I21[k].i} ${n(p)} 使用「${I21[k].n}」<br><small style="font-size:.55em;color:var(--dim)">${m}</small>`,1900);
  game.lock=true;render();
  // 牌堆變空時在同一個 Promise 流程中結算，避免脫離控制器的 setTimeout。
  if(!game.deck.length){await wait(1200);if(S===game&&!game.over&&game.activeAction===actionId)await show21();return true;}
  await wait(1600);
  if(S===game&&!game.over&&game.activeAction===actionId){game.activeAction=null;game.lock=false;render();}
  return true;
}
async function show21(){
  if(!S)return;
  const game=S,revealId=++game.actionSeq;game.activeAction=revealId;game.lock=true;const T=game.target,t=[tot(0),tot(1)],b=t.map(x=>x>T);let w=-1;
  if(b[0]!==b[1])w=b[0]?1:0;else if(!b[0]&&t[0]!==t[1])w=t[0]>t[1]?0:1;
  S.rev=true;render();
  toast(`🃏 揭曉（目標 ${T}）<br>${n(0)}：${t[0]}${b[0]?' 爆牌':''}　${n(1)}：${t[1]}${b[1]?' 爆牌':''}`,3200);
  await wait(3400);
  if(S!==game||game.activeAction!==revealId)return;
  if(w<0){game.carry++;log('🤝 平手或雙爆！下一局雙方賭注 +1')}
  else{const l=1-w,d=Math.round(game.bet[l]*game.cfg.dmg[w]);game.carry=0;
    if(d>0){flash();SFX.boom()}else SFX.blank();
    game.hp[l]=Math.max(0,game.hp[l]-d);log(`🏆 ${n(w)} 獲勝！${n(l)} 失去 ${d} 點血（賭注 ${game.bet[l]}）`)}
  render();await wait(1600);
  if(S!==game||game.activeAction!==revealId)return;
  if(w>=0&&game.hp[1-w]<=0){win(w);return}
  new21();
}
function render21(){
  const can=!S.lock&&!S.over,fr=S.fresh,fx=S.fx||[],ni=S.newIt||[0,0],fe=S.fxe;S.fresh=null;S.fx=null;S.newIt=null;S.fxe=null;
  for(let p=0;p<2;p++){
    let h='';for(let i=0;i<S.max[p];i++)h+=i<S.hp[p]?'❤️':'🖤';
    const os=sum(S.open[p]);
    const bd=`<span>賭注 ${S.bet[p]}</span>`+(S.forced[p]?'<span>⛓️ 必須抽牌</span>':'')+(S.cfg.dmg[p]>1?`<span>🔥 傷害 ×${S.cfg.dmg[p]}</span>`:'');
    const L=S.open[p].length,isN=i=>fr&&(fr.all||(fr.ps&&fr.ps.includes(p)&&i===L-1));
    const cards=`<span class="cd hid${fr&&fr.all?' new':''}" style="--d:${p*.25}s">${S.rev?S.hid[p]:'?'}</span>`+S.open[p].map((c,i)=>`<span class="cd${isN(i)?' new':''}" style="--d:${fr&&fr.all?.4+p*.25+i*.2:0}s">${c}</span>`).join('');
    const line=S.rev?`${S.hid[p]}+${os} = ${os+S.hid[p]}`:`??+${os}`;
    let it='';
    for(let i=0;i<6;i++){const k=S.items[p][i];
      it+=k?`<button class="it${ni[p]&&i>=S.items[p].length-ni[p]?' new':''}" onclick="useItem(${p},${i})" ${(!can||S.turn!==p||(S.ai&&p===1))?'disabled':''}><span class="i">${I21[k].i}</span><b>${I21[k].n}</b><small>${I21[k].d}</small></button>`:'<div class="it empty">空</div>'}
    const sure=S.confirm===p;
    $('#pn'+p).className='panel '+'AB'[p]+(S.turn===p&&!S.over?' on':'')+(fx.includes(p)?' fx':'')+(S.forced[p]?' chained':'')+(S.frozen[p]?' frozen':'')+(S.thaw===p?' thaw':'')+(S.cfg.dmg[p]>1?' boost':'');
    $('#pn'+p).innerHTML=`<h2 class="serif">${n(p)}</h2><div class="hearts">${h}</div><div class="badges">${bd}</div><div class="cards">${cards}</div><div class="sum">${line}</div><div class="items">${it}</div><button class="air ${sure?'sure':''}" onclick="airdrop(${p})" ${!can?'disabled':''}>${sure?'⚠️ 再按一次確認空投':'🌟 表現加碼：空投道具'}</button>`;
  }
  const c=S.turn===0?'var(--a)':'var(--b)';
  $('#banner').style.setProperty('--c',c);$('#banner').style.color=c;$('#banner').innerHTML=`輪到：${n(S.turn)}`;
  $('#rinfo').innerHTML=`第 ${S.round} 局　目標 ${S.target}　牌堆 ${S.deck.length} 張`;
  const known=[...S.open[0],...S.open[1],...S.dead].sort((a,b)=>a-b);
  $('#chips').innerHTML=known.map(c=>`<div class="chip" style="font-weight:800;color:#f4ead2">${c}</div>`).join('');
  $('#hist').innerHTML=`已公開的牌（牌堆＋雙方暗牌 = 其餘 ${11-known.length} 張）　連續停牌 ${S.stood}/2`+(S.carry?`　流局累積 +${S.carry}`:'');
  const hum=can&&!(S.ai&&S.turn===1);
  $('#bAtk').disabled=!hum||!S.deck.length;$('#bSelf').disabled=!hum||(S.forced[S.turn]&&S.deck.length>0);
  $('#log').innerHTML=S.logs.map(x=>`<div>${x}</div>`).join('');
  $('#gmA').innerHTML=n(0);$('#gmB').innerHTML=n(1);fx.forEach(p=>burst(p,fe));kick();
}
/* ===== 魔窟探險 ===== */
const nb=i=>{const C=S.cfg.C,R=S.cfg.R,r=Math.floor(i/C),c=i%C,a=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){if(!x&&!y)continue;const rr=r+y,cc=c+x;if(rr>=0&&rr<R&&cc>=0&&cc<C)a.push(rr*C+cc)}return a};
const cnt=i=>{let m=0,t=0;nb(i).forEach(j=>{if(S.ty[j]===1)m++;else if(S.ty[j]===2)t++});return[m,t]};
function start22(){
  const{R,C,M,T,V}=S.cfg,N=R*C,ty=Array(N).fill(0),ids=shuf([...Array(N).keys()]);
  for(let i=0;i<M;i++)ty[ids[i]]=1;for(let i=0;i<T;i++)ty[ids[M+i]]=2;
  Object.assign(S,{ty,val:ty.map(t=>t===2?1+rnd(V):0),op:Array(N).fill(false),sc:Array(N).fill(false),dd:Array(N).fill(false),coins:[0,0],gold:[false,false],turnN:0,pick:null,first:true,lock:false,mhid:M,thid:T});
  setBtns();for(let p=0;p<2;p++)for(let i=0;i<S.cfg.items[p];i++)giveItem(p,true);
  log(`🗺️ 魔窟探險開始！${R}×${C} 格，魔物 ${M}、寶物 ${T}`);
  toast(`🗺️ 魔窟探險<br><small style="font-size:.55em">${R}×${C} 格　魔物 ${M}　寶物 ${T}</small>`,2000);SFX.load();render();
}
function tapTile(i){if(S.ai&&S.turn===1)return;open22(i)}
async function open22(i){
  if(!S||S.over||S.op[i])return;
  if(S.pick){apply22(i);return}
  if(S.lock)return;
  S.lock=true;const p=S.turn;
  if(S.first&&S.ty[i]===1){const e=S.ty.findIndex((t,k)=>t===0&&!S.op[k]&&k!==i);if(e>=0){S.ty[e]=1;S.ty[i]=0}}
  S.first=false;S.op[i]=true;S.nt=[i];SFX.click();
  const t=S.ty[i];let extra=false;
  if(t===1){S.mhid--;const d=Math.max(1,Math.round(S.cfg.dmg[1-p]));
    if(S.sh[p]>0){S.sh[p]--;S.fx=[p];S.fxe='🛡️';SFX.shield();toast(`🛡️ 結界擋下魔物！<br>${n(p)} 毫髮無傷`,1500);log(`🛡️ ${n(p)} 的結界擋下了魔物`)}
    else{S.hp[p]=Math.max(0,S.hp[p]-d);flash(d>1?'#ff8a2a':'');SFX.boom();S.fxd=p;toast(`👹 魔物現身！<br>${n(p)} −${d} ❤️`,1500);log(`👹 ${n(p)} 踩到魔物，失去 ${d} 點血`)}}
  else if(t===2){const v=S.val[i]*(S.gold[p]?2:1);S.gold[p]=false;S.thid--;S.coins[p]+=v;SFX.coin();S.fx=[p];S.fxe='💰';toast(`💰 發現寶物！<br>${n(p)} +${v} 金幣`,1500);log(`💰 ${n(p)} 獲得 ${v} 金幣`)}
  else{extra=true;S.nt=[i];const q=[i];while(q.length){const k=q.pop(),[m,tr]=cnt(k);if(m||tr)continue;nb(k).forEach(j=>{if(!S.op[j]&&S.ty[j]===0){S.op[j]=true;S.nt.push(j);q.push(j)}})}
    SFX.blank();toast('✨ 安全！<br><small style="font-size:.55em">獲得額外回合</small>',1100);log(`✨ ${n(p)} 翻開安全格，獲得額外回合`)}
  render();await wait(extra?1200:1600);
  if(S.hp[p]<=0){win(1-p);return}
  if(!S.mhid&&!S.thid){end22();return}
  if(!extra)turn22();
  S.lock=false;render();
}
function turn22(){
  const p=S.turn,o=1-p;S.turnN++;
  if(S.turnN%6===0){for(let g=0;g<2;g++)giveItem(g,true);S.newIt=[1,1];log('🎁 補給：雙方各獲得 1 個道具')}
  if(S.frozen[o]){S.frozen[o]=false;S.thaw=o;SFX.shatter();log(`❄️ ${n(o)} 被冰凍，跳過回合！${n(p)} 繼續行動`)}
  else{S.turn=o;log(`➡️ 輪到 ${n(o)}`)}
}
function use22(p,idx,q){
  if(S.lock||S.over||S.turn!==p)return false;
  if(S.pick){const same=S.pick.idx===idx&&S.pick.p===p;S.pick=null;if(same){render();return false}}
  const k=S.items[p][idx];if(!k)return false;const o=1-p;let m;
  const no=t=>{if(!q)deny(t);return false};
  if(k==='m_scan'||k==='m_exo'){S.pick={p,idx,k};SFX.click();toast(`${I22[k].i} 請點選一格目標<br><small style="font-size:.55em">再按一次道具可取消</small>`,1500);render();return true}
  if(k==='m_shield'){if(S.sh[p])return no('結界已啟動');S.sh[p]=1;m='展開結界，擋下一次魔物傷害'}
  else if(k==='m_potion'){if(S.hp[p]>=S.max[p])return no('血量已滿');S.hp[p]++;m='喝下藥水，回復 1 血'}
  else if(k==='m_freeze'){if(S.frozen[o])return no('對手已被冰凍');S.frozen[o]=true;m=`對「${n(o)}」施放冰凍術`}
  else if(k==='m_gold'){if(S.gold[p])return no('點金手已啟動');S.gold[p]=true;m='啟動點金手，下個寶物金幣 ×2'}
  done22(p,idx,k,m,k==='m_freeze'?[o]:[p]);return true;
}
function done22(p,idx,k,m,fx){
  S.items[p].splice(idx,1);sk(k);log(`${I22[k].i} ${n(p)} ${m}`);S.fx=fx;S.fxe=I22[k].i;
  toast(`${I22[k].i} ${n(p)} 使用「${I22[k].n}」<br><small style="font-size:.55em;color:var(--dim)">${m}</small>`,1800);
  S.lock=true;render();setTimeout(()=>{if(S&&!S.over){S.lock=false;render()}},1700);
}
function apply22(i){
  const pk=S.pick;if(S.op[i]||S.sc[i]){deny('請選擇尚未翻開、未探照的格子');return}
  S.pick=null;const p=pk.p;S.sc[i]=true;let m='照亮了一格，顯示周圍的數字';
  if(pk.k==='m_exo'){if(S.ty[i]===1){S.op[i]=true;S.dd[i]=true;S.mhid--;S.nt=[i];m='驅魔成功！魔物被消滅'}else m='這一格沒有魔物（已顯示周圍數字）'}
  done22(p,pk.idx,pk.k,m,[p]);
  if(!S.mhid&&!S.thid)setTimeout(end22,1800);
}
function end22(){
  clearAISchedulers();
  S.over=true;S.lock=true;render();
  const[a,b]=S.coins,[h0,h1]=S.hp,w=a!==b?(a>b?0:1):h0!==h1?(h0>h1?0:1):-1;
  log(`🏁 探險結束！金幣 ${a}：${b}`);
  if(w>=0){win(w);return}
  $('#winT').innerHTML='🤝 雙方金幣與血量相同，平手！';$('#win').classList.add('show');SFX.win();
  sendParentResult(-1);
}
function ai22(){
  const lv=S.lvl,it=S.items[1],has=k=>it.indexOf(k),u=k=>{const i=has(k);return i>=0&&use22(1,i,true)};
  if(S.hp[1]<S.max[1]&&u('m_potion'))return;
  if(!S.sh[1]&&Math.random()<.5&&u('m_shield'))return;
  if(!S.frozen[0]&&Math.random()<.4&&u('m_freeze'))return;
  const hid=[];for(let i=0;i<S.ty.length;i++)if(!S.op[i])hid.push(i);
  if(!hid.length){end22();return}
  let pick;
  if(lv===3){
    const tr=hid.filter(i=>S.ty[i]===2),em=hid.filter(i=>S.ty[i]===0);
    if(tr.length&&Math.random()<.5&&u('m_gold'))return;
    pick=tr.length?tr[rnd(tr.length)]:em.length?em[rnd(em.length)]:hid[rnd(hid.length)];
  }else{
    const gm=S.mhid/hid.length,gt=S.thid/hid.length,W=[[-10,1],[-4,3],[-1.5,5]][Math.min(2,Math.max(0,lv))],nm=S.cfg.nm;let best=-1e9;
    hid.forEach(i=>{
      let em=[],et=[],safe=false;
      nb(i).forEach(j=>{if(!S.op[j]||S.ty[j]!==0)return;const[m,t]=cnt(j),h=nb(j).filter(x=>!S.op[x]).length;
        const rm=nb(j).filter(x=>S.op[x]&&S.ty[x]===1).length,rt=nb(j).filter(x=>S.op[x]&&S.ty[x]===2).length;
        if(nm==='hell'){const nd=m+t-rm-rt;if(nd<=0)safe=true;const e=h?Math.min(1,Math.max(0,nd/h)):0;em.push(e*S.mhid/(S.mhid+S.thid||1));et.push(e*S.thid/(S.mhid+S.thid||1))}
        else{if(m-rm<=0)safe=true;em.push(h?Math.min(1,Math.max(0,(m-rm)/h)):0);if(nm==='std')et.push(h?Math.min(1,Math.max(0,(t-rt)/h)):0)}});
      const av=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
      const pm=safe?0:(av(em)??gm),pt=av(et)??gt;
      const sc=pm*W[0]+pt*W[1]+Math.random()*.01;if(sc>best){best=sc;pick=i}});
  }
  if(pick===undefined)pick=hid[rnd(hid.length)];open22(pick);
}
function render22(){
  const can=!S.lock&&!S.over,fx=S.fx||[],ni=S.newIt||[0,0],th=S.thaw,fe=S.fxe,dm=S.fxd,nt=S.nt||[];
  S.fx=null;S.newIt=null;S.thaw=-1;S.fxe=null;S.fxd=-1;S.nt=null;
  for(let p=0;p<2;p++){
    let h='';for(let i=0;i<S.max[p];i++)h+=i<S.hp[p]?'❤️':'🖤';
    const bd=(S.sh[p]?'<span>🛡️ 結界</span>':'')+(S.gold[p]?'<span>💰 點金手</span>':'')+(S.frozen[p]?'<span>❄️ 被冰凍</span>':'')+(S.cfg.dmg[1-p]>1?`<span>🔥 魔物 ×${S.cfg.dmg[1-p]}</span>`:'');
    let it='';
    for(let i=0;i<6;i++){const k=S.items[p][i],pk=S.pick&&S.pick.p===p&&S.pick.idx===i;
      it+=k?`<button class="it${ni[p]&&i>=S.items[p].length-ni[p]?' new':''}${pk?' fx':''}" onclick="useItem(${p},${i})" ${(!can||S.turn!==p||(S.ai&&p===1))?'disabled':''}><span class="i">${I22[k].i}</span><b>${I22[k].n}</b><small>${I22[k].d}</small></button>`:'<div class="it empty">空</div>'}
    const sure=S.confirm===p;
    $('#pn'+p).className='panel '+'AB'[p]+(S.turn===p&&!S.over?' on':'')+(fx.includes(p)?' fx':'')+(dm===p?' dmg':'')+(S.frozen[p]?' frozen':'')+(th===p?' thaw':'')+(S.gold[p]?' boost':'');
    $('#pn'+p).innerHTML=`<h2 class="serif">${n(p)}</h2><div class="hearts">${h}</div><div class="badges">${bd}</div><div class="sum">💰 ${S.coins[p]}</div><div class="items">${it}</div><button class="air ${sure?'sure':''}" onclick="airdrop(${p})" ${!can?'disabled':''}>${sure?'⚠️ 再按一次確認空投':'🌟 表現加碼：空投道具'}</button>`;
  }
  const c=S.turn===0?'var(--a)':'var(--b)';
  $('#banner').style.setProperty('--c',c);$('#banner').style.color=c;
  $('#banner').innerHTML=(S.pick?'🎯 請選擇目標格':`輪到：${n(S.turn)}`)+`<br><small style="font-size:.5em;color:var(--ink)">未發現　👹 ${S.mhid}　💰 ${S.thid}　｜　${({std:'紅=魔物數／金=寶物數',simple:'數字=周圍魔物數',hell:'數字=魔物＋寶物總數'})[S.cfg.nm]}</small>`;
  const{R,C}=S.cfg,b=$('#board');b.style.gridTemplateColumns=`repeat(${C},1fr)`;b.style.gridTemplateRows=`repeat(${R},1fr)`;b.style.setProperty('--n',Math.max(R,C));
  const num=i=>{const[m,t]=cnt(i),nm=S.cfg.nm;if(nm==='simple')return m?`<b class="m">${m}</b>`:'';if(nm==='hell')return m+t?`<b class="h">${m+t}</b>`:'';return(m?`<b class="m">${m}</b>`:'')+(t?`<i class="t">${t}</i>`:'')};
  b.innerHTML=S.ty.map((t,i)=>{
    if(!S.op[i])return`<button class="tile hid${S.sc[i]?' sc':''}" onclick="tapTile(${i})">${S.sc[i]?num(i):''}</button>`;
    const f=nt.includes(i)?' fresh':'';
    return t===1?`<div class="tile op mon${S.dd[i]?' dead':''}${f}">${S.dd[i]?'💀':'👹'}</div>`:t===2?`<div class="tile op tre${f}">💰<i class="t">${S.val[i]}</i></div>`:`<div class="tile op${f}">${num(i)}</div>`}).join('');
  $('#log').innerHTML=S.logs.map(x=>`<div>${x}</div>`).join('');
  $('#gmA').innerHTML=n(0);$('#gmB').innerHTML=n(1);fx.forEach(p=>burst(p,fe));if(dm>=0)burst(dm,'💥');kick();
}

$('#gear').style.display='none';
renderShop();


/* ---------- V11.6 parent bridge (standalone behavior remains unchanged) ---------- */
const parentBridge = { enabled: window.parent !== window, matchId: '', resultSent: false };
function applyParentSetup(message) {
  if (!parentBridge.enabled || !message || message.type !== 'guild-war-setup') return;
  const cfg = message.config || {};
  parentBridge.matchId = String(message.matchId || '');
  parentBridge.resultSent = false;
  const put = (id, value) => { const el = document.getElementById(id); if (el && value !== undefined && value !== null) el.value = String(value); };
  put('mode', cfg.mode || '20');
  put('opp', cfg.opponent || '0');
  put('lvl', cfg.difficulty || '1');
  put('n0', cfg.nameA || 'A 方公會');
  put('n1', cfg.nameB || (cfg.opponent === '1' ? '暗影魔王' : 'B 方公會'));
  put('p0', cfg.tacticalPoints ?? 10);
  put('p1', cfg.tacticalPoints ?? 10);
  ['n0','n1','p0','p1','mode','opp'].forEach(id => { const el=document.getElementById(id); if(el){ el.readOnly=true; if(['mode','opp'].includes(id)) el.disabled=true; } });
  const nameSub = document.querySelector('#setup .sub');
  if (nameSub) nameSub.textContent = '公會名稱與遊戲模式已由戰爭中心帶入；雙方可在此購買戰術補給並輪流對戰。';
  document.querySelectorAll('#setup .gcard label').forEach(label => { if (label.textContent.includes('可用點數')) label.firstChild.textContent = '戰術點數'; });
  if (typeof renderShop === 'function') renderShop();
}
window.addEventListener('message', event => {
  if (event.source !== window.parent) return;
  if (event.data?.type === 'guild-war-setup') applyParentSetup(event.data);
});
window.addEventListener('load', () => {
  if (parentBridge.enabled) window.parent.postMessage({ type:'guild-war-ready' }, '*');
});
