import React, { useEffect, useMemo, useRef, useState } from "react";
import { v4 as uuid } from "uuid";

// =====================================================================
//  HJÆLPERE
// =====================================================================

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// Beregn start/slut for alle faser ud fra varigheder (dur)
function withTimes(phases) {
  let acc = 0;
  return phases.map((p, i) => {
    const start = acc;
    acc += p.dur;
    return { ...p, idx: i, start, end: acc };
  });
}

function phBy(times, n) { return times[clamp((n || 1) - 1, 0, times.length - 1)]; }

// Vejpunkttid = trinstart + andel af trinnets varighed
function wpTime(times, w) {
  const p = phBy(times, w.ph);
  return p.start + w.f * (p.end - p.start);
}

// Enhedens position ved tiden t
function uPos(unit, times, t) {
  const pts = unit.path
    .map((w) => ({ t: wpTime(times, w), x: w.x, y: w.y }))
    .sort((a, b) => a.t - b.t);
  if (!pts.length) return { x: 500, y: 300 };
  if (t <= pts[0].t) return pts[0];
  for (let i = 0; i < pts.length - 1; i++) {
    if (t >= pts[i].t && t <= pts[i + 1].t) {
      const f = (t - pts[i].t) / ((pts[i + 1].t - pts[i].t) || 1);
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f };
    }
  }
  return pts[pts.length - 1];
}

function dieAt(times, e) { const p = phBy(times, e.die.ph); return p.start + e.die.f * (p.end - p.start); }
function fireAt(times, u) { const p = phBy(times, u.fire.ph); return p.start + u.fire.f * (p.end - p.start); }

// =====================================================================
//  STANDARDSENARIO: Delingens samlede ildoverfald (AMAIFOKI)
// =====================================================================

const DEFAULT_SCENARIO = {
  title: "Delingens samlede ildoverfald (AMAIFOKI)",
  phases: [
    { id: 1, title: "Trin 1: Fremrykning i kolonne (1 – DF – 2 – 3)", dur: 12, points: [
      "Delingen er i gang med en fremrykning mod ØST i kolonne: 1 GRP først, derefter DF, derefter 2 GRP og 3 GRP.",
      "Grupperne holder 25 meters afstand, så en fjendtlig virkning kun rammer én enhed ad gangen.",
      "Da 1 GRP når levende hegn, standser hele delingen." ] },
    { id: 2, title: "Trin 2: Føling – 1 GRP kalder på radionettet", dur: 6, points: [
      "1 GRP har indsigt på fjenden og kalder: \"9-0, 1, Føling føling, vent slut.\"",
      "Føling: fjenden er i sigte, men har IKKE opdaget delingen.",
      "\"Vent slut\" – Mens 1 GRP venter på delingsføreren, begynder GF at rekognoscere for en mulig løsning." ] },
    { id: 3, title: "Trin 3: DF søger frem og danner sig et overblik", dur: 8, points: [
      "Delingsføreren søger frem til 1 GRP.",
      "DF danner sig overblik: hvor er fjenden, hvad laver han, hvor er dækning og skjul?",
      "Først når overblikket er dannet, kan der gives en velovervejet ordre." ] },
    { id: 4, title: "Trin 4: DF giver sin AMAIFOKI", dur: 18, points: [
      "DF giver HELE ordren i ét stræk: Avertissement, Mål, Afstand, Ildfordeling, Formation, Klarmeldinger, Iværksættelse.",
      "Tjeklisten udfyldes i takt med ordren; mål, afstand og ildfordeling vises på kortet, efterhånden som de gives.",
      "Først NÅR hele AMAIFOKI er givet, går grupperne i stilling." ] },
    { id: 5, title: "Trin 5: Grupperne går i stilling i levende hegn", dur: 10, points: [
      "Efter ordren indtager grupperne formationen: linje, 1 – 2 – 3, i levende hegn.",
      "Der søges IKKE frem – ilden skal åbnes fra skjul, så fjenden ikke kan erkende delingen.",
      "DF sidder, hvorfra de kan overskue kampen og lede ilden." ] },
    { id: 6, title: "Trin 6: Klar meldinger", dur: 6, points: [
      "Gruppeførerne melder \"klar\", når de er klar i stilling, og to tredjedele af gruppen har indsigt på målområdet.",
      "Klar meldinger går til 1.",
      "Først når mindst to grupper har meldt klar, kan ildoverfaldet iværksættes." ] },
    { id: 7, title: "Trin 7: Iværksættelse – samlet ildoverfald", dur: 12, points: [
      "1 iværksætter - Når de øvrige grupper har meldt klar, kan ilden iværksættes med nedtælling på net.",
      "Al ild åbnes SAMTIDIGT – virkningen afhænger af overraskelsen og voldsomheden.",
      "Efter ildåbning: iagttages virkningen, og ilden styres efter behov." ] }
  ],
  terrain: [
    { id: "t1", type: "bakke", label: "BAKKE", x: 60, y: 70, w: 220, h: 90, len: 0, vertical: false },
    { id: "t2", type: "aabent", label: "ÅBENT TERRÆN", x: 320, y: 40, w: 400, h: 130, len: 0, vertical: false },
    { id: "t3", type: "bygning", label: "GÅRD", x: 720, y: 60, w: 110, h: 75, len: 0, vertical: false },
    { id: "t4", type: "hegn", label: "HEGN", x: 700, y: 175, w: 0, h: 0, len: 250, vertical: false },
    { id: "t5", type: "levendeHegn", label: "LEVENDE HEGN", x: 315, y: 370, w: 0, h: 0, len: 190, vertical: true },
    { id: "t6", type: "maal", label: "MÅLOMRÅDE", x: 680, y: 150, w: 190, h: 95, len: 0, vertical: false }
  ],
  units: [
    { id: "df", name: "9", kind: "hq",
      path: [ { ph: 1, f: 0, x: 110, y: 430 }, { ph: 1, f: 10 / 12, x: 230, y: 430 }, { ph: 3, f: 0, x: 258, y: 430 }, { ph: 3, f: 6 / 8, x: 262, y: 395 } ],
      fire: { on: false, ph: 7, f: 0.025, target: null } },
    { id: "h1", name: "1", kind: "grp",
      path: [ { ph: 1, f: 0, x: 170, y: 430 }, { ph: 1, f: 10 / 12, x: 290, y: 430 }, { ph: 5, f: 0, x: 290, y: 430 }, { ph: 5, f: 6 / 10, x: 295, y: 425 } ],
      fire: { on: true, ph: 7, f: 0.025, target: "e1" } },
    { id: "h2", name: "2", kind: "grp",
      path: [ { ph: 1, f: 0, x: 45, y: 430 }, { ph: 1, f: 10 / 12, x: 165, y: 430 }, { ph: 5, f: 0, x: 226, y: 430 }, { ph: 5, f: 7 / 10, x: 285, y: 465 } ],
      fire: { on: true, ph: 7, f: 0.025, target: "e4" } },
    { id: "h3", name: "3", kind: "grp",
      path: [ { ph: 1, f: 0, x: -20, y: 430 }, { ph: 1, f: 10 / 12, x: 100, y: 430 }, { ph: 5, f: 0, x: 194, y: 430 }, { ph: 5, f: 8 / 10, x: 295, y: 515 } ],
      fire: { on: true, ph: 7, f: 0.025, target: "g2" } }
  ],
  enemies: [
    { id: "e1", kind: "soldat", x: 715, y: 192, die: { ph: 7, f: 0.8 / 12 } },
    { id: "e2", kind: "soldat", x: 730, y: 186, die: { ph: 7, f: 1.0 / 12 } },
    { id: "e3", kind: "soldat", x: 745, y: 186, die: { ph: 7, f: 1.3 / 12 } },
    { id: "e4", kind: "soldat", x: 775, y: 194, die: { ph: 7, f: 1.8 / 12 } },
    { id: "e5", kind: "soldat", x: 790, y: 194, die: { ph: 7, f: 2.0 / 12 } },
    { id: "e6", kind: "soldat", x: 805, y: 188, die: { ph: 7, f: 2.3 / 12 } },
    { id: "g1", kind: "gruppe", x: 745, y: 196, die: { ph: 7, f: 1.8 / 12 } },
    { id: "g2", kind: "gruppe", x: 835, y: 196, die: { ph: 7, f: 3.3 / 12 } }
  ],
  messages: [
    { id: "m1", ph: 2, off: 0, unitId: "h1", text: "9-0, 1, Føling føling, vent slut.", dur: 6 },
    { id: "m2", ph: 3, off: 4, unitId: "df", text: "DF danner sig et overblik", dur: 4 },
    { id: "m3", ph: 4, off: 0, unitId: "df", text: "Klar til samlet ildoverfald – Klar til samlet ildoverfald", dur: 2.4 },
    { id: "m4", ph: 4, off: 2.6, unitId: "df", text: "Mål: 6 infanterister ved hegnet", dur: 2.4 },
    { id: "m5", ph: 4, off: 5.2, unitId: "df", text: "Afstand: 250 meter", dur: 2.4 },
    { id: "m6", ph: 4, off: 7.7, unitId: "df", text: "1 GRP venstre to, 2 GRP midterste to, 3 GRP højre to", dur: 3 },
    { id: "m7", ph: 4, off: 11, unitId: "df", text: "Formation, linje, 1 - 2 - 3, i levende hegn", dur: 2.8 },
    { id: "m8", ph: 6, off: 0.5, unitId: "h1", text: "1 GRP: Klar!", dur: 2 },
    { id: "m9", ph: 6, off: 1.3, unitId: "h2", text: "2 GRP: Klar!", dur: 2 },
    { id: "m10", ph: 6, off: 2.1, unitId: "h3", text: "3 GRP: Klar!", dur: 2 },
    { id: "m11", ph: 7, off: 0, unitId: "df", text: "1 iværksætter", dur: 2 }
  ]
};

// =====================================================================
//  EKSPORT: generer selvstændig HTML-fil
// =====================================================================

const PLAYER_JS = `
var S = S_DATA;
var stage = document.getElementById('stage');
var TIMES = (function(){ var a=0,o=[]; for(var i=0;i<S.phases.length;i++){ o.push({title:S.phases[i].title,start:a,end:a+S.phases[i].dur,points:S.phases[i].points}); a+=S.phases[i].dur; } return o; })();
var TOTAL = TIMES[TIMES.length-1].end;
function PH(n){ return TIMES[Math.max(0,Math.min(TIMES.length-1,(n||1)-1))]; }
function wTime(w){ var p=PH(w.ph); return p.start + w.f*(p.end-p.start); }
function uPos(u,t){ var pts=[]; for(var i=0;i<u.path.length;i++){ pts.push({t:wTime(u.path[i]),x:u.path[i].x,y:u.path[i].y}); } pts.sort(function(a,b){return a.t-b.t;});
  if(!pts.length) return {x:500,y:300};
  if(t<=pts[0].t) return pts[0];
  for(var j=0;j<pts.length-1;j++){ if(t>=pts[j].t&&t<=pts[j+1].t){ var f=(t-pts[j].t)/((pts[j+1].t-pts[j].t)||1); return {x:pts[j].x+(pts[j+1].x-pts[j].x)*f, y:pts[j].y+(pts[j+1].y-pts[j].y)*f}; } }
  return pts[pts.length-1]; }
function dieAt(e){ var p=PH(e.die.ph); return p.start+e.die.f*(p.end-p.start); }
function fireAt(u){ var p=PH(u.fire.ph); return p.start+u.fire.f*(p.end-p.start); }
var NS='http://www.w3.org/2000/svg';
function el(tag,attrs,parent){ var e=document.createElementNS(NS,tag); for(var k in attrs){ e.setAttribute(k,attrs[k]); } (parent||stage).appendChild(e); return e; }
function txt(x,y,s,attrs,parent){ var a={x:x,y:y}; for(var k in attrs){ a[k]=attrs[k]; } var e=el('text',a,parent); e.textContent=s; return e; }
function unitById(id){ for(var i=0;i<S.units.length;i++){ if(S.units[i].id===id) return S.units[i]; } return null; }
function enemyById(id){ for(var i=0;i<S.enemies.length;i++){ if(S.enemies[i].id===id) return S.enemies[i]; } return null; }

// ---- terræn ----
S.terrain.forEach(function(it){
  if(it.type==='bakke'){ el('ellipse',{cx:it.x+it.w/2,cy:it.y+it.h/2,rx:it.w/2,ry:it.h/2,fill:'#c2d1b0',stroke:'#8aa37e','stroke-width':2}); }
  if(it.type==='aabent'){ el('rect',{x:it.x,y:it.y,width:it.w,height:it.h,fill:'#f2e8c9',stroke:'#d8c99a','stroke-width':1.5,rx:6}); }
  if(it.type==='bygning'){ el('rect',{x:it.x,y:it.y,width:it.w,height:it.h,fill:'#94a3b8',stroke:'#475569','stroke-width':2,rx:2}); }
  if(it.type==='hegn'){ var x2=it.vertical?it.x:it.x+it.len, y2=it.vertical?it.y+it.len:it.y; el('line',{x1:it.x,y1:it.y,x2:x2,y2:y2,stroke:'#78716c','stroke-width':3}); var n=Math.floor(it.len/25); for(var i=0;i<=n;i++){ var px=it.x+(x2-it.x)*(i/n), py=it.y+(y2-it.y)*(i/n); el('line',{x1:px-4,y1:py-4,x2:px+4,y2:py+4,stroke:'#78716c','stroke-width':2}); el('line',{x1:px-4,y1:py+4,x2:px+4,y2:py-4,stroke:'#78716c','stroke-width':2}); } }
  if(it.type==='levendeHegn'){ var x2=it.vertical?it.x:it.x+it.len, y2=it.vertical?it.y+it.len:it.y; var n=Math.floor(it.len/22); for(var i=0;i<=n;i++){ var px=it.x+(x2-it.x)*(i/n), py=it.y+(y2-it.y)*(i/n); el('circle',{cx:px,cy:py,r:11,fill:'#5f8f5a'}); el('circle',{cx:px-3,cy:py-3,r:5,fill:'#74a86e'}); } }
  if(it.type==='maal'){ el('ellipse',{cx:it.x+it.w/2,cy:it.y+it.h/2,rx:it.w/2,ry:it.h/2,fill:'none',stroke:'#dc2626','stroke-width':2,'stroke-dasharray':'8 6'}); }
  if(it.label){ txt(it.x+(it.w?it.w/2:(it.vertical?0:it.len/2)), it.y-8, it.label, {'font-size':12,'font-weight':700,fill:'#334155','text-anchor':'middle','letter-spacing':1}); }
});

// ---- ildlinjer (under enhederne) ----
var fireLines = [];
S.units.forEach(function(u){ if(u.fire&&u.fire.on&&u.fire.target){ var l=el('line',{stroke:'#f59e0b','stroke-width':2,'stroke-dasharray':'7 5',opacity:0}); fireLines.push({u:u,l:l}); } });

// ---- fjenden ----
var enemyEls = [];
S.enemies.forEach(function(e){
  var g=el('g',{});
  if(e.kind==='gruppe'){ var inner=el('g',{transform:'rotate(45 '+e.x+' '+e.y+')'},g);
    el('rect',{x:e.x-12.5,y:e.y-12.5,width:25,height:25,fill:'#fecaca',stroke:'#b91c1c','stroke-width':2},inner);
    el('line',{x1:e.x-8,y1:e.y-8,x2:e.x+8,y2:e.y+8,stroke:'#b91c1c','stroke-width':2.5},inner);
    el('line',{x1:e.x+8,y1:e.y-8,x2:e.x-8,y2:e.y+8,stroke:'#b91c1c','stroke-width':2.5},inner);
    txt(e.x,e.y-20,'Ø',{'font-size':14,'font-weight':700,fill:'#b91c1c','text-anchor':'middle'},g);
  } else {
    el('circle',{cx:e.x,cy:e.y-11,r:4.5,fill:'#b91c1c'},g);
    el('rect',{x:e.x-5,y:e.y-7,width:10,height:13,rx:3,fill:'#b91c1c'},g);
  }
  enemyEls.push({e:e,g:g});
});

// ---- egne enheder ----
var unitEls = [];
S.units.forEach(function(u){
  var g=el('g',{});
  var body=el('g',{},g);
  el('rect',{x:0,y:0,width:0,height:0},body); // pladsholder
  unitEls.push({u:u,g:g,body:body});
});

// ---- beskeder (bobler) ----
var msgEls = [];
S.messages.forEach(function(m){
  var g=el('g',{opacity:0});
  var r=el('rect',{height:24,rx:10,fill:'#ffffff',stroke:'#94a3b8','stroke-width':1.5},g);
  var tEl=txt(0,0,m.text,{'font-size':12.5,'font-weight':600,fill:'#1e293b','text-anchor':'middle'},g);
  msgEls.push({m:m,g:g,r:r,t:tEl});
});

// ---- kontrolelementer ----
var playBtn=document.getElementById('playBtn'), phaseFill=document.getElementById('phaseFill'),
    timeLabel=document.getElementById('timeLabel'), phaseBar=document.getElementById('phaseBar'),
    phaseBtns=document.getElementById('phaseBtns'), narTitle=document.getElementById('narTitle'),
    narList=document.getElementById('narList');
var SPEEDS=[1,1.5,2,0.5], speedIx=0;
document.getElementById('speedBtn').onclick=function(){ speedIx=(speedIx+1)%SPEEDS.length; this.textContent='Hastighed: '+SPEEDS[speedIx]+'x'; };
TIMES.forEach(function(p,i){
  var b=document.createElement('button'); b.textContent='Trin '+(i+1);
  b.onclick=function(){ t=p.start; playing=true; };
  phaseBtns.appendChild(b);
  p.btn=b;
});
phaseBar.onclick=function(ev){ var r=phaseBar.getBoundingClientRect(); t=clamp((ev.clientX-r.left)/r.width,0,1)*TOTAL; };
playBtn.onclick=function(){ if(t>=TOTAL) t=0; playing=!playing; };

var t=0, playing=true, last=performance.now(), curPhase=-1;
function render(){
  // enheder
  unitEls.forEach(function(ue){
    var p=uPos(ue.u,t), g=ue.g.firstChild?null:null;
    while(ue.g.firstChild) ue.g.removeChild(ue.g.firstChild);
    var b=document.createElementNS(NS,'g'); ue.g.appendChild(b);
    if(ue.u.kind==='hq'){ el('line',{x1:p.x+18,y1:p.y-11,x2:p.x+18,y2:p.y-30,stroke:'#172554','stroke-width':2},b); el('rect',{x:p.x+18,y:p.y-30,width:12,height:8,fill:'#1e40af'},b); }
    el('rect',{x:p.x-18,y:p.y-11,width:36,height:22,rx:3,fill:'#1e40af',stroke:'#172554','stroke-width':1.5},b);
    if(ue.u.kind!=='hq') el('circle',{cx:p.x,cy:p.y-19,r:4,fill:'#1d4ed8'},b);
    txt(p.x,p.y+4,ue.u.name,{'font-size':13,'font-weight':700,fill:'#ffffff','text-anchor':'middle'},b);
  });
  // fjenden
  enemyEls.forEach(function(ee){ ee.g.setAttribute('opacity', t<dieAt(ee.e)?1:0.25); });
  // ild
  fireLines.forEach(function(fl){
    var u=fl.u, e=enemyById(u.fire.target);
    if(e && t>=fireAt(u) && t<dieAt(e)){
      var p=uPos(u,t);
      fl.l.setAttribute('x1',p.x); fl.l.setAttribute('y1',p.y);
      fl.l.setAttribute('x2',e.x); fl.l.setAttribute('y2',e.y);
      fl.l.setAttribute('stroke-dashoffset', -Math.floor(t*60)%24);
      fl.l.setAttribute('opacity',1);
    } else fl.l.setAttribute('opacity',0);
  });
  // beskeder
  msgEls.forEach(function(me){
    var u=unitById(me.m.unitId), start=PH(me.m.ph).start+me.m.off;
    if(u && t>=start && t<start+me.m.dur){
      var p=uPos(u,t), w=me.m.text.length*6.2+18;
      me.g.setAttribute('opacity',1);
      me.r.setAttribute('x',p.x-w/2); me.r.setAttribute('y',p.y-56); me.r.setAttribute('width',w);
      me.t.setAttribute('x',p.x); me.t.setAttribute('y',p.y-40);
    } else me.g.setAttribute('opacity',0);
  });
  // faser + fortælling
  var pi=0; for(var i=0;i<TIMES.length;i++){ if(t>=TIMES[i].start) pi=i; }
  if(pi!==curPhase){ curPhase=pi;
    TIMES.forEach(function(p,i){ p.btn.className = i===pi?'active':(i<pi?'done':''); });
    narTitle.textContent=TIMES[pi].title;
    narList.innerHTML='';
    (TIMES[pi].points||[]).forEach(function(pt){ var li=document.createElement('li'); li.textContent=pt; narList.appendChild(li); });
  }
  phaseFill.setAttribute('width',(t/TOTAL*100)+'%');
  timeLabel.textContent=Math.floor(t)+':'+('0'+Math.floor((t%1)*10)).slice(-1);
}
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function loop(now){
  var dt=(now-last)/1000; last=now;
  if(playing){ t+=dt*SPEEDS[speedIx]; if(t>=TOTAL){ t=TOTAL; playing=false; } }
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
`;

function buildHtml(sc) {
  const json = JSON.stringify(sc);
  const player = PLAYER_JS.replace("S_DATA", json);
  return `<!doctype html>
<html lang="da">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${sc.title}</title>
<style>
  :root { font-family: Inter, system-ui, sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0f172a; color: #e2e8f0; display: flex; flex-direction: column; align-items: center; min-height: 100vh; }
  header { width: 100%; max-width: 1060px; padding: 18px 20px 6px; }
  header h1 { margin: 0; font-size: 20px; letter-spacing: .5px; }
  .stage-wrap { width: 100%; max-width: 1060px; padding: 10px 20px; }
  svg#stage { width: 100%; height: auto; display: block; background: #dfe6d8; border-radius: 10px; box-shadow: 0 4px 24px rgba(0,0,0,.4); }
  .controls { width: 100%; max-width: 1060px; padding: 8px 20px 0; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  button { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; border-radius: 8px; padding: 9px 16px; font-size: 14px; cursor: pointer; }
  button:hover { background: #334155; }
  button.primary { background: #2563eb; border-color: #2563eb; }
  #phaseBar { flex: 1; min-width: 220px; height: 8px; background: #1e293b; border-radius: 4px; cursor: pointer; position: relative; }
  #phaseFill { height: 100%; width: 0%; background: #2563eb; border-radius: 4px; }
  #timeLabel { font-size: 12px; color: #94a3b8; min-width: 44px; text-align: right; }
  .phases { width: 100%; max-width: 1060px; padding: 6px 20px; display: flex; gap: 8px; flex-wrap: wrap; }
  .phases button { font-size: 13px; padding: 7px 12px; }
  .phases button.active { background: #2563eb; border-color: #2563eb; }
  .phases button.done { border-color: #16a34a; color: #86efac; }
  .narration { width: 100%; max-width: 1060px; padding: 8px 20px 24px; }
  .narration .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px 20px; }
  .narration h2 { margin: 0 0 8px; font-size: 16px; color: #93c5fd; }
  .narration ul { margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.6; color: #cbd5e1; }
  .narration li { margin-bottom: 4px; }
</style>
</head>
<body>
<header><h1>${sc.title}</h1></header>
<div class="stage-wrap"><svg id="stage" viewBox="0 0 1000 620"></svg></div>
<div class="controls">
  <button id="playBtn" class="primary">&#9654; Pause</button>
  <button id="speedBtn">Hastighed: 1x</button>
  <div id="phaseBar"><div id="phaseFill"></div></div>
  <div id="timeLabel">0:0</div>
</div>
<div class="phases" id="phaseBtns"></div>
<div class="narration"><div class="card"><h2 id="narTitle"></h2><ul id="narList"></ul></div></div>
<script>
${player}
</script>
</body>
</html>`;
}

// =====================================================================
//  SMÅ UI-KOMPONENTER
// =====================================================================

function Num({ label, value, onChange, step = 1, min = -2000, max = 2000 }) {
  return (
    <label className="block text-xs text-slate-400">
      {label}
      <input type="number" value={value} step={step} min={min} max={max}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100" />
    </label>
  );
}

function Txt({ label, value, onChange }) {
  return (
    <label className="block text-xs text-slate-400">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100" />
    </label>
  );
}

function PhaseSelect({ label, value, phases, onChange }) {
  return (
    <label className="block text-xs text-slate-400">
      {label}
      <select value={value} onChange={(e) => onChange(parseInt(e.target.value))}
        className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100">
        {phases.map((p) => <option key={p.id} value={p.id}>Trin {p.id}: {p.title}</option>)}
      </select>
    </label>
  );
}

// =====================================================================
//  KORT-RENDERING
// =====================================================================

function LabelText({ it }) {
  const cx = it.x + (it.w ? it.w / 2 : (it.vertical ? 0 : it.len / 2));
  return <text x={cx} y={it.y - 8} fontSize="12" fontWeight="700" fill="#334155" textAnchor="middle" letterSpacing="1">{it.label}</text>;
}

function TerrainNode({ it, sel, onDown }) {
  const s = sel ? { stroke: "#f59e0b", strokeWidth: 3 } : null;
  return (
    <g onPointerDown={(e) => onDown(e, "terrain", it.id)} style={{ cursor: "grab" }}>
      {it.type === "bakke" && <ellipse cx={it.x + it.w / 2} cy={it.y + it.h / 2} rx={it.w / 2} ry={it.h / 2} fill="#c2d1b0" stroke={s ? "#f59e0b" : "#8aa37e"} strokeWidth={s ? 3 : 2} />}
      {it.type === "aabent" && <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={6} fill="#f2e8c9" stroke={s ? "#f59e0b" : "#d8c99a"} strokeWidth={s ? 3 : 1.5} />}
      {it.type === "bygning" && <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={2} fill="#94a3b8" stroke={s ? "#f59e0b" : "#475569"} strokeWidth={s ? 3 : 2} />}
      {it.type === "hegn" && (() => {
        const x2 = it.vertical ? it.x : it.x + it.len, y2 = it.vertical ? it.y + it.len : it.y;
        const n = Math.floor(it.len / 25);
        return (
          <g>
            <line x1={it.x} y1={it.y} x2={x2} y2={y2} stroke={s ? "#f59e0b" : "#78716c"} strokeWidth={s ? 5 : 3} />
            {Array.from({ length: n + 1 }, (_, i) => {
              const px = it.x + (x2 - it.x) * (i / n), py = it.y + (y2 - it.y) * (i / n);
              return <g key={i}>
                <line x1={px - 4} y1={py - 4} x2={px + 4} y2={py + 4} stroke={s ? "#f59e0b" : "#78716c"} strokeWidth="2" />
                <line x1={px - 4} y1={py + 4} x2={px + 4} y2={py - 4} stroke={s ? "#f59e0b" : "#78716c"} strokeWidth="2" />
              </g>;
            })}
          </g>
        );
      })()}
      {it.type === "levendeHegn" && (() => {
        const x2 = it.vertical ? it.x : it.x + it.len, y2 = it.vertical ? it.y + it.len : it.y;
        const n = Math.floor(it.len / 22);
        return (
          <g>
            {Array.from({ length: n + 1 }, (_, i) => {
              const px = it.x + (x2 - it.x) * (i / n), py = it.y + (y2 - it.y) * (i / n);
              return <g key={i}>
                <circle cx={px} cy={py} r={11} fill={s ? "#f59e0b" : "#5f8f5a"} />
                <circle cx={px - 3} cy={py - 3} r={5} fill="#74a86e" />
              </g>;
            })}
          </g>
        );
      })()}
      {it.type === "maal" && <ellipse cx={it.x + it.w / 2} cy={it.y + it.h / 2} rx={it.w / 2} ry={it.h / 2} fill="none" stroke={s ? "#f59e0b" : "#dc2626"} strokeWidth={s ? 3 : 2} strokeDasharray="8 6" />}
      {it.label && <LabelText it={it} />}
    </g>
  );
}

function UnitNode({ u, p, sel, onDown }) {
  return (
    <g onPointerDown={(e) => onDown(e, "unit", u.id)} style={{ cursor: "grab" }}>
      {u.kind === "hq" && <line x1={p.x + 18} y1={p.y - 11} x2={p.x + 18} y2={p.y - 30} stroke="#172554" strokeWidth="2" />}
      {u.kind === "hq" && <rect x={p.x + 18} y={p.y - 30} width="12" height="8" fill="#1e40af" />}
      <rect x={p.x - 18} y={p.y - 11} width="36" height="22" rx="3" fill="#1e40af" stroke={sel ? "#f59e0b" : "#172554"} strokeWidth={sel ? 3 : 1.5} />
      {u.kind !== "hq" && <circle cx={p.x} cy={p.y - 19} r="4" fill="#1d4ed8" />}
      <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="13" fontWeight="700" fill="#ffffff">{u.name}</text>
    </g>
  );
}

function EnemyNode({ e, alive, sel, onDown }) {
  return (
    <g onPointerDown={(e2) => onDown(e2, "enemy", e.id)} style={{ cursor: "grab" }} opacity={alive ? 1 : 0.25}>
      {e.kind === "gruppe" ? (
        <g>
          <g transform={`rotate(45 ${e.x} ${e.y})`}>
            <rect x={e.x - 12.5} y={e.y - 12.5} width="25" height="25" fill="#fecaca" stroke={sel ? "#f59e0b" : "#b91c1c"} strokeWidth={sel ? 3 : 2} />
            <line x1={e.x - 8} y1={e.y - 8} x2={e.x + 8} y2={e.y + 8} stroke="#b91c1c" strokeWidth="2.5" />
            <line x1={e.x + 8} y1={e.y - 8} x2={e.x - 8} y2={e.y + 8} stroke="#b91c1c" strokeWidth="2.5" />
          </g>
          <text x={e.x} y={e.y - 20} fontSize="14" fontWeight="700" fill="#b91c1c" textAnchor="middle">Ø</text>
        </g>
      ) : (
        <g>
          <circle cx={e.x} cy={e.y - 11} r="4.5" fill={sel ? "#f59e0b" : "#b91c1c"} />
          <rect x={e.x - 5} y={e.y - 7} width="10" height="13" rx="3" fill={sel ? "#f59e0b" : "#b91c1c"} />
        </g>
      )}
    </g>
  );
}

function Bubble({ x, y, text }) {
  const w = text.length * 6.2 + 18;
  return (
    <g pointerEvents="none">
      <rect x={x - w / 2} y={y - 56} width={w} height="24" rx="10" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.5" />
      <text x={x} y={y - 40} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#1e293b">{text}</text>
    </g>
  );
}

function Board({ sc, times, t, sel, setSel, recordWaypoint, moveItem, svgRef }) {
  const dragRef = useRef(null);

  function svgPoint(e) {
    const r = svgRef.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) * 1000 / r.width, y: (e.clientY - r.top) * 620 / r.height };
  }

  function down(e, kind, id) {
    e.stopPropagation();
    setSel({ kind, id });
    dragRef.current = { kind, id };
    try { svgRef.current.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function move(e) {
    const d = dragRef.current;
    if (!d) return;
    const p = svgPoint(e);
    if (d.kind === "unit") recordWaypoint(d.id, p.x, p.y);
    else moveItem(d.kind, d.id, p.x, p.y);
  }

  function up() { dragRef.current = null; }

  const curPhase = times.filter((p) => t >= p.start).length - 1;

  return (
    <svg ref={svgRef} viewBox="0 0 1000 620" className="block w-full rounded-xl bg-[#dfe6d8] shadow-lg"
      onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
      {sc.terrain.map((it) => <TerrainNode key={it.id} it={it} sel={sel && sel.kind === "terrain" && sel.id === it.id} onDown={down} />)}
      {sc.units.map((u) => {
        if (!u.fire.on || !u.fire.target) return null;
        const e = sc.enemies.find((x) => x.id === u.fire.target);
        if (!e) return null;
        const fs = fireAt(times, u), da = dieAt(times, e);
        if (t < fs || t >= da) return null;
        const p = uPos(u, times, t);
        return <line key={u.id} x1={p.x} y1={p.y} x2={e.x} y2={e.y} stroke="#f59e0b" strokeWidth="2" strokeDasharray="7 5" strokeDashoffset={-Math.floor(t * 60) % 24} pointerEvents="none" />;
      })}
      {sc.enemies.map((e) => <EnemyNode key={e.id} e={e} alive={t < dieAt(times, e)} sel={sel && sel.kind === "enemy" && sel.id === e.id} onDown={down} />)}
      {sc.units.map((u) => {
        const p = uPos(u, times, t);
        return <UnitNode key={u.id} u={u} p={p} sel={sel && sel.kind === "unit" && sel.id === u.id} onDown={down} />;
      })}
      {sc.messages.map((m) => {
        const u = sc.units.find((x) => x.id === m.unitId);
        if (!u) return null;
        const start = phBy(times, m.ph).start + m.off;
        if (t < start || t >= start + m.dur) return null;
        const p = uPos(u, times, t);
        return <Bubble key={m.id} x={p.x} y={p.y} text={m.text} />;
      })}
      <text x="16" y="600" fontSize="11" fill="#64748b" pointerEvents="none">Trin {curPhase + 1} af {times.length} – træk enheder for at optage positioner ved den viste tid</text>
    </svg>
  );
}

// =====================================================================
//  HOVEDKOMPONENT
// =====================================================================

export default function App() {
  const [sc, setSc] = useState(DEFAULT_SCENARIO);
  const times = useMemo(() => withTimes(sc.phases), [sc.phases]);
  const total = times[times.length - 1].end;
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [sel, setSel] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const svgRef = useRef(null);
  const fileRef = useRef(null);

  // Afspilningsløkke
  useEffect(() => {
    if (!playing) return;
    let raf, last = performance.now();
    const step = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setT((prev) => {
        const nt = prev + dt * speed;
        if (nt >= total) { setPlaying(false); return total; }
        return nt;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, total]);

  useEffect(() => { if (t > total) setT(total); }, [total, t]);

  const curPhase = times.filter((p) => t >= p.start).length - 1;

  // ---------- opdateringshjælpere ----------
  const upd = (fn) => setSc((s) => fn(s));
  const updateUnit = (id, patch) => upd((s) => ({ ...s, units: s.units.map((u) => u.id === id ? { ...u, ...patch } : u) }));
  const updateEnemy = (id, patch) => upd((s) => ({ ...s, enemies: s.enemies.map((e) => e.id === id ? { ...e, ...patch } : e) }));
  const updateTerrain = (id, patch) => upd((s) => ({ ...s, terrain: s.terrain.map((x) => x.id === id ? { ...x, ...patch } : x) }));
  const updateMsg = (id, patch) => upd((s) => ({ ...s, messages: s.messages.map((m) => m.id === id ? { ...m, ...patch } : m) }));

  function moveItem(kind, id, x, y) {
    if (kind === "enemy") updateEnemy(id, { x: Math.round(x), y: Math.round(y) });
    else if (kind === "terrain") updateTerrain(id, { x: Math.round(x), y: Math.round(y) });
  }

  // Optag vejpunkt for enheden ved den aktuelle tid
  function recordWaypoint(unitId, x, y) {
    x = Math.round(x); y = Math.round(y);
    const ph = times[curPhase];
    const f = Math.round(clamp((t - ph.start) / ph.dur, 0, 1) * 1000) / 1000;
    upd((s) => ({
      ...s,
      units: s.units.map((u) => {
        if (u.id !== unitId) return u;
        const existing = u.path.find((w) => w.ph === ph.id && Math.abs(w.f - f) < 0.021);
        let path;
        if (existing) path = u.path.map((w) => w === existing ? { ...w, x, y } : w);
        else path = [...u.path, { ph: ph.id, f, x, y }];
        return { ...u, path };
      })
    }));
  }

  function remapPhases(base, map) {
    return {
      ...base,
      units: base.units.map((u) => ({ ...u, path: u.path.map((w) => ({ ...w, ph: map[w.ph] || 1 })), fire: { ...u.fire, ph: map[u.fire.ph] || 1 } })),
      enemies: base.enemies.map((e) => ({ ...e, die: { ...e.die, ph: map[e.die.ph] || 1 } })),
      messages: base.messages.map((m) => ({ ...m, ph: map[m.ph] || 1 }))
    };
  }

  function addPhase() {
    upd((s) => ({ ...s, phases: [...s.phases, { id: s.phases.length + 1, title: "Nyt trin", dur: 8, points: ["Beskriv hvad der sker i dette trin."] }] }));
  }

  function delPhase(idx) {
    if (sc.phases.length <= 1) return;
    upd((s) => {
      const map = {};
      s.phases.forEach((p, i) => { map[p.id] = i < idx ? p.id : (i === idx ? Math.max(1, p.id - 1) : p.id - 1); });
      const phases = s.phases.filter((_, i) => i !== idx).map((p, i) => ({ ...p, id: i + 1 }));
      return remapPhases({ ...s, phases }, map);
    });
  }

  function movePhase(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= sc.phases.length) return;
    upd((s) => {
      const arr = [...s.phases];
      const a = arr[idx], b = arr[j];
      arr[idx] = b; arr[j] = a;
      const map = { [a.id]: b.id, [b.id]: a.id };
      const phases = arr.map((p, i) => ({ ...p, id: i + 1 }));
      return remapPhases({ ...s, phases }, map);
    });
  }

  // ---------- nye elementer ----------
  function addUnit(kind) {
    const u = { id: "u" + uuid().slice(0, 6), name: String(sc.units.filter((x) => x.kind !== "hq").length + 1), kind, path: [{ ph: 1, f: 0, x: 480, y: 300 }], fire: { on: false, ph: times.length, f: 0, target: null } };
    upd((s) => ({ ...s, units: [...s.units, u] }));
    setSel({ kind: "unit", id: u.id });
  }
  function addEnemy(kind) {
    const e = { id: (kind === "gruppe" ? "g" : "e") + uuid().slice(0, 6), kind, x: 700, y: 200, die: { ph: times.length, f: 0.1 } };
    upd((s) => ({ ...s, enemies: [...s.enemies, e] }));
    setSel({ kind: "enemy", id: e.id });
  }
  function addTerrain(type) {
    const it = { id: "t" + uuid().slice(0, 6), type, label: type === "label" ? "TEKST" : "", x: 450, y: 150, w: 140, h: 80, len: 150, vertical: false };
    upd((s) => ({ ...s, terrain: [...s.terrain, it] }));
    setSel({ kind: "terrain", id: it.id });
  }
  function addMsg() {
    const m = { id: "m" + uuid().slice(0, 6), ph: curPhase + 1, off: 0, unitId: sc.units[0] ? sc.units[0].id : "", text: "Ny besked", dur: 3 };
    upd((s) => ({ ...s, messages: [...s.messages, m] }));
    setSel({ kind: "msg", id: m.id });
  }

  function delSelected() {
    if (!sel) return;
    upd((s) => {
      if (sel.kind === "unit") return { ...s, units: s.units.filter((u) => u.id !== sel.id) };
      if (sel.kind === "enemy") return { ...s, enemies: s.enemies.filter((e) => e.id !== sel.id) };
      if (sel.kind === "terrain") return { ...s, terrain: s.terrain.filter((x) => x.id !== sel.id) };
      if (sel.kind === "msg") return { ...s, messages: s.messages.filter((m) => m.id !== sel.id) };
      return s;
    });
    setSel(null);
  }

  // ---------- gem / hent / eksport ----------
  function downloadJson() {
    const blob = new Blob([JSON.stringify(sc, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "taktisk-scenario.json";
    a.click();
  }
  function loadJson(file) {
    const r = new FileReader();
    r.onload = () => { try { setSc(JSON.parse(r.result)); setSel(null); setT(0); } catch (e) { alert("Kunne ikke læse filen: " + e.message); } };
    r.readAsText(file);
  }
  function downloadHtml() {
    const blob = new Blob([buildHtml(sc)], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (sc.title || "taktisk-animation").toLowerCase().replace(/[^a-z0-9æøå]+/gi, "-") + ".html";
    a.click();
  }
  function copyHtml() {
    const ta = document.getElementById("exportArea");
    ta.select();
    try { navigator.clipboard.writeText(ta.value); } catch (e) { document.execCommand("copy"); }
  }

  // ---------- valgt element ----------
  const selUnit = sel && sel.kind === "unit" ? sc.units.find((u) => u.id === sel.id) : null;
  const selEnemy = sel && sel.kind === "enemy" ? sc.enemies.find((e) => e.id === sel.id) : null;
  const selTerrain = sel && sel.kind === "terrain" ? sc.terrain.find((x) => x.id === sel.id) : null;
  const selMsg = sel && sel.kind === "msg" ? sc.messages.find((m) => m.id === sel.id) : null;

  const addBtn = "rounded border border-slate-600 bg-slate-700 px-2 py-1 text-xs text-slate-100 hover:bg-slate-600";
  const toolBtn = "rounded border border-amber-500/60 bg-amber-500/10 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/20";

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100">
      {/* Overskrift */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-700 px-4 py-3">
        <span className="text-lg font-bold">Taktisk animationsværktøj</span>
        <input value={sc.title} onChange={(e) => upd((s) => ({ ...s, title: e.target.value }))}
          className="w-72 rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm" />
        <div className="ml-auto flex gap-2">
          <button className={addBtn} onClick={() => fileRef.current.click()}>Hent scenario (.json)</button>
          <button className={addBtn} onClick={downloadJson}>Gem scenario</button>
          <button className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500" onClick={() => setExportOpen(true)}>Eksportér hjemmeside</button>
        </div>
        <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={(e) => e.target.files[0] && loadJson(e.target.files[0])} />
      </div>

      <div className="flex flex-wrap">
        {/* Venstre: værktøjer + inspektør */}
        <div className="w-full max-w-xs shrink-0 space-y-3 border-r border-slate-700 p-3">
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-400">Tilføj egne enheder</div>
            <div className="flex flex-wrap gap-1.5">
              <button className={toolBtn} onClick={() => addUnit("grp")}>+ GRP</button>
              <button className={toolBtn} onClick={() => addUnit("hq")}>+ DF / stab</button>
            </div>
            <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-400">Tilføj fjenden</div>
            <div className="flex flex-wrap gap-1.5">
              <button className={toolBtn} onClick={() => addEnemy("soldat")}>+ Fjendtlig soldat</button>
              <button className={toolBtn} onClick={() => addEnemy("gruppe")}>+ Fjendtlig gruppe (Ø)</button>
            </div>
            <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-400">Tilføj terræn</div>
            <div className="flex flex-wrap gap-1.5">
              <button className={toolBtn} onClick={() => addTerrain("bakke")}>+ Bakke</button>
              <button className={toolBtn} onClick={() => addTerrain("bygning")}>+ Bygning</button>
              <button className={toolBtn} onClick={() => addTerrain("aabent")}>+ Åbent terræn</button>
              <button className={toolBtn} onClick={() => addTerrain("hegn")}>+ Hegn</button>
              <button className={toolBtn} onClick={() => addTerrain("levendeHegn")}>+ Levende hegn</button>
              <button className={toolBtn} onClick={() => addTerrain("maal")}>+ Målområde</button>
              <button className={toolBtn} onClick={() => addTerrain("label")}>+ Label</button>
            </div>
            <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-400">Kommunikation</div>
            <div className="flex flex-wrap gap-1.5">
              <button className={toolBtn} onClick={addMsg}>+ Radiobesked</button>
            </div>
          </div>

          {/* Inspektør */}
          <div className="rounded-lg border border-slate-700 bg-slate-800/60 p-3 text-sm">
            {!sel && <div className="text-slate-400">Klik på et element på kortet eller i listerne for at redigere det. Træk enheder, mens videoen står på et tidspunkt, for at optage deres position dér.</div>}

            {selUnit && (
              <div className="space-y-2">
                <div className="font-bold text-amber-300">Egen enhed: {selUnit.name}</div>
                <Txt label="Navn / betegnelse" value={selUnit.name} onChange={(v) => updateUnit(selUnit.id, { name: v })} />
                <label className="block text-xs text-slate-400">Type
                  <select value={selUnit.kind} onChange={(e) => updateUnit(selUnit.id, { kind: e.target.value })}
                    className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100">
                    <option value="grp">Gruppe (GRP)</option>
                    <option value="hq">Delingsfører / stab</option>
                  </select>
                </label>
                <div className="rounded border border-slate-600 p-2">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input type="checkbox" checked={selUnit.fire.on} onChange={(e) => updateUnit(selUnit.id, { fire: { ...selUnit.fire, on: e.target.checked } })} />
                    Enheden afgiver ild
                  </label>
                  {selUnit.fire.on && (
                    <div className="mt-2 space-y-2">
                      <PhaseSelect label="Ildåbning: trin" value={selUnit.fire.ph} phases={sc.phases} onChange={(v) => updateUnit(selUnit.id, { fire: { ...selUnit.fire, ph: v } })} />
                      <Num label="Andel inde i trinnet (0-1)" step={0.05} min={0} max={1} value={selUnit.fire.f} onChange={(v) => updateUnit(selUnit.id, { fire: { ...selUnit.fire, f: v } })} />
                      <label className="block text-xs text-slate-400">Ildretning: mål
                        <select value={selUnit.fire.target || ""} onChange={(e) => updateUnit(selUnit.id, { fire: { ...selUnit.fire, target: e.target.value || null } })}
                          className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100">
                          <option value="">(vælg mål)</option>
                          {sc.enemies.map((e) => <option key={e.id} value={e.id}>{e.kind === "gruppe" ? "Fjendtlig gruppe" : "Soldat"} ({e.x}, {e.y})</option>)}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
                <div className="rounded border border-slate-600 p-2">
                  <div className="mb-1 text-xs font-bold text-slate-300">Bevægevej (vejpunkter)</div>
                  {selUnit.path.map((w, i) => (
                    <div key={i} className="mb-1 flex items-end gap-1">
                      <select value={w.ph} onChange={(e) => updateUnit(selUnit.id, { path: selUnit.path.map((x, j) => j === i ? { ...x, ph: parseInt(e.target.value) } : x) })}
                        className="w-16 rounded border border-slate-600 bg-slate-800 px-1 py-1 text-xs text-slate-100">
                        {sc.phases.map((p) => <option key={p.id} value={p.id}>Trin {p.id}</option>)}
                      </select>
                      <input type="number" step={0.05} min={0} max={1} value={w.f}
                        onChange={(e) => updateUnit(selUnit.id, { path: selUnit.path.map((x, j) => j === i ? { ...x, f: parseFloat(e.target.value) || 0 } : x) })}
                        className="w-14 rounded border border-slate-600 bg-slate-800 px-1 py-1 text-xs text-slate-100" title="Andel af trinnet (0-1)" />
                      <input type="number" value={w.x} onChange={(e) => updateUnit(selUnit.id, { path: selUnit.path.map((x, j) => j === i ? { ...x, x: parseFloat(e.target.value) || 0 } : x) })}
                        className="w-16 rounded border border-slate-600 bg-slate-800 px-1 py-1 text-xs text-slate-100" title="x" />
                      <input type="number" value={w.y} onChange={(e) => updateUnit(selUnit.id, { path: selUnit.path.map((x, j) => j === i ? { ...x, y: parseFloat(e.target.value) || 0 } : x) })}
                        className="w-16 rounded border border-slate-600 bg-slate-800 px-1 py-1 text-xs text-slate-100" title="y" />
                      <button className={addBtn} onClick={() => updateUnit(selUnit.id, { path: selUnit.path.filter((_, j) => j !== i) })}>×</button>
                    </div>
                  ))}
                  <div className="mt-1 text-[11px] text-slate-500">Trin = fase, andel = hvor langt inde i fasen (0-1). Træk enheden på kortet for at tilføje/rette.</div>
                </div>
                <button className="w-full rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-600" onClick={delSelected}>Slet enhed</button>
              </div>
            )}

            {selEnemy && (
              <div className="space-y-2">
                <div className="font-bold text-red-300">Fjendtlig {selEnemy.kind === "gruppe" ? "gruppe" : "soldat"}</div>
                <Num label="x" value={selEnemy.x} onChange={(v) => updateEnemy(selEnemy.id, { x: v })} />
                <Num label="y" value={selEnemy.y} onChange={(v) => updateEnemy(selEnemy.id, { y: v })} />
                <PhaseSelect label="Slås ned i trin" value={selEnemy.die.ph} phases={sc.phases} onChange={(v) => updateEnemy(selEnemy.id, { die: { ...selEnemy.die, ph: v } })} />
                <Num label="Andel inde i trinnet (0-1)" step={0.01} min={0} max={1} value={selEnemy.die.f} onChange={(v) => updateEnemy(selEnemy.id, { die: { ...selEnemy.die, f: v } })} />
                <button className="w-full rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-600" onClick={delSelected}>Slet</button>
              </div>
            )}

            {selTerrain && (
              <div className="space-y-2">
                <div className="font-bold text-emerald-300">Terræn: {selTerrain.type}</div>
                <Txt label="Label (tom = ingen)" value={selTerrain.label} onChange={(v) => updateTerrain(selTerrain.id, { label: v })} />
                <Num label="x" value={selTerrain.x} onChange={(v) => updateTerrain(selTerrain.id, { x: v })} />
                <Num label="y" value={selTerrain.y} onChange={(v) => updateTerrain(selTerrain.id, { y: v })} />
                {["bakke", "bygning", "aabent", "maal"].includes(selTerrain.type) && (
                  <div className="flex gap-2">
                    <Num label="Bredde" value={selTerrain.w} onChange={(v) => updateTerrain(selTerrain.id, { w: v })} />
                    <Num label="Højde" value={selTerrain.h} onChange={(v) => updateTerrain(selTerrain.id, { h: v })} />
                  </div>
                )}
                {["hegn", "levendeHegn"].includes(selTerrain.type) && (
                  <div className="space-y-2">
                    <Num label="Længde" value={selTerrain.len} onChange={(v) => updateTerrain(selTerrain.id, { len: v })} />
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={selTerrain.vertical} onChange={(e) => updateTerrain(selTerrain.id, { vertical: e.target.checked })} />
                      Lodret (ellers vandret)
                    </label>
                  </div>
                )}
                <button className="w-full rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-600" onClick={delSelected}>Slet</button>
              </div>
            )}

            {selMsg && (
              <div className="space-y-2">
                <div className="font-bold text-sky-300">Radiobesked / bobletekst</div>
                <label className="block text-xs text-slate-400">Fra enhed
                  <select value={selMsg.unitId} onChange={(e) => updateMsg(selMsg.id, { unitId: e.target.value })}
                    className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-100">
                    {sc.units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.kind === "hq" ? "DF" : "GRP"})</option>)}
                  </select>
                </label>
                <PhaseSelect label="Vis i trin" value={selMsg.ph} phases={sc.phases} onChange={(v) => updateMsg(selMsg.id, { ph: v })} />
                <Num label="Sekunder inde i trinnet" step={0.1} min={0} value={selMsg.off} onChange={(v) => updateMsg(selMsg.id, { off: v })} />
                <Num label="Varighed (sekunder)" step={0.5} min={0.5} value={selMsg.dur} onChange={(v) => updateMsg(selMsg.id, { dur: v })} />
                <Txt label="Tekst" value={selMsg.text} onChange={(v) => updateMsg(selMsg.id, { text: v })} />
                <button className="w-full rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-600" onClick={delSelected}>Slet besked</button>
              </div>
            )}
          </div>
        </div>

        {/* Midt: kort + afspilning + fortælling */}
        <div className="min-w-0 flex-1 p-3">
          <Board sc={sc} times={times} t={t} sel={sel} setSel={setSel} recordWaypoint={recordWaypoint} moveItem={moveItem} svgRef={svgRef} />

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className="rounded bg-blue-600 px-4 py-1.5 text-sm font-semibold hover:bg-blue-500" onClick={() => { if (t >= total) setT(0); setPlaying(!playing); }}>
              {playing ? "⏸ Pause" : "▶ Afspil"}
            </button>
            <button className={addBtn} onClick={() => setSpeed(speed === 1 ? 1.5 : speed === 1.5 ? 2 : speed === 2 ? 0.5 : 1)}>Hastighed: {speed}x</button>
            <input type="range" min={0} max={total} step={0.05} value={t} onChange={(e) => { setPlaying(false); setT(parseFloat(e.target.value)); }} className="min-w-40 flex-1 accent-blue-500" />
            <span className="text-xs text-slate-400">{t.toFixed(1)} s / {total.toFixed(0)} s</span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {times.map((p, i) => (
              <button key={p.id} onClick={() => { setT(p.start); }}
                className={"rounded border px-2.5 py-1 text-xs " + (i === curPhase ? "border-blue-500 bg-blue-600 text-white" : i < curPhase ? "border-green-600 text-green-300" : "border-slate-600 text-slate-300")}>
                Trin {i + 1}
              </button>
            ))}
          </div>

          <div className="mt-3 rounded-lg border border-slate-700 bg-slate-800/60 p-3">
            <div className="text-sm font-bold text-sky-300">{times[curPhase].title}</div>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-300">
              {(times[curPhase].points || []).map((pt, i) => <li key={i} className="mb-0.5">{pt}</li>)}
            </ul>
          </div>

          {/* Beskedsliste */}
          <div className="mt-3 rounded-lg border border-slate-700 bg-slate-800/60 p-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Radio / bobletekster</div>
            <div className="flex flex-wrap gap-1.5">
              {sc.messages.map((m) => (
                <button key={m.id} onClick={() => { setSel({ kind: "msg", id: m.id }); setT(phBy(times, m.ph).start + m.off); }}
                  className={"max-w-full truncate rounded border px-2 py-1 text-xs " + (sel && sel.kind === "msg" && sel.id === m.id ? "border-sky-400 bg-sky-600/30 text-sky-100" : "border-slate-600 text-slate-300")}>
                  Trin {m.ph} +{m.off}s: {m.text}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Højre: faser */}
        <div className="w-full max-w-xs shrink-0 space-y-2 border-l border-slate-700 p-3">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Faser (trin)</div>
          <div className="text-[11px] text-slate-500">Varigheder styrer alt: hver fase starter, hvor den forrige slutter, og alle bevægelser, ild og beskeder følger automatisk med.</div>
          {sc.phases.map((p, i) => (
            <div key={p.id} className="rounded-lg border border-slate-700 bg-slate-800/60 p-2">
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-slate-400">Trin {i + 1}</span>
                <input value={p.title} onChange={(e) => upd((s) => ({ ...s, phases: s.phases.map((x, j) => j === i ? { ...x, title: e.target.value } : x) }))}
                  className="min-w-0 flex-1 rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-xs" />
              </div>
              <div className="mt-1 flex items-center gap-1">
                <label className="text-[11px] text-slate-400">Varighed (s)
                  <input type="number" min={0.5} step={0.5} value={p.dur}
                    onChange={(e) => upd((s) => ({ ...s, phases: s.phases.map((x, j) => j === i ? { ...x, dur: Math.max(0.5, parseFloat(e.target.value) || 0.5) } : x) }))}
                    className="ml-1 w-16 rounded border border-slate-600 bg-slate-800 px-1 py-0.5 text-xs" />
                </label>
                <div className="ml-auto flex gap-0.5">
                  <button className={addBtn} onClick={() => movePhase(i, -1)} title="Flyt op">↑</button>
                  <button className={addBtn} onClick={() => movePhase(i, 1)} title="Flyt ned">↓</button>
                  <button className={addBtn} onClick={() => delPhase(i)} title="Fjern fase">×</button>
                </div>
              </div>
              <textarea value={(p.points || []).join("\n")} rows={3}
                onChange={(e) => upd((s) => ({ ...s, phases: s.phases.map((x, j) => j === i ? { ...x, points: e.target.value.split("\n") } : x) }))}
                className="mt-1 w-full rounded border border-slate-600 bg-slate-800 px-1.5 py-1 text-xs" placeholder="Fortællepunkter, én pr. linje" />
            </div>
          ))}
          <button className={toolBtn + " w-full"} onClick={addPhase}>+ Tilføj fase</button>
        </div>
      </div>

      {/* Eksportdialog */}
      {exportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setExportOpen(false)}>
          <div className="max-h-[90vh] w-full max-w-3xl rounded-xl border border-slate-600 bg-slate-800 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 text-lg font-bold">Din færdige hjemmeside</div>
            <div className="mb-2 text-sm text-slate-300">
              Tryk "Download fil" og gem HTML-filen. Åbnes den i en browser (fx ved at dobbeltklikke), afspilles animationen som en selvstændig hjemmeside. "Kopiér alt" giver dig koden, hvis download blokeres.
            </div>
            <div className="mb-2 flex gap-2">
              <button className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold hover:bg-blue-500" onClick={downloadHtml}>Download fil</button>
              <button className={addBtn} onClick={copyHtml}>Kopiér alt</button>
              <button className={addBtn} onClick={() => setExportOpen(false)}>Luk</button>
            </div>
            <textarea id="exportArea" readOnly value={buildHtml(sc)} className="h-72 w-full rounded border border-slate-600 bg-slate-900 p-2 font-mono text-[10px] text-slate-300" />
          </div>
        </div>
      )}
    </div>
  );
}