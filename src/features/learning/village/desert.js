import * as T from '../../../vendor/three/three.module.min.js';
import { V, tau, random } from './geometry.js';
import { workshop } from './sandstone.js';

// Celestial bearings use world space, independent of the player's position.

export function sky(scene) {
    const uniforms = { night: { value: 0 }, day: { value: 0 }, strength: { value: 0 }, primary: { value: V() }, companion: { value: V() } };
    const shader = new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec3 ray;
        void main(){
            vec2 lens = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
            ray = vec3(position.xy / lens,-1.) * mat3(viewMatrix);
            gl_Position=vec4(position.xy,1.,1.);
        }`,
        fragmentShader: `varying vec3 ray;
        uniform vec3 primary, companion;
        uniform float night, day, strength;
        float hash(vec2 p) {return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        vec3 star(vec3 v,vec3 at,float radius){
            float d=length(v-at)/radius;
            float disk=1.-smoothstep(.95,1.04,d);
            return vec3(.62,.435,.054)*disk+vec3(.46,.229,.014)*exp(-.92*d)+vec3(.092,.058,.008)*exp(-.36*d);
        }
        void main(){
            vec3 v=normalize(ray);
            vec3 dusk=mix(vec3(1.,.489,.279),vec3(.363,.309,.613),smoothstep(-.128,.093,v.y));
            dusk+=vec3(.122,.017,.033)*exp(-abs(v.y+.047)*27.);
            vec3 blue=mix(vec3(.16,.085,.19),vec3(.006,.009,.038),smoothstep(-.18,.01,v.y));
            vec3 noon=mix(vec3(.96,.812,.635),vec3(.126,.426,.728),smoothstep(-.14,.31,v.y));
            vec3 c=mix(mix(dusk,noon,day),blue,night);
            vec2 grid=vec2(atan(v.x,-v.z),asin(v.y))*279.;
            c+=night*step(.985,hash(floor(grid)))*(1.-smoothstep(.01,.15,length(fract(grid)-.5)));
            vec3 light=star(v,primary,.0191)+star(v,companion,.0118);
            c+=light*strength;
            gl_FragColor=vec4(c,1.);
            #include <colorspace_fragment>
        }`
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
    quad.renderOrder = -10;
    quad.frustumCulled = false;
    scene.add(quad);
    return ({ day, night, azimuth, elevation }) => {
        uniforms.night.value = night;
        uniforms.day.value = day;
        uniforms.strength.value = T.MathUtils.smoothstep(elevation, -2.2, -0.8);
        const altitude = (elevation * Math.PI) / 180;
        const primary = uniforms.primary.value;
        primary.set(Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude));
        uniforms.companion.value
            .copy(primary)
            .add(V(0.059 * Math.cos(azimuth), -0.028, 0.059 * Math.sin(azimuth)))
            .normalize();
    };
}

function mesaGeometry(seed) {
    const r = random(seed),
        g = new T.BufferGeometry();
    const vertices = [],
        colors = [],
        indices = [];
    const count = 70;
    const profile = [
        [1, 0],
        [0.96, 0.11],
        [0.86, 0.19],
        [0.8, 0.36],
        [0.78, 0.39],
        [0.74, 0.45],
        [0.68, 0.89],
        [0.62, 0.96],
        [0.54, 0.99],
        [0, 1]
    ];
    const shape = Array.from({ length: count }, (_, j) => [
        0.845 + r() * 0.317 + 0.112 * Math.sin((22 * j) / count),
        r() * 0.114 + 0.069 * Math.cos((16 * j) / count)
    ]);
    for (const [row, [d, h]] of profile.entries()) {
        for (let j = 0; j < count; j++) {
            const a = (j * tau) / count,
                [ridge, rise] = shape[j];
            const rad = d * (ridge + 0.085 * r());
            vertices.push(rad * Math.cos(a), h * (1 + rise * 0.55) + (r() - 0.5) * 0.078, rad * Math.sin(a));
            const stone = new T.Color('#8a443a').lerp(new T.Color('#d68f63'), (0.156 + rise * 2 + 0.26 * h + r() * 0.175) * (row === 4 ? 0.54 : 1));
            colors.push(stone.r, stone.g, stone.b);
            if (row) {
                const i = (row - 1) * count + j,
                    k = (row - 1) * count + ((j + 1) % count);
                indices.push(i, i + count, k, k, i + count, k + count);
            }
        }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}
export function landscape(scene, shapes, materials) {
    const r = random(444);
    const terrain = [];
    const g = new T.PlaneGeometry(100, 100, 182, 182).rotateX(-Math.PI / 2);
    const p = g.attributes.position,
        colors = [];
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
            z = p.getZ(i);
        const radius = Math.hypot(x, z);
        const edge = T.MathUtils.smoothstep(radius, 17.5, 30);
        p.setY(i, edge * (0.43 * Math.sin(0.5 * x + 0.83 * z) + 0.35 * Math.cos(0.88 * x - 0.57 * z) + 0.13 * r()));
        const sand = new T.Color('#e09965').lerp(
            new T.Color('#ffcb9c'),
            0.53 + 0.19 * Math.sin(x * 0.8 + z * 1.22) + 0.19 * Math.sin(x * 0.94 - z * 1.22) + 0.072 * r()
        );
        colors.push(sand.r, sand.g, sand.b);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const ground = new T.Mesh(g, materials.sand);
    ground.receiveShadow = true;
    scene.add(ground);
    const cliffs = Array.from({ length: 5 }, () => []);
    function mesa(x, z, w, h, d) {
        const group = cliffs[Math.floor(r() * cliffs.length)];
        const rock = new T.Object3D();
        rock.position.set(x, -0.77, z);
        rock.scale.set(w, h, d);
        rock.rotation.y = tau * r();
        rock.updateMatrix();
        group.push(rock.matrix);
    }
    for (let i = 0; i < 80; i++) {
        const a = (i * tau) / 80,
            dist = 37 + r() * 10;
        mesa(Math.cos(a) * dist, Math.sin(a) * dist, 3 + r() * 7, 0.74 + r() * 1.58, 4 + r() * 3);
    }
    for (const row of [
        [-14, -19, 6, 5.83, 6],
        [-10, -19, 4.9, 3.35, 4.1],
        [-18, -14, 5, 4, 6],
        [16, -22, 4, 3.1, 4],
        [21, -16, 8, 5.1, 5],
        [19, -12, 4.1, 2.56, 4],
        [21, 8, 4.1, 3, 5.3],
        [-21, 11, 5, 5, 4],
        [-3, 22, 4, 3, 4],
        [10, 24, 7, 5, 5]
    ])
        mesa(...row);
    for (let i = 0; i < 7; i++) mesa(15 + i * 0.71, -27 + r() * 4, 1.16, 0.7 + r() * 4.6, 1.2);
    for (const [i, matrices] of cliffs.entries()) {
        const ridge = new T.InstancedMesh(mesaGeometry(29 * i), materials.sand, matrices.length);
        matrices.forEach((matrix, j) => ridge.setMatrixAt(j, matrix));
        scene.add(ridge);
    }
    const { box, put, tube, shade, finish } = workshop(scene, shapes, materials);
    function boulder(x, z, size) {
        if (size > 0.23 && Math.hypot(x, z) < 19) terrain.push({ x, z, radius: 0.89 * size });
        shade(x, z, 2.6 * size, size * 1.95);
        put(
            size > 0.4 ? 'stone' : 'rock',
            x,
            0.05 * size,
            z,
            size,
            size * (0.59 + 0.37 * r()),
            size * 0.93,
            r() > 0.48 ? '#bf7353' : '#dd9461',
            r() * 0.27,
            tau * r(),
            r() * 0.29,
            'sand'
        );
    }
    function tree(x, z, size) {
        terrain.push({ x, z, radius: 0.13 * size });
        shade(x, z, 1.93 * size, 1.27 * size);
        tube(x, size * 0.46, z, 0.063 * size, size * 0.96, '#754836', 0, 0, 0.12);
        for (let d of [-1, 1]) {
            tube(x + 0.28 * size * d, size * 1.16, z, 0.057 * size, 0.95 * size, '#7c4b32', 0, 0, -d * 0.78);
            for (let j = 0; j < 92; j++) {
                let a = tau * r(),
                    k = r() * 0.53;
                put(
                    'leaf',
                    x + (d * 0.58 + k * Math.cos(a)) * size,
                    (1.46 + 0.26 * r()) * size,
                    z + size * k * Math.sin(a),
                    0.145 * size,
                    0.122 * size,
                    0.161 * size,
                    ['#999042', '#948138', '#717337', '#baa24c'][j % 4],
                    r(),
                    r(),
                    r()
                );
            }
        }
    }
    for (const a of [
        [-7.124, 1.212, 0.765],
        [-11.71, -2.94, 1.473],
        [6.99, -4.06, 1.07],
        [-4.58, -2.9, 0.66],
        [9, 0.71, 0.7],
        [4.88, 6.26, 0.4],
        [-2, -8, 0.89]
    ])
        tree(...a);
    // Windblown sand, pebbles and thorn bushes at the edge of the square.
    for (const [x, z, k] of [
        [-6.08, 6.41, 1.29],
        [-4.95, 7.69, 1.46],
        [-3.53, 8.43, 1.008],
        [6.1, 7.66, 1.56],
        [4.47, 8.273, 1.36],
        [6.822, 6.298, 1.61]
    ])
        boulder(x, z, k);
    for (let j = 0; j < 740; j++) {
        const a = tau * r(),
            d = 2 + r() * 17;
        const x = d * Math.cos(a),
            z = d * Math.sin(a);
        if (j < 620) {
            const size = 0.018 + r() ** 3 * 0.11;
            put('rock', x, 0, z, size, 0.36 * size, 0.81 * size, r() > 0.5 ? '#b57c56' : '#efb678', 0.07, a, 0, 'sand');
        } else if (d > 11.5) boulder(x, z, 0.1 + 0.55 * r());
    }
    for (const [x, z, size] of [
        [-7.4, 3.4, 1.12],
        [-8.6, 2.75, 1.69],
        [8.481, 3.913, 0.689],
        [-4.75, 5.96, 0.84],
        [5.431, 5.832, 0.52],
        [4.492, 7.097, 0.834],
        [-5.88, 5.45, 0.92],
        [-3.389, 7.359, 0.469],
        [6.43, 4.32, 0.69]
    ]) {
        boulder(x, z, size);
        for (let i = 0; i < 13; i++) boulder(x + (r() - 0.5) * size * 3, z + (r() - 0.5) * size * 2, 0.11 + r() * 0.39);
    }
    for (let j = 0; j < 78; j++) {
        const x = r() * 20 - 10,
            z = r() * 18 - 8;
        if (Math.hypot(x, z) < 5.5) continue;
        shade(x, z, 0.67, 0.53);
        for (let i = 0; i < 9; i++)
            put(
                'leaf',
                x + 0.146 * Math.cos(i),
                0.085,
                z + 0.16 * Math.sin(i),
                0.079,
                0.077 + 0.16 * r(),
                0.081,
                i % 2 ? '#ae813e' : '#87733c',
                0.1,
                i,
                -0.96
            );
    }
    // A distant outpost gives the valley a sense of scale, even at the first stage.
    for (const [x, z, k] of [
        [10.934, -24, 1.26],
        [9.173, -24, 0.813],
        [12.461, -23, 0.67],
        [-5.62, -27, 0.837]
    ]) {
        put('wall', x, -0.51, z, k, 1.531 * k, k, '#ba8466', 0, 0, 0, 'sand');
        put('dome', x, 1.531 * k - 0.51, z, k * 0.748, k * 0.612, k * 0.748, '#e6aa7c', 0, 0, 0, 'sand');
        box(x, 1.531 * k - 0.566, z + 0.769 * k, 0.789 * k, 0.122 * k, 0.169 * k, '#76504a');
        tube(x - 0.53 * k, 1.58 * k, z, 0.037, 1.731 * k, '#774341');
    }
    // Isolated antenna silhouettes in the canyon beyond the town.
    for (const [x, z, y] of [
        [-13, -18, 5.19],
        [17, -22, 2.08],
        [-3, -32, -0.28],
        [10, 24, 4.1]
    ]) {
        box(x, y + 0.09, z, 0.63, 0.64, 0.53, '#8b5a47');
        tube(x, y + 0.83, z, 0.057, 1.6, '#674737');
        tube(x + 0.18, y + 0.46, z, 0.086, 1.11, '#8b5a47');
    }
    finish();
    return terrain;
}
