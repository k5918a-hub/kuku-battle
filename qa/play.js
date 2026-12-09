// ============================================================
// 本当に あそぶ テスト（ズルなし）
//  ・セーブを 空っぽに して、ホーム画面から 指で タップして すすむ
//  ・問題は 画面の 文字を 読んで こたえる（ゲームの 中身は のぞかない）
//  ・ときどき わざと まちがえる（子どもの まちがい役）
//  ・画面が かわるたびに「はみ出し・小さすぎるボタン・文字切れ・こわれた画像」を しらべる
// つかいかた： node qa/play.js <名前> <横はば> <高さ> <full|short> [出力フォルダ]
//   例） node qa/play.js sumaho 390 844 full qa_out
//   さきに  npm i playwright  と  npx playwright install chromium  が いる（無料）
// ============================================================
const {chromium, devices}=require('playwright');
const fs=require('fs');
const [,,NAME='sumaho',W='390',H='844',MODE='full',OUTDIR='out']=process.argv;
// ゲームの 場所：このファイルの ひとつ上の index.html（ちがう 場所なら GAME_URL で 指定）
const URL=process.env.GAME_URL||require('url').pathToFileURL(require('path').resolve(__dirname,'..','index.html')).href;
const OUT=OUTDIR+'/'+NAME+'/'; fs.mkdirSync(OUT,{recursive:true});
const log=[]; const issues=new Map(); const errs=[]; const stats=[];
let lastMove=Date.now();
const say=s=>{log.push(s);console.log(s);lastMove=Date.now();};
// 見はり番：5ふん なにも すすまなければ（ブラウザが 固まった など）、それまでの きろくを のこして おわる
setInterval(()=>{ if(Date.now()-lastMove>300000){ say('⚠ 5ふん すすまないので テストを 止めた（ブラウザが 固まった おそれ）'); try{flush(false);}catch(e){} process.exit(3);} },10000).unref();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// とちゅうで 止まっても それまでの きろくが のこるように、バトルの たびに report.json を 書く
const flush=done=>fs.writeFileSync(OUT+'report.json',JSON.stringify({name:NAME,size:W+'x'+H,finished:done,issues:[...issues].map(([k,w])=>({what:k,where:w})),errors:errs,stats,log},null,1));
// 写真：パソコンの メモリが 少ないと、写真の 作成だけが 時間ぎれに なる ことが ある（ゲームの まちがい ではない）。
// その時は 1かい だけ やりなおし、だめなら 記録に のこして つづける（テストを 止めない）
let shotN=0, shotFail=0; const shot=async(p,label)=>{shotN++;const f=OUT+String(shotN).padStart(3,'0')+'_'+label+'.png';
  for(let t=0;t<2;t++){ try{ await p.screenshot({path:f,timeout:45000}); lastMove=Date.now(); return f; }catch(e){ await sleep(3000); } }
  shotFail++; say('  ⚠ 写真が とれなかった（パソコンの メモリ不足の ため。ゲームの もんだい ではない）：'+label); lastMove=Date.now(); return null;};
// まちがい役：だいたい 10もんに 1もん まちがえる（決まった 順番で、毎回 同じ 結果に なるように）
let rng=12345; const rand=()=>{rng=(rng*1103515245+12345)&0x7fffffff;return rng/0x7fffffff;};

// ---------- 画面の しらべもの ----------
async function audit(p,where){
  const r=await p.evaluate(()=>{
    const out=[]; const vw=innerWidth, vh=innerHeight;
    const vis=e=>{const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0;};
    const nm=e=>(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'')+' 「'+(e.textContent||e.alt||'').trim().replace(/\s+/g,' ').slice(0,14)+'」';
    const scr=document.querySelector('.screen.active'); const sid=scr?scr.id:'?';
    if(document.documentElement.scrollWidth>vw+1) out.push(['よこスクロールが 出る','ページの はば '+document.documentElement.scrollWidth+'px > 画面 '+vw+'px']);
    const root=document.querySelectorAll('.screen.active button, .modal.on button, .screen.active [role=button]');
    root.forEach(b=>{ if(!vis(b))return; const r=b.getBoundingClientRect();
      if(r.height<40||r.width<40) out.push(['ボタンが 小さい（子どもの指 40px みまん）',nm(b)+' '+Math.round(r.width)+'×'+Math.round(r.height)]);
      if(r.left<-1||r.right>vw+1) out.push(['ボタンが 画面の よこに はみ出す',nm(b)+' left='+Math.round(r.left)+' right='+Math.round(r.right)]);
      if(b.scrollWidth>b.clientWidth+2) out.push(['ボタンの 文字が 切れる',nm(b)]);
    });
    document.querySelectorAll('.screen.active *').forEach(e=>{
      if(!vis(e)||e.children.length)return; const t=(e.textContent||'').trim(); if(!t)return;
      const s=getComputedStyle(e); if(s.overflow!=='visible'&&e.scrollWidth>e.clientWidth+2&&s.textOverflow!=='ellipsis') out.push(['文字が 入れものから はみ出す',nm(e)]);
      const fs=parseFloat(s.fontSize); if(fs<11) out.push(['文字が 小さすぎる（11px みまん）',nm(e)+' '+fs+'px']);
    });
    document.querySelectorAll('.screen.active img, .modal.on img').forEach(i=>{ if(vis(i)&&i.complete&&i.naturalWidth===0) out.push(['画像が こわれている',i.getAttribute('src')]); });
    if(sid==='screen-battle'){
      const a=document.getElementById('arena').getBoundingClientRect();
      ['pug-actor','enemy-actor'].forEach(id=>{const i=document.querySelector('#'+id+' img'); if(!i)return; const q=i.getBoundingClientRect();
        if(q.top<a.top-2||q.bottom>a.bottom+2||q.left<a.left-2||q.right>a.right+2) out.push(['キャラが アリーナから はみ出す',id+' '+JSON.stringify([Math.round(q.left-a.left),Math.round(q.top-a.top),Math.round(a.right-q.right),Math.round(a.bottom-q.bottom)])]);});
      const ans=document.querySelector('#answers, #keypad'); if(ans){const q=ans.getBoundingClientRect(); if(q.bottom>vh+1) out.push(['バトル中に こたえボタンが 画面の 下に かくれる（スクロールが いる）','下はし '+Math.round(q.bottom)+' > 画面 '+vh]);}
      const sp=document.getElementById('btn-special'); if(sp&&vis(sp)){const q=sp.getBoundingClientRect(); if(q.bottom>vh+1) out.push(['ひっさつボタンが 画面の 下に かくれる','下はし '+Math.round(q.bottom)+' > '+vh]);}
    }
    return {sid,out};
  });
  for(const [k,v] of r.out){const key=r.sid+'｜'+k+'｜'+v; if(!issues.has(key)) issues.set(key,where);}
  return r.sid;
}

// ---------- タップ ----------
// テストの道具の つごう：Windows（ウィンドウズ）の ブラウザでは、タップが きいて 画面が かわったのに
// 「おわった」の 知らせが おくれて タイムアウトする ことが ある。そのときは ボタンが 消えたか（＝タップが きいたか）を 見る。
// メモリの 少ない パソコンでは「うごきが 止まるのを まつ」が おわらない ことが ある。2かいめは まうえから そのまま タップする。
async function tap(p,sel,soft){ const l=p.locator(sel).first();
  for(let k=0;k<2;k++){
    try{ if(!soft&&k===0) await l.scrollIntoViewIfNeeded({timeout:5000}); await l.tap({timeout:soft?1500:15000,force:!!soft||k===1}); return true; }
    catch(e){ if(soft) return false;
      if(!(await l.isVisible().catch(()=>false))){ say('  （テスト道具：タップの 知らせが おくれたが、画面は すすんでいた）'); return true; }
      if(k===1) throw e; say('  （テスト道具：'+sel+' の タップを やりなおす）'); await sleep(800); } } }
async function active(p){ return p.evaluate(()=>{const s=document.querySelector('.screen.active');return s?s.id:'';}); }
async function modalOn(p){ return p.evaluate(()=>{const m=document.querySelector('.modal.on');return m?m.id:'';}); }
async function closeModals(p,where){
  for(let i=0;i<6;i++){ const m=await modalOn(p); if(!m) return;
    await audit(p,where+'（'+m+'）'); await shot(p,'modal_'+m);
    if(m==='modal-equip') await tap(p,'#me-ok'); else if(m==='modal-ask') await tap(p,'#ask-no'); else await tap(p,'#'+m+' button');
    await sleep(500);}
}

// ---------- 1かいの バトルを さいごまで あそぶ ----------
async function playBattle(p,label,errRate){
  const t0=Date.now(); let q=0,miss=0,beams=0,stuck=0,conts=0;
  await sleep(900); await audit(p,label+' バトル開始'); await shot(p,label+'_start');
  for(let guard=0;guard<200;guard++){
    if(await active(p)!=='screen-battle') break;
    // まけた 時の「ハートを もどして つづける？」（2往復めから）：子どもは つづける を えらぶ
    const ask=await p.evaluate(()=>{const m=document.getElementById('modal-ask');if(!m||!m.classList.contains('on'))return null;return {t:(document.getElementById('ask-title')||m).textContent,y:(document.getElementById('ask-yes')||{}).textContent||''};});
    if(ask){ await audit(p,label+'（つづける？の まど）'); await shot(p,label+'_tsuzukeru');
      say('  まど：'+ask.t.replace(/\s+/g,' ').trim()+' → '+(/つづける/.test(ask.y)?'つづける':'いいえ'));
      if(/つづける/.test(ask.y)){ conts++; await tap(p,'#ask-yes'); } else await tap(p,'#ask-no');
      await sleep(1600); continue; }
    // ひっさつが つかえるなら つかう（子どもは 光った ボタンを おす）
    const spOK=await p.evaluate(()=>{const b=document.getElementById('btn-special');return b&&!b.disabled&&getComputedStyle(b).display!=='none';});
    if(spOK){ if(await tap(p,'#btn-special',true)){ beams++; await sleep(2600); continue; } }
    const qt=await p.evaluate(()=>{const t=document.getElementById('q-text');return t?t.textContent.replace(/\s/g,''):'';});
    const m=qt.match(/(\d+)×(\d+)=/);
    const btns=await p.$$('#answers .ans');
    const pad=await p.$('#keypad');
    if(!m||(!btns.length&&!pad)){ await sleep(150); if(++stuck>120){say('  ⚠ 問題が 出ないまま とまった：'+qt);break;} continue; }
    stuck=0;
    await sleep(350+Math.floor(rand()*450));     // こどもが 考える 時間
    const right=(+m[1])*(+m[2]); const wrong=rand()<errRate;
    const first=btns[0]||pad;
    if(btns.length){
      const vals=await Promise.all(btns.map(b=>b.getAttribute('data-v').then(Number)));
      let i=vals.indexOf(right); if(wrong){const ws=vals.map((v,k)=>k).filter(k=>vals[k]!==right); if(ws.length)i=ws[Math.floor(rand()*ws.length)];}
      if(i<0){ issues.set('screen-battle｜こたえが 選択肢に ない｜'+qt,label); i=0; }
      await btns[i].tap().catch(()=>{});
    } else {
      const ans=String(wrong?right+1:right);
      for(const ch of ans) await p.locator('#keypad [data-k="'+ch+'"]').tap();
      await p.locator('#keypad [data-k="ok"]').tap();
    }
    q++; if(wrong) miss++;
    // つぎの 問題の ボタンに かわるまで まつ（見た目で わかる 変化だけを 見る）
    await p.waitForFunction(el=>!el.isConnected||document.querySelector('.screen.active').id!=='screen-battle'||document.querySelector('#modal-ask.on'),first,{timeout:15000}).catch(()=>{});
  }
  // けっか
  await p.waitForFunction(()=>document.querySelector('.screen.active').id!=='screen-battle',null,{timeout:20000}).catch(()=>say('  ⚠ けっか画面に いかない'));
  await sleep(1200);
  const res=await p.evaluate(()=>({big:(document.getElementById('result-big')||{}).textContent,ok:+document.getElementById('st-correct').textContent,miss:+document.getElementById('st-miss').textContent,score:document.getElementById('st-score').textContent,stars:document.getElementById('result-stars').textContent}));
  await audit(p,label+' けっか'); await shot(p,label+'_result');
  const sec=Math.round((Date.now()-t0)/1000);
  stats.push({label,q,miss,beams,conts,sec,...res});
  say(`  ${label}: ${res.big}　こたえた ${q}もん（せいかい ${res.ok}・まちがい ${res.miss}）ビーム ${beams}かい${conts?'　つづけた '+conts+'かい':''}　${sec}びょう`);
  flush(false);
  await closeModals(p,label+' けっか後');
  return res;
}

async function home(p){
  for(let i=0;i<4;i++){ const s=await active(p); if(s==='screen-home') return;
    await closeModals(p,'ホームへ');
    if(s==='screen-result') await tap(p,'#btn-home'); else await tap(p,'#'+s+' [data-back]').catch(()=>{});
    await sleep(600);}
}

(async()=>{
  const b=await chromium.launch();
  const big=+W>+H;
  const ctx=await b.newContext({viewport:{width:+W,height:+H},hasTouch:true,isMobile:+W<1000,deviceScaleFactor:1,locale:'ja-JP',timezoneId:'Asia/Tokyo'});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{if(m.type()==='error')errs.push('CONSOLE '+m.text());});
  await p.clock.install({time:new Date('2026-12-08T07:10:00+09:00')});
  await p.goto(URL); await p.evaluate(()=>localStorage.clear()); await p.reload(); await sleep(1200);
  say(`=== ${NAME}（${W}×${H}）${MODE==='full'?'さいしょから ぜんぶ クリア':'みじかい チェック'} ===`);
  await audit(p,'はじめての ホーム'); await shot(p,'home_first');
  await p.screenshot({path:OUT+'home_first_full.png',fullPage:true,timeout:45000}).catch(()=>say('  ⚠ 写真が とれなかった（メモリ不足）：home_first_full'));

  // ① あさの ミッション（12月8日 7:10）
  say('【1日め あさ】'); await tap(p,'#btn-daily-am'); await sleep(500);
  await playBattle(p,'1日め_あさミッション',0.1); await home(p); await sleep(500);
  await audit(p,'あさミッション後の ホーム'); await shot(p,'home_after_am');
  const today1=await p.evaluate(()=>PugKukuDX.today()); say('  きょうの きろく：'+JSON.stringify(today1));

  // ② ステージを じゅんばんに
  const last=MODE==='full'?17:3;
  for(let id=1;id<=last;id++){
    let tries=0, cleared=false;
    while(!cleared&&tries<6){ tries++;
      await home(p);
      const names=await p.$$eval('#stage-grid .stage-btn',bs=>bs.map(b=>b.querySelector('.sname').textContent));
      await tap(p,`#stage-grid .stage-btn:nth-child(${id})`); await sleep(400);
      if(await active(p)!=='screen-battle'){ say(`  ⚠ ステージ${id}「${names[id-1]}」に 入れない`); break; }
      const res=await playBattle(p,`ステージ${id}_${names[id-1]}_${tries}かいめ`, id>=13?0.04:0.08);
      cleared=/クリア|かち|せいは/.test(res.big||'');
    }
    if(!cleared) say(`  ⚠ ステージ${id} を 6かい やっても クリア できなかった`);
  }
  await home(p); await audit(p,'ステージ後の ホーム'); await shot(p,'home_after_stages');

  // ③ ほかの 画面
  for(const [btn,lab] of [['#btn-equip','そうび'],['#btn-table','九九ひょう'],['#btn-zukan','ずかん'],['#btn-settings','せってい']]){
    await home(p); await tap(p,btn); await sleep(700); await audit(p,lab); await shot(p,lab);
    await p.screenshot({path:OUT+'zz_'+lab+'_full.png',fullPage:true,timeout:45000}).catch(()=>say('  ⚠ 写真が とれなかった（メモリ不足）：zz_'+lab));
  }
  await home(p);
  // ④ にがて とっくん（あれば）
  if(await p.evaluate(()=>getComputedStyle(document.getElementById('btn-train-home')).display!=='none')){
    say('【にがて とっくん】'); await tap(p,'#btn-train-home'); await sleep(500); await playBattle(p,'にがてとっくん',0.05); await home(p);
  } else say('【にがて とっくん】ボタンが 出ていない');

  // ⑤ よるの ミッション（同じ日の 19:30）
  await p.clock.setSystemTime(new Date('2026-12-08T19:30:00+09:00')); await p.reload(); await sleep(1200);
  say('【1日め よる】'); await audit(p,'よるの ホーム'); await shot(p,'home_night');
  await tap(p,'#btn-daily-pm'); await sleep(500); await playBattle(p,'1日め_よるミッション',0.1); await home(p);
  await shot(p,'home_after_pm'); say('  きょうの きろく：'+JSON.stringify(await p.evaluate(()=>PugKukuDX.today())));

  // ⑥ つぎの日（12月9日 あさ）→ れんぞく 2日に なるか
  await p.clock.setSystemTime(new Date('2026-12-09T07:05:00+09:00')); await p.reload(); await sleep(1200);
  say('【2日め あさ】'); await audit(p,'2日めの ホーム'); await shot(p,'home_day2');
  await tap(p,'#btn-daily-am'); await sleep(500); await playBattle(p,'2日め_あさミッション',0.1); await home(p);
  const t2=await p.evaluate(()=>PugKukuDX.today()); say('  2日めの きろく：'+JSON.stringify(t2));
  if(t2.streak!==2) issues.set('screen-home｜2日つづけたのに れんぞくが 2に ならない｜streak='+t2.streak,'2日め');
  await shot(p,'home_day2_after');

  // ⑦ 3日 あけて（12月13日）→ やさしく リスタート するか
  await p.clock.setSystemTime(new Date('2026-12-13T20:00:00+09:00')); await p.reload(); await sleep(1200);
  say('【5日あとの よる】'); await audit(p,'ひさしぶりの ホーム'); await shot(p,'home_comeback');
  await tap(p,'#btn-daily-pm'); await sleep(500); await playBattle(p,'ひさしぶり_よるミッション',0.1); await home(p);
  say('  きろく：'+JSON.stringify(await p.evaluate(()=>PugKukuDX.today())));
  await shot(p,'home_comeback_after');

  // まとめ
  flush(true);
  say(`\n--- 見つかった もんだい ${issues.size}こ ／ エラー ${errs.length}こ ---`);
  for(const [k,w] of issues) say('・'+k+'　（'+w+'）');
  for(const e of errs.slice(0,20)) say('✖ '+e);
  await b.close();
})().catch(e=>{console.error('TEST CRASH',e);process.exit(1);});
