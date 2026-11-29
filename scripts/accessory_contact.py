"""Attachment surfaces for accessories that meet the sculpt."""
from math import cos, pi, sin, tau

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def radial_point(origin, direction, surfaces, gap):
    ray_start = origin + direction * 3.4
    hits = [surface.ray_cast(ray_start, -direction, 3.4)[0] for surface in surfaces]
    radii = [(p - origin).dot(direction) for p in hits if p is not None]
    return origin + direction * (max(radii) + gap) if radii else None


def raise_contact_vertices(points, faces, surfaces, outward, label, step=0.005):
    """Clear the small intersections left between the sampled contact points."""
    for _ in range(18):
        part = BVHTree.FromPolygons(points, faces)
        indices = {i for surface in surfaces for face, _ in part.overlap(surface) for i in faces[face]}
        if not indices:
            return points
        for i in indices:
            points[i] += outward(points[i]) * step
    sample = [tuple(round(value, 3) for value in points[i]) for i in sorted(indices)[:5]]
    raise RuntimeError(f"{label} still intersects the head near {sample}")


def crown_lining(name, hem, center, surfaces, material, mesh_object):
    """Meet the scalp underneath an existing sewn hem, leaving its outer line intact."""
    verts = []
    for seam in hem:
        radial = (seam - center).normalized()
        # Fold upward and inward into the crown. Skin casts point outward, so
        # that the lower crest can't pull the lining down through a cutout.
        outer_low = seam - radial * 0.009
        outer_high = seam + Vector((0, 0, 0.040)) - radial * 0.042
        high_direction = (outer_high - center).normalized()
        low = radial_point(center, radial, surfaces, 0.012)
        high = radial_point(center, high_direction, surfaces, 0.016)

        def inside(anchor, outer, direction):
            if anchor is None:
                return outer - direction * 0.007
            amount = max(0.003, min(0.240, (outer - anchor).dot(direction)))
            return outer - direction * amount

        verts.extend((outer_low, inside(low, outer_low, radial),
                      inside(high, outer_high, high_direction), outer_high))
    n = len(hem)
    faces = [
        (4 * i + j, 4 * ((i + 1) % n) + j, 4 * ((i + 1) % n) + (j + 1) % 4, 4 * i + (j + 1) % 4)
        for i in range(n) for j in range(4)
    ]
    points = raise_contact_vertices(verts, faces, surfaces, lambda p: (p - center).normalized(), name)
    return mesh_object(name, points, faces, material)


def nose_rest(name, bridge, side, base_lift, skin, material, tube, mesh_object):
    """A discreet curved stem and an elliptical silicone pad at the nose."""
    arm = bridge.copy()
    arm.x += side * 0.007
    x = side * 0.101
    z = bridge.z - 0.067
    pad_points = []
    for i in range(20):
        angle = i * tau / 20
        dz = sin(angle) * 0.043
        dx = cos(angle) * 0.024 + side * dz * 0.27
        point = skin(x + dx, z + dz, 0.018)
        point.y += base_lift
        pad_points.append(point)
    pad_center = skin(x, z, 0.023)
    pad_center.y += base_lift
    pad = tube(name + "Pad", pad_points, 0.011, segs=8, mat=material, closed=True, fixed_up=Vector((0, -1, 0)))
    neck = [
        arm,
        arm.lerp(pad_center, 0.49) + Vector((side * 0.020, 0, 0.012)),
        pad_center + Vector((0, -0.011, 0.003)),
    ]
    stem = tube(name + "Stem", neck, lambda t: 0.012 - 0.003 * t, segs=8, mat=material)
    # Close the center so the pad reads as a molded foot in profile.
    contour = [p + Vector((0, -0.004, 0)) for p in pad_points]
    backing = mesh_object(name + "Face", [pad_center] + contour,
                          [(0, i + 1, (i + 1) % len(contour) + 1) for i in range(len(contour))], material)
    return [(pad, [1.0] * len(pad.data.vertices)), (backing, [1.0] * len(backing.data.vertices)),
            (stem, [min(1.0, i // 8 * 0.5) for i in range(len(stem.data.vertices))])]


def ear_mount(name, x, z, skin, material, mesh_object):
    """A low-profile piercing plate projected onto the front of the lobe."""
    segments = 24
    verts = []
    for depth in (0.011, 0.046):
        verts.append(skin(x, z, depth))
        for ring in (0.4, 0.72, 1.0):
            for i in range(segments):
                angle = i * tau / segments
                offset = depth if depth < 0.020 else 0.021 + 0.025 * (1 - ring * ring)
                verts.append(skin(x + cos(angle) * 0.022 * ring, z + sin(angle) * 0.024 * ring, offset))
    per_side = 3 * segments + 1
    faces = []
    for start in (0, per_side):
        layer = []
        for i in range(segments):
            j = (i + 1) % segments
            layer.append((start, start + i + 1, start + j + 1))
            for r in range(2):
                a = start + 1 + segments * r
                layer.append((a + i, a + segments + i, a + segments + j, a + j))
        faces.extend(tuple(reversed(face)) if start == 0 else face for face in layer)
    a = 2 * segments + 1
    b = per_side + a
    faces.extend((a+i, a+(i+1) % segments, b+(i+1) % segments, b+i) for i in range(segments))
    return mesh_object(name, verts, faces, material)


def textile_uv(obj, rings, sections, length, girth, closed=False):
    mesh = obj.data
    uv = mesh.uv_layers.new(name="UVMap")
    for face in mesh.polygons:
        indices = [divmod(i, sections) for i in face.vertices]
        wrap_ring = closed and {0, rings - 1} <= {i for i, _ in indices}
        wrap_section = {0, sections - 1} <= {j for _, j in indices}
        for loop, (i, j) in zip(face.loop_indices, indices):
            u = rings if wrap_ring and i == 0 else i
            v = sections if wrap_section and j == 0 else j
            uv.data[loop].uv = (u * length / (rings if closed else rings - 1), v * girth / sections)


def headphone_band(name, x_end, y_end, z_axis, surfaces, textile, binding, mesh_object):
    """A soft arch with a fitted woven pad inside its rounded crown."""
    count, sections = 97, 24
    points = []
    for i in range(count):
        angle = pi * (i / (count - 1) - 0.5)
        lateral, crown = sin(angle), cos(angle)
        direction = Vector((lateral, 0, crown))
        y_center = y_end - 0.77 * crown ** 1.25
        half_width = 0.044 + 0.103 * crown ** 1.9
        # Keep one simple arch above the brow. Only the padding follows the
        # smaller changes in the crown, so the outer curve stays continuous.
        arch = ((abs(lateral) / x_end) ** 2.8 + (crown / 0.913) ** 2.8) ** (-1 / 2.8)
        depth = 0.054 + 0.182 * crown ** 2.4
        profile = []
        for j in range(sections):
            turn = tau * j / sections
            origin = Vector((0, y_center + half_width * cos(turn), z_axis))
            seat = radial_point(origin, direction, surfaces, 0.014)
            fit = (seat - origin).dot(direction) if seat is not None else 0
            profile.append((origin, fit, 0.50 + 0.50 * sin(turn)))
        outer = max(arch, max(fit for _, fit, _ in profile) + 0.028)
        for origin, fit, fullness in profile:
            inner = max(outer - depth, fit)
            radius = inner + (outer - inner) * fullness
            points.append(origin + direction * radius)
    faces = [(i*sections+j, i*sections+(j+1)%sections, (i+1)*sections+(j+1)%sections, (i+1)*sections+j)
             for i in range(count - 1) for j in range(sections)]
    faces.extend((tuple(range(sections)), tuple(reversed(range((count-1)*sections, count*sections)))))

    def outward(point):
        return Vector((point.x, 0, point.z - z_axis)).normalized()

    points = raise_contact_vertices(points, faces, surfaces, outward, name)
    obj = mesh_object(name, points, faces, binding)
    obj.data.materials.append(textile)
    for face in obj.data.polygons:
        i, j = divmod(face.index, sections)
        inside = sin((j + 0.5) * tau / sections)
        u = 2 * (i + 0.5) / (count - 1) - 1
        if (u / 0.61) ** 2 + ((inside + 1) / 1.24) ** 2 < 1:
            face.material_index = 1
    textile_uv(obj, count, sections, 3.9, 0.95)
    return obj, [sum(points[start:start + sections], Vector()) / sections for start in (0, (count-1)*sections)]


def cup_profile(center, side, angle, span, offset):
    # A gently pointed back shoulder makes room for the swept ear tip.
    tip = max(0, cos(angle - 0.34)) ** 10
    z = (sin(angle) * 0.385 + tip * 0.045) * span
    y = (cos(angle) * 0.330 + tip * 0.053) * span + z * 0.19
    return center + Vector((side * (offset + 0.44 * y), y, z))


def ear_cushion(name, center, side, surfaces, material, mesh_object):
    """A continuous pillow with a solid rolled edge and an ear-shaped recess."""
    count, sections = 112, 20
    profiles, contact = [], []
    axis = Vector((side, 0, 0))
    for i in range(count):
        angle = i * tau / count
        for j in range(sections):
            turn = j * tau / sections
            profile = cup_profile(center, side, angle, 0.790 + 0.193 * cos(turn), 0.016)
            y, z = profile.y, profile.z
            projected = radial_point(Vector((0, y, z)), axis, surfaces, 0.019)
            outside = profile.x * side
            inside = max(outside - 0.27, projected.x * side if projected else 0)
            profiles.append(profile)
            contact.append(min(outside - 0.021, inside))
    # Cushion foam bridges the small folds where a lateral ray suddenly moves
    # from the lobe to the scalp. Smooth the contact before rounding the edge.
    for _ in range(13):
        next_contact = []
        for i in range(count):
            for j in range(sections):
                k = i * sections + j
                neighbors = [((i-1)%count)*sections+j, ((i+1)%count)*sections+j,
                             i*sections+(j-1)%sections, i*sections+(j+1)%sections]
                average = sum(contact[n] for n in neighbors) / len(neighbors)
                next_contact.append(max(contact[k], contact[k] * 0.45 + average * 0.55))
        contact = next_contact
    points = []
    for i, profile in enumerate(profiles):
        outside = profile.x * side
        inside = min(outside - 0.021, contact[i])
        fullness = 0.50 + 0.50 * sin((i % sections) * tau / sections)
        points.append(Vector((side * (inside + (outside - inside) * fullness), profile.y, profile.z)))
    faces = [(i*sections+j, i*sections+(j+1)%sections, ((i+1)%count)*sections+(j+1)%sections, ((i+1)%count)*sections+j)
             for i in range(count) for j in range(sections)]
    if side > 0:
        faces = [tuple(reversed(face)) for face in faces]
    points = raise_contact_vertices(points, faces, surfaces, lambda _: Vector((side, 0, 0)), name, step=0.009)
    obj = mesh_object(name, points, faces, material)
    textile_uv(obj, count, sections, 1.94, 0.58, closed=True)
    return obj


def headphone_cup(name, center, side, coating, seam_mat, mesh_object, tube):
    """A satin cup with a soft perimeter radius and recessed join."""
    count = 72
    angles = [i * tau / count for i in range(count)]
    outline = ((0.665, -0.018), (0.89, -0.014), (0.961, 0.003), (0.989, 0.030),
               (0.968, 0.070), (0.915, 0.104), (0.815, 0.124), (0.65, 0.138), (0.34, 0.152))
    points = [cup_profile(center, side, a, size, depth) for size, depth in outline for a in angles]
    faces = [tuple(reversed(range(count)))]
    faces.extend((i*count+j, i*count+(j+1)%count, (i+1)*count+(j+1)%count, (i+1)*count+j)
                 for i in range(len(outline)-1) for j in range(count))
    end = (len(outline) - 1) * count
    faces.append(tuple(range(end, end + count)))
    if side < 0:
        faces = [tuple(reversed(face)) for face in faces]
    shell = mesh_object(name, points, faces, coating)
    uv = shell.data.uv_layers.new(name="UVMap")
    for loop in shell.data.loops:
        _, y, z = points[loop.vertex_index] - center
        uv.data[loop.index].uv = (0.5 + y / 0.84, 0.5 + z / 0.84)
    seam = tube(name + "Seam", [cup_profile(center, side, a, 0.940, 0.020) for a in angles],
                0.010, segs=10, mat=seam_mat, closed=True)
    return [shell, seam]
