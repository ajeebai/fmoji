"""Build a continuous cloth shell around the fixed avatar sculpt."""
import math

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def blend(value):
    t = max(0.0, min(1.0, value))
    return t * t * (3.0 - 2.0 * t)


def bump(distance):
    if abs(distance) >= 1:
        return 0.0
    return (0.5 + 0.5 * math.cos(math.pi * distance)) ** 1.5


def direction(angle, lift):
    span = math.cos(lift)
    return Vector((math.sin(angle) * span, -math.cos(angle) * span, math.sin(lift)))


def skin_radius(center, ray, surfaces):
    start = center + ray * 3.0
    hits = [surface.ray_cast(start, -ray, 3.0)[0] for surface in surfaces]
    return max(((point - center).dot(ray) for point in hits if point is not None), default=0.0)


def fit_block(center, surfaces, columns, rows, style, crown_span):
    """Use an unbroken smooth hem that climbs over the crest roots."""
    hem = []
    for i in range(columns):
        u = i / columns
        a = u * math.tau
        # The hem has broad, round crest saddles and a gently dipped nape.
        d = abs(min(u, 1 - u) - 0.305)
        height = 0.18 + 0.05 * math.sin(a) ** 2 - 0.045 * max(0, -math.cos(a)) ** 3
        notch = 1.0 - blend((d - 0.033) / 0.098)
        height += 0.82 * notch
        if style == "hood":
            height -= 0.24 * bump((min(u, 1 - u) - 0.18) / 0.09)
            height -= 0.16 * bump((u - 0.50) / 0.12)
        hem.append(height)

    rays, skin, baseline = [], [], []
    for j in range(rows):
        v = j / (rows - 1) * crown_span if crown_span < 1.0 else j / rows
        for i in range(columns):
            u = i / columns
            a = u * math.tau
            elevation = hem[i] * (1 - v) + v * (math.pi * 0.5)
            ray = direction(a, elevation)
            extent = skin_radius(center, ray, surfaces)
            fore_aft = 1.23 if ray.y < 0 else 1.20
            dome = 1.0 / math.sqrt((ray.x / 0.97) ** 2 + (ray.y / fore_aft) ** 2 + (ray.z / 1.00) ** 2)
            # The contact edge hugs the scalp. Natural room in the crown
            # comes in gradually, above the thicker material at the hem.
            fit = extent + 0.014 + 0.011 * blend(v / 0.14)
            fit += max(0, dome - fit) * blend(v / 0.33)
            rays.append(ray)
            skin.append(extent)
            baseline.append(fit)

    # Blend the contact field over several columns. A single steep scalp
    # triangle can lift the fabric but cannot leave an isolated needle.
    radii = baseline[:]
    for _ in range(23):
        next_radius = radii[:]
        for j in range(rows):
            for i in range(columns):
                k = j * columns + i
                neighbors = [j * columns + (i - 1) % columns, j * columns + (i + 1) % columns]
                if j > 0:
                    neighbors.append(k - columns)
                # Let the hem follow the scalp without pulling it up toward
                # the softer crown volume during the smoothing pass.
                if 0 < j < rows - 1:
                    neighbors.append(k + columns)
                local = sum(radii[x] for x in neighbors) / len(neighbors)
                next_radius[k] = max(skin[k] + 0.015, radii[k] * 0.40 + local * 0.60)
        radii = next_radius
    top = skin_radius(center, Vector((0, 0, 1)), surfaces)
    return rays, radii, max(1.0, top + 0.055)


def make_shell(name, center, surfaces, fabric, hem_material, accent, *, profile, knit=False, style=""):
    volume, rise, peak, lean, detail = profile
    visor = style == "visor"
    cols, rows = (256, 88) if knit else (144, 16 if visor else 36)
    rays, radii, tip = fit_block(center, surfaces, cols, rows, style, 0.22 if visor else 1.0)
    crown_lean = Vector((0.34, 0.36, 0)) if style == "night" else Vector((0, 0, 0))
    points, flex = [], []
    count = len(rays)

    for outer in (False, True):
        for j in range(rows):
            v = j / rows
            for i in range(cols):
                k = j * cols + i
                a = i * math.tau / cols
                r = radii[k]
                # Volume is entirely above the contact edge. Both sides of
                # the fabric share the same drape and the same perimeter.
                fullness = volume * math.sin(math.pi * v) ** 2 * (1 + lean * math.sin(a) * 2.6)
                if style in ("newsboy", "petal"):
                    petals = 8 if style == "newsboy" else 5
                    fullness *= 1 + 0.32 * (0.5 + 0.5 * math.cos(petals * a))
                extra = fullness * blend(v / 0.30) + rise * v ** (1.55 if style == "parade" else 3)
                if not visor and j > rows - 5:
                    mix = blend((j - rows + 5) / 5)
                    r += (tip - r) * mix
                relief = 0.0
                if outer and knit:
                    row = (v * 20.0) % 1.0
                    strand = abs((i / cols * 42.0 + 0.5) % 1.0 - 0.5)
                    distance = (strand - (0.075 + 0.32 * row)) / 0.124
                    relief = 0.013 * math.exp(-distance * distance) * (0.40 + 0.60 * math.sin(math.pi * row))
                    relief *= blend(v / 0.12) * blend((1.0 - v) / 0.18)
                thickness = (0.025 + 0.007 * (1 - blend(v / 0.11))) if outer else 0.0
                points.append(center + rays[k] * (r + extra + thickness + relief))
                flex.append(blend((v - 0.20) / 0.57))
    inner_pole = len(points)
    if not visor:
        points.extend((center + Vector((0, 0, tip + rise)), center + Vector((0, 0, tip + rise + 0.025))))
        flex.extend((1.0, 1.0))
    if style == "night":
        # Shear both layers by height so the leaning tip stays the same thickness.
        for point in points:
            point += crown_lean * blend((point.z - center.z - 0.53) / (tip + rise - 0.53))
    faces, face_materials = [], []

    def face(indices, mat=0):
        faces.append(indices)
        face_materials.append(mat)

    for off in (0, count):
        for j in range(rows - 1):
            for i in range(cols):
                k = off + j * cols
                n = (i + 1) % cols
                quad = (k + i, k + n, k + n + cols, k + i + cols)
                mat = 0
                angle = min(i, cols - i) / cols
                if j < 2 or (off and detail in ("double", "stripe", "rope") and j == 3):
                    mat = 1 if j < 2 else 2
                if off and style == "sailor" and j < 7:
                    mat = 2 if j in (2, 5) else 1
                elif off and style == "rally" and j >= 2 and angle < 0.12:
                    mat = 2
                elif off and style == "hood" and j < 6 and angle > 0.10:
                    mat = 2
                elif off and style == "visor" and j >= rows - 3:
                    mat = 2
                elif off and style == "atelier" and j in (6, 13):
                    mat = 2
                elif off and style == "parade" and j in (4, 5, 23):
                    mat = 2
                for tri in ((quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3])):
                    face(tri if off else tri[::-1], mat)
        if not visor:
            base = off + (rows - 1) * cols
            for i in range(cols):
                tri = (base + i, base + (i + 1) % cols, inner_pole + (off > 0))
                face(tri if off else tri[::-1])

    if visor:
        top = (rows - 1) * cols
        for i in range(cols):
            n = (i + 1) % cols
            face((top + i, top + n, count + top + n, count + top + i), 2)

    # Sew the outside to the inside through a rolled profile. On peaked caps,
    # these same seam vertices form the brim instead of placing a piece over it.
    previous = [count + i for i in range(cols)]
    for round_index, (mix, reach) in enumerate(((0.08, 0.46), (0.24, 0.90), (0.50, 1.0),
                                                 (0.77, 0.90), (0.93, 0.46), (1.0, 0.0))):
        ring = []
        for i in range(cols):
            a = (i / cols + 0.5) % 1.0 - 0.5
            if style == "snapback":
                a = i / cols - 0.5
            bill_span = 0.107 if style == "snapback" else (0.19 if visor or style == "rally" else 0.176)
            bill = peak * bump(a / bill_span)
            shell_point = points[count + i].lerp(points[i], mix)
            if reach == 0.0:
                ring.append(i)
                continue
            radial = rays[i]
            shell_point -= Vector((0, 0, 0.008 * math.sin(mix * math.pi)))
            shell_point += radial * (0.005 * math.sin(mix * math.pi))
            brim_axis = Vector((radial.x * 0.27, -1, -0.16 - abs(radial.x) * 0.08))
            if style == "snapback":
                brim_axis = direction(i * math.tau / cols, -0.025)
            if style in ("alpine", "petal"):
                brim_axis = direction(i * math.tau / cols, -0.08)
                if style == "alpine":
                    bill = 0.22 + 0.18 * bump(a / 0.26)
                else:
                    bill = 0.024 + 0.074 * (0.5 + 0.5 * math.cos(5 * i * math.tau / cols)) ** 2
            shell_point += brim_axis * (bill * reach)
            ring.append(len(points))
            points.append(shell_point)
            flex.append(0.0)
        for i in range(cols):
            n = (i + 1) % cols
            front = min(i, cols - i) < 0.19 * cols
            if style == "snapback":
                front = abs(i - cols/2) < 0.18 * cols
            top_side = round_index < 3
            material = 0 if top_side and ((peak and front) or style in ("alpine", "petal")) else 1
            face((previous[n], previous[i], ring[i], ring[n]), material)
        previous = ring

    # Confirm the thickened cloth and bill against each sampled face. Spread
    # corrections along adjacent faces to keep the perimeter smooth.
    fit_faces = [tuple(f) for f in faces]
    neighbors = [set() for _ in points]
    for polygon in faces:
        for a, b in zip(polygon, (*polygon[1:], polygon[0])):
            neighbors[a].add(b)
            neighbors[b].add(a)
    displacement = [0.0] * len(points)
    stations = [[i, i + count] for i in range(count)]
    rim_start = 2 * count + (0 if visor else 2)
    for k in range(rim_start, len(points)):
        stations[(k - rim_start) % cols].append(k)
    outward = [(point - center).normalized() for point in points]
    for step in range(38):
        moved = [p + d * amount for p, d, amount in zip(points, outward, displacement)]
        shell = BVHTree.FromPolygons(moved, fit_faces)
        touches = {vertex for skin in surfaces for face_index, _ in shell.overlap(skin) for vertex in faces[face_index]}
        if not touches:
            break
        for k in touches:
            displacement[k] += 0.011
        for _ in range(4):
            displacement = [max(v, sum(displacement[i] for i in neighbors[k]) / len(neighbors[k]) * 0.94)
                            for k, v in enumerate(displacement)]
        for station in stations:
            same = max(displacement[i] for i in station)
            for k in station:
                displacement[k] = same
    else:
        locations = [
            (k, tuple(round(n, 3) for n in moved[k]), round(displacement[k], 3))
            for k in sorted(touches)[::max(1, len(touches)//8)]
        ]
        raise RuntimeError(f"{name} cannot clear the sculpt: {locations}")

    data = bpy.data.meshes.new(name)
    data.from_pydata(moved, [], faces)
    data.update()
    for mat in (fabric, hem_material, accent):
        data.materials.append(mat)
    for polygon, mat in zip(data.polygons, face_materials):
        polygon.material_index = mat
        polygon.use_smooth = True

    bm = bmesh.new()
    bm.from_mesh(data)
    if any(not edge.is_manifold or not edge.is_contiguous for edge in bm.edges):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if any(not edge.is_manifold or not edge.is_contiguous for edge in bm.edges):
        raise RuntimeError(f"{name} is not a continuous garment")
    seen = set()
    stack = [next(iter(bm.verts))]
    while stack:
        vertex = stack.pop()
        if vertex in seen:
            continue
        seen.add(vertex)
        stack.extend(edge.other_vert(vertex) for edge in vertex.link_edges)
    if len(seen) != len(bm.verts):
        raise RuntimeError(f"{name} contains a disconnected patch")
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(data)
    bm.free()

    data.calc_loop_triangles()
    triangles = [tuple(triangle.vertices) for triangle in data.loop_triangles]
    vertices = [vertex.co.copy() for vertex in data.vertices]
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    touching = tree.overlap(tree)
    crossing = [(a, b) for a, b in touching if a < b and set(triangles[a]).isdisjoint(triangles[b])]
    if crossing:
        pairs = [(triangles[a], triangles[b]) for a, b in crossing]
        sample = [(p, q, tuple(round(c, 3) for c in vertices[p[0]]))
                  for p, q in pairs[::max(1, len(pairs) // 6)][:8]]
        raise RuntimeError(f"{name} contains {len(crossing)} crossing cloth faces: {sample}")

    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj["sewnShell"] = True
    obj["openCrown"] = visor
    if not knit:
        rest = obj.shape_key_add(name="Basis", from_mix=False)
        soft = obj.shape_key_add(name="clothSettle", from_mix=False)
        amount = 0.043 if peak > 0.3 else 0.063
        for i, (a, b) in enumerate(zip(rest.data, soft.data)):
            b.co = a.co + (a.co - center).normalized() * (amount * flex[i])
    crown_top = moved[count + (rows - 1) * cols] if visor else moved[inner_pole + 1]
    return obj, crown_top, moved[count]
