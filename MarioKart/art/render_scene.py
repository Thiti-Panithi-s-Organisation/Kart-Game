# Renders a piece of the real game world in Blender, for good-looking stills.
# The .glb comes from exporting the running game's scene (see README, "Hero renders").
#
#   python art/render_scene.py scene.glb out.png --cam X,Y,Z --look X,Y,Z [--hole CX,CZ,TX,TZ,ALONG,ACROSS]
#
# Positions are in GAME coordinates (x, y up, z). --hole cuts a canyon out of the ground,
# which the game does in a shader that does not export.

import bpy, math, sys
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
src, out = args[0], args[1]
opt = {args[i][2:]: [float(v) for v in args[i + 1].split(',')] for i in range(2, len(args) - 1, 2)}
G = lambda x, y, z: Vector((x, -z, y))  # game to Blender


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

if 'hole' in opt:
    cx, cz, tx, tz, along, across = opt['hole']
    ground = next((o for o in bpy.data.objects if o.name.startswith('ground')), None)
    if ground:
        bpy.ops.mesh.primitive_cube_add(size=1, location=G(cx, -40, cz))
        cutter = bpy.context.object
        cutter.scale = (across * 2, along * 2, 120)  # Blender x = across, y = along the road
        cutter.rotation_euler.z = -math.atan2(tx, tz)
        bpy.context.view_layer.objects.active = ground
        mod = ground.modifiers.new('hole', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = cutter
        mod.solver = 'EXACT'
        bpy.ops.object.modifier_apply(modifier='hole')
        bpy.data.objects.remove(cutter)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = int(opt.get('samples', [64])[0])
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'

# Sky: deep blue overhead, warm near the horizon, like the game's canyon sky.
w = bpy.data.worlds.new('sky')
sc.world = w
w.use_nodes = True
nt = w.node_tree
coord = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.0
ramp.color_ramp.elements[0].color = (*srgb('#ffe2b8'), 1)
ramp.color_ramp.elements[1].position = 0.45
ramp.color_ramp.elements[1].color = (*srgb('#0b5cf0'), 1)
mid = ramp.color_ramp.elements.new(0.12)
mid.color = (*srgb('#41b7ff'), 1)
nt.links.new(coord.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], nt.nodes['Background'].inputs['Color'])
nt.nodes['Background'].inputs['Strength'].default_value = 0.7

# Hard, warm sun from the same direction as in the game: bold shadows.
sun_dir = G(32, 40, -26).normalized()
bpy.ops.object.light_add(type='SUN')
sun = bpy.context.object
sun.rotation_euler = sun_dir.to_track_quat('Z', 'Y').to_euler()
sun.data.energy = 4.5
sun.data.angle = math.radians(0.8)
sun.data.color = (1, 0.94, 0.84)

bpy.ops.object.camera_add(location=G(*opt['cam']))
cam = bpy.context.object
cam.data.lens = opt.get('lens', [26])[0]
cam.data.clip_end = 3000
target = bpy.data.objects.new('target', None)
target.location = G(*opt['look'])
sc.collection.objects.link(target)
track = cam.constraints.new('TRACK_TO')
track.target = target
sc.camera = cam
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
