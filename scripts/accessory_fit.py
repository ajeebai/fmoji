"""Fit each rigid frame against the face and the layers beneath it."""
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree


FIT_POSES = {
    "Neutral": {},
    "Puffed": {"cheekPuff": 1.0},
    "Squint": {"cheekSquintLeft": 1.0, "cheekSquintRight": 1.0, "eyeSquintLeft": 0.8, "eyeSquintRight": 0.8},
    "Sneer left": {"noseSneerLeft": 1.0, "browDownLeft": 1.0},
    "Sneer right": {"noseSneerRight": 1.0, "browDownRight": 1.0},
    "Brows up": {"browOuterUpLeft": 1.0, "browOuterUpRight": 1.0, "eyeWideLeft": 1.0, "eyeWideRight": 1.0},
    "Mid blink": {"eyeBlinkLeft": 0.5, "eyeBlinkRight": 0.5, "eyeBlinkLeftCurve": 1.0, "eyeBlinkRightCurve": 1.0},
    "Speech": {"jawOpen": 0.66, "mouthFunnel": 0.55, "mouthPucker": 0.25},
}


def face_geometry(parts, weights, step=lambda p: p, anchors=None):
    points, faces = [], []
    for obj in parts:
        offset = len(points)
        basis = [v.co.copy() for v in obj.data.vertices]
        shape_keys = obj.data.shape_keys
        if shape_keys:
            for action, weight in weights.items():
                shape = shape_keys.key_blocks.get(action)
                if shape is not None:
                    for i, vertex in enumerate(shape.data):
                        basis[i] += (vertex.co - obj.data.vertices[i].co) * weight
        deform = placement(anchors.get(obj), weights) if anchors else lambda p: p
        points.extend(step(deform(obj.matrix_world @ p)) for p in basis)
        faces.extend(tuple(i + offset for i in face.vertices) for face in obj.data.polygons)
    return points, faces


def placement(anchor, weights):
    if anchor is None:
        return lambda p: p
    pivot, poses = anchor
    rotation = Quaternion()
    shift = Vector()
    for name, (delta, turn) in poses.items():
        weight = weights.get(name, 0)
        if weight:
            shift += delta * weight
            rotation = rotation @ Quaternion().slerp(turn, weight)
    return lambda point: pivot + shift + rotation @ (point - pivot)


def tree_for(parts, weights, anchors=None, step=lambda p: p):
    points, faces = face_geometry(parts, weights, step, anchors)
    return BVHTree.FromPolygons(points, faces)


def wear_reach(obj, factors, travel):
    """Let part of an accessory stay seated as layered eyewear moves forward."""
    if travel <= 0 or not any(factors):
        return
    delta = obj.matrix_world.inverted().to_3x3() @ Vector((0, travel, 0))
    if obj.data.shape_keys is None:
        obj.shape_key_add(name="Basis", from_mix=False)
    correction = obj.shape_key_add(name="wearReach", from_mix=False)
    for vertex, factor in zip(correction.data, factors):
        vertex.co += delta * factor


def seat_temple_arms(parts, offsets, scenarios, anchor):
    """Clear the temples without pulling the ear hooks forward with the lenses."""
    near = offsets["skin"]
    extra = max(offsets.values()) - near
    for arm in (part for part in parts if "Arm_" in part.name):
        world = arm.matrix_world
        inverse = world.inverted()
        points = [world @ vertex.co for vertex in arm.data.vertices]
        faces = [tuple(face.vertices) for face in arm.data.polygons]
        side = 1.0 if points[0].x > 0.0 else -1.0
        outward = Vector((side, 0.0, 0.0))
        lifts = {max(near, lift) for lift in offsets.values()}
        section = arm.get("templeSection", 1)
        stations = [sum((p.y for p in points[i:i + section])) / section for i in range(0, len(points), section)]
        factors = [max(0.0, min(1.0, (stations[i // section] + 1.09) / 0.71)) for i in range(len(points))]
        factors = [t * t * (3 - 2 * t) for t in factors]
        for p, factor in zip(points, factors):
            p.y += near * factor

        def worn(transform, lift):
            forward = Vector((0, -lift, 0))
            reach = Vector((0, lift - near, 0))
            return [transform(p + reach * f) + forward for p, f in zip(points, factors)]

        for _ in range(5):
            shifts = [0.0] * len(points)
            for _, weights, layers in scenarios:
                transform = placement(anchor, weights)
                for lift in lifts:
                    for i, point in enumerate(worn(transform, lift)):
                        # Once the hook crosses above the pinna, a side ray sees
                        # the outside of the ear. The hook is seated behind it.
                        if stations[i // section] > 0.10:
                            continue
                        hit, _, _, _ = layers["skin"].ray_cast(
                            Vector((side * 2.2, point.y, point.z)), -outward, 2.2,
                        )
                        if hit is not None:
                            shifts[i] = max(shifts[i], (hit - point).dot(outward) + 0.018)
            if max(shifts) < 0.0002:
                break
            # Move whole cross-sections with a smooth falloff along the arm.
            # Correcting vertices independently can introduce angular dents.
            section_shifts = [max(shifts[i:i + section]) for i in range(0, len(points), section)]
            smooth_shifts = [max(section_shifts[j] * (1 - ((i-j) / 7)**2) ** 2
                                 for j in range(max(0, i-6), min(len(stations), i+7)))
                             for i in range(len(stations))]
            points = [p + outward * smooth_shifts[i // section] for i, p in enumerate(points)]

        for pose, weights, layers in scenarios:
            transform = placement(anchor, weights)
            for lift in lifts:
                worn_points = worn(transform, lift)
                if BVHTree.FromPolygons(worn_points, faces).overlap(layers["skin"]):
                    raise RuntimeError(f"{arm.name} intersects the head in {pose}")
                for tip in worn_points[-section:]:
                    ear, _, _, _ = layers["skin"].ray_cast(Vector((side * 2.2, tip.y, tip.z)), -outward, 2.2)
                    if ear is None or (ear - tip).dot(outward) < 0.035:
                        raise RuntimeError(f"{arm.name} tip is exposed on the outside of the ear in {pose}")
        for vertex, point in zip(arm.data.vertices, points):
            vertex.co = inverse @ point
        arm.data.update()
        wear_reach(arm, factors, extra)
        if "templeSection" in arm:
            del arm["templeSection"]


def fit_frames(groups, face, face_details, anchors):
    """Fit the optical front over facial layers and seat the temple arms."""
    placements = {obj: (pivot, poses) for obj, pivot, poses in anchors}
    scenarios = []
    for name, weights in FIT_POSES.items():
        layers = {"skin": tree_for(face, weights)}
        for layer, (parts, group) in face_details.items():
            transform = placement(placements.get(group), weights)
            layers[layer] = tree_for(parts, weights, placements, transform)
        scenarios.append((name, weights, layers))

    result = {}
    for name, (group, *parts) in groups.items():
        front = [part for part in parts if "Arm_" not in part.name]
        offsets = {layer: 0.0 for layer in scenarios[0][2]}
        for pose, weights, layers in scenarios:
            transform = placement(placements[group], weights)
            points, faces = face_geometry(front, {}, transform)
            for layer, collider in layers.items():
                lift = offsets[layer]
                while True:
                    frame = BVHTree.FromPolygons(
                        [(p.x, p.y - lift, p.z) for p in points], faces
                    )
                    if not frame.overlap(collider):
                        break
                    lift += 0.012
                    if lift > 0.240:
                        raise RuntimeError(f"{name} cannot clear {layer} in {pose}")
                offsets[layer] = lift
        # A small reserve gives near-contact edges room for export quantization.
        result[group] = {key: value + 0.012 for key, value in offsets.items()}
        seat_temple_arms(parts, result[group], scenarios, placements[group])
        print(f"Eyewear fit {name}: {result[group]} across {len(scenarios)} poses")
    return result


def clear_nose_rest(obj, anchor, offsets, surfaces):
    """Check the worn support through the same layer spacing used by the studio."""
    near = offsets["skin"]
    travel = max(offsets.values()) - near
    lifts = {max(near, value) for value in offsets.values()}
    local_outward = obj.matrix_world.inverted().to_3x3() @ Vector((0, -0.0045, 0))
    for _ in range(35):
        touched = set()
        for weights, head in zip(FIT_POSES.values(), surfaces):
            attach = placement(anchor, weights)
            for lift in lifts:
                translation = Vector((0, -lift, 0))
                reach = (lift - near) / travel if travel else 0.0
                points, faces = face_geometry([obj], {"wearReach": reach}, lambda p: attach(p) + translation)
                intersections = BVHTree.FromPolygons(points, faces).overlap(head)
                touched.update(i for face, _ in intersections for i in faces[face])
        if not touched:
            return
        for i in touched:
            obj.data.vertices[i].co += local_outward
            if obj.data.shape_keys:
                for key in obj.data.shape_keys.key_blocks:
                    key.data[i].co += local_outward
        obj.data.update()
    raise RuntimeError(f"{obj.name} still clips the nose")
