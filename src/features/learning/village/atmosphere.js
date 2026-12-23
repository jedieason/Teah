import * as T from '../../../vendor/three/three.module.min.js';

// One screen-space pass. Reuse a sample ring for near-surface occlusion,
// soft focus past the plaza and bloom from the brightest windows.
export function atmosphere(renderer, camera) {
    const size = new T.Vector2();
    const mobile = matchMedia('(pointer:coarse)').matches;
    const hdr = renderer.extensions.has('EXT_color_buffer_float');
    const depth = new T.DepthTexture(1, 1);
    const target = new T.WebGLRenderTarget(1, 1, {
        type: hdr ? T.HalfFloatType : T.UnsignedByteType,
        depthTexture: depth,
        samples: mobile ? 0 : Math.min(4, renderer.capabilities.maxSamples)
    });
    const uniforms = {
        image: { value: target.texture },
        zMap: { value: depth },
        pixel: { value: new T.Vector2() },
        clip: { value: new T.Vector2(camera.near, camera.far) },
        focus: { value: 20 },
        night: { value: 0 }
    };
    const shader = new T.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        uniforms,
        defines: { TAPS: mobile ? 8 : 14 },
        vertexShader: `varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader: `
      uniform sampler2D image,zMap;
      uniform vec2 pixel,clip;
      uniform float focus,night;
      varying vec2 v;
      float distanceAt(vec2 p){
        float z=texture2D(zMap,p).r;
        return (clip.x*clip.y)/(clip.y-z*(clip.y-clip.x));
      }
      float grain(vec2 p){
        return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));
      }
      void main(){
         float d=distanceAt(v);
         vec3 base=texture2D(image,v).rgb;
         float noise=grain(gl_FragCoord.xy);
         float angle=noise*6.283185;
         vec2 ray=vec2(sin(angle),cos(angle));
         float ao=0.;
         vec3 shine=vec3(0.);
         vec3 blur=vec3(0.);
         float blurSize=smoothstep(.28,.63,abs(d-focus)/max(d,1.));
         if(focus==0.)blurSize=smoothstep(9.,32.,d);
         if(d>clip.y*.97)blurSize=0.;
         float radius=clamp(.47/d,.004,.055);
         for(int i=0;i<TAPS;i++){
            float stepSize=(float(i)+.55)/float(TAPS);
            vec2 delta=vec2(pixel.x/pixel.y,1.)*ray*stepSize;
            float h=d-distanceAt(v+delta*radius);
            float range=stepSize*.26;
            ao+=smoothstep(range*.36+.004,range+.031,h)*(1.-smoothstep(.32,1.58,h));
            vec3 c=texture2D(image,v+delta*.019).rgb;
            shine+=max(c-vec3(.84,.7,.44),vec3(0.))*(1.-stepSize);
            blur+=texture2D(image,v+delta*(.00198+.0044*blurSize)).rgb;
            ray=mat2(-.73737,.67549,-.67549,-.73737)*ray;
         }
         float inv=1./float(TAPS);
         vec3 color=mix(base,blur*inv,.41+.52*blurSize);
         color*=1.-vec3(.597,.714,.804)*min(.57,ao*inv)*(1.-smoothstep(focus+5.,focus+17.,d));
         color+=shine*inv*vec3(.77,.61,.37);
         // Preserve highlights on sunlit plaster, with cool fill in the shade.
         color*=mix(vec3(1.153,1.051,.994),vec3(1.05,1.081,1.18),night);
         color+=vec3(.014,.009,.017)*(1.-night*.72);
         vec3 rolloff=max(color-.724,vec3(0.));
         color=min(color,vec3(.724))+.276*(1.-exp(-3.63*rolloff));
         color*=1.02-.21*dot(v-.5,v-.5);
         gl_FragColor=vec4(color,1.);
         #include <colorspace_fragment>
         gl_FragColor.rgb+=(noise-.5)*.006;
      }`
    });
    const screen = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
    screen.frustumCulled = false;
    const view = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return {
        render(scene, distance, night) {
            renderer.getDrawingBufferSize(size);
            target.setSize(size.x, size.y);
            uniforms.pixel.value.set(1 / size.x, 1 / size.y);
            uniforms.focus.value = distance;
            uniforms.night.value = Number(night);
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            renderer.render(screen, view);
        },
        dispose() {
            target.dispose();
            screen.geometry.dispose();
            shader.dispose();
        }
    };
}
