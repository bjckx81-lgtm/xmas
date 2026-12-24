(() => {
  'use strict';
  var AC = null, master = null, playing = false, timer = null, btn = document.getElementById('music');
  var N = {
    G3: 196.00, A3: 220.00, B3: 246.94, F3: 174.61,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00
  };
  var SONG = [
    ['E4',1],['E4',1],['E4',2],
    ['E4',1],['E4',1],['E4',2],
    ['E4',1],['G4',1],['C4',1.5],['D4',.5],['E4',4],
    ['F4',1],['F4',1],['F4',2],
    ['F4',1],['E4',1],['E4',2],
    ['E4',1],['E4',1],['D4',1],['D4',1],['D4',2],['G4',2],

    ['E4',1],['E4',1],['E4',2],
    ['E4',1],['E4',1],['E4',2],
    ['E4',1],['G4',1],['C4',1.5],['D4',.5],['E4',4],
    ['F4',1],['F4',1],['F4',2],
    ['F4',1],['E4',1],['E4',2],
    ['G4',1],['G4',1],['F4',1],['D4',1],['C4',4]
  ];
  var BASS = ['C4','G3','C4','F3','C4','G3','C4','F3','C4','G3','C4'];
  var BEAT = 0.40;

  function initAudio() {
    if (AC) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    AC = new Ctx();
    master = AC.createGain();
    master.gain.value = 0.15 * level;
    var lp = AC.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600;
    var dly = AC.createDelay(1.0);
    dly.delayTime.value = 0.21;
    var fb = AC.createGain(); fb.gain.value = 0.26;
    var wet = AC.createGain(); wet.gain.value = 0.32;
    master.connect(lp);
    lp.connect(AC.destination);
    lp.connect(dly); dly.connect(fb); fb.connect(dly);
    dly.connect(wet); wet.connect(AC.destination);
  }

  function bell(freq, at, dur, vol) {
    var o1 = AC.createOscillator(), o2 = AC.createOscillator(), g = AC.createGain(), g2 = AC.createGain();
    o1.type = 'sine'; o1.frequency.value = freq;
    o2.type = 'triangle'; o2.frequency.value = freq * 2.004;
    g2.gain.value = 0.22;
    o2.connect(g2); g2.connect(g);
    o1.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol || 1, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o1.start(at); o2.start(at);
    o1.stop(at + dur + 0.06); o2.stop(at + dur + 0.06);
  }

  function scheduleLoop() {
    var t0 = AC.currentTime + 0.15;
    var t = t0, bar = t0;
    for (var i = 0; i < SONG.length; i++) {
      var f = N[SONG[i][0]], d = SONG[i][1] * BEAT;
      bell(f, t, Math.max(0.26, d * 0.92));
      t += d;
    }
    for (var b = 0; b < BASS.length; b++) {
      bell(N[BASS[b]] * 0.5, bar + b * 4 * BEAT, 1.5, 0.34);
    }
    var total = (t - t0) * 1000 + 600;
    queueLoop(total);
  }

  // Preserve the remaining playback time when the context is suspended.
  let wanted=true, remaining=0, due=0, started=false;
  function queueLoop(ms) {
    due=AC.currentTime+ms/1000;
    timer=setTimeout(function(){ if(playing) scheduleLoop(); },ms);
  }
  function sync() {
    const active=wanted && !document.hidden && AC && AC.state==='running';
    if(active && !playing){
      playing=true;
      if(started) queueLoop(remaining); else scheduleLoop();
      started=true;
    }else if(!active && playing){
      playing=false;
      clearTimeout(timer);
      remaining=Math.max(0, (due-AC.currentTime)*1000);
    }
    btn.classList.toggle('on',playing);
    btn.classList.toggle('waiting',wanted && !playing && !document.hidden);
    btn.setAttribute('aria-pressed',String(playing));
    btn.setAttribute('aria-label',playing?'暂停音乐':'播放音乐');
  }
  function play(){
    if(!wanted || document.hidden || playing) return;
    try{
      if(!AC) { initAudio(); AC.onstatechange=sync; }
      if(AC.state==='running') sync();
      else AC.resume().then(sync).catch(sync);
    } catch { sync(); }
  }
  function pause(){
    sync();
    if(AC && AC.state==='running') AC.suspend().catch(sync);
  }
  btn.addEventListener('click',function(){
    wanted=!playing;
    if(wanted) play(); else pause();
  });
  ['pointerdown','touchend','keydown','click'].forEach(function(type){
    document.addEventListener(type,function(e){
      if(!btn.contains(e.target)) play();
    },{passive:true});
  });
  document.addEventListener('visibilitychange',function(){
    if(document.hidden) pause(); else play();
  });
  let level=1;
  document.addEventListener('winterVolume',e=>{
    level=e.detail;
    if(!master) return;
    const t=AC.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(.15*level,t,.42);
  });
  // Start at script evaluation, before waiting for the large images.
  play();
  window.addEventListener('pageshow',play);
  document.addEventListener('WeixinJSBridgeReady',play);
  window.addEventListener('load',play);
  setTimeout(sync,900);
})();
