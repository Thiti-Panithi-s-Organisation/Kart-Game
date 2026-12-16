# Builds the vehicle bodies in Blender and exports them as assets/karts.glb (one node per vehicle).
# Run:  blender -b -P art/build_karts.py     (or: python art/build_karts.py with the bpy module)
# Optional: --preview path.png renders a line-up with stand-in wheels and drivers.
#
# Positions below are written in GAME coordinates: x right, y up, z forwards (the kart's nose is +z).
# G() turns them into Blender's (x, -z, y); the glTF export turns them back.
# Wheels, engine, glider and the driver are added by the game (src/racer.js): they move, or are
# chosen separately in the garage. LAYOUT below must match VEHICLES in src/racer.js.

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



def paint(name, color, rough=0.28):
    return mat(name, srgb(color), rough, 0.1)


def frame_tube(a, b, r, material, verts=12):
    """A round bar from game point a to game point b."""
    a, b = G(*a), G(*b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.object.transform_apply(rotation=True)
    return finish(o, material, 0, angle=60)


def seat(at, material, back=True):
    parts = [box((0.8, 0.16, 0.7), at, material, 0.07)]
    if back:
        parts.append(box((0.8, 0.75, 0.16), (at[0], at[1] + 0.4, at[2] - 0.38), material, 0.07, rot=(-0.2, 0, 0)))
    return parts


# --- The vehicles. Each returns its parts.

def go_kart():
    """Go-Kart: an open tube frame, side pods and a bumper all round. Low and light."""
    red = paint('kart_red', '#ff3d4a')
    white = paint('kart_white', '#fff6e6')
    parts = [box((1.15, 0.1, 2.5), (0, 0.32, 0), dark(), 0.04)]  # floor pan
    parts.append(box((1.0, 0.34, 0.7), (0, 0.52, 1.0), red, 0.15, subsurf=1))  # nose
    for x in (-0.68, 0.68):
        parts.append(box((0.34, 0.3, 1.2), (x, 0.48, 0.05), red, 0.12, subsurf=1))  # side pods
        parts.append(box((0.08, 0.06, 1.0), (x * 1.05, 0.66, 0.05), white, 0.02))  # stripe
    parts.append(frame_tube((-0.9, 0.38, 1.4), (0.9, 0.38, 1.4), 0.06, chrome()))  # front bumper
    parts.append(frame_tube((-0.95, 0.4, -1.3), (0.95, 0.4, -1.3), 0.07, chrome()))  # rear bumper
    parts += seat((0, 0.45, -0.3), dark())
    parts.append(frame_tube((0, 0.55, 0.75), (0, 0.95, 0.45), 0.04, dark()))  # steering column
    bpy.ops.mesh.primitive_torus_add(major_radius=0.2, minor_radius=0.035, location=G(0, 0.98, 0.42),
                                     rotation=(math.radians(60), 0, 0))
    parts.append(finish(bpy.context.object, dark(), angle=180))
    parts.append(tube(0.17, 0.17, 0.05, (0, 0.68, 1.36), white, 'z'))  # number plate
    return parts


def motorbike():
    """Motorbike: tank, saddle, a fairing and a long fork. Two wheels, one behind the other."""
    blue = paint('moto_blue', '#2f6bff')
    yellow = paint('moto_yellow', '#ffd21f')
    parts = []
    parts.append(ball(0.42, (0, 0.95, 0.35), blue, (0.75, 0.6, 1.3)))  # tank
    parts.append(box((0.42, 0.14, 0.9), (0, 0.98, -0.45), dark(), 0.07, subsurf=1))  # saddle
    parts.append(box((0.34, 0.42, 0.9), (0, 0.66, -0.15), dark(), 0.1))  # engine block
    for z in (-0.35, -0.15, 0.05):
        parts.append(box((0.44, 0.05, 0.12), (0, 0.66, z), chrome(), 0.02))  # cooling fins
    # Fairing: a rounded nose with a little windscreen
    parts.append(ball(0.42, (0, 1.05, 0.95), yellow, (0.8, 0.85, 0.75)))
    parts.append(box((0.5, 0.35, 0.06), (0, 1.45, 0.95), mat('screen', srgb('#9fe8ff'), 0.05), 0.02, rot=(-0.5, 0, 0)))
    parts.append(ball(0.1, (0, 1.05, 1.28), glow('#fff2b0', 'headlight')))
    # Fork down to the front wheel, swingarm back to the rear one
    for x in (-0.16, 0.16):
        parts.append(frame_tube((x, 1.2, 0.95), (x, 0.5, 1.12), 0.045, chrome()))
        parts.append(frame_tube((x, 0.6, -0.4), (x, 0.5, -1.0), 0.05, dark()))
    parts.append(frame_tube((-0.45, 1.35, 0.85), (0.45, 1.35, 0.85), 0.035, dark()))  # handlebars
    parts.append(box((0.38, 0.08, 0.6), (0, 0.98, -1.05), blue, 0.04, rot=(0.25, 0, 0)))  # rear fender
    parts.append(box((0.36, 0.06, 0.45), (0, 1.02, 1.12), blue, 0.03, rot=(-0.2, 0, 0)))  # front fender
    return parts


def muscle_car():
    """Muscle Car: long bonnet with a scoop, fat haunches, a spoiler. Open top, so you can see the driver."""
    orange = paint('muscle_orange', '#ff7a1a', 0.2)
    black = paint('muscle_stripe', '#1a1626', 0.25)
    parts = []
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(0, 0.72, 0))
    b = bpy.context.object
    b.scale = (1.75, 3.2, 0.55)
    bpy.ops.object.transform_apply(scale=True)
    bm = bmesh.new()
    bm.from_mesh(b.data)
    for v in bm.verts:  # wedge: lower at the nose
        if v.co.y < 0 and v.co.z > 0:
            v.co.z -= 0.12
    top = [f for f in bm.faces if f.normal.z > 0.9]
    bmesh.ops.inset_region(bm, faces=top, thickness=0.14)
    cockpit = [v for f in top for v in f.verts if -0.75 < v.co.y < 0.55]
    bm.to_mesh(b.data)
    bm.free()
    parts.append(finish(b, orange, 0.12, 3, 1))
    parts.append(box((1.3, 0.3, 1.0), (0, 0.95, -0.2), dark(), 0.1))  # cockpit tub
    for x in (-0.25, 0.25):
        parts.append(box((0.18, 0.02, 3.1), (x, 1.0, 0), black, 0.01))  # racing stripes
    parts.append(box((0.5, 0.18, 0.6), (0, 1.07, 0.85), dark(), 0.08))  # bonnet scoop
    parts.append(box((1.4, 0.4, 0.05), (0, 1.22, 0.38), mat('screen', srgb('#9fe8ff'), 0.05), 0.02, rot=(-0.45, 0, 0)))
    parts.append(box((1.7, 0.06, 0.35), (0, 1.3, -1.5), orange, 0.03))  # spoiler
    for x in (-0.7, 0.7):
        parts.append(box((0.06, 0.3, 0.12), (x, 1.15, -1.5), dark(), 0.02))
    for x in (-0.6, 0.6):
        parts.append(ball(0.12, (x, 0.8, 1.6), glow('#fff2b0', 'headlight'), (1, 0.7, 0.4)))
        parts.append(ball(0.1, (x, 0.85, -1.62), glow('#ff2848', 'taillight'), (1.2, 0.6, 0.3)))
    parts.append(box((1.6, 0.18, 0.12), (0, 0.55, 1.62), chrome(), 0.05))  # bumper
    return parts


def monster_truck():
    """Monster Truck: a pickup on stilts, with a roll cage instead of a roof and a big push bar."""
    green = paint('truck_green', '#3ecf5a', 0.3)
    parts = []
    parts.append(box((1.6, 0.25, 2.9), (0, 0.95, 0), dark(), 0.06))  # chassis
    parts.append(box((1.75, 0.55, 1.3), (0, 1.35, 0.75), green, 0.15, subsurf=1))  # bonnet and cab
    parts.append(box((1.75, 0.5, 1.3), (0, 1.3, -0.85), green, 0.1))  # bed
    parts.append(box((1.45, 0.1, 1.1), (0, 1.52, -0.85), dark(), 0.03))  # bed floor
    for x in (-0.6, 0.6):
        parts.append(frame_tube((x, 1.6, 0.2), (x, 2.4, -0.1), 0.06, chrome()))  # roll cage
        parts.append(frame_tube((x, 1.55, -0.6), (x, 2.4, -0.3), 0.06, chrome()))
    parts.append(frame_tube((-0.6, 2.4, -0.1), (0.6, 2.4, -0.1), 0.06, chrome()))
    parts.append(frame_tube((-0.6, 2.4, -0.3), (0.6, 2.4, -0.3), 0.06, chrome()))
    parts.append(box((1.95, 0.35, 0.18), (0, 1.0, 1.55), chrome(), 0.08))  # push bar
    for x in (-0.55, -0.2, 0.2, 0.55):
        parts.append(ball(0.1, (x, 2.47, -0.05), glow('#fff2b0', 'roof_light'), (1, 0.8, 0.6)))
    # Shocks down to the axles
    for x in (-0.75, 0.75):
        for z in (-1.0, 1.0):
            parts.append(frame_tube((x, 1.0, z), (x * 1.25, 0.75, z), 0.08, mat('shock', srgb('#ffd21f'), 0.3, 0.6)))
    return parts


def race_car():
    """Race Car: an open-wheel single seater. Needle nose, front and rear wings, side pods."""
    red = paint('race_red', '#e8174b', 0.18)
    white = paint('race_white', '#ffffff', 0.25)
    parts = []
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=G(0, 0.5, 0.2), segments=32, ring_count=16)
    tub = bpy.context.object
    tub.scale = (0.4, 1.9, 0.3)
    bpy.ops.object.transform_apply(scale=True)
    parts.append(finish(tub, red, angle=180))
    parts.append(box((0.4, 0.28, 1.2), (-0.55, 0.5, -0.3), red, 0.12, subsurf=1))  # side pods
    parts.append(box((0.4, 0.28, 1.2), (0.55, 0.5, -0.3), red, 0.12, subsurf=1))
    parts.append(box((1.9, 0.06, 0.45), (0, 0.28, 1.95), white, 0.02))  # front wing
    for x in (-0.95, 0.95):
        parts.append(box((0.05, 0.25, 0.5), (x, 0.36, 1.95), red, 0.02))
    parts.append(box((1.5, 0.08, 0.42), (0, 1.35, -1.55), white, 0.03))  # rear wing
    for x in (-0.6, 0.6):
        parts.append(box((0.06, 0.75, 0.5), (x, 1.0, -1.5), red, 0.03))
    parts.append(box((0.38, 0.45, 0.7), (0, 0.95, -0.85), red, 0.15, subsurf=1))  # air box behind the driver
    parts.append(box((0.55, 0.06, 0.9), (0, 0.72, 0.1), dark(), 0.03))  # cockpit rim
    parts.append(tube(0.15, 0.15, 0.03, (0.42, 0.56, 1.0), white, 'x'))  # number
    return parts


def dune_buggy():
    """Dune Buggy: a roll cage over a small tub, a spare wheel and a light bar."""
    sand = paint('buggy_yellow', '#ffc21a', 0.35)
    cage = paint('buggy_cage', '#ff5fa2', 0.3)
    parts = []
    parts.append(box((1.3, 0.4, 2.3), (0, 0.85, 0), sand, 0.18, subsurf=1))  # tub
    parts.append(box((1.0, 0.12, 1.3), (0, 1.03, -0.15), dark(), 0.04))
    parts.append(box((1.1, 0.3, 0.6), (0, 0.85, 1.25), sand, 0.12, rot=(0.35, 0, 0)))  # sloped nose
    corners = [(-0.6, 1.0, 0.6), (0.6, 1.0, 0.6), (-0.6, 1.0, -0.95), (0.6, 1.0, -0.95)]
    tops = [(-0.5, 2.15, 0.25), (0.5, 2.15, 0.25), (-0.5, 2.15, -0.75), (0.5, 2.15, -0.75)]
    for a, b in zip(corners, tops):
        parts.append(frame_tube(a, b, 0.06, cage))
    for a, b in ((0, 1), (2, 3), (0, 2), (1, 3)):
        parts.append(frame_tube(tops[a], tops[b], 0.06, cage))
    for x in (-0.35, -0.12, 0.12, 0.35):
        parts.append(ball(0.08, (x, 2.24, 0.25), glow('#fff2b0', 'light_bar'), (1, 0.8, 0.5)))
    # Spare tyre on the back
    bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.13, location=G(0, 1.25, -1.25),
                                     rotation=(math.radians(90), 0, 0))
    parts.append(finish(bpy.context.object, mat('p_tyre', srgb('#221d2e'), 0.85), angle=180))
    return parts


VEHICLES = {'kart': go_kart, 'moto': motorbike, 'muscle': muscle_car, 'truck': monster_truck,
            'racer': race_car, 'buggy': dune_buggy}
# Wheels for the preview only: [x, z, radius]. The game has its own copy in src/racer.js.
LAYOUT = {
    'kart': [(-0.82, 0.95, 0.34), (0.82, 0.95, 0.34), (-0.88, -0.9, 0.4), (0.88, -0.9, 0.4)],
    'moto': [(0, 1.15, 0.5), (0, -1.05, 0.5)],
    'muscle': [(-0.9, 1.05, 0.45), (0.9, 1.05, 0.45), (-0.92, -1.05, 0.48), (0.92, -1.05, 0.48)],
    'truck': [(-1.15, 1.0, 0.75), (1.15, 1.0, 0.75), (-1.15, -1.0, 0.75), (1.15, -1.0, 0.75)],
    'racer': [(-0.95, 1.2, 0.38), (0.95, 1.2, 0.38), (-0.98, -1.0, 0.46), (0.98, -1.0, 0.46)],
    'buggy': [(-0.95, 1.0, 0.55), (0.95, 1.0, 0.55), (-0.98, -0.95, 0.58), (0.98, -0.95, 0.58)],
}
SEAT = {'kart': (-0.45, -0.3), 'moto': (0.05, -0.35), 'muscle': (-0.15, -0.2), 'truck': (0.55, -0.2),
        'racer': (-0.4, -0.25), 'buggy': (0.05, -0.2)}  # driver height change and z


def build():
    objs = []
    for name, fn in VEHICLES.items():
        objs.append(join(fn(), f'cart_{name}'))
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
    for i, o in enumerate(objs):
        name = o.name.split('_')[1]
        ox = (i - (len(objs) - 1) / 2) * 3.6
        o.location = G(ox, 0, 0)
        for x, z, w in LAYOUT[name]:
            tube(w, w, 0.4, (ox + x, w, z), tyre, 'x', 32, 0.08)
            tube(w * 0.55, w * 0.55, 0.44, (ox + x, w, z), hub, 'x', 20, 0.02)
        s, dz = SEAT[name]
        ball(0.55, (ox, 1.3 + s, dz), blob, (1, 1.2, 1))
        ball(0.24, (ox, 1.5 + s, dz + 0.45), eye)
        ball(0.11, (ox, 1.5 + s, dz + 0.65), dark(), segs=12)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    g = bpy.context.object
    g.data.materials.append(mat('p_ground', srgb('#ffffff'), 0.6))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 2000, 640
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (*srgb('#5cc8ff'), 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.55
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(50), 0, math.radians(-30)))
    bpy.context.object.data.energy = 3.6
    bpy.context.object.data.angle = math.radians(1)
    bpy.ops.object.camera_add(location=(4, -21, 7.5), rotation=(math.radians(72), 0, math.radians(10)))
    bpy.context.object.data.lens = 34
    sc.camera = bpy.context.object
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    reset()
    objs = build()
    print('built', export(objs))
    if '--preview' in sys.argv:
        preview(objs, sys.argv[sys.argv.index('--preview') + 1])
