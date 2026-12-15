"""
Blender で牌を立体に作り、自分の席から斜めに見た画像を書き出す。

  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/tiles/render3d.py -- [絵柄のフォルダ] [出力先] [牌の名前...]

- 絵柄は tools/tiles/make-tiles.ts が書き出した透明背景の PNG（既定 tools/tiles/out/faces/）
- 書き出すのは2種類（既定の出力先 tools/tiles/out/）
  - stand/：立てた牌を、自分の席から斜め上に見たもの（手牌用。牌の上面が見える）
  - flat/ ：寝かせた牌を、自分の席から斜めに見下ろしたもの（河・鳴き牌など卓の上の牌用。手前の側面が見える）
  - top/  ：寝かせた牌を真上から見たもの（卓を 3D で描くとき、牌の箱の上面に貼る。側面は CSS で描く）
- stand と flat は同じ角度で見るので、画像の縦横比は同じ（ASPECT。CSS の --tile-ratio）。top は TOP_ASPECT（--tile-top-ratio）
- 書き出す向きは環境変数 VIEWS で選べる（既定 stand,flat,top）

牌の本体は、白い表側と黄色い背側の2層を重ねた角の丸い箱。表面に絵柄の板を貼る。
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))

# 牌の寸法（表面の縦横比は絵柄と同じ 66:90）
W = 2.6
H = W * 90 / 66
D = 1.9  # 厚み
D_FRONT = 1.2  # 白い表側の厚み（残りが黄色い背側）
BEVEL = 0.3

# 見る角度：立てた牌は水平から 24° 上から、寝かせた牌は真上から 24° 手前に倒して見る
ANGLE = math.radians(24)
MARGIN = 0.03
PROJ_H = H * math.cos(ANGLE) + D * math.sin(ANGLE)
ASPECT = (PROJ_H + 2 * MARGIN) / (W + 2 * MARGIN)
TOP_ASPECT = (H + 2 * MARGIN) / (W + 2 * MARGIN)
OUT_W = 200

TILES = [f"{s}{i}" for s in "mps" for i in range(10)] + [f"z{i}" for i in range(1, 8)]


def srgb(hex_color):
    """#rrggbb をシェーダーの色（リニア）に直す"""
    out = []
    for i in (1, 3, 5):
        c = int(hex_color[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def principled(name, color, roughness, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.15
    return mat


def decal_material(image):
    mat = bpy.data.materials.new("face")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Cubic"
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.35
    # 彫った溝に色を流し込んだように、絵柄の縁をわずかに沈ませる
    bump = nodes.new("ShaderNodeBump")
    bump.invert = True
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.02
    links.new(tex.outputs["Alpha"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def rounded_box(name, size, center, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width = BEVEL
    mod.segments = 8
    mod.harden_normals = True
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj


def build_tile(face_image):
    """立てた牌（表面が -Y、絵柄の上が +Z）を作り、全部をまとめた空のオブジェクトを返す"""
    ivory = principled("ivory", "#f6f1e3", 0.28, coat=0.35)
    back = principled("back", "#f5c842", 0.32, coat=0.35)
    front = rounded_box("front", (W, D_FRONT, H), (0, -D / 2 + D_FRONT / 2, 0), ivory)
    rear = rounded_box("rear", (W, D - D_FRONT, H), (0, -D / 2 + D_FRONT + (D - D_FRONT) / 2, 0), back)

    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -D / 2 - 0.002, 0), rotation=(math.pi / 2, 0, 0))
    decal = bpy.context.active_object
    decal.name = "decal"
    decal.scale = (W, H, 1)
    decal.data.materials.append(decal_material(face_image))

    root = bpy.data.objects.new("tile", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in (front, rear, decal):
        obj.parent = root
    return root


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"
    scene.render.film_transparent = True
    scene.render.resolution_x = OUT_W
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.compression = 90
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"

    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
    scene.world = world

    # 主な光：左上の手前から（卓の上の照明）
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 2.6
    sun.angle = math.radians(12)
    sun_obj = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = Vector((0.35, 0.8, -1.2)).to_track_quat("-Z", "Y").to_euler()

    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam_obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def place_camera(cam_obj, view):
    dist = 20
    scene = bpy.context.scene
    aspect = TOP_ASPECT if view == "top" else ASPECT
    scene.render.resolution_y = round(OUT_W * aspect)
    cam_obj.data.ortho_scale = (W + 2 * MARGIN) * aspect
    if view == "top":
        # 寝かせた牌を真上から見る
        cam_obj.location = (0, 0, dist)
        cam_obj.rotation_euler = (0, 0, 0)
    elif view == "stand":
        # 立てた牌を、水平から ANGLE だけ上から見る
        cam_obj.location = (0, -dist * math.cos(ANGLE), dist * math.sin(ANGLE))
        cam_obj.rotation_euler = (math.pi / 2 - ANGLE, 0, 0)
    else:
        # 寝かせた牌を、真上から ANGLE だけ手前に倒して見る
        cam_obj.location = (0, -dist * math.sin(ANGLE), dist * math.cos(ANGLE))
        cam_obj.rotation_euler = (ANGLE, 0, 0)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    faces = os.path.abspath(args[0]) if len(args) > 0 else os.path.join(HERE, "out", "faces")
    out = os.path.abspath(args[1]) if len(args) > 1 else os.path.join(HERE, "out")
    names = args[2:] or TILES

    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = setup_scene()
    image = bpy.data.images.load(os.path.join(faces, f"{names[0]}.png"))
    image.alpha_mode = "STRAIGHT"
    root = build_tile(image)

    views = os.environ.get("VIEWS", "stand,flat,top").split(",")
    for view in views:
        os.makedirs(os.path.join(out, view), exist_ok=True)
        # 寝かせるときは X 軸で -90° 回す（表面が上、絵柄の上が奥）
        root.rotation_euler = (0, 0, 0) if view == "stand" else (-math.pi / 2, 0, 0)
        place_camera(cam, view)
        for name in names:
            image.filepath = os.path.join(faces, f"{name}.png")
            image.reload()
            bpy.context.scene.render.filepath = os.path.join(out, view, f"{name}.png")
            bpy.ops.render.render(write_still=True)
    print(f"RENDERED {len(names)} tiles x {len(views)} views, aspect {ASPECT:.4f}, top {TOP_ASPECT:.4f}")


main()
