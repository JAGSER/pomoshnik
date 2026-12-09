// video.js: «Доставка цветов: от теплицы до двери», через библиотеку SAAS.
// Сквозной герой: букет из 15 роз (теплица → флорист → курьер → покупательница → ваза на окне). Кот на окне в доме покупательницы.
// Композиция каждой сцены одна: stage() рисует фон, картинку y ≈ 560–1660 с камерой внутри, интерфейс поверх и заголовок последним.
const {C,MONO,FT,stage,ground,person,house,tower,shop,tree,grass,car,bus,bike,dog,cat,bird,flock,sun,moon,stars,cloud,lamp,phone,sky,
tag,chip,steps,btn,card,Tr,rr,disc,ell,seg,poly,gsh,mix,dark,light,rgba,prog,eo,eio,back,lerp,clamp,countInt,rub,play,sfx,cutSounds}=SAAS;
const GY=1480;                       // земля в картинке (px кадра): люди стоят на GY…GY+70
const ROSE='#E8456B',LEAF='#2FA36B';
const BUYER={h:370,dress:'#9A80F8',hair:'#6A4326',hs:'long',skin:'#F2C6A2'};          // покупательница
const COUR={shirt:'#F2A324',cap:'#5B2EEB',pants:'#2A2250',bag:'#F2A324'};              // курьер в оранжевом
const FLOR={h:370,shirt:'#34C77B',apron:'#FFFFFF',hair:'#B0602E',hs:'bun',skin:'#F6D3BA'}; // флорист
const TR1={type:'circle',x:540,y:400,r:70};

// ---------- свои предметы темы (плоская заливка, блик сверху, мягкая тень gsh)
function rose(g,x,y,r,col=ROSE){disc(g,x,y,r,col);disc(g,x+r*0.1,y+r*0.08,r*0.64,dark(col,0.12));disc(g,x+r*0.04,y+r*0.02,r*0.34,dark(col,0.3));ell(g,x-r*0.3,y-r*0.46,r*0.34,r*0.16,light(col,0.35),-0.5);}
// bouquet: (x,y) точка хвата (рука), s высота; o.n роз (до 15), o.ribbon 0..1 бант, o.wrap цвет обёртки, o.card открытка
const BQ=[];for(let i=0;i<8;i++){const a=Math.PI*(1.06+i*0.88/7);BQ.push([Math.cos(a)*0.34,-0.6+Math.sin(a)*0.3]);}
for(let i=0;i<5;i++){const a=Math.PI*(1.15+i*0.7/4);BQ.push([Math.cos(a)*0.19,-0.64+Math.sin(a)*0.17]);}BQ.push([-0.07,-0.66],[0.08,-0.64]);BQ.sort((a,b)=>a[1]-b[1]); // 15 роз куполом
function bouquet(g,x,y,s,o={}){const n=o.n==null?15:Math.round(o.n),rb=Math.round((o.ribbon==null?1:o.ribbon)*8)/8,cd=Math.round((o.card||0)*8)/8;
SAAS.still(g,'bq'+s+'|'+n+'|'+rb+'|'+cd+(o.col||'')+(o.wrap||''),x-s*0.6,y-s*1.08,s*1.2,s*1.42,g=>bouquetRaw(g,x,y,s,Object.assign({},o,{n,ribbon:rb,card:cd})));}
function bouquetRaw(g,x,y,s,o){const n=o.n,wr=o.wrap||'#F4D9B8',rib=o.ribbon==null?1:o.ribbon;g.save();g.translate(x,y);
for(let i=0;i<7;i++){const a=-1.25+i*0.42;ell(g,Math.cos(a)*s*0.36,-s*0.62+Math.sin(a)*s*0.12,s*0.12,s*0.05,i%2?LEAF:dark(LEAF,0.15),a);}
BQ.forEach(([px,py],i)=>{const q=clamp(n-i);if(q<=0)return;seg(g,[[px*s*0.4,0],[px*s,py*s+s*0.08]],s*0.018,'#2E8A55');rose(g,px*s,py*s,s*0.085*back(q,1.8),o.col||ROSE);});
g.fillStyle=wr;g.beginPath();g.moveTo(-s*0.42,-s*0.6);g.lineTo(-s*0.07,s*0.05);g.lineTo(-s*0.05,s*0.28);g.lineTo(s*0.05,s*0.28);g.lineTo(s*0.07,s*0.05);g.lineTo(s*0.42,-s*0.6);
g.quadraticCurveTo(0,-s*0.48,-s*0.42,-s*0.6);g.fill();g.fillStyle='rgba(255,255,255,0.35)';g.beginPath();g.moveTo(-s*0.36,-s*0.56);g.lineTo(-s*0.06,0);g.lineTo(-s*0.18,-s*0.5);g.closePath();g.fill();
if(rib>0){const c=o.ribCol||'#5B2EEB',k=eo(rib);ell(g,-s*0.09*k,-s*0.02,s*0.1*k,s*0.05*k,c,-0.4);ell(g,s*0.09*k,-s*0.02,s*0.1*k,s*0.05*k,c,0.4);disc(g,0,-s*0.02,s*0.035,c);
 seg(g,[[0,0],[-s*0.06,s*0.16*k]],s*0.025,c);seg(g,[[0,0],[s*0.07,s*0.14*k]],s*0.025,c);}
if(o.card>0){const k=back(o.card,1.5);g.save();g.translate(s*0.28,-s*0.5);g.rotate(0.2);g.scale(k,k);g.fillStyle='#FFFFFF';rr(g,-s*0.1,-s*0.07,s*0.2,s*0.14,s*0.02);g.fill();
 g.strokeStyle='#E5E1F2';g.lineWidth=2;g.stroke();disc(g,-s*0.025,-s*0.008,s*0.024,ROSE);disc(g,s*0.025,-s*0.008,s*0.024,ROSE);poly(g,[[-s*0.048,0],[s*0.048,0],[0,s*0.045]],ROSE);g.restore();}
g.restore();}
// holder: человек держит предмет двумя руками у пояса: руки в точку хвата (hands в координатах «лицом вправо», dir разворачивает сам person)
function holder(g,x,y,o,k=0.27){const h=o.h||370,gy=y-h*0.5;return person(g,x,y,Object.assign({},o,{hands:[[x+h*(k-0.05),gy+h*0.03],[x+h*k,gy]]}));}
// greenhouse: теплица шириной w, высотой h (x центр, y земля): арка из стекла, внутри грядки с розами
function greenhouse(g,x,y,w,h){SAAS.still(g,'gh'+w+'x'+h,x-w*0.56,y-h-12,w*1.12,h+12+w*0.1,g=>greenhouseRaw(g,x,y,w,h));}
function greenhouseRaw(g,x,y,w,h){const x0=x-w/2,x1=x+w/2,wy=y-h*0.56,t=0;gsh(g,x,y,w*1.1,0.16);
g.save();g.beginPath();g.moveTo(x0,y);g.lineTo(x0,wy);g.ellipse(x,wy,w/2,h*0.44,0,Math.PI,0);g.lineTo(x1,y);g.closePath();g.clip();
g.fillStyle='#E4F6EC';g.fillRect(x0,y-h,w,h);
for(let r=0;r<3;r++){const ry=y-h*0.34+r*h*0.13,sc=0.75+r*0.12;g.fillStyle=dark('#7BCB9A',0.1*r);g.fillRect(x0,ry,w,h*0.06);
 for(let i=0;i<8;i++){const bx=x0+w*(0.06+i*0.125)+(r%2)*w*0.05,by=ry,bs=h*0.11*sc,sw=Math.sin(t*1.6+i+r)*bs*0.03;ell(g,bx+sw,by-bs*0.4,bs*0.75,bs*0.55,r%2?LEAF:'#38B475');
  for(let k=0;k<3;k++)rose(g,bx+sw+(k-1)*bs*0.42,by-bs*(0.62+(k%2)*0.2),bs*0.17,k===1?'#F7A3C0':ROSE);}}
g.fillStyle='rgba(255,255,255,0.22)';g.fillRect(x0,y-h,w,h);g.restore();
g.strokeStyle='#FFFFFF';g.lineWidth=Math.max(5,w*0.012);g.lineJoin='round';g.beginPath();g.moveTo(x0,y);g.lineTo(x0,wy);g.ellipse(x,wy,w/2,h*0.44,0,Math.PI,0);g.lineTo(x1,y);g.stroke();
g.lineWidth=Math.max(3,w*0.007);g.beginPath();for(let i=1;i<6;i++){const bx=x0+w*i/6,dx=(bx-x)/(w/2),top=wy-h*0.44*Math.sqrt(Math.max(0,1-dx*dx));g.moveTo(bx,y);g.lineTo(bx,top);}
g.moveTo(x0,wy);g.lineTo(x1,wy);g.stroke();g.fillStyle='rgba(255,255,255,0.4)';g.beginPath();g.ellipse(x-w*0.18,wy-h*0.28,w*0.07,h*0.05,-0.5,0,7);g.fill();
g.fillStyle='#CFEFDC';rr(g,x-w*0.07,y-h*0.36,w*0.14,h*0.36,6);g.fill();g.strokeStyle='#FFFFFF';g.lineWidth=5;g.stroke();g.fillStyle='#8C86A8';g.fillRect(x0-6,y-8,w+12,10);}
// basket: корзина с розами (x центр дна)
function basket(g,x,y,s){for(let i=0;i<7;i++)rose(g,x+(i-3)*s*0.13,y-s*0.42-(i%2)*s*0.1,s*0.1,i%3?ROSE:'#F7A3C0');
g.fillStyle='#C98A4B';g.beginPath();g.moveTo(x-s*0.48,y-s*0.42);g.lineTo(x+s*0.48,y-s*0.42);g.lineTo(x+s*0.38,y);g.lineTo(x-s*0.38,y);g.closePath();g.fill();
g.strokeStyle=dark('#C98A4B',0.25);g.lineWidth=s*0.03;for(let k=1;k<3;k++){g.beginPath();g.moveTo(x-s*0.46+k*0.03*s,y-s*0.42+k*s*0.14);g.lineTo(x+s*0.46-k*0.03*s,y-s*0.42+k*s*0.14);g.stroke();}}
// bucket: ведро с цветами у прилавка
function bucket(g,x,y,s,col){for(let i=0;i<5;i++){seg(g,[[x+(i-2)*s*0.06,y-s*0.4],[x+(i-2)*s*0.12,y-s*0.85-(i%2)*s*0.1]],s*0.03,'#2E8A55');
 ell(g,x+(i-2)*s*0.12,y-s*0.9-(i%2)*s*0.1,s*0.07,s*0.09,i%2?light(col,0.25):col);}
g.fillStyle='#B9C2D9';g.beginPath();g.moveTo(x-s*0.3,y-s*0.45);g.lineTo(x+s*0.3,y-s*0.45);g.lineTo(x+s*0.24,y);g.lineTo(x-s*0.24,y);g.closePath();g.fill();
g.fillStyle='rgba(255,255,255,0.35)';g.fillRect(x-s*0.22,y-s*0.42,s*0.08,s*0.36);}
// plant: цветок в горшке
function plant(g,x,y,s,t){for(let i=0;i<6;i++){const a=-Math.PI/2+(i-2.5)*0.38+Math.sin(t*1.3+i)*0.04;ell(g,x+Math.cos(a)*s*0.3,y-s*0.42+Math.sin(a)*s*0.32,s*0.2,s*0.07,i%2?LEAF:'#38B475',a);}
g.fillStyle='#E07A2E';g.beginPath();g.moveTo(x-s*0.2,y-s*0.36);g.lineTo(x+s*0.2,y-s*0.36);g.lineTo(x+s*0.15,y);g.lineTo(x-s*0.15,y);g.closePath();g.fill();gsh(g,x,y,s*0.5);}
// окно с небом (возвращает y подоконника)
// комната: стена = небо картинки (sky:WALL в stage), тут пол и плинтус
const WALL={top:'#F3EEFF',bot:'#F3EEFF'};
function room(g,b,o={}){g.fillStyle=o.floor||'#D8C3A5';g.fillRect(b.x-400,GY-20,b.w+800,800);
g.fillStyle='#FFFFFF';g.fillRect(b.x-400,GY-32,b.w+800,14);}
function windowBox(g,x,y,w,h,tone,fn,key){SAAS.still(g,'win'+(key||'')+tone+w+'x'+h,x-40,y-16,w+80,h+46,g=>windowRaw(g,x,y,w,h,tone,fn));return y+h;}
function windowRaw(g,x,y,w,h,tone,fn){g.fillStyle='#FFFFFF';rr(g,x-14,y-14,w+28,h+28,14);g.fill();sky(g,x,y,w,h,{tone});g.save();g.beginPath();g.rect(x,y,w,h);g.clip();if(fn)fn(g);g.restore();
g.fillStyle='#FFFFFF';g.fillRect(x+w/2-6,y,12,h);g.fillRect(x,y+h*0.42-6,w,12);g.fillStyle='#E9E4F7';rr(g,x-34,y+h,w+68,26,8);g.fill();return y+h;}
// курьер на велосипеде с букетом в корзине на руле
function courierBike(g,x,y,s,t,o={}){bike(g,x,y,s,{t,col:'#5B2EEB',rider:Object.assign({},COUR,o.rider)});const bx=x+s*0.4,by=y-s*0.58;
bouquet(g,bx,by-s*0.02,s*0.62,{n:15});g.fillStyle='#8A5A3C';rr(g,bx-s*0.17,by-s*0.08,s*0.34,s*0.2,s*0.04);g.fill();g.fillStyle='rgba(255,255,255,0.18)';rr(g,bx-s*0.17,by-s*0.08,s*0.34,s*0.05,s*0.03);g.fill();}

// 0. Хук: тёмный фон, «От теплицы до двери.»; картинка на рассвете: теплица, дорога, курьер едет с букетом, дом покупательницы
function s0(g,lt,t,S){const st=stage(g,lt,S,{dark:1,title:['От теплицы','до двери.'],key:['двери.'],delay:0.05,stagger:0.12,sky:'dawn',z:[1.14,1],zt:1.2,fx:540,fy:1300,
draw:(g,b)=>{sun(g,850,b.y+190,70,{col:'#FFB27A',rays:1,t});cloud(g,300,b.y+140,220);
 greenhouse(g,250,GY-70,400,400);house(g,860,GY-70,320,400,{wall:'#FFFFFF',roof:'#E0457B',lit:0.6});tree(g,660,GY-70,330,{t});
 ground(g,b,GY-70,{road:[GY-20,150],t,v:-260});const x=lerp(330,600,eio(prog(lt,0,S.dur)));courierBike(g,x,GY+110,330,t);
 cat(g,960,GY-70,110,{col:'#E07A2E',t});}});
const k=st.head&&st.head.box['двери'];if(k){TR1.x=k.x+k.w*0.62;TR1.y=k.y+st.head.sz*0.5;}}

// 1. Теплица на рассвете: розы на грядках, садовник несёт корзину, работница срезает, пёс сидит у входа
function s1(g,lt,t,S){stage(g,lt,S,{label:'Теплица · 6:00',title:['Розы срезают','на рассвете.'],sky:'dawn',z:[1.08,1],zt:1,fy:1250,
draw:(g,b)=>{sun(g,920,b.y+150,62,{col:'#FFC94D',t});ground(g,b,GY-40,{col:'#DCEFD9',edge:'#BFE3C5'});
 greenhouse(g,540,GY-40,820,640);grass(g,b.x-100,b.x+b.w+100,GY-40,{t,h:26});
 const r=person(g,lerp(300,380,eo(prog(lt,0,2.4))),GY+40,{h:370,pose:'walk',t,shirt:'#1FA7A0',cap:'#34C77B',hair:'#2B1B12'});
 basket(g,r.hand[0]+6,r.hand[1]+70,120);
 person(g,690,GY+30,{h:360,pose:'point',t,shirt:'#E0457B',hs:'long',hair:'#1C1530',skin:'#C98D66'});
 dog(g,880,GY+60,210,{pose:'sit',t,col:'#C98A4B',collar:'#5B2EEB'});}});}

// 2. Заказ: комната покупательницы, кот на окне, в руке телефон; крупный экран заказа: букет, 15 роз, цена, кнопка
function s2(g,lt,t,S){stage(g,lt,S,{label:'Заказ',title:['Пятнадцать роз','в два касания.'],sky:WALL,dx:[-16,16],
draw:(g,b)=>{room(g,b);const sy=windowBox(g,150,b.y+70,380,420,'morning',g=>{tower(g,260,b.y+600,3,6,{cw:40,ch:48,wall:'#DCE6FF'});tree(g,450,b.y+520,260,{});},'a');
 cat(g,250,sy,150,{col:'#E07A2E',t});const r=person(g,400,GY+40,Object.assign({},BUYER,{pose:'hold',t}));
 phone(g,r.hand[0]+6,r.hand[1]-30,110,(g,p)=>{g.fillStyle='#EFEAFE';g.fillRect(p.x,p.y,p.w,p.h);});
 plant(g,640,GY-20,200,t);},
over:(g,b)=>{const p=prog(lt,0.15,0.5);if(p<=0)return;g.save();g.globalAlpha*=eo(p*1.5);g.translate(0,(1-back(p,1.2))*80);
 phone(g,790,b.y+430,640,(g,s)=>{const cx=s.x+s.w/2;Tr(g,'букет «Утро»',cx,s.y+70,26,C.inkSoft,600,'center',MONO,s.w-30);
  g.fillStyle='#FCEFF3';rr(g,s.x+20,s.y+100,s.w-40,250,18);g.fill();bouquet(g,cx,s.y+330,230,{n:15});
  Tr(g,'15 роз',cx,s.y+392,40,C.ink,800,'center',FT,s.w-30);Tr(g,rub(2490),cx,s.y+446,34,C.violet,700,'center',MONO,s.w-30);
  const pr=prog(lt,1.4,0.3);btn(g,lt>1.75?'Готово':'Заказать',s.x+24,s.y+490,s.w-48,84,{press:pr,size:30,fill:lt>1.75?C.green:undefined});
  if(lt>1.75)tag(g,'заказ принят',cx,s.y+610,'green',{align:'center',size:22,p:prog(lt,1.8,0.4)});},{col:'#1A1238'});g.restore();}});}

// 3. Флорист у магазина «Цветы» собирает букет: розы добавляются по одной, рядом вёдра с цветами
function s3(g,lt,t,S){stage(g,lt,S,{dark:1,title:['Флорист','собирает букет.'],key:['букет.'],sky:'morning',z:[1.1,1],zt:1,fx:520,fy:1300,
draw:(g,b)=>{ground(g,b,GY-30,{col:'#E6E0F5'});cloud(g,820,b.y+110,200);
 SAAS.still(g,'shop3',60,GY-760,960,940,g=>{shop(g,540,GY-30,800,720,{sign:'Цветы',awning:'#E0457B',awning2:'#FFFFFF',lit:0.3});
 [[150,'#F7A3C0'],[255,'#FFC94D'],[880,'#9A80F8'],[975,ROSE]].forEach(([x,c])=>bucket(g,x,GY+60,190,c));});
 g.fillStyle='#B07A4A';rr(g,560,GY-80,320,30,10);g.fill();g.fillRect(585,GY-50,16,110);g.fillRect(840,GY-50,16,110);
 const r=holder(g,450,GY+40,Object.assign({},FLOR,{t}));bouquet(g,r.hand[0],r.hand[1]+40,200,{n:Math.min(15,5+Math.floor(lt*5)),ribbon:0});
 for(let i=0;i<4;i++)rose(g,640+i*60,GY-94,18,i%2?'#F7A3C0':ROSE);}});}

// 4. Крупный план: лента и открытка; камера наезжает на руки флориста
function s4(g,lt,t,S){stage(g,lt,S,{label:'Мастерская',title:['Лента','и открытка.'],sky:{top:'#FDF1F5',bot:'#FDF1F5'},z:[1.16,1],zt:1.2,fx:640,fy:1150,
draw:(g,b)=>{room(g,b,{floor:'#E9D9C8'});g.fillStyle='#E6D2DE';rr(g,b.x+40,b.y+150,b.w-80,24,8);g.fill();
 SAAS.still(g,'shelf4',b.x,b.y,b.w,170,g=>[140,300,780,940].forEach((x,i)=>bucket(g,x,b.y+150,150,[ROSE,'#FFC94D','#9A80F8','#F7A3C0'][i])));
 const r=holder(g,290,GY+480,Object.assign({},FLOR,{h:1000,t,shadow:false}),0.3);
 bouquet(g,r.hand[0],r.hand[1]+40,520,{n:15,ribbon:prog(lt,0.5,0.5),card:prog(lt,1.3,0.4)});}});}

// 5. Курьер забирает букет у магазина; карточка статуса заказа сверху картинки
function s5(g,lt,t,S){stage(g,lt,S,{label:'Статус',title:['Курьер','уже у входа.'],sky:'day',z:[1.08,1],zt:0.9,fy:1300,
draw:(g,b)=>{ground(g,b,GY-30,{road:[GY+70,170],t,v:0});SAAS.still(g,'shop5',0,GY-670,660,700,g=>shop(g,330,GY-30,560,620,{sign:'Цветы',awning:'#E0457B'}));tree(g,900,GY-30,420,{t,kind:'oak'});
 bike(g,820,GY+130,300,{col:'#5B2EEB',rider:false});
 const hand=prog(lt,0.9,0.6),f=hand<0.5?holder(g,420,GY+40,Object.assign({},FLOR,{t})):person(g,420,GY+40,Object.assign({},FLOR,{t}));
 const c=hand>=0.5?holder(g,650,GY+46,Object.assign({h:380,t,dir:-1},COUR)):person(g,650,GY+46,Object.assign({h:380,t,dir:-1},COUR));
 const fh=[420+100,GY+40-185],ch=[650-103,GY+46-190],bx=lerp(fh[0],ch[0],eio(hand)),by=lerp(fh[1],ch[1],eio(hand))-Math.sin(hand*Math.PI)*30;bouquet(g,bx,by+40,200,{n:15});},
over:(g,b)=>{const p=prog(lt,0.2,0.4);if(p<=0)return;g.save();g.globalAlpha*=eo(p*1.4);g.translate(0,(1-back(p,1.2))*-40);card(g,100,b.y+36,880,170);
 Tr(g,'заказ № 214',140,b.y+80,24,C.mute,600,'left',MONO);tag(g,lt>1.6?'в пути':'собран',940,b.y+80,lt>1.6?'orange':'green',{align:'right',size:24});
 steps(g,180,b.y+130,720,['собран','в пути','у двери'],prog(lt,0.4,0.3)+prog(lt,1.5,0.4)-0.001,{size:22});g.restore();}});}

// 6. Двадцать минут по городу: многоэтажки, синий автобус навстречу, машина, курьер едет вправо; камера проезжает
function s6(g,lt,t,S){stage(g,lt,S,{dark:1,title:['Двадцать минут','по городу.'],key:['минут'],sky:'day',dx:[40,-40],
draw:(g,b)=>{cloud(g,250,b.y+90,240);cloud(g,800,b.y+150,180);ground(g,b,GY-150,{road:[GY-60,160],t,v:-300});
 [[180,'#DCE6FF',8],[520,'#FFFFFF',9],[860,'#FDE6EA',8]].forEach(([x,w,r],i)=>SAAS.still(g,'tw'+i,x-200,GY-150-r*84-60,400,r*84+90,g=>tower(g,x,GY-150,4,r,{cw:50,ch:58,wall:w,lit:0.15,seed:i+3})));
 tree(g,350,GY-150,300,{t});tree(g,700,GY-150,280,{t});
 bus(g,lerp(1150,-350,lt/S.dur),GY+10,640,{t,dir:-1,col:'#2F5BD8',num:'№ 12',people:1});
 car(g,lerp(-100,560,lt/S.dur),GY+90,330,{t,col:'#E5484D'});courierBike(g,lerp(470,690,eio(prog(lt,0,S.dur))),GY+175,320,t);},
over:(g,b)=>chip(g,'20 мин в пути',100,b.y+60,'white',{icon:'timer',size:26,p:prog(lt,0.5,0.4)})});}

// 7. Через парк: дубы, трава, рыжий пёс бежит рядом с курьером, птицы, ребёнок машет
function s7(g,lt,t,S){stage(g,lt,S,{label:'Парк',title:['Через парк.','Пёс бежит рядом.'],sky:'day',dx:[30,-30],fy:1300,
draw:(g,b)=>{cloud(g,320,b.y+120,230);flock(g,t,760,b.y+170,4,{r:150,s:60});ground(g,b,GY-40,{col:'#BFE8C9',edge:'#9FD8B0'});
 tree(g,190,GY-40,520,{kind:'oak',t});tree(g,880,GY-40,560,{kind:'oak',t});tree(g,560,GY-60,360,{kind:'pine',t});grass(g,b.x-200,b.x+b.w+200,GY-40,{t,h:30});
 g.fillStyle='#F1E6D2';g.fillRect(b.x-400,GY+20,b.w+800,140);person(g,300,GY+10,{h:250,age:'kid',pose:'wave',t,shirt:'#4C7BF4'});
 const x=lerp(420,640,eio(prog(lt,0,S.dur)));courierBike(g,x,GY+130,320,t);dog(g,x-260,GY+150,230,{pose:'run',t,col:'#E07A2E',collar:'#5B2EEB'});}});}

// 8. Статус в телефоне: покупательница у окна, кот рядом; крупный экран: карта, маршрут, курьер ползёт к дому, «3 мин»
function s8(g,lt,t,S){stage(g,lt,S,{label:'Статус',title:['Курьер рядом.','Три минуты.'],sky:WALL,z:[1.06,1],zt:0.9,fx:380,fy:1250,
draw:(g,b)=>{room(g,b);const sy=windowBox(g,150,b.y+70,380,420,'day',g=>{house(g,260,b.y+520,220,260,{roof:'#E0457B'});tree(g,450,b.y+520,240,{});},'b');
 cat(g,250,sy,150,{col:'#E07A2E',t,pose:'sit'});const r=person(g,400,GY+40,Object.assign({},BUYER,{pose:'hold',t}));
 phone(g,r.hand[0]+6,r.hand[1]-30,110,(g,p)=>{g.fillStyle='#EFEAFE';g.fillRect(p.x,p.y,p.w,p.h);});},
over:(g,b)=>{phone(g,790,b.y+430,640,(g,s)=>{g.fillStyle='#EEF0FF';g.fillRect(s.x,s.y,s.w,s.h);g.fillStyle='#CDEFD8';rr(g,s.x+20,s.y+150,120,140,20);g.fill();
  g.strokeStyle='#FFFFFF';g.lineWidth=18;g.lineCap='round';g.beginPath();g.moveTo(s.x,s.y+120);g.lineTo(s.x+s.w,s.y+120);g.moveTo(s.x+180,s.y);g.lineTo(s.x+180,s.y+s.h);g.moveTo(s.x,s.y+330);g.lineTo(s.x+s.w,s.y+330);g.stroke();
  const R=[[s.x+40,s.y+330],[s.x+180,s.y+330],[s.x+180,s.y+120],[s.x+250,s.y+120]],u=eio(prog(lt,0.2,2.2));g.strokeStyle=C.violet;g.lineWidth=6;g.setLineDash([14,10]);g.lineDashOffset=-t*40;
  g.beginPath();R.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.stroke();g.setLineDash([]);
  const L=[0,140,350,420],d=u*420;let k=0;while(k<2&&d>L[k+1])k++;const q=(d-L[k])/(L[k+1]-L[k]),cx=lerp(R[k][0],R[k+1][0],q),cy=lerp(R[k][1],R[k+1][1],q);
  disc(g,s.x+250,s.y+120,16,'#E0457B');disc(g,cx,cy,22,'#F2A324');disc(g,cx,cy,9,'#FFFFFF');
  g.fillStyle='#FFFFFF';rr(g,s.x+16,s.y+s.h-170,s.w-32,150,18);g.fill();Tr(g,'курьер рядом',s.x+36,s.y+s.h-130,24,C.mute,600,'left',MONO,s.w-60);
  Tr(g,'3 мин',s.x+36,s.y+s.h-70,56,C.ink,800,'left',FT,s.w-60);},{col:'#1A1238'});}});}

// 9. Звонок в дверь: стена дома, открытая дверь, покупательница на пороге, курьер с букетом, кот в окне
function s9(g,lt,t,S){stage(g,lt,S,{dark:1,title:['Звонок','в дверь.'],key:['дверь.'],sky:{top:'#FFFFFF',bot:'#FFFFFF'},z:[1.1,1],zt:1,fx:560,fy:1250,
draw:(g,b)=>{g.fillStyle='#E0457B';g.fillRect(b.x-400,b.y-200,b.w+800,110);
 [150,520,850].forEach((x,i)=>windowBox(g,x-110,b.y+40,220,190,'day',()=>{}));plant(g,480,b.y+230,110,t);ground(g,b,GY-10,{col:'#DCD5EE'});
 g.fillStyle='#2A2250';rr(g,600,GY-560,14,70,6);g.fill();SAAS.glow(g,607,GY-470,90,'#FFC94D',0.5);disc(g,607,GY-478,20,'#FFE9A8');g.fillStyle='#CFC6F5';rr(g,300,GY-40,320,40,8);g.fill();
 const op=eio(prog(lt,0.6,0.5));g.fillStyle='#3B2A7A';rr(g,340,GY-500,240,460,14);g.fill();g.fillStyle='#FFE8B0';g.globalAlpha*=op;rr(g,350,GY-490,220,450,10);g.fill();g.globalAlpha=1;
 g.fillStyle='#5B2EEB';rr(g,340+(1-op)*0+0,GY-500,240*(1-op*0.82),460,12);g.fill();disc(g,340+240*(1-op*0.82)-30,GY-270,9,'#FFC94D');
 const sy=windowBox(g,730,b.y+330,240,280,'day',()=>{});cat(g,810,sy,140,{col:'#E07A2E',t});
 if(op>0.3)person(g,460,GY-30,Object.assign({},BUYER,{pose:lt>1.6?'wave':'stand',t,h:360}));
 const cx=lerp(820,690,eo(prog(lt,0,0.8))),c=holder(g,cx,GY+60,Object.assign({h:380,t,dir:-1},COUR));bouquet(g,c.hand[0],c.hand[1]+40,200,{n:15});
 if(lt<0.9){g.save();g.globalAlpha*=1-prog(lt,0.6,0.3);disc(g,620,GY-270,12,'#FFC94D');g.strokeStyle='#FFC94D';g.lineWidth=4;g.beginPath();g.arc(620,GY-270,24+lt*40,0,7);g.stroke();g.restore();}}});}

// 10. Оплата: покупательница с букетом, курьер машет и уходит к велосипеду; карточка «Оплачено 2 490 ₽»
function s10(g,lt,t,S){stage(g,lt,S,{label:'Оплата',title:['Оплачено.','Букет у Ани.'],sky:{top:'#FFFFFF',bot:'#FFFFFF'},dx:[20,-20],
draw:(g,b)=>{g.fillStyle='#E0457B';g.fillRect(b.x-400,b.y-200,b.w+800,110);ground(g,b,GY-10,{col:'#DCD5EE'});
 g.fillStyle='#FFE8B0';rr(g,150,GY-470,220,450,12);g.fill();const sy=windowBox(g,760,b.y+300,220,260,'day',()=>{});cat(g,840,sy,130,{col:'#E07A2E',t,pose:'sleep'});
 const a=holder(g,330,GY+40,Object.assign({},BUYER,{t}));bouquet(g,a.hand[0],a.hand[1]+40,200,{n:15});
 person(g,lerp(620,700,eo(prog(lt,0.8,1.6))),GY+60,Object.assign({h:380,pose:lt<0.8?'stand':'wave',t},COUR));bike(g,900,GY+140,300,{col:'#5B2EEB',rider:false});},
over:(g,b)=>{const p=prog(lt,0.25,0.45);if(p<=0)return;g.save();g.globalAlpha*=eo(p*1.4);g.translate(0,(1-back(p,1.2))*-40);card(g,500,b.y+30,480,220);
 const ok=prog(lt,0.7,0.4);disc(g,570,b.y+140,44*back(ok,1.6),C.green);if(ok>0){g.strokeStyle='#FFFFFF';g.lineWidth=9;g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(552,b.y+140);g.lineTo(565,b.y+154);g.lineTo(590,b.y+126);g.stroke();}
 Tr(g,'оплачено',640,b.y+100,24,C.mute,600,'left',MONO);Tr(g,rub(countInt(lt,0.5,0.8,0,2490)),640,b.y+160,58,C.ink,800,'left',FT,320);g.restore();}});}

// 11. Финал: вечер, дом с горящим окном, ваза с букетом на подоконнике, кот спит рядом, звёзды загораются
function s11(g,lt,t,S){stage(g,lt,S,{dark:1,title:['Цветы','уже дома.'],key:['дома.'],sky:'night',z:[1.14,1],zt:1.4,fx:540,fy:1200,
draw:(g,b)=>{stars(g,t,b.x,b.y,b.w,300,{n:36,alpha:eo(prog(lt,0.2,1.2))});moon(g,880,b.y+120,48);
 house(g,150,GY-20,260,330,{night:1,roof:'#3B1C93',lit:0.8});house(g,940,GY-20,240,300,{night:1,roof:'#3B1C93',lit:prog(lt,0.8,0.3)});
 g.fillStyle='#4A3A9A';rr(g,250,b.y+190,580,GY-20-(b.y+190),18);g.fill();poly(g,[[220,b.y+200],[540,b.y+40],[860,b.y+200]],'#2A1F66');
 const wx=320,wy=b.y+330,ww=440,wh=420;g.fillStyle='#FFFFFF';rr(g,wx-14,wy-14,ww+28,wh+28,14);g.fill();g.fillStyle='#FFE1A0';g.fillRect(wx,wy,ww,wh);SAAS.glow(g,wx+ww/2,wy+wh/2,420,'#FFB938',0.35);
 g.fillStyle='#F7D08A';g.fillRect(wx,wy+wh-90,ww,90);g.fillStyle='#9FC8FF';rr(g,wx+150,wy+wh-150,100,150,26);g.fill();bouquet(g,wx+200,wy+wh-120,300,{n:15});
 cat(g,wx+340,wy+wh,140,{col:'#E07A2E',pose:'sleep',t});g.fillStyle='#E9E4F7';rr(g,wx-34,wy+wh,ww+68,26,8);g.fill();
 ground(g,b,GY-20,{col:'#2C2366',edge:'#3B2F80'});lamp(g,920,GY+60,420,{on:1});}});}

const CUTS=[[0,s0],[2.8,s1,TR1],[5.6,s2,{type:'fade',d:0.3}],[8.4,s3,{type:'panel'}],[11.0,s4,{type:'fade',d:0.3}],[13.6,s5,{type:'fade',d:0.3}],
[16.2,s6,{type:'panel'}],[19.0,s7,{type:'fade',d:0.3}],[21.6,s8,{type:'fade',d:0.3}],[24.2,s9,{type:'panel'}],[27.0,s10,{type:'fade',d:0.3}],[29.6,s11,{type:'panel'}]];

function draw(t,k){play(k.g,t,CUTS,k.duration);}

function sound(s){const P=sfx(s);cutSounds(s,CUTS,0.15);
P(0.1,'pop_soft',0.12);P(0.5,'pop_high',0.1);P(1.2,'tick',0.08);P(2.25,'bubble',0.14);
P(3.3,'pop_soft',0.1);P(4.2,'pop_high',0.09);
P(6.0,'pop_soft',0.12);P(6.4,'counter',0.1);P(7.0,'click',0.16);P(7.4,'success',0.13);
P(9.0,'pop_soft',0.1);P(9.6,'pop_soft',0.1,1.1);P(10.2,'pop_soft',0.1,1.2);
P(11.5,'pop_high',0.11);P(12.3,'sparkle',0.11);
P(13.9,'pop_soft',0.12);P(14.6,'pop_double',0.11);P(15.2,'notify',0.11);
P(16.8,'tick',0.08);P(17.5,'pop_high',0.1);
P(19.6,'pop_soft',0.1);P(20.3,'tally',0.09);
P(22.0,'notify',0.12);P(23.0,'tick',0.09);
P(24.4,'click',0.14);P(24.8,'click',0.12,1.2);P(25.4,'pop_high',0.11);
P(27.3,'pop_soft',0.12);P(27.7,'counter',0.1);P(28.3,'success3',0.14);
P(30.0,'sparkle',0.12);P(31.4,'ta_da',0.16);}
