// 一间房间：后墙上 28 扇正圆的窗，七扇一排，四排。窗开着，天光和太阳就照进来。
// 光可以相加，所以每扇窗照亮房间的样子提前算好（light.js，由 room/ 里的程序算），这里按开合加起来，再逐像素画。
// 只在画面有变化时才画一帧；浏览器不支持时返回 null，页面用静止的图。
import { AMB, BASE, K, MIX, NX, NY, NZ } from './light.js?v=0d0d72970f'

const R = 0.36 // 窗的半径；两扇窗的间距是 1
const KX = 0.35 // 算光时太阳在的地方：每落下 1，往旁边 KX、往屋里 KZ（room/bake.cpp）
const TEXELS = NX * (NY + NZ)
const EYE = 2.6 // 人的眼睛离地多高
const FAR = 11.5 // 人离后墙多远；房间左右各宽这么多
export const COUNT = 28

const VERTEX = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`

const FRAGMENT = `#version 300 es
precision highp float;precision highp sampler2D;
out vec4 o;
uniform vec2 uSize,uCentre,uSunAt,uLean;uniform float uUnit,uExposure,uGloss,uDrift,uQ[28];
uniform vec3 uCam,uSun,uSky[4],uWall,uFloor,uGlow;uniform vec4 uCloud;uniform vec2 uLeak;uniform float uBeam;uniform vec3 uLeakTint;uniform float uStars;
uniform vec4 uThing[2];uniform vec3 uThingIs[2]; // 立在地上的东西：左、右、高、离墙多远；有多实、正面多亮、圆角多大
uniform sampler2D uWallLight,uFloorLight;
const float R=${R},T=.42,ES=.045;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+17.1;a*=.5;}return s;}
// 光照图很小，用三次样条放大，白墙上才看不出一格一格
vec3 spline(sampler2D t,vec2 uv,vec2 n){
 vec2 x=uv*n-.5,f=fract(x);x-=f;vec2 g=1.-f,w0=g*g*g/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,s0=w0+w1,s1=w2+w3,a=(x-.5+w1/s0)/n,b=(x+1.5+w3/s1)/n;
 return (texture(t,a).rgb*s0.x+texture(t,vec2(b.x,a.y)).rgb*s1.x)*s0.y+(texture(t,vec2(a.x,b.y)).rgb*s0.x+texture(t,b).rgb*s1.x)*s1.y;}
vec3 onWall(vec2 p){return spline(uWallLight,vec2((p.x/11.5+1.)*.5,p.y/11.),vec2(${NX}.,${NY}.));}
vec3 onFloor(vec2 p){return spline(uFloorLight,vec2((p.x/11.5+1.)*.5,sqrt(max(p.y,0.)/12.)),vec2(${NX}.,${NZ}.));}
vec3 sky(float y){float v=clamp(4.15-y,0.,2.9999);int i=int(v);float f=v-float(i);f=mix(f,f*f*(3.-2.*f),.6);return mix(uSky[i],uSky[i+1],f);}
// 云是一整片，横着飘过二十八扇窗；翻得快，天就过得快。往上挪一点再看一眼：上面亮、底下暗，才像云
vec3 heaven(vec2 p){vec2 w=vec2(p.x*.24+uDrift,p.y*.62-p.x*.05),fold=vec2(fbm(w*2.3+4.),fbm(w*1.9+9.))*1.1;float n=fbm(w*1.7+fold),c=smoothstep(.43,.74,n)*uCloud.a,lit=clamp(.62+(n-fbm(w*1.7+fold+vec2(.03,.10)))*5.,0.,1.);
 vec3 h=sky(p.y);h=mix(h,mix(h*.72+uCloud.rgb*.30,uCloud.rgb,lit),c);
 if(uStars>0.){vec2 g=p*4.6,i=floor(g);float r=hash(i+3.7);h+=uStars*step(.62,r)*(r-.45)*(1.-c)*smoothstep(.055,.015,length(fract(g)-.18-.64*vec2(hash(i+11.3),hash(i+27.1))));}
 return h;}
float view(float z){return (z*z+.5)/sqrt(z*z+1.)-z;} // 圆洞壁上一点能看见多少洞口
float cover(float d,float px){return clamp(d/px+.5,0.,1.);}
vec2 slide(float q){return vec2(q*(2.*R+.03),0.);} // 窗板往旁边滑开，像月亮一点点变圆
int nearest(vec2 p,out vec2 d){vec2 c=vec2(clamp(floor(p.x+.5),-3.,3.),clamp(floor(4.15-p.y+.5),0.,3.));d=p-vec2(c.x,4.15-c.y);return int(c.y)*7+int(c.x)+3;}

vec3 wall(vec2 P,vec2 m,float px){
 vec3 E=onWall(P);float n=fbm(P*1.1)*.03+fbm(P*9.)*.012+noise(P*70.)*.006;vec3 col=uWall*E*(.976+n);
 float gx[7];for(int i=0;i<7;i++){float d=P.x-float(i-3);gx[i]=exp(-d*d*1.6);}float glow=0.;
 for(int j=0;j<4;j++){float d=P.y-4.15+float(j),g=exp(-d*d*1.6);for(int i=0;i<7;i++)glow+=uQ[j*7+i]*gx[i]*g;}
 col+=glow*uGlow;col*=1.-.09*exp(-P.y/.16);
 for(int i=0;i<2;i++){vec4 t=uThing[i];float w=.16+t.w*.4;col*=1.-uThingIs[i].x*.15*smoothstep(-w,w,P.x-t.x)*smoothstep(-w,w,t.y-P.x)*smoothstep(-w,w,t.z-P.y);}
 vec2 q0;int k=nearest(P,q0);float q=uQ[k],d0=length(q0),front=cover(R-d0,px);float edge=(d0-R-.006)/.010;
 col*=1.+exp(-edge*edge)*(.10*q0.y/R-.02);
 if(front<=0.)return col;
 vec2 q1=q0+m*ES,q2=q0+m*T;float a=dot(m,m)+1e-9,b=dot(q0,m),c=min(dot(q0,q0)-R*R,0.),e=clamp((-b+sqrt(max(b*b-a*c,0.)))/a,0.,T);
 vec2 qe=q0+m*e,nn=-qe/R;vec3 Er=E*.92;float up=qe.y/R;
 vec2 so=qe+vec2(uSunAt.x,1.)/uSunAt.y*(T-e);float lit=smoothstep(0.,.03,R-length(so))*max(dot(nn,normalize(vec3(uSunAt.x,1.,-uSunAt.y)).xy),0.);
 float fs=2.*view((T-e)/(2.*R)),fr=2.*view(e/(2.*R));
 vec3 dome=(uSky[0]+uSky[1]+uSky[2]+uSky[3])*.25,reveal=uWall*(mix(sky(P.y-q0.y),dome,.55)*fs*.80+Er*fr*(.74+.20*up)+uSun*(.92*lit+.14*fs))*(1.-.30*exp(-(T-e)/.045));
 vec3 ring=uWall*Er*(.86+.16*up);
 float d1=length(q1);vec3 board=uWall*E*(.955+.03*q1.y/R)*(1.-.20*exp(-(R-d1)/.035)-.05*exp(-(R-d1)/.12))*(.985+n*.6);
 float ds=length(q1-slide(q));board*=1.-.16*exp(-(R-ds)/.012)*step(.001,q);
 board+=uLeakTint*(k==0?uLeak.y:uLeak.x)*(1.-smoothstep(0.,.12,q))*(exp(-(R-d1)*(R-d1)/.00016)+.22*exp(-(R-d1)/.05));
 vec3 deep=board;
 if(q>0.){float d2=length(q2),glass=R-.026;vec3 frame=uWall*(Er*(.60-.16*q2.y/R)+uSun*.42*smoothstep(-.1,1.,-q2.y/R));
  vec3 out_=heaven(P+m*T)*(1.-.16*exp(-max(glass-d2,0.)/.018))+Er*.035;
  deep=mix(mix(reveal,mix(frame,out_,cover(glass-d2,px)),cover(R-d2,px)),board,cover(R-ds,px));}
 return mix(col,mix(ring,deep,cover(R-d1,px)),front);}

float slab(vec2 p,vec4 t,float r){vec2 h=vec2(t.y-t.x,t.z)*.5,q=abs(p-vec2(t.x+h.x,h.y))-h+r;return r-length(max(q,0.))-min(max(q.x,q.y),0.);} // 在它正面里面多深；外面是负的

vec3 ground(vec2 P){
 vec3 E=onFloor(P);float n=fbm(P*vec2(.9,1.3)+3.)*.07+fbm(P*7.)*.03+noise(P*60.)*.014;
 float y=P.y/uSunAt.y;vec2 w=vec2(P.x+y*uSunAt.x,y),d;int k=nearest(w,d);float q=uQ[k],L=y*1.56,aa=fwidth(length(d))+1e-4;
 // 光走得越远，边越软、越淡；边上红光散得开一点，所以是暖的。只开一条缝时，穿过去的也只剩淡淡一点
 float s=.004+.0021*L*L+aa,e0=length(d),e1=length(d-slide(q)),near=min(R-e0,e1-R);
 vec3 pool=q<=0.?vec3(0.):vec3(smoothstep(-s*1.25,s,near),smoothstep(-s,s,near),smoothstep(-s*.8,s,near))*max(clamp((e1-e0)/(2.*s),0.,1.),smoothstep(.55,.95,q))*exp(-.035*L);
 // 从墙上映出来的
 float dz=uCam.z-P.y;vec2 rp=vec2(P.x+P.y*(P.x-uCam.x)/dz,P.y*uCam.y/dz);float L2=length(vec2(P.y,rp.y)),vx=R*R*.25+pow(.055*L2,2.),vy=R*R*.25+pow(.19*L2,2.),amp=min(1.,R*R*.5/sqrt(vx*vy));
 float gx[7];for(int i=0;i<7;i++){float t=rp.x-float(i-3);gx[i]=exp(-t*t/(2.*vx));}
 vec3 seen=vec3(0.);float tot=0.;for(int j=0;j<4;j++){float cy=4.15-float(j),t=rp.y-cy,g=exp(-t*t/(2.*vy))*amp,s=0.;for(int i=0;i<7;i++)s+=uQ[j*7+i]*gx[i];s*=g;tot+=s;seen+=s*sky(cy);}
 seen+=uWall*onWall(vec2(rp.x,min(rp.y,10.5)))*(1.-min(tot,1.));
 // 立着的东西：挡太阳，挡天光，在地上映出一点
 for(int i=0;i<2;i++){vec4 t=uThing[i];vec3 is=uThingIs[i];if(is.x<=0.)continue;
  float z=P.y-t.w,h=z/uSunAt.y;pool*=1.-is.x*smoothstep(-1.,1.,slab(vec2(P.x+h*uSunAt.x,h),t,is.z)/(.005+.022*max(h,0.)+aa*.5));
  // 天光从窗那边来，所以这片软影子往窗的对面偏；贴着地的那一线最深，圆角底下是空的
  float g=abs(z)+.05,sx=P.x+max(z,0.)*uSunAt.x/uSunAt.y*.5,foot=is.z*.62,out_=max(max(t.x+foot-P.x,P.x-t.y+foot),0.);
  E*=1.-is.x*((atan((t.y-foot-sx)/g)-atan((t.x+foot-sx)/g))*.3183*(1.-g/sqrt(g*g+t.z*t.z))*(z>0.?.46:.22)+.44*exp(-length(vec2(out_*.7,z*1.5))/.03));
  float away=z/dz,u=.006+.13*max(z,0.),d=slab(vec2(P.x+away*(P.x-uCam.x),away*uCam.y),t,is.z);
  if(z>0.)seen=mix(seen,vec3(is.y*(is.z>0.?mix(.22,1.,smoothstep(0.,.03+u,d)):1.)),is.x*.8*smoothstep(-u,u,d)*exp(-z*.8));}
 float ct=uCam.y/length(vec3(P.x-uCam.x,uCam.y,dz)),F=(.04+.96*pow(1.-ct,5.))*uGloss;
 return uFloor*(.945+n)*(E+uSun*.80*pool)*(1.-.14*exp(-P.y/.05)-.08*exp(-P.y/.40))*(1.-F)+seen*F;}

vec2 inside(vec2 a,vec2 b,vec2 z){float A=dot(b,b),B=dot(a,b),D=B*B-A*(dot(a,a)-R*R);if(D<=0.)return vec2(0.);D=sqrt(D)/A;z=vec2(max(-B/A-D,z.x),min(-B/A+D,z.y));return z.x<z.y?z:vec2(0.);}
float beam(vec2 s){vec2 a=uCam.xy+s-vec2(-3.,4.15),b=vec2(uSunAt.x,1.)/uSunAt.y-s/uCam.z,z=vec2(s.y<-uCam.y?uCam.z*(1.+uCam.y/s.y):0.,uCam.z);
 vec2 i=inside(a,b,z),c=i.x<i.y?inside(a-slide(uQ[0]),b,i):vec2(0.);return (i.y-i.x-(c.y-c.x))*exp(-.1*(i.x+i.y));}
vec3 film(vec3 x){const float a=.70;return mix(x,a+(1.-a)*tanh((x-a)/(1.-a)*.92),step(a,x));}
void main(){
 vec2 fc=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y),s=vec2(fc.x-uCentre.x,uCentre.y-fc.y)/uUnit,P=uCam.xy+s;float px=1./uUnit;
 // 地面只画地面那一截：多算墙脚线上面两三行，fwidth 在边上才有得比
 float line=P.y*uUnit,bend=max(1.,.022*uUnit),up=smoothstep(-bend,bend,line);vec3 c=vec3(0.);
 if(line<bend+3.){float k=uCam.y/max(-s.y,uCam.y+1e-4);c=ground(vec2(uCam.x+s.x*k,uCam.z*(1.-k)));}
 if(up>0.)c=mix(c,wall(vec2(P.x,max(P.y,0.)),uLean+(P-vec2(0.,2.65))*.012,px),up);
 if(uBeam>0.)c+=uSun*uBeam*beam(s);
 c=film(c*uExposure);c=mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
 o=vec4(c+(hash(fc*.7317+.5)+hash(fc*1.137+9.1)-1.)*.006,1.);}`

// 窗外的天要显示成写下的那个颜色，所以先把着色器里 film() 的那一压反着算回去
const unfilm = (v) => (v < 0.7 ? v : 0.7 + (0.3 * Math.atanh(Math.min((v - 0.7) / 0.3, 0.97))) / 0.92)
const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
export const look = (x) => ({ ...x, sky: x.sky.flatMap(linear) })

/** 一天里的几种光。都是数字，所以两种之间可以慢慢过渡。sky 从最上一排窗写到最下一排；at 是太阳：往旁边偏多少、光往屋里伸多远。 */
export const RAW = {
  hush: { sky: ['#6fb0f3', '#a3d0f8', '#d5eafb', '#ffe6bd'], cloud: [1, 1, 1, 0.5], sun: [0.8, 0.5, 0.18], at: [-0.1, 0.95], bounce: 9, skyIn: 4, amb: [0.36, 0.358, 0.468], wall: [0.9, 0.9, 0.9], floor: [0.62, 0.65, 0.7], glow: [0.02, 0.018, 0.02], level: 0.74, gloss: 1.3 },
  first: { sky: ['#55a4f2', '#8ec5f8', '#cbe6fb', '#ffe2ae'], cloud: [1, 1, 1, 0.5], sun: [0.95, 0.55, 0.2], at: [-0.1, 0.95], bounce: 34, skyIn: 8, amb: [0.38, 0.35, 0.42], wall: [0.9, 0.9, 0.9], floor: [0.62, 0.64, 0.7], glow: [0.19, 0.115, 0.05], level: 0.86, gloss: 1.3 },
  dawn: { sky: ['#4f9ff0', '#84bff7', '#bfe0fb', '#ffe0a8'], cloud: [1, 1, 1, 0.6], sun: [0.66, 0.43, 0.17], at: [0.35, 1.15], bounce: 3.2, skyIn: 2.2, amb: [0.3, 0.352, 0.48], wall: [0.9, 0.9, 0.9], floor: [0.615, 0.645, 0.695], glow: [0.028, 0.021, 0.012], level: 0.76, gloss: 1.3 },
  morning: { sky: ['#4a9bef', '#7dbbf6', '#b4dafb', '#e4f1fb'], cloud: [1, 1, 1, 0.65], sun: [0.66, 0.44, 0.18], at: [0.02, 1.0], bounce: 3.4, skyIn: 2.4, amb: [0.315, 0.358, 0.465], wall: [0.9, 0.9, 0.9], floor: [0.61, 0.645, 0.7], glow: [0.028, 0.026, 0.02], level: 0.8, gloss: 1.3 },
  noon: { sky: ['#3f95ee', '#6fb4f6', '#a3d3fa', '#d3eafc'], cloud: [1, 1, 1, 0.7], sun: [0.64, 0.46, 0.22], at: [0.2, 0.82], bounce: 3, skyIn: 2.4, amb: [0.32, 0.365, 0.45], wall: [0.9, 0.9, 0.9], floor: [0.61, 0.645, 0.7], glow: [0.026, 0.026, 0.022], level: 0.84, gloss: 1.3 },
  gold: { sky: ['#5fa6ee', '#a4cdf3', '#ffe3b8', '#ffc86f'], cloud: [1, 0.96, 0.88, 0.6], sun: [0.8, 0.44, 0.13], at: [0.46, 1.2], bounce: 3.4, skyIn: 2.2, amb: [0.355, 0.325, 0.385], wall: [0.9, 0.9, 0.9], floor: [0.63, 0.635, 0.68], glow: [0.05, 0.034, 0.014], level: 0.76, gloss: 1.4 },
  dusk: { sky: ['#7d93dd', '#c9a5dd', '#ffab9a', '#ffb35e'], cloud: [1, 0.78, 0.66, 0.65], sun: [0.72, 0.3, 0.1], at: [0.62, 1.32], bounce: 3.2, skyIn: 2, amb: [0.3, 0.22, 0.3], wall: [0.9, 0.89, 0.9], floor: [0.66, 0.63, 0.69], glow: [0.05, 0.026, 0.014], level: 0.58, gloss: 1.5 },
  late: { sky: ['#3f62c4', '#7a7fdc', '#d68fc4', '#ff9d84'], cloud: [0.95, 0.6, 0.68, 0.5], sun: [0.3, 0.13, 0.11], at: [0.3, 1.3], bounce: 2.6, skyIn: 1.8, amb: [0.1, 0.078, 0.185], wall: [0.88, 0.88, 0.92], floor: [0.64, 0.63, 0.72], glow: [0.02, 0.012, 0.024], level: 0.17, gloss: 1.7 },
  // 天亮之前先蓝一阵：夜里的蓝直接混进朝霞的橙，会混成灰
  early: { sky: ['#2f66c2', '#5d8fe0', '#9fb0ee', '#e9b9d6'], cloud: [0.78, 0.74, 0.95, 0.45], sun: [0.34, 0.27, 0.42], at: [0.1, 1.25], bounce: 2.6, skyIn: 1.8, amb: [0.075, 0.105, 0.245], wall: [0.88, 0.89, 0.92], floor: [0.64, 0.66, 0.74], glow: [0.012, 0.014, 0.034], level: 0.13, gloss: 1.7 },
  break: { sky: ['#4b8be2', '#8fbaf2', '#ecc9e2', '#ffbf98'], cloud: [1, 0.88, 0.88, 0.6], sun: [0.74, 0.4, 0.24], at: [0.5, 1.3], bounce: 2.8, skyIn: 2.2, amb: [0.215, 0.24, 0.42], wall: [0.9, 0.9, 0.91], floor: [0.62, 0.64, 0.71], glow: [0.045, 0.028, 0.018], level: 0.4, gloss: 1.5 },
  open: { sky: ['#4a9bef', '#7dbbf6', '#b4dafb', '#e4f1fb'], cloud: [1, 1, 1, 0.65], sun: [0.66, 0.44, 0.18], at: [-1.25, 0.95], bounce: 3.4, skyIn: 2.4, amb: [0.315, 0.358, 0.465], wall: [0.9, 0.9, 0.9], floor: [0.61, 0.645, 0.7], glow: [0.028, 0.026, 0.02], level: 0.94, gloss: 1.3 },
  high: { sky: ['#3f95ee', '#6fb4f6', '#a3d3fa', '#d3eafc'], cloud: [1, 1, 1, 0.7], sun: [0.64, 0.46, 0.22], at: [-0.8, 0.78], bounce: 3, skyIn: 2.4, amb: [0.32, 0.365, 0.45], wall: [0.9, 0.9, 0.9], floor: [0.61, 0.645, 0.7], glow: [0.026, 0.026, 0.022], level: 0.98, gloss: 1.3 },
  low: { sky: ['#5fa6ee', '#a4cdf3', '#ffe3b8', '#ffc86f'], cloud: [1, 0.96, 0.88, 0.6], sun: [0.75, 0.44, 0.15], at: [-1.6, 1.15], bounce: 3.4, skyIn: 2.3, amb: [0.335, 0.34, 0.43], wall: [0.9, 0.9, 0.9], floor: [0.62, 0.64, 0.69], glow: [0.04, 0.03, 0.017], level: 0.86, gloss: 1.35 },
  night: { sky: ['#244f94', '#346bb4', '#4f8bd0', '#86bae9'], cloud: [0.45, 0.6, 0.85, 0.35], sun: [0.15, 0.2, 0.275], at: [-0.3, 1.15], bounce: 2.4, skyIn: 1.2, amb: [0.02, 0.034, 0.066], wall: [0.86, 0.89, 0.92], floor: [0.66, 0.69, 0.74], glow: [0.005, 0.01, 0.02], level: 0.027, gloss: 1.8 },
}
// 竖屏上窗占满整个宽，光往右边落，第一扇窗的光斑才在画面里：换这几种光的 at
export const TALL = { hush: [0.3, 0.88], first: [0.3, 0.88], dawn: [0.35, 1.05], gold: [0.4, 1.1], dusk: [0.5, 1.15], open: [0.86, 0.92], high: [0.62, 0.8], low: [1.02, 1.12] }
export const LOOKS = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, look(v)]))

export function mixLook(a, b, t) {
  if (t <= 0) return a
  if (t >= 1) return b
  const out = {}
  for (const key in a) out[key] = Array.isArray(a[key]) ? a[key].map((v, i) => v + (b[key][i] - v) * t) : key === 'level' ? a[key] ** (1 - t) * b[key] ** t : a[key] + (b[key] - a[key]) * t
  // 蓝天走到金色的半路上，两种颜色对消会发灰；真的天这时候是亮的奶白。颜色隔得越远，半路上补得越亮
  for (let row = 0; row < 12; row += 3) {
    const d = [0, 1, 2].map((c) => b.sky[row + c] - a.sky[row + c])
    const apart = Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) - Math.abs(d[0] + d[1] + d[2])
    for (let c = 0; c < 3; c++) out.sky[row + c] *= 1 + 1.15 * t * (1 - t) * apart
  }
  return out
}

/** 窗板滑开 q 时，露出多少。 */
function opened(q) {
  const d = (q * (2 * R + 0.03)) / (2 * R)
  return d >= 1 ? 1 : 1 - (2 / Math.PI) * (Math.acos(d) - d * Math.sqrt(1 - d * d))
}

export async function createRoom(canvas) {
  // 没有显卡、只能靠处理器硬算的，也当不支持
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true })
  if (!gl) return null
  const compile = (type, source) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  // 显卡编这段程序要一会儿：隔一拍问一次好了没有，不让整页停下来等。不会这样问的浏览器，照旧等
  const ask = gl.getExtension('KHR_parallel_shader_compile')
  while (ask && !gl.isContextLost() && !gl.getProgramParameter(program, ask.COMPLETION_STATUS_KHR)) await new Promise((done) => setTimeout(done, 16))
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const place = new Map()
  const u = (name) => place.get(name) ?? (place.set(name, gl.getUniformLocation(program, name)), place.get(name))
  for (const unit of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
  }
  gl.uniform1i(u('uWallLight'), 0)
  gl.uniform1i(u('uFloorLight'), 1)

  const raw = Uint8Array.from(atob(BASE), (c) => c.charCodeAt(0))
  const base = new Int8Array(raw.buffer, 0, K * TEXELS)
  const ambient = Float32Array.from(raw.subarray(K * TEXELS), (v) => ((v * AMB) / 0.8) ** 0.55 * 0.8)
  const light = new Float32Array(TEXELS * 4)
  const weight = [new Float32Array(K * 3), new Float32Array(K * 3)] // 太阳在右边、在左边（左右翻过来）

  /** q：每扇窗开多少；look：一种光；view：窗距、第四列窗的横坐标、墙脚线，按画布的像素；太阳那一侧；cam 是人站在第四列窗右边几个窗距，words 是字写在哪儿；drift：视线挪一点点；wind：云飘到哪了；
      things：立在地上的东西（见 stand）；leak：关着的窗沿漏多少光（别的窗、第一扇）；beam：空气里看得见的那一束，只给第一扇窗；stars：窗外的星星。 */
  function draw({ q, look: l, view, drift = [0, 0], wind = 0, leak = [0, 0], beam = 0, stars = 0, things = [] }) {
    const kx = l.at[0] * view.side
    const right = Math.min(1, Math.max(0, (1 + kx / KX) / 2))
    const share = [right, 1 - right]
    weight[0].fill(0)
    weight[1].fill(0)
    for (let i = 0; i < COUNT; i++) {
      const open = opened(q[i])
      if (!open) continue
      const row = (i / 7) | 0
      for (let s = 0; s < 2; s++) {
        if (!share[s]) continue
        const j = s ? row * 7 + 6 - (i % 7) : i
        for (let k = 0; k < K; k++) {
          const a = MIX[j * K + k] * open * l.bounce * share[s]
          const b = MIX[(COUNT + j) * K + k] * open * l.skyIn * share[s]
          for (let c = 0; c < 3; c++) weight[s][k * 3 + c] += a * l.sun[c] + b * l.sky[row * 3 + c]
        }
      }
    }
    for (let t = 0; t < TEXELS; t++) {
      const i = t * 4
      for (let c = 0; c < 3; c++) light[i + c] = ambient[t] * l.amb[c]
      light[i + 3] = 1
      for (let s = 0; s < 2; s++) {
        if (!share[s]) continue
        const from = s ? t - 2 * (t % NX) + NX - 1 : t
        for (let k = 0; k < K; k++) {
          const v = base[k * TEXELS + from]
          light[i] += v * weight[s][k * 3]
          light[i + 1] += v * weight[s][k * 3 + 1]
          light[i + 2] += v * weight[s][k * 3 + 2]
        }
      }
    }
    // 自动曝光：放字的那块墙，亮度总是 level
    const at = Math.min(NX - 1.001, Math.max(0, ((view.words / FAR + 1) / 2) * NX - 0.5))
    const grey = (x) => [0.2126, 0.7152, 0.0722].reduce((sum, w, c) => sum + w * light[(((NY * 0.42) | 0) * NX + x) * 4 + c], 0)
    const exposure = l.level / ((grey(at | 0) * (1 - (at % 1)) + grey((at | 0) + 1) * (at % 1)) * 0.88)
    gl.activeTexture(gl.TEXTURE0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NX, NY, 0, gl.RGBA, gl.FLOAT, light.subarray(0, NX * NY * 4))
    gl.activeTexture(gl.TEXTURE1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NX, NZ, 0, gl.RGBA, gl.FLOAT, light.subarray(NX * NY * 4))
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(u('uSize'), canvas.width, canvas.height)
    const [cam, eye] = [view.cam + drift[0], EYE + drift[1]]
    gl.uniform2f(u('uCentre'), view.x + cam * view.unit, view.floor - eye * view.unit)
    gl.uniform1f(u('uUnit'), view.unit)
    gl.uniform3f(u('uCam'), cam, eye, FAR)
    for (const i of [0, 1]) {
      const t = things[i]
      gl.uniform4f(u(`uThing[${i}]`), ...(t ? [t.left, t.left + t.width, t.height, FAR * (1 - 1 / t.near)] : [0, 0, 0, 0]))
      gl.uniform3f(u(`uThingIs[${i}]`), t ? 1 : 0, 0.85 / exposure, t?.round ?? 0)
    }
    gl.uniform2f(u('uSunAt'), kx, l.at[1])
    gl.uniform4f(u('uCloud'), ...l.cloud.slice(0, 3).map((v) => unfilm(v) / exposure), l.cloud[3])
    gl.uniform1f(u('uDrift'), wind)
    gl.uniform2f(u('uLeak'), ...leak)
    gl.uniform3f(u('uLeakTint'), 1.1 / exposure, 0.74 / exposure, 0.36 / exposure)
    gl.uniform1f(u('uBeam'), beam)
    gl.uniform1f(u('uStars'), stars / exposure)
    gl.uniform2f(u('uLean'), -0.27 * view.side, -0.2)
    gl.uniform1f(u('uExposure'), exposure)
    gl.uniform1f(u('uGloss'), l.gloss)
    gl.uniform3fv(u('uSun'), l.sun)
    gl.uniform3fv(u('uSky'), l.sky.map((v) => unfilm(v) / exposure))
    gl.uniform3fv(u('uWall'), l.wall)
    gl.uniform3fv(u('uFloor'), l.floor)
    gl.uniform3fv(u('uGlow'), l.glow.map((v) => v / exposure))
    gl.uniform1fv(u('uQ'), q)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const pack = gl.createBuffer()
  let waiting = false
  /** 刚画完的这一帧，这几行（从上往下数，按画布的像素）各是什么颜色：一行的点从暗排到亮，取 share 那一档。
      显卡画完才读得到，所以先存着，过一会儿再取，不拦着下一帧。上一次还没取完就返回 false。 */
  function rows(lines, done) {
    if (waiting) return false
    waiting = true
    const bytes = new Uint8Array(canvas.width * 4 * lines.length)
    const long = canvas.width * 4
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes.length, gl.STREAM_READ)
    lines.forEach(({ y }, i) => gl.readPixels(0, Math.max(0, canvas.height - 1 - Math.round(y)), canvas.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, i * long))
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    const take = () => {
      if (gl.isContextLost()) return
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return void setTimeout(take, 16)
      gl.deleteSync(fence)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      waiting = false
      done(lines.map(({ share }, i) => {
        const dots = Array.from({ length: canvas.width >> 2 }, (_, k) => bytes.subarray(i * long + k * 16, i * long + k * 16 + 3))
        const some = dots.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]).slice(dots.length * (share - 0.1), dots.length * (share + 0.1))
        return [0, 1, 2].map((c) => some.reduce((sum, d) => sum + d[c], 0) / some.length)
      }))
    }
    setTimeout(take, 16)
    return true
  }
  return { draw, rows }
}

/** 立在地上的东西：在 view 这个机位上，它在画面里占 box 那么大一块，换算成它在房间里的位置。near 是离人近、看着大了几倍。 */
export function stand(box, view) {
  const near = 1 + (box.base - view.floor) / (EYE * view.unit)
  const k = view.unit * near
  return { near, left: view.cam + (box.left - view.x - view.cam * view.unit) / k, width: box.width / k, height: box.height / k, round: box.round / k }
}
/** 反过来：换个机位看，它的左边和底边在画面的哪儿。 */
export function seen(t, view, drift) {
  const cam = view.cam + drift[0]
  return { left: view.x + cam * view.unit + (t.left - cam) * view.unit * t.near, base: view.floor + (t.near - 1) * (EYE + drift[1]) * view.unit }
}

/** 画面上这一点是哪扇窗；不是窗返回 -1。 */
export function windowAt(x, y, view) {
  const wx = (x - view.x) / view.unit
  const wy = (view.floor - y) / view.unit
  const col = Math.round(wx) + 3
  const row = Math.round(4.15 - wy)
  if (col < 0 || col > 6 || row < 0 || row > 3) return -1
  return Math.hypot(wx - (col - 3), wy - (4.15 - row)) <= R + 0.06 ? row * 7 + col : -1
}
