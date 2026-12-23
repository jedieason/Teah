import * as T from '../../../vendor/three/three.module.min.js';
import { V, random, tau, texture } from './geometry.js';

// The same tile stores pigment, two slopes and chipped patches. Precomputing
// slopes keeps the relief stable on curved walls and as the camera pans.
function plaster() {
    const n = 512,
        randomValue = random(173),
        height = new Float32Array(n * n);
    for (const [size, weight] of [
        [4, 26],
        [8, 19],
        [16, 19],
        [32, 27],
        [64, 24],
        [128, 21],
        [256, 18],
        [512, 19]
    ]) {
        const lattice = Float32Array.from({ length: size * size }, () => randomValue() - 0.5);
        const at = (x, y) => lattice[(y % size) * size + (x % size)];
        for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) {
                const a = (x * size) / n,
                    b = (y * size) / n,
                    i = Math.floor(a),
                    j = Math.floor(b);
                const u = a - i,
                    v = b - j;
                height[y * n + x] +=
                    weight * ((1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1)));
            }
    }
    const bytes = new Uint8ClampedArray(n * n * 4);
    const value = (x, y) => height[((y + n) % n) * n + ((x + n) % n)];
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            const h = value(x, y),
                patch = (h + value(x + 1, y) + value(x, y + 1)) * 0.333;
            bytes[i] = 128 + h * 1.9;
            bytes[i + 1] = 128 + 2.2 * (value(x - 2, y) - value(x + 2, y)) + 2.8 * (value(x - 6, y) - value(x + 6, y));
            bytes[i + 2] = 128 + 2.2 * (value(x, y - 2) - value(x, y + 2)) + 2.8 * (value(x, y - 6) - value(x, y + 6));
            bytes[i + 3] = (-patch - 21) * 44;
        }
    const map = new T.DataTexture(new Uint8Array(bytes.buffer), n, n, T.RGBAFormat);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

// Triplanar projection in world space keeps a constant grain size across
// façades, lintels, the ground and instanced distant mesas.
function weathered(map, type) {
    const stone = type === 'stone',
        cloth = type === 'cloth';
    const material = new T.MeshStandardMaterial({
        map,
        vertexColors: true,
        side: stone ? T.FrontSide : T.DoubleSide,
        roughness: stone ? 0.92 : cloth ? 0.86 : 0.55,
        metalness: stone || cloth ? 0 : 0.25
    });
    material.customProgramCacheKey = () => type;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'varying vec3 vSand;\n' +
            shader.vertexShader.replace(
                '#include <project_vertex>',
                `
      #include <project_vertex>
      vSand = (modelMatrix *
      #ifdef USE_INSTANCING
        instanceMatrix *
      #endif
        vec4(transformed, 1.)).xyz;`
            );
        shader.fragmentShader =
            'varying vec3 vSand;\n' +
            shader.fragmentShader
                .replace(
                    '#include <map_fragment>',
                    `
        vec3 planes = abs(normalize(cross(dFdx(vSand), dFdy(vSand))));
        planes = pow(planes,vec3(4.));
        planes /= max(dot(planes,vec3(1.)),.001);
        vec3 coord = vSand * ${stone ? '.39' : '.74'};
        vec4 tx = texture2D(map,coord.yz);
        vec4 ty = texture2D(map,coord.xz);
        vec4 tz = texture2D(map,coord.xy);
        vec4 dust=tx*planes.x+ty*planes.y+tz*planes.z;
        vec3 bump=vec3(0.,tx.gb-.5)*planes.x+vec3(ty.g-.5,0.,ty.b-.5)*planes.y+vec3(tz.gb-.5,0.)*planes.z;
        float base = (1.-smoothstep(.03,.58,vSand.y+.33*(dust.r-.5)))*(1.-planes.y);
        float streak = texture2D(map,vec2(vSand.x*.981+vSand.z*.589,vSand.y*.168)).r;
        float wear=dust.a*(.52+.48*streak);
        diffuseColor.rgb *= 1.+(dust.r-.5)*${stone ? '.55' : '.52'} - wear*${stone ? '.244' : '.14'};
        diffuseColor.rgb *= mix(vec3(1.),vec3(.71,.53,.44),base*.82);
        diffuseColor.rgb *= 1.+(streak-.5)*.34*(1.-planes.y);
        ${cloth ? 'diffuseColor.rgb *= 1.036+.067*sin(vSand.x*35.+vSand.y*8.+vSand.z*12.);' : ''}
      `
                )
                .replace(
                    '#include <normal_fragment_maps>',
                    `
        vec3 relief = mat3(viewMatrix)*bump;
        normal = normalize(normal+ (relief - normal*dot(normal,relief))*${stone ? '.382' : '.19'});
      `
                );
    };
    return material;
}

export function finishes() {
    const map = plaster();
    const shade = texture(128, (c, n) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, '#ffffffec');
        g.addColorStop(0.58, '#ffffff91');
        g.addColorStop(0.8, '#ffffff42');
        g.addColorStop(1, '#ffffff00');
        c.fillStyle = g;
        c.fillRect(0, 0, n, n);
    });
    return {
        sand: weathered(map, 'stone'),
        cloth: weathered(map, 'cloth'),
        produce: new T.MeshLambertMaterial({ vertexColors: true }),
        trim: weathered(map, 'metal'),
        light: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, color: new T.Color(2.15, 1.65, 1.14) }),
        shade: new T.MeshBasicMaterial({ vertexColors: true, map: shade, transparent: true, depthWrite: false, opacity: 0.68 })
    };
}

function lathe(profile, n = 32) {
    const geometry = new T.LatheGeometry(
        profile.map(([x, y]) => new T.Vector2(x, y)),
        n
    );
    const colors = [];
    for (let i = 0; i <= n; i++) for (const [, , a = 1] of profile) colors.push(a, a, a);
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    return geometry;
}
function arch(rise, inner) {
    const outline = new T.Shape();
    outline.moveTo(-1, 0);
    outline.lineTo(-1, rise);
    outline.absarc(0, rise, 1, Math.PI, 0, true);
    outline.lineTo(1, 0);
    if (inner) {
        outline.lineTo(inner, 0);
        outline.lineTo(inner, rise);
        outline.absarc(0, rise, inner, 0, Math.PI, false);
        outline.lineTo(-inner, 0);
    }
    outline.closePath();
    const g = new T.ExtrudeGeometry(outline, { curveSegments: 12, depth: 1, bevelThickness: 0.035, bevelSize: 0.032, bevelSegments: 3 });
    g.translate(0, 0, -0.5);
    return g;
}

// Extend the adobe around an arched opening, leaving the entry itself
// hollow. The back of a doorway is recessed behind the rounded jambs.
function facade(profile, width, height) {
    const g = lathe(profile, 96);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const a = (Math.floor(i / profile.length) * tau) / 96;
        const x = Math.abs(Math.sin(a)) / width;
        if (Math.cos(a) <= 0 || x > 1.08 || pos.getY(i) >= 0.99) continue;
        const cut = height * (0.664 + 0.38 * Math.sqrt(1 - Math.min(1, x) ** 2));
        const y = cut + (1 - cut) * Math.max(0, pos.getY(i));
        const r = 1.014 - y * 0.102;
        pos.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r);
        g.attributes.color.setXYZ(i, 0.952, 0.952, 0.952);
    }
    return g;
}

export function primitives() {
    const profile = [
        [1, -0.04, 0.42],
        [1, 0.06, 0.71],
        [0.994, 0.16, 0.89],
        [0.971, 0.389, 0.965],
        [0.946, 0.681, 0.99],
        [0.929, 0.83, 1],
        [0.907, 0.93, 0.98],
        [0.898, 0.967, 0.99],
        [0.883, 0.99, 1],
        [0.84, 1, 1],
        [0, 1, 0.82]
    ];
    const wall = lathe(profile, 48);
    const dome = lathe(
        Array.from({ length: 21 }, (_, i) => [Math.cos((i * Math.PI) / 40), Math.sin((i * Math.PI) / 40), i === 0 ? 0.76 : i === 1 ? 0.95 : 1]),
        48
    );
    const shapes = {
        wall,
        cottage: facade(profile, 0.237, 0.706),
        tall: facade(profile, 0.237, 0.579),
        hall: facade(profile, 0.389, 0.745),
        dome,
        rim: lathe(
            [
                [0.92, -0.5, 0.54],
                [0.99, -0.39, 0.81],
                [1, -0.29],
                [1, 0.3],
                [0.985, 0.42],
                [0.97, 0.5],
                [0, 0.5]
            ],
            40
        ),
        jug: lathe(
            [
                [0.125, 0, 0.49],
                [0.169, 0.017],
                [0.229, 0.216],
                [0.247, 0.362],
                [0.228, 0.471],
                [0.178, 0.522],
                [0.107, 0.556],
                [0.114, 0.662]
            ],
            18
        ),
        disk: new T.CylinderGeometry(1, 1, 1, 24),
        rod: new T.CylinderGeometry(1, 1, 1, 12),
        box: new T.BoxGeometry(),
        ball: new T.SphereGeometry(1, 16, 10),
        rock: new T.DodecahedronGeometry(1, 1),
        leaf: new T.IcosahedronGeometry(1, 1),
        stone: new T.DodecahedronGeometry(1, 3),
        shrub: new T.IcosahedronGeometry(1, 0),
        contact: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        door: arch(1.52, 0),
        casing: arch(1.52, 0.804),
        vault: arch(0.29, 0.86),
        portal: arch(0.29, 0),
        saucer: new T.SphereGeometry(1, 28, 10, 0, tau, Math.PI / 2, Math.PI / 2),
        tent: new T.PlaneGeometry(1, 1, 28, 14).rotateX(-Math.PI / 2),
        stripe: new T.PlaneGeometry(1, 1, 4, 14).rotateX(-Math.PI / 2),
        banner: new T.PlaneGeometry(1, 1, 24, 12),
        valance: new T.PlaneGeometry(1, 1, 12, 1)
    };
    for (const [key, g] of [
        ['tent', shapes.tent],
        ['stripe', shapes.stripe],
        ['valance', shapes.valance],
        ['banner', shapes.banner]
    ]) {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i),
                z = p.getZ(i) + 0.5;
            const sag = 1 - 4 * x * x;
            if (key === 'banner') {
                const y = p.getY(i);
                p.setZ(i, Math.sin(13 * x + 2 * y) * (1 - y) * 0.5);
                p.setY(i, y + 0.136 * (0.5 - y) * sag);
            } else if (key === 'valance') p.setY(i, p.getY(i) - sag * 0.146);
            else
                p.setY(
                    i,
                    -0.125 * Math.sin(Math.PI * z) -
                        0.239 * z -
                        (key === 'stripe'
                            ? 0
                            : sag * (0.18 - 0.051 * z) +
                              0.029 * Math.cos(x * 17 + z) * Math.sin(Math.PI * z) +
                              0.017 * Math.sin(32 * x + z) * Math.sin(Math.PI * z))
                );
        }
        g.computeVertexNormals();
    }
    for (const key of ['stone', 'leaf', 'rock']) {
        const p = shapes[key].attributes.position;
        for (let i = 0; i < p.count; i++) {
            const k = 1 + 0.112 * Math.sin(5 * p.getX(i) + 3 * p.getY(i) - 2 * p.getZ(i)) + 0.049 * Math.sin(11 * p.getZ(i) + 7 * p.getX(i));
            p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
        }
    }
    return shapes;
}

// Bake all immobile parts of a construction phase into a handful of indexed
// meshes. Each local frame is in metres, with the shopfront facing +Z.
export function workshop(parent, shapes, materials) {
    const chunks = new Map();
    const object = new T.Object3D();
    const origin = new T.Matrix4(),
        combined = new T.Matrix4(),
        normal = new T.Matrix3(),
        vec = V(),
        color = new T.Color();
    function set(x = 0, z = 0, angle = 0, size = 1, y = 0) {
        origin
            .makeRotationY(angle)
            .scale(V(size, size, size))
            .setPosition(x, y, z);
    }
    function put(shape, x, y, z, w, h, d, tint, rx = 0, ry = 0, rz = 0, kind = 'trim') {
        if (shape === 'tent' || shape === 'stripe' || shape === 'valance' || shape === 'banner') kind = 'cloth';
        const g = shapes[shape];
        if (!chunks.has(kind)) chunks.set(kind, { vertices: [], normals: [], colors: [], indices: [], uv: [] });
        const part = chunks.get(kind);
        const offset = part.vertices.length / 3;
        object.position.set(x, y, z);
        object.scale.set(w, h, d);
        object.rotation.set(rx, ry, rz, 'YXZ');
        object.updateMatrix();
        combined.multiplyMatrices(origin, object.matrix);
        normal.getNormalMatrix(combined);
        color.set(tint);
        const a = g.attributes;
        const adobe = ['dome', 'wall', 'tall', 'cottage', 'hall', 'rim'].includes(shape);
        for (let i = 0; i < a.position.count; i++) {
            vec.fromBufferAttribute(a.position, i).applyMatrix4(combined);
            if (adobe) {
                const { x, y, z } = vec;
                vec.y += 0.009 * Math.sin(x * 6.5 + z * 4.3) + 0.005 * Math.sin(15 * z - 9 * x + y);
                vec.z += 0.008 * Math.sin(7 * x - 5 * y + 2 * z);
                vec.x += 0.012 * Math.sin(3 * z + 5 * y);
            }
            part.vertices.push(vec.x, vec.y, vec.z);
            vec.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal);
            part.normals.push(vec.x, vec.y, vec.z);
            const k = a.color?.getX(i) ?? 1;
            part.colors.push(color.r * k, color.g * k, color.b * k);
            if (kind === 'shade') part.uv.push(a.uv.getX(i), a.uv.getY(i));
            if (!g.index) part.indices.push(offset + i);
        }
        if (g.index) for (const index of g.index.array) part.indices.push(offset + index);
    }
    function finish() {
        for (const [kind, part] of chunks) {
            const g = new T.BufferGeometry();
            for (const [name, attr] of [
                ['position', 'vertices'],
                ['normal', 'normals'],
                ['color', 'colors'],
                ['uv', 'uv']
            ]) {
                if (part[attr].length) g.setAttribute(name, new T.Float32BufferAttribute(part[attr], name === 'uv' ? 2 : 3));
            }
            g.setIndex(part.indices);
            const mesh = new T.Mesh(g, materials[kind]);
            mesh.castShadow = mesh.receiveShadow = kind === 'sand' || kind === 'trim' || kind === 'cloth';
            parent.add(mesh);
        }
        chunks.clear();
    }
    return {
        set,
        put,
        finish,
        point: (x, y, z) => V(x, y, z).applyMatrix4(origin),
        box: (...p) => put('box', ...p),
        lit: (x, y, z, w, h, d, c, angle = 0) => put('box', x, y, z, w, h, d, c, 0, angle, 0, 'light'),
        tube: (x, y, z, r, h, c, rx = 0, ry = 0, rz = 0) => put('rod', x, y, z, r, h, r, c, rx, ry, rz),
        ring: (x, y, z, r, h, c) => put('rim', x, y, z, r, h, r, c, 0, 0, 0, 'sand'),
        shade: (x, z, w, d) => put('contact', x, 0.009, z, w, 0.01, d, '#5c251c', 0, 0, 0, 'shade')
    };
}
