// StSola.com scroll-driven intro driver: AXIOM engine-free starter (handoff 2026-12-04, section 05), unchanged logic.
// Native scroll only: passive listeners, one queued rAF, geometry reads before style writes, no scroll writes.
export function mountStory(root) {
  if (!root) return () => {};
  const rail=root.querySelector('.lob-rail');
  const scenes=[...root.querySelectorAll('[data-scene]')];
  const plates=[...root.querySelectorAll('.lob-plate')];
  if (!rail || scenes.length!==plates.length || !scenes.length) return () => {};
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const narrow=matchMedia('(max-width: 640px)');
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const ease=t=>t*t*(3-2*t); // Proposed smoothstep. Not a Pulse Field curve.
  let frame=0;
  function draw() {
    frame=0;
    if (reduce.matches || document.hidden) return;
    // Read all geometry before mutating presentation.
    const viewport=rail.getBoundingClientRect();
    const bounds=root.getBoundingClientRect();
    const h=viewport.height;
    if (!h || bounds.bottom<=0 || bounds.top>=h) return;
    const centers=scenes.map(node=>{
      const r=node.getBoundingClientRect();return r.top+r.height/2;
    });
    const guide=.52*h, last=centers.length-1;
    let left=0;
    while(left<last && guide>=centers[left+1])left++;
    const right=Math.min(left+1,last);
    const u=right===left?0:clamp((guide-centers[left])/
      Math.max(1,centers[right]-centers[left]));
    const blend=right===left?0:ease(clamp((u-.35)/.30));
    const scale=narrow.matches?1.04:1.08;
    const maxY=Math.min(narrow.matches?8:24,h*(scale-1)/2);
    plates.forEach((plate,i)=>{
      // The outgoing plate stays opaque underneath the incoming one.
      const alpha=i===left?1:i===right?blend:0;
      const y=clamp((guide-centers[i])/h,-1,1)*maxY;
      plate.style.setProperty('--photo-a',String(alpha));
      plate.style.setProperty('--photo-y',y.toFixed(1)+'px');
      plate.style.setProperty('--photo-s',String(scale));
    });
  }
  const queue=()=>{if(!frame)frame=requestAnimationFrame(draw)};
  addEventListener('scroll',queue,{passive:true});
  addEventListener('resize',queue);
  reduce.addEventListener('change',queue);
  narrow.addEventListener('change',queue);
  document.addEventListener('visibilitychange',queue);
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(queue):null;
  ro?.observe(rail);scenes.forEach(scene=>ro?.observe(scene));
  queue();
  return ()=>{
    if(frame)cancelAnimationFrame(frame);
    removeEventListener('scroll',queue);removeEventListener('resize',queue);
    reduce.removeEventListener('change',queue);narrow.removeEventListener('change',queue);
    document.removeEventListener('visibilitychange',queue);ro?.disconnect();
    for(const plate of plates)for(const name of ['--photo-a','--photo-y','--photo-s'])
      plate.style.removeProperty(name);
  };
}
// Static page: mount once (no client router, so no teardown is needed).
mountStory(document.querySelector('[data-lob-story]'));
