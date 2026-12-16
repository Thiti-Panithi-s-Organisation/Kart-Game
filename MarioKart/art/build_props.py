# Builds the scenery props in Blender and exports each one as a .glb the game loads.
# Run:  blender -b -P art/build_props.py     (or: python art/build_props.py with the bpy module)
# Optional: --preview path.png renders a line-up of every prop.
# Materials named "tint..." are recoloured per copy by the game; the colour here is for previews.

import bpy, bmesh, math, os, random, sys
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets')
random.seed(4)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, rough=0.6, emission=None, strength=0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    # Vertex colours carry baked shading (darker underneath), multiplied with the base colour.
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs[6].default_value = (*color, 1)
    nt.links.new(attr.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return m


def finish(obj, mat, shade=0.55, smooth=True, low=None, high=None):
    """Assign a material and bake a top-to-bottom shade into vertex colours."""
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    me = obj.data
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    zs = [ (obj.matrix_world @ v.co).z for v in me.vertices ]
    lo = min(zs) if low is None else low
    hi = max(zs) if high is None else high
    col = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for i, z in enumerate(zs):
        t = 0 if hi == lo else max(0, min(1, (z - lo) / (hi - lo)))
        v = shade + (1 - shade) * (t ** 0.7)
        col.data[i].color = (v, v, v, 1)
    return obj


def blob(radius, loc, detail=3, wobble=0.18, scale=(1, 1, 1), seed=0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=radius, location=loc)
    o = bpy.context.object
    o.scale = scale
    off = Vector((seed * 7.1, seed * 3.3, seed * 5.7))
    for v in o.data.vertices:
        n = noise.noise(v.co * (1.6 / radius) + off)
        v.co += v.co.normalized() * n * wobble * radius
    bpy.ops.object.transform_apply(scale=True)
    return o


def cyl(r1, r2, depth, loc, verts=12):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    return bpy.context.object


def bevel(o, width=0.05, segs=2):
    m = o.modifiers.new('b', 'BEVEL')
    m.width = width
    m.segments = segs
    m.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='b')
    return o


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    return o


# --- Props. Each builder takes a seed and returns one joined object standing on z = 0.
# Every category is exported with VARIANTS different seeds, as separate nodes in one .glb.

VARIANTS = 5


def tree_round(r):
    bark = material('bark', (0.42, 0.24, 0.13), 0.8)
    leaf = material('tint_leaf', (0.3, 0.85, 0.2), 0.7)
    h = r.uniform(3.0, 4.4)
    lean = r.uniform(-0.25, 0.25)
    trunk = cyl(0.45, 0.25, h, (lean / 2, 0, h / 2), 10)
    trunk.rotation_euler.y = lean / h
    bpy.ops.object.transform_apply(rotation=True)
    parts = [finish(trunk, bark, 0.6)]
    top = Vector((lean, 0, h + 1.1))
    size = r.uniform(1.7, 2.4)
    for i in range(r.randint(4, 7)):
        off = Vector((r.uniform(-1.3, 1.3), r.uniform(-1.3, 1.3), r.uniform(-0.6, 1.2))) * size / 2
        rad = size * r.uniform(0.55, 0.9) if i else size
        parts.append(finish(blob(rad, top + off, seed=r.random() * 50), leaf, 0.42, low=h - 0.5, high=h + size * 2.6))
    return parts


def tree_pine(r):
    bark = material('bark', (0.42, 0.24, 0.13), 0.8)
    needles = material('tint_pine', (0.08, 0.55, 0.42), 0.75)
    tiers = r.randint(3, 5)
    width = r.uniform(2.0, 3.0)
    trunk = cyl(0.35, 0.22, 2.4, (0, 0, 1.2), 8)
    parts = [finish(trunk, bark, 0.6)]
    z = 1.8
    for i in range(tiers):
        f = 1 - i / tiers
        rad = width * (0.35 + 0.65 * f)
        hh = 2.2 + 1.4 * f
        c = cyl(rad, 0.05, hh, (0, 0, z + hh / 2), 14)
        for v in c.data.vertices:
            v.co.z += noise.noise(v.co * 1.3 + Vector((i + r.random() * 9, 0, 0))) * 0.25
        bevel(c, 0.15, 2)
        parts.append(finish(c, needles, 0.38, low=1.5, high=z + hh + 3))
        z += hh * 0.55
    return parts


def tree_palm(r):
    bark = material('palm_bark', (0.72, 0.52, 0.3), 0.85)
    frond = material('tint_frond', (0.22, 0.8, 0.18), 0.6)
    parts = []
    height = r.uniform(6, 9)
    bend = r.uniform(0.5, 1.6) * r.choice([-1, 1])
    pts = [(math.sin(t * 1.2) * bend * t, 0, t * height) for t in [i / 8 for i in range(9)]]
    for i in range(8):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        rad = 0.42 - i * 0.025
        c = cyl(rad, rad * 0.88, (b - a).length * 1.05, (a + b) / 2, 10)
        c.rotation_euler = (0, math.atan2(b.x - a.x, b.z - a.z), 0)
        bpy.ops.object.transform_apply(rotation=True)
        parts.append(finish(c, bark, 0.62))
    top = Vector(pts[-1])
    n = r.randint(6, 9)
    for k in range(n):
        ang = k / n * math.tau + r.random()
        length = r.uniform(3.4, 4.6)
        bpy.ops.mesh.primitive_plane_add(size=1)
        f = bpy.context.object
        bm = bmesh.new()
        bm.from_mesh(f.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
        bm.to_mesh(f.data)
        bm.free()
        droop = r.uniform(0.2, 0.4)
        for v in f.data.vertices:
            u = v.co.x + 0.5
            v.co.x = u * length
            v.co.y *= 1.3 * math.sin(math.pi * min(1, u * 1.1)) + 0.05
            v.co.z = -droop * (u * length) ** 1.6 * 0.3 + abs(v.co.y) * 0.4
        f.rotation_euler = (0, 0, ang)
        f.location = top
        bpy.ops.object.transform_apply(location=True, rotation=True)
        sol = f.modifiers.new('s', 'SOLIDIFY')
        sol.thickness = 0.06
        bpy.ops.object.modifier_apply(modifier='s')
        parts.append(finish(f, frond, 0.5, low=top.z - 3, high=top.z + 0.5))
    for k in range(r.randint(2, 4)):
        parts.append(finish(blob(0.28, top + Vector((math.cos(k * 2.1) * 0.35, math.sin(k * 2.1) * 0.35, -0.35)), 2, 0.05),
                            material('coconut', (0.4, 0.25, 0.12), 0.5), 0.6))
    return parts


def tree_birch(r):
    bark = material('birch_bark', (0.95, 0.94, 0.9), 0.7)
    mark = material('birch_mark', (0.12, 0.1, 0.1), 0.8)
    leaf = material('tint_birch', (0.75, 0.9, 0.15), 0.65)
    h = r.uniform(5, 7)
    parts = [finish(cyl(0.28, 0.16, h, (0, 0, h / 2), 10), bark, 0.8)]
    for i in range(10):  # the dark bark marks
        z = r.uniform(0.6, h - 1)
        a = r.uniform(0, math.tau)
        rad = 0.28 - 0.12 * z / h
        bpy.ops.mesh.primitive_cube_add(size=1, location=(math.cos(a) * rad, math.sin(a) * rad, z))
        o = bpy.context.object
        o.scale = (0.12, 0.12, 0.06)
        o.rotation_euler.z = a
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        parts.append(finish(o, mark, 1, smooth=False))
    for i in range(r.randint(3, 5)):
        z = h - 0.5 + r.uniform(-1.6, 1.4)
        c = blob(r.uniform(0.9, 1.3), (r.uniform(-0.6, 0.6), r.uniform(-0.6, 0.6), z), 3, 0.2, (1, 1, 1.5), r.random() * 40)
        parts.append(finish(c, leaf, 0.45, low=h - 3, high=h + 2.5))
    return parts


def tree_cypress(r):
    bark = material('bark', (0.42, 0.24, 0.13), 0.8)
    leaf = material('tint_cypress', (0.05, 0.45, 0.2), 0.75)
    h = r.uniform(6, 10)
    parts = [finish(cyl(0.3, 0.2, 1.4, (0, 0, 0.7), 8), bark, 0.6)]
    c = blob(1.0, (0, 0, 1 + h / 2), 3, 0.12, (r.uniform(1.0, 1.5), r.uniform(1.0, 1.5), h / 2), r.random() * 30)
    for v in c.data.vertices:  # pointed top
        t = (v.co.z - 1) / h
        k = 1 - max(0, t - 0.55) * 1.6
        v.co.x *= k
        v.co.y *= k
    parts.append(finish(c, leaf, 0.35, low=0.5, high=h + 1))
    return parts


def tree_blossom(r):
    bark = material('dark_bark', (0.3, 0.17, 0.12), 0.8)
    petals = material('tint_blossom', (1, 0.55, 0.78), 0.6)
    h = r.uniform(2.6, 3.4)
    parts = [finish(cyl(0.42, 0.3, h, (0, 0, h / 2), 10), bark, 0.6)]
    tips = []
    for k in range(r.randint(3, 4)):  # a few thick branches
        a = k / 3 * math.tau + r.random()
        tip = Vector((math.cos(a) * 1.8, math.sin(a) * 1.8, h + r.uniform(1, 2)))
        base = Vector((0, 0, h - 0.4))
        mid = (base + tip) / 2
        b = cyl(0.2, 0.1, (tip - base).length, mid, 8)
        d = tip - base
        b.rotation_euler = (0, math.atan2(math.hypot(d.x, d.y), d.z), math.atan2(d.y, d.x))
        bpy.ops.object.transform_apply(rotation=True)
        parts.append(finish(b, bark, 0.6))
        tips.append(tip)
    for i, t in enumerate(tips):
        parts.append(finish(blob(r.uniform(1.4, 1.9), t + Vector((0, 0, 0.4)), 3, 0.25, seed=r.random() * 60),
                            petals, 0.5, low=h, high=h + 5))
    parts.append(finish(blob(1.8, (0, 0, h + 2.4), 3, 0.25, seed=r.random() * 60), petals, 0.5, low=h, high=h + 5))
    return parts


def bush(r):
    leaf = material('tint_bush', (0.25, 0.72, 0.25), 0.7)
    flower = material('tint2_flower', (1, 0.3, 0.6), 0.4)
    size = r.uniform(0.8, 1.3)
    parts = []
    for i in range(r.randint(3, 6)):
        rad = size * r.uniform(0.6, 1.0)
        p = (r.uniform(-1, 1) * size, r.uniform(-1, 1) * size, rad * 0.75)
        parts.append(finish(blob(rad, p, seed=r.random() * 70), leaf, 0.42, low=0, high=size * 2.2))
    if r.random() < 0.7:
        for i in range(r.randint(6, 12)):
            a = r.uniform(0, math.tau)
            p = Vector((math.cos(a) * size * 0.95, math.sin(a) * size * 0.95, size * r.uniform(0.9, 1.4)))
            parts.append(finish(blob(0.14, p, 1, 0.02), flower, 0.9))
    return parts


def rock(r):
    stone = material('tint_rock', (0.6, 0.55, 0.62), 0.9)
    moss = material('moss', (0.3, 0.6, 0.15), 0.9)
    s = (r.uniform(1.0, 1.8), r.uniform(0.8, 1.3), r.uniform(0.5, 1.2))
    o = blob(1.0, (0, 0, 0.55), 3, r.uniform(0.25, 0.4), s, seed=r.random() * 90)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    lo = min(v.co.z for v in bm.verts)
    for v in bm.verts:  # flat bottom, sitting on the ground
        v.co.z = max(v.co.z, lo + 0.25)
    bm.to_mesh(o.data)
    bm.free()
    bpy.ops.object.transform_apply(location=True)
    lo = min((o.matrix_world @ v.co).z for v in o.data.vertices)
    for v in o.data.vertices:
        v.co.z -= lo
    parts = [finish(o, stone, 0.5)]
    if r.random() < 0.6:
        top = max(v.co.z for v in o.data.vertices)
        m = blob(0.5, (0, 0, top - 0.25), 2, 0.3, (s[0] * 0.9, s[1] * 0.9, 0.35), r.random() * 9)
        parts.append(finish(m, moss, 0.7))
    return parts


def mushroom(r):
    stem = material('stem', (0.98, 0.93, 0.82), 0.6)
    cap = material('tint_cap', (0.95, 0.12, 0.18), 0.35)
    dots = material('dots', (1, 1, 1), 0.4)
    parts = []
    for k in range(r.choice([1, 1, 2, 3])):
        sc = r.uniform(0.6, 1.3) if k else r.uniform(1.0, 1.6)
        at = Vector((r.uniform(-1, 1), r.uniform(-1, 1), 0)) * (1.2 if k else 0)
        hgt = 1.7 * sc
        st = cyl(0.35 * sc, 0.28 * sc, hgt, at + Vector((0, 0, hgt / 2)), 14)
        bevel(st, 0.1 * sc, 2)
        parts.append(finish(st, stem, 0.7))
        flat = r.uniform(0.45, 0.75)
        c = blob(sc, at + Vector((0, 0, hgt + 0.05)), 3, 0.03, (1.1, 1.1, flat))
        bm = bmesh.new()
        bm.from_mesh(c.data)
        mid = sum(v.co.z for v in bm.verts) / len(bm.verts)
        for v in bm.verts:  # flat underside, so the stem shows
            v.co.z = max(v.co.z, mid - 0.05 * sc)
        bm.to_mesh(c.data)
        bm.free()
        parts.append(finish(c, cap, 0.6))
        for i in range(7):
            a = i * 0.9 + r.random()
            d = Vector((math.cos(a), math.sin(a), 0)) * 0.7 * sc
            z = hgt + 0.05 + flat * sc * math.sqrt(max(0, 1 - (d.length / (1.1 * sc)) ** 2)) - 0.03
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.16 * sc, location=at + d + Vector((0, 0, z)), segments=12, ring_count=8)
            o = bpy.context.object
            o.scale.z = 0.35
            bpy.ops.object.transform_apply(scale=True)
            parts.append(finish(o, dots, 1))
    return parts


def cloud(r):
    white = material('cloud', (1, 1, 1), 1.0, (1, 1, 1), 0.2)
    parts = []
    for i in range(r.randint(5, 9)):
        x = r.uniform(-6, 6)
        rad = r.uniform(1.6, 3.4) * (1 - abs(x) / 10)
        parts.append(finish(blob(rad, (x, r.uniform(-1.5, 1.5), rad * 0.5 + r.uniform(0, 1.5)), 3, 0.08, (1, 0.8, 0.85), r.random() * 80),
                            white, 0.7, low=-2, high=6))
    return parts


def balloon(r):
    skin = material('tint_balloon', (1, 0.2, 0.5), 0.25)
    string = material('string', (0.95, 0.95, 0.95), 0.8)
    parts = []
    for k in range(r.choice([1, 2, 3])):
        h = r.uniform(5.5, 7.5)
        at = Vector((r.uniform(-0.8, 0.8), r.uniform(-0.8, 0.8), 0)) * (1 if k else 0)
        b = blob(1.0, at + Vector((0, 0, h)), 3, 0.0, (1, 1, 1.18))
        for v in b.data.vertices:
            if v.co.z < h:
                f = (h - v.co.z) / 1.18
                v.co.x = at.x + (v.co.x - at.x) * (1 - 0.25 * f)
                v.co.y = at.y + (v.co.y - at.y) * (1 - 0.25 * f)
        parts.append(finish(b, skin, 0.7))
        parts.append(finish(cyl(0.14, 0.05, 0.25, at + Vector((0, 0, h - 1.25)), 8), skin, 0.7))
        bpy.ops.mesh.primitive_cylinder_add(vertices=4, radius=0.02, depth=1)
        s = bpy.context.object
        top = at + Vector((0, 0, h - 1.35))
        d = top
        s.scale.z = d.length
        s.location = d / 2
        s.rotation_euler = (0, math.atan2(math.hypot(d.x, d.y), d.z), math.atan2(d.y, d.x))
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        parts.append(finish(s, string, 1, smooth=False))
    return parts


def flowers(r):
    stem = material('flower_stem', (0.2, 0.6, 0.2), 0.8)
    petal = material('tint_petal', (1, 0.85, 0.1), 0.5)
    middle = material('flower_middle', (1, 0.55, 0.1), 0.5)
    parts = []
    for i in range(r.randint(3, 7)):
        x, y, h = r.uniform(-0.6, 0.6), r.uniform(-0.6, 0.6), r.uniform(0.4, 0.8)
        parts.append(finish(cyl(0.03, 0.03, h, (x, y, h / 2), 5), stem, 0.8, smooth=False))
        n = r.choice([5, 6, 8])
        size = r.uniform(0.09, 0.14)
        for k in range(n):
            a = k / n * math.tau
            o = blob(size, (x + math.cos(a) * size * 1.1, y + math.sin(a) * size * 1.1, h), 1, 0.0, (1.4, 1.4, 0.4))
            parts.append(finish(o, petal, 0.9))
        parts.append(finish(blob(0.07, (x, y, h + 0.03), 1, 0), middle, 0.9))
    return parts


PROPS = {
    'tree_round': tree_round, 'tree_pine': tree_pine, 'tree_palm': tree_palm, 'tree_birch': tree_birch,
    'tree_cypress': tree_cypress, 'tree_blossom': tree_blossom, 'bush': bush, 'rock': rock,
    'mushroom': mushroom, 'flowers': flowers, 'cloud': cloud, 'balloon': balloon,
}


# Most triangles one copy may have; the game draws thousands of some of these.
BUDGET = {'flowers': 260, 'bush': 600, 'rock': 300, 'mushroom': 800, 'cloud': 1200, 'balloon': 500,
          'tree_palm': 1100, 'tree_cypress': 400}


LOD = 0.22  # far copies keep this share of the triangles


def decimate(o, budget):
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris <= budget:
        return
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = budget / tris
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='d')


def export(name, fn):
    reset()
    objs = []
    for i in range(VARIANTS):
        o = join(fn(random.Random(name + str(i))), f'{name}_{i}')
        decimate(o, BUDGET.get(name, 900))
        objs.append(o)
        # A simple copy for far away: the game swaps it in past a short distance.
        lod = o.copy()
        lod.data = o.data.copy()
        lod.name = f'{name}_{i}_lod'
        bpy.context.collection.objects.link(lod)
        decimate(lod, max(40, int(BUDGET.get(name, 900) * LOD)))
        objs.append(lod)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB',
                              export_apply=True, export_vertex_color='ACTIVE',
                              export_normals=True, export_texcoords=False, export_materials='EXPORT')
    return path


# The colours the game paints "tint" materials with. Keep in step with TINTS in src/world.js.
TINTS = {
    'tint_leaf': ['#3ddc2f', '#14b85a', '#a6e22e', '#ff9f1c', '#ff4f3a'],
    'tint_pine': ['#0fa88a', '#138a4e', '#1fbfa8', '#2e7d32'],
    'tint_frond': ['#4cd137', '#2ecc71', '#a3e635'],
    'tint_birch': ['#ffe600', '#c6f432', '#ffb400'],
    'tint_cypress': ['#0b7d3b', '#15965a', '#0e6e4f'],
    'tint_blossom': ['#ff6ec7', '#ff2d95', '#ffd1ec', '#c77dff'],
    'tint_bush': ['#2bd45a', '#18b04a', '#7ee03a'],
    'tint2_flower': ['#ff3d8b', '#ffe14d', '#ffffff', '#b16cff'],
    'tint_rock': ['#b9a7c9', '#c7b299', '#9fb4c8', '#d0c4d8'],
    'tint_cap': ['#ff2a3a', '#ff7a00', '#a855f7', '#2f80ff', '#ffcc00'],
    'tint_balloon': ['#ff2d55', '#ffcc00', '#00c2ff', '#7c4dff', '#00e676', '#ff6d00'],
    'tint_petal': ['#ffe600', '#ff4fa3', '#ffffff', '#a66bff', '#ff8a00'],
}


def hex_lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def paint(obj, k):
    """Give each tintable material on this object its own colour, as the game does."""
    for slot in obj.material_slots:
        m = slot.material
        if m and m.name.split('.')[0] in TINTS:
            pal = TINTS[m.name.split('.')[0]]
            c = m.copy()
            mix = next(n for n in c.node_tree.nodes if n.type == 'MIX')
            mix.inputs[6].default_value = (*hex_lin(pal[k % len(pal)]), 1)
            slot.material = c


def stage(path, rows, cam_loc, cam_rot, lens=30):
    """Builds the rows of props fresh (with game colours) and renders them."""
    reset()
    y = 0
    for row, gap in rows:
        x = 0
        for name in row:
            for i in range(VARIANTS):
                o = join(PROPS[name](random.Random(name + str(i))), f'{name}_{i}')
                decimate(o, BUDGET.get(name, 900))
                o.location = (x, y + (gap * 0.3 if i % 2 else 0), 14 if name == 'cloud' else 0)
                paint(o, i + len(name))
                x += gap
            x += gap * 0.6
        y += 13
    bpy.ops.mesh.primitive_plane_add(size=800, location=(40, 60, 0))
    finish(bpy.context.object, material('ground', (0.12, 0.55, 0.08), 0.9), 1)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1800, 900
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('sky')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.12, 0.42, 1.0, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.4  # dim fill: deep, high-contrast shadows
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(52), 0, math.radians(-40)))
    sun = bpy.context.object.data
    sun.energy = 4.2
    sun.angle = math.radians(0.5)  # small sun: hard shadow edges
    sun.color = (1, 0.94, 0.82)
    bpy.ops.object.camera_add(location=cam_loc, rotation=[math.radians(a) for a in cam_rot])
    bpy.context.object.data.lens = lens
    sc.camera = bpy.context.object
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def preview(path):
    base = path[:-4]
    if 'trees' in sys.argv or 'props' not in sys.argv:
      stage(base + '_trees.png',
          [(['tree_round', 'tree_blossom'], 7), (['tree_birch', 'tree_cypress'], 7), (['tree_pine', 'tree_palm'], 7.5)],
          (36, -40, 16), (74, 0, 0), 28)
    if 'props' in sys.argv or 'trees' not in sys.argv:
      stage(base + '_props.png',
          [(['bush', 'flowers'], 3.4), (['mushroom', 'rock'], 4.2), (['balloon'], 3.5), (['cloud'], 14)],
          (22, -24, 10), (72, 0, 0), 28)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = [a for a in sys.argv if a in PROPS]
    for name, fn in PROPS.items():
        if '--no-build' in sys.argv:
            break
        if not only or name in only:
            print('built', export(name, fn))
    if '--preview' in sys.argv:
        preview(sys.argv[sys.argv.index('--preview') + 1])
