"""Draw the city past the plot's edge on a built Pocket City page; run after every build.py (any order with the others):

    python3 pocket-city/outskirts_page.py public/pocket-city/bukit-bintang.html pocket-city/bukit-bintang/work/outskirts.json

outskirts.json comes from outskirts.py: real footprints in a 100 m band, as plain blocks. They are drawn straight onto
the frame, outside the kit's scene: the ground all round before the city (the side walls of the kit's plate, which would
show over it, are left out), the blocks behind the city before it and those towards the reader after it. Everything fades into the paper towards the band's outer edge. Blocks between the reader
and the city sink to low stubs as the view turns, so they never hide it. Running it again replaces the drawing.
"""
import json
import re
import sys

JS = r"""/*outskirts:start*/
const RING=__DATA__;
const RINGS=(()=>{
  const H=RING.half,B=RING.band,PAPER='#f5f1e6',TONES=['#e2d8c6','#d6d3ca','#dccfbd','#cfd3cf'];
  const SIDES=[[1,0],[0,1],[-1,0],[0,-1]];
  const hullOf=r=>{const p=[...r].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),half=q=>{const h=[];for(const v of q){while(h.length>1&&(h[h.length-1][0]-h[h.length-2][0])*(v[1]-h[h.length-2][1])-(h[h.length-1][1]-h[h.length-2][1])*(v[0]-h[h.length-2][0])<=0)h.pop();h.push(v)}h.pop();return h};return [...half(p),...half(p.reverse())]};
  const blocks=RING.buildings.map((b,i)=>{
    const n=b.r.length,c=b.r.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]),out=SIDES.map(([x,y])=>c[0]*x+c[1]*y-H);
    const side=out.indexOf(Math.max(...out)),t=Math.max(0,Math.min(1,(Math.max(...out)-20)/(B-26)));
    return {...b,c,side,fade:.12+.74*t*t*(3-2*t),col:TONES[(i*7)%4],hull:hullOf(b.r),area:Math.abs(b.r.reduce((s,p,k)=>{const q=b.r[(k+1)%n];return s+p[0]*q[1]-p[1]*q[0]},0))};
  });
  // for each pair of blocks, a direction in which the second lies wholly beyond the first (none where they overlap)
  let pairs=null;
  const makePairs=()=>{pairs=[];
    const split=(a,b)=>{let best=null,gap=-.6;for(const [h,sg] of [[a.hull,1],[b.hull,-1]])for(let k=0;k<h.length;k++){
      const p=h[k],q=h[(k+1)%h.length],l=Math.hypot(q[0]-p[0],q[1]-p[1])||1,n=[(q[1]-p[1])/l,-(q[0]-p[0])/l],o=sg>0?b.hull:a.hull;
      let m=1e9;for(const v of o)m=Math.min(m,(v[0]-p[0])*n[0]+(v[1]-p[1])*n[1]);if(m>gap){gap=m;best=[n[0]*sg,n[1]*sg]}}return best};
    for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){const n=split(blocks[i],blocks[j]);
      pairs.push(n?[i,j,n[0],n[1]]:blocks[i].area>=blocks[j].area?[i,j,0,0]:[j,i,0,0])}};
  // back to front for this yaw: only pairs that share screen columns matter
  let orderYaw=null,order=null;
  const sorted=()=>{if(orderYaw===YAW)return order;if(!pairs)makePairs();
    const V=[Math.cos(YAW*Math.PI/180),Math.sin(YAW*Math.PI/180)],n=blocks.length,span=blocks.map(b=>{let a=1e9,c=-1e9;for(const p of b.hull){const x=-p[0]*V[1]+p[1]*V[0];a=Math.min(a,x);c=Math.max(c,x)}return [a,c]});
    const next=blocks.map(()=>[]),deg=new Int32Array(n);
    for(const [i,j,x,y] of pairs){if(span[i][1]<=span[j][0]+.01||span[j][1]<=span[i][0]+.01)continue;const d=x*V[0]+y*V[1];if(!x&&!y||d>0){next[i].push(j);deg[j]++}else{next[j].push(i);deg[i]++}}
    const depth=blocks.map(b=>b.c[0]*V[0]+b.c[1]*V[1]),left=new Set(blocks.keys());order=[];
    while(left.size){let pick=-1,free=false;for(const i of left){const f=deg[i]<=0;if(pick<0||f&&!free||f===free&&depth[i]<depth[pick]){pick=i;free=f}}
      left.delete(pick);order.push(pick);for(const j of next[pick])deg[j]--}
    orderYaw=YAW;return order};
  // how much each side of the plot faces the reader, 0 to 1
  const facingOf=()=>SIDES.map(([x,y])=>{const d=x*Math.cos(YAW*Math.PI/180)+y*Math.sin(YAW*Math.PI/180);return {front:d>0,sink:(t=>t*t*(3-2*t))(Math.max(0,Math.min(1,d/.4)))}});
  const line=(g,r,rw,z)=>{for(let k=0;k<r.length;k++){const x=r[k][0]*rw[0]+r[k][1]*rw[1]+z*rw[2]+rw[3],y=r[k][0]*rw[4]+r[k][1]*rw[5]+z*rw[6]+rw[7];k?g.lineTo(x,y):g.moveTo(x,y)}g.closePath()};
  const rgba=(c,a)=>{const n=parseInt(c.slice(1),16);return 'rgba('+(n>>16)+','+(n>>8&255)+','+(n&255)+','+a+')'};
  const ground=(g,s,rw)=>{
    const [x,y]=SIDES[s],T=[-y,x],E=H+B,at=(o,t)=>[x*o+T[0]*t,y*o+T[1]*t],quad=[at(H,-H),at(E,-E),at(E,E),at(H,H)];
    const A=P(...at(H,0),0),Z=P(...at(E,0),0),D=P(...at(H,H),0),e=[D[0]-A[0],D[1]-A[1]],l=e[0]*e[0]+e[1]*e[1]||1,k=((Z[0]-A[0])*e[0]+(Z[1]-A[1])*e[1])/l;
    const to=[Z[0]-e[0]*k,Z[1]-e[1]*k];                                                // square to the plot's edge on screen, so every line along the edge has one shade
    if(Math.hypot(to[0]-A[0],to[1]-A[1])<.01)return;
    const wash=c=>{const G=g.createLinearGradient(A[0],A[1],to[0],to[1]),n=nightCol(c);G.addColorStop(0,rgba(n,1));G.addColorStop(.35,rgba(n,.8));G.addColorStop(1,rgba(n,0));return G};
    g.save();g.beginPath();line(g,quad,rw,0);g.clip();
    const lay=(polys,c)=>{if(!polys.length)return;g.fillStyle=wash(c);g.beginPath();for(const p of polys)for(const r of p)line(g,r,rw,0);g.fill('evenodd')};
    g.fillStyle=wash(mix(GROUND,'#e4e0d6',.45));g.fillRect(0,0,...VIEW_BOX);
    lay(RING.greens,mix(GRASS,'#d9d8c4',.35));lay(RING.water,WATER);lay(RING.roads,mix(ROAD,'#d3cdc8',.45));lay(RING.rails,'#a9a6a2');
    g.restore();
  };
  const draw=(g,front)=>{
    const rw=camRows(),face=facingOf(),vr=visRow(),[W,Hh]=VIEW_BOX;
    if(!front)for(let s=0;s<4;s++)ground(g,s,rw);                                      // all of it before the city, so a bridge that leaves the plot stays on top
    g.lineJoin='round';
    for(const i of sorted()){const b=blocks[i],f=face[b.side];if(f.front!==front)continue;
      const low=Math.min(b.h,b.low||2.2+b.h*.02),h=b.h+(low-b.h)*f.sink,r=b.r,n=r.length;
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
      for(const p of b.hull){const x=p[0]*rw[0]+p[1]*rw[1]+rw[3],y=p[0]*rw[4]+p[1]*rw[5]+rw[7];x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y+h*rw[6]);y1=Math.max(y1,y)}
      if(x1<0||x0>W||y1<0||y0>Hh)continue;
      const paint=nv=>mix(nightCol(tone(nv,b.tones||(b.tones=soft(b.col)))),PAPER,b.fade);
      g.lineWidth=.55*UPX;g.strokeStyle=mix('#6d6660',PAPER,.3+b.fade*.7);
      const walls=[];
      for(let k=0;k<n;k++){const p=r[k],q=r[(k+1)%n],l=Math.hypot(q[0]-p[0],q[1]-p[1]);if(l<.05)continue;const nv=[(q[1]-p[1])/l,-(q[0]-p[0])/l,0];
        if(nv[0]*vr[0]+nv[1]*vr[1]>1e-6)walls.push([p,q,nv,(p[0]+q[0])*CAM_V[0]+(p[1]+q[1])*CAM_V[1]])}
      walls.sort((a,c)=>a[3]-c[3]);
      const wall=(p,q)=>{for(const [v,z,m] of [[p,0,1],[q,0],[q,h],[p,h]]){const x=v[0]*rw[0]+v[1]*rw[1]+z*rw[2]+rw[3],y=v[0]*rw[4]+v[1]*rw[5]+z*rw[6]+rw[7];m?g.moveTo(x,y):g.lineTo(x,y)}g.closePath()};
      for(const [p,q,nv] of walls){g.beginPath();wall(p,q);g.fillStyle=paint(nv);g.fill();g.stroke()}
      g.beginPath();line(g,r,rw,h);g.fillStyle=paint([0,0,1]);g.fill();g.stroke();
    }
  };
  // a still view with things moving in it reuses the two drawings
  let key='',kept={};
  return (g,front,view)=>{
    if(view!==key){key=view;kept={};draw(g,front);return}
    if(!kept[front]){const c=makeSurface(frameCanvas.width,frameCanvas.height),q=c.getContext('2d');q.setTransform(paintScale,0,0,paintScale,0,0);draw(q,front);kept[front]=c}
    g.save();g.setTransform(1,0,0,1,0,0);g.drawImage(kept[front],0,0);g.restore();
  };
})();
/*outskirts:end*/
"""
# how far a block sinks when it stands towards the reader, where a stub would leave something hanging: Sungei Wang Plaza
# carries the end of the footbridge
LOW = {'w28271256': 7}
MINE = re.compile(r'/\*outskirts:start\*/.*?/\*outskirts:end\*/\n', re.S)
CALL_BACK, CALL_FRONT = '  RINGS(g,false,key);\n', '  RINGS(g,true,key);\n'
PLATE, PLATE_FLAT = 'return byDepth(slabWalls)+shape(top,GROUND,.75)', 'return shape(top,GROUND,.75)'
SCENE_LINE = '  paintOps(g,compileInk(scene(m.time)));\n'


def main(page, data):
    s = open(page, encoding='utf-8').read()
    s = MINE.sub('', s).replace(CALL_BACK, '').replace(CALL_FRONT, '')
    d = json.load(open(data, encoding='utf-8'))
    d['buildings'] = [{'r': b['r'], 'h': b['h'], **({'low': LOW[b['id']]} if b.get('id') in LOW else {})} for b in d['buildings']]
    d.pop('source', None)
    start = 'function renderFrame(m){\n'
    s = s.replace(PLATE, PLATE_FLAT)
    if s.count(PLATE_FLAT) != 1 or s.count(start) != 1 or s.count(SCENE_LINE) != 1:
        sys.exit(f'outskirts_page: {page} is not a page this script knows')
    s = s.replace(start, JS.replace('__DATA__', json.dumps(d, separators=(',', ':'))) + start)
    s = s.replace(SCENE_LINE, CALL_BACK + SCENE_LINE + CALL_FRONT)
    open(page, 'w', encoding='utf-8').write(s)
    print(f'outskirts_page: {len(d["buildings"])} blocks round {page}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
