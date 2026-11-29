"""Geometry for the wardrobe edition, built in the source head's coordinates."""
import math

import bpy
from mathutils import Vector


def mesh_object(name, verts, faces, material):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    result = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(result)
    data.materials.append(material)
    for face in data.polygons:
        face.use_smooth = True
    return result


def bead(name, center, scale, material, facets=False):
    if facets:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=center)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    for v in obj.data.vertices:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    for f in obj.data.polygons:
        f.use_smooth = not facets
    return obj


def profile_points(count, center, rx, rz, y_curve=lambda _x: 0.0):
    for i in range(count):
        angle = i * math.tau / count
        x = math.cos(angle) * rx
        yield center + Vector((x, y_curve(x), math.sin(angle) * rz))


# Each profile has a different crown volume, front peak and construction detail.
CAPS = {
    "beret": (0.11, 0.060, 0.00, 0.04, "button"),
    "watch": (0.025, 0.042, 0.00, 0.00, "double"),
    "rally": (0.052, 0.047, 0.51, 0.00, "stripe"),
    "dock": (0.038, 0.018, 0.24, 0.00, "rope"),
    "newsboy": (0.16, 0.052, 0.24, -0.025, "button"),
    "court": (0.027, 0.032, 0.61, 0.00, "double"),
    "alpine": (0.057, 0.22, 0.22, -0.04, "rope"),
    "night": (0.012, 0.43, 0.00, 0.06, "puff"),
    "petal": (0.078, 0.17, 0.00, 0.03, "petal"),
    "atelier": (0.075, 0.098, 0.14, -0.045, "stripe"),
    "parade": (0.11, 0.34, 0.33, 0.00, "medal"),
}


def make_hats(edition, center, surfaces, material, join, make_shell):
    fabric = material("AccFelt", (0.20, 0.17, 0.22), rough=0.93, metal=0, coat=0)
    binding = material("AccFeltBinding", (0.08, 0.062, 0.079), rough=0.83, metal=0, coat=0)
    piping = material("AccFeltPiping", (0.76, 0.58, 0.32), rough=0.58, metal=0.09, coat=0.10)

    for product in edition.values():
        group, style = product["group"], product["profile"]
        profile = CAPS[style]
        detail = profile[-1]
        body, tip, fore = make_shell(group + "Felt", center, surfaces, fabric, binding, piping, profile=profile)
        parts = [body]
        if detail in {"button", "puff"}:
            size = (0.065, 0.060, 0.032) if detail == "button" else (0.116, 0.114, 0.116)
            top = tip + Vector((0, 0, size[2] - 0.017))
            ornament = bead(group + detail, top, size, binding)
            ornament.shape_key_add(name="Basis", from_mix=False)
            soft = ornament.shape_key_add(name="clothSettle", from_mix=False)
            for vertex in soft.data:
                vertex.co.z += 0.063
            parts.append(ornament)
        elif detail in {"petal", "medal"}:
            for i in range(5 if detail == "petal" else 1):
                angle = i * math.tau / 5
                delta = Vector((math.cos(angle) * 0.052, -0.009, math.sin(angle) * 0.052 + 0.04))
                parts.append(bead(group + "Badge", fore + delta, (0.038, 0.022, 0.038), piping, facets=detail=="medal"))
        join(group, parts)
    return [product["group"] for product in edition.values()]


def make_frames(edition, xcenter, depth, zcenter, ear, tube, join, frame, lens_clear, lens_tint):
    for item in edition.values():
        group = item["group"]
        rx, rz = item["size"]
        a, b, taper, sweep = item["profile"]
        rim = item["rim"]
        parts = []
        for side in (-1, 1):
            polygon = item.get("polygon")
            if polygon:
                angles = [i * math.tau / polygon for i in range(polygon)]
            else:
                angles = [i * math.tau / 48 for i in range(48)]
            outline = []
            for theta in angles:
                c, s = math.cos(theta), math.sin(theta)
                x = side * (xcenter + math.copysign(abs(c) ** a, c) * (rx + taper * s))
                y = depth - 0.026 + 0.19 * abs(x) ** 2
                z = zcenter + math.copysign(abs(s) ** b, s) * rz + sweep * c
                outline.append(Vector((x, y, z)))
            # Interpolated polygon bezels keep crisp corners and a proper lens seat.
            if polygon:
                outline = [p.lerp(outline[(i+1) % polygon], j/6) for i,p in enumerate(outline) for j in range(6)]
            parts.append(tube(group + "Rim", outline, rim, segs=10, mat=frame, closed=True, fixed_up=Vector((0, -1, 0))))
            center = sum(outline, Vector()) / len(outline) + Vector((0, 0.010, 0))
            lens_faces = [(0, 1+i, 1+(i+1) % len(outline)) for i in range(len(outline))]
            if side > 0:
                lens_faces = [tuple(reversed(face)) for face in lens_faces]
            parts.append(mesh_object(group + "Lens", [center] + [p.lerp(center, 0.025) for p in outline],
                                     lens_faces, lens_tint if item.get("lens") else lens_clear))
            hinge = outline[0]
            control = [hinge, Vector((side*0.73, -1.15, hinge.z+0.04)),
                       Vector((side*(ear.x+0.080), ear.y, ear.z+0.075)),
                       Vector((side*(ear.x+0.046), ear.y+0.17, ear.z-0.043))]
            arms = [p.lerp(q, i/10) for p,q in zip(control,control[1:]) for i in range(10)] + control[-1:]
            parts.append(tube(group + f"Arm_{side}", arms, lambda t: rim * (0.9 - 0.40*t), segs=8, mat=frame))
        bridge = [Vector((i * 0.015, depth - 0.024, zcenter + 0.025 + 0.047*math.cos(i*math.pi/16))) for i in range(-8, 9)]
        parts.append(tube(group + "Bridge", bridge, rim * 0.78, segs=10, mat=frame))
        if item.get("double"):
            parts.append(tube(group + "BrowRail", [p + Vector((0,0,0.071)) for p in bridge], rim*0.61, segs=9, mat=frame))
        join(group, parts)
    return [v["group"] for v in edition.values()]


def make_jewelry(edition, ear, front, tube, material, join, metal, pearl, mount):
    for item in edition.values():
        group, style = item["group"], item["profile"]
        hex_value = item["color"].lstrip('#')
        rgb = tuple((int(hex_value[i:i+2],16)/255)**2.2 for i in (0,2,4))
        enamel = material(group + "Enamel", rgb, rough=0.25, metal=0.16, coat=0.42)
        parts = []
        for side in (-1, 1):
            x = side * (ear.x + 0.026)
            z = ear.z + 0.05
            stud = front(x, z, 0.061)
            parts.append(mount(group + "Seat", x, z, front, metal, mesh_object))
            drop = stud + Vector((side * 0.032, -0.033, -0.145))
            parts.append(bead(group + "Setting", stud, (0.042, 0.028, 0.041), metal))
            if style in {"onyx", "saturn"}:
                stone = stud + Vector((0, -0.064 if style == "saturn" else -0.025, 0))
                if style == "saturn":
                    parts.append(tube(group + "Stem", [stud, stone], 0.017, segs=8, mat=metal))
                parts.append(bead(group + "Stone", stone, (0.051, 0.031, 0.055), enamel, style == "onyx"))
                if style == "saturn":
                    angle = side * 0.50
                    points = [stone + Vector((p.x*math.cos(angle)-p.z*math.sin(angle), p.y, p.x*math.sin(angle)+p.z*math.cos(angle)))
                              for p in profile_points(24, Vector(), 0.088, 0.026)]
                    parts.append(tube(group + "Ring", points, 0.012, segs=7, mat=metal, closed=True))
                continue
            landing = {"pearl": 0.071, "prism": 0.091, "chain": 0.067, "moon": 0.066,
                       "ribbon": 0.022, "fan": 0.009, "pin": 0.096, "chime": 0.040}[style]
            connector = [stud + Vector((0,-0.022,-0.02)), drop + Vector((0,0,landing))]
            if style == "chime":
                parts.append(tube(group + "ChimeRail",
                                  [drop + Vector((x,0,0.043)) for x in (-0.050,0,0.050)],
                                  0.011, segs=8, mat=metal))
            parts.append(tube(group + "Connector", connector, 0.012, segs=8, mat=metal))
            if style in {"pearl", "prism"}:
                parts.append(bead(group + "Drop", drop, (0.064, 0.057, 0.078 if style == "pearl" else 0.11),
                                  pearl if style == "pearl" else enamel, style == "prism"))
            elif style == "chain":
                for n in range(3):
                    c = drop + Vector((0,0,-0.070*n))
                    parts.append(tube(group + "Link", list(profile_points(20,c,0.045 if n != 1 else 0.024,0.063)),
                                      0.013,segs=8,mat=metal,closed=True))
            elif style == "moon":
                points = [drop + Vector((math.cos(t)*0.073,0,math.sin(t)*0.095)) for t in (0.60+i*4.9/24 for i in range(25))]
                parts.append(tube(group + "Crescent", points, lambda t:0.008+0.019*math.sin(math.pi*t),segs=9,mat=metal))
            elif style == "ribbon":
                for direction in (-1,1):
                    center = drop + Vector((direction*0.047,0,0.013))
                    parts.append(tube(group + "Loop", list(profile_points(24,center,0.051,0.037)),
                                      0.018,segs=8,mat=enamel,closed=True))
                parts.append(bead(group + "Knot", drop, (0.032,0.029,0.032), metal))
            elif style == "fan":
                outline = [drop+Vector((math.sin(a)*0.10,0,-math.cos(a)*0.107)) for a in (-0.95+i*1.90/16 for i in range(17))]
                verts = [drop]+outline
                parts.append(mesh_object(group+"Fan", verts, [(0,i,i+1) for i in range(1,len(verts)-1)],enamel))
                for p in outline[::4]:
                    parts.append(tube(group+"FanRib",[drop+Vector((0,-0.008,0)),p+Vector((0,-0.008,0))],0.009,segs=6,mat=metal))
            elif style == "pin":
                points = list(profile_points(26, drop, 0.047, 0.112))
                parts.append(tube(group + "Pin", points[:-2],0.013,segs=8,mat=metal))
                parts.append(bead(group + "Clasp",drop+Vector((0,-0.008,0.098)),(0.040,0.032,0.022),enamel))
            elif style == "chime":
                for n, height in enumerate((0.08,0.135,0.101)):
                    start = drop + Vector(((n-1)*0.045,0,0.043))
                    parts.append(tube(group+"Chime",[start,start+Vector((0,0,-height))],0.015,segs=8,mat=metal))
                    parts.append(bead(group+"ChimeTip",start+Vector((0,0,-height)),(0.020,0.020,0.023),enamel))
        join(group, parts)
    return [v["group"] for v in edition.values()]
