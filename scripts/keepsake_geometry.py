"""Small everyday objects, fitted to the crown or hung from the lobe."""
import math
from mathutils import Vector


def solid_panel(name, center, outline, thickness, material, mesh, tube):
    front = [center + Vector((x, -thickness * 0.5, z)) for x, z in outline]
    back = [p + Vector((0, thickness, 0)) for p in front]
    count = len(front)
    faces = [tuple(range(count)), tuple(range(2 * count - 1, count - 1, -1))]
    faces.extend((i, count + i, count + (i + 1) % count, (i + 1) % count) for i in range(count))
    fill = mesh(name, front + back, faces, material)
    for face in fill.data.polygons:
        face.use_smooth = False
    edge = tube(name + "RolledEdge", [p.lerp(q, 0.5) for p, q in zip(front, back)],
                thickness * 0.48, segs=8, mat=material, closed=True, fixed_up=Vector((0, -1, 0)))
    return [fill, edge]


def wind_up_key(surfaces, radial_point, clear, material, mesh, tube, bead):
    """Clockwork spindle on a shallow leather gasket fitted to the rear scalp."""
    axis = Vector((0, 1, 0))
    anchor = Vector((0, 0, 16.93))
    count = 40
    angles = [i * math.tau / count for i in range(count)]
    seats = [anchor + Vector((0.115 * math.cos(a), 0, 0.092 * math.sin(a))) for a in angles]
    inner = [radial_point(point, axis, surfaces, 0.012) for point in [*seats, anchor]]
    collar_depth = max(point.y for point in inner) + 0.040
    outer = [Vector((point.x, collar_depth, point.z)) for point in seats]
    faces = [tuple(reversed(range(count, 2 * count)))]
    faces.extend((i, i + count, (i + 1) % count + count, (i + 1) % count) for i in range(count))
    faces.extend((2 * count, i, (i + 1) % count) for i in range(count))
    points = clear(inner[:-1] + outer + inner[-1:], faces, surfaces, lambda _: axis, "Wind-up key seat")
    rubber = material("AccWindKeyGasket", (0.062, 0.037, 0.038), rough=0.77, metal=0, coat=0.02)
    bronze = material("AccWindKeyCollar", (0.32, 0.18, 0.079), rough=0.33, metal=0.78, coat=0.20)
    brass = material("AccWindKeyBrass", (0.485, 0.262, 0.089), rough=0.25, metal=0.83, coat=0.43)
    seat = Vector((anchor.x, collar_depth, anchor.z))
    pivot = seat + axis * 0.193
    fixed = [
        mesh("WindUpKeySeat", points, faces, rubber),
        bead("WindUpKeyCollar", seat, (0.084, 0.043, 0.075), bronze),
        tube("WindUpKeySpindle", [seat, pivot], 0.043, segs=18, mat=bronze),
    ]
    moving = [bead("WindUpKeyHub", pivot, (0.090, 0.048, 0.083), brass)]
    for side in (-1, 1):
        points = []
        for a in angles:
            x = side * (0.148 + 0.104 * math.cos(a))
            height = 0.085 + 0.024 * math.cos(a)
            points.append(pivot + Vector((x, 0.012 * math.sin(a), height * math.sin(a))))
        moving.append(tube(f"WindUpKeyBow_{side}", points, 0.034, segs=14, mat=brass, closed=True))
    return fixed, moving, pivot


def ear_trumpet(ear, front, ear_mount, material, mesh, tube, bead):
    """An enamel listening horn on a small hinged ear clip."""
    edge = material("AccTrumpetChrome", (0.59, 0.66, 0.73), rough=0.21, metal=0.93, coat=0.35)
    lacquer = material("AccTrumpetEnamel", (0.067, 0.36, 0.32), rough=0.29, metal=0.22, coat=0.65)
    inner = material("AccTrumpetInterior", (0.023, 0.096, 0.085), rough=0.43, metal=0.40, coat=0.16)
    mount = front(ear.x + 0.213, ear.z + 0.091, 0.042)
    pivot = mount + Vector((0.110, -0.053, 0.012))
    fixed = [
        ear_mount("EarTrumpetSeat", mount.x, mount.z, front, edge, mesh),
        tube("EarTrumpetArm", [mount, mount.lerp(pivot, 0.55) + Vector((0, -0.008, 0.018)), pivot],
             0.023, segs=14, mat=edge),
        bead("EarTrumpetHinge", pivot, (0.036, 0.029, 0.032), edge),
    ]

    rings, sections = 20, 48
    centers = [pivot + Vector((0.018 + 0.096 * t + 0.076 * t * t, -0.020 - 0.025 * t,
                               -0.025 - 0.259 * t)) for t in (i / (rings - 1) for i in range(rings))]
    vertices = []
    for i, center in enumerate(centers):
        direction = (centers[min(i + 1, rings - 1)] - centers[max(i - 1, 0)]).normalized()
        u = direction.cross(Vector((0, 1, 0))).normalized()
        v = direction.cross(u)
        radius = 0.027 + 0.094 * (i / (rings - 1)) ** 2.36
        for layer in (0.0, -0.009):
            for j in range(sections):
                angle = j * math.tau / sections
                vertices.append(center + (u * math.cos(angle) + v * math.sin(angle)) * (radius + layer))

    faces = []
    for i in range(rings - 1):
        a = i * sections * 2
        b = a + sections * 2
        for j in range(sections):
            k = (j + 1) % sections
            faces.append((a+j, a+k, b+k, b+j))
            faces.append((a+j+sections, b+j+sections, b+k+sections, a+k+sections))
    lip = (rings - 1) * sections * 2
    for j in range(sections):
        k = (j + 1) % sections
        faces.extend(((j, j+sections, k+sections, k), (lip+j, lip+k, lip+k+sections, lip+j+sections)))
    horn = mesh("EarTrumpetBell", vertices, faces, lacquer)
    horn.data.materials.append(inner)
    for face in horn.data.polygons[: 2 * (rings - 1) * sections]:
        if face.index % 2:
            face.material_index = 1
    rim = tube("EarTrumpetRim", vertices[lip:lip+sections], 0.009, segs=10, mat=edge, closed=True)
    return fixed, [horn, rim], pivot


def make_headwear(items, seat_y, surface, surfaces, raise_contact, material, mesh, tube, bead, join, rgb):
    """Each keepsake has a compact fitted underside hidden by its own silhouette."""
    for item in items:
        group = item["group"]
        paper_boat = item["profile"] == "paperBoat"
        rx, ry = (0.30, 0.19) if paper_boat else (0.33, 0.22)
        base_color = material(group + "Shell", rgb(item["color"]), rough=0.88 if paper_boat else 0.32,
                              metal=0.0 if paper_boat else 0.18, coat=0.04 if paper_boat else 0.70)
        accent = material(group + "Ink", rgb("#b43a2d" if paper_boat else "#e5bf76"), rough=0.48, metal=0.20, coat=0.22)
        lining = material(group + "Lining", rgb("#e7d8b5" if paper_boat else "#366e61"), rough=0.72, metal=0, coat=0)
        seat = [Vector((math.cos(a)*rx, seat_y + math.sin(a)*ry, 0)) for a in
                (i * math.tau / 64 for i in range(64))]
        slope = (surface(0, seat_y + 0.12).z - surface(0, seat_y - 0.12).z) / 0.24
        top = max(surface(p.x, p.y).z - slope * (p.y - seat_y)
                  for p in seat + [Vector((0, seat_y, 0))]) + 0.041
        lo = [Vector((p.x, p.y, surface(p.x, p.y).z + 0.018)) for p in seat]
        hi = [Vector((p.x, p.y, top + slope * (p.y - seat_y))) for p in seat]
        n = len(seat)
        points = lo + hi + [Vector((0, seat_y, surface(0, seat_y).z + 0.018))]
        faces = [tuple(range(n, 2*n))]
        faces.extend((i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n))
        faces.extend((2*n, (i+1) % n, i) for i in range(n))
        points = raise_contact(points, faces, surfaces, lambda _: Vector((0, 0, 1)), group + "Footing")
        parts = [mesh(group + "Footing", points, faces, lining)]
        z = top - 0.020
        if paper_boat:
            # A continuous low hull with a pair of folded paper peaks and a keel seam.
            hull = [(-0.54, 0, 0.155), (-0.35, -0.236, 0.107), (0.35, -0.236, 0.107), (0.54, 0, 0.155),
                    (0.35, 0.236, 0.107), (-0.35, 0.236, 0.107)]
            keel = [(-0.30, 0, 0.015), (-0.22, -0.15, 0), (0.22, -0.15, 0), (0.30, 0, 0.015),
                    (0.22, 0.15, 0), (-0.22, 0.15, 0)]
            vertices = [Vector((x, seat_y+y, z+h)) for x,y,h in keel + hull]
            hull_faces = [tuple(reversed(range(6))), tuple(range(6, 12))]
            hull_faces.extend((i, (i+1)%6, (i+1)%6+6, i+6) for i in range(6))
            folded = mesh(group + "Hull", vertices, hull_faces, base_color)
            for f in folded.data.polygons:
                f.use_smooth = False
            peak = [Vector((x, seat_y+y, z+h)) for x,y,h in
                    ((-0.40, -0.15, 0.104), (0.41, -0.15, 0.104), (0.09, 0.015, 0.415),
                     (0.37, 0.15, 0.104), (-0.38, 0.15, 0.104))]
            folds = mesh(group + "Fold", peak, [(0, 1, 2), (2, 3, 4), (1, 3, 2), (2,4,0)], base_color)
            for f in folds.data.polygons:
                f.use_smooth = False
            parts.extend((folded, folds))
            seam = [p.lerp(q, 0.82) + Vector((0, -0.005, 0)) for p,q in zip(vertices[0:4],vertices[6:10])]
            parts.append(tube(group + "RedFold", seam, 0.013, segs=8, mat=accent, fixed_up=Vector((0, 0, 1))))
            for i in range(3):
                a = peak[0].lerp(peak[1], 0.33+i*0.11).lerp(peak[2], 0.11)
                b = a + Vector((0.018, 0.017, 0.037))
                parts.append(tube(group + "PencilMark", [a + Vector((0,-0.008,0)), b + Vector((0,-0.008,0))],
                                  0.006, segs=6, mat=accent))
        else:
            # A rounded tin lip and thin peeling foil. The pull tab has an open center.
            profile = []
            for i in range(64):
                a = i * math.tau / 64
                c, s = math.cos(a), math.sin(a)
                profile.append(Vector((math.copysign(abs(c)**0.51, c)*0.46,
                                       seat_y + math.copysign(abs(s)**0.51, s)*0.269, z)))
            lower = [p + Vector((0,0,0.006)) for p in profile]
            upper = [p + Vector((0,0,0.168)) for p in profile]
            pts = lower + upper
            shell = [(i, (i+1)%64, (i+1)%64+64, i+64) for i in range(64)]
            shell.extend((tuple(reversed(range(64))), tuple(range(64,128))))
            parts.append(mesh(group + "Tin", pts, shell, base_color))
            parts.append(tube(group + "RolledRim", upper, 0.021, segs=10, mat=accent, closed=True, fixed_up=Vector((0,0,1))))
            foil = material(group + "Foil", rgb("#e5ddbd"), rough=0.34, metal=0.69, coat=0.30)
            strips = [Vector((0, seat_y + y, z+h)) for y,h in ((0.23,.161),(.16,.204),(.057,.295),
                      (-.037,.391),(-.13,.405),(-.213,.356))]
            verts = [p + Vector((s*w,0,0)) for p,w in zip(strips,(.37,.39,.392,.38,.32,.238)) for s in (-1,1)]
            parts.append(mesh(group + "PeeledFoil", verts, [(i,i+1,i+3,i+2) for i in range(0,10,2)], foil))
            parts.append(tube(group + "FoilHem", [verts[i] for i in (0,2,4,6,8,10,11,9,7,5,3,1)],
                              0.008, segs=8, mat=foil, closed=True))
            tab = strips[-2] + Vector((0,-0.010,0.010))
            parts.append(tube(group + "PullTab", [tab + Vector((math.cos(a)*.075, math.sin(a)*.05, 0.01*math.sin(a)))
                              for a in (i*math.tau/32 for i in range(32))], .014, segs=10, mat=accent, closed=True,
                              fixed_up=Vector((0,0,1))))
            fish = Vector((0,seat_y - .273,z + .083))
            outline = ((-.20,0),(-.13,.034),(.025,.043),(.112,.012),(.187,.045),(.165,0),(.19,-.042),
                       (.107,-.01),(.017,-.039),(-.134,-.031))
            parts.extend(solid_panel(group + "FishStamp", fish, outline, .010, accent, mesh, tube))
            parts.append(bead(group + "FishEye", fish + Vector((-.139,-.012,.008)), (.010,.005,.010), lining))
        for part in parts[1:]:
            for vertex in part.data.vertices:
                vertex.co.z += slope * (vertex.co.y + part.location.y - seat_y)
            part.data.update()
        join(group, parts)


def make_charm(style, side, group, drop, enamel, metal, material, mesh, tube, bead, rgb):
    pale = material(group + "Paint", rgb({"keys":"#f2c16a", "laundry":"#ffe3a0", "rain":"#b5e3e7"}[style]),
                    rough=0.36, metal=0.10, coat=0.45)
    def panel(name, center, shape, depth, finish):
        return solid_panel(group + name, center, shape, depth, finish, mesh, tube)
    def line(name, center, coords, radius, finish, closed=False):
        return tube(group + name, [center + Vector((x,0,z)) for x,z in coords], radius,
                    segs=10, mat=finish, closed=closed, fixed_up=Vector((0,-1,0)))
    if style == "keys" and side < 0:
        bow = [(math.cos(a)*.059, math.sin(a)*.051+.040) for a in (i*math.tau/32 for i in range(32))]
        key = ((-.017,.007),(.016,.007),(.016,-.077),(.063,-.077),(.063,-.105),(.035,-.105),
               (.035,-.141),(.016,-.141),(.016,-.178),(-.023,-.178))
        return [line("KeyBow",drop,bow,.014,metal,True), *panel("CutKey",drop,key,.024,metal)]
    if style == "keys":
        fob = ((-.046,.089),(.045,.089),(.084,.019),(.062,-.087),(0,-.126),(-.060,-.087),(-.087,.015))
        parts = panel("Fob",drop,fob,.030,enamel)
        for x,n in ((-.035,3),(.021,2)):
            for i in range(n):
                parts.append(line("RoomNumber", drop+Vector((x,-.024,.022-i*.026)), ((0,0),(.025,0)),.006,pale))
        return parts
    if style == "laundry" and side > 0:
        clips = []
        for x in (-.028,.028):
            clips.extend(panel("Clothespin", drop+Vector((x,0,-.014)),
                               ((-.026,.105),(.023,.105),(.020,.035),(.029,-.089),(-.011,-.089),(-.018,.018)), .025,pale))
        spring = [(math.cos(a)*.033, math.sin(a)*.030) for a in (i*math.tau/20 for i in range(20))]
        return [*clips,line("Spring",drop+Vector((0,-.027,0)),spring,.012,metal,True)]
    if style == "laundry":
        sock = ((-.037,.089),(.037,.089),(.043,-.015),(.096,-.038),(.107,-.071),(.083,-.107),
                (.027,-.117),(-.040,-.092),(-.052,-.046))
        parts = panel("Sock",drop,sock,.032,enamel)
        for z in (.062,.034):
            parts.append(line("KnitStripe",drop+Vector((0,-.023,z)),((-.036,0),(.036,0)),.009,pale))
        parts.extend(panel("Toe",drop+Vector((0,-.015,0)),((.071,-.032),(.096,-.042),(.107,-.071),
                              (.08,-.109),(.057,-.112),(.057,-.074)),.012,pale))
        return parts
    if side < 0:
        cloud = ((-.088,.002),(-.076,.037),(-.044,.039),(-.016,.083),(.029,.083),(.051,.049),
                 (.082,.041),(.100,.01),(.080,-.028),(-.052,-.028))
        return panel("Cloud",drop,cloud,.040,pale)
    tear = ((0,.086),(.050,.019),(.061,-.026),(.034,-.071),(0,-.086),(-.036,-.071),(-.061,-.026),(-.047,.019))
    parts = panel("Drop",drop,tear,.049,enamel)
    parts.append(line("Reflection",drop+Vector((0,-.030,0)),((-.031,-.029),(-.036,-.008),(-.026,.018)),.008,pale))
    return parts
