(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const main = $('main'), scene = $('.scene'), motion = $('#motion');
  const viewer = $('.viewer'), gift = $('#unwrap'), star = $('.star');
  const sky = $('#weather'), dust = $('#glitter');
  const snow = sky.getContext('2d'), glow = dust.getContext('2d');
  const TAU = 2*Math.PI, rand = n => Math.random()*n;
  const clamp = x => Math.min(1, Math.max(0,x));
  const ease = x => x*x*(3-2*x);
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let paused = reduced.matches, opened = false, turn = 0, progress = 0;
  let W,H,w,h,cx,top,flakes,lights,clock = 0,burstAge = 10;
  const faces=[];
  let drag = null, resume = 0, velocity = 0, suppressClick = false;
  let current = -1, previousFocus, last = performance.now(), frameID = null;

  function heart(t) {
    return [Math.sin(t)**3,(-13*Math.cos(t)+5*Math.cos(2*t)+2*Math.cos(3*t)+Math.cos(4*t)-2.54)/14.47];
  }
  // Keep clearance for the text and for the two sharp curves of the heart.
  const right = [[0,-.248],[.119,-.355],[.255,-.39],[.381,-.326],
    [.431,-.19],[.411,-.05],[.345,.074],[.257,.175],[.167,.267],[.079,.348],[0,.444]];
  const targets=right.concat(right.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
  // Photo ids, center height, frame width & height, mount radius, rear cut-off (cosine).
  const layers = [
    [[4,19],.193,.113,.124,.069,-.41],
    [[5,8,3],.326,.119,.124,.121,-.29],
    [[2,14,11,15],.461,.124,.122,.187,-.24],
    [[10,20,7,16,12],.596,.151,.123,.246,-.18],
    [[18,1,9,17,13,6], .728,.169,.127,.318,-.16]
  ];
  const focus = {
    1:'46% 66%',2:'70% 28%',3:'69% 35%',4:'50% 20%',5:'68% 48%',
    6:'46% 20%',7:'50% 66%',8:'41% 32%',9:'58% 45%',10:'50% 28%',
    11:'50% 22%',12:'50% 24%',13:'30% 28%',14:'60% 66%',15:'40% 28%',
    16:'50% 35%',17:'50% 35%',18:'72% 8%',19:'29% 24%',20:'60% 14%'
  };
  const cards = [];
  for(const [row,[ids,y,fw,fh,gap,edge]] of layers.entries()) {
    ids.forEach((id,k) => {
      const index=cards.length, button=document.createElement('button'), img=new Image();
      button.className='frame';
      button.setAttribute('aria-label','放大第'+(index+1)+'张照片');
      img.draggable=false; img.alt='';
      const src='p'+String(id).padStart(2,'0')+'.jpg';
      const card={button,img,row,id,y,fw,fh,gap,edge,phase:k+(row===1 ? .5 : 0),n:ids.length,ready:false,target:targets[index]};
      let retries=0;
      img.onload=()=>{ card.ready=true; previousProgress=null; request(); };
      img.onerror=()=>{ if(retries++<3) setTimeout(()=>img.src=src,600*retries); };
      img.style.objectPosition=focus[id];
      button.append(img); $('#photos').append(button);
      button.onclick=e=>{ if(!suppressClick || !e.detail) openPhoto(index); };
      cards.push(card); img.src=src;
    });
  }

  // All tiers, including the photo mounts, use the same vertical axis and azimuth.
  const atlas=$('#atlas'), fir=$('#evergreen'), pen=fir.getContext('2d');
  const tiles={
    branch:[8,34,697,362], tip:[712,8,532,402], bow:[26,468,339,332],
    ruby:[391,470,226,303], amber:[638,471,228,302], star:[878,444,360,351],
    gifts:[8,845,1236,398]
  };
  const sprites={};
  function loadTree(){
    for(const [name,rect] of Object.entries(tiles)){
      const tile=document.createElement('canvas');
      const limit=name==='gifts'?950:name==='branch'?340:232;
      tile.width=limit; tile.height=Math.round(limit*rect[3]/rect[2]);
      const g=tile.getContext('2d');
      g.imageSmoothingQuality='high';
      g.drawImage(atlas,...rect,0,0,tile.width,tile.height);
      sprites[name]=tile;
    }
    drawnTurn=null;
    request();
  }
  let seed=12242026;
  function seeded(){
    seed=(seed*1664525+1013904223)>>>0;
    return seed/4294967296;
  }
  const boughs=[],baubles=[],strings=[];
  function radius(y){return .036+.536*y}
  // The crown consists of independent whorls of branches in cylindrical coordinates.
  for(let k=0;k<15;k++){
    const y=.762-k*.0453, r=radius(y), n=7+Math.floor(r*32);
    for(let j=0;j<n;j++){
      const a=TAU*(j/n+seeded()*.014+k*.38197);
      const length=(.058+.35*r)*(.91+seeded()*.21);
      boughs.push({a,y:y+seeded()*.021-.01,r:r*(.955+seeded()*.074),length,lean:seeded()*.23-.115});
    }
  }
  for(let k=0;k<6;k++){
    const y=.154+k*.119, n=4+k*2;
    for(let i=0;i<n;i++){
      const a=TAU*(i+(k%2 ? .46 : .38))/n;
      const type=(i+k)%3===1?'bow':i%2?'amber':'ruby';
      const width=(type==='bow' ? .09 : .038)*(1+y*.28);
      baubles.push({a,y:y+seeded()*.021,r:radius(y)-.014,width,type});
    }
    const points=[], count=26+16*k;
    for(let i=0;i<=count;i++){
      const a=TAU*i/count;
      const v=y+.024+.023*Math.cos((3+k)*a+k*2.3);
      points.push({a,y:v,r:Math.min(.433,radius(v)-.012)});
    }
    strings.push(points);
  }
  let drawnTurn=null;
  function drawTree(){
    if(!sprites.star || drawnTurn===turn || progress===1 || !overlay.hidden) return;
    drawnTurn=turn;
    const angle=TAU*turn;
    pen.setTransform(fir.width,0,0,fir.height,fir.width/2,0);
    pen.clearRect(-.5,0,1,1);
    const image=(tile,x,y,b,d)=>pen.drawImage(tile,x-b/2,y-d/2,b,d);
    const base=sprites.gifts;
    pen.drawImage(base,base.width*.448,base.height*.12,base.width*.108,base.height*.39,-.04,.745,.08,.172);
    lightHit=[];
    // Continue the bark into the lowest branches, concealing the cut top.
    pen.drawImage(base,base.width*.448,base.height*.12,base.width*.108,base.height*.275,-.039,.771,.078,.075);
    // Depth sorting keeps front needles above the receding boughs.
    for(const b of boughs){
      b.sin=Math.sin(b.a+angle); b.cos=Math.cos(b.a+angle);
      b.z=b.r*b.cos;
    }
    boughs.sort((a,b)=>a.z-b.z);
    for(const b of boughs){
      const side=Math.abs(b.sin), len=b.length;
      const x=(b.r-.48*len)*b.sin;
      const y=b.y+.018*b.z-.013;
      pen.save();
      pen.translate(x,y);
      pen.scale(b.sin<0?-1:1,1);
      pen.rotate(b.lean+.08*side);
      image(sprites.branch,0,0,len*(.66+.42*side),len*.51);
      if(side<.94){
        pen.globalAlpha=clamp((.94-side)*3);
        image(sprites.tip,0,.017,len*.94,len*.66);
      }
      pen.restore();
    }
    pen.globalCompositeOperation='source-atop';
    const shade=pen.createRadialGradient(0,.46,.04,0,.46,.47);
    shade.addColorStop(0,'#00180f78'); shade.addColorStop(1,'#04192417');
    pen.fillStyle=shade; pen.fillRect(-.5,0,1,.82);
    pen.globalCompositeOperation='source-over';
    // Each garland follows the same 3D rotation as its branch.
    pen.lineWidth=.00155;
    pen.strokeStyle='#ffcf6e';
    const wave=clock-litAt;
    const dim=finaleTime>=0 && !opened;
    for(const [tier,ring] of strings.entries()){
      const bright=dim ? clamp(1-(finaleTime-tier*.15)*4) : wave<2.1?clamp((wave-tier*.18)*4):1;
      pen.globalAlpha=.12+.88*bright;
      pen.beginPath();
      let linked=false;
      for(const p of ring){
        const a=angle+p.a, z=Math.cos(a);
        if(z<0){ linked=false;continue }
        const x=p.r*Math.sin(a),y=p.y+.022*z*p.r;
        if(linked) pen.lineTo(x,y); else pen.moveTo(x,y);
        linked=true;
        const size=wave<2.1 ? .04+.025*Math.max(0,1-Math.abs(wave-tier*.18-.36)*2) : .035;
        image(bulb(Math.round(p.a*ring.length/TAU)+tier),x,y,size,size);
        pen.fillStyle='#fffcda';
        pen.fillRect(x-.002,y-.002,.004,.004);
      }
      pen.globalAlpha=.71*bright; pen.stroke(); pen.globalAlpha=1;
    }
    for(const item of baubles){
      const a=angle+item.a, z=Math.cos(a);
      if(z<-.22) continue;
      const size=item.width*clamp((z+.22)*4.55);
      const tile=sprites[item.type];
      const offset=Math.sin(a);
      pen.save();
      pen.translate(item.r*offset,item.y+.022*item.r*z);
      if(size*w>6) lightHit.push({x:cx+w*item.r*offset,y:top+h*(item.y+.022*item.r*z),radius:Math.max(15,size*w*.58),type:item.type});
      pen.rotate(item.type==='bow'?-.16*offset:0);
      image(tile,0,0,size*(item.type==='bow'?.77+.23*Math.max(0,z):1),size*tile.height/tile.width);
      pen.restore();
    }
    // Two perpendicular gold faces keep the topper visible in profile.
    const face=Math.max(Math.abs(Math.cos(angle)),Math.abs(Math.sin(angle)));
    image(sprites.star,0,.074,.151*face,.144);
  }
  if(atlas.complete && atlas.naturalWidth) loadTree();
  else atlas.addEventListener('load',loadTree,{once:true});
  // Project a rotating ring onto each tier. Foreshorten near the edge,
  // keeping all the prints facing the viewer and the back of the fir opaque.
  let previousTurn, previousProgress;
  function positionCards() {
    if(previousTurn===turn && previousProgress===progress) return;
    previousTurn=turn; previousProgress=progress;
    const p=ease(progress), size=Math.min(w,h*.99);
    faces.length=0;
    for(const c of cards) {
      const {button,n,phase,edge,fw,fh,target}=c;
      const a=TAU*(phase/n+turn);
      const z=Math.cos(a), lateral=Math.sin(a);
      const alpha=ease(clamp((z-edge)/.31));
      const visible=c.ready && (alpha>0 || p>0);
      const hidden=!visible;
      if(button.hidden!==hidden) button.hidden=hidden;
      if(!visible) continue;
      const depth=Math.max(0,z);
      const x=lateral*c.gap;
      const y=c.y-.5-.045*c.gap*(1-z);
      const tx=(1-p)*x*w + p*target[0]*size;
      const ty=(1-p)*y*h + p*target[1]*size;
      const tilt=(-lateral*7+c.row%2*1.5)*(1-p)+p*target[0]*9;
      const scale=(1-.16*(1-depth)*(1-p))*(1-(1-alpha)*.79*(1-p));
      if(alpha>.25 && !p) faces.push({x:tx/w,y:ty/h+.5,dx:fw*.5*scale,dy:fh*.5*scale});
      if(c.progress!==p){
        const width=(1-p)*fw*w+p*size*.104, height=(1-p)*fh*h+p*size*.116;
        button.style.width=width+'px'; button.style.height=height+'px';
        c.progress=p;
      }
      button.style.transform='translate3d(calc(-50% + '+tx+'px),calc(-50% + '+ty+'px),0) rotate('+tilt+'deg) scale('+scale+')';
      button.style.opacity=clamp(alpha*3)+(1-clamp(alpha*3))*p;
      button.style.pointerEvents=(alpha>.3 || p>.5)?'auto':'none';
      button.style.zIndex=Math.round(depth*25)+1;
      button.tabIndex=alpha>.45 || p>.5 ? 0 : -1;
    }
  }
  function resize() {
    const bounds=scene.getBoundingClientRect(), screen=sky.getBoundingClientRect();
    W=screen.width; H=screen.height; w=bounds.width; h=bounds.height;
    cx=bounds.left+w/2-screen.left; top=bounds.top-screen.top;
    const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(2800000/(W*H)));
    fir.width=Math.round(w*ratio);
    fir.height=Math.round(h*ratio);
    drawnTurn=null;
    for(const ctx of [snow,glow]) {
      ctx.canvas.width=Math.round(W*ratio); ctx.canvas.height=Math.round(H*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
    }
    previousProgress=null;
    for(const c of cards) c.progress=null;
    flakes=Array.from({length:Math.min(230,60+W*H/9200)},()=>{
      const s=Math.random();
      return {x:rand(W),y:rand(H),r:.38+s*s*1.9,speed:11+s*28,offset:rand(TAU),a:.28+rand(.59)};
    });
    lights=Array.from({length:76},()=>{
      const y=.13+rand(.68);
      return {a:rand(TAU),y,offset:rand(TAU),size:1+rand(2.5)};
    });
    request();
  }

  // Pre-render the glow once instead of blurring every light on each frame.
  function sprite(color) {
    const c=document.createElement('canvas'), g=c.getContext('2d');
    c.width=c.height=64;
    const fill=g.createRadialGradient(32,32,0,32,32,32);
    fill.addColorStop(0,'white'); fill.addColorStop(.12,color); fill.addColorStop(.32,color+'75'); fill.addColorStop(1,color+'00');
    g.fillStyle=fill; g.fillRect(0,0,64,64);
    return c;
  }
  const gold=sprite('#ffbd45'), ice=sprite('#fff8ed');
  function sparkle(g,x,y,r,a,source=gold) {
    g.globalAlpha=clamp(a); g.drawImage(source,x-r,y-r,2*r,2*r);
  }
  function weather(dt) {
    snow.clearRect(0,0,W,H);
    const golden=hold?.active || afterglow>.1 || (theme===2 && mode!=='finale');
    snow.fillStyle=golden?'#ffdb72':theme===1 && mode!=='finale'?'#ffb9dd':'#fff';
    for(const f of flakes) {
      f.y+=f.speed*dt; f.x+=Math.sin(clock*.83+f.offset)*dt*8;
      if(f.y>H+5) { f.y=-5; f.x=rand(W) }
      if(theme===1 && mode!=='finale' && !golden && f.r>1.26){
        snow.globalAlpha=f.a;snow.beginPath();
        snow.ellipse(f.x,f.y,f.r*2.7,f.r*1.36,clock+f.offset,0,TAU);snow.fill();
      }else if(golden) sparkle(snow,f.x,f.y,2+f.r*2,.86,gold);
      else if(f.r>2) sparkle(snow,f.x,f.y,f.r*2.5,f.a,ice);
      else {
        snow.globalAlpha=f.a; snow.beginPath(); snow.arc(f.x,f.y,f.r,0,TAU); snow.fill();
      }
    }
    snow.globalAlpha=1;
    const meteor=mode==='finale'?2:(clock+1.8)%(theme===2?2.3:6.7);
    if(meteor<1.4) {
      const x=W*(.87-.46*meteor),y=H*(.015+.16*meteor);
      const tail=snow.createLinearGradient(x,y,x+110,y-42);
      tail.addColorStop(0,'#fff5db'); tail.addColorStop(1,'#e4baff00');
      snow.globalAlpha=Math.sin(Math.PI*meteor/1.4);
      snow.strokeStyle=tail; snow.lineWidth=1.4; snow.beginPath();snow.moveTo(x,y);snow.lineTo(x+110,y-42);snow.stroke();
      sparkle(snow,x,y,7,snow.globalAlpha,ice);
    }
  }
  function fairyLights() {
    glow.clearRect(0,0,W,H);
    glow.globalCompositeOperation='lighter';
    const fade=overlay.hidden?(1-progress)*(finaleTime>=0 && !opened?clamp(1-finaleTime/1.6):1):0;
    if(fade>0) {
      for(const l of lights){
        const a=Math.max(0,Math.sin(clock*2.15+l.offset))**5;
        const angle=l.a+turn*TAU;
        if(Math.cos(angle)<0) continue;
        const x=radius(l.y)*Math.sin(angle);
        if(a>.015 && !faces.some(f=>Math.abs(f.x-x)<f.dx && Math.abs(f.y-l.y)<f.dy)) sparkle(glow,cx+w*x,top+h*l.y,l.size*4,a*fade*.87,bulb(Math.floor(l.offset*8)));
      }
      const y=top+.073*h;
      sparkle(glow,cx,y,h*(.065+.014*Math.sin(clock*2)),fade*.65);
      for(let i=0;i<64;i++){
        const t=(i/64+clock*.16)%1,angle=t*TAU*1.3;
        sparkle(glow,cx+w*.164*Math.sin(angle),y+h*(t-.44)*.171,1+3.4*(1-t),fade*(1-t)*.94);
      }
      for(let i=0;i<132;i++){
        const t=i/132*TAU+clock*.22;
        sparkle(glow,cx+w*.49*Math.cos(t),top+h*(.965+.044*Math.sin(t)),3+i%6,fade*(.48+.34*Math.sin(8*t+clock+i)));
      }
    }
    if(progress>0){
      for(let i=0;i<180;i++){
        const s=(i/9+clock*.7)%20, k=Math.floor(s), f=s-k, size=Math.min(w,h*.99);
        const [x,y]=targets[k], [x2,y2]=targets[(k+1)%20];
        sparkle(glow,cx+(x+(x2-x)*f)*size,top+h/2+(y+(y2-y)*f)*size,2.6+i%6,progress*(.45+.34*Math.cos(8*clock+i)));
      }
    }
    glow.globalAlpha=1;
  }
  const fireworks=['#ff759e','#ffcf68','#73eeff','#e19cff'].map(sprite);
  const bursts=[[0,.21,.29,0],[.31,.82,.36,2],[.66,.73,.21,1],[1.14,.12,.47,3],[1.62,.9,.5,0],[2.02,.25,.2,1]];
  function fireworksShow(dt){
    burstAge+=dt;
    if(burstAge>4.3) return;
    for(const [delay,u,v,color] of bursts) {
      const t=(burstAge-delay)/2;
      if(t<0 || t>1) continue;
      const radius=Math.min(W*.148,H*.163)*(1-(1-t)**4);
      for(let i=0;i<84;i++){
        const a=i*TAU/84;
        const [x,y]=color===0?heart(a):[Math.cos(a),Math.sin(a)];
        const ray=color===0 ? 1+.03*Math.sin(i*13) : .48+.57*Math.abs(Math.sin(i*7.3));
        const alpha=(1-t*t)*(.78+.22*Math.sin(i+clock*23));
        const travel=radius*ray, fall=58*t*t;
        const px=u*W+travel*x, py=v*H+travel*y+fall;
        const size=Math.min(1,W/800+.14)*(4+i%6);
        sparkle(glow,px,py,size,alpha,fireworks[color]);
        if(color===0 || i%4===0) continue;
        // Staggering the ages of the embers gives each falling spark a curved tail.
        for(let j=1;j<=6;j++) {
          const age=Math.max(0,t-j*.019), back=travel*(1-(1-age)**4)/(1-(1-t)**4||1);
          sparkle(glow,u*W+back*x,v*H+back*y+58*age*age,size*(1-.09*j),alpha*(1-j/7)*.55,fireworks[color]);
        }
      }
    }
    glow.globalAlpha=1;
  }
  function request(){
    if(frameID===null && !document.hidden && viewer.hidden) frameID=requestAnimationFrame(render);
  }
  function render(now){
    frameID=null;
    const dt=Math.min(.05,Math.max(0,now-last)/1000); last=now;
    if(!viewer.hidden || document.hidden) return;
    if(!paused){
      clock+=dt;
      if(!drag && mode==='tree' && progress===0) {
        turn=(turn+dt*(velocity+(now>resume ? .022 : 0)))%1;
        velocity*=Math.exp(-5.7*dt);
      }
    }
    advanceFinale(dt);
    if(clock-litAt<2.25 || (finaleTime>=0 && finaleTime<1.5)) drawnTurn=null;
    if(Math.abs(velocity)>.11 && mode==='tree') emit(cx+w*.34*Math.sin(turn*TAU*3),top+h*(.48+.24*Math.cos(turn*TAU*3)),3);
    const target=Number(opened);
    progress=paused?target:clamp(progress+(opened?1:-1)*dt/.98);
    drawTree(); positionCards(); weather(paused?0:dt); fairyLights(); fireworksShow(dt); effects(dt);
    if(!paused || burstAge<4.3 || motes.length || pops.length || hold?.active || afterglow>0) request();
  }
  function setPause(value){
    paused=value; main.classList.toggle('paused',paused);
    motion.setAttribute('aria-label',paused?'继续动画':'暂停动画');
    if(paused) {velocity=0; burstAge=10;}
    request();
  }
  motion.onclick=()=>setPause(!paused);
  reduced.addEventListener?.('change',()=>setPause(reduced.matches));
  const boxes=Array.from(document.querySelectorAll('.box'));
  const overlay=$('.overlay'), panels=['ticket','letter','tips'];
  const seen=new Set(), views=Array.from(document.querySelectorAll('.vista'));
  const sceneNames=['极光雪夜','粉色梦境','璀璨星河','哈尔滨之约'];
  const notes=[
    '洱海那么大，\n我一眼就看见了你。',
    '那面钟要是肯听我的，\n就让这一秒再长一点。',
    '阳光从叶子中间漏下来，\n刚好落在我喜欢的人身上。',
    '你比了个耶。\n我也有两件开心事，\n见到你，和下次还能见到你。',
    '想和你吃一块小蛋糕，\n把有草莓的那一口留给你。',
    '收到，左迎盼同学。\n今天也有好好想你。',
    '窗外是刚好落下的晚霞，\n窗里是我刚好喜欢的人。',
    '两只小熊猫趴在头上，\n刚好配你这一脸藏不住的笑。',
    '想和你慢慢逛一次展，\n听你说最喜欢哪一件。',
    '想送你一大捧花，\n还想帮你抱一路。',
    '帽穗轻轻一晃，就毕业了。\n以后的好消息，\n我也想在你身边听。',
    '你穿学士服的样子真好看。\n这句话想当面再说一遍。',
    '操场的灯一盏盏亮起来，\n你抬头看夜空，我在旁边看你。',
    '等风把柳条吹开，\n刚好够我偷偷看你一眼。',
    '如果这张照片会动，\n我一定也会朝你挥挥手。',
    '想把你旁边的座位占下来，\n给你递一张小纸条。',
    '想陪你走一遍校园，\n听你讲以前的事。',
    '好想知道你在看什么。\n下次，指给我看吧。',
    '每次翻到这里，\n我的嘴角都会先认出你。',
    '这张照片有个小毛病。\n看一次，就想见你一次。'
  ];
  const lines=['想见你，今天就想。','盼盼，你笑起来，我也跟着笑。','下次见面，先抱久一点。','我把最亮的星星留给你了。','有你在，平常的一天也值得过节。','想把两只手都给你暖着。'];
  const loveLetter='从广州到佛山，地图上看着挺近的。可每次想见你，都觉得这段路要是能再短一点就好了。\n\n挑照片的时候，我总忍不住多看一会儿。你捧着花、比着耶、站在海边的样子，我都舍不得从树上拿下来。\n\n明年冬天，我们一起去哈尔滨看雪吧。等雪落在你头发上，我想先给你拍一张，再把你的手揣进我口袋。\n\n圣诞快乐，盼盼宝宝。我爱你。';
  let theme=0, palette=0, mode='tree', savedTheme=0, accepted=false, lastLine=-1;
  let toastTimer, writing, litAt=-10, finaleTime=-1, finaleFired=false;
  let hold=null, holdTimer, afterglow=0, lastTap=null, lastTarget=null;
  let lightHit=[], motes=[], pops=[], pulse=0;
  const ticket=$('#ticket'), paper=$('#letter article'), seal=$('#envelope'), words=$('#words');
  $('.ticketArt').prepend(views[3].querySelector('img').cloneNode());
  $('.ticketArt img').className='';
  function notify(message){
    clearTimeout(toastTimer);
    const el=$('#toast'); el.textContent=message; el.classList.add('shown');
    toastTimer=setTimeout(()=>el.classList.remove('shown'),2600);
  }
  let captionTimer;
  const dateLine=$('.date'), dateMarkup=dateLine.innerHTML;
  function caption(label){
    clearTimeout(captionTimer);
    dateLine.textContent='✧　'+label;
    captionTimer=setTimeout(()=>dateLine.innerHTML=dateMarkup,2100);
  }
  function changeScene(i,announce=true){
    theme=i;
    views.forEach((img,k)=>img.classList.toggle('current',k===theme));
    main.dataset.theme=i;
    palette=[0,1,2,0][i]; drawnTurn=null;
    $('#moon').setAttribute('aria-label',sceneNames[i]+'，切换到'+sceneNames[(i+1)%4]);
    if(announce) caption(sceneNames[i]);
    request();
  }
  $('#moon').onclick=()=>changeScene((theme+1)%4);
  function switchBulbs(){
    palette=(palette+1)%4; drawnTurn=null;
    caption(['星光金','玫瑰粉','冰晶蓝','缤纷彩灯'][palette]);request();
  }
  function whisper(){
    lastLine=(lastLine+1+Math.floor(rand(lines.length-1)))%lines.length;
    notify(lines[lastLine]);
  }
  const footerText=$('footer p').textContent;
  function action(text,back){
    gift.querySelector('span').textContent=text;
    gift.querySelector('use').setAttribute('href',back?'#arrow':'#parcel');
    gift.setAttribute('aria-expanded',String(back));
  }
  function mark(n){
    seen.add(n); boxes[n].classList.add('seen');
    boxes[n].setAttribute('aria-label',boxes[n].getAttribute('aria-label').replace('，已打开','')+'，已打开');
  }
  function heartMode(on,title='',text=''){
    opened=on; velocity=0;
    main.classList.toggle('open',on);
    for(const b of [star,...boxes]) b.disabled=on;
    $('.message').setAttribute('aria-hidden',!on);
    $('.message p').textContent=title;
    $('.message span').innerText=text;
    if(on) action('回到圣诞树',true);
    request();
  }
  function panel(name){
    mode=name;
    overlay.hidden=false; overlay.scrollTop=0;
    panels.forEach(id=>$('#'+id).hidden=id!==name);
    main.classList.add('covered');
    for(const el of main.children) if(el!==overlay) el.inert=true;
    $('.leave').focus({preventScroll:true});
    request();
    if(name==='letter'){seal.hidden=false;paper.hidden=true;seal.focus({preventScroll:true})}
    if(name==='ticket'){
      savedTheme=theme;changeScene(3,false);
      $('#accept').textContent=accepted?'收好纪念票':'收下这份约定';
      $('#stamp').hidden=!accepted;
    }
  }
  function restore(){
    if(mode==='ticket') changeScene(savedTheme,false);
    $('.scene').inert=false;
    clearInterval(writing);
    overlay.hidden=true;
    for(const el of main.children) el.inert=false;
    main.classList.remove('covered','quiet','finale');drawnTurn=null;
    document.dispatchEvent(new CustomEvent('winterVolume',{detail:1}));
    finaleTime=-1;
    mode='tree'; heartMode(false); burstAge=10;
    $('footer p').textContent=footerText; $('#guide').hidden=false;
    action(['打开第一份礼物','再拆一份礼物','还有一份礼物','重温最后的惊喜'][seen.size],false);
    if(lastTarget?.isConnected) lastTarget.focus({preventScroll:true});
    if(seen.size===3 && !finaleFired) finale();
  }
  function choose(n){
    if(mode!=='tree') return;
    lastTarget=document.activeElement;
    $('#toast').classList.remove('shown');
    if(n===0){
      mode='red';mark(n);
      heartMode(true,'我眼中的你','翻了好久的相册，\n每一张都舍不得删。');
      $('footer p').textContent='原来，喜欢一个人会把相册装满。';
      $('#guide').hidden=true;gift.focus({preventScroll:true});
      if(!paused) burstAge=0;
    }else if(n===1){mark(n);panel('ticket')}
    else panel('letter');
  }
  boxes.forEach((b,i)=>b.onclick=()=>choose(i));
  $('.leave').onclick=restore;
  overlay.onclick=e=>{if(e.target===overlay) restore()};
  $('#guide').onclick=()=>{lastTarget=$('#guide');panel('tips')};
  $('#bowHint').onclick=()=>{restore();whisper()};
  $('#lampHint').onclick=()=>{restore();switchBulbs()};
  $('#accept').onclick=()=>{
    if(accepted){restore();return}
    accepted=true;$('#stamp').hidden=false;$('#accept').textContent='收好纪念票';
    burstAge=0;request();
  };
  function fullLetter(){
    clearInterval(writing);
    words.textContent=loveLetter;$('#readAll').textContent='把信收好';
    mark(2);
  }
  seal.onclick=()=>{
    seal.hidden=true; paper.hidden=false; paper.scrollTop=0; words.textContent='';
    $('#readAll').textContent='看完整封信';
    if(paused || seen.has(2)){fullLetter();return}
    let index=0;
    writing=setInterval(()=>{
      if(document.hidden) return;
      words.textContent=loveLetter.slice(0,++index);
      if(index>=loveLetter.length) fullLetter();
    },48);
  };
  $('#readAll').onclick=()=>words.textContent===loveLetter?restore():fullLetter();
  function finale(){
    finaleFired=true;mode='finale';finaleTime=0;
    main.classList.add('finale','quiet');
    clearTimeout(toastTimer);
    $('#guide').hidden=true;$('#toast').classList.remove('shown');
    action('跳过动画',true);
    $('.scene').inert=true;
    document.dispatchEvent(new CustomEvent('winterVolume',{detail:.22}));
    request();
    if(paused) revealFinal(true);
  }
  function revealFinal(skip=false){
    main.classList.remove('quiet'); $('.scene').inert=false;
    heartMode(true,'盼盼，我爱你','从今年到明年，\n从圣诞树下到哈尔滨，\n我想一直牵着你的手。');
    $('footer p').textContent='明年，我们一起去哈尔滨看雪吧。';
    if(!skip) burstAge=0;
    else {finaleTime=-1; progress=1; document.dispatchEvent(new CustomEvent('winterVolume',{detail:1}))}
    gift.focus({preventScroll:true});
  }
  function advanceFinale(dt){
    if(finaleTime<0) return;
    finaleTime+=dt;
    if(!opened && (finaleTime>=4.8 || paused)) revealFinal(paused);
    if(finaleTime>=9.2){
      document.dispatchEvent(new CustomEvent('winterVolume',{detail:1})); finaleTime=-1;
    }
  }
  gift.onclick=()=>{
    if(mode==='finale' && !opened) return revealFinal(true);
    if(mode!=='tree') return restore();
    if(seen.size===3) return finale();
    choose(boxes.findIndex((b,i)=>!seen.has(i)));
  };
  star.onclick=()=>{
    litAt=paused?-10:clock; drawnTurn=null; burstAge=-.55; request();
  };
  const bulbSets=[[gold],[sprite('#ff5797')],[sprite('#67dcff')],[gold,sprite('#ff4d86'),sprite('#62ecff'),sprite('#c181ff')]];
  function bulb(i){const set=bulbSets[palette];return set[i%set.length]}
  function localPoint(e){
    const rect=sky.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  }
  function clearHold(){
    clearTimeout(holdTimer);holdTimer=null;
    if(hold?.active) {afterglow=1; lastTargetPoint={x:hold.x,y:hold.y}}
    hold=null;
  }
  function emit(x,y,count=9){
    for(let i=0;i<count && motes.length<135;i++){
      motes.push({x,y,dx:rand(110)-55,dy:-rand(100),life:.45+rand(.54),r:3+rand(6)});
    }
  }
  function effects(dt){
    const magic=hold?.active || afterglow>0;
    if(magic){
      const x=hold?.x??lastTargetPoint.x,y=hold?.y??lastTargetPoint.y;
      const power=hold?.active?1:afterglow;
      if(!hold?.active) afterglow=Math.max(0,afterglow-dt*1.3);
      for(let i=0;i<70;i++){
        const u=i/69,px=x+(u-.5)*W*1.3;
        const py=y+Math.sin(7*u+clock*.86)*H*.07+Math.sin(15*u-clock)*H*.016;
        const color=glow.createLinearGradient(px,py-H*.25,px,py+24);
        color.addColorStop(0,'#7350ff00');color.addColorStop(.7,'#5eecd94c');color.addColorStop(.89,'#ffc9898c');color.addColorStop(1,'#eb9fff00');
        glow.fillStyle=color;glow.globalAlpha=power*.48*Math.sin(Math.PI*u);
        glow.fillRect(px,py-H*.25,W*.021,H*.25+24);
      }
    }
    for(const m of motes){
      m.life-=dt;m.x+=m.dx*dt;m.y+=m.dy*dt;m.dy+=180*dt;
      sparkle(glow,m.x,m.y,m.r,m.life);
    }
    motes=motes.filter(m=>m.life>0);
    for(const pop of pops){
      pop.t+=dt;const k=pop.t/1.4;
      for(let i=0;i<52;i++){
        const a=i*TAU/52,r=Math.min(W*.29,155)*(1-(1-k)**4)*(.58+.41*Math.abs(Math.sin(i*23)));
        sparkle(glow,pop.x+r*Math.cos(a),pop.y+r*Math.sin(a)+k*k*34,7+i%4,1-k*k,fireworks[0]);
      }
    }
    pops=pops.filter(p=>p.t<1.4);
    if(finaleTime>2.45 && finaleTime<5 && !opened){
      const t=(finaleTime-2.45)/2.55;
      for(let i=0;i<75;i++){
        const u=t-i*.0027; if(u<0) continue;
        sparkle(glow,W*(1.12-1.31*u),H*(.11+.54*u),i===0?17:6,(1-i/75)*.95,i%5?gold:ice);
      }
    }
    glow.globalAlpha=1;
  }
  let lastTargetPoint={x:0,y:0};
  main.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || mode!=='tree' || e.target.closest('button,.overlay')) return;
    clearHold(); suppressClick=false;
    const p=localPoint(e);hold={...p,id:e.pointerId,active:false};
    holdTimer=setTimeout(()=>{
      if(!hold || mode!=='tree' || suppressClick) return;
      hold.active=true;lastTargetPoint=p;drag=null;velocity=0;
      main.setPointerCapture(e.pointerId);request();
    },430);
  });
  main.addEventListener('pointermove',e=>{
    if(!hold || e.pointerId!==hold.id) return;
    const p=localPoint(e);
    if(hold.active){Object.assign(hold,p);lastTargetPoint=p;emit(p.x,p.y,3)}
    else if(Math.hypot(p.x-hold.x,p.y-hold.y)>7) clearHold();
  });
  function finishHold(e){
    if(!hold || e.pointerId!==hold.id) return;
    if(!hold.active && e.type==='pointerup' && !suppressClick && mode==='tree'){
      const {x,y}=hold;
      const hit=lightHit.filter(o=>Math.hypot(x-o.x,y-o.y)<o.radius)
        .sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
      if(hit) {hit.type==='bow'?whisper():switchBulbs(); lastTap=null}
      else if(lastTap && e.timeStamp-lastTap.time<380 && Math.hypot(x-lastTap.x,y-lastTap.y)<42){
        pops.push({x,y,t:0});lastTap=null;request();
      } else lastTap={x,y,time:e.timeStamp};
    }
    clearHold();
  }
  window.addEventListener('pointerup',finishHold);
  window.addEventListener('pointercancel',finishHold);
  main.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('blur',clearHold);
  function flipPhoto(back){
    viewer.classList.toggle('flipped',back);
    $('.back').setAttribute('aria-hidden',String(!back));
    $('#flip').textContent=back?'翻回照片':'上滑或轻点，读背面的话';
  }
  $('#flip').onclick=()=>flipPhoto(!viewer.classList.contains('flipped'));


  scene.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0) return;
    suppressClick=false;
    if(mode!=='tree' || e.target.closest('.star,.gifts')) return;
    drag={x:e.clientX,time:e.timeStamp,id:e.pointerId};
    velocity=0;
  });
  scene.addEventListener('pointermove',e=>{
    if(!drag || e.pointerId!==drag.id || hold?.active) return;
    const dx=e.clientX-drag.x;
    if(!suppressClick && Math.abs(dx)<5) return;
    if(!suppressClick) {
      scene.setPointerCapture(e.pointerId); scene.classList.add('dragging'); suppressClick=true;
    }
    const delta=dx/(w*1.72);
    turn=(turn+delta)%1;
    velocity=Math.max(-.51,Math.min(.51,delta*1000/Math.max(10,e.timeStamp-drag.time)));
    if(Math.abs(velocity)>.12) { const p=localPoint(e); emit(p.x,p.y,6) }
    drag.x=e.clientX; drag.time=e.timeStamp; request();
  });
  function release(e){
    if(!drag || e.pointerId!==drag.id) return;
    if(e.timeStamp-drag.time>100 || paused) velocity=0;
    drag=null; resume=performance.now()+850;
    scene.classList.remove('dragging');
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  document.addEventListener('visibilitychange',request);
  window.addEventListener('resize',resize);
  function openPhoto(index){
    if(viewer.hidden) {
      previousFocus=document.activeElement; viewer.hidden=false;
      main.inert=true; $('.close').focus();
    }
    current=index;
    flipPhoto(false);
    $('.back p').textContent=notes[cards[index].id-1];
    $('.viewer img').src=cards[index].img.src;
    $('output').textContent=String(index+1).padStart(2,'0')+' / 20';
  }
  function nextPhoto(step){
    for(let i=1;i<=cards.length;i++){
      const index=(current+step*i+cards.length)%cards.length;
      if(cards[index].ready) return openPhoto(index);
    }
  }
  function closePhoto(){
    viewer.hidden=true; main.inert=false; previousFocus?.focus();
    resume=performance.now()+500; request();
  }
  $('.close').onclick=closePhoto;
  $('.prev').onclick=()=>nextPhoto(-1);
  $('.next').onclick=()=>nextPhoto(1);
  let swipe=null;
  viewer.onpointerdown=e=>{swipe=e.isPrimary && !e.target.closest('button')?{x:e.clientX,y:e.clientY}:null};
  viewer.onpointercancel=()=>{swipe=null};
  viewer.onpointerup=e=>{
    if(!swipe) return;
    const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y; swipe=null;
    if(Math.abs(dy)>32 && Math.abs(dy)>Math.abs(dx)) flipPhoto(dy<0);
    else if(Math.abs(dx)>35) nextPhoto(dx>0?-1:1);
    else if(e.target===viewer) closePhoto();
    else flipPhoto(!viewer.classList.contains('flipped'));
  };
  document.addEventListener('keydown',e=>{
    if(!viewer.hidden){
      if(e.key==='ArrowLeft') nextPhoto(-1);
      if(e.key==='ArrowRight') nextPhoto(1);
      if(e.key==='Escape') closePhoto();
      if(e.key==='ArrowUp') flipPhoto(true);
      if(e.key==='ArrowDown') flipPhoto(false);
    } else if(mode!=='tree' && e.key==='Escape') restore();
  });
  changeScene(0,false);resize(); setPause(paused);
})();
