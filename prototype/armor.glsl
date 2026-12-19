// The two atlases share a layout. UVs start at the top left, inset to avoid tile bleed.
uniform sampler2D armor, armorBack;
vec3 tile(sampler2D sheet,vec2 cell,vec2 uv) {
  return texture2D(sheet,.5*(cell+clamp(uv,.009,.991))).rgb;
}
// Paint groups stay upstream: 22 bodice knit, 23 carbon weave, 27 gloves,
// 28 leggings and 30 sleeve knit are cloth; every hard plate is region 29 and
// keeps the explicit vertex colour its module sets.
vec3 suitDye(int panel) {
  if(panel==30){
    // Graphite rib knit under the arm plates, shoulder to wrist.
    float knit=tile(armor,vec2(0.,1.),fract(vec2(tex.x*5.,tex.y*7.))).r;
    float rib=.5+.5*cos(tex.x*75.4);
    return vec3(.062,.065,.075)+knit*.42+.022*rib;
  }
  if(panel<22 || panel>28) return swatch.rgb;
  vec3 albedo;
  if(panel==22){
    // A graphite rib knit under the plates, with tighter side gussets.
    float flank=abs(sin(tex.x*6.283185));
    vec2 weave=vec2(tex.x*5.,tex.y*3.4);
    float yarn=tile(armor,vec2(0.,1.),fract(weave)).r;
    float rib=ruling(rest.y*.112+.035*abs(rest.x));
    albedo=vec3(.052,.055,.064)+.42*yarn+ss(.54,.86,flank)*(.024+.07*rib);
  }else if(panel==28){
    float h=rest.y;
    float axis=183.-.073*(h-200.)-.065*max(h-440.,0.)-10.*ss(750.,860.,h);
    float dx=abs(rest.x)-axis;
    float radius=mix(59.,89.,smoothstep(510.,710.,h));
    vec3 weave=tile(armor,vec2(0.,1.),fract(vec2(rest.x+.5*rest.z,h)/150.));
    vec3 leg=vec3(.036,.039,.048)+weave*.62;
    // Fine flex ribs run around the knee and hip joint.
    float rib=.5+.5*cos(h*.82+.3*sin(dx*.09));
    float joint=ss(575.,535.,h)*ss(430.,470.,h);
    leg*=.86+.36*rib*(.35+.65*joint);
    // Wrap the outer thigh, leaving a graphite strip along the inner seam.
    float side=dx/radius;
    float rear=ss(24.,-16.,rest.z);
    float edge=abs(side-.16);
    float low=566.+46.*edge+14.*rear;
    float high=851.+38.*side-28.*rear;
    float dist=min(min(h-low,high-h),dx+.65*radius);
    float split=abs(h-713.-32.*side+21.*rear);
    float track=abs(dx-.54*radius);
    float bevel=ss(0.,9.,dist)*ss(2.,8.,split);
    vec3 plate=mix(vec3(.26,.28,.32),vec3(.79,.82,.86),bevel);
    plate*=1.-.78*ss(3.5,1.,split);
    plate*=1.-.86*ss(6.,3.,track)*ss(6.,19.,dist);
    plate=mix(plate,vec3(.66,.48,.26),ss(2.,.5,abs(track-8.))*ss(9.,20.,dist));
    leg=mix(leg,plate,ss(-1.,2.,dist));
    // Dark articulated knee joint with a satin gunmetal shield and one bronze line.
    float knee=h-495.-min(55.,.013*dx*dx)+dx*.15;
    float shield=max(abs(dx)*1.15+.21*abs(knee-49.),abs(knee-49.)*1.15);
    float face=ss(4.,52.,rest.z);
    leg=mix(leg,vec3(.048,.051,.061)*(.82+.34*rib),joint*.72);
    float cap=face*ss(55.,49.,shield);
    float rim=ss(55.,49.,shield)*ss(41.,49.,shield);
    vec3 gun=vec3(.105,.112,.132)+.075*rim+.045*ss(-26.,26.,dx)+.03*ss(-30.,30.,knee);
    leg=mix(leg,gun,cap);
    float trim=face*ss(3.5,.6,abs(shield-51.5))*ss(8.,22.,knee)*ss(82.,66.,knee);
    leg=mix(leg,vec3(.43,.32,.18),trim*.7);
    // Graphite shin channel below the knee.
    float shin=ss(438.,404.,h);
    leg=mix(leg,vec3(.043,.046,.055)+vec3(.03)*rib,shin*.6);
    // Twin calf guards flank a recessed exhaust-side channel.
    float calfAxis=183.-.076*(h-200.);
    float calfX=abs(rest.x)-calfAxis;
    float slot=abs(calfX+6.);
    float cuff=min(h-222.-.35*slot,459.-h-.55*slot);
    float gap=slot-11.-rear*5.+.034*(h-350.);
    float guard=min(cuff,min(calfX+43.,mix(40.,gap,rear)));
    vec3 shell=mix(vec3(.21,.23,.27),vec3(.74,.78,.83),ss(1.,8.,guard));
    shell*=1.-.78*ss(3.,1.,abs(h-301.-.31*calfX));
    leg=mix(leg,shell,ss(-1.,2.,guard));
    albedo=leg;
  }else if(panel==27){
    // Millimetres from the wrist in the palm plane. The port sits on the
    // existing jet axis; pearl finger shells sit over graphite joints.
    float d=length(tex-vec2(0.,62.));
    float pad=ss(17.,28.,polish.y)*ss(41.,36.,d);
    float grain=noise(tex*vec2(.27,.79));
    albedo=swatch.rgb*(.82+.26*grain);
    float crease=min(abs(mark.x-1.),abs(mark.x-2.));
    float shell=ss(-.16,.09,mark.x)*ss(.07,.16,crease);
    float back=ss(.74,-.32,mark.y);
    vec3 finger=vec3(.66,.685,.735)*(.82+.28*grain);
    albedo=mix(albedo,finger,shell*(.28+.72*back));
    albedo+=vec3(.22,.15,.075)*ss(.10,.03,abs(crease-.22))*back*ss(.1,.45,mark.x);
    // Dark palm pad with a muted bronze ring around the repulsor.
    albedo=mix(albedo,vec3(.21,.22,.25),pad);
    albedo=mix(albedo,vec3(.052,.055,.064),pad*ss(33.,30.,d));
    albedo=mix(albedo,vec3(.52,.39,.23),pad*ss(2.2,.8,abs(d-25.)));
  }else if(panel==23){
    vec2 weave=vec2(rest.x+.63*rest.z,rest.y-.48*rest.z)/165.;
    albedo=vec3(.05,.053,.062)+tile(armor,vec2(0.,1.),fract(weave))*.86;
  }else return swatch.rgb;
  return albedo;
}

// Hard plates share one finish driven by their explicit vertex colour:
// bright neutral colours read as pearl enamel, warm mid-tones as bronze and
// dark colours as brushed or satin gunmetal. No branch replaces swatch.rgb.
// polish.y only selects pattern: 0 generic, 1 pearl plate, 2 brushed breast
// plate, 3 bronze, 4 abdominal lame, 5 flank lame, 6 brushed back plate.
// Panel 33 with polish.y=1 is the inset chest lens; polish.y=0 stays a plain
// emissive in its swatch colour for visors and other lamps.
vec3 finishSuit(int panel,vec3 c,vec3 N,vec3 V,float edge){
  if(panel==27){
    float d=length(tex-vec2(0.,62.));
    float litPort=ss(15.,21.,polish.y)*ss(20.,17.,d);
    c=mix(c,mix(vec3(.16,.55,.92),vec3(.86,.98,1.),ss(19.,11.,d)),litPort);
  }
  if(panel==33){
    if(polish.y>.5){
      // Inset horizontal chest light: white-cyan core with a faint arc pattern.
      vec2 q=tex*2.-1.;
      vec2 a=vec2(q.x*.86,q.y*1.35);
      float d=length(a);
      float ang=atan(a.y,a.x);
      float core=ss(.95,.35,d);
      float ring1=ss(.042,.014,abs(d-.34));
      float ring2=ss(.034,.011,abs(d-.63));
      float spokes=pow(.5+.5*sin(ang*16.),3.)*ss(.78,.52,d)*ss(.24,.36,d);
      vec3 glow=mix(vec3(.20,.60,.94),vec3(.86,.96,1.),ss(1.,.25,d));
      glow=mix(glow,vec3(.84,.96,1.),core);
      glow+=vec3(.42,.80,1.)*(.55*ring1+.42*ring2+.45*spokes)*.55;
      float border=min(tex.x,1.-tex.x)*(.5+.5*ss(.0,.5,1.-abs(q.y)));
      glow*= .70+.30*ss(.0,.10,min(border,min(tex.y,1.-tex.y)));
      return glow;
    }
    float core=ss(.0,.28,tex.y)*ss(1.,.66,tex.y);
    return swatch.rgb*(.58+.6*core)+vec3(.22,.2,.14)*core;
  }
  if(panel==28 || panel==30){
    float silk=ss(.14,.7,edge)*ss(.0,.65,dot(N,normalize(vec3(.83,.48,.29))));
    c+=vec3(.078,.102,.152)*silk*(1.-pocket);
    if(panel==30) c+=vec3(.018,.022,.032)*ss(.2,.7,edge);
    return max(c,vec3(.005));
  }
  if(panel==32){
    // Dark glass keeps its explicit tint and picks up a cool fresnel sheen.
    vec3 sw=swatch.rgb;
    float ndv=sat(dot(N,V));
    vec3 R=reflect(-V,N);
    float fres=pow(1.-ndv,3.);
    vec3 glass=sw*(.85+.2*ndv);
    glass+=vec3(.15,.27,.44)*fres*.42;
    glass+=vec3(.52,.68,.95)*ss(.7,.98,dot(R,normalize(vec3(-.5,.55,.67))))*.22;
    return max(glass,vec3(.005));
  }
  if(panel==29 || panel==31){
    float flag=panel==29?polish.y:0.;
    vec3 sw=swatch.rgb;
    float lum=luma(sw);
    float gold=ss(.055,.15,sw.r-sw.b)*ss(.2,.36,lum);
    float pearl=ss(.5,.72,lum)*(1.-gold);
    float ndv=sat(dot(N,V));
    vec3 R=reflect(-V,N);
    float key=ss(.55,.96,dot(R,normalize(vec3(-.42,.46,.78))));
    float strip=ss(.80,.985,dot(R,normalize(vec3(.78,.52,.38))));
    float cool=ss(.66,.97,dot(R,normalize(vec3(-.72,.15,.68))));
    float fres=pow(1.-ndv,3.);
    if(pearl>.002){
      vec3 enamel=c*(1.30+.18*ndv)+vec3(-.018,.018,.046);
      enamel+=vec3(.88,.93,1.)*(key*.16+strip*.14+cool*.10)*pearl;
      enamel+=vec3(.44,.62,.95)*fres*.18*pearl;
      enamel+=sw*pearl*.10*ss(.0,.8,N.y);
      c=mix(c,enamel,pearl);
    }
    if((flag>1.5 && flag<2.5) || (flag>5.5 && flag<6.5)){
      vec2 brush=vec2(rest.x+.47*rest.z,rest.y-.32*rest.z);
      float grain=noise(brush*vec2(.055,1.55))-.5;
      float cloud=noise(brush*vec2(.021,.38))-.5;
      vec3 metal=sw*(1.15+.30*(grain*.65+cloud*.65));
      metal+=sw*1.05*key+vec3(1.,.76,.42)*key*.15;
      metal+=sw*1.6*strip+vec3(.62,.78,1.)*cool*.2+vec3(.42,.62,.98)*fres*.34;
      if(flag<2.5){
        float ridge=ss(.016,.0,abs(tex.x-.5));
        metal+=sw*ridge*1.2+vec3(.10,.09,.07)*ridge*.2;
      }
      metal*=1.-.30*ss(.05,.0,tex.y);
      c=mix(c,metal,1.-pearl-gold);
    }
    if(gold>.002){
      vec3 warm=c*(1.18+.16*ndv)+vec3(.62,.46,.24)*(key*.55+strip*.62);
      warm+=vec3(.9,.74,.5)*fres*.2;
      c=mix(c,warm,gold);
    }
    if(flag<.5 && pearl<.5 && gold<.5){
      // Generic dark plate: satin sheen that preserves the explicit colour.
      c+=sw*(key*.9+strip*1.0+cool*.5)+vec3(.5,.64,.92)*fres*.12;
      c+=vec3(.95,.8,.55)*strip*.08;
    }
    if(flag>3.5 && flag<4.5){
      // Central abdominal lame: trapezoid vent at the top edge, centre seam.
      vec2 g=tex; float x=g.x*2.-1.; float ny=(g.y-.665)/.335;
      float nw=mix(.145,.25,clamp(ny,0.,1.));
      float notch=ss(0.,.06,ny)*ss(1.05,1.,ny)*ss(nw+.025,nw-.012,abs(x));
      float nw2=nw+.055;
      float ring=ss(0.,.06,ny)*ss(1.05,1.,ny)*ss(nw2+.025,nw2-.012,abs(x));
      c=mix(c,vec3(.026,.03,.038),notch*.96);
      c+=vec3(.12,.13,.155)*(ring-notch)*.9;
      float seam=ss(.028,.0,abs(x))*ss(.68,.56,g.y);
      c*=1.-.5*seam;
      c+=vec3(.085,.09,.105)*ss(.012,.0,abs(abs(x)-.034))*ss(.68,.56,g.y);
      c*=1.-.34*ss(.055,.0,g.y);
      c+=vec3(.075,.08,.09)*ss(.93,1.,g.y);
    }
    if(flag>4.5 && flag<5.5){
      // Flank lame: slanted vent slot near the inner top corner.
      vec2 g=tex; float s=g.y-(.72-.55*g.x);
      float slot=ss(.095,.055,abs(s))*ss(.07,.14,g.x)*ss(.55,.46,g.x);
      float slotOut=ss(.155,.105,abs(s))*ss(.06,.12,g.x)*ss(.57,.47,g.x);
      c=mix(c,vec3(.026,.03,.038),slot*.95);
      c+=vec3(.10,.11,.13)*max(slotOut-slot,0.)*.7;
      c*=1.-.32*ss(.07,.0,g.x);
      c*=1.-.30*ss(.05,.0,g.y);
      c+=vec3(.06,.065,.075)*ss(.94,1.,g.y);
    }
    if(flag>0.5 && flag<1.5){
      float border=min(min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
      c*=1.-.16*ss(.035,.0,border);
    }
    return max(c,vec3(.005));
  }
  return max(c,vec3(.005));
}
