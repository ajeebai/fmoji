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
    raise RuntimeError(f"{label} still intersects the head")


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


def ear_cushion(name, center, side, surfaces, material, mesh_object):
    points = []
    for i in range(64):
        angle = i * tau / 64
        for radial, shell in ((1.0, False), (1.0, True), (0.67, True), (0.67, False)):
            y = center.y + cos(angle) * 0.282 * radial
            z = center.z + sin(angle) * 0.327 * radial
            contact_x = center.x - side * 0.205
            if not shell:
                hits = [tree.ray_cast(Vector((2.3 * side, y, z)), Vector((-side, 0, 0)), 2.3)[0] for tree in surfaces]
                distances = [hit.x * side for hit in hits if hit is not None]
                if distances:
                    contact_x = max(contact_x * side, max(distances) + 0.019) * side
            x = center.x - side * 0.026 if shell else contact_x
            points.append(Vector((x, y, z)))
    faces = [
        (4 * i + j, 4 * ((i + 1) % 64) + j, 4 * ((i + 1) % 64) + (j + 1) % 4, 4 * i + (j + 1) % 4)
        for i in range(64) for j in range(4)
    ]
    pts = raise_contact_vertices(points, faces, surfaces, lambda _: Vector((side, 0, 0)), name)
    return mesh_object(name, pts, faces, material)


def headband_pad(name, arch, head, material, mesh_object):
    points = []
    for p in arch:
        for delta, bottom in ((-0.065, False), (0.065, False), (0.065, True), (-0.065, True)):
            top = p + Vector((0, delta, -0.027))
            scalp = head.ray_cast(Vector((top.x, top.y, 19.5)), Vector((0, 0, -1)), 4)[0]
            z = min(top.z - 0.014, max(top.z - 0.33, scalp.z + 0.026)) if scalp is not None else top.z - 0.075
            points.append(Vector((top.x, top.y, z if bottom else top.z)))
    faces = [
        (4 * i + j, 4 * (i + 1) + j, 4 * (i + 1) + (j + 1) % 4, 4 * i + (j + 1) % 4)
        for i in range(len(arch) - 1) for j in range(4)
    ]
    faces.extend([(3, 2, 1, 0), tuple(4 * (len(arch) - 1) + i for i in range(4))])
    return mesh_object(name, points, faces, material)
