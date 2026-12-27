"use client";
import { useEffect, useRef } from "react";

const vertex = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
// 三档套餐各一种：0 点阵起伏，1 光带流动，2 光幕与火星。都集中在右上方，往左下淡出，不压住价格和文字
const fragment = `precision highp float;
uniform vec2 size,mouse;uniform float time,dark,hover,kind;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
vec3 sum=vec3(0.);float alpha=0.;
void over(vec3 c,float a){a=clamp(a,0.,1.);sum=sum*(1.-a)+c*a;alpha=alpha+a*(1.-alpha);}
void main(){
  vec2 uv=gl_FragCoord.xy/size,p=vec2(uv.x,1.-uv.y)*vec2(260.,260.*size.y/size.x);
  float corner=smoothstep(265.,15.,distance(p,vec2(262.,-6.))),touch=hover*exp(-dot(p-mouse,p-mouse)/5200.);
  if(kind<.5){
    vec3 green=mix(vec3(.28,.58,.40),vec3(.52,.86,.65),dark);
    over(green,corner*corner*(.20+.16*noise(p*.011+time*.16)));
    vec2 cell=floor(p/10.),at=(fract(p/10.)-.5)*10.;
    float wave=.5+.5*sin(cell.x*.42-cell.y*.36-time*1.5+noise(cell*.16+time*.12)*5.);
    float big=pow(wave,2.2)*corner+touch*.55;
    over(green,(1.-smoothstep(.5+2.5*big,1.1+2.5*big,length(at)))*(.10*corner+.80*big));
  }else if(kind<1.5){
    vec2 w=p*.0085+vec2(noise(p*.008+time*.14),noise(p*.008+5.-time*.11))*1.5;
    float flow=noise(w+vec2(-time*.10,time*.06));
    over(mix(vec3(.36,.30,.92),vec3(.42,.72,1.),flow),smoothstep(.25,.85,flow)*(.22+.5*corner));
    for(int i=0;i<15;i++){
      float t=float(i)/14.,x=p.x/260.;
      float y=70.+64.*sin(x*2.7+time*.36+.5)-x*64.+(t-.5)*(46.+78.*(.5+.5*sin(x*2.1-time*.28)))+7.*sin(x*6.+t*8.+time*.7);
      float off=abs(p.y-y),lane=fract(x*.7-time*(.10+.09*hash(vec2(float(i),2.)))+hash(vec2(float(i),9.)));
      float pulse=smoothstep(.45,.95,lane)*(1.-smoothstep(.95,1.,lane)),fade=.06+.94*smoothstep(.30,.85,x);
      over(vec3(.80,.89,1.),((1.-smoothstep(.25,1.05,off))*(.17+.62*pulse)+exp(-off*off/22.)*pulse*.24)*fade);
    }
    over(vec3(.72,.84,1.),touch*.22);
  }else{
    vec3 warm=mix(vec3(.95,.55,.25),vec3(1.,.66,.36),dark),rose=mix(vec3(.90,.36,.36),vec3(.95,.46,.42),dark);
    float bend=p.x+p.y*.20+18.*sin(p.y*.016+time*.32),drop=smoothstep(235.,0.,p.y)*(.14+.86*smoothstep(60.,240.,p.x));
    float beam=noise(vec2(bend*.030-time*.30,time*.13))*.6+noise(vec2(bend*.085+time*.42,time*.2+4.))*.4;
    over(mix(rose,warm,noise(vec2(bend*.014+time*.12,2.))),smoothstep(.26,.82,beam)*drop*.72);
    over(mix(vec3(1.,.86,.62),vec3(1.,.90,.72),dark),pow(smoothstep(.5,.95,beam),2.)*drop*.6);
    for(int i=0;i<16;i++){
      float k=float(i),a=hash(vec2(k,1.)),b=hash(vec2(k,2.)),life=fract(time*(.045+.05*b)+a);
      vec2 d=p-vec2(150.+104.*b+9.*sin(time*.8+k),205.-220.*life);
      float glow=sin(life*3.1416);
      over(warm,(exp(-dot(d,d)/(2.2+2.5*a))*.95+exp(-dot(d,d)/34.)*.22)*glow);
    }
    over(warm,touch*.28);
  }
  gl_FragColor=vec4(sum+(hash(gl_FragCoord.xy)-.5)/255.*alpha,alpha);
}`;
const kinds: Record<string, number> = { free: 0, personal: 1, studio: 2 };

export function CardMotion({ plan }: { plan: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, card = canvas.parentElement!, gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return; // 不支持时就是原来的静态渐变
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); }
    gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const place = gl.getAttribLocation(program, "p"); gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name), size = at("size"), time = at("time"), dark = at("dark"), mouse = at("mouse"), hover = at("hover");
    gl.uniform1f(at("kind"), kinds[plan] ?? 0);
    const still = matchMedia("(prefers-reduced-motion: reduce)"), point = { x: 200, y: 60, hover: 0, to: 0 };
    let frame = 0, last = 0, clock = 12, visible = true;
    function draw(now: number) {
      const step = Math.min(now - last, 50) / 1000; last = now; point.hover += (point.to - point.hover) * (1 - Math.exp(-step * 6)); if (!still.matches) clock += step * (1 + point.hover * .8);
      const scale = Math.min(devicePixelRatio, 2), width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; gl!.viewport(0, 0, width, height); }
      gl!.uniform2f(size, width, height); gl!.uniform1f(time, clock); gl!.uniform1f(dark, document.documentElement.classList.contains("dark") ? 1 : 0); gl!.uniform2f(mouse, point.x, point.y); gl!.uniform1f(hover, still.matches ? 0 : point.hover);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3); canvas.dataset.on = "true";
      if (!still.matches && visible) frame = requestAnimationFrame(draw);
    }
    const restart = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    const move = (event: PointerEvent) => { if (event.pointerType === "touch") return; const box = canvas.getBoundingClientRect(), unit = 260 / box.width; point.x = (event.clientX - box.left) * unit; point.y = (event.clientY - box.top) * unit; point.to = 1; };
    const leave = () => { point.to = 0; }, lost = () => { cancelAnimationFrame(frame); delete canvas.dataset.on; };
    // 滚出屏幕就停，省电
    const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) restart(); }), resize = new ResizeObserver(restart); watch.observe(card); resize.observe(card);
    still.addEventListener("change", restart); card.addEventListener("pointermove", move); card.addEventListener("pointerleave", leave); canvas.addEventListener("webglcontextlost", lost);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); resize.disconnect(); still.removeEventListener("change", restart); card.removeEventListener("pointermove", move); card.removeEventListener("pointerleave", leave); canvas.removeEventListener("webglcontextlost", lost); };
  }, [plan]);
  return <canvas ref={ref} className="card-motion" aria-hidden="true" />;
}
