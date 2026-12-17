/*! REANIV_CORE v1.3.0 | shared interaction engine | first showcase: StSola.com | no dependencies, no WASM, no network */
(function (global) {
  'use strict';
  var VERSION = '1.4.0';
  var MAX_SURF = 12, MAX_SPLAT = 8, MAX_WAVE = 8;

  /* Material registry (configurable). Shader reads: x=tint level, y=reflectivity, z=hairline, w=refraction gain. */
  var MATERIALS = {
    glass:    { id: 0, params: [0.040, 0.95, 0.30, 1.6] },
    platinum: { id: 1, params: [0.090, 1.25, 0.42, 1.0] },
    void:     { id: 2, params: [0.012, 0.80, 0.22, 2.2] },
    tile:     { id: 3, params: [0.030, 0.70, 0.20, 1.2] }
  };
  /* Metal looks for typography. base, contrast, specPower, warmth */
  var METALS = {
    'liquid-chrome': [0.10, 1.35, 90, 0.10],
    'platinum':      [0.42, 0.70, 46, 0.55],
    'polished-silver':[0.30, 1.00, 120, 0.25],
    'gunmetal':      [0.16, 0.85, 64, 0.05]
  };
  var ACCENTS = { cyan: [0.0, 0.94, 1.0], lime: [0.78, 1.0, 0.0], ultraviolet: [0.55, 0.36, 1.0], spectral: [0.24, 0.48, 1.0] };

  var VS = 'attribute vec2 aPos;varying vec2 vUv;void main(){vUv=aPos*.5+.5;gl_Position=vec4(aPos,0.,1.);}';

  var SIM_FS = [
    'precision highp float;varying vec2 vUv;',
    'uniform sampler2D uS;uniform vec2 uPx;uniform vec2 uCss;uniform vec4 uSeg[8];uniform vec2 uSp[8];uniform int uN;uniform float uDamp;uniform float uK;',
    'float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);return length(pa-ba*h);}',
    'void main(){vec4 c=texture2D(uS,vUv);float h=c.r,v=c.g;',
    'float s4=texture2D(uS,vUv+vec2(uPx.x,0.)).r+texture2D(uS,vUv-vec2(uPx.x,0.)).r+texture2D(uS,vUv+vec2(0.,uPx.y)).r+texture2D(uS,vUv-vec2(0.,uPx.y)).r;',
    'float sd=texture2D(uS,vUv+uPx).r+texture2D(uS,vUv-uPx).r+texture2D(uS,vUv+vec2(uPx.x,-uPx.y)).r+texture2D(uS,vUv+vec2(-uPx.x,uPx.y)).r;',
    'float avg=s4*.2+sd*.05;v+=(avg-h)*uK;v*=uDamp;h+=v;h*=.9965;',
    'vec2 p=vUv*uCss;for(int i=0;i<8;i++){if(i>=uN)break;vec4 s=uSeg[i];float d=seg(p,s.xy*uCss,s.zw*uCss);float r=uSp[i].x;h-=uSp[i].y*exp(-d*d/(r*r));}',
    'h=clamp(h,-4.,4.);gl_FragColor=vec4(h,v,0.,1.);}'
  ].join('\n');

  var NRM_FS = [
    'precision highp float;varying vec2 vUv;uniform sampler2D uS;uniform vec2 uPx;',
    'void main(){float l=texture2D(uS,vUv-vec2(uPx.x,0.)).r,r=texture2D(uS,vUv+vec2(uPx.x,0.)).r,d=texture2D(uS,vUv-vec2(0.,uPx.y)).r,u=texture2D(uS,vUv+vec2(0.,uPx.y)).r;',
    'gl_FragColor=vec4((r-l)*.5,(u-d)*.5,texture2D(uS,vUv).r,1.);}'
  ].join('\n');

  function compositeFS(analytic) {
    return [
      analytic ? '#define ANALYTIC 1' : '',
      '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
      'varying vec2 vUv;',
      'uniform sampler2D uN;uniform vec2 uCss;uniform float uGain;uniform vec2 uLight;uniform float uLightOn;uniform vec3 uAccent;uniform float uEnergy;uniform float uTime;uniform float uMode;',
      'uniform vec4 uR[12];uniform vec4 uRP[12];uniform vec4 uRM[12];uniform int uRN;',
      'uniform sampler2D uT0;uniform sampler2D uT1;uniform vec4 uTR;uniform vec4 uTP;uniform vec2 uTS;uniform vec4 uMatA;uniform vec4 uMatB;',
      'uniform sampler2D uV;uniform vec4 uVR;uniform vec4 uVP;uniform float uLook;uniform sampler2D uGasTex;uniform float uGasOn;uniform float uGlow;uniform float uPrism;',
      'vec3 prism(float h){return .55+.45*cos(6.28318*(h+vec3(0.,.33,.67)));}',
      'uniform vec4 uW[8];uniform vec2 uWT[8];',
      'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}',
      'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}',
      'float rbox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}',
      'vec3 env(vec3 r,vec4 m){float sky=smoothstep(-.35,.85,r.y);float hor=exp(-pow((r.y+.34)*6.,2.));',
      ' float c=mix(m.x*.25,1.,pow(sky,1./max(m.y,.2)))-hor*.72*min(m.y,1.2);c+=.32*exp(-pow((r.x-.42)*5.,2.))*sky;',
      ' c=max(c,m.x*.55+.06);vec3 t=mix(vec3(.86,.88,.92),vec3(.95,.93,.89),m.w);return clamp(c,0.,1.2)*t;}',
      'float th(vec4 a){return a.g*.55+a.b*.45;}',
      'vec3 lookText(float look,vec3 mc,vec4 m,vec3 Nt,vec3 H,vec2 lp,vec2 q,float hx,float hy,float cov,float blur,sampler2D t0,sampler2D t1,float k,vec2 px,vec3 acc,float en,float t,float lon){',
      ' float lit=clamp(dot(Nt.xy,normalize(vec2(-.55,.8)))*.5+.5,0.,1.);float rim=pow(1.-Nt.z,1.3);',
      ' vec2 g2=vec2(hx,hy);float curv=length(g2);',
      ' if(look<.5){',
      /* (a) liquid ink / obsidian: near-black glossy body, soft top-left sheen, thin wet rim, slow centred caustic veins */
      '  float body=.11+.20*pow(lit,1.5)+.07*smoothstep(.15,.95,lp.y);',
      '  float caus=fbm(q*vec2(5.5,3.2)+vec2(sin(t*.11),cos(t*.09))*.35);caus=pow(smoothstep(.52,.86,caus),1.6);',
      '  float caus2=fbm(q*vec2(9.,6.)-vec2(cos(t*.07),sin(t*.08))*.3);caus*=.55+.45*smoothstep(.35,.75,caus2);',
      '  vec3 c=vec3(body)+vec3(.66,.70,.76)*caus*.6*(.6+.4*lit)+vec3(.86,.89,.93)*rim*.85+vec3(.9)*pow(max(dot(Nt,H),0.),60.)*.35*lon;',
      '  c+=acc*caus*clamp(en,0.,1.)*.18;return c;}',
      ' if(look<1.5){',
      /* (b) frosted luminous glass: matte white light diffused through darkness, soft inner glow, faint frost grain */
      '  float inner=smoothstep(.02,.55,blur);float grain=(vn(q*vec2(160.,90.))-.5)*.05;',
      '  float v=.50+.34*inner+.10*lit+grain;vec3 c=vec3(v)*vec3(.93,.95,.98);',
      '  c+=vec3(.10)*rim;c+=acc*clamp(en,0.,1.)*rim*.25;return clamp(c,0.,1.);}',
      /* (c) smoke / particle matter with a sparse bioluminescent NULL edge */
      ' float sm=fbm(q*vec2(4.2,2.6)+vec2(t*.035,-t*.05));float sm2=fbm(q*vec2(8.5,5.5)-vec2(t*.03,t*.045)+sm);',
      ' float dens=smoothstep(.22,.72,sm*.55+sm2*.45);',
      ' float edge=smoothstep(.02,.35,blur)-smoothstep(.45,.95,blur);edge=clamp(edge*1.6,0.,1.);',
      ' float pulse=.82+.18*sin(t*.7);',
      ' vec3 c=vec3(.05)+vec3(.80,.82,.84)*dens*(.30+.70*smoothstep(.0,.45,blur));',
      ' c+=mix(acc,vec3(.55,.95,.85),.45)*edge*(.6+.4*dens)*pulse*1.15;',
      ' c+=acc*clamp(en,0.,1.)*edge*.35;return c;}',
      'void main(){',
      ' vec2 P=vUv*uCss;float mn=min(uCss.x,uCss.y);vec2 g=vec2(0.);',
      '#ifdef ANALYTIC',
      ' for(int i=0;i<8;i++){vec4 a=uW[i];if(a.w<=0.)continue;vec2 q=(P-a.xy)/mn;float d=length(q);float band=d-(.025+.62*a.z);if(abs(band)>.28&&d>.25)continue;',
      '  vec2 n=q/max(d,1e-4);float e=exp(-band*band*82.)*exp(-a.z*2.9)*a.w;float ring=sin(band*35.-a.z*5.)*e*.047;float core=exp(-d*d*42.)*exp(-a.z*7.)*a.w*.027;',
      '  g+=(n*(ring-core)+uWT[i]*(core*.34+e*.006))*uGain;}',
      '#else',
      ' g=texture2D(uN,vUv).xy*uGain;',
      '#endif',
      ' float sl=length(g);vec3 N=normalize(vec3(-g,1.));',
      ' vec3 L=normalize(vec3((uLight-P)/mn,.55));vec3 H=normalize(L+vec3(0.,0.,1.));',
      ' float sp=max(pow(max(dot(N,H),0.),70.)-pow(max(H.z,0.),70.),0.)*uLightOn;',
      ' float vg=1.-clamp(length((vUv-vec2(.5,.6))*vec2(uCss.x/mn,uCss.y/mn))*.62,0.,1.);',
      ' float hz=fbm(P/mn*2.2+g*5.+vec2(uMode*9.,0.));',
      ' vec3 col=mix(vec3(.018,.019,.022),vec3(.010,.010,.014),uMode)*smoothstep(.3,.95,hz)*vg;',
      ' vec3 pl=mix(vec3(.80,.82,.86),vec3(.74,.76,.84),uMode);',
      ' col+=pl*sp*.5+pl*smoothstep(.004,.05,sl)*.03*vg;',
      ' col+=uAccent*smoothstep(.05,.14,sl)*clamp(uEnergy,0.,1.)*.07;',
      ' if(uPrism>.001){col+=prism(P.x/uCss.x*.6+P.y/uCss.y*.4+uTime*.08)*smoothstep(.01,.12,sl)*uPrism*.55;}',
      ' if(uGasOn>.5){float gs=texture2D(uGasTex,vUv).r;float lum=dot(col,vec3(.333));gs*=1.-smoothstep(.25,.7,lum)*.55;vec3 gasC=vec3(.82,.85,.89);',
      '  if(uPrism>.001){vec3 pc=prism(vUv.x*.55+(1.-vUv.y)*.35+uTime*.05+gs*.25);gasC=mix(gasC,pc*1.15,uPrism);}',
      '  col+=gasC*min(gs,1.6)*(.62+.25*uPrism);}',
      ' for(int i=0;i<12;i++){if(i>=uRN)break;vec4 R=uR[i];vec4 Q=uRP[i];vec4 M=uRM[i];vec2 c=R.xy+R.zw*.5;vec2 hb=R.zw*.5;float sd=rbox(P-c,hb,Q.x);if(sd>3.)continue;',
      '  float ins=1.-smoothstep(-.75,.75,sd);vec2 e=vec2(1.,0.);vec2 eg=normalize(vec2(rbox(P-c+e.xy,hb,Q.x)-rbox(P-c-e.xy,hb,Q.x),rbox(P-c+e.yx,hb,Q.x)-rbox(P-c-e.yx,hb,Q.x))+1e-5);',
      '  float bev=smoothstep(-14.,0.,sd);vec3 Ng=normalize(vec3(-g*M.w+eg*bev*.55,1.));',
      '  float gs=max(pow(max(dot(Ng,H),0.),48.)-pow(max(H.z,0.),48.)*(1.-bev),0.)*uLightOn;',
      '  vec3 rf=env(reflect(vec3(0.,0.,-1.),Ng),vec4(.1,1.,0.,.2));',
      '  float top=smoothstep(-.5,.5,(P.y-c.y)/max(R.w,1.));',
      '  vec3 gc=col*(1.-M.x*6.)+vec3(M.x)+rf*.018*M.y+pl*gs*.65*M.y+pl*top*.012+pl*Q.w*.05;',
      '  float hl=exp(-abs(sd+.6)/.8)*(M.z+sl*1.6+Q.w*.5);',
      '  if(uLook>-.5){',
      '   float ld=clamp(dot(eg,normalize(vec2(-.55,.8)))*.5+.5,0.,1.);float bevE=smoothstep(-10.,0.,sd);',
      '   if(uLook<.5){gc=vec3(.012+.03*ld*bevE)+vec3(.55,.58,.62)*gs*.35*M.y;hl=exp(-abs(sd+.6)/.8)*(.16+sl*1.4+Q.w*.4);gc+=vec3(.7)*0.;}',
      '   else if(uLook<1.5){float frost=fbm(P/mn*6.);gc=vec3(.045+.025*frost+.02*top)+vec3(.6)*gs*.25;hl=exp(-abs(sd+.6)/1.1)*(.55+sl*1.2+Q.w*.5);if(uGasOn>.5){float gg=texture2D(uGasTex,vUv+g*26./uCss).r;gc+=vec3(.86,.89,.93)*gg*.30;hl+=gg*.35;} }',
      '   else{gc=vec3(.014+.02*ld*bevE);hl=exp(-abs(sd+.6)/.9)*(.10+sl*1.6+Q.w*.4);}',
      '  }',
      '  col=mix(col,gc,ins*Q.z)+pl*hl*Q.z;}',
      ' if(uTP.x>.5){vec2 lp=(P-uTR.xy)/uTR.zw;',
      '  if(lp.x>-.06&&lp.x<1.06&&lp.y>-.12&&lp.y<1.12){',
      '   float mx=uTP.y;float tw=sin(3.14159*mx);vec2 dl=g*10./uTR.zw;',
      '   vec2 sw=vec2(fbm(lp*3.+uTime*.35)-.5,fbm(lp*3.+7.3-uTime*.35)-.5)*tw*.05;vec2 q=lp+dl+sw;',
      '   float ed=fbm(lp*vec2(3.,3.)+3.1)*.55+length((lp-.5)*vec2(1.15,.8))*.75;float k=smoothstep(ed-.11,ed+.11,mx*1.45-.12);',
      '   vec4 A=texture2D(uT0,q),B=texture2D(uT1,q);float cov=mix(A.r,B.r,k);',
      '   if(cov<=.002&&uGlow>.001){float haloO=mix(A.a,B.a,k);col+=vec3(.90,.93,.97)*haloO*uGlow*.85;}',
      '   if(cov>.002){',
      '    vec2 tx=vec2(uTS.x,0.),ty=vec2(0.,uTS.y);',
      '    float hx=mix(th(texture2D(uT0,q+tx))-th(texture2D(uT0,q-tx)),th(texture2D(uT1,q+tx))-th(texture2D(uT1,q-tx)),k);',
      '    float hy=mix(th(texture2D(uT0,q+ty))-th(texture2D(uT0,q-ty)),th(texture2D(uT1,q+ty))-th(texture2D(uT1,q-ty)),k);',
      '    vec4 m=mix(uMatA,uMatB,k);vec3 Nt=normalize(vec3(-vec2(hx,hy)*3.2-g*1.3,1.));',
      '    vec3 mc=env(reflect(vec3(0.,0.,-1.),Nt),m);float yy=lp.y+Nt.y*.35;float cw=clamp(m.y-.55,0.,1.);mc*=mix(.6,1.2,smoothstep(.1,.95,yy));mc+=vec3(.9,.92,.95)*exp(-pow((yy-.47)*11.,2.))*cw*.8;mc-=vec3(.22)*exp(-pow((yy-.39)*15.,2.))*cw;mc=max(mc,vec3(.03));float ts=pow(max(dot(Nt,H),0.),m.z);mc+=pl*ts*.55*uLightOn;',
      '    float cr=mix(texture2D(uT0,q+dl*.7).r,texture2D(uT1,q+dl*.7).r,k),cb=mix(texture2D(uT0,q-dl*.7).r,texture2D(uT1,q-dl*.7).r,k);',
      '    mc+=uAccent*abs(cr-cb)*clamp(uEnergy*1.4,0.,1.)*.9*uTP.z;',
      '    if(uLook>-.5){mc=lookText(uLook,mc,m,Nt,H,lp,q,hx,hy,cov,texture2D(uT0,q).b*(1.-k)+texture2D(uT1,q).b*k,uT0,uT1,k,tx,uAccent,uEnergy,uTime,uLightOn);}',
      '    if(uGlow>.001){mc=mix(mc,vec3(1.),uGlow*.75)+vec3(.06)*uGlow;}',
      '    col=mix(col,mc,cov);}}}',
      ' if(uVP.x>.5){vec2 c=uVR.xy+uVR.zw*.5;float sd=rbox(P-c,uVR.zw*.5,uVP.w);',
      '  if(sd<3.){float ins=1.-smoothstep(-.75,.75,sd);vec2 lp=(P-uVR.xy)/uVR.zw;float ra=uVR.z/uVR.w;float va=uTP.w;',
      '   vec2 sc=ra>va?vec2(1.,va/ra):vec2(ra/va,1.);vec2 dl=g*(16.+uVP.y*26.)/uVR.zw;vec2 uv=(lp-.5)*sc+.5+dl;uv.y=1.-uv.y;',
      '   vec2 so=g*(.0035+uVP.y*.004)+vec2(uVP.y*.003,0.);',
      '   vec3 vc=vec3(texture2D(uV,uv+so).r,texture2D(uV,uv).g,texture2D(uV,uv-so).b);',
      '   vc+=pl*sp*.55+pl*smoothstep(.01,.08,sl)*.05;col=mix(col,vc,ins);col+=pl*exp(-abs(sd+.6)/.8)*(.22+sl);}}',
      ' col+=(hash(P+fract(uTime))-.5)/255.;',
      ' gl_FragColor=vec4(col,1.);}'
    ].join('\n');
  }

  function prefersReduced() { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function now() { return global.performance ? performance.now() : Date.now(); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  function supported() {
    try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  }

  /* ---------- Engine ---------- */
  /* v1.1 interaction event bus: sound, haptics or analytics adapters subscribe to the same energy events that drive the visuals. */
  var subs = [];
  function subscribe(fn) { if (typeof fn !== 'function') return function () {}; subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; }
  function emit(type, ev) { if (!subs.length) return; ev = ev || {}; ev.type = type; for (var i = 0; i < subs.length; i++) { try { subs[i](ev); } catch (e) {} } }
  function regionAt(cx, cy, target) {
    var el = target && target.closest ? target : null;
    if (!el && cx != null && document.elementFromPoint) { try { el = document.elementFromPoint(cx, cy); } catch (e) {} }
    var r = el && el.closest ? el.closest('[data-rv-gate],[data-rv-tile],.it,.gate,[data-rv-text],.svc-page .card') : null;
    if (!r) return { region: document.body.getAttribute('data-gate') || 'home', el: null };
    var g = r.getAttribute('data-gate');
    if (g) return { region: g, el: r };
    var sec = r.closest('section[id],section');
    return { region: (sec && sec.id) || document.body.getAttribute('data-gate') || 'home', el: r };
  }

  function create(opts) {
    opts = opts || {};
    var canvas = opts.canvas;
    var doc = document, root = doc.documentElement;
    var reduce = opts.reducedMotion != null ? !!opts.reducedMotion : prefersReduced();
    var coarse = !!(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
    var accent = ACCENTS[opts.accent] || ACCENTS.cyan;
    var mode = opts.atmosphere === 'void' ? 1 : 0;
    var look = (opts.look === 0 || opts.look === 1 || opts.look === 2) ? opts.look : -1;
    var gl = null, isGL2 = false, tier = coarse ? 1 : 0, backend = 'static';
    var progs = {}, quad = null, simA = null, simB = null, nrm = null, simW = 0, simH = 0, simScale = 0.38, analytic = false;
    var cssW = 1, cssH = 1, scale = 1, raf = 0, lost = false, destroyed = false;
    var splats = [], waves = [], lastInput = -1e9, light = [0, 0], lightOn = 0, energy = 0, lastT = 0, t0 = now();
    var surfaces = [], text = null, video = null, portal = null, frames = 0, dts = [], slow = 0, fast = 0, renderReq = false;
    var gasT = null, gasW = 0, gasH = 0;
    var gas = [], glowT = -1e9, glow = 0, GAS_MAX = 4, GAS_LIFE = 15000;
    var listeners = [];

    function on(t, ev, fn, o) { t.addEventListener(ev, fn, o); listeners.push([t, ev, fn, o]); }

    /* --- GL setup --- */
    function compile(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { var m = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(m); } return s; }
    function program(fs, names) {
      var v = compile(gl.VERTEX_SHADER, VS), f = compile(gl.FRAGMENT_SHADER, fs), p = gl.createProgram();
      gl.attachShader(p, v); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p); gl.deleteShader(v); gl.deleteShader(f);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      var u = {}; names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
      return { p: p, u: u };
    }
    var halfType = 0, internalF = 0;
    function makeTarget(w, h) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalF, w, h, 0, gl.RGBA, halfType, null);
      var fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { gl.deleteFramebuffer(fb); gl.deleteTexture(t); return null; }
      return { t: t, fb: fb, w: w, h: h };
    }
    function makeGasTarget(w, h) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      var fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { gl.deleteFramebuffer(fb); gl.deleteTexture(t); return null; }
      return { t: t, fb: fb, w: w, h: h };
    }
    function freeTarget(x) { if (x && gl) { gl.deleteFramebuffer(x.fb); gl.deleteTexture(x.t); } }
    function simSupport() {
      if (isGL2) { if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false; halfType = gl.HALF_FLOAT; internalF = gl.RGBA16F; return true; }
      var hf = gl.getExtension('OES_texture_half_float'), lin = gl.getExtension('OES_texture_half_float_linear');
      if (!hf || !lin) return false; gl.getExtension('EXT_color_buffer_half_float'); halfType = hf.HALF_FLOAT_OES; internalF = gl.RGBA; return true;
    }
    var GAS_FN = [
      /* v1.3 plasma gas (ROOT 11:48 ET): GPU procedural smoke. Each burst emits a cloud that expands from its origin and is advected by curl noise; drawn behind surfaces and the wordmark. */
      'vec2 curl(vec2 p){float e=.18;float c=fbm2(p);float nx=fbm2(p+vec2(e,0.)),ny=fbm2(p+vec2(0.,e));return vec2(ny-c,-(nx-c))/e;}',
      'float gasAt(vec2 P,float mn,float t){float acc=0.;for(int i=0;i<4;i++){if(i>=uGasN)break;vec4 G=uGas[i];float age=G.z;if(age<0.||age>15.)continue;',
      ' vec2 o=(P-G.xy)/mn;float fi=float(i);',
      ' float grow=.22+age*.30;float rise=age*.03;',
      ' vec2 q=o-vec2(0.,rise);',
      ' vec2 w=curl(q*1.6+vec2(fi*3.1,age*.06)+vec2(t*.015,-t*.02));q-=w*(.06+age*.035);',
      ' float d=length(q*vec2(1.,1.15));',
      ' float env=exp(-d*d/(grow*grow))*(.55+.45*exp(-d*d/(grow*grow*4.)));',
      ' vec2 nq=q*(2.4-min(age,12.)*.06)+vec2(fi*7.3,-age*.05);',
      ' float n=fbm2(nq+w*.35);float n2=uGasQ>.5?fbm2(nq*2.3-w*.5+3.7):n;',
      ' float dens=smoothstep(.22,.72,n*.65+n2*.35);',
      ' float life=smoothstep(0.,.45,age)*(1.-smoothstep(7.,14.5,age));',
      ' acc+=env*(.25+.75*dens)*life*G.w;}return acc;}'
    ];
    function gasFS() {
      return [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
      'varying vec2 vUv;',
      'uniform vec2 uCss;uniform float uTime;uniform vec4 uGas[4];uniform int uGasN;uniform float uGasQ;',
      'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}',
      'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}',
      'float fbm2(vec2 p){return .667*vn(p)+.333*vn(p*2.03+vec2(17.1,9.2));}',
      ].concat(GAS_FN, [
      'void main(){float mn=min(uCss.x,uCss.y);gl_FragColor=vec4(gasAt(vUv*uCss,mn,uTime),0.,0.,1.);}',
      ]).join('\n');
    }
    var CU = ['uN','uCss','uGain','uLight','uLightOn','uAccent','uEnergy','uTime','uMode','uR','uRP','uRM','uRN','uT0','uT1','uTR','uTP','uTS','uMatA','uMatB','uV','uVR','uVP','uW','uWT','uLook','uGasTex','uGasOn','uGlow','uPrism'];
    function initGL() {
      if (!canvas) return false;
      var attrs = { alpha: false, depth: false, stencil: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'default' };
      gl = canvas.getContext('webgl2', attrs); isGL2 = !!gl;
      if (!gl) gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
      if (!gl) return false;
      try {
        quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        analytic = !simSupport() || opts.forceAnalytic;
        if (!analytic) {
          try { progs.sim = program(SIM_FS, ['uS','uPx','uCss','uSeg','uSp','uN','uDamp','uK']); progs.nrm = program(NRM_FS, ['uS','uPx']); }
          catch (e) { analytic = true; }
        }
        progs.comp = program(compositeFS(analytic), CU);
        try { progs.gas = program(gasFS(), ['uCss','uTime','uGas','uGasN','uGasQ']); } catch (e) { progs.gas = null; }
        backend = (isGL2 ? 'webgl2' : 'webgl1') + (analytic ? '+analytic' : '+heightfield');
        blank = texFrom(null);
        return true;
      } catch (e) { gl = null; backend = 'static'; return false; }
    }
    var blank = null;
    function texFrom(src, flip) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (src) { if (flip) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (flip) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      return t;
    }

    /* --- sizing / adaptive quality --- */
    var SIM_SCALE = [0.5, 0.38, 0.28], RENDER_SCALE = [2, 1.5, 1.0], PX_CAP = [2400000, 1500000, 800000];
    function resize(force) {
      var r = canvas.getBoundingClientRect(); var w = Math.max(1, r.width), h = Math.max(1, r.height);
      var dpr = global.devicePixelRatio || 1;
      var s = Math.min(dpr, RENDER_SCALE[tier], Math.sqrt(PX_CAP[tier] / (w * h)));
      var W = Math.round(w * s), Hh = Math.round(h * s);
      var changed = force || Math.abs(w - cssW) > 1 || Math.abs(h - cssH) > 1;
      cssW = w; cssH = h; scale = s;
      if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh; }
      if (!analytic && gl && (changed || !simA)) {
        simScale = SIM_SCALE[tier]; var sw = Math.round(w * simScale), sh = Math.round(h * simScale);
        var cap = 300000; if (sw * sh > cap) { var k = Math.sqrt(cap / (sw * sh)); sw = Math.round(sw * k); sh = Math.round(sh * k); simScale *= k; }
        if (sw !== simW || sh !== simH || !simA) {
          freeTarget(simA); freeTarget(simB); freeTarget(nrm);
          simA = makeTarget(sw, sh); simB = makeTarget(sw, sh); nrm = makeTarget(sw, sh); simW = sw; simH = sh;
          if (!simA || !simB || !nrm) { freeTarget(simA); freeTarget(simB); freeTarget(nrm); simA = simB = nrm = null; analytic = true; progs.comp = program(compositeFS(true), CU); backend = backend.replace('heightfield', 'analytic'); }
        }
      }
      request();
    }
    function adapt(dt) {
      if (dt > 24) { slow++; fast = 0; } else if (dt < 15) { fast++; slow = Math.max(0, slow - 1); } else slow = Math.max(0, slow - 1);
      if (slow >= 10 && tier < 2) { tier++; slow = fast = 0; resize(true); }
      else if (fast >= 180 && tier > (coarse ? 1 : 0)) { tier--; fast = slow = 0; resize(true); }
    }

    /* --- input -> energy events (shared interaction field) --- */
    var dragging = {};
    function toLocal(cx, cy) { return [cx, cssH - cy]; } /* canvas is fixed at 0,0 */
    function splat(x0, y0, x1, y1, radius, strength) {
      var k = reduce ? 0.35 : 1;
      splats.push([x0 / cssW, y0 / cssH, x1 / cssW, y1 / cssH, radius, strength * k]);
      if (splats.length > MAX_SPLAT) splats.shift();
      if (analytic) { waves.push({ x: x1, y: y1, t: now(), a: clamp(strength * 1.1, 0.2, 1) * k, vx: (x1 - x0) / cssW * 8, vy: (y1 - y0) / cssH * 8 }); if (waves.length > MAX_WAVE) waves.shift(); }
      energy = Math.min(1.6, energy + strength * 0.5);
      lastInput = now();
      notifySurfaces(x1, y1, strength);
      emit('energy', { x: x1, y: cssH - y1, strength: strength, energy: energy });
      request();
    }
    function pulse(cx, cy, strength, kind) { var p = toLocal(cx, cy); light = p; lightOn = 1; splat(p[0], p[1], p[0], p[1], 28, strength == null ? 0.9 : strength); var rg = regionAt(cx, cy); emit('pulse', { x: cx, y: cy, strength: strength == null ? 0.9 : strength, kind: kind || 'pulse', region: rg.region }); }
    function down(id, cx, cy, target) { var p = toLocal(cx, cy); dragging[id] = { x: p[0], y: p[1], t: now(), sx: p[0], sy: p[1], travel: 0, touch: id.charAt(0) === 't' }; light = p; lightOn = 1; splat(p[0], p[1], p[0], p[1], 26, 0.85); var rg = regionAt(cx, cy, target); emit('down', { x: cx, y: cy, id: id, region: rg.region, el: rg.el }); }
    function move(id, cx, cy, hover) {
      var p = toLocal(cx, cy), d = dragging[id], t = now();
      light = p; lightOn = 1;
      if (!d) { if (hover) { dragging[id] = { x: p[0], y: p[1], t: t, hover: true }; } request(); return; }
      var dx = p[0] - d.x, dy = p[1] - d.y, dist = Math.sqrt(dx * dx + dy * dy), dt = Math.max(8, t - d.t);
      if (dist < 2.5) return;
      var v = dist / dt; /* px per ms */
      var s = d.hover ? clamp(v * 0.05, 0, 0.09) : clamp(0.16 + v * 0.18, 0.16, 0.6);
      splat(d.x, d.y, p[0], p[1], d.hover ? 30 : 20, s);
      if (!d.hover) { d.travel += dist; if (d.travel > 10) emit('drag', { x: cx, y: cy, dx: dx, dy: dy, speed: v, id: id }); }
      else emit('hover', { x: cx, y: cy, speed: v });
      d.x = p[0]; d.y = p[1]; d.t = t;
    }
    function up(id) { var d = dragging[id]; delete dragging[id]; releaseSurfaces(); if (d && !d.hover) emit('up', { id: id, travel: d.travel || 0, tap: (d.travel || 0) <= 10 }); }
    function bindInput() {
      on(global, 'pointerdown', function (e) { if (e.pointerType === 'touch') return; if (e.button !== 0) return; down('m', e.clientX, e.clientY, e.target); }, { passive: true });
      on(global, 'pointermove', function (e) { if (e.pointerType === 'touch') return; move('m', e.clientX, e.clientY, !(e.buttons & 1)); if (!(e.buttons & 1) && dragging.m && !dragging.m.hover) { up('m'); } }, { passive: true });
      on(global, 'pointerup', function (e) { if (e.pointerType === 'touch') return; up('m'); dragging.m = { x: toLocal(e.clientX, e.clientY)[0], y: toLocal(e.clientX, e.clientY)[1], t: now(), hover: true }; }, { passive: true });
      on(global, 'pointerleave', function () { delete dragging.m; lightOn = 0; request(); }, { passive: true });
      on(doc, 'mouseleave', function () { delete dragging.m; lightOn = 0; request(); }, { passive: true });
      on(global, 'touchstart', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; down('t' + t.identifier, t.clientX, t.clientY, e.target); } }, { passive: true });
      on(global, 'touchmove', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; move('t' + t.identifier, t.clientX, t.clientY, false); } }, { passive: true });
      var end = function (e) { for (var i = 0; i < e.changedTouches.length; i++) up('t' + e.changedTouches[i].identifier); };
      on(global, 'touchend', end, { passive: true }); on(global, 'touchcancel', end, { passive: true });
      var lastSY = global.scrollY || 0, lastST = 0;
      on(global, 'scroll', function () { request(); var y = global.scrollY || 0, t = now(); if (t - lastST > 40) { var sv = Math.abs(y - lastSY) / Math.max(16, t - lastST); emit('scroll', { y: y, dy: y - lastSY, speed: sv }); if (!reduce) { var sx = cssW * (0.2 + 0.6 * ((Math.sin(y * 0.013) + 1) / 2)), sy = (y - lastSY) > 0 ? cssH * 0.78 : cssH * 0.22; splat(sx, sy, sx, sy - (y - lastSY) * 0.3, 46, Math.min(0.22, 0.05 + sv * 0.08)); } lastSY = y; lastST = t; } }, { passive: true });
      on(global, 'resize', function () { resize(false); }, { passive: true });
      on(doc, 'visibilitychange', function () { if (doc.hidden) stop(); else { resize(false); request(); } });
      if (global.ResizeObserver) { var ro = new ResizeObserver(function () { resize(false); }); ro.observe(canvas); listeners.push([ro, 'ro']); }
      canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; stop(); root.classList.add('rv-static'); root.classList.remove('rv-live'); }, false);
      canvas.addEventListener('webglcontextrestored', function () { lost = false; simA = simB = nrm = null; gasT = null; simW = simH = 0; progs = {}; if (initGL()) { if (text) text._upload(true); if (video) video._tex = null; root.classList.remove('rv-static'); root.classList.add('rv-live'); resize(true); } }, false);
    }

    /* --- DOM surfaces (glass gateways, tiles): spring physics driven by the same energy events --- */
    function surface(el, o) {
      o = o || {};
      var s = { el: el, mat: MATERIALS[o.material] || MATERIALS.glass, radius: o.radius != null ? o.radius : 14, alpha: 1, glow: 0, gv: 0, press: 0, pv: 0, target: 0, rect: null, touching: false, override: null, pending: [] };
      var hit = function (e) { var r = el.getBoundingClientRect(); var p = e.touches ? e.touches[0] : e; if (!p) return; s.touching = true; s.target = 1; s.lx = (p.clientX - r.left) / r.width; s.ly = (p.clientY - r.top) / r.height; el.style.setProperty('--rv-x', (s.lx * 100).toFixed(1) + '%'); el.style.setProperty('--rv-y', (s.ly * 100).toFixed(1) + '%'); request(); };
      var mv = function (e) { if (!s.touching && e.type !== 'pointermove') return; var r = el.getBoundingClientRect(); var p = e.touches ? e.touches[0] : e; if (!p) return; el.style.setProperty('--rv-x', ((p.clientX - r.left) / r.width * 100).toFixed(1) + '%'); el.style.setProperty('--rv-y', ((p.clientY - r.top) / r.height * 100).toFixed(1) + '%'); if (e.type === 'pointermove' && e.pointerType !== 'touch') { s.glow = Math.max(s.glow, 0.25); request(); } };
      el.addEventListener('touchstart', hit, { passive: true }); el.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch') hit(e); }, { passive: true });
      el.addEventListener('touchmove', mv, { passive: true }); el.addEventListener('pointermove', mv, { passive: true });
      el.addEventListener('pointerleave', function () { s.touching = false; s.target = 0; request(); }, { passive: true });
      s.remove = function () { var i = surfaces.indexOf(s); if (i >= 0) surfaces.splice(i, 1); };
      surfaces.push(s); request();
      return s;
    }
    function notifySurfaces(x, y, strength) {
      var speed = 0.62 * Math.min(cssW, cssH) / 1000 * (analytic ? 1 : 0.55); /* px per ms, matches visual ring speed */
      var t = now();
      for (var i = 0; i < surfaces.length; i++) {
        var s = surfaces[i], r = s.rect; if (!r) continue;
        var dx = Math.max(r[0] - x, 0, x - (r[0] + r[2])), dy = Math.max(r[1] - y, 0, y - (r[1] + r[3]));
        var d = Math.sqrt(dx * dx + dy * dy); if (d > 320) continue;
        s.pending.push({ at: t + d / Math.max(speed, 0.05), a: strength * (1 - d / 320) });
      }
    }
    function releaseSurfaces() { for (var i = 0; i < surfaces.length; i++) { if (surfaces[i].touching) { surfaces[i].touching = false; surfaces[i].target = 0; } } request(); }
    function stepSprings(dt) {
      var active = false, t = now();
      for (var i = 0; i < surfaces.length; i++) {
        var s = surfaces[i];
        for (var j = s.pending.length - 1; j >= 0; j--) if (s.pending[j].at <= t) { s.gv += s.pending[j].a * 6; s.pending.splice(j, 1); }
        /* press: underdamped spring (elastic). glow: critically damped decay */
        var k = 260, c = 15, kg = 70, cg = 15, steps = Math.min(12, Math.max(1, Math.round(Math.min(dt, 200) / 16))), hh = Math.min(dt, 200) / 1000 / steps;
        for (var st2 = 0; st2 < steps; st2++) {
          var f = -k * (s.press - s.target) - c * s.pv; s.pv += f * hh; s.press += s.pv * hh;
          var fg = -kg * s.glow - cg * s.gv; s.gv += fg * hh; s.glow = Math.max(0, s.glow + s.gv * hh); if (s.glow === 0 && s.gv < 0) s.gv = 0;
        }
        if (Math.abs(s.press - s.target) > 0.001 || Math.abs(s.pv) > 0.001 || s.glow > 0.002 || Math.abs(s.gv) > 0.002 || s.pending.length) active = true;
        var st = s.el.style;
        st.setProperty('--rv-p', (reduce ? 0 : s.press).toFixed(4));
        st.setProperty('--rv-e', Math.min(1, s.glow + s.press * 0.6).toFixed(3));
      }
      return active;
    }

    /* --- living typography --- */
    function makeTextTexture(o) {
      var r = o.el.getBoundingClientRect(); var dpr = Math.min(global.devicePixelRatio || 1, 2);
      var w = Math.max(64, Math.min(2048, Math.round(r.width * dpr * 1.12))), h = Math.max(32, Math.min(1024, Math.round(r.height * dpr * 1.24)));
      var c = doc.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d');
      var comp = o.comp;
      var size = h * 0.62, fam = '"' + comp.family + '"', fnt = function (sz) { return (comp.style || 'normal') + ' ' + (comp.weight || 700) + ' ' + Math.round(sz) + 'px ' + fam + ', sans-serif'; };
      x.font = fnt(size); var mw = x.measureText(o.content).width; if (mw > w * 0.86) { size *= (w * 0.86) / mw; }
      function layer(blur) {
        var cc = doc.createElement('canvas'); cc.width = w; cc.height = h; var g = cc.getContext('2d');
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.font = fnt(size); g.textAlign = 'center'; g.textBaseline = 'middle';
        if ('letterSpacing' in g && comp.tracking) g.letterSpacing = Math.round(size * comp.tracking) + 'px';
        if (blur) { g.shadowColor = '#fff'; g.shadowBlur = blur; g.shadowOffsetX = w * 2; g.fillStyle = '#fff'; g.fillText(o.content, w / 2 - w * 2, h / 2 + size * 0.04); g.fillText(o.content, w / 2 - w * 2, h / 2 + size * 0.04); }
        else { g.fillStyle = '#fff'; g.fillText(o.content, w / 2, h / 2 + size * 0.04); }
        return g.getImageData(0, 0, w, h).data;
      }
      var a = layer(0), b = layer(Math.max(2, size * 0.035)), d = layer(Math.max(4, size * 0.09));
      var out = x.createImageData(w, h), od = out.data;
      for (var i = 0; i < od.length; i += 4) { od[i] = a[i]; od[i + 1] = Math.min(255, b[i] * (a[i] / 255) + a[i] * 0.15); od[i + 2] = Math.min(255, d[i] * (a[i] / 255)); od[i + 3] = d[i]; /* v1.3: alpha = unmasked wide blur, used only for the burst glow halo */ }
      x.putImageData(out, 0, 0);
      return { canvas: c, w: w, h: h, padX: (w / dpr - r.width) / 2, padY: (h / dpr - r.height) / 2, cssW: w / dpr, cssH: h / dpr };
    }
    function textHandle(el, o) {
      var comps = o.compositions, idx = (o.index || 0) % comps.length;
      var T = { el: el, content: o.content || el.textContent.trim(), A: null, B: null, mix: 0, anim: null, ready: false, idx: idx, info: null };
      function load(i) { var c = comps[i]; return doc.fonts && doc.fonts.load ? doc.fonts.load((c.style || 'normal') + ' ' + (c.weight || 700) + ' 64px "' + c.family + '"', T.content).catch(function () {}) : Promise.resolve(); }
      function build(i) { var tex = makeTextTexture({ el: el, content: T.content, comp: comps[i] }); return { tex: tex, glt: gl ? texFrom(tex.canvas, true) : null, mat: METALS[comps[i].material] || METALS['liquid-chrome'], i: i }; }
      T._upload = function (rebuild) { if (!gl) return; if (T.A) T.A.glt = texFrom(T.A.tex.canvas, true); if (T.B) T.B.glt = texFrom(T.B.tex.canvas, true); request(); };
      T.refresh = function () { if (!gl || !T.ready) return; var a = build(T.A.i); if (T.A.glt) gl.deleteTexture(T.A.glt); T.A = a; if (T.B) { if (T.B.glt) gl.deleteTexture(T.B.glt); T.B = null; } T.mix = 0; request(); };
      T.transform = function () {
        if (!gl || !T.ready || T.anim) return Promise.resolve(false);
        var next = (T.A.i + 1) % comps.length;
        return load(next).then(function () {
          if (T.B && T.B.glt) gl.deleteTexture(T.B.glt);
          T.B = build(next); T.mix = 0; el.style.fontFamily = '"' + comps[next].family + '", sans-serif';
          if (reduce) { swap(); return true; }
          T.anim = { t: now(), dur: 1500 }; request(); return true;
        });
      };
      function swap() { if (T.A && T.A.glt) gl.deleteTexture(T.A.glt); T.A = T.B; T.B = null; T.mix = 0; T.anim = null; T.idx = T.A.i; if (o.onChange) o.onChange(comps[T.A.i]); request(); }
      T._step = function () { if (!T.anim) return false; var p = (now() - T.anim.t) / T.anim.dur; if (p >= 1) { swap(); return false; } T.mix = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; return true; };
      T._swap = swap;
      load(idx).then(function () {
        if (destroyed) return;
        el.style.fontFamily = '"' + comps[idx].family + '", sans-serif';
        if (!gl) return;
        T.A = build(idx); T.ready = true; root.classList.add('rv-text-live'); request();
        if (o.onReady) o.onReady(comps[idx]);
      });
      T._glow = function () { return glow; }; T._prism = function () { return prismAt(now()); }; T.texture = function () { return T.A ? T.A.tex.canvas : null; }; T._glowT = function () { return glowT; };
      text = T; return T;
    }

    /* --- reactive video (NULL) --- */
    function videoHandle(vel, frame, o) {
      o = o || {};
      var V = { el: vel, frame: frame, _tex: null, audio: 0, analyser: null, buf: null, ctx: null, lastTime: -1, on: false, prevA: 0 };
      V._emitA = 0;
      V.enableAudio = function () {
        try {
          var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return;
          if (!V.ctx) { V.ctx = new AC(); var src = V.ctx.createMediaElementSource(vel); V.analyser = V.ctx.createAnalyser(); V.analyser.fftSize = 256; V.analyser.smoothingTimeConstant = 0.72; src.connect(V.analyser); V.analyser.connect(V.ctx.destination); V.buf = new Uint8Array(V.analyser.frequencyBinCount); }
          if (V.ctx.state === 'suspended') V.ctx.resume();
        } catch (e) { V.analyser = null; }
      };
      V._step = function () {
        if (!gl || !V.on) return false;
        var playing = !vel.paused && !vel.ended && vel.readyState >= 2;
        if (vel.readyState >= 2 && (vel.currentTime !== V.lastTime || !V._tex)) {
          if (!V._tex) V._tex = texFrom(null);
          gl.bindTexture(gl.TEXTURE_2D, V._tex);
          try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vel); V.aspect = (vel.videoWidth || 16) / (vel.videoHeight || 9); root.classList.add('rv-video-live'); } catch (e) { V.on = false; root.classList.remove('rv-video-live'); }
          V.lastTime = vel.currentTime;
        }
        var a = 0;
        if (V.analyser && !vel.muted && playing && !reduce) {
          V.analyser.getByteFrequencyData(V.buf); var s = 0; for (var i = 1; i < 12; i++) s += V.buf[i]; a = s / (11 * 255);
          var r = V.rect; if (r && a - V.prevA > 0.07 && a > 0.35) { var cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2; splats.push([cx / cssW, cy / cssH, cx / cssW, cy / cssH, Math.min(r[2], r[3]) * 0.22, a * 0.7]); lastInput = now(); }
        }
        V.prevA = a; V.audio += (a - V.audio) * 0.3;
        if (subs.length) { var act = !vel.muted && playing && vel.volume > 0; if (act !== V._emitA) { V._emitA = act; emit('videoaudio', { active: act, el: vel }); } }
        return playing;
      };
      V.start = function () { V.on = true; request(); };
      vel.addEventListener('volumechange', function () { request(); }, { passive: true });
      vel.addEventListener('pause', function () { if (V._emitA) { V._emitA = false; emit('videoaudio', { active: false, el: vel }); } });
      vel.addEventListener('ended', function () { if (V._emitA) { V._emitA = false; emit('videoaudio', { active: false, el: vel }); } });
      video = V; return V;
    }

    /* --- open / close (portal) --- */
    function open(el, href, o) {
      o = o || {};
      var r = el.getBoundingClientRect();
      try { sessionStorage.setItem('reaniv:portal', JSON.stringify({ id: o.id || '', t: Date.now(), r: [r.left, r.top, r.width, r.height] })); } catch (e) {}
      if (reduce || !gl) { emit('open', { id: o.id || '', el: el, material: o.material || 'glass' }); global.location.href = href; return; }
      pulse(r.left + r.width / 2, r.top + r.height / 2, 1, 'open');
      emit('open', { id: o.id || '', el: el, material: o.material || 'glass' });
      portal = { from: [r.left, r.top, r.width, r.height], to: [0, 0, cssW, cssH], t: now(), dur: 420, mat: MATERIALS[o.material] || MATERIALS.glass, r0: 14, r1: 0 };
      root.classList.add('rv-opening'); request();
      setTimeout(function () { global.location.href = href; }, 400);
    }
    function arrive(el, o) {
      o = o || {};
      if (reduce || !gl) { root.classList.add('rv-arrived'); emit('arrive', { id: document.body.getAttribute('data-gate') || 'home', reverse: !!o.reverse }); return; }
      emit('arrive', { id: document.body.getAttribute('data-gate') || 'home', reverse: !!o.reverse });
      var r = el.getBoundingClientRect(), from = [0, 0, cssW, cssH];
      try { var st = JSON.parse(sessionStorage.getItem('reaniv:portal') || 'null'); if (st && Date.now() - st.t < 4000 && o.reverse) from = st.r; } catch (e) {}
      portal = { from: from, to: [r.left, r.top, r.width, Math.min(r.height, cssH)], t: now(), dur: 620, mat: MATERIALS[o.material] || MATERIALS.glass, r0: o.reverse ? 14 : 0, r1: o.radius || 22, fade: true, el: el };
      requestAnimationFrame(function () { root.classList.add('rv-arrived'); });
      request();
    }
    function stepPortal() {
      if (!portal) return false;
      var p = clamp((now() - portal.t) / portal.dur, 0, 1); var e = 1 - Math.pow(1 - p, 3);
      var f = portal.from, t = portal.to;
      portal.cur = [f[0] + (t[0] - f[0]) * e, f[1] + (t[1] - f[1]) * e, f[2] + (t[2] - f[2]) * e, f[3] + (t[3] - f[3]) * e];
      portal.rad = portal.r0 + (portal.r1 - portal.r0) * e; portal.alpha = portal.fade ? 1 - e : 1;
      if (p >= 1) { if (portal.fade) { portal = null; return false; } return true; }
      return true;
    }

    /* --- render loop (runs only while something is alive) --- */
    function request() { renderReq = true; if (!raf && !destroyed && !lost && gl && !doc.hidden) raf = requestAnimationFrame(frame); }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; dragging = {}; }
    var segBuf = new Float32Array(MAX_SPLAT * 4), spBuf = new Float32Array(MAX_SPLAT * 2);
    var rBuf = new Float32Array(MAX_SURF * 4), rpBuf = new Float32Array(MAX_SURF * 4), rmBuf = new Float32Array(MAX_SURF * 4);
    var wBuf = new Float32Array(MAX_WAVE * 4), wtBuf = new Float32Array(MAX_WAVE * 2);
    var gasBuf = new Float32Array(16);
    function quadDraw() { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    function simulate(steps) {
      var P = progs.sim; gl.useProgram(P.p); gl.viewport(0, 0, simW, simH);
      gl.uniform2f(P.u.uPx, 1 / simW, 1 / simH); gl.uniform2f(P.u.uCss, cssW, cssH); gl.uniform1i(P.u.uS, 0);
      gl.uniform1f(P.u.uDamp, reduce ? 0.955 : 0.986); gl.uniform1f(P.u.uK, 1.55);
      for (var s = 0; s < steps; s++) {
        var n = s === 0 ? splats.length : 0;
        if (n) { segBuf.fill(0); spBuf.fill(0); for (var i = 0; i < n; i++) { var q = splats[i]; segBuf.set([q[0], q[1], q[2], q[3]], i * 4); spBuf.set([q[4], q[5]], i * 2); } gl.uniform4fv(P.u.uSeg, segBuf); gl.uniform2fv(P.u.uSp, spBuf); }
        gl.uniform1i(P.u.uN, n);
        gl.bindFramebuffer(gl.FRAMEBUFFER, simB.fb); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, simA.t); quadDraw();
        var tmp = simA; simA = simB; simB = tmp;
      }
      splats.length = 0;
      var N = progs.nrm; gl.useProgram(N.p); gl.uniform2f(N.u.uPx, 1 / simW, 1 / simH); gl.uniform1i(N.u.uS, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, nrm.fb); gl.bindTexture(gl.TEXTURE_2D, simA.t); quadDraw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function clearSim() { [simA, simB, nrm].forEach(function (x) { if (!x) return; gl.bindFramebuffer(gl.FRAMEBUFFER, x.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    var simLive = false;
    function frame(t) {
      raf = 0; if (destroyed || lost || !gl) return;
      var dt = lastT ? t - lastT : 16; lastT = t;
      var since = now() - lastInput;
      var tail = reduce ? 1400 : 4200;
      var waveAlive = since < tail || splats.length > 0;
      energy *= Math.pow(0.5, dt / 500);
      /* read layout first */
      var nS = 0;
      for (var i = 0; i < surfaces.length && nS < MAX_SURF; i++) {
        var s = surfaces[i], r = s.el.getBoundingClientRect();
        s.rect = [r.left, cssH - r.bottom, r.width, r.height];
        if (r.bottom < -20 || r.top > cssH + 20 || r.width === 0) continue;
        rBuf.set(s.rect, nS * 4); rpBuf.set([s.radius, s.mat.id, s.alpha, s.glow + s.press * 0.5], nS * 4); rmBuf.set(s.mat.params, nS * 4); nS++;
      }
      var springs = stepSprings(dt);
      var portalAlive = stepPortal();
      if (portal && portal.cur && nS < MAX_SURF) {
        var c = portal.cur; rBuf.set([c[0], cssH - c[1] - c[3], c[2], c[3]], nS * 4); rpBuf.set([portal.rad, portal.mat.id, portal.alpha, 0.3], nS * 4); rmBuf.set(portal.mat.params, nS * 4); nS++;
      }
      var textAnim = text ? text._step() : false;
      var vidAlive = video ? video._step() : false;
      if (video && video.frame) { var vr = video.frame.getBoundingClientRect(); video.rect = [vr.left, cssH - vr.bottom, vr.width, vr.height]; video.visible = vr.bottom > 0 && vr.top < cssH; if (!video.visible) vidAlive = false; }
      if (dt > 0 && (waveAlive || textAnim || vidAlive)) { dts.push(dt); if (dts.length > 240) dts.shift(); adapt(dt); }
      /* simulation */
      if (!analytic) {
        if (waveAlive) { simulate(2); simLive = true; }
        else if (simLive) { clearSim(); simLive = false; }
      } else {
        var tn = now(); waves = waves.filter(function (w) { return tn - w.t < (reduce ? 760 : 1430); });
        wBuf.fill(0); wtBuf.fill(0); for (var wi = 0; wi < waves.length; wi++) { var w = waves[wi]; wBuf.set([w.x, w.y, (tn - w.t) / 1000, w.a], wi * 4); wtBuf.set([w.vx, w.vy], wi * 2); }
        splats.length = 0;
      }
      /* composite */
      var C = progs.comp, U = C.u; gl.useProgram(C.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, (!analytic && nrm) ? nrm.t : blank); gl.uniform1i(U.uN, 0);
      gl.uniform2f(U.uCss, cssW, cssH); gl.uniform1f(U.uGain, analytic ? 22 : 16 * simScale * (reduce ? 0.6 : 1));
      gl.uniform2f(U.uLight, light[0], light[1]); gl.uniform1f(U.uLightOn, lightOn); gl.uniform3fv(U.uAccent, accent);
      gl.uniform1f(U.uEnergy, energy); gl.uniform1f(U.uTime, (now() - t0) / 1000); gl.uniform1f(U.uMode, mode);
      gl.uniform1f(U.uLook, look);
      var tNow = now(); gas = gas.filter(function (g) { return tNow - g.t < GAS_LIFE; });
      gasBuf.fill(0); for (var gi = 0; gi < gas.length; gi++) { var gg = gas[gi]; gasBuf.set([gg.x, gg.y, (tNow - gg.t) / 1000, gg.s], gi * 4); }
      glow = glowAt(tNow);
      var gasOn = 0;
      if (!reduce && gas.length && progs.gas) {
        var gs_ = tier >= 2 ? 0.22 : (coarse ? 0.3 : 0.4), gw = Math.max(8, Math.round(cssW * gs_)), gh = Math.max(8, Math.round(cssH * gs_));
        if (!gasT || gw !== gasW || gh !== gasH) { freeTarget(gasT); gasT = makeGasTarget(gw, gh); gasW = gw; gasH = gh; }
        if (gasT) {
          var GP = progs.gas;
          gl.bindFramebuffer(gl.FRAMEBUFFER, gasT.fb); gl.viewport(0, 0, gasW, gasH); gl.useProgram(GP.p);
          gl.uniform2f(GP.u.uCss, cssW, cssH); gl.uniform1f(GP.u.uTime, (tNow - t0) / 1000);
          gl.uniform4fv(GP.u.uGas, gasBuf); gl.uniform1i(GP.u.uGasN, gas.length); gl.uniform1f(GP.u.uGasQ, tier >= 2 ? 0 : 1);
          quadDraw(); gasOn = 1;
        }
      }
      gl.useProgram(C.p); gl.viewport(0, 0, canvas.width, canvas.height); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, gasT ? gasT.t : blank); gl.uniform1i(U.uGasTex, 4); gl.uniform1f(U.uGasOn, gasOn);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(U.uGlow, glow); gl.uniform1f(U.uPrism, prismAt(tNow));
      gl.uniform4fv(U.uR, rBuf); gl.uniform4fv(U.uRP, rpBuf); gl.uniform4fv(U.uRM, rmBuf); gl.uniform1i(U.uRN, portal && portal.cur ? nS : 0); /* rb9: DOM tiles own their borders; canvas draws no duplicate box outlines */
      gl.uniform4fv(U.uW, wBuf); gl.uniform2fv(U.uWT, wtBuf);
      var tOn = 0;
      if (text && text.ready && text.A) {
        var tr = text.el.getBoundingClientRect(), ti = text.A.tex;
        var x0 = tr.left - ti.padX, y0 = cssH - (tr.bottom + ti.padY);
        gl.uniform4f(U.uTR, x0, y0, ti.cssW, ti.cssH); gl.uniform2f(U.uTS, 1.5 / ti.w, 1.5 / ti.h);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, text.A.glt); gl.uniform1i(U.uT0, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, text.B ? text.B.glt : text.A.glt); gl.uniform1i(U.uT1, 2);
        gl.uniform4fv(U.uMatA, text.A.mat); gl.uniform4fv(U.uMatB, text.B ? text.B.mat : text.A.mat);
        tOn = 0; /* rb9: wordmark is drawn by a local canvas inside the scrolling hero (see rebirth.js) */
      } else { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blank); gl.uniform1i(U.uT0, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, blank); gl.uniform1i(U.uT1, 2); }
      var vOn = video && video.on && video._tex && video.visible ? 1 : 0;
      gl.uniform4f(U.uTP, tOn, text ? text.mix : 0, 1, video && video.aspect ? video.aspect : 16 / 9);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, vOn ? video._tex : blank); gl.uniform1i(U.uV, 3);
      if (video && video.rect) gl.uniform4f(U.uVR, video.rect[0], video.rect[1], video.rect[2], video.rect[3]);
      gl.uniform4f(U.uVP, vOn, video ? video.audio : 0, 0, 16);
      gl.activeTexture(gl.TEXTURE0);
      quadDraw(); frames++;
      renderReq = false;
      var fxAlive = (!reduce && gasAlive(now())) || glow > 0.001;
      if (waveAlive || springs || portalAlive || textAnim || (vidAlive && vOn) || fxAlive) raf = requestAnimationFrame(frame);
      else { lastT = 0; if (!lightOn) energy = 0; }
    }

    /* v1.3 burst: liquid ripple from the touch point (heightfield/analytic waves), glow envelope, plasma gas cloud. */
    function burst(cx, cy) {
      var p = toLocal(cx, cy), t = now();
      light = p; lightOn = 1;
      splat(p[0], p[1], p[0], p[1], reduce ? 26 : 34, reduce ? 0.8 : 1.6);
      if (!reduce) { splat(p[0] - 40, p[1], p[0] + 40, p[1], 22, 0.7); }
      glowT = t; prismT = t;
      if (!reduce) { gas.push({ x: p[0], y: p[1], t: t, s: 1 }); if (gas.length > GAS_MAX) gas.shift(); }
      var rg = regionAt(cx, cy);
      emit('pulse', { x: cx, y: cy, strength: 1.2, kind: 'burst', region: rg.region, el: rg.el });
      request();
      return true;
    }
    /* rb9 (ROOT 8:40 AM ET): tapping "St Sola" ignites vibrant prism colour in the plasma gas, ripple rings and wordmark halo;
       it eases back to monochrome over ~6-13 s. */
    var prismT = -1e9;
    function prismAt(t) { var e = (t - prismT) / 1000; if (e < 0 || e > 13) return 0; return e < .25 ? e / .25 : Math.pow(1 - (e - .25) / 12.75, 1.3); }
    function glowAt(t) { var e = (t - glowT) / 1000; if (e < 0 || e > 6) return 0; if (reduce) return 0.45 * (1 - e / 6); return e < .18 ? e / .18 : Math.pow(1 - (e - .18) / 5.82, 1.6); }
    function gasAlive(t) { for (var i = 0; i < gas.length; i++) if (t - gas[i].t < GAS_LIFE) return true; return false; }

    function report() {
      var d = dts.slice().sort(function (a, b) { return a - b; }); var pct = function (q) { return d.length ? +d[Math.min(d.length - 1, Math.floor(d.length * q))].toFixed(2) : null; };
      return { version: VERSION, backend: backend, tier: tier, renderScale: +scale.toFixed(3), canvas: [canvas.width, canvas.height], sim: analytic ? null : [simW, simH], surfaces: surfaces.length, frames: frames, frameP50: pct(.5), frameP95: pct(.95), framesMeasured: d.length, active: !!raf, reducedMotion: reduce };
    }
    function destroy() { destroyed = true; stop(); listeners.forEach(function (l) { if (l[1] === 'ro') l[0].disconnect(); else l[0].removeEventListener(l[1], l[2], l[3]); }); }

    var api = { on: subscribe, emit: emit, surface: surface, text: textHandle, video: videoHandle, pulse: pulse, burst: burst, open: open, arrive: arrive, request: request, report: report, destroy: destroy, get backend() { return backend; }, get reducedMotion() { return reduce; } };
    if (!initGL()) { root.classList.add('rv-static'); return Object.assign(api, { live: false }); }
    root.classList.add('rv-live'); root.classList.remove('rv-static');
    bindInput(); resize(true);
    api.live = true;
    return api;
  }

  global.REANIV_CORE = { VERSION: VERSION, on: subscribe, MATERIALS: MATERIALS, METALS: METALS, ACCENTS: ACCENTS, supported: supported, create: create };
})(window);
