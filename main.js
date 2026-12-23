// ---------------- Config ----------------
const LANES = [-2.4, 0, 2.4];
const SEG_LEN = 20;
const NUM_SEG = 12;
const VIEW = NUM_SEG * SEG_LEN;


// Polyfill for CanvasRenderingContext2D.prototype.roundRect for compatibility with older browsers
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    if (typeof r === 'number') r = [r, r, r, r];
    else if (Array.isArray(r)) {
      if (r.length === 1) r = [r[0], r[0], r[0], r[0]];
      else if (r.length === 2) r = [r[0], r[1], r[0], r[1]];
      else if (r.length === 3) r = [r[0], r[1], r[2], r[1]];
    } else r = [0, 0, 0, 0];
    const rLT = r[0], rRT = r[1], rRB = r[2], rLB = r[3];
    this.beginPath();
    this.moveTo(x + rLT, y);
    this.lineTo(x + w - rRT, y);
    this.arcTo(x + w, y, x + w, y + rRT, rRT);
    this.lineTo(x + w, y + h - rRB);
    this.arcTo(x + w, y + h, x + w - rRB, y + h, rRB);
    this.lineTo(x + rLB, y + h);
    this.arcTo(x, y + h, x, y + h - rLB, rLB);
    this.lineTo(x, y + rLT);
    this.arcTo(x, y, x + rLT, y, rLT);
    this.closePath();
    return this;
  };
}

// ---------------- Obstacle Textures & Keying ----------------
function smoothstep(min, max, value) {
  const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return x * x * (3 - 2 * x);
}

function makeChromaTexture(url, keyColor) {
  const tex = new THREE.Texture();
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const idata = cx.getImageData(0, 0, cv.width, cv.height);
    const d = idata.data;
    
    if (keyColor === 'black') {
      for (let i = 0; i < d.length; i += 4) {
        // key out dark black pixels (r, g, b < 30)
        if (d[i] < 30 && d[i+1] < 30 && d[i+2] < 30) {
          d[i+3] = 0;
        }
      }
    } else if (keyColor === 'dog') {
      const cx_center = cv.width / 2;
      const cy_center = cv.height / 2;
      for (let x = 0; x < cv.width; x++) {
        for (let y = 0; y < cv.height; y++) {
          const idx = (y * cv.width + x) * 4;
          const dx = (x - cx_center) / cx_center;
          const dy = (y - cy_center) / cy_center;
          const dist = Math.sqrt(dx*dx + dy*dy);
          // Smooth circular fade out to blend the dog photo as a sci-fi hologram
          const alpha = 1.0 - smoothstep(0.48, 0.88, dist);
          d[idx+3] = Math.min(d[idx+3], alpha * 255);
        }
      }
    }
    cx.putImageData(idata, 0, 0);
    tex.image = cv;
    tex.needsUpdate = true;
  };
  img.src = url;
  return tex;
}

const dogTex = makeChromaTexture('ob_dog.jpg', 'dog');
const arm1Tex = makeChromaTexture('ob_arm1.png', 'black');
const arm2Tex = makeChromaTexture('ob_arm2.png', 'black');
const arm3Tex = makeChromaTexture('ob_arm3.png', 'black');



const MAPS = {
  temple: { sky:0x9fd0ff, fog:0xcdb98a, ground:0xb89a64, side:0x6f5a33, accent:0xc9a45a, light:0xfff2d0, deco:0x4f7a3a, decoType:'tree' },
  jungle: { sky:0x6fd0a0, fog:0x2f7d55, ground:0x6f7a3e, side:0x3f5a33, accent:0x8fbf5a, light:0xeaffe0, deco:0x2f7d3a, decoType:'tree' },
  snow:   { sky:0xdff1ff, fog:0xc9dceb, ground:0xcad8e4, side:0xa8bccb, accent:0xffffff, light:0xffffff, deco:0xe8f4ff, decoType:'rock' },
  lava:   { sky:0xff8a4d, fog:0x7a1f12, ground:0x5b2c1c, side:0x4a221a, accent:0xff6a2a, light:0xffd0a0, deco:0x6a2218, decoType:'rock' }
};
const MAP_LIST = [['temple','Temple'],['jungle','Jungle'],['snow','Snow'],['lava','Lava']];
const CHARS = {
  green:{ name:'p(x)ROBO', body:0xffffff, joint:0x151515, glow:0x33ff66, image:'pxrobo.png' },
  p01:  { name:'baby Franklin', body:0xffffff, joint:0x151515, glow:0x3399ff, image:'babyfranklin.png' }
};
const CHAR_LIST = ['green','p01'];

let selMap = localStorage.getItem('tr_map') || 'temple';
let selChar = localStorage.getItem('tr_char') || 'green';
if(!MAPS[selMap]) selMap='temple'; if(!CHARS[selChar]) selChar='green';

// ---------------- Audio ----------------
let muted=false, actx=null;
function ensureAudio(){ if(!actx){ try{ actx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} } }
function beep(f,d,t,v){ if(muted||!actx) return; try{ const o=actx.createOscillator(),g=actx.createGain();
  o.type=t||'square'; o.frequency.value=f; g.gain.value=v||0.06; o.connect(g); g.connect(actx.destination);
  const tt=actx.currentTime; o.start(tt); g.gain.exponentialRampToValueAtTime(0.0001,tt+(d||0.12)); o.stop(tt+(d||0.12)); }catch(e){} }
const sfx={ coin:()=>beep(880,0.1,'square',0.05), gem:()=>{beep(1200,0.12,'triangle',0.06);beep(1600,0.1,'triangle',0.05);}, jump:()=>beep(520,0.16,'sine',0.07),
  slide:()=>beep(300,0.14,'sawtooth',0.05), hit:()=>beep(150,0.4,'sawtooth',0.13),
  power:()=>{beep(660,0.1,'triangle',0.07);beep(990,0.14,'triangle',0.07);} };

// ---------------- Three.js setup ----------------
const canvas=document.getElementById('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(70,1,0.1,500);
const ambient=new THREE.AmbientLight(0xffffff,0.65); scene.add(ambient);
const hemi=new THREE.HemisphereLight(0xffffff,0x444422,0.5); scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffffff,1.05); sun.position.set(-8,22,6); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.near=1; sun.shadow.camera.far=90;
sun.shadow.camera.left=-22; sun.shadow.camera.right=22; sun.shadow.camera.top=22; sun.shadow.camera.bottom=-22;
sun.shadow.bias=-0.0005; scene.add(sun);

function onResize(){ const w=window.innerWidth,h=window.innerHeight; renderer.setSize(w,h); camera.aspect=w/h; camera.updateProjectionMatrix(); }
window.addEventListener('resize',onResize); onResize();

// ---------------- Environment ----------------
let segments=[], decoMeshes=[];
const trackGroup=new THREE.Group(); scene.add(trackGroup);
const envGroup=new THREE.Group(); scene.add(envGroup);
const itemGroup=new THREE.Group(); scene.add(itemGroup);

function makeDeco(M, x, z) {
  const g = new THREE.Group();
  if (selMap === 'temple') {
    // Classic temple pine trees
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3.5, 7), new THREE.MeshStandardMaterial({color: 0x6b4a2a}));
    trunk.position.y = 1.75; trunk.castShadow = true; g.add(trunk);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.5, 8), new THREE.MeshStandardMaterial({color: M.deco}));
    leaf.position.y = 5; leaf.castShadow = true; g.add(leaf);
    const leaf2 = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 8), new THREE.MeshStandardMaterial({color: M.deco}));
    leaf2.position.y = 6.6; g.add(leaf2);
    const bush = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 8), new THREE.MeshStandardMaterial({color: M.deco}));
    bush.position.set(1.6, 0.7, 0.6); bush.scale.y = 0.7; g.add(bush);
  } else if (selMap === 'jungle') {
    // Tropical broad-leaf jungle trees
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 4, 8), new THREE.MeshStandardMaterial({color: 0x4d3319, roughness: 0.9}));
    trunk.position.y = 2; trunk.castShadow = true; g.add(trunk);
    const c1 = new THREE.Mesh(new THREE.SphereGeometry(2.0, 8, 8), new THREE.MeshStandardMaterial({color: 0x1b5e20, roughness: 0.9}));
    c1.position.y = 5.2; c1.scale.set(1.2, 0.8, 1); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), new THREE.MeshStandardMaterial({color: 0x2e7d32}));
    c2.position.set(-0.8, 6.0, 0.4); g.add(c2);
    const c3 = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), new THREE.MeshStandardMaterial({color: 0x4caf50}));
    c3.position.set(0.8, 5.8, -0.4); g.add(c3);
  } else if (selMap === 'snow') {
    // Snowy pine trees with white snow caps
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 3.5, 7), new THREE.MeshStandardMaterial({color: 0x454d55}));
    trunk.position.y = 1.75; trunk.castShadow = true; g.add(trunk);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(2.0, 4.2, 8), new THREE.MeshStandardMaterial({color: 0x5a788c}));
    leaf.position.y = 4.8; leaf.castShadow = true; g.add(leaf);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(2.08, 1.2, 8), new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.5}));
    snow.position.y = 4.1; g.add(snow);
    const leaf2 = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.8, 8), new THREE.MeshStandardMaterial({color: 0x5a788c}));
    leaf2.position.y = 6.2; g.add(leaf2);
    const snow2 = new THREE.Mesh(new THREE.ConeGeometry(1.46, 0.9, 8), new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.5}));
    snow2.position.y = 5.7; g.add(snow2);
  } else {
    // Lava volcanic rock spikes
    const rock = new THREE.Mesh(new THREE.ConeGeometry(1.4, 6, 5), new THREE.MeshStandardMaterial({color: 0x221a15, roughness: 0.95, flatShading: true}));
    rock.position.y = 3; rock.castShadow = true; g.add(rock);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.5, 0.15), new THREE.MeshBasicMaterial({color: 0xff3300}));
    glow.position.set(0.6, 2.5, 0.6); glow.rotation.y = Math.PI / 4; g.add(glow);
  }
  g.position.set(x, 0, z);
  return g;
}

function makeRuin(M, x, z) {
  const g = new THREE.Group();
  if (selMap === 'temple') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 4 + Math.random() * 2, 1.4), new THREE.MeshStandardMaterial({color: M.side, roughness: 0.95}));
    wall.position.y = 2; wall.castShadow = true; g.add(wall);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.6, 1.8), new THREE.MeshStandardMaterial({color: M.accent}));
    top.position.y = 4.3; g.add(top);
  } else if (selMap === 'jungle') {
    // Mossy overgrown ruins
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 4 + Math.random() * 2, 1.4), new THREE.MeshStandardMaterial({color: 0x2e3b2e, roughness: 0.98}));
    wall.position.y = 2; wall.castShadow = true; g.add(wall);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.6, 1.8), new THREE.MeshStandardMaterial({color: 0x4f7d3a}));
    top.position.y = 4.3; g.add(top);
    const vine = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.1, 6, 16), new THREE.MeshStandardMaterial({color: 0x1b5e20}));
    vine.rotation.y = Math.PI / 2; vine.position.set(0.2, 2.2, 0); g.add(vine);
  } else if (selMap === 'snow') {
    // Sci-Fi frozen metallic debris
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5, 0.8), new THREE.MeshStandardMaterial({color: 0x4f5d75, metalness: 0.8, roughness: 0.2}));
    panel.position.y = 2.5; panel.castShadow = true; g.add(panel);
    const ice = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 1.0), new THREE.MeshStandardMaterial({color: 0xaaddff, roughness: 0.1, opacity: 0.6, transparent: true}));
    ice.position.set(0, 4.2, 0); g.add(ice);
  } else {
    // Volcanic obsidian crystal monolith
    const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0, 1.2, 6, 4), new THREE.MeshStandardMaterial({color: 0x0f0c0b, metalness: 0.9, roughness: 0.05, flatShading: true}));
    crystal.position.y = 3; crystal.castShadow = true; g.add(crystal);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.4, 2.6), new THREE.MeshStandardMaterial({color: 0x111111, emissive: 0xff2200, emissiveIntensity: 1.2}));
    base.position.y = 0.2; g.add(base);
  }
  g.position.set(x, 0, z);
  g.rotation.y = (Math.random() - 0.5) * 0.4;
  return g;
}

function buildTrack(){
  trackGroup.clear(); envGroup.clear(); segments=[]; decoMeshes=[];
  const M=MAPS[selMap];
  
  let matGround, matStone, matSide, matSeam, matCap;
  if(selMap === 'temple') {
    matGround = new THREE.MeshStandardMaterial({color: M.ground, roughness: 0.95});
    matStone = new THREE.MeshStandardMaterial({color: M.ground, roughness: 0.8});
    matSide = new THREE.MeshStandardMaterial({color: M.side, roughness: 0.85});
    matSeam = new THREE.MeshStandardMaterial({color: 0x000000, opacity: 0.22, transparent: true});
    matCap = new THREE.MeshStandardMaterial({color: M.accent, roughness: 0.7});
  } else if(selMap === 'jungle') {
    matGround = new THREE.MeshStandardMaterial({color: 0x2e3d22, roughness: 0.98});
    matStone = new THREE.MeshStandardMaterial({color: 0x4a3c31, roughness: 0.9});
    matSide = new THREE.MeshStandardMaterial({color: 0x2d3b23, roughness: 0.95});
    matSeam = new THREE.MeshStandardMaterial({color: 0x1a2614, opacity: 0.4, transparent: true});
    matCap = new THREE.MeshStandardMaterial({color: 0x4f7a3a, roughness: 0.9});
  } else if(selMap === 'snow') {
    matGround = new THREE.MeshStandardMaterial({color: 0xe5ebee, roughness: 0.6});
    matStone = new THREE.MeshStandardMaterial({color: 0xc4d2d6, roughness: 0.4});
    matSide = new THREE.MeshStandardMaterial({color: 0xa2bec6, roughness: 0.3, metalness: 0.2});
    matSeam = new THREE.MeshStandardMaterial({color: 0xaaddff, opacity: 0.5, transparent: true});
    matCap = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.3});
  } else {
    matGround = new THREE.MeshStandardMaterial({color: 0x110c08, roughness: 0.95});
    matStone = new THREE.MeshStandardMaterial({color: 0x1d1510, roughness: 0.9});
    matSide = new THREE.MeshStandardMaterial({color: 0x140e0a, roughness: 0.95});
    matSeam = new THREE.MeshStandardMaterial({color: 0xff3300, emissive: 0xff1100, emissiveIntensity: 2.2});
    matCap = new THREE.MeshStandardMaterial({color: 0xff6a2a, emissive: 0xaa2200, emissiveIntensity: 1.2});
  }

  for(let i=0; i<NUM_SEG; i++){
    const seg=new THREE.Group(); seg.position.z=-i*SEG_LEN;
    
    const floor=new THREE.Mesh(new THREE.BoxGeometry(8,0.5,SEG_LEN), matStone); 
    floor.position.set(0, -0.25, -SEG_LEN/2); 
    floor.receiveShadow=true; 
    seg.add(floor);
    
    for(let s=0; s<4; s++){ 
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(7.4,0.06,0.4), matSeam); 
      stripe.position.set(0, 0.02, -7.5 + s*5); 
      seg.add(stripe); 
    }
    
    for(const sx of [-4.4, 4.4]){
      const wall=new THREE.Mesh(new THREE.BoxGeometry(0.6,2.2,SEG_LEN), matSide); 
      wall.position.set(sx, 1, -SEG_LEN/2); 
      wall.castShadow=true; 
      wall.receiveShadow=true; 
      seg.add(wall);
      
      const ledge=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.3,SEG_LEN), matCap); 
      ledge.position.set(sx, 2.25, -SEG_LEN/2); 
      seg.add(ledge);
    }
    
    for(const sx of [-4.9, 4.9]){
      if (selMap === 'jungle') {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 7.5, 8), new THREE.MeshStandardMaterial({color: 0x422f20, roughness: 0.95}));
        p.position.set(sx, 3.75, -SEG_LEN/2); p.castShadow = true; seg.add(p);
        const foliage = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), new THREE.MeshStandardMaterial({color: 0x2f7d3a}));
        foliage.position.set(sx, 7.8, -SEG_LEN/2); seg.add(foliage);
      } else if (selMap === 'snow') {
        const p = new THREE.Mesh(new THREE.ConeGeometry(0.7, 8, 4), new THREE.MeshStandardMaterial({color: 0xaaddff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.75}));
        p.position.set(sx, 4, -SEG_LEN/2); p.castShadow = true; seg.add(p);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), new THREE.MeshBasicMaterial({color: 0x55aaff}));
        core.position.set(sx, 3, -SEG_LEN/2); seg.add(core);
      } else if (selMap === 'lava') {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 7.2, 6), new THREE.MeshStandardMaterial({color: 0x140e0a, roughness: 0.95}));
        p.position.set(sx, 3.6, -SEG_LEN/2); p.castShadow = true; seg.add(p);
        for(let ry = 1.2; ry < 7; ry += 2) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 6, 12), new THREE.MeshStandardMaterial({color: 0xff3300, emissive: 0xff1100, emissiveIntensity: 1.5}));
          ring.rotation.x = Math.PI / 2; ring.position.set(sx, ry, -SEG_LEN/2); seg.add(ring);
        }
      } else {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 1.2), matSide); 
        p.position.set(sx, 3.5, -SEG_LEN/2); p.castShadow = true; seg.add(p);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 1.7), matCap); 
        cap.position.set(sx, 7.3, -SEG_LEN/2); seg.add(cap);
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.6), matCap); 
        base.position.set(sx, 0.3, -SEG_LEN/2); seg.add(base);
      }
      
      seg.add(makeDeco(M, sx*1.55, -5));
      if(i%2===0) {
        seg.add(makeRuin(M, sx*2.0, -15));
      } else {
        seg.add(makeDeco(M, sx*2.0, -15));
      }
    }
    
    for(const lx of [-1.2, 1.2]){ 
      const seam=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.52,SEG_LEN), matSeam); 
      seam.position.set(lx, 0.01, -SEG_LEN/2); 
      seg.add(seam); 
    }
    
    trackGroup.add(seg); 
    segments.push(seg);
  }

  for(let a=0; a<45; a++){ 
    const ang=(a/45)*Math.PI*2; 
    const r=130+Math.random()*45;
    let hill;
    if(selMap === 'lava') {
      hill = new THREE.Mesh(new THREE.ConeGeometry(16+Math.random()*12, 18+Math.random()*25, 6, 1, true), new THREE.MeshStandardMaterial({color: 0x3d1710, roughness: 0.95, flatShading: true}));
    } else if(selMap === 'snow') {
      hill = new THREE.Mesh(new THREE.ConeGeometry(12+Math.random()*8, 25+Math.random()*35, 4), new THREE.MeshStandardMaterial({color: 0xcadceb, roughness: 0.4, flatShading: true}));
    } else if(selMap === 'jungle') {
      hill = new THREE.Mesh(new THREE.SphereGeometry(14+Math.random()*10, 8, 8), new THREE.MeshStandardMaterial({color: 0x113e15, roughness: 0.95}));
      hill.scale.y = 1.8;
    } else {
      hill = new THREE.Mesh(new THREE.ConeGeometry(14+Math.random()*10, 20+Math.random()*30, 5), new THREE.MeshStandardMaterial({color: M.fog, flatShading: true}));
    }
    hill.position.set(Math.cos(ang)*r, -2, Math.sin(ang)*r - 40); 
    envGroup.add(hill); 
  }
  
  scene.background=new THREE.Color(M.sky);
  scene.fog=new THREE.Fog(M.fog, 40, VIEW*0.95);
  ambient.color.setHex(M.light); 
  sun.color.setHex(M.light);
}

// ---------------- Items ----------------
const coinGeo=new THREE.CylinderGeometry(0.5,0.5,0.14,20);
const coinMat=new THREE.MeshStandardMaterial({color:0xffd23f,metalness:0.7,roughness:0.25,emissive:0x6b4400,emissiveIntensity:0.35});
const gemGeo=new THREE.OctahedronGeometry(0.6,0);
const gemMat=new THREE.MeshStandardMaterial({color:0x4fe0ff,metalness:0.3,roughness:0.1,emissive:0x1090c0,emissiveIntensity:0.6,transparent:true,opacity:0.92});
function makeCoin(){ const m=new THREE.Mesh(coinGeo,coinMat); m.rotation.x=Math.PI/2; m.castShadow=true; m.userData.kind='coin'; return m; }
function makeGem(){ const m=new THREE.Mesh(gemGeo,gemMat); m.castShadow=true; m.userData.kind='gem'; return m; }
function makeObstacle(type){ 
  const m = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x242830, metalness: 0.8, roughness: 0.2 });
  const glowGreen = new THREE.MeshBasicMaterial({ color: 0x33ff66, transparent: true, opacity: 0.12, side: THREE.DoubleSide });
  
  // 50% chance of spawning the classic/old obstacle, 50% chance of the new robotic one
  const useRobotic = Math.random() < 0.5;

  if(type==='low'){ 
    if(useRobotic){
      // Holographic Robot Dog Projector Base
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.15, 12), metalMat);
      base.position.y = 0.075;
      base.castShadow = true;
      m.add(base);
      
      // Light Beam Cone
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.1, 12, 1, true), glowGreen);
      beam.position.y = 1.05;
      m.add(beam);
      
      // Hologram Dog Cutout Plane
      const geo = new THREE.PlaneGeometry(1.8, 1.8);
      const mat = new THREE.MeshBasicMaterial({ map: dogTex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const dog = new THREE.Mesh(geo, mat);
      dog.position.y = 1.1;
      m.add(dog);
      
      // Thin glowing rim on base
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.015, 8, 20), new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.15;
      m.add(rim);
    } else {
      // Classic red hurdle
      const b = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1.2), new THREE.MeshStandardMaterial({ color: 0x9b2c1f }));
      b.position.y = 0.5;
      b.castShadow = true;
      m.add(b);
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.2, 1.3), new THREE.MeshStandardMaterial({ color: 0xc84a36 }));
      top.position.y = 1.05;
      m.add(top);
    }
  }
  else if(type==='high'){ 
    if(useRobotic){
      // Hanging Robotic Arm Scanner
      // Left support leg
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), metalMat);
      legL.position.set(-1.15, 1.6, 0);
      legL.castShadow = true;
      m.add(legL);
      
      // Right support leg
      const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), metalMat);
      legR.position.set(1.15, 1.6, 0);
      legR.castShadow = true;
      m.add(legR);
      
      // Horizontal beam
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8), metalMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.y = 3.15;
      beam.castShadow = true;
      m.add(beam);
      
      // Hanging Claw Plane (using ob_arm3)
      const armGeo = new THREE.PlaneGeometry(1.8, 1.8);
      const armMat = new THREE.MeshBasicMaterial({ map: arm3Tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const claw = new THREE.Mesh(armGeo, armMat);
      claw.position.y = 2.2; // 2.2 - 0.9 = 1.3 clearance at bottom
      m.add(claw);
    } else {
      // Classic wooden gantry
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.7), new THREE.MeshStandardMaterial({ color: 0x7a4a14 }));
      bar.position.y = 2.5;
      bar.castShadow = true;
      m.add(bar);
      for (const sx of [-1.05, 1.05]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.8, 8), new THREE.MeshStandardMaterial({ color: 0x5a3410 }));
        leg.position.set(sx, 1.4, 0);
        leg.castShadow = true;
        m.add(leg);
      }
    }
  }
  else { 
    if(useRobotic){
      // Standing Massive Robotic Arm Block
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.2, 12), metalMat);
      base.position.y = 0.1;
      base.castShadow = true;
      m.add(base);
      
      // Standing Arm Plane (using ob_arm2)
      const armGeo = new THREE.PlaneGeometry(2.0, 2.8);
      const armMat = new THREE.MeshBasicMaterial({ map: arm2Tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const arm = new THREE.Mesh(armGeo, armMat);
      arm.position.y = 1.5;
      m.add(arm);
    } else {
      // Classic stone wall
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.8, 0.9), new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.9 }));
      w.position.y = 1.4;
      w.castShadow = true;
      m.add(w);
      for (let r = 0; r < 3; r++) {
        const brick = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 0.95), new THREE.MeshStandardMaterial({ color: 0x555555 }));
        brick.position.y = 0.8 + r * 0.8;
        m.add(brick);
      }
    }
  }
  
  m.userData.kind='ob'; 
  m.userData.type=type; 
  return m;
}
function makePower(kind){ const c=kind==='magnet'?0xff5577:kind==='shield'?0x55aaff:0xaa66ff;
  const g=new THREE.Group();
  const orb=new THREE.Mesh(new THREE.IcosahedronGeometry(0.6,1),new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:0.6,metalness:0.4,roughness:0.3}));
  const ring=new THREE.Mesh(new THREE.TorusGeometry(0.85,0.08,8,24),new THREE.MeshStandardMaterial({color:0xffffff,emissive:c,emissiveIntensity:0.4})); ring.rotation.x=Math.PI/2;
  g.add(orb); g.add(ring); g.position.y=1.1; g.castShadow=true; g.userData.kind='pow'; g.userData.power=kind; return g; }

// Helper for high-fidelity rounded boxes
function createRoundedBox(w, h, d, r, mat){
  const group = new THREE.Group();
  const cw = w - 2*r, ch = h - 2*r, cd = d - 2*r;
  
  // 3 Central boxes
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(cw, h, cd), mat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(w, ch, cd), mat);
  const b3 = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, d), mat);
  b1.castShadow=b1.receiveShadow=true;
  b2.castShadow=b2.receiveShadow=true;
  b3.castShadow=b3.receiveShadow=true;
  group.add(b1, b2, b3);
  
  // 8 Corner spheres
  const sg = new THREE.SphereGeometry(r, 10, 10);
  for(const x of [-cw/2, cw/2]){
    for(const y of [-ch/2, ch/2]){
      for(const z of [-cd/2, cd/2]){
        const s = new THREE.Mesh(sg, mat);
        s.position.set(x, y, z);
        s.castShadow=s.receiveShadow=true;
        group.add(s);
      }
    }
  }
  
  // 12 Edge cylinders
  // Y-aligned edges (height ch)
  const cyY = new THREE.CylinderGeometry(r, r, ch, 10);
  for(const x of [-cw/2, cw/2]){
    for(const z of [-cd/2, cd/2]){
      const c = new THREE.Mesh(cyY, mat);
      c.position.set(x, 0, z);
      c.castShadow=c.receiveShadow=true;
      group.add(c);
    }
  }
  // X-aligned edges (height cw)
  const cyX = new THREE.CylinderGeometry(r, r, cw, 10);
  cyX.rotateZ(Math.PI/2);
  for(const y of [-ch/2, ch/2]){
    for(const z of [-cd/2, cd/2]){
      const c = new THREE.Mesh(cyX, mat);
      c.position.set(0, y, z);
      c.castShadow=c.receiveShadow=true;
      group.add(c);
    }
  }
  // Z-aligned edges (height cd)
  const cyZ = new THREE.CylinderGeometry(r, r, cd, 10);
  cyZ.rotateX(Math.PI/2);
  for(const x of [-cw/2, cw/2]){
    for(const y of [-ch/2, ch/2]){
      const c = new THREE.Mesh(cyZ, mat);
      c.position.set(x, y, 0);
      c.castShadow=c.receiveShadow=true;
      group.add(c);
    }
  }
  return group;
}

// ---------------- Player Router ----------------
let playerGroup, legL, legR, armL, armR;
function buildPlayer(){
  if(playerGroup) scene.remove(playerGroup);
  playerGroup=new THREE.Group();
  if(selChar==='p01') buildP01Robot();
  else buildPrismaRobot();
  if(state==='start') playerGroup.rotation.y = Math.PI;
  scene.add(playerGroup);
}

// ──── PRISMA ROBOT ───────────
function buildPrismaRobot(){
  const C=CHARS[selChar];
  const bodyMat = new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.12, metalness:0.05});
  const jointMat= new THREE.MeshStandardMaterial({color:0x151515, roughness:0.60, metalness:0.15});
  const glowMat = new THREE.MeshStandardMaterial({color:C.glow, emissive:C.glow, emissiveIntensity:3.5});

  // ── LEGS (shin + knee + thigh + shoes, all hierarchical) ──
  function buildLeg(side){
    const g=new THREE.Group();
    // Pivot at hip joint: absolute y = 1.60
    g.position.set(side * 0.19, 1.60, 0);

    // Thigh capsule (white): goes from y = 0 to y = -0.76
    // Center at y = -0.38 relative to hip. Slender radius 0.075, length 0.60
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.60, 6, 14), bodyMat);
    th.position.set(0, -0.38, 0);
    th.castShadow = true;
    g.add(th);

    // Knee joint sphere (black) at y = -0.76 relative to hip
    const kj = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), jointMat);
    kj.position.set(0, -0.76, 0);
    kj.castShadow = true;
    g.add(kj);

    // Kneecap (white disc) on front of knee joint
    const kc = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), bodyMat);
    kc.rotation.x = Math.PI / 2;
    kc.position.set(0, -0.76, -0.075);
    g.add(kc);

    // Knee group (rotates for knee bend)
    const knee = new THREE.Group();
    knee.position.set(0, -0.76, 0);
    g.add(knee);
    g.userData.knee = knee;

    // Shin capsule (white): goes from y = 0 to y = -0.74 relative to knee. Slender radius 0.06
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.62, 6, 14), bodyMat);
    shin.position.set(0, -0.37, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Ankle joint sphere (black) at y = -0.74 relative to knee
    const aj = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 12), jointMat);
    aj.position.set(0, -0.74, 0);
    knee.add(aj);

    // Shoe box (black) at y = -0.79 relative to knee (height 0.10, bottom at -0.84)
    // Absolute bottom is 1.60 - 0.76 - 0.84 = 0.00 (stands perfectly on ground)
    const shoe = createRoundedBox(0.24, 0.10, 0.44, 0.03, jointMat);
    shoe.position.set(0, -0.79, -0.05);
    knee.add(shoe);

    // Toe box (black) at y = -0.80 relative to knee
    const toe = createRoundedBox(0.22, 0.08, 0.10, 0.02, jointMat);
    toe.position.set(0, -0.80, -0.28);
    knee.add(toe);

    playerGroup.add(g);
    return g;
  }
  legL=buildLeg(-1); legR=buildLeg(1);

  // ── HIP JOINT SPHERES (outer, large black balls) ──────
  for(const sx of [-0.19,0.19]){
    const h=new THREE.Mesh(new THREE.SphereGeometry(0.112,14,14),jointMat);
    h.position.set(sx,1.60,0); h.castShadow=true; playerGroup.add(h);
  }

  // ── PELVIS (white briefs-shaped tapered cylinder) ──────
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.28, 18), bodyMat);
  pelvis.position.set(0, 1.48, 0);
  pelvis.scale.set(1.08, 1, 0.74);
  pelvis.castShadow = true;
  playerGroup.add(pelvis);
  const gj = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), jointMat);
  gj.position.set(0, 1.34, 0); playerGroup.add(gj);

  // ── WAIST BELT (sleek black tapered band) ──────────────
  const wb=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.16,0.16,20),jointMat);
  wb.position.y=1.70; wb.scale.set(1,1,0.80); wb.castShadow=true; playerGroup.add(wb);

  // ── CHEST (white front+back panels, black sides) ──────
  // Corrected scales: white wrapping front/back, black showing on sides
  const cc=new THREE.Mesh(new THREE.CylinderGeometry(0.295,0.225,0.74,18),jointMat);
  cc.position.y=2.16; cc.scale.set(1.10,1,0.70); cc.castShadow=true; playerGroup.add(cc);
  // Using 162-degree (0.9 * PI) wrapping to expose a clean black side seam on both sides
  const cf=new THREE.Mesh(new THREE.CylinderGeometry(0.315,0.245,0.745,18,1,false,-Math.PI*0.45,Math.PI*0.9),bodyMat);
  cf.position.y=2.16; cf.scale.set(1.04,1,0.76); cf.castShadow=true; playerGroup.add(cf);
  const cbk=new THREE.Mesh(new THREE.CylinderGeometry(0.315,0.245,0.745,18,1,false,Math.PI*0.55,Math.PI*0.9),bodyMat);
  cbk.position.y=2.16; cbk.scale.set(1.04,1,0.76); cbk.castShadow=true; playerGroup.add(cbk);

  // ── COLLAR RING (black collar at top of chest) ────────
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 18), jointMat);
  collar.position.set(0, 2.53, 0); playerGroup.add(collar);

  // ── LOGO CANVAS TEXTURES (High fidelity serif) ────────
  function makeTex(txt){
    const cv=document.createElement('canvas'); cv.width=256; cv.height=128;
    const cx=cv.getContext('2d'); cx.clearRect(0,0,256,128);
    // Draw black triangle logo pointing down
    cx.fillStyle='#111111';
    cx.beginPath();
    cx.moveTo(128,38);
    cx.lineTo(142,14);
    cx.lineTo(114,14);
    cx.closePath();
    cx.fill();
    // Draw white Y shape inside the triangle
    cx.strokeStyle='#f2f2f2';
    cx.lineWidth=3;
    cx.lineCap='round';
    cx.beginPath();
    cx.moveTo(128,38); cx.lineTo(128,26);
    cx.moveTo(128,26); cx.lineTo(119,17);
    cx.moveTo(128,26); cx.lineTo(137,17);
    cx.stroke();
    // Draw text in elegant serif font
    cx.fillStyle='#111111';
    cx.font='bold 28px "Times New Roman", Times, serif';
    cx.textAlign='center';
    cx.textBaseline='middle';
    cx.fillText(txt,128,80);
    // Add small "AI" superscript next to Prisma
    if(txt==='Prisma'){
      cx.font='bold 11px "Times New Roman", Times, serif';
      cx.fillText('AI', 184, 70);
    }
    return new THREE.CanvasTexture(cv);
  }
  const fl=new THREE.Mesh(new THREE.PlaneGeometry(0.36,0.18),
    new THREE.MeshBasicMaterial({map:makeTex('Prisma'),transparent:true}));
  fl.position.set(0,2.16,-0.222); fl.rotation.y=Math.PI; playerGroup.add(fl);
  const bl=new THREE.Mesh(new THREE.PlaneGeometry(0.36,0.18),
    new THREE.MeshBasicMaterial({map:makeTex('Prisma'),transparent:true}));
  bl.position.set(0,2.16,0.222); playerGroup.add(bl);

  // ── SHOULDERS (large white spheres + inner black sockets + outer concentric joint Side circle) ──
  for(const sx of [-0.42,0.42]){
    const sideSign = sx < 0 ? -1 : 1;
    const sk=new THREE.Mesh(new THREE.SphereGeometry(0.10,12,12),jointMat);
    sk.position.set(sx*0.74,2.48,0); playerGroup.add(sk);
    const sb=new THREE.Mesh(new THREE.SphereGeometry(0.15,18,18),bodyMat);
    sb.position.set(sx,2.48,0); sb.castShadow=true; playerGroup.add(sb);
    // Outer concentric black circle insert on side of shoulder
    const jointSide = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12), jointMat);
    jointSide.rotation.z = Math.PI / 2;
    jointSide.position.set(sx + sideSign * 0.142, 2.48, 0); playerGroup.add(jointSide);
  }

  // ── ARMS ──────────────────────────────────────────────
  function buildArm(side){
    const g=new THREE.Group(); g.position.set(side*0.42,2.48,0);
    const ua=new THREE.Mesh(new THREE.CapsuleGeometry(0.07,0.44,6,14),bodyMat);
    ua.position.y=-0.29; ua.castShadow=true; g.add(ua);
    const ej=new THREE.Mesh(new THREE.SphereGeometry(0.07,12,12),jointMat);
    ej.position.y=-0.54; ej.castShadow=true; g.add(ej);
    const elbow=new THREE.Group(); elbow.position.y=-0.54; g.add(elbow);
    const fa=new THREE.Mesh(new THREE.CapsuleGeometry(0.06,0.38,6,14),bodyMat);
    fa.position.y=-0.22; fa.castShadow=true; elbow.add(fa);
    const wj=new THREE.Mesh(new THREE.SphereGeometry(0.05,10,10),jointMat);
    wj.position.y=-0.43; elbow.add(wj);
    const palm=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.13,0.05),jointMat);
    palm.position.y=-0.54; palm.castShadow=true; elbow.add(palm);
    const fx=[-0.045,-0.015,0.015,0.045];
    for(let f=0;f<4;f++){
      const fin=new THREE.Mesh(new THREE.CapsuleGeometry(0.014,0.09,3,6),jointMat);
      fin.position.set(fx[f],-0.65,0); elbow.add(fin);
    }
    const th2=new THREE.Mesh(new THREE.CapsuleGeometry(0.016,0.075,3,6),jointMat);
    th2.position.set(side*0.07,-0.56,0.02); th2.rotation.z=-side*0.62; elbow.add(th2);
    g.userData.elbow=elbow; playerGroup.add(g); return g;
  }
  armL=buildArm(-1); armR=buildArm(1);

  // ── NECK (short black ribbed) ─────────────────────────
  const nc=new THREE.Mesh(new THREE.CylinderGeometry(0.088,0.105,0.26,14),jointMat);
  nc.position.y=2.70; playerGroup.add(nc);
  for(const ry of [2.61, 2.67, 2.73, 2.79]){
    const r=new THREE.Mesh(new THREE.TorusGeometry(0.092,0.012,8,18),jointMat);
    r.rotation.x=Math.PI/2; r.position.y=ry; playerGroup.add(r);
  }

  // ── HEAD (black aerodynamic elongated helmet) ──────────────
  const hd=new THREE.Mesh(new THREE.SphereGeometry(0.27,24,24),jointMat);
  hd.position.set(0, 3.06, 0.08); 
  hd.scale.set(0.88, 1.02, 1.35); 
  hd.rotation.x = 0.08;
  hd.castShadow=true; 
  playerGroup.add(hd);

  // ── VISOR (thin glowing horizontal slit + vertical oval ring) ──
  const vs=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.035,0.02),glowMat);
  vs.position.set(0,3.03,-0.26); vs.rotation.x = 0.08; playerGroup.add(vs);
  const vh=new THREE.Mesh(new THREE.TorusGeometry(0.18,0.012,8,32),glowMat);
  vh.position.set(0,3.03,-0.25); vh.scale.set(0.65,0.85,0.5); vh.rotation.x = 0.08; playerGroup.add(vh);
}

// ──── P-01 BUDDY ROBOT ────────────────────────────────────────
function buildP01Robot(){
  // — Materials —
  const white  = new THREE.MeshStandardMaterial({color:0xf5f5f5, roughness:0.18, metalness:0.05});
  const blue   = new THREE.MeshStandardMaterial({color:0x2266dd, roughness:0.22, metalness:0.08});
  const dark   = new THREE.MeshStandardMaterial({color:0x111111, roughness:0.60, metalness:0.25});
  const silver = new THREE.MeshStandardMaterial({color:0x8899aa, roughness:0.30, metalness:0.70});
  const tan    = new THREE.MeshStandardMaterial({color:0xc8a96e, roughness:0.50, metalness:0.05});

  // ── LEGS (shin + knee + thigh + boots, all hierarchical) ──
  function buildP01Leg(side){
    const g=new THREE.Group();
    // Pivot at hip joint: absolute y = 1.20
    g.position.set(side * 0.20, 1.20, 0);

    // Thigh capsule (white): goes from y = 0 to y = -0.55 relative to hip
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.33, 8, 16), white);
    thigh.position.set(0, -0.275, 0);
    thigh.castShadow = true;
    g.add(thigh);

    // Knee joint sphere (dark) at y = -0.55 relative to hip
    const kj = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), dark);
    kj.position.set(0, -0.55, 0);
    kj.castShadow = true;
    g.add(kj);

    // Knee group (rotates for knee bend)
    const knee = new THREE.Group();
    knee.position.set(0, -0.55, 0);
    g.add(knee);
    g.userData.knee = knee;

    // Shin capsule (white): goes from y = 0 to y = -0.45 relative to knee
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.10, 0.25, 8, 16), white);
    shin.position.set(0, -0.225, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Ankle joint sphere (dark) at y = -0.45 relative to knee
    const aj = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), dark);
    aj.position.set(0, -0.45, 0);
    knee.add(aj);

    // Blue ankle cuff at y = -0.48 relative to knee
    const cuff = createRoundedBox(0.30, 0.16, 0.26, 0.04, blue);
    cuff.position.set(0, -0.48, 0);
    knee.add(cuff);

    // Chunky boot (dark) at y = -0.56 relative to knee (height 0.18, bottom at -0.65)
    // Absolute bottom is 1.20 - 0.55 - 0.65 = 0.00 (stands perfectly on ground)
    const boot = createRoundedBox(0.32, 0.18, 0.52, 0.05, dark);
    boot.position.set(0, -0.56, -0.04);
    knee.add(boot);

    const bootTop = createRoundedBox(0.28, 0.06, 0.44, 0.02, dark);
    bootTop.position.set(0, -0.44, -0.02);
    knee.add(bootTop);

    playerGroup.add(g);
    return g;
  }
  legL=buildP01Leg(-1); legR=buildP01Leg(1);

  // ── HIP BALL JOINTS (dark, large) ──────────────────────
  for(const sx of [-0.20,0.20]){
    const hj=new THREE.Mesh(new THREE.SphereGeometry(0.10,12,12),dark);
    hj.position.set(sx,1.20,0); hj.castShadow=true; playerGroup.add(hj);
  }

  // ── DARK BELLY PANEL with tan utility belt + yellow button ──
  const belly=createRoundedBox(0.54,0.30,0.22,0.05,dark);
  belly.position.set(0,1.32,0); playerGroup.add(belly);
  // dark cutout squares on belly
  for(const bx of [-0.09,0.09]){
    const slot=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.08,0.02),
      new THREE.MeshStandardMaterial({color:0x222244,roughness:0.8}));
    slot.position.set(bx,1.36,-0.122); playerGroup.add(slot);
  }
  // Utility belt (tan box)
  const belt=createRoundedBox(0.38,0.10,0.18,0.025,tan);
  belt.position.set(-0.04,1.20,-0.02); playerGroup.add(belt);
  // Yellow button on belt (correctly placed on player's right side, camera's left)
  const btn=new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.028,0.04,10),
    new THREE.MeshStandardMaterial({color:0xffcc00,roughness:0.3,emissive:0xffaa00,emissiveIntensity:0.4}));
  btn.rotation.x=Math.PI/2; btn.position.set(0.12,1.20,-0.10); playerGroup.add(btn);

  // ── CHEST: white sides + blue vertical stripe in center ──
  const chestL = createRoundedBox(0.20, 0.42, 0.24, 0.06, white);
  chestL.position.set(-0.17, 1.67, 0); playerGroup.add(chestL);
  const chestR = createRoundedBox(0.20, 0.42, 0.24, 0.06, white);
  chestR.position.set(0.17, 1.67, 0); playerGroup.add(chestR);
  // Blue vertical stripe in center that wraps front-to-back
  const stripe = createRoundedBox(0.14, 0.44, 0.244, 0.05, blue);
  stripe.position.set(0, 1.67, 0); playerGroup.add(stripe);

  // Front logo texture "P[01]" (correctly placed on player's right chest)
  (function(){
    const cv=document.createElement('canvas'); cv.width=128; cv.height=128;
    const cx=cv.getContext('2d');
    cx.fillStyle='rgba(0,0,0,0)'; cx.fillRect(0,0,128,128);
    cx.fillStyle='#0a2a6e';
    cx.font='bold 30px Arial,sans-serif'; cx.textAlign='left'; cx.textBaseline='middle';
    cx.fillText('P',8,64);
    cx.font='bold 18px Arial,sans-serif'; cx.fillStyle='#1155cc';
    cx.fillText('[01]',34,64);
    const logo=new THREE.Mesh(new THREE.PlaneGeometry(0.22,0.12),
      new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),transparent:true}));
    logo.position.set(0.14,1.74,-0.122); logo.rotation.y=Math.PI; playerGroup.add(logo);
  })();

  // Blue rounded shoulder pads (large, sit above/outside chest)
  for(const sx of [-0.42,0.42]){
    const sp=createRoundedBox(0.22,0.28,0.24,0.06,blue);
    sp.position.set(sx,1.76,0); playerGroup.add(sp);
    // inner ball joint connecting shoulder to chest
    const sj=new THREE.Mesh(new THREE.SphereGeometry(0.085,10,10),dark);
    sj.position.set(sx*0.72,1.76,0); playerGroup.add(sj);
  }

  // ── ARMS ──────────────────────────────────────────────
  function buildP01Arm(side){
    const g=new THREE.Group(); g.position.set(side*0.54,1.76,0);
    // Upper arm ball
    const uball=new THREE.Mesh(new THREE.SphereGeometry(0.072,12,12),dark);
    uball.position.y=0; uball.castShadow=true; g.add(uball);
    // Upper arm thin rod
    const urod=new THREE.Mesh(new THREE.CapsuleGeometry(0.042,0.30,4,8),dark);
    urod.position.y=-0.20; g.add(urod);
    // Elbow ball
    const ej=new THREE.Mesh(new THREE.SphereGeometry(0.065,10,10),dark);
    ej.position.y=-0.38; ej.castShadow=true; g.add(ej);
    const elbow=new THREE.Group(); elbow.position.y=-0.38; g.add(elbow);
    // Forearm thin rod
    const frod=new THREE.Mesh(new THREE.CapsuleGeometry(0.038,0.28,4,8),dark);
    frod.position.y=-0.18; elbow.add(frod);
    // Round hand (sphere)
    const hand=new THREE.Mesh(new THREE.SphereGeometry(0.078,12,12),dark);
    hand.position.y=-0.35; hand.castShadow=true; elbow.add(hand);
    g.userData.elbow=elbow; playerGroup.add(g); return g;
  }
  armL=buildP01Arm(-1); armR=buildP01Arm(1);

  // ── NECK: short silver ribbed cylinder with "01" marking ──
  const nc=new THREE.Mesh(new THREE.CylinderGeometry(0.095,0.11,0.22,14),silver);
  nc.position.y=2.06; playerGroup.add(nc);
  for(const ry of [2.01,2.10,2.19]){
    const r=new THREE.Mesh(new THREE.TorusGeometry(0.098,0.014,8,16),silver);
    r.rotation.x=Math.PI/2; r.position.y=ry; playerGroup.add(r);
  }
  // "01" label on neck
  (function(){
    const cv=document.createElement('canvas'); cv.width=64; cv.height=32;
    const cx=cv.getContext('2d'); cx.fillStyle='rgba(0,0,0,0)'; cx.fillRect(0,0,64,32);
    cx.fillStyle='#223355'; cx.font='bold 18px Arial'; cx.textAlign='center'; cx.textBaseline='middle';
    cx.fillText('01',32,16);
    const lbl=new THREE.Mesh(new THREE.PlaneGeometry(0.10,0.05),
      new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),transparent:true}));
    lbl.position.set(0,2.10,-0.10); lbl.rotation.y=Math.PI; playerGroup.add(lbl);
  })();

  // Curved black cable connecting head to chest back (matching reference sheet)
  const cablePoints = [
    new THREE.Vector3(0.18, 2.34, 0.12),
    new THREE.Vector3(0.32, 2.05, 0.14),
    new THREE.Vector3(0.18, 1.82, 0.10)
  ];
  const cableCurve = new THREE.CatmullRomCurve3(cablePoints);
  const cableGeo = new THREE.TubeGeometry(cableCurve, 12, 0.016, 8, false);
  const cable = new THREE.Mesh(cableGeo, dark);
  cable.castShadow = true;
  playerGroup.add(cable);

  // ── HEAD: large white rounded-square box ────────────────
  const headBox=createRoundedBox(0.60,0.52,0.48,0.10,white);
  headBox.position.y=2.50; playerGroup.add(headBox);

  // — Face canvas (front of head) —
  (function(){
    const cv=document.createElement('canvas'); cv.width=256; cv.height=220;
    const cx=cv.getContext('2d');
    cx.clearRect(0,0,256,220);
    
    // Draw outer grey bezel
    cx.fillStyle='#d2d8e0';
    cx.beginPath();
    cx.roundRect(8, 8, 240, 204, 36);
    cx.fill();
    
    // Draw inner screen panel (soft grey screen color)
    cx.fillStyle='#edf2f7';
    cx.beginPath();
    cx.roundRect(16, 16, 224, 188, 30);
    cx.fill();

    // Eyes (white sclera + dark pupils)
    for(const ex of [80,176]){
      cx.fillStyle='white'; cx.beginPath(); cx.ellipse(ex,90,26,30,0,0,Math.PI*2); cx.fill();
      cx.strokeStyle='#444'; cx.lineWidth=2; cx.stroke();
      cx.fillStyle='#111'; cx.beginPath(); cx.ellipse(ex,96,12,14,0,0,Math.PI*2); cx.fill();
      cx.fillStyle='white'; cx.beginPath(); cx.ellipse(ex-4,90,4,5,0,0,Math.PI*2); cx.fill();
    }
    // Rosy cheeks
    cx.fillStyle='rgba(255,120,120,0.35)';
    cx.beginPath(); cx.ellipse(58,128,22,14,0,0,Math.PI*2); cx.fill();
    cx.beginPath(); cx.ellipse(198,128,22,14,0,0,Math.PI*2); cx.fill();
    // Smile
    cx.strokeStyle='#333'; cx.lineWidth=5; cx.lineCap='round';
    cx.beginPath(); cx.arc(128,120,42,0.3,Math.PI-0.3); cx.stroke();
    // Lip highlight
    cx.fillStyle='#cc4444';
    cx.beginPath(); cx.ellipse(128,152,22,8,0,0,Math.PI*2); cx.fill();
    const faceTex=new THREE.CanvasTexture(cv);
    const facePlane=new THREE.Mesh(new THREE.PlaneGeometry(0.54,0.46),
      new THREE.MeshBasicMaterial({map:faceTex,transparent:true}));
    facePlane.position.set(0,2.50,-0.242); facePlane.rotation.y=Math.PI; playerGroup.add(facePlane);
  })();

  // — Back grille canvas —
  (function(){
    const cv=document.createElement('canvas'); cv.width=256; cv.height=192;
    const cx=cv.getContext('2d');
    cx.fillStyle='rgba(0,0,0,0)'; cx.fillRect(0,0,256,192);
    cx.fillStyle='#1a1a2e';
    // grille rectangle
    cx.beginPath();
    cx.roundRect(60,50,136,96,16);
    cx.fill();
    // grille lines
    cx.strokeStyle='#333355'; cx.lineWidth=4;
    for(let y=64;y<150;y+=14){
      cx.beginPath(); cx.moveTo(68,y); cx.lineTo(188,y); cx.stroke();
    }
    const grilleTex=new THREE.CanvasTexture(cv);
    const grillePlane=new THREE.Mesh(new THREE.PlaneGeometry(0.54,0.44),
      new THREE.MeshBasicMaterial({map:grilleTex,transparent:true}));
    grillePlane.position.set(0,2.50,0.242); playerGroup.add(grillePlane);
  })();

  // — Antenna: black thin tube curved from top-left of head (right side when facing camera) —
  const antBot=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.012,0.18,6),dark);
  antBot.position.set(-0.28,2.76,-0.10); antBot.rotation.z=0.4; playerGroup.add(antBot);
  const antMid=new THREE.Mesh(new THREE.CylinderGeometry(0.010,0.010,0.14,6),dark);
  antMid.position.set(-0.36,2.90,-0.10); antMid.rotation.z=0.7; playerGroup.add(antMid);
  const antTip=new THREE.Mesh(new THREE.SphereGeometry(0.016,8,8),dark);
  antTip.position.set(-0.42,2.98,-0.10); playerGroup.add(antTip);
}

// ---------------- State ----------------
let state='start';
let lane,py,vy,onGround,sliding,slideT,runPhase;
let speed,dist,score,coins,shield,magnet,mult,multT;
let best=Number(localStorage.getItem('tr_best')||0);
let items=[]; let spawnZ;

function reset(){
  lane=1; py=0; vy=0; onGround=true; sliding=false; slideT=0; runPhase=0;
  speed=14; dist=0; score=0; coins=0; shield=0; magnet=0; mult=1; multT=0; spawnZ=-30;
  items.forEach(it=>itemGroup.remove(it.mesh)); items=[];
  buildTrack(); buildPlayer(); playerGroup.position.set(0,0,0);
  for(let i=0;i<NUM_SEG;i++) segments[i].position.z=-i*SEG_LEN;
}
const GRAVITY=42, JUMP_V=15;
const OB=['low','high','block','block'];
function spawnAhead(){
  while(spawnZ > -VIEW){ const r=Math.random();
    if(r<0.06){ const l=(Math.random()*3)|0; addItem(makeGem(),l,spawnZ,{gem:true}); }
    else if(r<0.18){ const l=(Math.random()*3)|0; const k=['magnet','shield','mult'][(Math.random()*3)|0]; addItem(makePower(k),l,spawnZ,{power:k}); }
    else if(r<0.7){ const ol=(Math.random()*3)|0; const t=OB[(Math.random()*OB.length)|0]; addItem(makeObstacle(t),ol,spawnZ,{type:t});
      const cl=(ol+1+((Math.random()*2)|0))%3; for(let i=0;i<5;i++){ addItem(makeCoin(),cl,spawnZ-i*2.2,{hi:t==='low'}); } }
    else { const l=(Math.random()*3)|0; for(let i=0;i<6;i++){ addItem(makeCoin(),l,spawnZ-i*2.2,{}); } }
    spawnZ -= (12+Math.random()*8) - Math.min(5,speed*0.12);
  }
}
function addItem(mesh,laneI,z,extra){ mesh.position.x=LANES[laneI]; mesh.position.z=z;
  if(mesh.userData.kind==='coin') mesh.position.y=extra.hi?2.4:0.9;
  if(mesh.userData.kind==='gem') mesh.position.y=1.1;
  itemGroup.add(mesh); items.push(Object.assign({mesh,kind:mesh.userData.kind,lane:laneI,z},extra)); }

// ---------------- Controls ----------------
function moveLeft(){ if(state==='run'&&lane>0){lane--; beep(420,0.05,'sine',0.03);} }
function moveRight(){ if(state==='run'&&lane<2){lane++; beep(420,0.05,'sine',0.03);} }
function doJump(){ if(state==='run'&&onGround&&!sliding){vy=JUMP_V; onGround=false; sfx.jump();} }
function doSlide(){ if(state==='run'&&onGround&&!sliding){sliding=true; slideT=0.55; sfx.slide();} }
addEventListener('keydown',e=>{
  if (e.target && (e.target.tagName === 'INPUT' || e.target.id === 'playerNameInput')) return;
  if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.id === 'playerNameInput')) return;
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyA','KeyD','KeyW','KeyS'].includes(e.code)) e.preventDefault(); if(e.repeat) return;
  switch(e.code){ case 'ArrowLeft':case 'KeyA':moveLeft();break; case 'ArrowRight':case 'KeyD':moveRight();break;
    case 'ArrowUp':case 'KeyW':case 'Space':doJump();break; case 'ArrowDown':case 'KeyS':doSlide();break;
    case 'KeyP': if(state==='run')pause(); else if(state==='pause')resume(); break; } },{passive:false});
let tStart=null;
addEventListener('touchstart',e=>{ ensureAudio(); const t=e.changedTouches[0]; tStart={x:t.clientX,y:t.clientY}; },{passive:true});
addEventListener('touchend',e=>{ if(!tStart) return; const t=e.changedTouches[0];
  const dx=t.clientX-tStart.x,dy=t.clientY-tStart.y,adx=Math.abs(dx),ady=Math.abs(dy);
  if(state==='run'){ if(adx<24&&ady<24) doJump(); else if(adx>ady){dx>0?moveRight():moveLeft();} else {dy>0?doSlide():doJump();} }
  tStart=null; },{passive:true});

// ---------------- UI ----------------
const el=id=>document.getElementById(id);
const startScreen=el('startScreen'),pauseScreen=el('pauseScreen'),overScreen=el('overScreen'),hud=el('hud'),pauseTop=el('pauseTop');
function show(s){ startScreen.classList.toggle('hidden',s!=='start'); pauseScreen.classList.toggle('hidden',s!=='pause');
  overScreen.classList.toggle('hidden',s!=='over'); hud.classList.toggle('hidden',s==='start'); pauseTop.classList.toggle('hidden',s!=='run'); }
function buildSelectors(){ const mr=el('mapRow'),cr=el('charRow'); mr.innerHTML=''; cr.innerHTML='';
  MAP_LIST.forEach(([id,name])=>{ const M=MAPS[id]; const d=document.createElement('div'); d.className='opt'+(id===selMap?' sel':'');
    d.innerHTML='<div class="sw" style="background:linear-gradient(135deg,#'+M.sky.toString(16).padStart(6,'0')+',#'+M.ground.toString(16).padStart(6,'0')+')"></div>'+name;
    d.onclick=()=>{selMap=id; localStorage.setItem('tr_map',id); buildSelectors(); buildTrack();}; mr.appendChild(d); });
  CHAR_LIST.forEach(id=>{ const C=CHARS[id]; const d=document.createElement('div'); d.className='opt'+(id===selChar?' sel':'');
    const bgStyle = C.image ? 'background:url(' + C.image + ') center 15%/cover no-repeat;' : 'background:#' + C.glow.toString(16).padStart(6,'0') + ';';
    d.innerHTML='<div class="sw" style="' + bgStyle + '"></div>'+C.name;
    d.onclick=()=>{selChar=id; localStorage.setItem('tr_char',id); buildSelectors(); buildPlayer();}; cr.appendChild(d); });
}
function checkPlayerName(){
  const name=localStorage.getItem('playerName');
  const inp=el('playerNameInput'),dsp=el('playerNameDisplay'),spn=el('playerNameSpan');
  if(name){
    if(inp)inp.classList.add('hidden');
    if(dsp){dsp.classList.remove('hidden'); if(spn)spn.textContent=name;}
    return true;
  }else{
    if(inp)inp.classList.remove('hidden');
    if(dsp)dsp.classList.add('hidden');
    return false;
  }
}
function startGame(){
  const saved = localStorage.getItem('playerName');
  if(!saved){
    const inp = el('playerNameInput');
    const name = inp ? inp.value.trim() : '';
    if(!name){
      if(inp){
        inp.style.borderColor='#ff4444';
        inp.style.boxShadow='0 0 15px rgba(255, 68, 68, 0.4)';
        inp.placeholder='NAME REQUIRED!';
        setTimeout(()=>{
          inp.style.borderColor='rgba(203,183,150,0.2)';
          inp.style.boxShadow='none';
          inp.placeholder='ENTER YOUR NAME';
        },1500);
      }
      return;
    }
    localStorage.setItem('playerName', name);
    checkPlayerName();
  }
  ensureAudio(); state='run'; reset(); show('run');
}
function pause(){ state='pause'; show('pause'); }
function resume(){ state='run'; show('run'); }
const SUPABASE_URL = 'https://gnogqmdjaubwyslngdus.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdub2dxbWRqYXVid3lzbG5nZHVzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcyNTA2MDEsImV4cCI6MjA5MjgyNjYwMX0.NiPZLz1MTowRGtDbrnfPyv8SgGD73KiJUy96zO0oOHI';

function getLocalLeaderboard(){
  try { return JSON.parse(localStorage.getItem('tr_leaderboard') || '[]'); } catch(e) { return []; }
}
function saveLocalLeaderboard(lb){
  localStorage.setItem('tr_leaderboard', JSON.stringify(lb));
}
async function updateLeaderboard(name, score){
  if(!name) return;
  name = name.toUpperCase().trim();
  score = Math.floor(score);
  
  // 1. Update local fallback first
  let localLb = getLocalLeaderboard();
  let existingLocalIdx = localLb.findIndex(item => item.name === name);
  if (existingLocalIdx !== -1) {
    if (score > localLb[existingLocalIdx].score) {
      localLb[existingLocalIdx].score = score;
    }
  } else {
    localLb.push({name: name, score: score});
  }
  localLb.sort((a,b) => b.score - a.score);
  localLb = localLb.slice(0, 5);
  saveLocalLeaderboard(localLb);

  // 2. Update global Supabase leaderboard
  try {
    const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/leaderboard?name=eq.${encodeURIComponent(name)}&select=score`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });
    if (checkRes.ok) {
      const records = await checkRes.json();
      if (records.length > 0) {
        const oldScore = records[0].score;
        if (score > oldScore) {
          // Update the score if it is higher than before
          await fetch(`${SUPABASE_URL}/rest/v1/leaderboard?name=eq.${encodeURIComponent(name)}`, {
            method: 'PATCH',
            headers: {
              'apikey': SUPABASE_KEY,
              'Authorization': `Bearer ${SUPABASE_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ score: score })
          });
        }
      } else {
        // First time entry for this name
        await fetch(`${SUPABASE_URL}/rest/v1/leaderboard`, {
          method: 'POST',
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ name: name, score: score })
        });
      }
    } else {
      throw new Error('Supabase query failed');
    }
  } catch(e) {
    console.error('Failed to post to global leaderboard:', e);
  }
  renderLeaderboard();
}
async function renderLeaderboard(){
  let lb = [];
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/leaderboard?select=name,score&order=score.desc&limit=5`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });
    if (response.ok) {
      lb = await response.json();
    } else {
      throw new Error('Supabase fetch failed');
    }
  } catch(e) {
    console.warn('Global leaderboard fetch failed, falling back to local:', e);
    lb = getLocalLeaderboard();
  }
  const listEl = el('leaderboardList');
  if(!listEl) return;
  listEl.innerHTML = '';
  const displayList = [...lb];
  while(displayList.length < 5) { displayList.push({name: '---', score: 0}); }
  displayList.forEach((row, index) => {
    const rDiv = document.createElement('div');
    rDiv.className = 'leaderboard-row';
    let rankClass = 'rank-' + (index + 1);
    rDiv.innerHTML = `<div class="leaderboard-rank ${rankClass}">#${index + 1}</div><div class="leaderboard-name"></div><div class="leaderboard-score"></div>`;
    rDiv.querySelector(".leaderboard-name").textContent = String(row.name);
    rDiv.querySelector(".leaderboard-score").textContent = String(row.score);
    listEl.appendChild(rDiv);
  });
}
function toMenu(){ state='start'; buildSelectors(); buildPlayer(); checkPlayerName(); renderLeaderboard(); show('start'); }
function gameOver(){ state='over'; sfx.hit(); best=Math.max(best,Math.floor(score)); localStorage.setItem('tr_best',best);
  const playerName = localStorage.getItem('playerName');
  if(playerName) updateLeaderboard(playerName, score);
  el('finalScore').textContent='Score: '+Math.floor(score); el('finalCoins').textContent='Coins: '+coins; el('bestScore').textContent='Best: '+best; show('over'); }
el('playBtn').onclick=startGame; el('restartBtn').onclick=startGame; el('resumeBtn').onclick=resume;
el('menuBtn').onclick=toMenu; el('menuBtn2').onclick=toMenu; el('pauseTop').onclick=pause;
el('muteBtn').onclick=()=>{ muted=!muted; el('muteBtn').textContent=muted?'\ud83d\udd07':'\ud83d\udd0a'; };
el('showLeaderboardBtn').onclick=()=>{ el('leaderboardCard').classList.add('active'); };
el('closeLeaderboardBtn').onclick=()=>{ el('leaderboardCard').classList.remove('active'); };
buildSelectors(); buildTrack(); buildPlayer(); checkPlayerName(); renderLeaderboard(); show('start');

// ---------------- Update ----------------
function update(dt){
  speed+=dt*0.5; const move=speed*dt; dist+=move; score+=move*mult;
  const targetX=LANES[lane]; playerGroup.position.x+=(targetX-playerGroup.position.x)*Math.min(1,dt*12);
  if(!onGround){ vy-=GRAVITY*dt; py+=vy*dt; if(py<=0){py=0;vy=0;onGround=true;} }
  if(sliding){ slideT-=dt; if(slideT<=0) sliding=false; }
  playerGroup.position.y=py;
  runPhase+=dt*(10+speed*0.25);
  // human-like run cycle: thigh swings, knee bends most when leg moves back; arm swings opposite with bent elbow
  const sw=Math.sin(runPhase);
  const cw=Math.cos(runPhase);
  if(legL){
    legL.rotation.x=sw*0.8; legR.rotation.x=-sw*0.8;
    // knees bend during swing phase (when swinging forward, cw > 0 for Left, cw < 0 for Right)
    legL.userData.knee.rotation.x=-(Math.max(0,cw)*1.2+0.15);
    legR.userData.knee.rotation.x=-(Math.max(0,-cw)*1.2+0.15);
    // arms opposite to legs, elbows bent
    armL.rotation.x=-sw*0.7; armR.rotation.x=sw*0.7;
    // elbows bend more when swinging forward (when sw < 0 for Left, sw > 0 for Right)
    armL.userData.elbow.rotation.x=-0.9-Math.max(0,-sw)*0.5;
    armR.userData.elbow.rotation.x=-0.9-Math.max(0,sw)*0.5;
    const bob=Math.abs(Math.sin(runPhase))*0.08;
    playerGroup.position.y=py+(onGround?bob:0);
  }
  // torso leans forward while running, ducks on slide
  playerGroup.scale.y = sliding?0.55:1;
  playerGroup.rotation.x = sliding?-0.45:0.12;
  playerGroup.rotation.z = (targetX-playerGroup.position.x)*0.15; // lean into turns
  if(magnet>0) magnet-=dt; if(multT>0){ multT-=dt; if(multT<=0) mult=1; }

  segments.forEach(seg=>{ seg.position.z+=move; if(seg.position.z>30) seg.position.z-=NUM_SEG*SEG_LEN; });
  spawnZ+=move; spawnAhead();
  for(let i=items.length-1;i>=0;i--){ const it=items[i]; it.z+=move; it.mesh.position.z=it.z;
    if(it.kind==='coin'){ 
      it.mesh.rotation.z+=dt*6; 
      if(magnet>0&&it.z<15&&it.z>-25){ 
        // Pull towards player in 3D (X and Y dimensions)
        it.mesh.position.x+=(playerGroup.position.x-it.mesh.position.x)*Math.min(1,dt*15);
        it.mesh.position.y+=((playerGroup.position.y+0.9)-it.mesh.position.y)*Math.min(1,dt*15);
      } 
    }
    else if(it.kind==='gem'){ 
      it.mesh.rotation.y+=dt*3; 
      it.mesh.position.y=1.1+Math.sin(performance.now()*0.004+it.z)*0.2; 
    }
    else if(it.kind==='pow'){ 
      it.mesh.rotation.y+=dt*2; 
    }
    
    // Remove if passed behind camera
    if(it.z>6){ itemGroup.remove(it.mesh); items.splice(i,1); continue; }
    
    if(!it.got){
      const dx=Math.abs(it.mesh.position.x-playerGroup.position.x);
      const dy=Math.abs(it.mesh.position.y-(playerGroup.position.y+0.9));
      const crossed = (it.z >= 0 && (it.z - move) <= 0);
      
      if(it.kind==='coin' || it.kind==='gem' || it.kind==='pow'){
        const inside = (it.z > -2.5 && it.z < 2.5);
        
        // Robust 3D collision detection for items to make collection feel smooth and prevent high-speed tunneling
        if(dx<1.5 && dy<1.1 && (inside || crossed)){
          if(it.kind==='coin'){ 
            it.got=true; itemGroup.remove(it.mesh); items.splice(i,1); coins++; score+=5*mult; sfx.coin(); 
          }
          else if(it.kind==='gem'){ 
            it.got=true; itemGroup.remove(it.mesh); items.splice(i,1); coins+=10; score+=50*mult; sfx.gem(); 
          }
          else if(it.kind==='pow'){ 
            it.got=true; itemGroup.remove(it.mesh); items.splice(i,1); sfx.power();
            if(it.power==='magnet') magnet=6; 
            else if(it.power==='shield') shield=1; 
            else {mult=2;multT=8;} 
          }
        }
      } else {
        const inside = (it.z > -1.5 && it.z < 1.8);
        
        // Obstacle collision detection (using 3D lane check and Z crossing to prevent high-speed tunneling)
        if(dx<1.55 && (inside || crossed)){
          let crash; 
          if(it.type==='low') crash = (playerGroup.position.y < 0.85); 
          else if(it.type==='high') crash = !sliding; 
          else crash=true;
          
          if(crash){ 
            if(shield>0){ 
              shield=0; it.got=true; sfx.power(); itemGroup.remove(it.mesh); items.splice(i,1); 
            } else {
              gameOver(); 
            }
          }
        }
      }
    }
  }
  camera.position.set(playerGroup.position.x*0.5,5.4,8.5);
  camera.lookAt(playerGroup.position.x*0.3,1.6,-8);
  sun.position.set(playerGroup.position.x-8,22,6);
  el('hScore').textContent=Math.floor(score);
  el('hInfo').textContent='\ud83e\ude99 '+coins+' \u00b7 '+Math.floor(dist)+'m';
  let pw=''; if(magnet>0) pw+='Magnet '+magnet.toFixed(1)+'s  '; if(shield>0) pw+='Shield  '; if(multT>0) pw+='x2 '+multT.toFixed(1)+'s';
  el('pw').textContent=pw;
}

let last=performance.now();
function loop(now){ let dt=(now-last)/1000; last=now; if(dt>0.05) dt=0.05;
  if(state==='run') update(dt); renderer.render(scene,camera); requestAnimationFrame(loop); }
camera.position.set(0,5.4,8.5); camera.lookAt(0,1.6,-8);
requestAnimationFrame(loop);

// ---------------- Game Title Dynamic Color Cycling ----------------
const titleColors = [
  { text: '#cbb796', shadow: 'rgba(203, 183, 150, 0.5)' }, // Champagne Gold
  { text: '#ebd9c4', shadow: 'rgba(235, 217, 196, 0.5)' }, // Warm Cream
  { text: '#a3875f', shadow: 'rgba(163, 135, 95, 0.5)' },  // Deep Copper
  { text: '#ebd5b3', shadow: 'rgba(235, 213, 179, 0.5)' }, // Light Gold
  { text: '#f3efec', shadow: 'rgba(243, 239, 236, 0.5)' }  // Warm Silver
];
let currentColorIndex = 0;
setInterval(() => {
  currentColorIndex = (currentColorIndex + 1) % titleColors.length;
  const c = titleColors[currentColorIndex];
  const titleEl = el('gameTitle');
  if (titleEl) {
    titleEl.style.transition = 'color 1.2s ease, text-shadow 1.2s ease';
    titleEl.style.color = c.text;
    titleEl.style.textShadow = `0 0 20px ${c.shadow}, 0 2px 4px rgba(0,0,0,0.6)`;
  }
}, 2000);


