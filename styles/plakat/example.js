// video.js: «Маяк и его смотритель», стиль PLK (плакат-эссе). 12 сцен, ~34 с.
// Каждая сцена: кикер и заголовок сверху (y 280-560), под ними крупная иллюстрация до земли y 1560 (маяк, смотритель, пёс, лодка, корабль, посёлок).
// Сквозной герой из темы: смотритель в жёлтой куртке и рыжий пёс. Склейки CUTS = начала фраз и ключевые слова (свой текст: свои числа).
const P=PLK,C=P.C,pr=P.prog,eo=P.easeOut5,lerp=P.lerp;
const CUTS=[0,3.0,5.8,8.6,11.2,14.0,16.6,19.4,22.2,25.0,27.8,30.6];
const BGS=["dark","dark","paper","paper","paper","paper","paper","dark","dark","dark","paper","red"];
const TR=[null,"glitch","stairs","glitch","glitch","glitch","glitch","stairs","glitch","glitch","stairs","red"];
const CH=["01 - МАЯК","02 - ОГОНЬ","03 - УТРО","04 - ДРУЗЬЯ","05 - ЛОДКА","06 - ПОСЁЛОК","07 - СТУПЕНИ","08 - ШТОРМ","09 - КОРАБЛЬ","10 - НОЧЬ","11 - ЖУРНАЛ","12 - СВЕТ"];
const GY=1560; // земля почти во всех сценах
const KEEP={body:C.yellow,legs:"#2B3A55",hat:"cap",hatCol:C.ink,hair:C.hairGray}; // смотритель: жёлтая куртка, тёмная кепка
const DOG={col:C.ginger};
const A=(lt,a,d)=>eo(pr(lt,a,a+(d||0.5)));                       // появление 0..1
const pop=(lt,a)=>lt<a?0:Math.min(P.spring((lt-a)*2.2),1.1);      // пружина масштаба
function grow(g,x,y,s,fn){if(s<=0.01)return;g.save();g.translate(x,y);g.scale(s,s);g.translate(-x,-y);fn();g.restore();}
function ground(g,col){g.fillStyle=col||"rgba(40,36,32,0.10)";g.fillRect(0,GY,1080,130);P.rule(g,60,1020,GY,1,col?P.shade(col,0.2):"rgba(40,36,32,0.5)",3);}
function bench(g,x0,x1,y){g.fillStyle="#6B4A2E";g.fillRect(x0,y-14,x1-x0,14);g.fillRect(x0+20,y,12,GY-y);g.fillRect(x1-32,y,12,GY-y);}

// 1. Хук: ночь, огромный маяк на скале, луч обходит море, чайки, заголовок по словам
function s0(g,lt){
  P.stars(g,lt,{y1:1100,n:60});P.moon(g,190,250,46);
  P.sea(g,lt,{y0:1300,y1:1690,fill:"#11162A"});
  P.rocks(g,520,1080,1330,{h:170});
  P.lighthouse(g,800,1310,{h:1000,on:A(lt,0.25,0.4),lt,beamLen:1100});
  P.birds(g,lt,{n:5,cx:430,cy:1000,rx:260,ry:70,s:38});
  P.kicker(g,"НА КРАЮ ЗЕМЛИ",{x:100,y:330,size:30,lt,t0:0.1});
  P.head(g,"МАЯК.",{x:80,y:600,size:230,lt,t0:0.2});                         // «Маяк»@0.2
  P.quote(g,"и его смотритель",{x:80,y:740,size:76,italic:1,acc:["смотритель"],lt,t0:1.1,step:0.15}); // «смотритель»@1.3
}

// 2. Крупный план: смотритель на галерее зажигает фонарь (рисуем верх маяка в 2,6 раза крупнее)
function s1(g,lt){
  P.stars(g,lt,{y1:1300,n:70,seed:4});P.moon(g,930,760,40,{phase:0.3});
  g.save();g.beginPath();g.rect(0,0,1080,1690);g.clip();
  const L=P.lighthouse(g,560,3190,{h:2600,on:A(lt,0.9,0.35),lt:lt+1.1,beamLen:900});  // галерея на y≈1190
  P.person(g,790,1196,Object.assign({h:420,pose:"hold",item:"lantern",t:lt,flip:true},KEEP));  // смотритель 420 px
  g.restore();
  P.head(g,"СМОТРИТЕЛЬ",{x:80,y:420,size:170,lt,t0:0.1});
  P.kicker(g,"КАЖДЫЙ ВЕЧЕР",{x:100,y:280,size:28,col:C.gold,lt,t0:0.05});
}

// 3. Утро: дом у маяка, смотритель выходит, пёс бежит впереди, солнце встаёт
function s2(g,lt){
  P.sun(g,500,900,90,{col:C.yellow,rays:12,lt});P.cloud(g,640,760,{s:0.9});
  P.lighthouse(g,830,GY,{h:1060,on:0,beam:0});
  P.building(g,90,GY,{kind:"house",w:380,h:330,lit:0,roof:C.red});
  ground(g);P.grass(g,60,1020,GY,{h:22});
  const x=lerp(330,560,eo(pr(lt,0.4,2.4)));
  P.person(g,x,GY,Object.assign({h:340,pose:"walk",t:lt},KEEP));
  P.dog(g,x+200,GY,Object.assign({s:200,pose:"walk",t:lt},DOG));
  P.birds(g,lt,{n:3,cx:620,cy:640,rx:150,ry:40,s:32,col:C.ink});
  P.kicker(g,"06:00 · УТРО",{x:100,y:280,size:30,col:C.ink,lt,t0:0.1});
  P.head(g,"УТРО|У МАЯКА",{x:80,y:420,size:150,col:C.ink,acc:["МАЯКА"],lt,t0:0.2});
}

// 4. Друзья: смотритель на скамье, рыжий пёс сидит рядом, чайки кружат (крупный план)
function s3(g,lt){
  P.sun(g,860,700,70,{col:C.orange});
  P.birds(g,lt,{n:5,cx:620,cy:860,rx:300,ry:80,s:44,col:C.ink});
  ground(g);
  bench(g,120,520,GY-150);
  P.person(g,300,GY-12,Object.assign({h:560,pose:"sit",t:lt},KEEP));          // сидит: 560 px
  grow(g,760,GY,pop(lt,0.6),()=>P.dog(g,760,GY,Object.assign({s:330,pose:"sit",t:lt,flip:true},DOG)));  // «пёс»@0.6
  P.kicker(g,"ДВА ДРУГА",{x:100,y:280,size:30,col:C.ink,lt,t0:0.1});
  P.head(g,"ПЁС|И ЧАЙКИ",{x:80,y:420,size:160,col:C.ink,acc:["ПЁС"],lt,t0:0.3});
}

// 5. Лодка: смотритель с псом гребёт к посёлку, маяк остаётся позади
function s4(g,lt){
  P.sun(g,880,780,60,{col:C.yellow});
  P.rocks(g,40,420,1190,{h:120});P.lighthouse(g,220,1150,{h:520,on:0,beam:0});
  P.sea(g,lt,{y0:1180,y1:1690,fill:C.sky,col:"rgba(255,255,255,0.45)"});
  const bx=lerp(380,700,eo(pr(lt,0,2.8))),by=1430,oar=Math.sin(lt*4);
  g.strokeStyle="#6B4A2E";g.lineWidth=10;g.lineCap="round";g.beginPath();g.moveTo(bx-60,by-90);g.lineTo(bx-60-110*Math.cos(oar*0.6),by+30);g.stroke();
  P.boat(g,bx,by,{w:620,kind:"row",col:C.blue,t:lt,crew:[Object.assign({pose:"sit",t:lt},KEEP)],crewH:330,wake:0.8});
  P.dog(g,bx+150,by-22,Object.assign({s:150,pose:"sit",t:lt},DOG));
  P.bird(g,lerp(900,600,pr(lt,0,2.8)),900,{s:44,t:lt});
  P.kicker(g,"РАЗ В НЕДЕЛЮ",{x:100,y:280,size:30,col:C.ink,lt,t0:0.1});
  P.head(g,"ЛОДКА|ЗА ПОЧТОЙ",{x:80,y:420,size:150,col:C.ink,acc:["ПОЧТОЙ"],lt,t0:0.2});
}

// 6. Посёлок: почта, дома, жёлтый автобус подъезжает, почтальон отдаёт посылку
function s5(g,lt){
  P.cloud(g,300,800,{s:1});P.cloud(g,820,740,{s:0.7});
  P.building(g,620,GY,{kind:"tower",w:400,h:640,floors:6,cols:4,col:C.stone});
  P.building(g,80,GY,{kind:"shop",w:420,h:480,sign:"ПОЧТА",awning:C.blue});
  P.tree(g,560,GY,{h:360,t:lt});
  ground(g);
  P.bus(g,lerp(1400,800,eo(pr(lt,0.3,1.6))),GY,{w:520,col:C.yellow,num:"7",t:lt,heads:[C.ink,null,C.brown,null,C.hairDark,null]}); // «автобус»@0.3
  P.person(g,190,GY,{h:320,pose:"hold",item:"box",itemCol:"#C9A273",body:C.blue,hair:C.hairDark,hairStyle:"bun",skirt:1,t:lt});
  P.person(g,380,GY,Object.assign({h:340,item:"bag",itemCol:"#8A6A48",flip:true,t:lt},KEEP));
  P.dog(g,520,GY,Object.assign({s:150,pose:"sit",t:lt},DOG));
  P.kicker(g,"ПОСЁЛОК",{x:100,y:280,size:30,col:C.ink,lt,t0:0.1});
  P.head(g,"ПИСЬМА|И ХЛЕБ",{x:80,y:420,size:150,col:C.ink,acc:["ХЛЕБ"],lt,t0:0.2});
}

// 7. 142 ступени: разрез башни, смотритель поднимается с фонарём, контурный счётчик ступеней
const ST0=[300,1540],ST1=[760,930],NST=14;
function s6(g,lt){
  const p=pr(lt,0.3,2.6),n=Math.round(lerp(0,142,eo(p)));
  P.outlineNum(g,String(n).padStart(3,"0"),{x:1010,y:1560,size:430,align:"right",a:A(lt,0,0.4)});
  g.fillStyle="rgba(40,36,32,0.07)";g.fillRect(250,700,580,GY-700);
  g.fillStyle="#8C847A";g.fillRect(230,700,26,GY-700);g.fillRect(824,700,26,GY-700);
  g.fillStyle="#2B2A31";for(const y of [860,1130,1400])g.fillRect(830,y,20,70);
  const dx=(ST1[0]-ST0[0])/NST,dy=(ST1[1]-ST0[1])/NST;g.fillStyle=C.red;g.beginPath();g.moveTo(ST0[0],GY);
  for(let i=0;i<NST;i++){g.lineTo(ST0[0]+i*dx,ST0[1]+i*dy);g.lineTo(ST0[0]+(i+1)*dx,ST0[1]+i*dy);}g.lineTo(ST1[0],ST1[1]);g.lineTo(ST1[0],ST1[1]+40);g.lineTo(ST0[0]+40,GY);g.closePath();g.fill();
  const k=Math.min(NST-1,Math.floor(eo(p)*NST)),fx=ST0[0]+(k+0.5)*dx,fy=ST0[1]+k*dy;
  P.person(g,fx,fy,Object.assign({h:300,pose:"walk",item:"lantern",t:lt},KEEP));
  ground(g);
  P.mono(g,"СТУПЕНЬ "+String(n).padStart(3,"0"),{x:1000,y:1630,size:22,align:"right",step:0,col:"#6E6A72"});
  P.head(g,"142|СТУПЕНИ",{x:80,y:420,size:160,col:C.ink,acc:["142"],lt,t0:0.15});
}

// 8. Шторм: дождь, волны, маяк светит кораблю, вспышка молнии
function s7(g,lt){
  P.rain(g,lt,{n:80,a:0.4});
  if(lt>1.2&&lt<1.4){g.fillStyle="rgba(238,229,218,0.25)";g.fillRect(0,0,1080,1690);}
  P.rocks(g,40,460,1360,{h:200});
  P.lighthouse(g,240,1340,{h:760,lt:lt+0.4,beamLen:1000});
  P.waves(g,lt,{y:1330,amp:70,len:300,speed:90,col:"#1C2238"});
  P.ship(g,820,1420,{w:520,t:lt*2.2,lit:0.7});
  P.waves(g,lt,{y:1500,amp:90,len:360,speed:140,col:"#141A2E",phase:2});
  P.kicker(g,"НОЯБРЬ · НОЧЬ",{x:100,y:280,size:30,lt,t0:0.1});
  P.head(g,"ШТОРМ.",{x:80,y:440,size:200,lt,t0:0.15});
}

// 9. Корабль крупно: команда машет, луч скользит по борту, камера оседает
function s8(g,lt){
  P.camera(g,lt,{z:lerp(1.12,1,eo(pr(lt,0,1.4))),fx:560,fy:1300});
  P.rain(g,lt,{n:40,a:0.25,seed:3});
  P.glow(g,0,700,420,0.5*A(lt,0.2,0.6),"rgba(234,201,132,1)");
  P.waves(g,lt,{y:1380,amp:50,len:320,speed:70,col:"#1C2238"});
  P.ship(g,560,1450,{w:900,t:lt,lit:1,crew:[{pose:"wave",body:C.orange},{pose:"wave",body:C.red,flip:true},{pose:"stand",body:C.orange}],crewH:150});
  P.waves(g,lt,{y:1540,amp:60,len:380,speed:110,col:"#141A2E",phase:1.3});
  P.camEnd(g);
  P.head(g,"КОРАБЛЬ|ВИДИТ СВЕТ",{x:80,y:420,size:150,acc:["СВЕТ"],accCol:C.gold,lt,t0:0.15});
}

// 10. Ночь: цитата антиквой, смотритель у окна с фонарём, пёс спит у ног
function s9(g,lt){
  P.quote(g,"Маяк светит тем, кого смотритель никогда не увидит.",{x:540,y:420,w:900,size:64,align:"center",acc:["никогда"],lt,t0:0.2,step:0.1});
  g.fillStyle="#141A2E";g.fillRect(560,840,400,440);P.stars(g,lt,{x0:580,x1:940,y0:860,y1:1260,n:14,seed:9});P.moon(g,860,940,34);
  g.fillStyle="#3A3942";g.fillRect(552,832,416,16);g.fillRect(552,1272,416,16);g.fillRect(552,832,16,456);g.fillRect(952,832,16,456);g.fillRect(752,832,16,456);g.fillRect(552,1052,416,14);
  ground(g,"#1A1A24");
  g.fillStyle="#6B4A2E";g.fillRect(250,GY-140,220,18);g.fillRect(260,GY-122,14,122);g.fillRect(446,GY-122,14,122);
  P.person(g,360,GY,Object.assign({h:500,pose:"sit",item:"lantern",t:lt},KEEP));  // сидит с фонарём
  grow(g,720,GY,A(lt,0.8,0.4),()=>P.dog(g,720,GY,Object.assign({s:280,pose:"sleep",t:lt},DOG)));
}

// 11. Утро после шторма: доска-журнал пишется по буквам, смотритель с книгой, пёс
function s10(g,lt){
  P.sun(g,900,640,70,{col:C.yellow,rays:10,lt});
  P.board(g,100,700,{w:560,h:380,title:"ЖУРНАЛ МАЯКА",lines:["Шторм: 9 баллов","Корабль прошёл","Огонь горел"],size:46,lt,t0:0.3,step:0.025});
  ground(g);P.grass(g,60,1020,GY,{h:20});
  P.person(g,850,GY,Object.assign({h:440,pose:"hold",item:"book",t:lt,flip:true},KEEP));
  P.dog(g,640,GY,Object.assign({s:220,pose:"sit",t:lt},DOG));
  P.head(g,"ШТОРМ|ПРОШЁЛ.",{x:80,y:420,size:150,col:C.ink,lt,t0:0.1});
}

// 12. Финал на красном: маяк тушью и кремом, смотритель машет, пёс рядом
function s11(g,lt){
  P.lighthouse(g,790,1600,{h:1000,col:C.ink,stripe:C.cream,roof:C.ink,lt,beamCol:C.cream,beamLen:700});
  P.rocks(g,560,1080,1610,{h:90,col:"#8E211B"});
  P.person(g,480,1600,Object.assign({h:320,pose:"wave",t:lt},KEEP));
  P.dog(g,330,1600,Object.assign({s:180,pose:"sit",t:lt},DOG));
  P.head(g,"СВЕТ|ГОРИТ.",{x:80,y:420,size:210,col:C.cream,lt,t0:0.15});
  P.quote(g,"Пока есть тот, кто его зажигает.",{x:80,y:1080,w:480,size:52,italic:1,col:C.ink,lt,t0:1.0,step:0.12});
}

let GL_=null;
function glitchList(){if(GL_)return GL_;GL_=[];TR.forEach((k,i)=>{if(k==="glitch")GL_.push({at:CUTS[i],dur:0.3});});return GL_;}
const SC=[s0,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10,s11];
function draw(t,k){
  const g=k.g,{i,lt}=P.scene(t,CUTS),j=Math.min(i,SC.length-1),kind=BGS[j];
  P.bg(g,kind);
  P.withGlitch(g,t,glitchList(),kind,()=>{P.camera(g,lt);SC[j](g,lt,k);P.camEnd(g);});
  P.stairs(g,t,CUTS[2],"dark","paper");
  P.stairs(g,t,CUTS[7],"paper","dark",{dir:1});
  P.stairs(g,t,CUTS[10],"dark","paper");
  P.iris(g,t,CUTS[11],{toRed:1});
  P.hud(g,t,{theme:kind,label:"МАЯК / ОЧЕРК",chapter:CH[j],dur:k.duration});
}

function sound(s){
  PLK.cutSounds(s,CUTS,TR,0.13);
  const E=[
    [0,0.2,"woodblock",.13,0.7],[0,0.3,"sparkle",.07],[0,1.2,"kalimba",.1,0.8],
    [1,0.1,"woodblock",.12,0.8],[1,0.9,"sparkle",.09],
    [2,0.2,"woodblock",.12,0.9],[2,0.5,"pop_soft",.08],
    [3,0.3,"wood",.12,0.9],[3,0.6,"pop_high",.08],
    [4,0.2,"woodblock",.12,0.8],[4,0.8,"bubble",.07],
    [5,0.3,"pop_soft",.08],[5,1.5,"pop_high",.08],
    [6,0.15,"woodblock",.12,0.8],[6,0.4,"odometer",.08],
    [7,0.15,"wood",.14,0.6],[7,1.2,"drop",.12],
    [8,0.15,"woodblock",.12,0.75],[8,0.6,"pop_soft",.08],
    [9,0.2,"kalimba",.1,0.7],[9,0.8,"pop_soft",.06],
    [10,0.3,"type",.08],[10,1.0,"woodblock",.12,0.9],
    [11,0.15,"woodblock",.16,0.7],[11,0.6,"woodblock",.16,0.6],[11,1.0,"success3",.12],[11,1.6,"fanfare_soft",.1]];
  for(const e of E){const t=CUTS[e[0]]+e[1];if(t<s.duration)s.play(t,e[2],e[3],{pitch:e[4]||1});}
}
