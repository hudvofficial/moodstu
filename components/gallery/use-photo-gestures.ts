import { useCallback, useLayoutEffect, useRef, useState, type TouchEvent } from "react";

type Point = { x: number; y: number };
type Pose = Point & { scale: number };
type Start = { anchor: Point; pose: Pose; gap: number; moved: boolean; multi: boolean };
const home = { scale: 1, x: 0, y: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit,x));
const midpoint = (a: Point,b: Point) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});

export function usePhotoGestures(id: string | undefined, blocked: boolean, step: (delta:number)=>void,
  close: ()=>void, longPress: ()=>void, onZoom?: (pixelRatio:number)=>void) {
  const layer = useRef<HTMLDivElement>(null);
  const pose = useRef<Pose>(home);
  const start = useRef<Start|null>(null);
  const tap = useRef<(Point & {time:number})|null>(null);
  const holdTimer = useRef(0), tapTimer = useRef(0);
  const [hidden, hide] = useState(false);
  const [zoomedId, setZoomedId] = useState<string|null>(null);
  const zoomed = zoomedId !== null && zoomedId === id;
  if(zoomedId !== null && zoomedId !== id) setZoomedId(null);

  // Only move the two image layers. The toolbar and note editor stay in place.
  const paint = useCallback((p:Pose) => {
    if(layer.current) layer.current.style.transform =
      "translate3d("+p.x+"px,"+p.y+"px,0) scale("+p.scale+")";
  },[]);
  const cancel = useCallback(() => {
    window.clearTimeout(holdTimer.current);
    window.clearTimeout(tapTimer.current);
    tap.current=null;
    start.current=null;
    paint(pose.current);
  },[paint]);
  const reset = useCallback(() => {
    pose.current=home;
    cancel();
    setZoomedId(null);
  },[cancel]);
  useLayoutEffect(()=>{
    pose.current=home;
    cancel();
    window.addEventListener("resize",reset);
    return ()=>{window.removeEventListener("resize",reset);cancel()};
  },[id,reset,cancel]);
  useLayoutEffect(()=>{if(blocked) cancel()},[blocked,cancel]);

  function project(from:Pose, scale:number, anchor:Point, center=anchor, exact=false) {
    const img=layer.current?.querySelector("img");
    if(!img || !img.naturalWidth || !img.naturalHeight) return;
    const fit=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
    if(!exact)scale=Math.min(4,Math.max(1,scale));
    const axis=(key:"x"|"y",pixels:number,viewport:number)=>
      clamp(center[key]-(anchor[key]-from[key])*scale/from.scale,Math.max(0,(pixels*fit*scale-viewport)/2));
    if (scale !== pose.current.scale || (exact && from === home)) onZoom?.(scale * fit * window.devicePixelRatio);
    pose.current={scale,x:axis("x",img.naturalWidth,innerWidth),y:axis("y",img.naturalHeight,innerHeight)};
    paint(pose.current);
    setZoomedId(scale!==1 && id ? id : null);
  }
  function point(t: React.Touch) {
    return {x:t.clientX-innerWidth/2,y:t.clientY-innerHeight/2};
  }
  function begin(e:TouchEvent<HTMLDivElement>,multi=false) {
    if(blocked || (e.target as Element).closest("button,input,textarea,dialog,.client-note")) return;
    const [a,b]=Array.from(e.touches,point);
    if(!a)return;
    window.clearTimeout(holdTimer.current);
    window.clearTimeout(tapTimer.current);
    if(b || multi) tap.current=null;
    const origin:Start={anchor:b?midpoint(a,b):a,pose:pose.current,gap:b?Math.max(1,distance(a,b)):0,
      multi:multi||!!b,moved:false};
    start.current=origin;
    paint(pose.current);
    if(!origin.multi && pose.current.scale===1 && (e.target as Element).tagName==="IMG"){
      holdTimer.current=window.setTimeout(()=>{origin.moved=true;longPress()},500);
    }
  }
  function move(e:TouchEvent<HTMLDivElement>) {
    const o=start.current;
    if(!o || blocked)return;
    const [a,b]=Array.from(e.touches,point);
    if(b && o.gap){project(o.pose,o.pose.scale*distance(a,b)/o.gap,o.anchor,midpoint(a,b));return}
    if(distance(a,o.anchor)>6){window.clearTimeout(holdTimer.current);o.moved=true}
    if(o.pose.scale>1){project(o.pose,o.pose.scale,o.anchor,a,true);return}
    if(o.multi)return;
    const x=a.x-o.anchor.x,y=a.y-o.anchor.y;
    paint(Math.abs(x)>Math.abs(y)?{...home,x}:{...home,y:Math.max(0,y)});
  }
  function end(e:TouchEvent<HTMLDivElement>) {
    const o=start.current;
    window.clearTimeout(holdTimer.current);
    if(!o || blocked)return;
    if(e.touches.length){begin(e,true);return}
    start.current=null;
    paint(pose.current);
    if(o.multi)return;
    const p=point(e.changedTouches[0]),x=p.x-o.anchor.x,y=p.y-o.anchor.y;
    if(o.pose.scale===1 && Math.abs(x)>48 && Math.abs(x)>Math.abs(y))return step(x<0?1:-1);
    if(o.pose.scale===1 && y>80 && y>Math.abs(x))return close();
    if(o.moved || distance(p,o.anchor)>9)return;
    const last=tap.current;
    if(last && Date.now()-last.time<290 && distance(last,p)<45){
      tap.current=null;
      if(o.pose.scale>1)reset();else project(o.pose,2.5,p);
      return;
    }
    tap.current={...p,time:Date.now()};
    tapTimer.current=window.setTimeout(()=>{tap.current=null;hide(v=>!v)},290);
  }
  const mouse = useRef<{pose:Pose;anchor:Point}|null>(null);
  function pixel(n:number){
    const img=layer.current?.querySelector("img");
    if(!n)return reset();
    if(!img?.naturalWidth || !img.clientWidth || !img.clientHeight)return;
    const fit=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
    project(home,n/(window.devicePixelRatio*fit),{x:0,y:0},undefined,true);
  }
  const desktop={
    onPointerDown(e:React.PointerEvent<HTMLDivElement>){
      if(e.pointerType!=="mouse"||e.button!==0||pose.current.scale<=1)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      mouse.current={pose:pose.current,anchor:{x:e.clientX-innerWidth/2,y:e.clientY-innerHeight/2}};
    },
    onPointerMove(e:React.PointerEvent<HTMLDivElement>){
      const o=mouse.current;
      if(o&&e.currentTarget.hasPointerCapture(e.pointerId))project(o.pose,o.pose.scale,o.anchor,{x:e.clientX-innerWidth/2,y:e.clientY-innerHeight/2},true);
    },
    onLostPointerCapture(){mouse.current=null},
    onWheel(e:React.WheelEvent<HTMLDivElement>){
      if(e.ctrlKey||!e.deltaY)return;
      project(pose.current,pose.current.scale*(e.deltaY<0?1.2:1/1.2),{x:e.clientX-innerWidth/2,y:e.clientY-innerHeight/2});
    }
  };
  return {desktop,pixel,layer,hidden:hidden&&!blocked,zoomed,reset,handlers:{
    onTouchStart:(e:TouchEvent<HTMLDivElement>)=>begin(e),onTouchMove:move,onTouchEnd:end,onTouchCancel:cancel
  }};
}
