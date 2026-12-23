import * as T from '../../../vendor/three/three.module.min.js';
import { V, random, tau, texture } from './geometry.js';

// Seamless multi-scale sand grain, in linear space. World-space projection keeps
// the grain size the same on large domes and small recessed window surrounds.
function grain() {
    const size = 512,
        r = random(173);
    const pixels = new Float32Array(size * size);
    for (const [n, weight] of [
        [8, 15],
        [32, 24],
        [64, 17],
        [128, 21],
        [256, 21],
        [512, 39]
    ]) {
        const lattice = Float32Array.from({ length: n * n }, () => r() - 0.5);
        const at = (x, y) => lattice[(y % n) * n + (x % n)];
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const a = (x * n) / size,
                    b = (y * n) / size,
                    i = Math.floor(a),
                    j = Math.floor(b),
                    u = a - i,
                    v = b - j;
                pixels[y * size + x] +=
                    weight * ((1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1)));
            }
    }
    const bytes = Uint8Array.from(pixels, (x) => Math.min(255, Math.max(0, 185 + x)));
    const map = new T.DataTexture(bytes, size, size, T.RedFormat);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

export function finishes() {
    const sand = new T.MeshLambertMaterial({ map: grain(), vertexColors: true });
    sand.onBeforeCompile = (shader) => {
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
            shader.fragmentShader.replace(
                '#include <map_fragment>',
                `
      vec3 planes = abs(normalize(cross(dFdx(vSand),dFdy(vSand))));
      planes = pow(planes,vec3(4.));
      planes /= max(dot(planes,vec3(1.)),.001);
      vec3 grain = vec3(texture2D(map,vSand.yz*.36).r,texture2D(map,vSand.xz*.36).r,texture2D(map,vSand.xy*.36).r);
      diffuseColor.rgb *= .044+1.296*dot(planes,grain);`
            );
    };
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
        sand,
        produce: new T.MeshLambertMaterial({ vertexColors: true }),
        trim: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
        light: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
        shade: new T.MeshBasicMaterial({ vertexColors: true, map: shade, transparent: true, depthWrite: false, opacity: 0.53 })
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

export function primitives() {
    const wall = lathe(
        [
            [1, -0.04, 0.42],
            [1, 0.06, 0.71],
            [0.994, 0.16, 0.89],
            [0.929, 0.83, 1],
            [0.901, 0.956, 0.99],
            [0.883, 0.99, 1],
            [0.84, 1, 1],
            [0, 1, 0.82]
        ],
        48
    );
    const dome = lathe(
        Array.from({ length: 21 }, (_, i) => [Math.cos((i * Math.PI) / 40), Math.sin((i * Math.PI) / 40), i === 0 ? 0.76 : i === 1 ? 0.95 : 1]),
        48
    );
    const shapes = {
        wall,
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
        disk: new T.CylinderGeometry(1, 1, 1, 24),
        rod: new T.CylinderGeometry(1, 1, 1, 8),
        box: new T.BoxGeometry(),
        ball: new T.SphereGeometry(1, 16, 10),
        rock: new T.DodecahedronGeometry(1, 1),
        shrub: new T.IcosahedronGeometry(1, 0),
        contact: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        door: arch(1.52, 0),
        casing: arch(1.52, 0.804),
        vault: arch(0.29, 0.86),
        portal: arch(0.29, 0),
        saucer: new T.SphereGeometry(1, 28, 10, 0, tau, Math.PI / 2, Math.PI / 2),
        tent: new T.PlaneGeometry(1, 1, 10, 14).rotateX(-Math.PI / 2),
        stripe: new T.PlaneGeometry(1, 1, 1, 14).rotateX(-Math.PI / 2),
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
            else p.setY(i, -0.127 * Math.sin(Math.PI * z) - 0.239 * z - (key === 'stripe' ? 0 : sag * (0.168 - 0.05 * z)));
        }
        g.computeVertexNormals();
    }
    const p = shapes.rock.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.139 * Math.sin(5 * p.getX(i) + 3 * p.getY(i) - 2 * p.getZ(i));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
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
        for (let i = 0; i < a.position.count; i++) {
            vec.fromBufferAttribute(a.position, i).applyMatrix4(combined);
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
            mesh.castShadow = mesh.receiveShadow = kind === 'sand' || kind === 'trim';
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
