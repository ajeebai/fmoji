"""Attachment surfaces for accessories that meet the sculpt."""
from math import cos, sin, tau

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


def stem_earbud(side, anchor, surfaces, casing, metal, rubber, mesh, tube, bead):
    """Seat a swept pod over the concha and guide its stem along the lobe."""
    axis = Vector((0, -1, 0))
    center = Vector((side * anchor.x, 0.43, anchor.z))
    angles = [i * tau / 56 for i in range(56)]

    def cut(angle, size, depth):
        c, s = cos(angle), sin(angle)
        tip = max(0, cos(angle - 0.47)) ** 8
        x = size * (c * (0.074 + 0.009 * c) + tip * 0.017)
        z = size * (s * 0.062 + tip * 0.014)
        return center + Vector((side * x, 1.47 * x + z * 0.20 - depth, z))

    # Sit the raked housing just over the silicone seat. Probe the entire
    # footprint to allow for the ridge in front of the pocket.
    offsets = []
    for row in range(1, 9):
        for angle in angles:
            p = cut(angle, row / 8, 0)
            ray = Vector((p.x, 0.43, p.z))
            hit = radial_point(ray, axis, surfaces, 0.012)
            if hit is not None:
                offsets.append(hit.y - (p.y - center.y))
    center.y = min(offsets)

    lower = [(0.38, -0.058), (0.64, -0.035), (0.86, -0.009)]
    points = []
    for radius, depth in lower:
        for angle in angles:
            p = cut(angle, radius, depth)
            hit = radial_point(Vector((p.x, 0.43, p.z)), axis, surfaces, 0.010)
            if hit is not None:
                p.y = min(p.y, hit.y)
            points.append(p)
    outline = [(0.99, 0.006), (1.0, 0.020), (0.96, 0.032), (0.74, 0.052), (0.29, 0.064)]
    points.extend(cut(angle, radius, depth) for radius, depth in outline for angle in angles)
    count = len(angles)
    end = count * (len(lower) + len(outline) - 1)
    faces = [tuple(reversed(range(count)))]
    faces.extend((i + j, i + (j + 1) % count, i + count + (j + 1) % count, i + count + j)
                 for i in range(0, end, count) for j in range(count))
    faces.append(tuple(range(end, end + count)))
    if side < 0:
        faces = [tuple(reversed(face)) for face in faces]
    suffix = 'L' if side > 0 else 'R'
    name = "Y2KPod" + suffix
    points = raise_contact_vertices(points, faces, surfaces, lambda _: axis, name)
    pod = mesh(name + "Shell", points, faces, rubber)
    pod.data.materials.append(metal)
    pod.data.materials.append(casing)
    for face in pod.data.polygons[1:]:
        ring = (face.index - 1) // count
        if ring >= len(lower) - 1:
            face.material_index = 1 if ring in (len(lower) - 1, len(lower)) else 2

    # The stem follows the outer lobe, leaving the piercing below and inboard.
    root = cut(-0.71, 0.64, 0.043)
    low = root + Vector((side * 0.085, -0.053, -0.129))
    stem = [root, root.lerp(low, 0.28) + Vector((side * 0.005, -0.004, 0)), root.lerp(low, 0.76), low]
    stem_mesh = tube(name + "Stem", stem, lambda t: 0.023 - 0.011 * t, segs=16, mat=metal)
    cap = bead(name + "Mic", low, (0.013, 0.012, 0.011), rubber)
    spine = [root.lerp(low, t) + Vector((0, -(0.024 - 0.011 * t), 0)) for t in (0.31, 0.52, 0.77, 0.88)]
    trim = tube(name + "StemInlay", spine, lambda t: 0.0045 + 0.0035 * sin(t * tau / 2),
                segs=10, mat=casing)

    vent_start = cut(0.05, 0.30, 0.065)
    vent_end = cut(0.65, 0.64, 0.056)
    vent = tube(name + "Vent", [vent_start, vent_start.lerp(vent_end, 0.5), vent_end],
                lambda t: 0.005 + 0.003 * sin(t * tau / 2), segs=12, mat=rubber)
    marker = bead(name + "Indicator", cut(2.05, 0.47, 0.061), (0.007, 0.004, 0.007), metal)
    return [pod, stem_mesh, cap, trim, vent, marker]
