// Canvas playback subset of armihia/AnyPortrait @ 36f37a97256706357e93d25bce2b39477155d018.
// Illustration eye layers from app/software.js @ 364f6bbc23e903bdaa8ea509b20c23dbbbf17eb5.
// Extracted from app/{renderer,units,motion,physics,software}.js for the author's site.
// Native crop only. Omit the studio, original photo, relighting, backdrop and debug passes.
// Use the face layer for palette sampling and preserve alpha for the floating character.
const groups = {
  Head:['yaw','pitch','roll','breath'], Eyes:['blinkL','blinkR','squint','wide'],
  Look:['gazeX','gazeY','browL','browR'], Brow:['inner','outer','knit','nose'],
  Mood:['smileL','smileR','cheek','sad'], Lip:['jaw','part','round','spread'],
  Speech:['seal','bite','upper','tongue'],
  Shape:['lower','chinLift','funnel','tight'],Accent:['puff','dimple','suck','jawX']
};
const signed = new Set(['yaw','pitch','roll','breath','gazeX','gazeY','browL','browR','inner','outer','jawX']);
const neutral = Object.fromEntries(Object.values(groups).flat().map(k=>[k,0]));
const clamp = (x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix = (a,b,u)=>a+(b-a)*u;
const midpoint = (a,b)=>a.map((v,i)=>(v+b[i])/2);
const dist = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function checked(values) {
  let p={...neutral};
  for (const [k,v] of Object.entries(values)) {
    if (!Object.hasOwn(p,k) || !Number.isFinite(v)) throw new Error('无效动作参数 '+k);
    p[k]=clamp(v,signed.has(k)?-1:0);
  }
  return p;
}
function basis(a,b) {
  return [...midpoint(a,b),Math.max(1,dist(a,b)), Math.atan2(b[1]-a[1],b[0]-a[0])];
}
function local(pt,axis) {
  const x=(pt[0]-axis[0])/axis[2], y=(pt[1]-axis[1])/axis[2], c=Math.cos(axis[3]),s=Math.sin(axis[3]);
  return [x*c+y*s,y*c-x*s];
}
function toImage(pt,axis){
  const [cx,cy,w,angle]=axis, x=pt[0]*w, y=pt[1]*w,c=Math.cos(angle),s=Math.sin(angle);
  return [cx+c*x-s*y,cy+s*x+c*y];
}
function faceBasis(r) {
  return basis(...r.eyes.map(pts=>midpoint(pts[0],pts[4])));
}
function validateRig(r,w,h) {
  function valid(p) {
    return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&
      p[0]>=-w*.1&&p[1]>=-h*.1&&p[0]<=w*1.1&&p[1]<=h*1.1;
  }
  if(!r||!['photo','art'].includes(r.style)||r.eyes?.length!==2||r.brows?.length!==2||
    r.iris?.length!==2||!r.iris.every(valid)||!valid(r.chin)||!valid(r.nose)||
    !r.brows.every(row=>row.length===3&&row.every(valid))||
    ![...r.eyes,r.lips].every(row=>row?.length===8&&row.every(valid)&&dist(row[0],row[4])>=4)||
    faceBasis(r)[2]<10) throw new Error('五官定位不完整，请检查左右顺序和轮廓');
}
// 五个节点的保形三次插值，避免眼角和唇角过冲。
function arc(ps) {
  const x=ps.map(p=>p[0]), y=ps.map(p=>p[1]), d=[];
  for(let i=1;i<4;i++) x[i]=clamp(x[i],x[i-1]+.025,.5-(4-i)*.025);
  for(let i=1;i<5;i++) d.push((y[i]-y[i-1])/(x[i]-x[i-1]));
  let m=d.map((v,i)=>i===0?v:(v*d[i-1]<=0?0:2*v*d[i-1]/(v+d[i-1])));
  m.push(d[3]);
  return u=>{
    let i=0;
    while(i<3&&x[i+1]<u)i++;
    const w=x[i+1]-x[i], f=clamp((u-x[i])/w);
    return mix(y[i],y[i+1],f*f*(3-2*f))+w*f*(1-f)*(m[i]*(1-f)-m[i+1]*f);
  };
}
function outlines(r) {
  const strip=new Float32Array(3*257*2);
  const axes=[...r.eyes,r.lips].map((row,j)=>{
    const t=basis(row[0],row[4]), q=row.map(pt=>local(pt,t));
    const a=arc(q.slice(0,5)),b=arc([q[0],...q.slice(5),q[4]]);
    for(let i=0;i<=256;i++){
      const x=i/256-.5, u=a(x),v=b(x), k=2*(257*j+i);
      strip[k]=Math.min(u,v);strip[k+1]=Math.max(u,v);
    }
    return t;
  });
  return {axes,strip};
}
function patchPalette(img,r) {
  const layer=document.createElement('canvas');
  layer.width=img.naturalWidth;layer.height=img.naturalHeight;
  const ctx=layer.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0);
  const {data,width,height}=ctx.getImageData(0,0,layer.width,layer.height);
  function sample([x,y]){
    const k=(clamp(Math.floor(y),0,height-1)*width+clamp(Math.floor(x),0,width-1))*4;
    return [data[k],data[k+1],data[k+2]];
  }
  const light=rgb=>.21*rgb[0]+.72*rgb[1]+.07*rgb[2];
  function value(pixels,q){
    pixels.sort((a,b)=>light(a)-light(b));
    return pixels[Math.floor(q*pixels.length)];
  }
  let face=faceBasis(r),skin=[],ink=[];
  for(let i=-8;i<=8;i++)for(let j=0;j<6;j++){
    const p=local(r.nose,face);
    skin.push(sample(toImage([p[0]+.025*i,p[1]-.018*j],face)));
    for(const row of r.eyes){
      const z=row[2],s=dist(row[0],row[4]);
      ink.push(sample([z[0]+i*s*.019,z[1]-s*.017*j]));
    }
  }
  return {skin:value(skin,.77),ink:value(ink,.09),sample,light};
}
// 在闭口的真人照片中寻找真实唇缝，避免原纹理中的暗线叠加到牙齿上。
function alignSeam(strip,ax,palette){
  const seam=strip.subarray(1028);
  if(Math.abs(seam[256]-seam[257])>.033)return;
  const offsets=[];
  for(let i=0;i<=32;i++){
    const x=i/32-.5,y=seam[16*i],span=Math.round(ax[2]*.044);
    let best=1e6,bestDy=0;
    for(let k=-span;k<=span;k++){
      let score=0;
      for(const dx of [-.011,0,.011]){
        score+=palette.light(palette.sample(toImage([x+dx,y+k/ax[2]],ax)))/3;
      }
      score+=.55*k*k;
      if(score<best){best=score;bestDy=k;}
    }
    offsets.push(bestDy/ax[2]);
  }
  for(let i=1;i<256;i++){
    const k=i/8;
    let s=0,b=0;
    for(let j=Math.max(0,Math.floor(k)-3);j<=Math.min(32,k+3);j++){
      const w=Math.exp(-((k-j)*(k-j))*.55);
      s+=offsets[j]*w;b+=w;
    }
    const shift=s/b*.93*Math.min(1,i/21,(256-i)/21);
    seam[2*i]+=shift;seam[2*i+1]+=shift;
  }
}
async function readImage(src){
  const img=new Image();
  img.src=src;
  await img.decode();
  return img;
}
function nativeBrow(m){
  const item=m.browOpacity;
  return !!item&&!!m.face&&(item.naturalWidth!==336||item.naturalHeight!==448)&&
    item.naturalWidth===m.face.naturalWidth&&item.naturalHeight===m.face.naturalHeight;
}
function photoMaps(m,rig){
  return rig.style==='photo'&&m.softLight?.naturalWidth===672&&m.softLight?.naturalHeight===896&&
    (nativeBrow(m)||(m.browOpacity?.naturalWidth===336&&m.browOpacity?.naturalHeight===448));
}
function irisSize(r,j){
  const a=r.irisRadii?.[j];
  return Array.isArray(a)&&a.length===2&&a.every(v=>Number.isFinite(v)&&v>=.12&&v<=.30)?a:[.22,.20];
}
function smooth(a,b,x){
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
function cheekResponse(smile,cheek,squint){
  return 1-(1-.60*smile*cheek)*(1-.94*cheek)*(1-.26*squint);
}
const hairGroups=['back','fringe','locks'];
const hairDefaults=Object.freeze({
  enabled:true,amount:1,stiffness:1,damping:1,gravity:1,wind:0,back:1,fringe:1,locks:1
});
function hairOptions(values={}){
  const next={...hairDefaults};
  for(const [name,value] of Object.entries(values)){
    if(!Object.hasOwn(next,name))throw Error('未知物理参数 '+name);
    if(name==='enabled'){
      if(typeof value!=='boolean')throw Error('物理开关需要布尔值');
      next.enabled=value;
    }else{
      if(!Number.isFinite(value))throw Error('物理参数无效');
      next[name]=name==='wind'?clamp(value,-1,1):clamp(value,0,name==='amount'?1.5:2);
    }
  }
  return next;
}

// 在眼距坐标里分别统计左右两侧的透明度，忽略孤立像素和细碎的蒙版噪声。
function hairSpans(images,face,art){
  const small=document.createElement('canvas'),size=160;
  small.width=small.height=size;
  const ctx=small.getContext('2d',{willReadFrequently:true});
  const spans=[];
  let top=Infinity;
  ctx.drawImage(images.torso,0,0,size,size);
  const shirt=ctx.getImageData(0,0,size,size).data;
  for(const key of hairGroups){
    const image=images[key];
    ctx.clearRect(0,0,size,size);
    ctx.drawImage(image,0,0,size,size);
    const data=ctx.getImageData(0,0,size,size).data;
    const sides=[[],[]];
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      if(data[(j*size+i)*4+3]<80)continue;
      if(key==='back'&&!art&&shirt[(j*size+i)*4+3]>100)continue;
      if(key==='back')top=Math.min(top,j*image.naturalHeight/size);
      const [x,y]=local([(i+.5)*image.naturalWidth/size,(j+.5)*image.naturalHeight/size],face);
      sides[+(x>0)].push(y);
    }
    const roots=[],tips=[];
    for(const side of sides){
      side.sort((a,b)=>a-b);
      const lo=side[Math.floor(side.length*.02)]??-1;
      const hi=side[Math.floor(side.length*(key==='fringe'?.947:.993))]??1;
      const root=key==='fringe'?clamp(lo-.12,-1.72,-1.13):key==='back'?-.42:clamp(lo-.18,-.98,.86);
      roots.push(root);tips.push(clamp(hi,root+.65,key==='back'?3.65:4.08));
    }
    spans.push(...roots,...tips);
  }
  return {spans,top};
}

const hairStep=1/120;
const emptyHair=new Float32Array(48);

// 每条链的 4 段杆以眼距为长度单位。根部跟头，节点在空间内积分，再投影回固定杆长。
class HairChain{
  constructor(group,side,root,tip,art){
    this.group=group;this.side=side;this.root=root;
    this.segment=(tip-root)/4;
    this.nodes=Array.from({length:5},()=>new Float64Array(6));
    const short=group===1;
    this.rate=(short?26:group===2?23:20)*clamp(Math.sqrt(.58/this.segment),.86,1.21)*(side<0?.96:1.04);
    this.limit=art?[.21,.116,.18][group]:[.097,.061,.056][group];
    if(!short)this.limit*=clamp((tip-root)/2,.74,1);
  }
  pin(yaw,pitch,roll,breath){
    const pin=this.nodes[0],s=this.side;
    const depth=[.159,.237,.192][this.group];
    pin[0]=depth*yaw+(.55-this.root)*.088*roll;
    pin[1]=depth*pitch*.76+s*.081*roll-.013*breath;
    pin[2]=.117*pitch-.054*yaw*s;
  }
  reset(p){
    this.pin(p.yaw,p.pitch,p.roll,p.breath);
    const [x,y,z]=this.nodes[0];
    for(let i=1;i<=4;i++)this.nodes[i].set([x,y+this.segment*i,z,0,0,0]);
  }
  step(input,config,t,gust){
    this.pin(...input);
    const h=hairStep,len=this.segment,rate=this.rate;
    const gravity=.35+.65*config.gravity;
    const stiffness=.18+.82*config.stiffness;
    const drag=Math.exp(-h*rate*(.23+.86*config.damping)*Math.sqrt(.6*stiffness+.4*gravity));
    const wave=4.3*t+this.side*.7+this.group*.56;
    const wind=(config.wind+gust)*(.76+.24*Math.sin(wave)+.15*Math.sin(t*9+this.group));
    for(let i=1;i<=4;i++){
      const a=this.nodes[i-1],b=this.nodes[i];
      const k=rate*rate*h*h*(1.22-.082*i);
      const dx=b[0]-a[0],dz=b[2]-a[2];
      const sail=this.group===1?.125:this.group===0?.058:.085;
      let x=dx+b[3]*drag+k*(wind*sail*len*(.58+.13*i)-dx*.63*stiffness);
      let y=b[1]-a[1]+b[4]*drag+k*len*.37*gravity;
      let z=dz+b[5]*drag-k*dz*.63*stiffness;
      // 限制弯折角，并保留杆长。突然换向时不会把发梢甩过发根。
      y=Math.max(len*.5,y,Math.hypot(x,z)*2.05);
      const scale=len/Math.hypot(x,y,z);
      x=a[0]+scale*x;y=a[1]+scale*y;z=a[2]+scale*z;
      b[3]=x-b[0];b[4]=y-b[1];b[5]=z-b[2];
      b[0]=x;b[1]=y;b[2]=z;
    }
  }
  write(path,config){
    const [x,y,z]=this.nodes[0],s=this.side;
    const gain=config.amount*config[hairGroups[this.group]]*(this.group===1?1.42:1.);
    for(let i=1;i<=4;i++){
      const b=this.nodes[i],off=this.group*16+(i-1)*4+(s>0?2:0);
      const dx=b[0]-x+.24*s*(b[2]-z);
      const dy=b[1]-y-i*this.segment+.45*(b[2]-z);
      const bound=this.limit*(.34+.165*i);
      path[off]=Math.abs(dx)<1e-6?0:bound*Math.tanh(dx*gain/bound);
      path[off+1]=Math.abs(dy)<1e-6?0:.46*bound*Math.tanh(dy*gain/(.46*bound));
    }
  }
}

class StrandMotion{
  constructor(spans=[-.26,-.26,2,2,-1.32,-1.32,0,0,-.8,-.8,1.6,1.6],art=false){
    this.spans=new Float32Array(spans);
    this.path=new Float32Array(48);
    this.settings=hairOptions();this.last=null;this.gust=0;
    this.chains=[];
    for(let i=0;i<3;i++)for(let s=0;s<2;s++){
      this.chains.push(new HairChain(i,2*s-1,spans[i*4+s],spans[i*4+2+s],art));
    }
  }
  update(p,t,forceReset=false){
    const dt=t-this.last,config=this.settings;
    if(forceReset||!config.enabled||!Number.isFinite(t)||this.last===null||dt<0||dt>.25){
      this.path.fill(0);this.remainder=0;this.elapsed=0;
      this.prev=p;this.last=Number.isFinite(t)&&!forceReset&&config.enabled?t:null;
      for(const chain of this.chains)chain.reset(p);
      return this.path;
    }
    // 以固定频率推进，补齐跨帧的余数。同一帧的颜色和阴影共用积分结果。
    if(dt>0){
      const input=[0,0,0,0];
      let offset=hairStep-this.remainder;
      for(;offset<=dt+1e-9;offset+=hairStep){
        const f=clamp(offset/dt);
        for(let i=0;i<4;i++){
          const k=groups.Head[i];
          input[i]=mix(this.prev[k],p[k],f);
        }
        this.elapsed+=hairStep;
        for(const chain of this.chains)chain.step(input,config,this.elapsed,this.gust);
      }
      this.remainder=Math.max(0,dt+hairStep-offset);
      this.last=t;this.prev=p;
    }
    for(const chain of this.chains)chain.write(this.path,config);
    return this.path;
  }
}

// 轻量播放只依赖 Canvas 2D。按有效网格单元绘制，颜色在进入内循环前预乘透明度。
const softSteps=72;
function softTexture(img,w=img.naturalWidth,h=img.naturalHeight,{layer=false,premultiply=layer}={}){
  // Filter moving planes once before animating small portraits. The mesh and
  // feature coordinates stay in the original pixel space.
  const width=w,height=h;
  if(layer&&w>480){
    h=Math.round(h*480/w);
    w=480;
  }
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(layer)ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h).data;
  const active=new Uint8Array(softSteps*softSteps);
  if(premultiply){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(y*w+x)*4,a=data[k+3];
      if(!a)continue;
      if(a<255)for(let j=k;j<k+3;j++)data[j]=Math.round(data[j]*a/255);
      if(layer)active[Math.floor(y*softSteps/h)*softSteps+Math.floor(x*softSteps/w)]=1;
    }
  }
  return {w,h,sx:w/width,sy:h/height,p:new Uint32Array(data.buffer),active};
}
const softRB=0x00ff00ff;
// 一次插值处理两个八位通道。
function softMix(a,b,t){
  return (((a&softRB)*(256-t)+(b&softRB)*t)>>>8&softRB)|
    ((((a>>>8)&softRB)*(256-t)+((b>>>8)&softRB)*t)&0xff00ff00);
}
function softSample(tex,x,y){
  const {w,h,p}=tex;
  x=(x+.5)*tex.sx-.5;y=(y+.5)*tex.sy-.5;
  x=Math.max(0,Math.min(x,w-1.001));y=Math.max(0,Math.min(y,h-1.001));
  const i=x|0,j=y|0,u=(x-i)*256|0,v=(y-j)*256|0,off=j*w+i;
  return softMix(softMix(p[off],p[off+1],u),softMix(p[off+w],p[off+w+1],u),v);
}
function softOver(top,bottom){
  const remain=256-(top>>>24);
  const addRB=((bottom&softRB)*remain)>>>8&softRB;
  const addGA=(((bottom>>>8)&softRB)*remain)&0xff00ff00;
  return (top+(addRB|addGA))|0;
}
function softColor(rgb){return 0xff000000|rgb[0]|rgb[1]<<8|rgb[2]<<16;}
function softTint(value,weight){
  return 0xff000000|clamp((value&255)*weight,0,255)|clamp((value>>>8&255)*weight,0,255)<<8|clamp((value>>>16&255)*weight,0,255)<<16;
}
function softTri(r,plane,tex,a,b,c){
  // 按屏幕扫描线插值源纹理坐标。相邻三角形使用左闭右开的覆盖规则。
  if(a.y>b.y){const tmp=a;a=b;b=tmp;}
  if(b.y>c.y){const tmp=c;c=b;b=tmp;}
  if(a.y>b.y){const tmp=a;a=b;b=tmp;}
  const h=c.y-a.y;
  if(h<.0001||a.y>=r.h||c.y<=0)return;
  const sa=(c.x-a.x)/h;
  const cross=b.x-a.x-sa*(b.y-a.y);
  if(Math.abs(cross)<.0001)return;
  const ty=(c.v-a.v)/h,tx=(c.u-a.u)/h;
  const ux=(b.u-a.u-tx*(b.y-a.y))/cross,vx=(b.v-a.v-ty*(b.y-a.y))/cross;
  const limit=Math.min(r.h,Math.ceil(c.y)),dst=r.output;
  const ink=plane===3&&r.art&&r.brows;
  for(let y=Math.max(0,Math.ceil(a.y));y<limit;y++){
    const k=y-a.y,along=a.x+sa*k;
    const short=y<b.y?a.x+(b.x-a.x)*k/(b.y-a.y):b.x+(c.x-b.x)*(y-b.y)/(c.y-b.y);
    const x0=Math.max(0,Math.ceil(Math.min(along,short))),end=Math.min(r.w,Math.ceil(Math.max(along,short)));
    let u=a.u+tx*k+ux*(x0-along),v=a.v+ty*k+vx*(x0-along),index=y*r.w+x0;
    for(let x=x0;x<end;x++,index++,u+=ux,v+=vx){
      const existing=dst[index];
      if((existing>>>24)===255&&!ink)continue;
      let color=softSample(tex,u,v);
      if(!(color>>>24))continue;
      if(plane===3&&(color>>>24)>248){
        if((existing>>>24)<255)color=softFace(r,u,v,color);
        if(ink){
          const f=r.axes,X=u-f.x,Y=v-f.y;
          const qy=(f.c*Y-f.s*X)/f.w;
          if(qy<-.12&&qy>-.85){
            const qx=(f.c*X+f.s*Y)/f.w;
            dst[index]=softBrow(r,u,v,color,qx,existing);
            continue;
          }
        }
      }
      dst[index]=existing?softOver(existing,color):color;
    }
  }
}
function softMesh(r,id,tex){
  const n=softSteps,vertices=new Array((n+1)**2),indices=[];
  const [ox,oy,d,angle]=r.face,C=Math.cos(angle),S=Math.sin(angle);
  const hair=id===1||id===4||id===5,group=id===1?0:id-3;
  const art=r.art,tall=r.tall;
  function node(i,j){
    const k=j*(n+1)+i;
    if(vertices[k])return vertices[k];
    const u=i*r.width/n,v=j*r.height/n;
    const x=((u-ox)*C+(v-oy)*S)/d,y=((v-oy)*C-(u-ox)*S)/d;
    const map=r.depth?softSample(r.depth,i*223/n,j*223/n):0;
    const skull=map?(map&255)*1.54/255:.26+.75*smooth(1.45,.29,Math.hypot(x,y*.79));
    const ear=r.contact?r.contact.p[j*2*145+i*2]:0;
    const pin=(ear&255)/255;
    let z=skull,follow=1,swing=0;
    const a={u:u-.5,v:v-.5,x:0,y:0,px:x-.3*r.chin[0],py:y-.38*tall,
      pin,edgeX:1-(ear>>>8&255)/255,edgeY:1-(ear>>>16&255)/255,skull,
      jaw:smooth(tall-.56,tall-.075,y)*smooth(.93,.34,Math.abs(x-r.chin[0]))*(1-pin),
      neck:smooth(tall+.47,tall-.36,y),chest:Math.exp(-(((y-tall*1.35)/1.18)**2))};
    if(hair){
      const loose=smooth(.1,art?2.35:1.77,y);
      follow=1-.88*loose;
      z=mix(((map>>>8)&255)*1.54/255,art?.1:-.23,loose);
      swing=1;
      if(id>=4){
        const f=smooth(1.43,.80,Math.abs(x))*smooth(.93,.40,y);
        z+=.146*f;follow=mix(follow,1,f);
        const attached=art?0:smooth(.79,.37,y)*smooth(1.51,1.20,Math.abs(x));
        z=mix(z,skull+.024,attached);follow=mix(follow,1,attached);
        swing*=1-(id===4?.19:.51)*attached;
        if(id===5&&art)swing*=mix(.32,1,smooth(.03,1.15,y));
      }else if(!art){
        const temple=smooth(.79,1.055,Math.abs(x))*smooth(1.7,1.42,Math.abs(x))*smooth(-.54,-.14,y)*smooth(1.04,.6,y);
        z=mix(z,skull,temple);swing*=1-temple;follow=mix(follow,1,temple);
      }
      follow*=1-.75*smooth(1.42,2.9,Math.hypot(x*.94,(y+.3)*.76))*smooth(.05,1.78,y);
      const side=smooth(-.55,.55,x);
      a.weights=new Float32Array(8);a.offset=group*16;
      for(let s=0;s<2;s++){
        const base=group*4+s,span=r.hair.spans;
        let f=clamp((y-span[base])/(span[base+2]-span[base]));
        f=mix(f,f*f*(3-2*f),group===0?.27:.72);
        const g=1-f,amount=swing*(s?side:1-side)*(1-pin+(id>=4&&!art?pin*smooth(.06,.34,-y):0));
        for(const [l,val] of [4*f*g**3,6*f*f*g*g,4*g*f**3,f**4].entries())a.weights[l*2+s]=val*amount;
      }
      a.tilt=.034*swing*smooth(0,1.4,y)*(1-pin);
      follow*=smooth(5.3,2.8,Math.hypot(x,y));
    }
    a.follow=follow;a.z=z;
    return vertices[k]=a;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=y*n+x;
    if(!tex.active[k]&&!tex.active[k-1]&&!tex.active[k+1]&&!tex.active[k-n]&&!tex.active[k+n])continue;
    indices.push(node(x,y),node(x+1,y),node(x,y+1),node(x+1,y+1));
  }
  return {vertices:vertices.filter(Boolean),indices,tex,id};
}
function softProject(r,mesh,crop,path){
  const {id,tex,vertices,indices}=mesh;
  const p=r.pose,d=r.face[2],s=r.w/crop[2],a=r.face[3],C=d*Math.cos(a),S=d*Math.sin(a);
  const yaw=-p.yaw*(r.art?.143:.174),pitch=-p.pitch*(r.art?.112:.132),roll=.088*p.roll;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
  const jaw=.05*clamp(.91*p.jaw+.19*p.part)*(1-p.seal)-.015*p.chinLift;
  for(const v of vertices){
    let dx=0,dy=0;
    if(id===2){
      dx=(.031*p.yaw-.034*p.roll)*v.neck;dy=-.013*p.breath*v.chest+.026*p.pitch*v.neck;
    }else{
      const z=mix(v.z,v.skull,v.pin),X=cy*v.px-sy*z,Z=sy*v.px+cy*z,Y=cp*v.py-sp*Z;
      const foreshorten=1+.048*(sp*v.py+cp*Z-z),f=mix(v.follow,1,v.pin);
      dx=((cr*X-sr*Y)*foreshorten-v.px+p.yaw*.023)*f;
      dy=((sr*X+cr*Y)*foreshorten-v.py+p.pitch*.018-.013*p.breath)*f;
      if(id===3){dx+=.064*p.jawX*v.jaw;dy+=jaw*v.jaw;}
      if(v.weights){
        dx+=v.tilt*p.roll;
        for(let m=0;m<8;m++){
          const amount=v.weights[m],k=v.offset+m*2;
          dx+=path[k]*amount;dy+=path[k+1]*amount;
        }
      }
    }
    const moveX=C*dx-S*dy,moveY=C*dy+S*dx;
    let offset=moveX*(id===1?v.edgeX:1);
    if(id===1&&r.art)offset=clamp(offset,-.64*(v.u+.5),.64*(r.width-v.u-.5));
    v.x=(v.u+.5-crop[0]+offset)*s-.5;
    v.y=(v.v+.5-crop[1]+moveY*(id===1&&moveY<0?v.edgeY:1))*s-.5;
  }
  for(let k=0;k<indices.length;k+=4){
    const tl=indices[k],tr=indices[k+1],bl=indices[k+2],br=indices[k+3];
    softTri(r,id,tex,tl,tr,bl);
    softTri(r,id,tex,tr,bl,br);
  }
}

// 眼、眉和口腔只在局部计算。位置、闭唇约束、眼睑图集与高清路径共用。
function softBasis(axis){
  return {x:axis[0]-.5,y:axis[1]-.5,w:axis[2],c:Math.cos(axis[3]),s:Math.sin(axis[3])};
}
function softMouth(r,x,y,raw){
  const p=r.pose,m=r.lip;
  const smile=mix(p.smileL,p.smileR,smooth(-.16,.16,x)),press=p.seal;
  const open=r.open,round=r.round;
  x-=.072*p.jawX*smooth(-.035,.205,y)*smooth(.89,.33,y);
  x/=1+(.131*smile+.121*p.spread-.246*round-.033*open-.063*p.tight+.057*p.dimple-.062*p.suck)*smooth(1.06,.48,Math.abs(x))*smooth(.60,.165,Math.abs(y));
  const i=1028+2*clamp(Math.round((x+.5)*256),0,256),top=r.strip[i],bot=r.strip[i+1];
  const width=Math.max(0,1-(x/(r.art?.479-.036*round:.452-.115*round+.012*p.spread))**2)**.79;
  const rest=(bot-top)*(1-press)*(1-open);
  const gap=rest+width*open*(r.art?.493:.314+.044*round)*(1-.158*smile-.068*p.spread)*(1-.84*p.bite);
  const side=clamp(x,-.56,.56),corner=smooth(.04,.56,Math.abs(x))*smooth(.87,.57,Math.abs(x));
  const mid=r.midMouth,base=mid-r.tilt*side,down=p.sad*(1-.82*smile);
  const ease=smooth(.86,.55,Math.abs(x));
  const target=base+(r.art?.128:.114)*4*side*side-.009;
  const drop=down*ease*(target-.5*(top+bot)+.057*open*corner);
  const upturn=r.art?ease*(.5*(top+bot)-base+clamp(.078+mid,.126,.234)*4*side*side):.082*corner;
  const offset=drop-upturn*smile-corner*(.013*p.spread+.028*p.puff+.015*p.dimple)+
    (.014*round-.009*smile-.038*p.chinLift+.017*p.lower)*smooth(.84,.4,Math.abs(x))+.038*corner*round;
  const hi=top+(bot-top)*(.5*press+.23*open)+offset-(.242+.046*p.spread+.126*round)*(gap-rest)-.04*p.upper*width-.021*p.bite*width,lo=hi+gap;
  const up=y<(hi+lo)*.5,edge=up?hi:lo,dist=Math.abs(y-edge);
  const delta=edge-(up?top:bot);
  let sy=y-delta*(up?smooth(.35+Math.abs(delta)*1.3,.065,dist):smooth(.67+Math.abs(delta)*1.34,.126,dist));
  sy+=(up?-1:1)*(.054*p.suck+.019*p.tight-.017*p.funnel+.032*press)*smooth(.53,.16,Math.abs(x))*smooth(.33,.1,dist)*smooth(0,.071,dist);
  const aa=Math.max(.9*r.pixel,.83)/m.w;
  const area=clamp((y-hi)/aa+.5)-clamp((y-lo)/aa+.5);
  let surface=softSample(r.skin,m.x+m.w*(m.c*x-m.s*sy),m.y+m.w*(m.s*x+m.c*sy));
  const changed=clamp(Math.max(open,press)*5+Math.max(round,p.spread)*.71+Math.max(smile,down)*r.traced);
  if(r.art){
    surface=softMix(surface,r.tone,256*changed*smooth(.127,.055,dist)*smooth(.59,.475,Math.abs(x))|0);
  }
  if(area>0){
    let inside;
    if(r.art){
      const f=(y-hi)/Math.max(.0001,gap);
      inside=softMix(0xff352d5d,0xff999af3,232*smooth(.15,.92,f-x*x+.17*p.tongue)|0);
      if(f<.035+.115*p.spread+.14*p.upper-1.2*x*x)inside=0xffd5e7ee;
    }else{
      const z=x*(1.03+.22*p.spread+.12*smile-.31*p.round);
      const v=y-(r.strip[1284]+.017+.018*p.spread+.015*smile-.047*p.round+.022*p.bite);
      const gapY=Math.max(.011,.023+.159*open+.030*p.round-.02*p.spread);
      let ty=v<0?.423+v*2.2:v<gapY?mix(.423,.758,v/gapY):.758+(v-gapY)*2.15;
      ty+=.062*p.tongue*Math.exp(-(((ty-.56)/.105)**2));
      inside=softTint(softSample(r.oral,(.5+z)*(r.oral.w-1),clamp(ty,.074,.954)*(r.oral.h-1)),(.72+.36*smooth(.47,.40,ty))*(.75+.25*smooth(0,.032,dist)));
      inside=softMix(0xff170f30,inside,256*(.28+.72*smooth(.455,.149,Math.abs(x)))|0);
    }
    surface=softMix(surface,inside,256*area*(bot-top>.007?changed:1)|0);
  }
  if(r.art)surface=softMix(surface,r.ink,238*changed*smooth(.518,.45,Math.abs(x))*Math.exp(-((dist/Math.max(aa,.01))**2))|0);
  return softMix(raw,surface,256*smooth(-.64,-.23,y)*smooth(1.09,.95,Math.abs(x))*smooth(1.66,1.23,y)|0);
}
function softGaze(r,j,x,y,weight,color){
  if(weight<=.0001)return color;
  const t=r.pupil[j],a=x-t[0],b=y-t[1];
  const q=(a-r.lookX)*r.projX,v=(b-r.lookY)*r.projY;
  const old=smooth(1.56,1.12,Math.abs(a)/t[2]);
  const iris=smooth(1.105,.875,Math.sqrt((q/t[2])**2+(v/t[3])**2));
  if(old+iris===0)return color;
  const white=old?softSample(r.surface,168*j+83.5+168*x,503.5+168*y):color;
  const pigment=iris?softSample(r.surface,168*j+83.5+168*(q+t[0]),615.5+168*(v+t[1])):color;
  const moved=softMix(softMix(color,white,old*256|0),pigment,iris*256|0);
  return softMix(color,moved,weight*256|0);
}
// 读取预乘色的独立眼睛部件，坐标由眼角轴给出，转头和侧脸不改变叠放顺序。
function inkSample(tex,j,k,x,y){
  return softSample(tex,256*k+clamp(127.5+160*x,2,253),192*j+clamp(95.5+160*y,2,189));
}
function softInkEye(r,j,x,y,raw,bottom,hi,lo,cover,blink,squint){
  const image=r.inkEye,p=r.pose;
  const skin=inkSample(image,j,0,x,y),alpha=skin>>>24;
  if(!alpha)return raw;
  const pressure=clamp(blink+.27*squint),h=y-hi;
  const density=(1-.59*pressure)*(1-.63*pressure*smooth(-.22,-.47,j?x:-x));
  const upper=softMix(inkSample(image,j,3,x,h/density),0,256*pressure*smooth(.405,.58,Math.abs(x))|0);
  const lower=inkSample(image,j,4,x,bottom+y-lo);
  const frame=inkSample(image,j,5,x,y);
  const fold=smooth(.56,.31,Math.abs(x));
  const crease=Math.exp(-(((h+.106+.056*pressure)/.013)**2));
  const shade=1-fold*(.045*crease+.082*Math.exp(-((h/.068)**2))+.032*Math.exp(-(((y-lo-.034)/.061)**2)));
  let paint=softTint(skin,shade*255/alpha);
  if(cover>0){
    const white=inkSample(image,j,1,x,y);
    const iris=inkSample(image,j,2,x-.095*p.gazeX,y-.073*p.gazeY);
    const eye=softTint(softOver(iris,white),1-.14*Math.exp(-((h/.057)**2)));
    paint=softMix(paint,eye,256*cover*smooth(.49,.39,Math.abs(x))|0);
  }
  paint=softMix(paint,softOver(lower,paint),256*smooth(.98,.56,pressure)|0);
  paint=softOver(frame,softOver(upper,paint));
  const change=smooth(0,.135,Math.max(blink,squint,p.wide));
  const gazeOnly=cover*smooth(0,.20,Math.hypot(p.gazeX,p.gazeY))*smooth(.49,.36,Math.abs(x));
  return softMix(raw,paint,(alpha+(alpha>>>7))*Math.max(change,gazeOnly)|0);
}
function softEye(r,j,x,y,qx,qy,raw){
  const p=r.pose,axis=r.eyes[j],blink=j?p.blinkR:p.blinkL;
  const i=514*j+2*clamp(Math.round((x+.5)*256),0,256);
  const top=r.strip[i],bottom=r.strip[i+1],gap=bottom-top;
  const lift=r.lift[j],smile=j?p.smileR:p.smileL;
  const squint=clamp(p.squint+.32*p.cheek+(r.inkEye?.16*smile*p.cheek:0));
  const shut=Math.max(0,1-4*x*x)*(r.art?.09-.177*smile:.095-.042*smile-.036*squint);
  const hi=mix(top+gap*(.19*squint-.13*p.wide),shut,blink);
  const lo=mix(bottom-gap*(.34*squint-.046*p.wide),shut,blink);
  const aa=Math.max(r.pixel,.95)/axis.w;
  const cover=clamp((y-hi)/aa+.5)-clamp((y-lo)/aa+.5);
  if(r.inkEye){
    if(!blink&&!squint&&!p.wide&&!(cover&&(p.gazeX||p.gazeY)))return raw;
    return softInkEye(r,j,x,y,raw,bottom,hi,lo,cover,blink,squint);
  }
  if(r.surface&&!blink&&!squint&&!p.wide&&!lift&&(!r.lookWeight||y<hi-aa||y>lo+.044+2*aa))return raw;
  const gaze=r.surface?0:cover*smooth(.47,.13,Math.abs(x))*(1-blink);
  const edge=Math.max(aa,.023);
  let directed=0;
  if(r.surface&&r.lookWeight){
    const pupil=r.pupil[j],excess=pupil[1]+pupil[3]-pupil[4];
    const closure=clamp(blink+(1-blink)*p.squint*.21);
    const rim=clamp(excess,0,.044)*smooth(.019,.043,excess)*smooth(.34,.065,Math.abs(x-pupil[0]))*smooth(.35,.02,closure);
    directed=r.lookWeight*smooth(-.20*edge,1.45*edge,y-hi)*smooth(-1.65*edge,.48*edge,lo+rim-y)*smooth(.49,.36,Math.abs(x))*smooth(.94,.66,closure);
  }
  const dx=x-(r.art?.077:.119)*p.gazeX*gaze;
  let dy=y-(r.art?.073:.054)*p.gazeY*gaze+(hi<top?top-hi:0)*smooth(.23,.03,Math.abs(y-hi));
  if(gaze>.001)dy=mix(dy,clamp(dy,top,bottom),gaze);
  const ball=r.surface&&hi>=top?raw:softSample(r.skin,axis.x+axis.w*(axis.c*dx-axis.s*dy),axis.y+axis.w*(axis.s*dx+axis.c*dy));
  if(r.lids){
    const pressure=clamp(blink+(1-blink)*p.squint*.21);
    const active=smooth(0,.17,Math.max(pressure,lift))*smooth(-.245,-.156,qy)*smooth(.367,.233,qy)*smooth(.429,.297,Math.abs(Math.abs(qx)-.5));
    if(active<.0001)return directed?softGaze(r,j,x,y,directed,ball):ball;
    const u=clamp(qx*512/4.45+120,3,236),v=clamp(qy*512/4.45+49,2,93);
    const a=pressure*12,b=lift*2,c=Math.floor(a),d=Math.floor(b);
    const left=c*240+u,right=Math.min(c+1,12)*240+u,above=d*96+v,below=Math.min(d+1,2)*96+v;
    const f=(a-c)*256|0;
    const lid=softMix(softMix(softSample(r.lids,left,above),softSample(r.lids,right,above),f),
      softMix(softSample(r.lids,left,below),softSample(r.lids,right,below),f),(b-d)*256|0);
    const rest=softMix(ball,lid,active*256|0);
    return directed?softGaze(r,j,x,y,directed,rest):rest;
  }
  const pressure=smooth(0,.24,blink+.22*squint);
  const erase=smooth(top-.23,top-.098,y)*smooth(bottom+.129,bottom+.045,y)*smooth(.58,.48,Math.abs(x));
  const skin=softMix(raw,r.tone,256*pressure*erase|0);
  const iris=softMix(skin,directed?softGaze(r,j,x,y,directed,ball):ball,256*cover|0);
  const thickness=(.009+.028*clamp(.68+.93*(j?x:-x)))*Math.sqrt(Math.max(0,1-4*x*x));
  const lash=smooth(thickness+aa,.004,Math.abs(y-hi))*smooth(.518,.43,Math.abs(x));
  return softMix(iris,r.ink,250*pressure*lash|0);
}
function softFace(r,x,y,raw){
  const f=r.axes,X=x-f.x,Y=y-f.y;
  const qx=(f.c*X+f.s*Y)/f.w,qy=(f.c*Y-f.s*X)/f.w;
  const j=+(qx>0),ax=Math.abs(qx),p=r.pose;
  if(qy<-.92||ax>1.07)return raw;
  if(qy<-.26&&!r.browMotion&&!r.inkEye)return raw;
  const guard=r.guard&&qy<.36?r.guard.p[(y+.5|0)*r.width+(x+.5|0)]>>>24:0;
  if(guard>=255&&qy>-.23)return raw;
  let color=raw;
  if(r.inkEye?qy>-.49&&qy<.49&&ax<1.06:qy>-.27&&qy<.38&&ax>.13&&ax<.88){
    const t=r.eyes[j],dx=x-t.x,dy=y-t.y;
    const u=(dx*t.c+dy*t.s)/t.w,v=(dy*t.c-dx*t.s)/t.w;
    if(Math.abs(u)<(r.inkEye?.78:.74)&&Math.abs(v)<.88){
      color=softEye(r,j,u,v,qx,qy,raw);
      if(r.inkEye&&Math.abs(v)<.57)return color;
    }
  }
  if(qy>0){
    const t=r.lip,dx=x-t.x,dy=y-t.y;
    const u=(dx*t.c+dy*t.s)/t.w,v=(dy*t.c-dx*t.s)/t.w;
    if(Math.abs(u)<1.09&&v>-.64&&v<1.66)color=softMouth(r,u,v,raw);
    else if((r.lift[j]>.001||p.nose||p.puff)&&qy<1.04&&qy>.15&&ax<.92){
      const z=Math.exp(-(((ax-.58)/.31)**2+((qy-.53)/.32)**2))*r.lift[j];
      const nose=p.nose*Math.exp(-(((ax-.18)/.13)**2+((qy-r.nose[1]+.1)/.17)**2));
      const move=f.w*(.054*z+.04*nose+.014*p.puff*z);
      const sample=softSample(r.skin,x-f.s*move,y+f.c*move);
      if((sample>>>24)>248){
        const cheek=softTint(sample,1+.035*z);
        if(r.inkEye){
          // Fade in the cheek motion below the separate eyelids and glasses.
          const blend=smooth(.15,.32,qy)*smooth(1.04,.83,qy)*smooth(.92,.75,ax)*
            smooth(r.rig.rimCount?.48:.30,r.rig.rimCount?.70:.49,qy);
          color=softMix(color,cheek,256*blend|0);
        }else color=cheek;
      }
    }
  }
  if(guard)color=softMix(color,raw,guard);
  if(!r.art&&qy<-.10&&r.brows&&r.browMotion)return softBrow(r,x,y,color,qx,0,qy);
  return color;
}
function softBrow(r,x,y,color,qx,over,qy){
  if(r.surface&&(qy<-.86||Math.abs(qx)<.02))return color;
  // 插画眉线按前发的实际遮挡减弱，而非完全擦除。
  const p=r.pose,f=r.axes,j=+(qx>0),a=r.range[j],inner=smooth(.75,.02,(Math.abs(qx)-a[0])/a[1]);
  const lift=mix(p.outer,p.inner,inner)+(j?p.browR:p.browL);
  const h=Math.max(r.art?-.063:r.lenses?-.044:-.076,clamp(lift,-1,1)*(r.art?.115:.102)-.059*p.knit*(.33+.67*inner));
  const dx=(j?1:-1)*.042*p.knit*(.45+.55*inner);
  if(r.surface){
    const full=r.nativeBrow;
    const a=full?x:(qx+1.5)*112-.5,b=full?y:(qy+1.5)*112-.5;
    const orig=softSample(r.brows,a,b);
    const next=softSample(r.brows,a+(full?f.w*(f.c*dx-f.s*h):112*dx),b+(full?f.w*(f.s*dx+f.c*h):112*h));
    if(!((orig|next)&0xffffff))return color;
    let out=0xff000000;
    for(let k=0;k<24;k+=8)out|=Math.min(255,Math.round((color>>>k&255)*(255-(next>>>k&255))/Math.max(9,255-(orig>>>k&255))))<<k;
    return out;
  }
  const orig=softSample(r.brows,x,y),next=softSample(r.brows,x+f.w*(f.c*dx-f.s*h),y+f.w*(f.s*dx+f.c*h));
  const material=over?softOver(over,color):color,cover=(over>>>24)/255;
  if(!((orig|next)&0xffffff))return material;
  let value=0xff000000;
  for(let k=0;k<24;k+=8)value|=clamp((material>>>k&255)+(orig>>>k&255)*(1-cover)-(next>>>k&255)*(1-.36*cover),0,255)<<k;
  return value;
}

class CanvasPortrait{
  constructor(canvas,oral){
    this.canvas=canvas;this.cpu=true;
    this.ctx=canvas.getContext('2d',{alpha:true,willReadFrequently:true});
    this.oral=softTexture(oral);
  }
  use(img,rig,m={}){
    this.width=img.naturalWidth;this.height=img.naturalHeight;
    this.material=m;
    this.palette=patchPalette(img,rig);
    this.hasParts=!!(m.torso&&m.back&&m.face&&m.fringe&&m.locks);
    this.surface=photoMaps(m,rig)?softTexture(m.softLight):null;
    this.nativeBrow=!!this.surface&&nativeBrow(m);
    this.browMap=this.surface?m.browOpacity:m.browMap;
    this.brows=this.browMap?softTexture(this.browMap):null;
    this.contact=m.earBind?softTexture(m.earBind,145,145):null;
    this.depth=m.depth?softTexture(m.depth):null;
    this.lids=m.eyelids?softTexture(m.eyelids):null;
    // Six tiles per eye. Keep full resolution so sampling cannot bleed between tiles.
    this.inkEye=rig.style==='art'&&m.eyeKit?.naturalWidth===1536&&m.eyeKit.naturalHeight===384
      ?softTexture(m.eyeKit,1536,384,{premultiply:true}):null;
    this.lenses=!!m.frameLock;
    const plane=pic=>softTexture(pic,this.width,this.height,{layer:true});
    this.textures=this.hasParts?[null,...[m.back,m.torso,m.face,m.fringe,m.locks].map(plane)]:[null,null,null,plane(img)];
    this.skin=this.textures[3];this.hair=null;
    this.setRig(rig);
  }
  setRig(rig){
    validateRig(rig,this.width,this.height);this.rig=rig;
    this.face=faceBasis(rig);this.axes=softBasis(this.face);
    this.art=rig.style==='art';
    const {axes,strip}=outlines(rig);
    if(!this.art)alignSeam(strip,axes[2],this.palette);
    this.pupil=rig.iris.map((pt,i)=>{
      const pos=local(pt,axes[i]),u=clamp((pos[0]+.5)*256,0,256);
      const k=514*i+2*Math.min(255,Math.floor(u))+1;
      return [...pos,...irisSize(rig,i),mix(strip[k],strip[k+2],u-Math.min(255,Math.floor(u)))];
    });
    this.strip=strip;this.lip=softBasis(axes[2]);this.eyes=axes.slice(0,2).map(softBasis);
    this.chin=local(rig.chin,this.face);this.nose=local(rig.nose,this.face);
    this.tall=clamp(this.chin[1],.75,2.1);
    this.tilt=clamp(Math.tan(axes[2][3]-this.face[3]),-.18,.18);
    this.midMouth=.5*(strip[1284]+strip[1285]);
    this.traced=+this.art*smooth(.036,.008,strip[1285]-strip[1284]);
    this.tone=softColor(rig.skin||this.palette.skin);this.ink=softColor(rig.ink||this.palette.ink);
    this.range=rig.brows.map(row=>{
      const xs=row.map(pt=>Math.abs(local(pt,this.face)[0]));
      return [Math.min(...xs),Math.max(.12,Math.max(...xs)-Math.min(...xs))];
    });
    const regions=this.hasParts&&Number.isInteger(rig.rimCount)?rig.front?.slice(0,rig.rimCount):rig.front;
    this.guard=null;
    if(!this.inkEye&&(regions?.length||this.material.frameLock)){
      const canvas=document.createElement('canvas');
      canvas.width=this.width;canvas.height=this.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(this.lenses)ctx.drawImage(this.material.frameLock,0,0,canvas.width,canvas.height);
      for(const region of regions||[]){
        ctx.beginPath();region.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x,y));ctx.closePath();ctx.fill();
      }
      this.guard={w:this.width,h:this.height,p:new Uint32Array(ctx.getImageData(0,0,this.width,this.height).data.buffer)};
    }
    const {spans,top}=this.hasParts?hairSpans(this.material,this.face,this.art):{top:Infinity};
    this.hairTop=top;
    const settings=this.hair?.settings;
    this.hair=new StrandMotion(spans,this.art);if(settings)this.hair.settings=settings;
    this.meshes=this.textures.map((tex,i)=>tex?softMesh(this,i,tex):null);
  }
  draw(values,opts={}){
    const p=this.pose=checked(values),ctx=this.ctx;
    const w=this.w=this.canvas.width,h=this.h=this.canvas.height;
    const crop=[0,0,this.width,this.height];
    const path=this.hair.update(p,opts.time,opts.resetHair);
    if(this.frame?.width!==w||this.frame.height!==h){
      this.frame=ctx.createImageData(w,h);
      this.output=new Uint32Array(this.frame.data.buffer);
    }
    this.output.fill(0);
    if(this.surface){
      this.lookX=p.gazeX*.125;this.lookY=p.gazeY*.054;
      this.lookWeight=smooth(0,.20,Math.hypot(p.gazeX,p.gazeY));
      this.projX=1/Math.sqrt(1-(this.lookX/.53)**2);
      this.projY=1/Math.sqrt(1-(this.lookY/.53)**2);
    }
    this.browMotion=p.inner||p.outer||p.knit||p.browL||p.browR;
    this.pixel=crop[2]/w;
    this.open=clamp(.92*p.jaw+.5*p.part+.10*p.upper+.16*p.lower+.14*p.funnel)*(1-p.seal)*(1-.49*p.tight)*(1-.43*p.suck);
    this.round=1-(1-p.round)*(1-.61*p.funnel);
    this.lift=[cheekResponse(p.smileL,p.cheek,p.squint),cheekResponse(p.smileR,p.cheek,p.squint)];
    // 前面的不透明像素完成后，跳过同一位置的脸、衣服和后发采样。
    for(let i=this.meshes.length-1;i>=1;i--){
      const m=this.meshes[i];
      if(!m)continue;
      softProject(this,m,crop,path);
    }
    // The mesh compositor produces premultiplied pixels. ImageData expects straight RGBA.
    const rgba=this.frame.data;
    for(let i=3;i<rgba.length;i+=4){
      const alpha=rgba[i];
      if(alpha===255||!alpha)continue;
      const scale=255/alpha;
      rgba[i-3]*=scale;
      rgba[i-2]*=scale;
      rgba[i-1]*=scale;
    }
    ctx.putImageData(this.frame,0,0);
    return crop;
  }
}

export { CanvasPortrait, hairOptions, readImage, validateRig };
