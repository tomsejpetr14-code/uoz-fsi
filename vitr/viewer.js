'use strict';
// Standalone glTF 2.0 viewer for the supplied uncompressed GLB; no CDN/backend.
const canvas = document.querySelector('#view'), statusEl = document.querySelector('#status'), err = document.querySelector('#error');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
const $ = id => document.getElementById(id);
const I = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++)for (let r = 0; r < 4; r++)for (let k = 0; k < 4; k++)o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
function tr(x = 0, y = 0, z = 0) { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; }
function sc(x = 1, y = 1, z = 1) { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; }
function ry(a) { const m = I(); m[0] = Math.cos(a); m[2] = -Math.sin(a); m[8] = Math.sin(a); m[10] = Math.cos(a); return m; }
function local(n) { if (n.matrix) return new Float32Array(n.matrix); const [x, y, z, w] = n.rotation || [0, 0, 0, 1], m = I(); m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w); m[4] = 2 * (x * y - z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + x * w); m[8] = 2 * (x * z + y * w); m[9] = 2 * (y * z - x * w); m[10] = 1 - 2 * (x * x + y * y); return mul(tr(...(n.translation || [0, 0, 0])), mul(m, sc(...(n.scale || [1, 1, 1])))); }
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
function look(eye, at) { const z = unit(sub(eye, at)), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
function proj(aspect) { const f = 1 / Math.tan(Math.PI / 8), near = .08, far = Math.max(1000, distance * 6); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); }
let yaw = .68, pitch = .65, distance = 104, target = [0, 0, 0], batches = [], ready = false, program, uniforms;
function fail(e) { statusEl.textContent = 'Model se nepodařilo načíst'; err.style.display = 'block'; err.textContent = String(e.message || e) + '. Otevři stránku přes GitHub Pages nebo lokální HTTP server; vyžaduje WebGL 2.'; canvas.style.display = 'none'; $('fallback').style.display = 'block'; document.querySelector('.controls').style.display = 'none'; console.error(e); }
function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; }
function init() {
    if (!gl) throw Error('WebGL 2 není dostupné'); program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec2 uv;layout(location=3) in mat4 model;uniform mat4 vp;out vec3 normal;out vec2 tex;out vec3 world;void main(){vec4 w=model*vec4(p,1.);world=w.xyz;normal=normalize(transpose(inverse(mat3(model)))*n);tex=uv;gl_Position=vp*w;}`)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;in vec3 normal;in vec2 tex;in vec3 world;uniform vec4 color;uniform sampler2D image;uniform bool mapped;uniform vec3 eye;uniform float metallic;out vec4 outColor;void main(){vec4 c=color;if(mapped)c*=texture(image,tex);if(c.a<.45)discard;vec3 N=normalize(normal);vec3 L=normalize(vec3(-.6,.9,.45));float d=max(dot(N,L),0.);vec3 H=normalize(L+normalize(eye-world));float spec=pow(max(dot(H,N),0.),26.)*metallic*.23;float hemi=.12*(N.y+1.);vec3 rgb=c.rgb*(.54+.43*d+hemi)+spec;outColor=vec4(clamp(rgb,0.,1.),1.);}`)); gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)); gl.useProgram(program); uniforms = Object.fromEntries(['vp', 'color', 'image', 'mapped', 'eye', 'metallic'].map(x => [x, gl.getUniformLocation(program, x)])); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clearColor(...(document.documentElement.dataset.theme==='dark'?[.09,.15,.20,1]:[.79,.85,.89,1])); gl.uniform1i(uniforms.image, 0);
}
function buffer(data, target = gl.ARRAY_BUFFER) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }
function batch(p, n, uv, indices, trans, material, layer) { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); for (const [i, a, len] of [[0, p, 3], [1, n, 3], [2, uv, 2]]) { buffer(a); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, len, gl.FLOAT, false, 0, 0); } const all = new Float32Array(trans.length * 16); trans.forEach((v, i) => all.set(v, i * 16)); const instanceBuffer=buffer(all); for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(3 + k); gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(3 + k, 1); } if (indices) buffer(indices, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); batches.push({ vao, count: indices ? indices.length : p.length / 3, idx: indices ? (indices instanceof Uint32Array ? gl.UNSIGNED_INT : indices instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.UNSIGNED_SHORT) : null, instances: trans.length, material, layer, instanceBuffer }); return batches[batches.length-1]; }
const material = (color, metallic = 0) => ({ color, metallic, texture: null });
// Unit cube, with independent face normals.
function cubeGeometry() { const p = [], n = [], uv = [], ix = []; for (const [N, U, V] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]]) { let start = p.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(...N.map((v, i) => (v + a * U[i] + b * V[i]) * .5)); n.push(...N); uv.push((a + 1) / 2, (b + 1) / 2); } ix.push(start, start + 1, start + 2, start, start + 2, start + 3); } return [new Float32Array(p), new Float32Array(n), new Float32Array(uv), new Uint16Array(ix)]; }
const box = (x, y, z, w, h, d) => mul(tr(x, y, z), sc(w, h, d));
// A schematic reference carport (not a copy of the manufacturer's geometry).
let rotorBatch, rotorNode, rotorParent, keys, rotations, playing=true, started=0, elapsed=0, modelScale=.01, hubHeight=10, towerBatch, towerMatrix;
const spacing=28, rotorDiameter=5.6, targetHubHeight=10;
let farmCount=1, locations=[], bounds=null, farmGround, farmBases, farmLines;
function ground(){const g=cubeGeometry();batch(...g,[box(-8,-.17,0,88,.3,51)],material([.34,.38,.40,1]),'ground');const L=69.41,D=5.21,S=2*D+6, x0=-8, panels=[],steel=[],mark=[];for(const [z,dir,count] of [[-S,1,26],[0,-1,27],[0,1,27],[S,-1,26]]){for(let i=0;i<=count;i++)mark.push(box(x0-L/2+i*L/count,.008,z+dir*D/2,.055,.015,D));mark.push(box(x0,.008,z+dir*D,L,.015,.07));for(let i=0;i<60;i++)for(let k=0;k<3;k++){const zz=z+dir*(k+.5)*D/3, yy=3.0+Math.abs(zz-z)*.12;panels.push(mul(tr(x0-L/2+(i+.5)*L/60,yy,zz),mul(rx(-dir*Math.atan(.12)),sc(L/60-.018,.065,D/3-.02))));}for(let i=0;i<=12;i++){const x=x0-L/2+i*L/12; if(z!==0||dir===1)steel.push(box(x,1.42,z,.22,2.84,.22));steel.push(mul(tr(x,3.0+D*.06,z+dir*D/2),mul(rx(-dir*Math.atan(.12)),sc(.18,.22,D))));}}batch(...g,panels,material([.10,.23,.36,1],.15),'reference');batch(...g,steel,material([.66,.70,.73,1],.45),'reference');batch(...g,mark,material([.93,.95,.94,1]),'reference');farmGround=batch(...g,[I()],material([.31,.39,.39,1]),'farm');farmBases=batch(...g,[I()],material([.64,.66,.65,1]),'farm');farmLines=batch(...g,[I()],material([.58,.65,.64,1]),'farm');}
function rx(a){let m=I();m[5]=Math.cos(a);m[6]=Math.sin(a);m[9]=-Math.sin(a);m[10]=Math.cos(a);return m;}
function sample(t){let n=keys.length-1;let i=0;while(i<n-1 && keys[i+1]<t)i++;const a=rotations.slice(i*4,i*4+4),b=rotations.slice((i+1)*4,(i+2)*4),u=Math.max(0,Math.min(1,(t-keys[i])/(keys[i+1]-keys[i]||1))),sign=dot(a,b)<0?-1:1;return unit(Array.from(a,(v,k)=>v*(1-u)+b[k]*sign*u));}
// Update existing GPU instance buffers, not individual duplicate GLB meshes.
function instances(b, transforms) {
    const data=new Float32Array(transforms.length*16);
    transforms.forEach((m,i)=>data.set(m,i*16));
    gl.bindBuffer(gl.ARRAY_BUFFER,b.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    b.instances=transforms.length;
}
function updateRotor(t){
    if(!rotorBatch || !locations.length)return;
    const q=sample(t%(keys[keys.length-1]||3)),m=mul(rotorParent,local({...rotorNode,rotation:q}));
    const data=new Float32Array(locations.length*16);
    locations.forEach(([x,z],i)=>data.set(mul(tr(x,0,z),m),i*16));
    gl.bindBuffer(gl.ARRAY_BUFFER,rotorBatch.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
}
function layout(count, compare){
    const cols=Math.ceil(Math.sqrt(count)), points=[];
    for(let i=0;i<count;i++){
        const row=Math.floor(i/cols), col=i%cols;
        points.push([col*spacing+(row%2)*spacing/2,row*spacing]);
    }
    const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
    const minX=Math.min(...xs), maxX=Math.max(...xs), minZ=Math.min(...zs), maxZ=Math.max(...zs);
    const dx=compare?58-minX:-(minX+maxX)/2, dz=-(minZ+maxZ)/2;
    return points.map(([x,z])=>[x+dx,z+dz]);
}
function rebuildFarm(){
    if(!ready)return;
    locations=layout(farmCount,$('reference').checked);
    instances(towerBatch,locations.map(([x,z])=>mul(tr(x,0,z),towerMatrix)));
    const m=mul(rotorParent,local({...rotorNode,rotation:sample(elapsed%(keys[keys.length-1]||3))}));
    instances(rotorBatch,locations.map(([x,z])=>mul(tr(x,0,z),m)));
    instances(farmGround,locations.map(([x,z])=>box(x,-.17,z,spacing,.3,spacing)));
    instances(farmBases,locations.map(([x,z])=>box(x,.025,z,1.4,.08,1.4)));
    const lines=[];
    for(const [x,z] of locations){
        for(const d of [-1,1]){
            lines.push(box(x+d*spacing/2,.006,z,.10,.018,spacing));
            lines.push(box(x,.006,z+d*spacing/2,spacing,.018,.10));
        }
    }
    instances(farmLines,lines);
    const xs=locations.map(p=>p[0]), zs=locations.map(p=>p[1]);
    bounds={minX:Math.min(...xs)-14,maxX:Math.max(...xs)+14,minZ:Math.min(...zs)-14,maxZ:Math.max(...zs)+14};
    if($('reference').checked){bounds.minX=Math.min(bounds.minX,-52);bounds.maxX=Math.max(bounds.maxX,36);bounds.minZ=Math.min(bounds.minZ,-25.5);bounds.maxZ=Math.max(bounds.maxZ,25.5);}
    statusEl.textContent=`3D rastr · ${farmCount}× SD6 · osa 10 m · rozteč 28 m`;
    fitFarm();
}
function fitFarm(a=.68,b=.65){
    if(!bounds)return;
    const cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2;
    const cy=(hubHeight+rotorDiameter/2)/2;
    const radius=Math.hypot((bounds.maxX-bounds.minX)/2,(bounds.maxZ-bounds.minZ)/2,cy);
    const aspect=Math.max(.15,canvas.clientWidth/Math.max(1,canvas.clientHeight));
    const half=Math.atan(Math.tan(Math.PI/8)*Math.min(1,aspect));
    preset(a,b,Math.max(26,radius/Math.sin(half)*1.12),[cx,cy,cz]);
}
window.setWindCount=function(n){farmCount=Math.max(1,Math.min(250,Math.round(Number(n)||1)));rebuildFarm();};
async function load(){init();const res=await fetch('um_windmill_10_kw.glb');if(!res.ok)throw Error('GLB: HTTP '+res.status);const data=await res.arrayBuffer(),dv=new DataView(data);if(dv.getUint32(0,true)!==0x46546c67)throw Error('Neplatný GLB');const len=dv.getUint32(12,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,len))),bin=28+len;
const ct={5126:Float32Array,5123:Uint16Array,5125:Uint32Array,5121:Uint8Array},dims={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};function acc(i){const a=j.accessors[i],v=j.bufferViews[a.bufferView],T=ct[a.componentType],d=dims[a.type],start=bin+(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||d*T.BYTES_PER_ELEMENT;if(stride===d*T.BYTES_PER_ELEMENT)return new T(data,start,a.count*d);const o=new T(a.count*d);for(let k=0;k<a.count;k++)o.set(new T(data,start+k*stride,d),k*d);return o;}
const anim=j.animations[0], channel=anim.channels[0], sam=anim.samplers[channel.sampler];keys=acc(sam.input);rotations=acc(sam.output);const pivot=channel.target.node;rotorNode=j.nodes[pivot];
const rotorMesh=j.nodes[rotorNode.children[0]].mesh;
const rotorPos=acc(j.meshes[rotorMesh].primitives[0].attributes.POSITION);
let radius=0;for(let i=0;i<rotorPos.length;i+=3)radius=Math.max(radius,Math.hypot(rotorPos[i],rotorPos[i+2]));
if(!(radius>0))throw Error('Nelze určit poloměr rotoru');
// Keep the rotor and nacelle at the rotor-derived scale. Raise their center
// to the chosen hub height by lengthening only the tower shaft.
modelScale=(rotorDiameter/2)/radius;
const sourceHubRaw=rotorNode.translation[1];
const extraRaw=targetHubHeight/modelScale-sourceHubRaw;
hubHeight=targetHubHeight;
rotorNode.translation=[rotorNode.translation[0],sourceHubRaw+extraRaw,rotorNode.translation[2]];
// In this GLB the static mesh has local Z pointing vertically upward.
// Preserve the base flange and the upper assembly, stretch the shaft only.
function stretchTower(pos,norm){
    const p=new Float32Array(pos), n=new Float32Array(norm);
    const low=20, high=1700, factor=1+extraRaw/(high-low);
    for(let i=0;i<p.length;i+=3){
        const z=p[i+2];
        if(z>=high) p[i+2]=z+extraRaw;
        else if(z>low){
            p[i+2]=low+(z-low)*factor;
            const length=Math.hypot(n[i],n[i+1],n[i+2]/factor)||1;
            n[i]/=length; n[i+1]/=length; n[i+2]/=factor*length;
        }
    }
    return [p,n];
}
const mat=material([.84,.83,.85,1],.15);function visit(i,parent,rotating=false){const n=j.nodes[i],m=mul(parent,local(n));if(i===pivot){rotorParent=parent;rotating=true;}if(n.mesh!==undefined)for(const p of j.meshes[n.mesh].primitives){const a=p.attributes;let pos=acc(a.POSITION),norm=acc(a.NORMAL);if(!rotating)[pos,norm]=stretchTower(pos,norm);const b=batch(pos,norm,new Float32Array(pos.length/3*2),acc(p.indices),[m],mat,'turbine');if(rotating)rotorBatch=b;else{towerBatch=b;towerMatrix=m;}}for(const c of n.children||[])visit(c,m,rotating);}
const root=sc(modelScale,modelScale,modelScale);for(const i of j.scenes[j.scene||0].nodes)visit(i,root);ground();ready=true;farmCount=Number($('windCount').value)||1;rebuildFarm();requestAnimationFrame(tick);}
function tick(t){if(!started)started=t;let dt=Math.min(.1,(t-started)/1000);started=t;if(playing&&ready){elapsed+=dt*Number($('speed').value);updateRotor(elapsed);draw();}requestAnimationFrame(tick);}
let pending = false; function draw() { if (!ready || pending) return; pending = true; requestAnimationFrame(() => { pending = false; const ratio = Math.min(window.devicePixelRatio || 1, 1.6), w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(program); const eye = [target[0] + distance * Math.cos(pitch) * Math.sin(yaw), target[1] + distance * Math.sin(pitch), target[2] + distance * Math.cos(pitch) * Math.cos(yaw)]; gl.uniformMatrix4fv(uniforms.vp, false, mul(proj(w / h), look(eye, target))); gl.uniform3fv(uniforms.eye, eye); for (const b of batches) { if (b.layer==='reference' && !$('reference').checked) continue; if (b.layer==='ground' && !$('reference').checked) continue; gl.bindVertexArray(b.vao); gl.uniform4fv(uniforms.color, b.material.color); gl.uniform1f(uniforms.metallic, b.material.metallic); gl.uniform1i(uniforms.mapped, !!b.material.texture); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, b.material.texture); if (b.idx) gl.drawElementsInstanced(gl.TRIANGLES, b.count, b.idx, 0, b.instances); else gl.drawArraysInstanced(gl.TRIANGLES, 0, b.count, b.instances); } gl.bindVertexArray(null); }); }
function preset(a,b,d,t=[0,0,0]){yaw=a;pitch=b;distance=d;target=t;draw();}
$('iso').onclick=()=>{$('reference').checked=false;rebuildFarm();};
$('compare').onclick=()=>{$('reference').checked=true;rebuildFarm();fitFarm(.22,.24);};
$('top').onclick=()=>fitFarm(0,1.565);
$('side').onclick=()=>fitFarm(0,.08);
$('detail').onclick=()=>{if(locations.length){const [x,z]=locations[0];preset(.9,.15,12,[x,hubHeight,z]);}};
function zoom(k){distance=Math.max(3,Math.min(5000,distance*k));draw();}
$('plus').onclick=()=>zoom(.8);$('minus').onclick=()=>zoom(1.25);
$('reference').onchange=rebuildFarm;$('animate').onchange=e=>{playing=e.target.checked;};
const pointers = new Map(); canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); }); canvas.addEventListener('pointermove', e => { if (!pointers.has(e.pointerId)) return; const old = pointers.get(e.pointerId), next = [e.clientX, e.clientY], dx = next[0] - old[0], dy = next[1] - old[1]; if (pointers.size === 2) { const other = [...pointers].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(...sub(old, other)), b = Math.hypot(...sub(next, other)); if (b > 2 && a > 2) zoom(a / b); } else if (e.buttons === 2 || e.shiftKey) { const k = distance * .0018; target[0] -= dx * Math.cos(yaw) * k; target[2] += dx * Math.sin(yaw) * k; target[1] += dy * k; } else { yaw -= dx * .006; pitch = Math.max(.035, Math.min(1.565, pitch + dy * .006)); } pointers.set(e.pointerId, next); draw(); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, e => pointers.delete(e.pointerId)); canvas.oncontextmenu = e => e.preventDefault(); canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * .001)); }, { passive: false }); new ResizeObserver(draw).observe(canvas); load().catch(fail);
