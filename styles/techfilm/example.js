// «Переезд за один день» в стиле TECH (техно-фильм): 12 сцен за 34,5 с.
// Сквозной герой из темы: серый кот Барсик. Земля GY=1160, сцена y 320…1160, заголовок под ней с y 1320.
const T=TECH,C=T.C;
const GY=1160,TY=1320;
const CUTS=[0,2.8,5.6,8.6,11.4,14,17,20,23,26,29,31.6,34.5];
const MOOD=[[0,'amber'],[5.6,'rose'],[8.6,'blue'],[11.4,'aura'],[14,'blue'],[17,'green'],[20,'teal'],[23,'amber'],[26,'rose'],[29,'night']];
const CAT='#9A9CB0',MOVER={top:'blue',bottom:'#2A3150'};

function draw(t,k){const g=k.g;
  T.bg(g,t,T.moodAt(t,MOOD));
  const S=T.scene(t,CUTS);
  T.stage(g,t,S,()=>(SC[S.i]||SC[SC.length-1])(g,t,S),{last:S.i===SC.length-1,cy:900});
}
// заголовок под сценой: слова снизу с размытием, уходит к концу сцены (в финале держится)
function head(g,t,S,lines,o){T.title(g,lines,Object.assign({t,t0:S.t0+.12,t1:S.i===SC.length-1?null:S.t1,y:TY,size:84},o||{}));}

// 0. Хук: большая коробка, клапаны раскрываются, из неё выглядывает кот
function s0(g,t,S){const l=S.l,op=T.eo(T.prog(l,.35,.7)),up=T.back(T.prog(l,.6,1.05));
  T.view(g,g=>{
    T.stars(g,t,90,340,990,640,{n:24,seed:5,p:T.prog(l,0,1.4)});
    T.moon(g,850,450,52,{a:.8});
    T.ground(g,GY);
    [[150,GY,200,160,'КНИГИ',.15],[150,GY-160,170,130,null,.3],[935,GY,200,150,'КУХНЯ',.25]].forEach(([x,y,w,h,lb,t0])=>{const p=T.eo5(T.prog(l,t0,t0+.4));
      T.box(g,x,y-(1-p)*260,w,h,{label:lb,a:p});});
    if(up>0)T.cat(g,545,GY-400+260-up*190,330,{c:CAT,pose:'sit',t});           // кот под коробкой, поднимается из неё
    T.box(g,540,GY,540,400,{open:op,fa:.85,tape:'#E8D2A8'});
  },{z:T.lerp(1.1,1,T.eo(T.prog(l,0,2.6))),fx:540,fy:900});
  head(g,t,S,['Переезд','за один день.'],{acc:{0:0}});
}

// 1. Семь утра: у дома встаёт солнце, фургон подъезжает и останавливается
function s1(g,t,S){const l=S.l,q=T.eo(T.prog(l,.1,1.5)),tx=T.lerp(1500,720,q);
  T.view(g,g=>{
    T.sun(g,880,T.lerp(700,470,T.eo(T.prog(l,0,2.4))),76,{t,c:'amber'});
    T.cloud(g,250+l*16,560,240);T.cloud(g,640+l*10,640,160,{a:.7});
    T.ground(g,GY);
    T.tower(g,215,GY,{floors:10,cols:4,cw:56,ch:58,c:'violet',lit:T.lerp(.45,.2,T.prog(l,0,2.6)),seed:4});
    T.tree(g,470,GY,380,{kind:'leaf',t});
    T.lamp(g,590,GY,430,{on:1-T.prog(l,.5,1)});
    T.truck(g,tx,GY,640,{c:'blue',label:'ПЕРЕЕЗД',t:(1500-tx)/260,lights:1});
  },{z:T.lerp(1,1.05,S.p),fx:560,fy:900});
  T.spaced(g,'07:00',540,400,{size:46,align:'center',color:'amber',weight:700,a:T.vis(l,.3,S.len-.1)});
  head(g,t,S,['Семь утра.','Фургон у подъезда.']);
}

// 2. Грузчики в синих куртках выносят коробки к фургону, камера идёт за ними
function s2(g,t,S){const l=S.l,w=T.prog(l,0,S.len);
  T.view(g,g=>{
    T.cloud(g,820,420,220,{a:.6});T.flock(g,t,700,450,3,{rx:160,ry:40,s:46});
    T.ground(g,GY,{x0:-200,x1:1300});
    T.tower(g,90,GY,{floors:10,cols:4,cw:56,ch:58,c:'violet',lit:.25,seed:4});
    g.beginPath();T.rr(g,150,GY-190,100,190,8);T.paint(g,'amber',{fa:.3});          // дверь подъезда
    [[600,GY-14,150,118],[760,GY-14,150,118],[680,GY-132,150,118]].forEach(([x,y,w,h])=>T.box(g,x,y,w,h,{glow:false}));
    T.truck(g,840,GY,600,{c:'blue',label:'ПЕРЕЕЗД',open:T.eo(T.prog(l,0,.5)),lights:.4});
    T.person(g,T.lerp(250,520,w),GY,Object.assign({h:430,pose:'walk',item:'box',cap:'amber',t},MOVER));
    T.person(g,T.lerp(60,330,w),GY,Object.assign({h:420,pose:'walk',item:'box',t,ph:2.1,skin:T.SKIN[2]},MOVER));
  },{z:1.03,fx:T.lerp(470,600,T.eio(w)),fy:900,cx:540});
  head(g,t,S,['Грузчики','в синих куртках.'],{acc:{1:1}});
}

// 3. Тридцать коробок встают в кузов одна за другой, счётчик равен числу коробок
function s3(g,t,S){const l=S.l,COLS=6,ROWS=5,BW=132,BH=112,X0=540-(COLS*140-8)/2,B0=GY-40;let n=0;
  T.view(g,g=>{
    T.card(g,90,470,900,680,{edge:'blue',a:T.eo(T.prog(l,0,.3))});
    for(let i=0;i<COLS*ROWS;i++){const r=Math.floor(i/COLS),c=i%COLS,t0=.15+i*.055,p=T.eo5(T.prog(l,t0,t0+.25));if(p<=0)continue;if(p>=1)n++;
      T.box(g,X0+c*140+BW/2,B0-r*120-(1-p)*140,BW,BH,{a:p,glow:false,tape:i%7===3?'cyan':i%5===1?'pink':'#E8D2A8'});}
  },{z:T.lerp(1.04,1,T.eo(T.prog(l,0,2.8))),fx:540,fy:800});
  T.mono(g,String(n),540,425,{size:96,align:'center',weight:700,color:'amber'});
  head(g,t,S,['Тридцать коробок.']);
}

// 4. Крупно: кот Барсик выглядывает из открытой коробки, грузчик показывает на него
function s4(g,t,S){const l=S.l,up=T.back(T.prog(l,.35,.8)),z=T.lerp(1,1.45,T.eio(T.prog(l,.2,2.2)));
  T.view(g,g=>{
    T.ground(g,GY);
    T.box(g,420,GY,250,200,{label:'КНИГИ'});T.box(g,420,GY-200,210,160,{glow:false});
    T.cat(g,770,GY-290+150-up*120,330,{c:CAT,pose:'sit',t});
    T.box(g,770,GY,400,290,{open:1,fa:.85});
    T.person(g,150,GY,Object.assign({h:440,pose:'point',mouth:T.prog(l,.6,.9)*.7,t},MOVER));
  },{z,fx:T.lerp(540,700,T.prog(z,1,1.45)),fy:900,cx:540,clip:[290,1240]});
  head(g,t,S,['Кот Барсик','в коробке.'],{acc:{0:1}});
}

// 5. Фургон едет через весь город: дома и фонари уходят назад, впереди красная машина
function s5(g,t,S){const l=S.l,off=l*300,bump=Math.abs(Math.sin(t*9))*3;
  T.view(g,g=>{
    T.cloud(g,880-l*20,420,240,{a:.6});T.cloud(g,260-l*14,520,180,{a:.5});
    T.ground(g,GY);
    for(let i=0;i<7;i++){const x=((i*330-off*.6)%2310+2310)%2310-260,f=6+(i*5)%6;if(x<-200||x>1280)continue;
      T.tower(g,x,GY-40,{floors:f,cols:3,cw:56,ch:56,c:['violet','blue','cyan'][i%3],lit:.3,seed:i+2,a:.85});}
    g.fillStyle='rgba(240,240,248,.45)';for(let k=-1;k<9;k++){const x=((k*160-off*1.8)%1600+1600)%1600-160;g.fillRect(x,GY+26,80,5);}
    for(let k=0;k<4;k++){const x=((k*420-off*1.8)%1680+1680)%1680-200;if(x>1160)continue;T.lamp(g,x,GY,420,{on:0});}
    T.car(g,T.lerp(1180,960,T.eo(T.prog(l,0,1.2)))+Math.sin(l*1.3)*20,GY,380,{c:'red',t:t*1.2});
    T.truck(g,460,GY-bump,640,{c:'blue',label:'ПЕРЕЕЗД',t,lights:1});
  },{z:T.lerp(1,1.05,S.p),fx:540,fy:900});
  head(g,t,S,['Через весь город.']);
}

// 6. Мимо парка: фургон за деревьями, впереди гуляют с двумя собаками
function s6(g,t,S){const l=S.l,w=T.prog(l,0,S.len);
  T.view(g,g=>{
    T.flock(g,t,560,440,4,{rx:280,ry:60,s:50});
    T.ground(g,990,{a:.5});
    T.truck(g,T.lerp(1350,-250,w),990,420,{c:'blue',t:t*1.3,a:.85});
    T.tree(g,170,GY,560,{kind:'oak',t});T.tree(g,560,GY,440,{kind:'leaf',t});T.tree(g,930,GY,520,{kind:'pine',t});
    T.ground(g,GY);T.grass(g,0,1080,GY,{t});
    const wx=T.lerp(230,380,w),wo=T.person(g,wx,GY,{h:420,pose:'walk',top:'pink',hs:'long',t});
    T.dog(g,wx+170,GY,200,{c:'ginger',pose:'walk',t,collar:'cyan'});
    const mx=T.lerp(860,740,w),mo=T.person(g,mx,GY,{h:440,pose:'walk',dir:-1,top:'green',cap:'violet',t,ph:1});
    T.dog(g,mx-160,GY,170,{c:'#ECECF4',pose:'walk',dir:-1,t:t+.3});
    g.strokeStyle=C.cyan;g.lineWidth=2.5;g.beginPath();g.moveTo(wo.hand[0],wo.hand[1]);g.quadraticCurveTo(wx+120,GY-60,wx+170+56,GY-112);
    g.moveTo(mo.hand[0],mo.hand[1]);g.quadraticCurveTo(mx-110,GY-50,mx-160-46,GY-95);g.stroke();
  },{z:T.lerp(1,1.05,S.p),fx:540,fy:900});
  head(g,t,S,['Мимо парка.','Гуляют собаки.']);
}

// 7. Через мост над рекой: фургон по мосту, внизу катер с рыбаком
function s7(g,t,S){const l=S.l,w=T.prog(l,0,S.len),tx=T.lerp(-120,820,T.eio(w)),DY=880;
  T.view(g,g=>{
    T.sun(g,860,540,64,{t,c:'orange'});T.flock(g,t,380,450,3,{rx:150,ry:40,s:44});
    T.sea(g,t,1040,{h:170,c:'blue',glint:860});
    for(let i=0;i<4;i++){const x=-60+i*400;g.beginPath();g.moveTo(x,DY+28);g.quadraticCurveTo(x+200,DY+250,x+400,DY+28);T.paint(g,'cyan',{fa:0});
      g.beginPath();g.rect(x-14,DY+28,28,1040-DY-28);T.paint(g,'cyan',{fa:.2});}
    g.beginPath();g.rect(-60,DY,1200,28);T.paint(g,'cyan',{fa:.35});
    g.strokeStyle=T.hexA('cyan',.6);g.lineWidth=2;g.beginPath();g.moveTo(-60,DY-60);g.lineTo(1140,DY-60);for(let x=-40;x<1140;x+=70){g.moveTo(x,DY);g.lineTo(x,DY-60);}g.stroke();
    T.boat(g,500+l*24,1095,300,{c:'orange',motor:true,run:.6,crew:[{top:'amber',pose:'wave'}],t});   // катер перед опорами
    T.truck(g,tx,DY,520,{c:'blue',label:'ПЕРЕЕЗД',t:t*1.2,lights:1});
  },{z:T.lerp(1,1.05,S.p),fx:T.lerp(480,620,T.eio(w)),fy:900,cx:540});
  head(g,t,S,['Через мост','над рекой.']);
}

// 8. Новый дом: жёлтый, с яблоней в саду; семья машет
function s8(g,t,S){const l=S.l,tg=T.eo(T.prog(l,.9,1.5));
  T.view(g,g=>{
    T.sun(g,880,430,70,{t});T.cloud(g,320,450,220,{a:.6});
    T.ground(g,GY);T.grass(g,0,1080,GY,{t});
    T.house(g,390,GY,520,600,{c:'yellow',roof:'orange',door:'yellow'});
    if(tg>0)T.tree(g,870,GY,520*tg,{kind:'leaf',fruit:'red',t});
    T.person(g,250,GY,{h:440,pose:'wave',top:'green',t});
    T.person(g,420,GY,{h:420,pose:'wave',top:'pink',hs:'long',t:t+.4,skin:T.SKIN[1]});
    T.person(g,580,GY,{h:440,age:'kid',pose:'cheer',top:'cyan',t});
    T.cat(g,700,GY,150,{c:CAT,pose:'sit',t});
  },{z:T.lerp(1,1.05,S.p),fx:540,fy:900});
  head(g,t,S,['Жёлтый дом','с садом.'],{acc:{1:1}});
}

// 9. Соседи помогают нести коробки к дому
function s9(g,t,S){const l=S.l,w=T.prog(l,0,S.len);
  T.view(g,g=>{
    T.cloud(g,260,430,220,{a:.6});T.cloud(g,620,520,160,{a:.5});T.flock(g,t,420,420,3,{rx:140,ry:40,s:44});
    T.ground(g,GY);
    T.house(g,880,GY,460,560,{c:'yellow',roof:'orange'});
    [[{top:'cyan',hs:'long'},440,0],[{top:'orange',cap:'violet'},430,1.3],[{top:'violet',skin:T.SKIN[3]},420,2.6]].forEach(([o,h,ph],i)=>
      T.person(g,T.lerp(110,300,w)+i*190,GY,Object.assign({h,pose:'walk',item:'box',t,ph},o)));
    T.person(g,T.lerp(30,140,w),GY,{h:440,age:'kid',pose:'walk',item:'box',top:'green',t,ph:.7});
    T.dog(g,700,GY,150,{c:'#ECECF4',pose:'sit',t});
  },{z:T.lerp(1,1.05,S.p),fx:T.lerp(500,580,w),fy:900,cx:540});
  head(g,t,S,['Соседи','помогают.']);
}

// 10. Вечер: зажигаются окна, фонари и гирлянда над крыльцом, проступают звёзды
function s10(g,t,S){const l=S.l,on=T.prog(l,.5,1.5);
  T.view(g,g=>{
    T.stars(g,t,70,330,1010,700,{n:34,seed:9,p:T.prog(l,0,2)});T.moon(g,860,440,60);
    T.ground(g,GY);
    T.tree(g,130,GY,420,{kind:'pine',t,c:'teal'});
    T.house(g,540,GY,560,620,{c:'yellow',roof:'orange',lit:on});
    T.garland(g,240,800,840,800,{on:T.prog(l,.9,2),sag:46,n:12,t});
    T.lamp(g,920,GY,440,{on:T.prog(l,.7,1.1)});
    T.cat(g,700,GY,140,{c:CAT,pose:'walk',t});
  },{z:T.lerp(1,1.06,S.p),fx:540,fy:900});
  head(g,t,S,['Вечером','свет в окнах.']);
}

// 11. Финал: камера подъезжает к окну, на подоконнике спит кот, спокойные 2 с
function s11(g,t,S){const l=S.l,z=T.lerp(1,1.35,T.eio(T.prog(l,0,2.2)));
  T.view(g,g=>{
    T.stars(g,t,70,330,1010,560,{n:24,seed:3});T.moon(g,780,440,48);
    g.beginPath();g.rect(120,560,840,500);T.paint(g,'yellow',{fa:.1,lw:0,grad:[560,1060]});     // стена жёлтого дома
    T.glow(g,540,800,300,'#FFB347',.35);
    g.beginPath();T.rr(g,300,620,480,360,10);g.fillStyle=T.hexA('#FFB347',.16);g.fill();g.strokeStyle=C.yellow;g.lineWidth=3;g.stroke();
    g.beginPath();g.moveTo(540,620);g.lineTo(540,980);g.moveTo(300,800);g.lineTo(780,800);g.strokeStyle=T.hexA('yellow',.6);g.lineWidth=2.5;g.stroke();
    [[300,1],[780,-1]].forEach(([x,d])=>{g.beginPath();g.moveTo(x,620);g.quadraticCurveTo(x+d*70,760,x+d*30,960);g.lineTo(x,960);g.closePath();T.paint(g,'pink',{fa:.3});});
    g.beginPath();g.rect(270,980,540,22);T.paint(g,'yellow',{fa:.35});
    T.cat(g,560,980,280,{c:CAT,pose:'sleep',t});
    const zz=(l*.8)%1;g.globalAlpha=T.vis(l,.8,null)*(1-zz);T.mono(g,'z',650+zz*30,900-zz*70,{size:40,color:'ink'});g.globalAlpha=1;
  },{z,fx:540,fy:T.lerp(900,860,T.prog(z,1,1.35)),cy:900,clip:[0,1240]});
  head(g,t,S,['Новый дом.','Кот уже спит.'],{acc:{0:1}});
}

const SC=[s0,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10,s11];

function sound(s){const P=(t,n,v,p)=>s.play(t,n,v,p?{pitch:p}:undefined);
  T.cutSounds(s,CUTS,{vol:.12});
  P(.15,'drop',.12);P(.3,'pop_soft',.1);P(.7,'woodblock',.1);P(.95,'pop_high',.12);        // 0 коробки, кот
  P(3.0,'drop',.08);P(4.2,'woodblock',.1,.9);                                          // 1 фургон, утро
  P(5.75,'toggle_on',.1);P(6.4,'wood',.09);                                            // 2 двери, шаги
  for(let i=0;i<4;i++)P(8.75+i*.45,'tick',.08,1+i*.05);P(10.5,'counter',.09);                                // 3 коробки встают
  P(11.85,'pop_high',.12);P(12.3,'bubble',.1);                                                               // 4 кот выглянул
  P(14.2,'drop',.08,.8);                                                                  // 5 едем
  P(17.4,'pop_soft',.09);                                                               // 6 парк
  P(20.3,'wood',.09);                                                                 // 7 мост
  P(23.3,'sparkle',.1);P(24.0,'pop_high',.1);                                         // 8 дом, сад
  P(26.4,'wood',.09);P(27.4,'woodblock',.09);                                                                // 9 соседи
  P(29.6,'toggle_on',.1);P(30.0,'sparkle',.1);                                     // 10 свет
  P(33.4,'success',.12);                                                           // 11 финал
}
