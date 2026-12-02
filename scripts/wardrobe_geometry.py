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


def temple_arm(name, controls, radius, segments, material, tube):
    # Cubic Hermite spans share a tangent at the hinge, temple and ear hook.
    tangents = [controls[1] - controls[0]]
    for i in range(1, len(controls) - 1):
        before = controls[i] - controls[i - 1]
        after = controls[i + 1] - controls[i]
        tangents.append((before.normalized() + after.normalized()) * min(before.length, after.length) * 0.46)
    tangents.append(controls[-1] - controls[-2])
    points = []
    for i, (a, b) in enumerate(zip(controls, controls[1:])):
        for j in range(9):
            t = j / 9
            t2, t3 = t * t, t ** 3
            points.append(a * (2*t3-3*t2+1) + b * (3*t2-2*t3)
                          + tangents[i] * (t3-2*t2+t) + tangents[i+1] * (t3-t2))
    points.append(controls[-1])
    # Round the exposed tip without shortening the fitted route.
    arm = tube(name, points, lambda t: radius(t) * (1 - 0.74 * max(0, (t - 0.95) / 0.05) ** 2),
               segs=segments, mat=material)
    arm["templeSection"] = segments
    return arm


# Crown fullness, height, bill projection, lean, and trim. The body is
# colorable in the studio. Its hem and panel materials keep their own finish.
CAPS = {
    "beret": ((0.34, 0.025, 0, 0.25, "button"), "#4b3047", "#af869e", 0.96),
    "sailor": ((0.055, 0.105, 0, 0.04, "double"), "#17294d", "#203d68", 0.86),
    "rally": ((0.072, 0.16, 0.53, 0.00, "stripe"), "#490f20", "#fff1dd", 0.80),
    "snapback": ((0.074, 0.148, 0.42, 0.00, "record"), "#202139", "#c8ddf2", 0.84),
    "hood": ((0.055, 0.10, 0, 0.04, "plain"), "#372220", "#e2bd8b", 0.49),
    "newsboy": ((0.27, 0.045, 0.24, -0.04, "button"), "#3b2826", "#d6a478", 0.92),
    "visor": ((0.008, 0, 0.65, 0.00, "plain"), "#21413a", "#d3ef78", 0.66),
    "alpine": ((0.09, 0.26, 0, -0.04, "rope"), "#4d311e", "#d19b57", 0.91),
    "night": ((0.035, 0.52, 0, 0.06, "puff"), "#2a2554", "#eddbb9", 0.85),
    "petal": ((0.20, 0.20, 0, 0.03, "petal"), "#a44e6d", "#f9d5d5", 0.84),
    "atelier": ((0.055, 0.095, 0, -0.045, "knot"), "#972f24", "#ffc180", 0.63),
    "parade": ((0.22, 0.57, 0.24, 0.00, "medal"), "#211c25", "#edbe65", 0.59),
}


def linear_rgb(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)


def make_hats(edition, center, surfaces, material, join, make_shell, tube):
    for product in edition.values():
        group, style = product["group"], product["profile"]
        profile, hem_color, accent_color, roughness = CAPS[style]
        fabric = material(group + "Shell", linear_rgb(product["color"]), rough=roughness, metal=0, coat=0.16 if style == "hood" else 0)
        binding = material(group + "Binding", linear_rgb(hem_color), rough=0.84, metal=0, coat=0)
        piping = material(group + "Trim", linear_rgb(accent_color), rough=0.52, metal=0.16 if style == "parade" else 0, coat=0.10)
        detail = profile[-1]
        body, tip, fore = make_shell(group + "Felt", center, surfaces, fabric, binding, piping, profile=profile, style=style)
        parts = [body]
        crown_travel = (tip - center).normalized() * 0.063

        def crown_trim(ornament):
            ornament.shape_key_add(name="Basis", from_mix=False)
            soft = ornament.shape_key_add(name="clothSettle", from_mix=False)
            for vertex in soft.data:
                vertex.co += crown_travel
            parts.append(ornament)

        if detail in {"button", "puff"}:
            size = (0.065, 0.060, 0.032) if detail == "button" else (0.115, 0.111, 0.115)
            top = tip + Vector((0, 0, size[2] - 0.017))
            crown_trim(bead(group + detail, top, size, piping if detail == "puff" else binding))
        elif detail == "knot":
            for side in (-1, 1):
                shape = bead(group + "WrapLoop", tip + Vector((side * 0.107, -0.045, 0.037)),
                             (0.129, 0.066, 0.074), fabric)
                for vertex in shape.data.vertices:
                    vertex.co.z += side * vertex.co.x * 0.38
                crown_trim(shape)
            crown_trim(bead(group + "WrapKnot", tip + Vector((0, -0.045, 0.054)), (0.084, 0.075, 0.075), piping))
        elif detail == "record":
            center_badge = fore + Vector((0.0, -0.012, 0.053))
            parts.append(bead(group + "Record", center_badge, (0.061, 0.021, 0.061), binding))
            for radius in (0.021, 0.042, 0.052):
                points = [center_badge + Vector((radius*math.cos(i*math.tau/36), -0.017,
                                                   radius*math.sin(i*math.tau/36))) for i in range(36)]
                parts.append(tube(group + "RecordGroove", points, 0.0038, segs=6, mat=piping, closed=True))
        elif detail in {"petal", "medal"}:
            for i in range(5 if detail == "petal" else 1):
                angle = i * math.tau / 5
                delta = Vector((math.cos(angle) * 0.052, -0.009, math.sin(angle) * 0.052 + 0.04))
                parts.append(bead(group + "Badge", fore + delta, (0.038, 0.022, 0.038), piping, facets=detail=="medal"))
        join(group, parts)
    return [product["group"] for product in edition.values()]


def make_frames(edition, xcenter, depth, zcenter, curved_temple, tube, join, material, lens_clear):
    for item in edition.values():
        group = item["group"]
        rx, rz = item["size"]
        a, b, taper, sweep = item["profile"]
        rim = item["rim"]
        style = item["construction"]
        metal = style in ("orbital", "aviator", "wire", "rail")
        frame = material(group + "Frame", linear_rgb(item["color"]),
                         rough=0.19 if metal else 0.32, metal=0.83 if metal else 0.06, coat=0.60)
        accent = material(group + "Detail", linear_rgb(item["accent"]), rough=0.29, metal=0.60, coat=0.45)
        lenses = lens_clear
        if "lens" in item:
            lenses = material(group + "LensMat", linear_rgb(item["lens"]), rough=0.075, metal=0.24,
                              coat=0.88, alpha=0.78)
        parts = []
        seats = []
        for side in (-1, 1):
            lens = lenses
            if style == "slide":
                lens = material(group + ("AmberPane" if side < 0 else "AquaPane"),
                                linear_rgb(item["lenses"][0 if side < 0 else 1]),
                                rough=0.12, metal=0.0, coat=0.45, alpha=0.49)
            polygon = item.get("polygon")
            if polygon:
                angles = [i * math.tau / polygon for i in range(polygon)]
            else:
                angles = [i * math.tau / 48 for i in range(48)]
            outline = []
            curvex, curvez = (0.37, 0.43) if style == "slide" and side > 0 else (a, b)
            for theta in angles:
                c, s = math.cos(theta), math.sin(theta)
                scale = 0.79 if style == "orbital" and side < 0 else 1.0
                x = side * (xcenter + math.copysign(abs(c) ** curvex, c) * (rx + taper * s) * scale)
                y = depth - 0.026 + 0.19 * abs(x) ** 2
                z = zcenter + math.copysign(abs(s) ** curvez, s) * rz * scale + sweep * c
                outline.append(Vector((x, y, z)))
            # Interpolated polygon bezels keep crisp corners and a proper lens seat.
            if polygon:
                outline = [p.lerp(outline[(i+1) % polygon], j/6) for i,p in enumerate(outline) for j in range(6)]
            seats.append(outline)
            rim_thickness = rim
            if style == "rail":
                rim_thickness = lambda t: rim * (0.35 + 1.25 * max(0, math.sin(t * math.tau)))
            parts.append(tube(group + "Rim", outline, rim_thickness, segs=10, mat=frame, closed=True, fixed_up=Vector((0, -1, 0))))
            center = sum(outline, Vector()) / len(outline) + Vector((0, 0.010, 0))
            lens_faces = [(0, 1+i, 1+(i+1) % len(outline)) for i in range(len(outline))]
            if side < 0:
                lens_faces = [tuple(reversed(face)) for face in lens_faces]
            parts.append(mesh_object(group + "Lens", [center] + [p.lerp(center, 0.025) for p in outline],
                                     lens_faces, lens))
            hinge = outline[0]
            if style in ("orbital", "cat", "goggle", "panto"):
                # A raised colored strip follows the same curve as its fitted lens seat.
                last = 18 if style in ("orbital", "cat") else 26
                trim = [point + Vector((0, -rim * 0.82, 0)) for point in outline[:last]]
                parts.append(tube(group + "RimInlay", trim, rim * 0.39, segs=8, mat=accent))
            if style == "block":
                parts.append(bead(group + "TempleRivet", hinge + Vector((0, -rim, 0)),
                                  (0.028, 0.012, 0.018), accent, facets=True))
            if style == "slide":
                for point in outline[3:12:4]:
                    parts.append(bead(group + "Sprocket", point + Vector((0,-rim,0)),
                                      (0.013, 0.009, 0.012), accent, facets=True))
            parts.append(curved_temple(group + f"Arm_{side}", hinge, side, lambda t: rim * (0.9 - 0.40*t),
                                       segs=10, mat=frame))
        def bridge_curve(height, rise):
            left, right = [min(rail, key=lambda p: 0.50 * abs(p.x) + abs(p.z - height)) for rail in seats]
            return [left.lerp(right, i / 18) + Vector((0, -0.023, rise)) * math.sin(i * math.pi / 18)
                    for i in range(19)]

        bridge = bridge_curve(zcenter + 0.028, 0.075 if style == "panto" else 0.042)
        parts.append(tube(group + "Bridge", bridge, rim * 0.78, segs=10, mat=accent if metal else frame))
        if style in ("rail", "aviator", "goggle"):
            upper_bridge = bridge_curve(zcenter + rz * 0.76, 0.016)
            parts.append(tube(group + "BrowRail", upper_bridge, rim * 0.61, segs=9, mat=accent))
        join(group, parts)
    return [v["group"] for v in edition.values()]


def make_jewelry(edition, ear, front, tube, material, join, metal, pearl, mount, pendulum, make_charm):
    # Natural frequency and maximum angle differ with the length and weight of the piece.
    motion = {
        "pearl": (9.4, 0.14), "prism": (8.3, 0.14), "chain": (7.0, 0.14), "moon": (10.0, 0.14),
        "ribbon": (11.0, 0.13), "fan": (8.5, 0.13), "pin": (10.4, 0.13), "chime": (8.0, 0.12),
        "keys": (8.3, 0.14), "laundry": (10.2, 0.15), "rain": (9.1, 0.15),
    }
    for item in edition.values():
        group, style = item["group"], item["profile"]
        enamel = material(group + "Enamel", linear_rgb(item["color"]), rough=0.25, metal=0.16, coat=0.42)
        parts = []
        for side in (-1, 1):
            x = side * (ear.x + 0.026)
            z = ear.z + 0.05
            stud = front(x, z, 0.061)
            parts.append(mount(group + "Seat", x, z, front, metal, mesh_object))
            drop = stud + Vector((side * 0.032, -0.033, -0.145))
            parts.append(bead(group + "Setting", stud, (0.042, 0.028, 0.041), metal))
            if style == "wing":
                for i in range(3):
                    end = stud + Vector((side * (0.082 + 0.032 * i), -0.069, 0.03 + 0.048 * i))
                    base = stud + Vector((0, -0.041, 0.018 * i))
                    parts.append(tube(group + "Feather", [base, base.lerp(end, 0.54), end],
                                      lambda t: 0.023 * (1 - 0.79 * t), segs=10, mat=enamel))
                continue
            if style == "bar":
                ends = [stud + Vector((side * x, -0.057, z)) for x, z in ((-0.04, 0.048), (0.087, -0.090))]
                parts.append(tube(group + "Backplate", ends, 0.033, segs=4, mat=metal,
                                  fixed_up=Vector((0, -1, 0))))
                parts.append(tube(group + "EnamelStripe", [p + Vector((0, -0.026, 0)) for p in ends],
                                  0.015, segs=6, mat=enamel))
                continue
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
            moving_start = len(parts)
            pivot = stud + Vector((0, -0.025, -0.023))
            if style in {"keys", "laundry", "rain"}:
                drop = stud + Vector((side * 0.087, -0.096, -0.208 if side < 0 else -0.177))
                hook = drop + Vector((0, 0, 0.091 if style != "keys" or side > 0 else 0.085))
                parts.append(tube(group + "Hook", [pivot, pivot.lerp(hook, 0.5) + Vector((0, -0.011, 0)), hook],
                                  0.012, segs=9, mat=metal))
                parts.extend(make_charm(style, side, group, drop, enamel, metal, material, mesh_object, tube, bead, linear_rgb))
                speed, limit = motion[style]
                pendulum(group, parts[moving_start:], pivot, speed + side * 0.9, limit)
                continue
            landing = {"pearl": 0.071, "prism": 0.132, "chain": 0.067, "moon": 0.066,
                       "ribbon": 0.022, "fan": 0.009, "pin": 0.096, "chime": 0.040}[style]
            connector = [stud + Vector((0,-0.022,-0.02)), drop + Vector((0,0,landing))]
            if style == "chime":
                parts.append(tube(group + "ChimeRail",
                                  [drop + Vector((x,0,0.043)) for x in (-0.050,0,0.050)],
                                  0.011, segs=8, mat=metal))
            parts.append(tube(group + "Connector", connector, 0.012, segs=8, mat=metal))
            if style == "pearl":
                parts.append(bead(group + "Drop", drop, (0.071, 0.064, 0.076), pearl))
            elif style == "prism":
                parts.append(bead(group + "Drop", drop, (0.048, 0.044, 0.147), enamel, facets=True))
            elif style == "chain":
                for n in range(3):
                    c = drop + Vector((0, 0, -0.087 * n))
                    points = list(profile_points(28, c, 0.047, 0.065))
                    if n == 1:
                        points = [c + Vector(((p.x - c.x) * 0.25, (p.x - c.x) * 0.92, p.z - c.z)) for p in points]
                    parts.append(tube(group + "Link", points, 0.013, segs=8, mat=metal, closed=True))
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
            speed, limit = motion[style]
            pendulum(group, parts[moving_start:], pivot, speed + side * 0.32, limit)
        join(group, parts)
    return [v["group"] for v in edition.values()]
