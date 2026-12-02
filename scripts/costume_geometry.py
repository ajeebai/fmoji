"""Fitted costume pieces and the sculpted crown character."""
import math

from mathutils import Vector


def make_costumes(eye, cornea, radii, mouth_z, crown, surfaces, radial, clear, material, mesh, tube, bead, join):
    frontward = Vector((0, -1, 0))
    eye_front = cornea.y - radii.y

    def front(x, z, fallback):
        hits = (surface.ray_cast(Vector((x, -3, z)), -frontward, 5.0)[0] for surface in surfaces)
        return min((p.y for p in hits if p is not None), default=fallback)

    def band(name, centers, width, finish, closed=False):
        vertices = []
        outward_vectors = []
        for p in centers:
            outward = Vector((p.x, p.y, 0)).normalized()
            outward_vectors.append(outward)
            for up, outside in ((1, 1), (-1, 1), (-1, 0), (1, 0)):
                q = p + Vector((0, 0, width * up))
                seat = radial(Vector((0, 0, q.z)), outward, surfaces, 0.026)
                if seat is not None and q.dot(outward) < seat.dot(outward):
                    q = seat
                vertices.append(q + outward * (0.013 * outside))
        count = len(centers)
        # A strap bridges sharp drops in the crest instead of cutting through
        # from the end of a spike to the sample immediately behind it.
        radii = [max(vertices[i*4+j].dot(outward) for j in range(4))
                 for i, outward in enumerate(outward_vectors)]
        for i, outward in enumerate(outward_vectors):
            envelope = max(radii[k] - 0.049*abs(k-i) for k in range(max(0, i-14), min(count, i+15)))
            shift = outward * (envelope - radii[i])
            for j in range(4):
                vertices[i*4+j] += shift
        faces = [(i*4+j, i*4+(j+1)%4, ((i+1)%count)*4+(j+1)%4, ((i+1)%count)*4+j)
                 for i in range(count if closed else count-1) for j in range(4)]
        if not closed:
            faces += [(3, 2, 1, 0), tuple(range((count-1)*4, count*4))]
        vertices = clear(vertices, faces, surfaces, lambda p: Vector((p.x, p.y, 0)).normalized(), name, step=0.024)
        return mesh(name, vertices, faces, finish)

    def orbit(start, end, height, steps, gap=0.032):
        points = []
        for i in range(steps + 1):
            t = i / steps
            a = start + (end - start) * t
            v = Vector((math.sin(a), -math.cos(a), 0))
            axis = Vector((0, 0, height(t, a)))
            point = radial(axis, v, surfaces, gap)
            points.append(point if point is not None else axis + v * 1.16)
        return points

    def wrapped_between(first, last, direction, height, steps):
        start = math.atan2(first.x, -first.y)
        end = math.atan2(last.x, -last.y) + direction * math.tau

        def join_weight(t):
            t = min(t * 13, 1.0)
            return 1.0 - t * t * (3.0 - 2.0 * t)

        def seam_height(t, angle):
            base = height(angle)
            return base + (first.z - base)*join_weight(t) + (last.z - base)*join_weight(1 - t)

        path = orbit(start, end, seam_height, steps)
        start_radius, end_radius = math.hypot(first.x, first.y), math.hypot(last.x, last.y)
        start_push = start_radius - math.hypot(path[0].x, path[0].y)
        end_push = end_radius - math.hypot(path[-1].x, path[-1].y)
        for i, p in enumerate(path):
            t = i / steps
            radial_dir = Vector((p.x, p.y, 0)).normalized()
            path[i] = p + radial_dir * (start_push * join_weight(t) + end_push * join_weight(1 - t))
        return path

    cotton = material("Acc_VandalShell", (0.22, 0.020, 0.035), rough=0.91, metal=0, coat=0)
    edge = material("Acc_VandalBinding", (0.082, 0.008, 0.018), rough=0.86, metal=0, coat=0)
    rows, cols = 24, 68
    points, faces = [], []
    directions = [Vector((math.sin((i/cols*2-1)*0.69), -math.cos((i/cols*2-1)*0.69), 0))
                  for i in range(cols+1)]
    cloth_radii = []
    for row in range(rows + 1):
        v = row / rows
        for col in range(cols + 1):
            u = 2 * col / cols - 1
            s = abs(u)
            direction = directions[col]
            top = mouth_z + 0.277 + 0.174 * math.exp(-(u / 0.32)**2) - 0.052*s
            bottom = mouth_z - 0.337 + 0.54 * s ** 1.45 - 0.025*u
            z = top * (1 - v) + bottom * v
            axis = Vector((0,0,z))
            seat = radial(axis,direction,surfaces,0)
            top_seat = radial(Vector((0,0,top)),direction,surfaces,0)
            top_depth = direction.dot(top_seat) if top_seat is not None else 1.23
            depth = direction.dot(seat) if seat is not None else 0.0
            depth = max(depth,top_depth*(1-0.23*v))
            fold = 0.023 * (1 + math.cos(7.7*u + 8.4*v)) * math.sin(math.pi*v) * (1-0.68*s)
            drape = 0.072 * (1 - s*s) * math.sin(math.pi*v)**0.65
            cloth_radii.append(depth + 0.030 + drape + fold)
            points.append(axis)
    for _ in range(7):
        previous = cloth_radii[:]
        for row in range(rows+1):
            for col in range(cols+1):
                i = row*(cols+1)+col
                near = [previous[j*(cols+1)+k] for j,k in ((row-1,col),(row+1,col),(row,col-1),(row,col+1))
                        if 0 <= j <= rows and 0 <= k <= cols]
                cloth_radii[i] = max(previous[i],sum(near)/len(near)-0.014)
    points = [p + directions[i%(cols+1)] * cloth_radii[i] for i,p in enumerate(points)]
    for row in range(rows):
        for col in range(cols):
            i = row * (cols + 1) + col
            faces.append((i, i+cols+1, i+cols+2, i+1))
    def away(point):
        return Vector((point.x,point.y,0)).normalized()
    points = clear(points,faces,surfaces,away,"Vandal cloth panel",step=0.019)
    points = [p + away(p) * 0.014 for p in points]
    panel = mesh("VandalBandanaPanel", points, faces, cotton)
    uv = panel.data.uv_layers.new(name="Cloth")
    for loop in panel.data.loops:
        row, col = divmod(loop.vertex_index, cols + 1)
        uv.data[loop.index].uv = (col / cols, 1 - row / rows)

    border = points[:cols+1] + [points[i*(cols+1)+cols] for i in range(1, rows+1)]
    border += [points[rows*(cols+1)+i] for i in range(cols-1, -1, -1)]
    border += [points[i*(cols+1)] for i in range(rows-1, 0, -1)]
    hem = tube("VandalRolledHem", border, 0.010, segs=8, mat=edge, closed=True)
    hem_points = clear([v.co.copy() for v in hem.data.vertices],
                       [tuple(f.vertices) for f in hem.data.polygons], surfaces,
                       away, "Vandal rolled hem", step=0.017)
    for vertex, point in zip(hem.data.vertices, hem_points):
        vertex.co = point
    hem.data.update()
    parts = [panel, hem]
    wrap = wrapped_between(points[cols]+Vector((-0.024, 0.013, -0.053)),
                           points[0]+Vector((0.024, 0.013, -0.053)), 1,
                           lambda a: mouth_z+0.198-0.21*math.sin(a)**4, 166)
    parts.append(band("VandalTiedBand", wrap, 0.046, cotton))
    knot = wrap[len(wrap)//2] + Vector((0, 0.071, 0.008))
    parts.append(bead("VandalKnot", knot, (0.084, 0.051, 0.059), cotton))
    for side in (-1, 1):
        verts = []
        for i in range(19):
            t = i / 18
            reach = 0.038 + 0.21*t - 0.087*t*t
            center = knot + Vector((side * reach, 0.02 + 0.078*t, -0.018 - (0.22+0.05*side)*t))
            width = 0.040*math.sin(math.pi*min(0.88, 0.27+0.70*t)) + 0.004
            twist = side * (0.32 + 0.71*t)
            across = Vector((math.cos(twist)*width, math.sin(twist)*width, side*0.22*width))
            verts.extend((center - across, center + across))
        tails = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(18)]
        verts = clear(verts, tails, surfaces, lambda _: -frontward, "Vandal hanging knot tail", step=0.012)
        parts.append(mesh("VandalTaperedTie", verts, tails, cotton))
    join("Acc_Vandal", parts)

    leather = material("Acc_PiratePatchFrame", (0.036, 0.019, 0.015), rough=0.82, metal=0, coat=0.10)
    piping = material("Acc_PiratePatchBinding", (0.010, 0.009, 0.012), rough=0.64, metal=0, coat=0)
    thread = material("Acc_PiratePatchThread", (0.43, 0.30, 0.19), rough=0.88, metal=0, coat=0)
    cx, cz = eye.x + 0.012, eye.z + 0.008
    edge_points = []
    for i in range(64):
        a = math.tau * i / 64
        c, s = math.cos(a), math.sin(a)
        x = cx + 0.268 * c * (0.86 + 0.15 * s)
        z = cz + 0.216 * s + 0.030 * c
        eye_parameter = ((x-cornea.x)/radii.x)**2 + ((z-cornea.z)/radii.z)**2
        eye_limit = cornea.y - radii.y * math.sqrt(max(0.0, 1-eye_parameter)) if eye_parameter < 1 else 0.0
        y = min(front(x, z, cornea.y) - 0.032, eye_limit - 0.034)
        edge_points.append(Vector((x, y, z)))
    for _ in range(6):
        depths = [p.y for p in edge_points]
        for i, p in enumerate(edge_points):
            p.y = min(p.y, 0.58*p.y + 0.21*(depths[i-1]+depths[(i+1)%64]))
    center = Vector((cx, min(eye_front - 0.049, min(p.y for p in edge_points) - 0.027), cz))
    patch_points = [center]
    for r in (0.20, 0.40, 0.61, 0.81, 1.0):
        for p in edge_points:
            q = center.lerp(p, r)
            q.y = center.y + (p.y-center.y)*r**1.6 - 0.019*math.sin(math.pi*r)
            patch_points.append(q)
    n = len(edge_points)
    patch_faces = [(0, i+1, (i+1)%n+1) for i in range(n)]
    for row in range(4):
        low = 1 + row*n
        high = low+n
        patch_faces.extend((low+i, high+i, high+(i+1)%n, low+(i+1)%n) for i in range(n))
    lining = [p+Vector((0, 0.012, 0)) for p in edge_points]
    patch_points.extend(lining)
    offset = 1 + 4*n
    patch_faces.extend((offset+i, offset+i+n, offset+(i+1)%n+n, offset+(i+1)%n) for i in range(n))
    patch_faces.append(tuple(1+5*n+i for i in reversed(range(n))))
    patch_points = clear(patch_points, patch_faces, surfaces, lambda _: frontward, "Pirate leather cup")
    center = patch_points[0]
    edge_points = patch_points[1+4*n:1+5*n]
    cup = mesh("PirateLeatherCup", patch_points, patch_faces, leather)
    parts = [cup, tube("PirateRolledEdge", edge_points, 0.010, segs=9, mat=piping, closed=True)]
    stitched = patch_points[1+3*n:1+4*n]
    for i in range(0, n, 2):
        p, q = stitched[i].lerp(edge_points[i], 0.45), stitched[(i+1)%n].lerp(edge_points[(i+1)%n], 0.45)
        parts.append(tube("PirateSaddleStitch", [p+frontward*0.012,q+frontward*0.012],0.0038, segs=5, mat=thread))

    # One strap skirts the open eye above the brow and returns behind the head.
    loop = wrapped_between(edge_points[24], edge_points[59], -1,
                           lambda a: cz + 0.19 + 0.15*max(0, math.cos(a))
                           - 0.22*max(0, -math.cos(a))**0.66, 184)
    parts.append(band("PirateHeadStrap", loop, 0.019, piping))
    join("Acc_PiratePatch", parts)

    ivory = material("Acc_ScouterFrame", (0.58, 0.60, 0.52), rough=0.36, metal=0.06, coat=0.32)
    graphite = material("Acc_ScoutGasket", (0.029, 0.040, 0.030), rough=0.69, metal=0, coat=0.05)
    lens = material("Acc_ScoutGlass", (0.081, 0.74, 0.088), rough=0.17, metal=0, coat=0.52, alpha=0.46)
    scan = material("Acc_ScoutReadout", (0.41, 1.0, 0.36), rough=0.31, metal=0, coat=0.12)
    sx, sz, sy = eye.x + 0.026, eye.z + 0.013, eye_front - 0.129

    def viewfinder(x, z, protrusion=0):
        y = sy + 0.21 * x
        return Vector((sx+x, min(y, front(sx+x, sz+z, y+0.07)-0.06)-protrusion, sz+z))

    contour = []
    for i in range(60):
        a = math.tau * i / 60
        c, s = math.cos(a), math.sin(a)
        contour.append(viewfinder(math.copysign(abs(c)**0.45, c)*0.258, math.copysign(abs(s)**0.57, s)*0.159))
    n = len(contour)
    lens_verts = contour + [p+Vector((0,0.016,0)) for p in contour]
    lens_faces = [tuple(range(n)), tuple(reversed(range(n, 2*n)))]
    lens_faces.extend((i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n))
    parts = [mesh("ScouterDisplay", lens_verts, lens_faces, lens),
             tube("ScouterLensSeal", contour, 0.011, segs=8, mat=graphite, closed=True)]
    for side in (-1, 1):
        path = [viewfinder(side*0.165, 0.036, 0.029), viewfinder(side*0.165, 0.092, 0.029),
                viewfinder(side*0.098, 0.092, 0.029)]
        parts.append(tube("ScouterTrackingBracket", path, 0.0037, segs=6, mat=scan))
    for i, width in enumerate((0.092, 0.059, 0.032)):
        parts.append(tube("ScouterSignal", [viewfinder(-0.158, -0.079-0.017*i, 0.030),
            viewfinder(-0.158+width, -0.079-0.017*i, 0.030)], 0.0037, segs=6, mat=scan))
    reach = orbit(0.39, 1.39, lambda t, a: sz+0.085+0.19*math.sin(math.pi*t*0.86), 60)
    reach.insert(0, viewfinder(0.254, 0.063, -0.008))
    parts.append(band("ScouterTempleSupport", reach, 0.041, ivory))
    mount = reach[-1]
    pod_at = mount+Vector((0.047, -0.017, -0.051))

    def receiver_block(name, center, size, corner, finish):
        profile = []
        for j in range(4):
            central = j * math.pi/2 + math.pi/4
            oy = math.copysign(size.y-corner, math.cos(central))
            oz = math.copysign(size.z-corner, math.sin(central))
            for i in range(7):
                a = central + (i/6 - 0.5)*math.pi/2
                profile.append((oy+corner*math.cos(a), oz+corner*math.sin(a)))
        n = len(profile)
        vertices = [center + Vector((size.x*depth, y*chamfer, z*chamfer))
                    for depth,chamfer in ((-1,0.80),(-0.68,1),(0.72,1),(1,0.84)) for y,z in profile]
        polygons = [tuple(reversed(range(n))), tuple(3*n+i for i in range(n))]
        polygons.extend((row*n+i, row*n+(i+1)%n, (row+1)*n+(i+1)%n, (row+1)*n+i)
                        for row in range(3) for i in range(n))
        return mesh(name, vertices, polygons, finish)

    # Check the padded back of the rigid case against the ear over its full height.
    outward = Vector((1,0,0))
    for surface in surfaces:
        for dy in (-0.105, 0, 0.105):
            for dz in (-0.128, -0.071, 0, 0.071, 0.128):
                origin = Vector((2.8,pod_at.y+dy,pod_at.z+dz))
                hit = surface.ray_cast(origin, -outward, 3.0)[0]
                if hit is not None:
                    pod_at.x = max(pod_at.x, hit.x + 0.076)
    parts.append(receiver_block("ScouterSeat", pod_at+Vector((-0.022,0,0)), Vector((0.040,0.099,0.121)),0.033,graphite))
    receiver = receiver_block("ScouterCeramicReceiver", pod_at, Vector((0.063,0.129,0.153)),0.027,ivory)
    housing = clear([v.co.copy() for v in receiver.data.vertices],
                    [tuple(f.vertices) for f in receiver.data.polygons], surfaces,
                    lambda _: outward, "Scouter back housing", step=0.007)
    for vertex, point in zip(receiver.data.vertices, housing):
        vertex.co = point
    receiver.data.update()
    parts.append(receiver)
    plate = pod_at+Vector((0.062,0.004,-0.005))
    parts.append(receiver_block("ScouterInsetPanel",plate,Vector((0.011,0.095,0.112)),0.018,graphite))
    parts.append(receiver_block("ScouterReceiverLED",plate+Vector((0.014,-0.031,0.025)),Vector((0.006,0.024,0.052)),0.007,scan))
    for z in (-0.075,-0.050):
        parts.append(receiver_block("ScouterInsetVent",plate+Vector((0.015,0.027,z)),Vector((0.005,0.039,0.006)),0.004,ivory))
    connector = [mount, mount.lerp(pod_at,0.48)+Vector((0.009,0,0.032)),pod_at+Vector((-0.022,0,0.066))]
    parts.append(tube("ScouterCaseNeck", connector, 0.033, segs=12, mat=ivory))
    join("Acc_Scouter", parts)

    soot = material("Acc_DevilSoot", (0.004, 0.0045, 0.007), rough=0.39, metal=0, coat=0.25)
    glass = material("Acc_DevilEyes", (0.79, 0.004, 0.008), rough=0.21, metal=0, coat=0.4)
    seat = crown + Vector((0, -0.115, 0.047))
    down = Vector((0, 0, -1))
    seat.z = max((hit.z for surface in surfaces for x in (-0.14, 0, 0.14) for y in (0, -0.13, -0.22)
                  if (hit := surface.ray_cast(seat+Vector((x, y, 1)), down, 3)[0]) is not None), default=seat.z) + 0.019
    def at(x, y, z):
        return seat + Vector((x, y, z))
    body = [bead("DevilSeatedBody", at(0, 0, 0.139), (0.158, 0.117, 0.144), soot),
            bead("DevilHead", at(0, -0.013, 0.319), (0.196, 0.147, 0.163), soot)]
    feet = []
    for side in (-1, 1):
        foot = at(side*0.115, -0.163, 0)
        heights = [hit.z for surface in surfaces if (hit := surface.ray_cast(foot+Vector((0,0,1)), down, 3)[0]) is not None]
        foot.z = max(heights, default=seat.z-0.04) + 0.048
        shoe = bead("DevilPerchedFoot", foot, (0.068, 0.088, 0.038), soot)
        points = clear([foot + v.co for v in shoe.data.vertices],
                       [tuple(f.vertices) for f in shoe.data.polygons], surfaces,
                       lambda _: -down, shoe.name, step=0.009)
        for vertex, point in zip(shoe.data.vertices, points):
            vertex.co = point - foot
        shoe.data.update()
        feet.append(shoe)
        body.append(tube("DevilFoldedLeg", [at(side*0.107,-0.021,0.10), at(side*0.15,-0.09,0.077),
                                           foot+Vector((0,0.028,0.02))], 0.043, segs=12, mat=soot))
        body.append(tube("DevilBentArm", [at(side*0.136,-0.018,0.214),at(side*0.177,-0.044,0.154),
                                         at(side*0.134,-0.128,0.105)],0.030, segs=12, mat=soot))
        # Swept asymmetric horn tips and a small, heavy-lidded eye.
        h = 0.022 * side
        horn = bead("DevilHorn", at(side*0.135,0.010,0.450+h), (0.071,0.056,0.091), soot)
        for vertex in horn.data.vertices:
            weight = max(0.0, (vertex.co.z+0.03)/0.12)
            vertex.co.x = vertex.co.x*(1-0.68*weight) + side*0.069*weight**1.55
            vertex.co.y += 0.043*weight**2
        body.append(horn)
        eye_bead = bead("DevilEmberEye", at(side*0.073, -0.140, 0.331), (0.043,0.015,0.021), glass)
        eye_bead.rotation_euler.y = -side * 0.26
        body.append(eye_bead)
    tail_origin = at(0.094, 0.055, 0.143)
    tail_end = at(0.358, 0.066, 0.260)
    tail = [tube("DevilTail", [tail_origin, at(0.205,0.094,0.133), at(0.307,0.10,0.166), tail_end],
                 0.022, segs=10, mat=soot)]
    a, b = tail_end + Vector((-.030,0,.000)), tail_end + Vector((.020,0,-.021))
    c, d = tail_end + Vector((.054,-.005,.055)), tail_end+Vector((0,0,.045))
    arrow = [p+Vector((0,y,0)) for y in (-.014,.014) for p in (a,b,c,d)]
    tail.append(mesh("DevilTailSpade", arrow, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], soot))
    group = join("Acc_PerchDevil", feet+body+tail)
    return [("DevilBodyPivot", group, body, at(0, 0, 0.09)), ("DevilTailPivot", group, tail, tail_origin)]
