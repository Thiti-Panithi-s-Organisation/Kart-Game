# Builds the five cart bodies in Blender and exports them as assets/karts.glb (one node per cart).
# Run:  blender -b -P art/build_karts.py     (or: python art/build_karts.py with the bpy module)
# Optional: --preview path.png renders a line-up with stand-in wheels and drivers.
#
# Positions below are written in GAME coordinates: x right, y up, z forwards (the kart's nose is +z).
# G() turns them into Blender's (x, -z, y); the glTF export turns them back.
# Wheels, flames, wings and the driver are added by the game (src/racer.js), because they move.

import bpy, bmesh, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets')


def G(x, y, z):
    return Vector((x, -z, y))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.35, metal=0.0, emit=0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def apply_mods(o):
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def smooth(o, angle=40):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    except Exception:
        bpy.ops.object.shade_smooth()
    o.select_set(False)
    return o


def finish(o, material, bevel=0.0, segs=3, subsurf=0, angle=40):
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = segs
        b.limit_method = 'ANGLE'
    if subsurf:
        s = o.modifiers.new('sub', 'SUBSURF')
        s.levels = subsurf
    apply_mods(o)
    o.data.materials.clear()
    o.data.materials.append(material)
    return smooth(o, angle)


def box(size, at, material, bevel=0.12, rot=(0, 0, 0), subsurf=0):
    """size and at in game coordinates (width x, height y, length z)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(*at))
    o = bpy.context.object
    o.scale = (size[0], size[2], size[1])
    o.rotation_euler = (rot[0], rot[2], rot[1])
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    return finish(o, material, bevel, 3, subsurf)


def ball(r, at, material, scale=(1, 1, 1), segs=24):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=G(*at), segments=segs, ring_count=segs // 2)
    o = bpy.context.object
    o.scale = (scale[0], scale[2], scale[1])
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, material, angle=180)


def tube(r1, r2, length, at, material, axis='z', verts=24, bevel=0.03):
    """A cylinder along a game axis."""
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=length, location=G(*at))
    o = bpy.context.object
    # Blender cones point along Blender Z (= game y). Turn them to the wanted game axis.
    if axis == 'z':
        o.rotation_euler = (math.pi / 2, 0, 0)  # towards Blender -Y = game +z
    elif axis == 'x':
        o.rotation_euler = (0, math.pi / 2, 0)
    bpy.ops.object.transform_apply(rotation=True)
    return finish(o, material, bevel, 2)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    return o


# Shared materials
def chrome():
    return mat('chrome', srgb('#d9dde6'), 0.15, 1.0)


def dark():
    return mat('dark_trim', srgb('#221d2e'), 0.5)


def glow(color, name):
    return mat(name, srgb(color), 0.3, 0, 2.0)


# --- The carts. Each returns its parts. seat: how high the driver sits (matches SEATS in racer.js).

def cart_tub():
    """Bubble Tub: a claw-foot bathtub with a rubber duck on the front."""
    enamel = mat('tub_enamel', srgb('#18b8ad'), 0.18)
    inner = mat('tub_inner', srgb('#fff6e6'), 0.25)
    gold = mat('tub_gold', srgb('#ffc93c'), 0.2, 1.0)
    duck = mat('duck', srgb('#ffd21f'), 0.3)
    beak = mat('beak', srgb('#ff7a1a'), 0.35)
    foam = mat('foam', srgb('#ffffff'), 0.6)
    parts = []
    # The tub: a rounded box, hollowed out, with a rolled rim.
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(0, 0.72, 0))
    t = bpy.context.object
    t.scale = (1.5, 2.6, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    bm = bmesh.new()
    bm.from_mesh(t.data)
    top = [f for f in bm.faces if f.normal.z > 0.9]
    bmesh.ops.inset_region(bm, faces=top, thickness=0.12)
    bmesh.ops.translate(bm, vec=(0, 0, -0.45), verts=list({v for f in top for v in f.verts}))
    for v in bm.verts:  # tapered: narrower at the bottom
        if v.co.z < 0.5:
            v.co.x *= 0.86
            v.co.y *= 0.92
    bm.to_mesh(t.data)
    bm.free()
    parts.append(finish(t, enamel, 0.1, 3, 1))
    parts.append(box((1.36, 0.08, 2.44), (0, 0.66, 0), inner, 0.03))
    for z in (-1.05, 1.05):  # rolled rim at both ends
        parts.append(tube(0.12, 0.12, 1.55, (0, 1.05, z), inner, 'x'))
    for x in (-0.76, 0.76):
        parts.append(tube(0.1, 0.1, 2.5, (x, 1.05, 0), inner, 'z'))
    # Golden claw feet
    for x in (-0.6, 0.6):
        for z in (-0.95, 0.95):
            parts.append(ball(0.17, (x, 0.32, z), gold, (1, 0.8, 1.3)))
    # Bubbles of foam spilling over the back
    for i, (x, y, z, r) in enumerate([(-0.4, 1.12, -0.9, 0.24), (0.1, 1.18, -1.0, 0.3), (0.5, 1.1, -0.85, 0.22), (0.25, 1.3, -0.75, 0.18), (-0.15, 1.28, -0.7, 0.16)]):
        parts.append(ball(r, (x, y, z), foam, segs=16))
    # The rubber duck hood ornament
    parts.append(ball(0.26, (0, 1.22, 1.08), duck, (1, 0.8, 1.3)))
    parts.append(ball(0.17, (0, 1.5, 1.22), duck))
    parts.append(ball(0.08, (0, 1.47, 1.42), beak, (1.2, 0.5, 1.2)))
    for x in (-0.08, 0.08):
        parts.append(ball(0.035, (x, 1.56, 1.36), dark(), segs=12))
    # Golden taps on the back rim
    parts.append(tube(0.06, 0.06, 0.4, (0, 1.25, -1.2), gold, 'x'))
    return parts, 0.0


def cart_pickle():
    """Pickle Rocket: a bumpy green rocket with fins and a big nozzle."""
    skin = mat('pickle_skin', srgb('#4fa82e'), 0.4)
    bump = mat('pickle_bump', srgb('#8fd14f'), 0.45)
    fin = mat('rocket_fin', srgb('#ffc21a'), 0.25)
    window = mat('window', srgb('#7fe3ff'), 0.05, 0, 0.4)
    parts = []
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=G(0, 0.72, 0.1), segments=32, ring_count=16)
    hull = bpy.context.object
    hull.scale = (0.66, 1.65, 0.58)
    bpy.ops.object.transform_apply(scale=True)
    for v in hull.data.vertices:  # a slightly crooked pickle
        v.co.z += 0.08 * math.sin(v.co.y * 1.4)
    parts.append(finish(hull, skin, angle=180))
    import random
    rnd = random.Random(3)
    for i in range(26):
        a = rnd.uniform(-1.2, 1.2)
        z = rnd.uniform(-1.3, 1.4)
        f = math.sqrt(max(0.05, 1 - (z - 0.1) ** 2 / 1.65 ** 2))
        x, y = math.sin(a) * 0.62 * f, 0.72 + math.cos(a) * 0.55 * f
        if y < 0.75:
            continue
        parts.append(ball(0.07, (x, y, z), bump, segs=10))
    # Fins
    for x, rot in ((-0.62, 0.5), (0.62, -0.5)):
        parts.append(box((0.08, 0.7, 0.75), (x, 0.95, -1.2), fin, 0.03, rot=(0, 0, rot)))
    parts.append(box((0.08, 0.85, 0.7), (0, 1.35, -1.2), fin, 0.03))
    # Nozzle and nose cone
    parts.append(tube(0.32, 0.42, 0.4, (0, 0.72, -1.72), chrome(), 'z'))
    parts.append(ball(0.2, (0, 0.95, 1.55), window, (1, 0.6, 1)))
    # Racing number disc on the sides
    for x in (-0.64, 0.64):
        parts.append(tube(0.24, 0.24, 0.04, (x, 0.85, 0.35), mat('disc', srgb('#ffffff'), 0.3), 'x'))
    return parts, 0.1


def cart_toast():
    """Turbo Toast: a thick slice of toast, golden on top, with butter and toast-slice spoilers."""
    crust = mat('crust', srgb('#a85f2a'), 0.6)
    bread = mat('bread', srgb('#f2c17a'), 0.55)
    butter = mat('butter', srgb('#ffe066'), 0.15)
    jam = mat('jam', srgb('#e8174b'), 0.1)
    parts = []
    parts.append(box((1.55, 0.42, 2.45), (0, 0.6, 0), crust, 0.2, subsurf=1))
    parts.append(box((1.32, 0.12, 2.2), (0, 0.84, 0), bread, 0.06))
    # Toasty grill marks
    for z in (-0.6, -0.1, 0.4, 0.9):
        parts.append(box((1.1, 0.03, 0.1), (0, 0.91, z), crust, 0.01))
    parts.append(box((0.55, 0.16, 0.55), (0.12, 0.98, 0.7), butter, 0.06, rot=(0, 0.4, 0)))
    parts.append(ball(0.22, (-0.3, 0.92, 0.1), jam, (1.3, 0.25, 1.1)))
    # Two slices of toast stood up at the back as wings
    for z in (-1.0, -1.28):
        parts.append(box((1.35, 0.85, 0.18), (0, 1.15, z), crust, 0.08, subsurf=1))
        parts.append(box((1.12, 0.66, 0.2), (0, 1.15, z), bread, 0.04))
    return parts, 0.05


def cart_muffin():
    """Mud Muffin: a blueberry muffin in a pleated paper cup, on monster wheels."""
    paper = mat('cup_paper', srgb('#ff5fa2'), 0.45)
    top = mat('muffin_top', srgb('#9b5a32'), 0.7)
    berry = mat('blueberry', srgb('#3b3fb8'), 0.2)
    sugar = mat('sugar', srgb('#ffffff'), 0.5)
    parts = []
    # Pleated cup: a cone with ridges pushed out.
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=0.68, radius2=1.0, depth=0.8, location=G(0, 0.78, 0))
    cup = bpy.context.object
    for v in cup.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.06 * (1 if int((a + math.pi) / (2 * math.pi) * 40) % 2 else -1)
        v.co.x *= k
        v.co.y *= k
    parts.append(finish(cup, paper, 0.02, 1, angle=25))
    # Muffin top, puffy and lumpy
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1.1, location=G(0, 1.18, 0))
    dome = bpy.context.object
    from mathutils import noise
    for v in dome.data.vertices:
        v.co += v.co.normalized() * noise.noise(v.co * 2.2) * 0.12
        v.co.z = max(v.co.z * 0.5, -0.05)
    parts.append(finish(dome, top, angle=180))
    import random
    rnd = random.Random(8)
    for i in range(14):
        a = rnd.uniform(0, math.tau)
        d = rnd.uniform(0.15, 0.85)
        y = 1.18 + 0.5 * math.sqrt(max(0, 1 - (d / 1.1) ** 2))
        parts.append(ball(0.11, (math.cos(a) * d, y, math.sin(a) * d), berry, segs=14))
    for i in range(30):
        a = rnd.uniform(0, math.tau)
        d = rnd.uniform(0.1, 0.9)
        y = 1.2 + 0.5 * math.sqrt(max(0, 1 - (d / 1.1) ** 2))
        parts.append(box((0.07, 0.05, 0.12), (math.cos(a) * d, y, math.sin(a) * d), sugar, 0.01, rot=(0, a, 0)))
    # Chunky axles for the monster wheels
    for z in (-0.85, 0.85):
        parts.append(tube(0.12, 0.12, 2.0, (0, 0.66, z), chrome(), 'x'))
    return parts, 0.35


def cart_sneaker():
    """Speedy Sneaker: a running shoe with a thick sole, laces and racing stripes."""
    sole = mat('sole', srgb('#ffffff'), 0.5)
    tread = mat('tread', srgb('#ff3d6e'), 0.6)
    upper = mat('upper', srgb('#2f7bff'), 0.35)
    stripe = mat('stripe', srgb('#ffd21f'), 0.3)
    lace = mat('lace', srgb('#ffffff'), 0.6)
    parts = []
    parts.append(box((1.35, 0.3, 2.85), (0, 0.42, 0.1), sole, 0.13, subsurf=1))
    parts.append(box((1.38, 0.08, 2.9), (0, 0.26, 0.1), tread, 0.04))
    # The upper: a smooth lump from heel to toe
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=G(0, 0.66, -0.2), segments=32, ring_count=16)
    up = bpy.context.object
    up.scale = (0.62, 1.35, 0.55)
    bpy.ops.object.transform_apply(scale=True)
    for v in up.data.vertices:
        v.co.z = max(v.co.z, -0.05)  # flat underside
        if v.co.y < -0.6:  # lower, rounder toe
            v.co.z *= 0.75
    parts.append(finish(up, upper, angle=180))
    parts.append(ball(0.58, (0, 0.6, 1.0), sole, (1.05, 0.62, 0.85)))  # toe cap
    parts.append(box((1.1, 0.55, 0.35), (0, 1.12, -1.15), upper, 0.14))  # heel collar
    parts.append(box((0.9, 0.3, 0.3), (0, 1.35, -1.25), tread, 0.12))  # heel tab
    for z in (0.15, 0.38, 0.6):
        parts.append(box((0.72, 0.06, 0.07), (0, 1.12 - z * 0.25, z), lace, 0.02, rot=(0.25, 0, 0)))
    for x in (-0.61, 0.61):  # racing stripes
        parts.append(box((0.04, 0.12, 1.3), (x, 0.75, -0.15), stripe, 0.02, rot=(0.35, 0, 0)))
    return parts, 0.05


CARTS = {'tub': cart_tub, 'pickle': cart_pickle, 'toast': cart_toast, 'muffin': cart_muffin, 'sneaker': cart_sneaker}
WHEEL = {'tub': 0.45, 'pickle': 0.4, 'toast': 0.42, 'muffin': 0.66, 'sneaker': 0.42}


def build():
    objs = []
    for name, fn in CARTS.items():
        parts, seat = fn()
        o = join(parts, f'cart_{name}')
        objs.append(o)
    return objs


def export(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    path = os.path.join(OUT, 'karts.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_apply=True,
                              export_normals=True, export_texcoords=False, export_materials='EXPORT')
    return path


def preview(objs, path):
    """Line-up with stand-in wheels and drivers, so the proportions can be judged."""
    tyre = mat('p_tyre', srgb('#221d2e'), 0.8)
    hub = mat('p_hub', srgb('#ffd21f'), 0.2, 1)
    blob = mat('p_driver', srgb('#b79ced'), 0.35)
    eye = mat('p_eye', srgb('#ffffff'), 0.2)
    seats = {'tub': 0, 'pickle': 0.1, 'toast': 0.05, 'muffin': 0.35, 'sneaker': 0.05}
    for i, o in enumerate(objs):
        name = o.name.split('_')[1]
        ox = (i - 2) * 3.4
        o.location = G(ox, 0, 0)
        w = WHEEL[name]
        for x, z in ((-0.9, 0.85), (0.9, 0.85), (-0.95, -0.85), (0.95, -0.85)):
            tube(w, w, 0.4, (ox + x, w, z), tyre, 'x', 32, 0.08)
            tube(w * 0.55, w * 0.55, 0.44, (ox + x, w, z), hub, 'x', 20, 0.02)
        s = seats[name]
        ball(0.55, (ox, 1.3 + s, -0.25), blob, (1, 1.2, 1))
        ball(0.24, (ox, 1.5 + s, 0.2), eye)
        ball(0.11, (ox, 1.5 + s, 0.4), dark(), segs=12)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    g = bpy.context.object
    g.data.materials.append(mat('p_ground', srgb('#ffffff'), 0.6))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1800, 760
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (*srgb('#5cc8ff'), 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.55
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(50), 0, math.radians(-30)))
    bpy.context.object.data.energy = 3.6
    bpy.context.object.data.angle = math.radians(1)
    # Three-quarter front view
    bpy.ops.object.camera_add(location=(3.5, -16.5, 6.5), rotation=(math.radians(70), 0, math.radians(12)))
    bpy.context.object.data.lens = 36
    sc.camera = bpy.context.object
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    reset()
    objs = build()
    print('built', export(objs))
    if '--preview' in sys.argv:
        preview(objs, sys.argv[sys.argv.index('--preview') + 1])
