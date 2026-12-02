import bpy
import bmesh
import argparse
import json
import math
import os
import runpy
import sys
from collections import deque
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


# =========================================================
# RESET & IMPORT SOURCE CHARACTER
# =========================================================
bpy.ops.wm.read_factory_settings(use_empty=True)

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, default=ROOT / "source" / "OriginalT-pose.fbx")
parser.add_argument("--output-dir", type=Path, default=ROOT / "public" / "models")
parser.add_argument("--renders", type=Path, help="Optionally render verification images into this directory")
options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
options.output_dir.mkdir(parents=True, exist_ok=True)
OUT_HEAD_GLB = str(options.output_dir / "fetumoji_head.glb")
OUT_ACC_GLB = str(options.output_dir / "fetumoji_accessories.glb")

bpy.ops.import_scene.fbx(filepath=str(options.source))

src_obj = bpy.data.objects["fetus_uv_fetus1"]
bpy.context.view_layer.objects.active = src_obj
src_obj.select_set(True)

for mod in list(src_obj.modifiers):
    src_obj.modifiers.remove(mod)

mw = src_obj.matrix_world.copy()
src_obj.data.transform(mw)
src_obj.matrix_world = Matrix.Identity(4)

for obj in list(bpy.data.objects):
    if obj != src_obj:
        bpy.data.objects.remove(obj, do_unlink=True)

# =========================================================
# 1. EXTRACT ORIGINAL ISLANDS (Head, Ellipsoid Eyes, Original Teeth)
# =========================================================
bm = bmesh.new()
bm.from_mesh(src_obj.data)
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()

visited = set()
islands = []
for v in bm.verts:
    if v.index in visited:
        continue
    stack = [v]
    comp = []
    while stack:
        cur = stack.pop()
        if cur.index in visited:
            continue
        visited.add(cur.index)
        comp.append(cur)
        for e in cur.link_edges:
            ov = e.other_vert(cur)
            if ov.index not in visited:
                stack.append(ov)
    islands.append(comp)

islands.sort(key=lambda c: -len(c))

def extract_verts_to_obj(name, vert_set):
    new_bm = bm.copy()
    new_bm.verts.ensure_lookup_table()
    keep_idx = {v.index for v in vert_set}
    bmesh.ops.delete(new_bm, geom=[v for v in new_bm.verts if v.index not in keep_idx], context='VERTS')
    bmesh.ops.recalc_face_normals(new_bm, faces=new_bm.faces)
    mesh = bpy.data.meshes.new(name)
    new_bm.to_mesh(mesh)
    new_bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj

eye_left_verts = eye_right_verts = teeth_upper_verts = teeth_lower_verts = None
for comp in islands[1:]:
    c = sum((v.co for v in comp), Vector()) / len(comp)
    if c.z > 16.0:
        if c.x > 0:
            eye_left_verts = comp
        else:
            eye_right_verts = comp
    elif 15.4 < c.z < 15.85:
        if c.z > 15.61:
            teeth_upper_verts = comp
        else:
            teeth_lower_verts = comp

teeth_upper_obj = extract_verts_to_obj("TeethUpper", teeth_upper_verts)
teeth_lower_obj = extract_verts_to_obj("TeethLower", teeth_lower_verts)

def measure_ellipsoid(verts):
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))
    radii = Vector(((max(xs) - min(xs)) * 0.5, (max(ys) - min(ys)) * 0.5, (max(zs) - min(zs)) * 0.5))
    return center, radii

eye_l_center_src, eye_l_radii_src = measure_ellipsoid(eye_left_verts)
eye_r_center_src, eye_r_radii_src = measure_ellipsoid(eye_right_verts)

# =========================================================
# 2. CLEAN NECKLESS HEAD EXTRACTION + SEAMLESS UNDERSIDE DOME + UVs
# =========================================================
head_bm = bmesh.new()
head_bm.from_mesh(src_obj.data)
head_bm.verts.ensure_lookup_table()
uv_layer = head_bm.loops.layers.uv.verify()

island0_idx = {v.index for v in islands[0]}
bmesh.ops.delete(head_bm, geom=[v for v in head_bm.verts if v.index not in island0_idx], context='VERTS')
bmesh.ops.delete(head_bm, geom=[v for v in head_bm.verts if v.co.z < 14.3], context='VERTS')

plane_co = Vector((0.0, -0.55, 15.30))
plane_no = Vector((0.0, -0.37, 0.929)).normalized()

geom_all = list(head_bm.verts) + list(head_bm.edges) + list(head_bm.faces)
bmesh.ops.bisect_plane(
    head_bm,
    geom=geom_all,
    dist=0.0005,
    plane_co=plane_co,
    plane_no=plane_no,
    clear_inner=True,
    clear_outer=False,
)

head_bm.verts.ensure_lookup_table()
vis = set()
comps = []
for v in head_bm.verts:
    if v.index in vis:
        continue
    st = [v]
    cp = []
    while st:
        cur = st.pop()
        if cur.index in vis:
            continue
        vis.add(cur.index)
        cp.append(cur)
        for e in cur.link_edges:
            ov = e.other_vert(cur)
            if ov.index not in vis:
                st.append(ov)
    comps.append(cp)
comps.sort(key=lambda c: -len(c))
if len(comps) > 1:
    keep = set(comps[0])
    bmesh.ops.delete(head_bm, geom=[v for v in head_bm.verts if v not in keep], context='VERTS')

head_bm.edges.ensure_lookup_table()
head_bm.verts.ensure_lookup_table()
boundary_edges = [e for e in head_bm.edges if e.is_boundary]
boundary_verts = list({v for e in boundary_edges for v in e.verts})

cap_verts = set(boundary_verts)
if boundary_edges:
    center_b = sum((v.co for v in boundary_verts), Vector()) / len(boundary_verts)
    ring_edges = boundary_edges
    for scale_r, depth in [(0.86, 0.045), (0.68, 0.095), (0.46, 0.135), (0.24, 0.160), (0.08, 0.170)]:
        ret = bmesh.ops.extrude_edge_only(head_bm, edges=ring_edges)
        new_verts = [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]
        new_edges = [g for g in ret['geom'] if isinstance(g, bmesh.types.BMEdge)]
        ring_edges = [e for e in new_edges if e.is_boundary]
        for v in new_verts:
            rel = v.co - center_b
            proj = rel - plane_no * rel.dot(plane_no)
            v.co = center_b + proj * scale_r - plane_no * depth
            cap_verts.add(v)
    if ring_edges:
        bmesh.ops.contextual_create(head_bm, geom=ring_edges)
        for f in list(head_bm.faces):
            if len(f.verts) > 4:
                ret_p = bmesh.ops.poke(head_bm, faces=[f])
                for pv in ret_p['verts']:
                    pv.co = center_b - plane_no * 0.175
                    cap_verts.add(pv)

# Assign clean planar UVs to newly created underside cap faces so micro_normal.jpg tiles smoothly everywhere!
for f in head_bm.faces:
    if any(v in cap_verts for v in f.verts):
        for loop in f.loops:
            p = loop.vert.co
            loop[uv_layer].uv = (0.5 + p.x * 0.18, 0.5 + p.y * 0.18)

smooth_zone = set(cap_verts)
frontier = set(cap_verts)
for _ in range(6):
    next_f = set()
    for v in frontier:
        for e in v.link_edges:
            ov = e.other_vert(v)
            if ov not in smooth_zone and ov.co.z < 15.48:
                smooth_zone.add(ov)
                next_f.add(ov)
    frontier = next_f

for _ in range(42):
    bmesh.ops.smooth_vert(
        head_bm, verts=list(smooth_zone), factor=0.5,
        use_axis_x=True, use_axis_y=True, use_axis_z=True,
    )

bmesh.ops.recalc_face_normals(head_bm, faces=head_bm.faces)
head_bm.verts.ensure_lookup_table()
head_bm.faces.ensure_lookup_table()
head_bm.normal_update()

# Track underside & chin smooth indices for POST-SCULPT final silkiness pass!
chin_underside_idx = {v.index for v in smooth_zone}

# =========================================================
# 3. EXACT TOPOLOGICAL BFS FOR INNER MOUTH CAVITY (SMOOTH SEAMLESS CORNER COVERAGE!)
# =========================================================
throat_candidates = [
    v for v in head_bm.verts
    if abs(v.co.x) < 0.05 and 15.50 < v.co.z < 15.82 and -1.35 < v.co.y < -0.75
]
throat_seed = max(throat_candidates, key=lambda v: v.co.y)

inner_mouth_verts = set()
q_bfs = deque([throat_seed])
inner_mouth_verts.add(throat_seed.index)

while q_bfs:
    cur = q_bfs.popleft()
    for e in cur.link_edges:
        ov = e.other_vert(cur)
        if ov.index in inner_mouth_verts:
            continue
        p = ov.co
        # The lip opening is narrow, but the cavity widens behind both corners.
        depth = smoothstep(-1.48, -1.10, p.y)
        if abs(p.x) > 0.275 + 0.19 * depth or p.z < 15.36 or p.z > 15.88 + 0.06 * depth or p.y < -1.578:
            continue
        if p.y < -1.45 and ov.normal.y < -0.35:
            continue
        inner_mouth_verts.add(ov.index)
        q_bfs.append(ov)

mouth_transition_dist = {vi: 0 for vi in inner_mouth_verts}
q_tr = deque(head_bm.verts[vi] for vi in inner_mouth_verts)
while q_tr:
    cur = q_tr.popleft()
    d = mouth_transition_dist[cur.index]
    if d >= 3:
        continue
    for e in cur.link_edges:
        ov = e.other_vert(cur)
        if ov.index not in mouth_transition_dist:
            mouth_transition_dist[ov.index] = d + 1
            q_tr.append(ov)

# =========================================================
# 4. EXACT TOPOLOGICAL JAW & LIP-CORNER WEIGHTS
# =========================================================
def lip_seam_z(x):
    return 15.651 + 0.05 * (x * x)

REAL_CORNER_X = 0.205
lower_fixed = {}
upper_fixed = {}

for v in head_bm.verts:
    p = v.co
    seam = lip_seam_z(p.x)
    if v.index in inner_mouth_verts:
        if p.y > -1.04:
            pass
        elif v.normal.z > 0.15 and p.z < seam + 0.012:
            x_frac = min(1.0, abs(p.x) / (REAL_CORNER_X + 0.03))
            lower_fixed[v.index] = 0.15 + 0.85 * (math.cos(x_frac * math.pi * 0.5) ** 0.72)
        elif v.normal.z < -0.15 and p.z > seam - 0.012:
            upper_fixed[v.index] = 0.0
    else:
        if abs(p.x) <= REAL_CORNER_X and p.y < -1.42 and abs(p.z - seam) < 0.12:
            x_frac = min(1.0, abs(p.x) / REAL_CORNER_X)
            arch_w = math.cos(x_frac * math.pi * 0.5) ** 0.58
            if p.z < seam - 0.002:
                lower_fixed[v.index] = arch_w
            elif p.z > seam + 0.002:
                corner_soft = max(0.0, (x_frac - 0.58) / 0.42)
                upper_fixed[v.index] = 0.24 * (corner_soft ** 1.4)
        elif p.z < 15.44 and p.y < -0.95 and abs(p.x) < 0.34:
            x_fade = math.cos(min(1.0, abs(p.x) / 0.52) * math.pi * 0.5)
            lower_fixed[v.index] = 0.35 + 0.65 * x_fade
        elif p.z > 15.88 or p.y > -0.45:
            upper_fixed[v.index] = 0.0

jaw_w = {}
for v in head_bm.verts:
    if v.index in lower_fixed:
        jaw_w[v.index] = lower_fixed[v.index]
    elif v.index in upper_fixed:
        jaw_w[v.index] = 0.0
    else:
        seam = lip_seam_z(v.co.x)
        t = max(0.0, min(1.0, (seam + 0.04 - v.co.z) / 0.30))
        wy = max(0.0, min(1.0, (-0.45 - v.co.y) / 0.70))
        wx = math.cos(min(1.0, abs(v.co.x) / 0.65) * math.pi * 0.5)
        jaw_w[v.index] = t * wy * wx

adj = {v.index: [] for v in head_bm.verts}
for e in head_bm.edges:
    a, b = e.verts[0].index, e.verts[1].index
    if (a in lower_fixed and b in upper_fixed) or (b in lower_fixed and a in upper_fixed):
        continue
    adj[a].append(b)
    adj[b].append(a)

free_verts = [v.index for v in head_bm.verts if v.index not in lower_fixed and v.index not in upper_fixed]
for _ in range(38):
    new_w = jaw_w.copy()
    for vi in free_verts:
        nbrs = adj[vi]
        if nbrs:
            new_w[vi] = sum(jaw_w[n] for n in nbrs) / len(nbrs)
    jaw_w = new_w

for _ in range(5):
    new_w = jaw_w.copy()
    for v in head_bm.verts:
        if v.index in lower_fixed and abs(v.co.x) > 0.13:
            nbrs = adj[v.index]
            if nbrs:
                new_w[v.index] = 0.5 * jaw_w[v.index] + 0.5 * (sum(jaw_w[n] for n in nbrs) / len(nbrs))
    jaw_w = new_w

# =========================================================
# 5. EXACT TOPOLOGICAL EYELID CLASSIFICATION & ADJACENCY
# =========================================================
def eye_mid_z_src(abs_x):
    t = max(0.0, min(1.0, (abs_x - 0.12) / 0.35))
    return 16.275 + 0.045 * t

eye_lid_role = {}
eye_rim_strength = {}
for v in head_bm.verts:
    p = v.co
    ax = abs(p.x)
    if 0.06 <= ax <= 0.55 and 16.00 <= p.z <= 16.66 and p.y < -1.14:
        eye_lid_role[v.index] = +1 if p.z >= eye_mid_z_src(ax) else -1
        if 0.11 <= ax <= 0.48 and 16.14 <= p.z <= 16.46 and p.y < -1.26 and abs(v.normal.z) > 0.40:
            eye_rim_strength[v.index] = min(1.0, (abs(v.normal.z) - 0.35) * 1.8)
        else:
            eye_rim_strength[v.index] = 0.0
    else:
        eye_lid_role[v.index] = 0
        eye_rim_strength[v.index] = 0.0

full_adj = [[] for _ in range(len(head_bm.verts))]
for e in head_bm.edges:
    a, b = e.verts[0].index, e.verts[1].index
    full_adj[a].append(b)
    full_adj[b].append(a)

head_mesh = bpy.data.meshes.new("FetumojiHead")
head_bm.to_mesh(head_mesh)

inner_mouth_face_idx = {
    f.index for f in head_bm.faces
    if all(v.index in inner_mouth_verts for v in f.verts)
}

jaw_weights = [jaw_w[i] for i in range(len(head_mesh.vertices))]
is_inner_v = [i in inner_mouth_verts for i in range(len(head_mesh.vertices))]
lid_roles = [eye_lid_role[i] for i in range(len(head_mesh.vertices))]
rim_weights = [eye_rim_strength[i] for i in range(len(head_mesh.vertices))]
orig_normals = [v.normal.copy() for v in head_bm.verts]

head_bm.free()

head_obj = bpy.data.objects.new("FetumojiHead", head_mesh)
bpy.context.scene.collection.objects.link(head_obj)

bm.free()
bpy.data.objects.remove(src_obj, do_unlink=True)

# =========================================================
# 6. HIGH-CRAFT SCULPTED APPLE ANIMOJI HORSESHOE TEETH (WITH CUTE FANGS),
#    CONFORMAL CONTINUOUS GUMS, SEALED ORAL CAVITY & ZERO-CLIP TONGUE!
# =========================================================
# Discard blocky low-poly FBX teeth strips and sculpt smooth, full-width curved horseshoe
# dental arches that fit seamlessly into the mouth corners with ZERO floating gaps or tongue clipping!
bpy.data.objects.remove(teeth_upper_obj, do_unlink=True)
bpy.data.objects.remove(teeth_lower_obj, do_unlink=True)

def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)

def create_horseshoe_teeth(name, is_upper=True):
    """
    Sculpts a continuous, smoothly rounded horseshoe dental arch curving all the way back
    behind the mouth corners so no detached fence edges or side openings ever appear!
    Upper arch includes subtle pillowy incisors + cute sculpted vampire fangs + rounded premolars.
    Lower arch sits neatly tucked inside the upper arch & well forward of the tongue.
    """
    bm_t = bmesh.new()
    n_u = 84   # smooth high-res dental arch perimeter
    n_v = 12   # vertical root-to-tip profile
    # Cross-section loop around labial (front), incisal tip, and lingual (back) surfaces (closed smooth tube!)
    n_ring = 14

    if is_upper:
        half_w = 0.258
        y_front = -1.472
        arch_depth = 0.275
        z_root = 15.792
        base_len = 0.140
        thick_half = 0.022
    else:
        # Compact lower arch tucked cleanly inside the plush chibi chin (ZERO chin poke-through on jawOpen!)
        half_w = 0.205
        y_front = -1.448
        arch_depth = 0.220
        z_root = 15.512
        base_len = 0.072
        thick_half = 0.016

    rings = []
    for iu in range(n_u):
        u = -1.0 + 2.0 * (iu / (n_u - 1))  # -1 right molar .. 0 center .. +1 left molar
        au = abs(u)
        # Smooth natural U-shaped dental arch parabola + gentle curvature normal
        ang = u * math.pi * 0.48
        x_c = math.sin(ang) * half_w
        y_c = y_front + (1.0 - math.cos(ang)) * arch_depth
        # Outward labial normal along the horseshoe arch
        nx = math.sin(ang)
        ny = -math.cos(ang)

        # Individual smooth sculpted tooth crowns (soft interdental valleys + cute upper vampire fangs!)
        if is_upper:
            # 4 smooth incisors at |u| in [0..0.34], iconic cute fangs at |u|=0.43, premolars/molars 0.54..1.0
            fang = math.exp(-((au - 0.43) / 0.058) ** 2)
            # Soft rounded tooth-boundary scallops (between central/lateral/fang/premolars)
            seam_c = math.exp(-((u) / 0.024) ** 2)
            seam_1 = math.exp(-((au - 0.175) / 0.022) ** 2)
            seam_2 = math.exp(-((au - 0.335) / 0.022) ** 2)
            seam_3 = math.exp(-((au - 0.535) / 0.024) ** 2)
            seam_4 = math.exp(-((au - 0.720) / 0.026) ** 2)
            groove = min(1.0, seam_c + seam_1 + seam_2 + seam_3 + seam_4)

            # Slight taper toward back molars so they tuck naturally inside the cheeks
            rear_taper = 1.0 - 0.24 * (au ** 2.4)
            tooth_len = base_len * rear_taper + 0.058 * fang - 0.014 * groove * (1.0 - 0.65 * fang)
            # Subtle labial plumpness on each individual tooth crown (softer on seams)
            crown_bulge = 0.0085 * (1.0 - 0.85 * groove) + 0.006 * fang
            tuck = smoothstep(0.50, 0.82, au)
            tooth_len *= 1.0 - 0.64 * tuck
            y_c += 0.08 * tuck
        else:
            seam_c = math.exp(-((u) / 0.024) ** 2)
            seam_1 = math.exp(-((au - 0.165) / 0.022) ** 2)
            seam_2 = math.exp(-((au - 0.330) / 0.022) ** 2)
            seam_3 = math.exp(-((au - 0.520) / 0.024) ** 2)
            seam_4 = math.exp(-((au - 0.720) / 0.026) ** 2)
            groove = min(1.0, seam_c + seam_1 + seam_2 + seam_3 + seam_4)

            rear_taper = 1.0 - 0.20 * (au ** 2.2)
            tooth_len = base_len * rear_taper - 0.010 * groove
            crown_bulge = 0.0065 * (1.0 - 0.85 * groove)
            tuck = smoothstep(0.47, 0.89, au)
            tooth_len *= 1.0 - 0.55 * tuck
            y_c += 0.038 * tuck

        ring = []
        for ir in range(n_ring):
            # Parameter a goes cleanly around the smooth rounded cross-section:
            # 0 = top/root back, pi/2 = front labial belly, pi = biting edge tip, 3pi/2 = lingual back
            a = (ir / n_ring) * math.pi * 2.0
            ca = math.cos(a)
            sa = math.sin(a)
            # Map vertical fraction tv: 0 = deep inside gum root, 1 = smooth rounded biting tip!
            tv = 0.5 * (1.0 - ca)  # 0 at a=0 (root), 1 at a=pi (biting tip)
            # Soft rounded chisel taper toward biting tip (thinner & rounder at edge, fuller near gumline!)
            tip_taper = math.sin(max(0.0, min(1.0, tv)) * math.pi * 0.85) ** 0.72
            # Groove indentation strengthens along the visible crown and fades into the gum root
            vis_w = smoothstep(0.15, 0.55, tv)
            # Labial (sa > 0) gets individual tooth rounding + slight convex bow!
            labial_off = sa * thick_half * (0.45 + 0.55 * tip_taper)
            if sa > 0.0:
                labial_off += crown_bulge * vis_w * sa - 0.006 * groove * vis_w * sa
            else:
                # Keep lingual (back) smooth and clean so it never pokes into the tongue!
                labial_off *= 0.72

            # Smooth vertical curve following the gentle smile arch (subtle upward lift toward corners!)
            smile_curve = (0.018 * (au ** 1.8)) if is_upper else (0.012 * (au ** 1.8))
            if is_upper:
                # Cute fangs taper smoothly to a softly rounded apex near tv=1
                z = z_root + smile_curve - tv * tooth_len + 0.045 * tuck
            else:
                z = z_root + smile_curve + tv * tooth_len - 0.019 * tuck

            pt = Vector((x_c + nx * labial_off, y_c + ny * labial_off, z))
            ring.append(bm_t.verts.new(pt))
        rings.append(ring)

    # Connect quad strips along the full horseshoe arch
    for iu in range(n_u - 1):
        for ir in range(n_ring):
            ir1 = (ir + 1) % n_ring
            bm_t.faces.new((rings[iu][ir], rings[iu+1][ir], rings[iu+1][ir1], rings[iu][ir1]))

    # Cap both rear molar ends cleanly
    for end_ring, rev in [(rings[0], True), (rings[-1], False)]:
        c_end = sum((v.co for v in end_ring), Vector()) / len(end_ring)
        vc = bm_t.verts.new(c_end)
        for ir in range(n_ring):
            ir1 = (ir + 1) % n_ring
            if rev:
                bm_t.faces.new((vc, end_ring[ir1], end_ring[ir]))
            else:
                bm_t.faces.new((vc, end_ring[ir], end_ring[ir1]))

    # Gentle Laplacian polish for pearly, Apple-Animoji enamel smoothness!
    for _ in range(2):
        bmesh.ops.smooth_vert(bm_t, verts=list(bm_t.verts), factor=0.26, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces)

    mesh_t = bpy.data.meshes.new(name)
    bm_t.to_mesh(mesh_t)
    bm_t.free()
    for p in mesh_t.polygons:
        p.use_smooth = True
    obj_t = bpy.data.objects.new(name, mesh_t)
    bpy.context.scene.collection.objects.link(obj_t)
    return obj_t

teeth_upper_obj = create_horseshoe_teeth("TeethUpper", is_upper=True)
teeth_lower_obj = create_horseshoe_teeth("TeethLower", is_upper=False)

def create_gum_arch(name, is_upper=True):
    """Sculpts a plush, continuous horseshoe gumline hugging the exact dental roots & tucking behind lips!"""
    bm_g = bmesh.new()
    n_u = 64
    n_ring = 16
    if is_upper:
        half_w = 0.270
        y_front = -1.466
        arch_depth = 0.285
        z_center = 15.778
        rad_y = 0.052
        rad_z = 0.058
    else:
        # Compact lower gumline staying 100% safely inside the lower jaw & chin!
        half_w = 0.214
        y_front = -1.442
        arch_depth = 0.225
        z_center = 15.520
        rad_y = 0.036
        rad_z = 0.034

    rings = []
    for iu in range(n_u):
        u = -1.0 + 2.0 * (iu / (n_u - 1))
        au = abs(u)
        ang = u * math.pi * 0.50
        x_c = math.sin(ang) * half_w
        y_c = y_front + (1.0 - math.cos(ang)) * arch_depth
        if not is_upper:
            y_c += 0.035 * smoothstep(0.47, 0.89, au)
        nx = math.sin(ang)
        ny = -math.cos(ang)
        smile_curve = (0.018 * (au ** 1.8)) if is_upper else (0.012 * (au ** 1.8))

        ring = []
        for ir in range(n_ring):
            a = (ir / n_ring) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            off_n = ca * rad_y
            # Keep lower gum compact on the lingual (tongue-facing) side so it NEVER touches the tongue!
            if not is_upper and ca < 0.0:
                off_n *= 0.62
            z = z_center + smile_curve + sa * rad_z
            if not is_upper:
                z -= 0.012 + 0.018 * smoothstep(0.47, 0.89, au)
            ring.append(bm_g.verts.new(Vector((x_c + nx * off_n, y_c + ny * off_n, z))))
        rings.append(ring)

    for iu in range(n_u - 1):
        for ir in range(n_ring):
            ir1 = (ir + 1) % n_ring
            bm_g.faces.new((rings[iu][ir], rings[iu+1][ir], rings[iu+1][ir1], rings[iu][ir1]))

    for end_ring, rev in [(rings[0], True), (rings[-1], False)]:
        c_end = sum((v.co for v in end_ring), Vector()) / len(end_ring)
        vc = bm_g.verts.new(c_end)
        for ir in range(n_ring):
            ir1 = (ir + 1) % n_ring
            if rev:
                bm_g.faces.new((vc, end_ring[ir1], end_ring[ir]))
            else:
                bm_g.faces.new((vc, end_ring[ir], end_ring[ir1]))

    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    gm = bpy.data.meshes.new(name)
    bm_g.to_mesh(gm)
    bm_g.free()
    for p in gm.polygons:
        p.use_smooth = True
    gum = bpy.data.objects.new(name, gm)
    bpy.context.scene.collection.objects.link(gum)

    mat_gum = bpy.data.materials.get("GumMat") or bpy.data.materials.new("GumMat")
    mat_gum.use_nodes = True
    b = mat_gum.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (0.72, 0.22, 0.33, 1.0)
        b.inputs["Roughness"].default_value = 0.24
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = 0.72
    gum.data.materials.clear()
    gum.data.materials.append(mat_gum)
    return gum

gum_upper_obj = create_gum_arch("GumUpper", is_upper=True)
gum_lower_obj = create_gum_arch("GumLower", is_upper=False)

# Wide, seamless velvet-black concave oral chamber seated safely BEHIND tongue & dental arches!
bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=22, radius=1.0, location=(0, 0, 0))
mouth_dome_obj = bpy.context.active_object
mouth_dome_obj.name = "MouthCavityBackdrop"
bm_md = bmesh.new()
bm_md.from_mesh(mouth_dome_obj.data)
# Remove front entry faces pointing at the teeth/tongue so it forms a pure deep concave throat dome!
front_faces = [f for f in bm_md.faces if f.calc_center_median().y < -0.52]
bmesh.ops.delete(bm_md, geom=front_faces, context='FACES')
for v in bm_md.verts:
    sx, sy, sz = v.co.x, v.co.y, v.co.z
    v.co = Vector((sx * 0.36, -0.96 + sy * 0.28, 15.62 + sz * 0.23))
bmesh.ops.reverse_faces(bm_md, faces=bm_md.faces)
bm_md.to_mesh(mouth_dome_obj.data)
bm_md.free()
mouth_dome_obj.data.update()
for p in mouth_dome_obj.data.polygons:
    p.use_smooth = True

def create_animoji_tongue():
    """Smooth, plush Pixar Animoji tongue nestled strictly BEHIND the lower horseshoe arch (ZERO clipping!)"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=44, ring_count=26, radius=1.0, location=(0, 0, 0))
    tongue = bpy.context.active_object
    tongue.name = "Tongue"
    for v in tongue.data.vertices:
        sx, sy, sz = v.co.x, v.co.y, v.co.z
        # Soft tapered front tip that sits cleanly INSIDE the lower horseshoe (never touching lower incisors!)
        tip_taper = 1.0 - 0.30 * max(0.0, -sy) ** 1.5 - 0.10 * (sy ** 2)
        x = sx * 0.145 * tip_taper
        # Front tip at y = -1.365 (safely behind lower teeth lingual face at -1.445!)
        y = -1.195 + sy * 0.170
        groove = -0.016 * math.exp(-(sx * sx) / 0.085) * max(0.0, sz)
        arch = 0.020 * (1.0 - 0.52 * sy * sy)
        z = 15.535 + sz * 0.044 + groove + arch
        v.co = Vector((x, y, z))
    tongue.data.update()
    for p in tongue.data.polygons:
        p.use_smooth = True

    mat_tongue = bpy.data.materials.new("TongueMat")
    mat_tongue.use_nodes = True
    b = mat_tongue.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (0.94, 0.34, 0.46, 1.0)
        b.inputs["Roughness"].default_value = 0.22
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = 0.88
    tongue.data.materials.clear()
    tongue.data.materials.append(mat_tongue)
    return tongue

tongue_obj = create_animoji_tongue()

# =========================================================
# 7. V8 APPLE ANIMOJI SCULPT:
#    - BIGGER SOULFUL ANIMOJI EYES
#    - ANATOMICAL SKIN VOLUME & SUBTLE LINING (EYELID SHELF, LOWER PILLOW, PHILTRUM, LIP ROLL)
#    - STRONGER BACK-OF-HEAD BLOCK SILHOUETTE (FLARED SWEPT-BACK CRESTS!)
#    - ULTRA-SMOOTH CHIN UNDERSIDE & INNER LIPS!
# =========================================================
def ellip_weight(p, center, rx, ry, rz):
    dx = (p.x - center.x) / rx
    dy = (p.y - center.y) / ry
    dz = (p.z - center.z) / rz
    d2 = dx*dx + dy*dy + dz*dz
    if d2 >= 3.2:
        return 0.0
    return math.exp(-d2 * 1.45)

def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)

PIVOT_REF = Vector((0.0, -0.50, 16.28))

def animoji_sculpt_point(p, is_head=True, is_inner=False, orig_n=None):
    q = p.copy()
    rel = q - PIVOT_REF

    # V9 CHIBI-MEMOJI PROPORTIONS:
    # Fuller plush upper cranium dome + compact baby-schema lower midface/chin (zero horizontal stretch!)
    rel.x *= 1.055
    if rel.z > 0.0:
        rel.z *= 0.915   # lush rounded chibi forehead & bold upper crests
    else:
        rel.z *= 0.835   # compact chibi midface & shorter, sweeter jaw/chin!
    rel.y *= 1.03
    q = PIVOT_REF + rel

    if is_head and not is_inner:
        # 1. NATURAL ORGANIC CHIBI-MEMOJI EYE SOCKETS (plush curved almond lids hugging fuller obsidian eyes!)
        for side in (-1.0, 1.0):
            ec = Vector((side * 0.292, -1.21, 16.295))
            if q.y < ec.y + 0.15 and side * q.x > 0.04:
                w_eye = ellip_weight(q, Vector((ec.x, ec.y - 0.17, ec.z)), 0.25, 0.22, 0.19)
                if w_eye > 0.015:
                    dx = q.x - ec.x
                    dz = q.z - ec.z
                    ln = math.sqrt(dx * dx + dz * dz)
                    if ln > 0.005:
                        # Gentler horizontal corner stretch (0.036 vs 0.056) eliminates clipped outer-corner gaps!
                        q.x += (dx / ln) * 0.036 * w_eye
                        q.z += (dz / ln) * 0.100 * w_eye

        # 2. ANATOMICAL SKIN VOLUME & SUBTLE LINING (gives real physical thickness & lush rolled eyelids!)
        for side in (-1.0, 1.0):
            ec = Vector((side * 0.296, -1.39, 16.295))
            # (a) Soft rolled fleshy upper & lower eyelid margin hugging the obsidian cornea seamlessly!
            w_up_roll = ellip_weight(q, Vector((ec.x, ec.y - 0.01, ec.z + 0.165)), 0.22, 0.13, 0.046)
            q.y -= 0.016 * w_up_roll
            # Delicate upper eyelid crease fold (supratarsal shelf)
            w_crease = ellip_weight(q, Vector((ec.x, ec.y, ec.z + 0.232)), 0.24, 0.14, 0.044)
            q.y += 0.019 * w_crease
            # Subtle brow-bone volume ridge just above the eyelid crease
            w_brow_vol = ellip_weight(q, Vector((ec.x, ec.y - 0.02, ec.z + 0.305)), 0.27, 0.16, 0.068)
            q.y -= 0.023 * w_brow_vol

            # (b) Soft lower-eyelid pillow cushion ("aegyo-sal" warmth beneath the big black eyes!)
            w_lo_pil = ellip_weight(q, Vector((ec.x, ec.y - 0.01, ec.z - 0.200)), 0.22, 0.14, 0.048)
            q.y -= 0.022 * w_lo_pil
            # Delicate tear-trough / cheek transition shadow just below the lower pillow
            w_trough = ellip_weight(q, Vector((ec.x - side * 0.04, ec.y, ec.z - 0.265)), 0.19, 0.14, 0.040)
            q.y += 0.011 * w_trough

            # (c) Plump baby-apple Memoji cheeks with lush malar volume
            wc = ellip_weight(q, Vector((side * 0.56, -1.27, 15.96)), 0.45, 0.43, 0.35)
            q.x += side * 0.092 * wc
            q.y -= 0.072 * wc
            q.z += 0.022 * wc

            # (c2) Soft rounded lower-cheek / chibi baby-jowl fullness (replaces pointy V-jaw with plush curve!)
            wj = ellip_weight(q, Vector((side * 0.44, -1.24, 15.66)), 0.36, 0.36, 0.28)
            q.x += side * 0.072 * wj
            q.y -= 0.042 * wj

            # (d) Subtle nasolabial / smile-line dimple contour (realistic skin volume around mouth!)
            w_nl = ellip_weight(q, Vector((side * 0.28, -1.48, 15.81)), 0.075, 0.12, 0.095)
            q.y += 0.009 * w_nl

        # (e) Soft philtrum dimple above Cupid's bow + plush subtle lip volume roll!
        w_phil = ellip_weight(q, Vector((0.0, -1.58, 15.83)), 0.045, 0.10, 0.052)
        q.y += 0.013 * w_phil
        # Upper & lower lip plush vermilion cushion
        w_up_lip = ellip_weight(q, Vector((0.0, -1.60, 15.775)), 0.18, 0.10, 0.030)
        w_lo_lip = ellip_weight(q, Vector((0.0, -1.57, 15.675)), 0.17, 0.10, 0.036)
        q.y -= 0.018 * w_up_lip + 0.016 * w_lo_lip
        # Subtle labiomental crease below lower lip (gives chin real sculpted volume!)
        w_ment = ellip_weight(q, Vector((0.0, -1.52, 15.585)), 0.14, 0.11, 0.038)
        q.y += 0.014 * w_ment

        # 3. Plush rounded chibi chin (shorter, wider baby-apple curve seamlessly merging into dome!)
        w_chin = ellip_weight(q, Vector((0.0, -1.30, 15.38)), 0.42, 0.40, 0.30)
        q.x *= (1.0 + 0.22 * w_chin)
        q.z += 0.088 * w_chin
        q.y += 0.022 * w_chin

        # 4. Fuller rounded vinyl chibi forehead dome
        w_fore = ellip_weight(q, Vector((0.0, -1.34, 16.88)), 0.64, 0.46, 0.44)
        q.y -= 0.062 * w_fore
        q.z += 0.028 * w_fore

        # 5. Petite, uplifted chibi button nose (slightly narrower wings, sweet rounded tip!)
        w_nose = ellip_weight(q, Vector((0.0, -1.70, 16.03)), 0.18, 0.21, 0.14)
        q.x *= (1.0 - 0.09 * w_nose)
        q.z += 0.036 * w_nose
        q.y += 0.025 * w_nose

        # 6. STRONGER BACK-OF-HEAD BLOCK SILHOUETTE ESSENCE!
        for side in (-1.0, 1.0):
            # Twin top swept-back crests (rear upper corners, y > -0.25)
            w_top_cr = ellip_weight(q, Vector((side * 0.78, 0.38, 17.30)), 0.56, 0.85, 0.52)
            q.x += side * 0.130 * w_top_cr
            q.z += 0.078 * w_top_cr
            q.y += 0.062 * w_top_cr
            # Secondary mid-rear swept crests (behind ears, y > 0.10)
            w_mid_cr = ellip_weight(q, Vector((side * 0.85, 0.52, 16.46)), 0.50, 0.72, 0.42)
            q.x += side * 0.118 * w_mid_cr
            q.y += 0.055 * w_mid_cr

        if orig_n is not None:
            for side in (-1.0, 1.0):
                w_cr = ellip_weight(q, Vector((side * 0.74, 0.22, 17.24)), 0.52, 0.78, 0.48)
                w_ear = ellip_weight(q, Vector((side * 1.12, -0.05, 16.06)), 0.45, 0.55, 0.38)
                inflate = 0.044 * w_cr + 0.028 * w_ear
                if inflate > 1e-4:
                    q += orig_n * inflate

        # 7. Friendly warm micro-smile at rest
        for side in (-1.0, 1.0):
            w_mc = ellip_weight(q, Vector((side * 0.22, -1.52, 15.74)), 0.11, 0.12, 0.09)
            q.z += 0.020 * w_mc

    return q

for i, v in enumerate(head_obj.data.vertices):
    v.co = animoji_sculpt_point(v.co, is_head=True, is_inner=is_inner_v[i], orig_n=orig_normals[i])
head_obj.data.update()

for o in [teeth_upper_obj, teeth_lower_obj, gum_upper_obj, gum_lower_obj, tongue_obj, mouth_dome_obj]:
    for v in o.data.vertices:
        v.co = animoji_sculpt_point(v.co, is_head=False, is_inner=True)
    o.data.update()

# Seat sculpted horseshoe Teeth, Gums & Tongue cleanly inside the curved mouth cavity (zero side gaps, zero tongue clipping!)
for o in [teeth_upper_obj, gum_upper_obj]:
    is_gum = o == gum_upper_obj
    for v in o.data.vertices:
        v.co.z += 0.024 + (0.042 if is_gum else 0.0)
        v.co.y += 0.012 + (0.022 if is_gum else 0.0)
    o.data.update()

for o in [teeth_lower_obj, gum_lower_obj]:
    is_gum = o == gum_lower_obj
    for v in o.data.vertices:
        v.co.z += 0.022 + (0.012 if is_gum else 0.0)
        v.co.y += 0.016 + (0.014 if is_gum else 0.0)
    o.data.update()

for v in tongue_obj.data.vertices:
    v.co.z += 0.012
    v.co.y += 0.030
tongue_obj.data.update()

# Fuller glossy obsidian ellipsoid eyes filling the organic eye sockets cleanly corner-to-corner!
eye_l_center = animoji_sculpt_point(eye_l_center_src, is_head=False)
eye_r_center = animoji_sculpt_point(eye_r_center_src, is_head=False)
eye_radii = Vector((
    eye_l_radii_src.x * 1.39,   # full corner-to-corner socket fill (zero clipped black gap!)
    eye_l_radii_src.y * 1.11,   # lush glossy cornea depth still safely cleared by smooth lid shell!
    eye_l_radii_src.z * 1.35,
))

MOUTH_Z = animoji_sculpt_point(Vector((0.0, -1.56, 15.651)), is_head=False).z
MOUTH_Y = animoji_sculpt_point(Vector((0.0, -1.56, 15.651)), is_head=False).y
JAW_PIVOT = animoji_sculpt_point(Vector((0.0, -0.52, 16.05)), is_head=False)
EYE_L = eye_l_center.copy()
EYE_R = eye_r_center.copy()
BROW_Z = EYE_L.z + 0.31
MOUTH_HALF_W = 0.22

# =========================================================
# POST-SCULPT SMOOTHING PASSES:
#   1) 18 passes on bottom chin & underside dome -> GLASS-SMOOTH CHIN!
#   2) 6 passes on inner mouth & inner lip transition -> SILKY INSIDE LIPS!
#   3) 2 gentle passes on broad outer skin (preserving delicate sculpted lining!)
# =========================================================
bm_s = bmesh.new()
bm_s.from_mesh(head_obj.data)
bm_s.verts.ensure_lookup_table()

chin_verts_post = [
    v for v in bm_s.verts
    if v.index in chin_underside_idx or (v.co.z < MOUTH_Z - 0.16 and not is_inner_v[v.index])
]
for _ in range(18):
    bmesh.ops.smooth_vert(bm_s, verts=chin_verts_post, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)

# Smooth the entire inner mouth bag + lip rim + corner folds (eliminates paper-thin jagged lip border!)
inner_lip_verts_post = [
    v for v in bm_s.verts
    if is_inner_v[v.index] or mouth_transition_dist.get(v.index, 99) <= 2
]
for _ in range(10):
    bmesh.ops.smooth_vert(bm_s, verts=inner_lip_verts_post, factor=0.38, use_axis_x=True, use_axis_y=True, use_axis_z=True)

# Gentle outer vermilion lip roll smoothing so the lip curve stays plump and glass-smooth without stairsteps!
outer_lip_rim = [
    v for v in bm_s.verts
    if not is_inner_v[v.index] and mouth_transition_dist.get(v.index, 99) in (1, 2, 3)
]
for _ in range(4):
    bmesh.ops.smooth_vert(bm_s, verts=outer_lip_rim, factor=0.32, use_axis_x=True, use_axis_y=True, use_axis_z=True)

# 4 gentle smoothing passes right around eye socket rims so corners curve organically (zero sharp clipped crease!)
eye_rim_verts_post = [v for v in bm_s.verts if rim_weights[v.index] > 0.05]
for _ in range(4):
    bmesh.ops.smooth_vert(bm_s, verts=eye_rim_verts_post, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)

broad_outer = [
    v for v in bm_s.verts
    if not is_inner_v[v.index]
    and lid_roles[v.index] == 0
    and not (abs(v.co.x) < 0.28 and abs(v.co.z - MOUTH_Z) < 0.13 and v.co.y < -1.35)
]
for _ in range(2):
    bmesh.ops.smooth_vert(bm_s, verts=broad_outer, factor=0.26, use_axis_x=True, use_axis_y=True, use_axis_z=True)

bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
bm_s.to_mesh(head_obj.data)
bm_s.free()
head_obj.data.update()

for o in [head_obj, teeth_upper_obj, teeth_lower_obj, gum_upper_obj, gum_lower_obj, tongue_obj, mouth_dome_obj]:
    for p in o.data.polygons:
        p.use_smooth = True

# =========================================================
# 8. PURE GLOSSY BLACK ELLIPSOID EYES
# =========================================================
def create_black_animoji_eye(name, center, radii):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1.0, location=(0, 0, 0))
    eye = bpy.context.active_object
    eye.name = name
    for v in eye.data.vertices:
        v.co.x *= radii.x
        v.co.y *= radii.y
        v.co.z *= radii.z
    eye.data.update()
    for p in eye.data.polygons:
        p.use_smooth = True

    mat_eye = bpy.data.materials.get("BlackAnimojiEye") or bpy.data.materials.new("BlackAnimojiEye")
    mat_eye.use_nodes = True
    b = mat_eye.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (0.003, 0.004, 0.006, 1.0)
        b.inputs["Roughness"].default_value = 0.016
        if "IOR" in b.inputs:
            b.inputs["IOR"].default_value = 1.48
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = 1.0
        if "Coat Roughness" in b.inputs:
            b.inputs["Coat Roughness"].default_value = 0.01

    eye.data.materials.clear()
    eye.data.materials.append(mat_eye)
    # Nestled forward (+0.008 instead of +0.025) so cornea fills the rolled eye socket seamlessly!
    eye.location = center + Vector((0.0, 0.008, 0.0))
    return eye

eye_l_obj = create_black_animoji_eye("EyeLeft", EYE_L, eye_radii)
eye_r_obj = create_black_animoji_eye("EyeRight", EYE_R, eye_radii)

# =========================================================
# 9. REAL 3D RAY-TRACED BVH AMBIENT OCCLUSION + SUBSURFACE VERTEX COLORS!
# =========================================================
bvh_verts = []
bvh_polys = []
v_off = 0
for o in [head_obj, eye_l_obj, eye_r_obj, teeth_upper_obj, teeth_lower_obj, gum_upper_obj, gum_lower_obj, tongue_obj]:
    loc = o.location
    for v in o.data.vertices:
        bvh_verts.append(v.co + loc)
    for p in o.data.polygons:
        bvh_polys.append(tuple(vi + v_off for vi in p.vertices))
    v_off += len(o.data.vertices)

scene_bvh = BVHTree.FromPolygons(bvh_verts, bvh_polys, all_triangles=False)

# Also build a head-only BVH for exact surface ray-casting when fitting our bespoke 3D accessories!
head_bvh = BVHTree.FromPolygons(
    [v.co.copy() for v in head_obj.data.vertices],
    [tuple(p.vertices) for p in head_obj.data.polygons],
    all_triangles=False,
)

HEMI_DIRS = []
N_RAYS = 28
golden = math.pi * (3.0 - math.sqrt(5.0))
for k in range(N_RAYS):
    z_h = (k + 0.5) / N_RAYS
    r_h = math.sqrt(max(0.0, 1.0 - z_h * z_h))
    theta = golden * k
    HEMI_DIRS.append(Vector((math.cos(theta) * r_h, math.sin(theta) * r_h, z_h)))

def compute_bvh_ao(mesh_obj, max_dist=0.58):
    mesh = mesh_obj.data
    loc = mesh_obj.location
    ao_vals = [1.0] * len(mesh.vertices)
    up_ref = Vector((0.0, 0.0, 1.0))
    alt_ref = Vector((1.0, 0.0, 0.0))

    for i, v in enumerate(mesh.vertices):
        n = v.normal.normalized()
        if n.length_squared < 0.5:
            continue
        ref = alt_ref if abs(n.dot(up_ref)) > 0.92 else up_ref
        t1 = n.cross(ref).normalized()
        t2 = n.cross(t1).normalized()
        origin = v.co + loc + n * 0.004

        occ = 0.0
        for d in HEMI_DIRS:
            ray_dir = t1 * d.x + t2 * d.y + n * d.z
            hit_loc, _, _, hit_dist = scene_bvh.ray_cast(origin, ray_dir, max_dist)
            if hit_loc is not None:
                occ += (1.0 - hit_dist / max_dist) ** 1.2
        ao_vals[i] = max(0.0, min(1.0, 1.0 - (occ / N_RAYS)))
    return ao_vals

print("Computing real 3D BVH ray-traced Ambient Occlusion & Subsurface Thickness...")
head_ao_raw = compute_bvh_ao(head_obj, max_dist=0.60)
head_ao = head_ao_raw[:]
for _ in range(2):
    nxt = head_ao[:]
    for i, nbrs in enumerate(full_adj):
        if nbrs:
            nxt[i] = 0.45 * head_ao[i] + 0.55 * (sum(head_ao[j] for j in nbrs) / len(nbrs))
    head_ao = nxt

# Real 3D inward-hemisphere BVH Thickness ray-casting for true backlit Pixar Subsurface Scattering (SSS)!
THICK_DIRS = []
N_THICK = 14
for k in range(N_THICK):
    z_h = (k + 0.5) / N_THICK
    r_h = math.sqrt(max(0.0, 1.0 - z_h * z_h))
    theta = golden * k
    THICK_DIRS.append(Vector((math.cos(theta) * r_h, math.sin(theta) * r_h, z_h)))

def compute_bvh_thickness(mesh_obj, target_bvh, max_dist=1.40):
    mesh = mesh_obj.data
    vals = [0.0] * len(mesh.vertices)
    up_ref = Vector((0.0, 0.0, 1.0))
    alt_ref = Vector((1.0, 0.0, 0.0))
    for i, v in enumerate(mesh.vertices):
        n_in = -v.normal.normalized()
        if n_in.length_squared < 0.5:
            continue
        ref = alt_ref if abs(n_in.dot(up_ref)) > 0.92 else up_ref
        t1 = n_in.cross(ref).normalized()
        t2 = n_in.cross(t1).normalized()
        origin = v.co + n_in * 0.008
        acc = 0.0
        for d in THICK_DIRS:
            ray_dir = t1 * d.x + t2 * d.y + n_in * d.z
            hit_loc, _, _, hit_dist = target_bvh.ray_cast(origin, ray_dir, max_dist)
            dist = hit_dist if hit_loc is not None else max_dist
            acc += (1.0 - min(1.0, dist / max_dist)) ** 2.0
        vals[i] = max(0.0, min(1.0, acc / N_THICK))
    return vals

head_sss_raw = compute_bvh_thickness(head_obj, head_bvh, max_dist=1.40)
head_sss = head_sss_raw[:]
for _ in range(3):
    nxt = head_sss[:]
    for i, nbrs in enumerate(full_adj):
        if nbrs:
            nxt[i] = 0.40 * head_sss[i] + 0.60 * (sum(head_sss[j] for j in nbrs) / len(nbrs))
    head_sss = nxt

teeth_u_ao = compute_bvh_ao(teeth_upper_obj, max_dist=0.28)
teeth_l_ao = compute_bvh_ao(teeth_lower_obj, max_dist=0.28)
tongue_ao = compute_bvh_ao(tongue_obj, max_dist=0.35)

# The inner turn of the lip includes polygons that straddle the cavity flood
# fill. Keep their deep, inward-facing portion in the same matte lining.
for face in head_obj.data.polygons:
    center = face.center
    inner_turn = (any(is_inner_v[i] for i in face.vertices) and abs(center.x) < 0.295
            and MOUTH_Z - 0.15 < center.z < MOUTH_Z + 0.15
            and center.y > MOUTH_Y + 0.078 and face.normal.y > -0.48)
    lower_floor = (min(mouth_transition_dist.get(i, 9) for i in face.vertices) <= 3
                   and abs(center.x) < 0.34 and MOUTH_Z - 0.31 < center.z < MOUTH_Z + 0.005
                   and center.y > MOUTH_Y + 0.073 and (face.normal.z > 0.17 or face.normal.y > 0.06))
    rear_floor = (abs(center.x) < 0.32 and MOUTH_Z - 0.33 < center.z < MOUTH_Z - 0.087
                  and MOUTH_Y + 0.55 < center.y < MOUTH_Y + 1.18
                  and face.normal.y < -0.27)
    inner_corner = (min(mouth_transition_dist.get(i, 9) for i in face.vertices) <= 3
                    and abs(center.z - MOUTH_Z) < 0.045 and 0.165 < abs(center.x) < 0.28
                    and center.y > MOUTH_Y + 0.105 and abs(face.normal.x) > 0.78
                    and center.x * face.normal.x < 0)
    if inner_turn or lower_floor or rear_floor or inner_corner:
        inner_mouth_face_idx.add(face.index)

# Fade the mouth lining at the shared lip seam. The dark paint starts past
# the lip roll, even on the narrow triangles that swing into view on wide vowels.
lining_verts = {i for face in head_obj.data.polygons if face.index in inner_mouth_face_idx for i in face.vertices}
outer_verts = {i for face in head_obj.data.polygons if face.index not in inner_mouth_face_idx for i in face.vertices}
lining_seam = lining_verts & outer_verts
soft_lining = {}
for i in lining_seam:
    p = head_obj.data.vertices[i].co
    if abs(p.x) < 0.31 and abs(p.z - MOUTH_Z) < 0.19 and p.y < MOUTH_Y + 0.18:
        soft_lining[i] = 0.92 * (1 - smoothstep(MOUTH_Y + 0.058, MOUTH_Y + 0.18, p.y))

def set_vertex_colors(mesh_obj, color_fn, attr_name="Color"):
    mesh = mesh_obj.data
    col_attr = mesh.color_attributes.new(name=attr_name, type='BYTE_COLOR', domain='CORNER')
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            v = mesh.vertices[vi]
            r, g, b = color_fn(vi, v.co, poly.index)
            col_attr.data[li].color = (max(0.0, min(1.0, r)), max(0.0, min(1.0, g)), max(0.0, min(1.0, b)), 1.0)

def head_vcol(vi, co, poly_idx):
    ao = head_ao[vi]
    if poly_idx in inner_mouth_face_idx:
        # Deep velvety obsidian-maroon wet mouth interior (rich darkness behind teeth & fangs!)
        depth = smoothstep(MOUTH_Y + 0.04, MOUTH_Y + 0.24, co.y)
        lit = (1 - depth) ** 4 * (0.17 + 0.83 * ao)
        dark = (0.0006 + 0.022 * lit, 0.00012 + 0.004 * lit, 0.00027 + 0.007 * lit)
        seam = soft_lining.get(vi, 0.0)
        if not seam:
            return dark
        skin = head_vcol(vi, co, -1)
        return tuple(a * (1-seam) + b * seam for a,b in zip(dark,skin))
    else:
        shadow = 1.0 - ao
        r = 1.0 - 0.17 * shadow
        g = 1.0 - 0.23 * shadow
        b = 1.0 - 0.21 * shadow

        # Warm rosy subsurface tints on nose tip, ear tips & subtle lip contour
        w_nose = ellip_weight(co, Vector((0.0, -1.70, 16.05)), 0.16, 0.18, 0.13)
        w_ears = (
            ellip_weight(co, Vector((1.15, -0.05, 16.05)), 0.42, 0.45, 0.34) +
            ellip_weight(co, Vector((-1.15, -0.05, 16.05)), 0.42, 0.45, 0.34)
        )
        w_lip = ellip_weight(co, Vector((0.0, MOUTH_Y, MOUTH_Z)), 0.21, 0.11, 0.065)
        warmth = min(1.0, 0.055 * w_nose + 0.072 * w_ears + 0.095 * w_lip)
        g -= warmth * 0.62
        b -= warmth * 0.52

        # Crisp velvety lash-line shadow rim around big black eyes
        rim = rim_weights[vi]
        if rim > 0.01:
            rim_dark = 1.0 - 0.28 * rim
            r *= rim_dark
            g *= rim_dark * 0.95
            b *= rim_dark * 0.98

        # Seamless wet-line darkening STRICTLY inside the inner lip fold (never touching outer chin/cheeks!)
        tr_d = mouth_transition_dist.get(vi, 99)
        if tr_d <= 2 and co.y > -1.560 and abs(co.x) < 0.24:
            blend = (3 - tr_d) / 3.0 * smoothstep(-1.560, -1.500, co.y)
            r *= (1.0 - blend * 0.68)
            g *= (1.0 - blend * 0.82)
            b *= (1.0 - blend * 0.78)

        return (r, g, b)

def head_lookdev_vcol(vi, co, poly_idx):
    # Packed COLOR_1 ("LookDev") channels for real-time WebGL PBR shader:
    # R = real 3D ray-traced SSS translucency (ears, crests, nose wings, lip rims glow warm when rim-lit!)
    # G = anatomical roughness variation (glossy nose/lips/cheeks/tearline vs satin-matte temples/crests/chin!)
    # B = eyelid lash-line crease mask (crisp soft dark lash margin on ^ ^ happy & sleepy closed eyes!)
    sss = head_sss[vi]
    # Boost gentle organic translucency on ear tips & nostril wings
    w_ear_t = (
        ellip_weight(co, Vector((1.22, -0.05, 16.06)), 0.36, 0.42, 0.28) +
        ellip_weight(co, Vector((-1.22, -0.05, 16.06)), 0.36, 0.42, 0.28)
    )
    w_nostril = ellip_weight(co, Vector((0.0, -1.68, 16.03)), 0.16, 0.16, 0.12)
    sss = min(1.0, sss * 1.18 + 0.28 * w_ear_t + 0.18 * w_nostril)

    # Anatomical roughness: 0.50 neutral; lower (glossy) on nose/lips/cheek apples/tearline; higher (matte) on crests/chin
    rough = 0.54
    w_gloss = (
        0.30 * ellip_weight(co, Vector((0.0, -1.70, 16.05)), 0.15, 0.16, 0.12) +  # button nose tip
        0.32 * ellip_weight(co, Vector((0.0, MOUTH_Y, MOUTH_Z)), 0.22, 0.12, 0.068) +  # plush lips
        0.18 * ellip_weight(co, Vector((0.48, -1.36, 15.98)), 0.26, 0.24, 0.20) +  # left cheek apple
        0.18 * ellip_weight(co, Vector((-0.48, -1.36, 15.98)), 0.26, 0.24, 0.20) +  # right cheek apple
        0.24 * rim_weights[vi]  # glossy wet tearline rim
    )
    w_matte = (
        0.22 * smoothstep(-0.2, 0.5, co.y) +  # softer matte rear head & crests
        0.16 * smoothstep(15.65, 15.32, co.z)  # softer velvet underside chin
    )
    rough = max(0.18, min(0.86, rough - w_gloss + w_matte))

    lash = min(1.0, rim_weights[vi] * 1.35)
    return (sss, rough, lash)

set_vertex_colors(head_obj, head_vcol, attr_name="Color")

# Store LookDev (R=SSS translucency, G=anatomical roughness, B=lash-line crease) as a custom glTF attribute `_LOOKDEV`!
# This avoids Blender 5.2's multi-color-attribute bug and preserves 100% lossless COLOR_0 + Draco compression!
ld_attr = head_obj.data.attributes.new(name="_LOOKDEV", type='FLOAT_VECTOR', domain='POINT')
for vi, v in enumerate(head_obj.data.vertices):
    sss, rough, lash = head_lookdev_vcol(vi, v.co, -1)
    if is_inner_v[vi]:
        sss, rough, lash = 0.0, 0.35, 0.0
    ld_attr.data[vi].vector = (sss, rough, lash)

tg_ys_sc = [v.co.y for v in tongue_obj.data.vertices]
tg_y_min, tg_y_max = min(tg_ys_sc), max(tg_ys_sc)

def tongue_vcol(vi, co, poly_idx):
    t_front = max(0.0, min(1.0, (tg_y_max - co.y) / max(1e-4, tg_y_max - tg_y_min)))
    groove_ao = 1.0 - 0.22 * math.exp(-(co.x * co.x) / 0.0017)
    bvh_factor = 0.45 + 0.55 * tongue_ao[vi]
    r = (0.30 + 0.70 * (t_front ** 0.75)) * groove_ao * bvh_factor
    g = (0.10 + 0.84 * (t_front ** 1.15)) * groove_ao * bvh_factor
    b = (0.15 + 0.80 * (t_front ** 1.05)) * groove_ao * bvh_factor
    return (r, g, b)

set_vertex_colors(tongue_obj, tongue_vcol)

def make_teeth_vcol(is_upper, ao_arr):
    zs = [v.co.z for v in (teeth_upper_obj if is_upper else teeth_lower_obj).data.vertices]
    zmin, zmax = min(zs), max(zs)
    def fn(vi, co, poly_idx):
        t_tip = (zmax - co.z) / max(1e-4, zmax - zmin) if is_upper else (co.z - zmin) / max(1e-4, zmax - zmin)
        back_ao = 1.0 - 0.28 * max(0.0, min(1.0, (co.y - (-1.47)) / 0.15))
        ax = abs(co.x)
        groove_dim = 0.0
        if is_upper and ax < 0.145:
            groove_dim = 0.12 * (
                math.exp(-((co.x) / 0.009) ** 2) +
                math.exp(-((ax - 0.068) / 0.009) ** 2) +
                math.exp(-((ax - 0.132) / 0.009) ** 2)
            )
        shade = (0.72 + 0.28 * min(1.0, t_tip * 1.45)) * back_ao * (0.65 + 0.35 * ao_arr[vi]) * (1.0 - groove_dim)
        return (shade, shade * 0.985, shade * 0.965)
    return fn

set_vertex_colors(teeth_upper_obj, make_teeth_vcol(True, teeth_u_ao))
set_vertex_colors(teeth_lower_obj, make_teeth_vcol(False, teeth_l_ao))

def gum_vcol(vi, co, poly_idx):
    back_ao = 1.0 - 0.55 * max(0.0, min(1.0, (co.y - (-1.47)) / 0.16))
    return (back_ao, back_ao * 0.80, back_ao * 0.85)

set_vertex_colors(gum_upper_obj, gum_vcol)
set_vertex_colors(gum_lower_obj, gum_vcol)
set_vertex_colors(mouth_dome_obj, lambda vi, co, pi: (0.003, 0.001, 0.002))

def connect_vcol_to_mat(mat, tint=(1.0, 1.0, 1.0)):
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        return
    vc_node = nt.nodes.new("ShaderNodeVertexColor")
    vc_node.layer_name = "Color"
    if tint == (1.0, 1.0, 1.0):
        nt.links.new(vc_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
        nt.links.new(vc_node.outputs["Color"], mix.inputs["A"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

# =========================================================
# 10. ASSIGN HEAD MATERIALS
# =========================================================
mat_skin = bpy.data.materials.new("FetumojiSkin")
mat_skin.use_nodes = True
bsdf = mat_skin.node_tree.nodes.get("Principled BSDF")
if bsdf:
    bsdf.inputs["Roughness"].default_value = 0.34
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.18
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.12
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.025
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.35)
connect_vcol_to_mat(mat_skin, (0.95, 0.96, 0.98))

mat_mouth_in = bpy.data.materials.new("MouthInterior")
mat_mouth_in.use_nodes = True
bsdf_m = mat_mouth_in.node_tree.nodes.get("Principled BSDF")
if bsdf_m:
    bsdf_m.inputs["Roughness"].default_value = 0.93
    if "Coat Weight" in bsdf_m.inputs:
        bsdf_m.inputs["Coat Weight"].default_value = 0.0
connect_vcol_to_mat(mat_mouth_in, (1.0, 1.0, 1.0))

head_obj.data.materials.clear()
head_obj.data.materials.append(mat_skin)
head_obj.data.materials.append(mat_mouth_in)

for poly in head_obj.data.polygons:
    poly.material_index = 1 if poly.index in inner_mouth_face_idx else 0

mat_mouth_void = bpy.data.materials.new("MouthVoidMat")
mat_mouth_void.use_nodes = True
bsdf_mv = mat_mouth_void.node_tree.nodes.get("Principled BSDF")
if bsdf_mv:
    bsdf_mv.inputs["Base Color"].default_value = (0.002, 0.0004, 0.0008, 1.0)
    bsdf_mv.inputs["Roughness"].default_value = 0.96
    if "Coat Weight" in bsdf_mv.inputs:
        bsdf_mv.inputs["Coat Weight"].default_value = 0.0
    if "Specular IOR Level" in bsdf_mv.inputs:
        bsdf_mv.inputs["Specular IOR Level"].default_value = 0.02

mouth_dome_obj.data.materials.clear()
mouth_dome_obj.data.materials.append(mat_mouth_void)

lower_gum_mat = gum_lower_obj.data.materials[0].copy()
lower_gum_mat.name = "LowerGumMat"
gum_lower_obj.data.materials[0] = lower_gum_mat

mat_teeth = bpy.data.materials.new("TeethMat")
mat_teeth.use_nodes = True
bsdf_t = mat_teeth.node_tree.nodes.get("Principled BSDF")
if bsdf_t:
    bsdf_t.inputs["Roughness"].default_value = 0.10
    if "Coat Weight" in bsdf_t.inputs:
        bsdf_t.inputs["Coat Weight"].default_value = 0.90
connect_vcol_to_mat(mat_teeth, (0.99, 0.985, 0.975))

for t_obj in [teeth_upper_obj, teeth_lower_obj]:
    t_obj.data.materials.clear()
    t_obj.data.materials.append(mat_teeth)

connect_vcol_to_mat(gum_upper_obj.data.materials[0], (0.72, 0.22, 0.33))
connect_vcol_to_mat(tongue_obj.data.materials[0], (0.95, 0.36, 0.48))

# =========================================================
# 11. DELTA-SMOOTHED BLENDSHAPES (BLINKS, JAW, SMILE, ETC.)
# =========================================================
head_obj.shape_key_add(name="Basis", from_mix=False)
basis_coords = [v.co.copy() for v in head_obj.data.vertices]

def add_head_sk(name, deform_fn, smooth_passes=0):
    sk = head_obj.shape_key_add(name=name, from_mix=False)
    sk.value = 0.0
    deltas = [deform_fn(i, co) for i, co in enumerate(basis_coords)]
    if smooth_passes > 0:
        for _ in range(smooth_passes):
            new_d = [d.copy() for d in deltas]
            for i, d in enumerate(deltas):
                if d.length_squared > 1e-8:
                    nbrs = adj[i]  # respects lip seam!
                    if nbrs:
                        avg = sum((deltas[j] for j in nbrs), Vector()) / len(nbrs)
                        new_d[i] = d * 0.55 + avg * 0.45
            deltas = new_d
    for i, d in enumerate(deltas):
        # Threshold sub-millimeter noise to exact 0 so glTF uses ultra-compact SPARSE morph accessors!
        if d.length > 0.0012:
            sk.data[i].co = basis_coords[i] + d
    return sk

# --- 11A. ULTRA-SMOOTH ZERO-CLIPPING BLINK, ^ ^ HAPPY ARC & ︶ ︶ SLEEPY ARC ---
eye_close_z_base = animoji_sculpt_point(Vector((0.28, -1.39, 16.265)), is_head=False).z

def eye_close_curve(abs_x, mode="neutral"):
    t = max(0.0, min(1.0, (abs_x - 0.10) / 0.42))
    base = eye_close_z_base - 0.012 + 0.032 * t
    if mode == "happy":
        # Joyful upward-arched Pixar/anime crescent (^ ^) for Laugh, Wink & Cheeky!
        return base + 0.074 * (math.sin(t * math.pi) ** 1.15)
    elif mode == "sleepy":
        # Cozy downward-curving crescent (︶ ︶) for Sleepy & Kiss!
        return base - 0.038 * (math.sin(t * math.pi) ** 1.15)
    return base + 0.016 * math.sin(t * math.pi)

def add_smooth_eye_blink(name, side, mode="neutral"):
    ec = eye_l_obj.location if side > 0 else eye_r_obj.location
    shell_r = Vector((eye_radii.x + 0.026, eye_radii.y + 0.032, eye_radii.z + 0.026))

    sk = head_obj.shape_key_add(name=name, from_mix=False)
    sk.value = 0.0

    coords = [co.copy() for co in basis_coords]
    moved_upper = []
    moved_lower = []

    for i, p in enumerate(basis_coords):
        role = lid_roles[i]
        if role == 0 or is_inner_v[i] or side * p.x < 0.04:
            continue
        ax = abs(p.x)
        tx = (ax - 0.08) / 0.45
        if tx <= 0.0 or tx >= 1.0:
            continue
        wx = math.sin(tx * math.pi) ** 0.68
        z_target = eye_close_curve(ax, mode=mode)
        wy = smoothstep(-1.14, -1.28, p.y)
        if wy <= 1e-4:
            continue

        cand = p.copy()
        if role == +1:
            dz_above = max(0.0, p.z - z_target)
            wz = math.exp(-((dz_above / 0.28) ** 2) * 1.45)
            new_z = p.z - dz_above * min(1.0, wx * wy * wz * 1.24)
            cand.z = max(z_target + 0.002, new_z)
            cand.y -= (p.z - cand.z) * 0.24
            moved_upper.append(i)
        else:
            dz_below = max(0.0, z_target - p.z)
            wz = math.exp(-((dz_below / 0.22) ** 2) * 1.50)
            lift_gain = 1.08 if mode == "happy" else 0.90
            new_z = p.z + dz_below * min(1.0, wx * wy * wz * lift_gain)
            cand.z = min(z_target - 0.002, new_z)
            # In happy ^ ^ close, gently plump the lower-lid cheek pillow forward for Pixar warmth!
            fwd = 0.30 if mode == "happy" else 0.22
            cand.y -= (cand.z - p.z) * fwd
            moved_lower.append(i)
        coords[i] = cand

    deltas = [coords[i] - basis_coords[i] for i in range(len(basis_coords))]
    for _ in range(5):
        new_d = [d.copy() for d in deltas]
        for group, role_val in [(moved_upper, +1), (moved_lower, -1)]:
            for i in group:
                nbrs = [j for j in full_adj[i] if lid_roles[j] == role_val or lid_roles[j] == 0]
                if nbrs:
                    avg_d = sum((deltas[j] for j in nbrs), Vector()) / len(nbrs)
                    new_d[i] = deltas[i] * 0.42 + avg_d * 0.58
        deltas = new_d

    for i in moved_upper + moved_lower:
        cand = basis_coords[i] + deltas[i]
        z_t = eye_close_curve(abs(cand.x), mode=mode)
        if lid_roles[i] == +1:
            cand.z = max(z_t + 0.002, cand.z)
        else:
            cand.z = min(z_t - 0.002, cand.z)

        rel = cand - ec
        if rel.y < 0.0:
            norm_d = math.sqrt(
                (rel.x / shell_r.x) ** 2 +
                (rel.y / shell_r.y) ** 2 +
                (rel.z / shell_r.z) ** 2
            )
            if norm_d < 1.0 and norm_d > 1e-4:
                under = 1.0 - (rel.x / shell_r.x) ** 2 - (rel.z / shell_r.z) ** 2
                if under > 0.0:
                    y_safe = ec.y - shell_r.y * math.sqrt(under)
                    cand.y = min(cand.y, y_safe)
        sk.data[i].co = cand

    if mode == "neutral":
        # A linear lid blend cuts a chord through the eye. Bake the amount
        # needed to follow the globe at mid-blink as an additive correction.
        curve = head_obj.shape_key_add(name=name + "Curve", from_mix=False)
        for i in moved_upper + moved_lower:
            linear = basis_coords[i].lerp(sk.data[i].co, 0.5)
            mid = basis_coords[i].lerp(sk.data[i].co, 0.43)
            rel = mid - ec
            radial = 1.0 - (rel.x / shell_r.x) ** 2 - (rel.z / shell_r.z) ** 2
            if radial > 0.0 and rel.y < 0.0:
                mid.y = min(mid.y, ec.y - shell_r.y * math.sqrt(radial))
            curve.data[i].co = basis_coords[i] + mid - linear

    return sk

add_smooth_eye_blink("eyeBlinkLeft", +1, mode="neutral")
add_smooth_eye_blink("eyeBlinkRight", -1, mode="neutral")
add_smooth_eye_blink("eyeHappyLeft", +1, mode="happy")
add_smooth_eye_blink("eyeHappyRight", -1, mode="happy")
add_smooth_eye_blink("eyeSleepyLeft", +1, mode="sleepy")
add_smooth_eye_blink("eyeSleepyRight", -1, mode="sleepy")

def make_eye_wide(side):
    ec = eye_l_obj.location if side > 0 else eye_r_obj.location
    def fn(i, p):
        if lid_roles[i] != +1 or is_inner_v[i] or side * p.x < 0.05:
            return Vector()
        w_up = ellip_weight(p, Vector((ec.x, ec.y - 0.18, ec.z + 0.17)), 0.26, 0.23, 0.17)
        return Vector((0.0, 0.008 * w_up, 0.075 * w_up))
    return fn

add_head_sk("eyeWideLeft", make_eye_wide(+1))
add_head_sk("eyeWideRight", make_eye_wide(-1))

def make_eye_squint(side):
    ec = eye_l_obj.location if side > 0 else eye_r_obj.location
    def fn(i, p):
        if is_inner_v[i] or p.y > ec.y + 0.05 or side * p.x < 0.05:
            return Vector()
        w = ellip_weight(p, Vector((ec.x + side * 0.03, ec.y - 0.18, ec.z - 0.18)), 0.28, 0.25, 0.17)
        return Vector((-side * 0.012 * w, -0.020 * w, 0.082 * w))
    return fn

add_head_sk("eyeSquintLeft", make_eye_squint(+1))
add_head_sk("eyeSquintRight", make_eye_squint(-1))

# --- 11B. ORGANIC BROW-RIDGE MOTION ---
def fn_brow_inner_up(i, p):
    if is_inner_v[i] or p.y > -0.90:
        return Vector()
    w = ellip_weight(p, Vector((0.0, -1.42, BROW_Z)), 0.39, 0.31, 0.24)
    return Vector((0.0, -0.014 * w, 0.105 * w))

add_head_sk("browInnerUp", fn_brow_inner_up)

def make_brow_down(side):
    def fn(i, p):
        if is_inner_v[i] or p.y > -0.90 or side * p.x < -0.04:
            return Vector()
        w = ellip_weight(p, Vector((side * 0.27, -1.42, BROW_Z - 0.02)), 0.32, 0.29, 0.23)
        return Vector((-side * 0.028 * w, -0.032 * w, -0.100 * w))
    return fn

add_head_sk("browDownLeft", make_brow_down(+1))
add_head_sk("browDownRight", make_brow_down(-1))

def make_brow_outer_up(side):
    def fn(i, p):
        if is_inner_v[i] or p.y > -0.90 or side * p.x < 0.04:
            return Vector()
        w = ellip_weight(p, Vector((side * 0.43, -1.34, BROW_Z + 0.02)), 0.29, 0.29, 0.23)
        return Vector((side * 0.01 * w, -0.01 * w, 0.098 * w))
    return fn

add_head_sk("browOuterUpLeft", make_brow_outer_up(+1))
add_head_sk("browOuterUpRight", make_brow_outer_up(-1))

# --- 11C. DELTA-SMOOTHED JAW OPEN & EXPRESSIVE ANIMOJI MOUTH ---
JAW_OPEN_DEG = 24.0
jaw_rot = Matrix.Rotation(math.radians(JAW_OPEN_DEG), 3, 'X')

def fn_jaw_open(i, p):
    w = jaw_weights[i]
    delta = Vector()
    if w > 1e-4:
        rel = p - JAW_PIVOT
        rot_p = JAW_PIVOT + (jaw_rot @ rel)
        delta += (rot_p - p) * w
    if w < 0.16 and p.y < -1.30:
        w_up = ellip_weight(p, Vector((0.0, MOUTH_Y, MOUTH_Z + 0.037)), 0.24, 0.20, 0.091)
        roll = w_up * (1.0 - w / 0.16)
        delta += Vector((0.0, 0.032 * roll, 0.056 * roll))
    if i in lining_verts and i not in outer_verts and abs(p.z - MOUTH_Z) < 0.13:
        corner = smoothstep(0.13, 0.25, abs(p.x)) * (1 - smoothstep(0.27, 0.36, abs(p.x)))
        depth = 1 - smoothstep(MOUTH_Y + 0.08, MOUTH_Y + 0.23, p.y)
        delta.y += 0.065 * depth * corner
    return delta

add_head_sk("jawOpen", fn_jaw_open, smooth_passes=4)

def make_jaw_side(side):
    def fn(i, p):
        return Vector((side * 0.09 * jaw_weights[i], 0.0, 0.0))
    return fn

add_head_sk("jawLeft", make_jaw_side(+1))
add_head_sk("jawRight", make_jaw_side(-1))

def make_mouth_smile(side):
    corner = Vector((side * MOUTH_HALF_W, MOUTH_Y + 0.05, MOUTH_Z))
    def fn(i, p):
        if p.y > -0.95:
            return Vector()
        w = ellip_weight(p, corner, 0.27, 0.25, 0.20)
        wc = ellip_weight(p, Vector((side * 0.45, -1.34, 15.96)), 0.36, 0.29, 0.25)
        w_ul = 0.0
        if jaw_weights[i] < 0.15 and not is_inner_v[i] and side * p.x > -0.04:
            w_ul = ellip_weight(p, Vector((side * 0.10, MOUTH_Y, MOUTH_Z + 0.038)), 0.20, 0.16, 0.078)
        # Soft corner rounding prevents triangular pinching when stacked with wide jawOpen!
        corner_round_y = 0.062 * w - 0.042 * wc + 0.018 * w_ul
        return Vector((
            side * (0.098 * w + 0.032 * wc),
            corner_round_y,
            0.120 * w + 0.065 * wc + 0.030 * w_ul
        ))
    return fn

add_head_sk("mouthSmileLeft", make_mouth_smile(+1), smooth_passes=3)
add_head_sk("mouthSmileRight", make_mouth_smile(-1), smooth_passes=3)

def make_mouth_frown(side):
    corner = Vector((side * MOUTH_HALF_W, MOUTH_Y + 0.05, MOUTH_Z))
    def fn(i, p):
        if p.y > -0.95:
            return Vector()
        w = ellip_weight(p, corner, 0.25, 0.23, 0.19)
        return Vector((-side * 0.022 * w, 0.018 * w, -0.098 * w))
    return fn

add_head_sk("mouthFrownLeft", make_mouth_frown(+1), smooth_passes=2)
add_head_sk("mouthFrownRight", make_mouth_frown(-1), smooth_passes=2)

def fn_mouth_pucker(i, p):
    if p.y > -1.0:
        return Vector()
    w = ellip_weight(p, Vector((0.0, MOUTH_Y, MOUTH_Z)), 0.32, 0.25, 0.18)
    return Vector((-p.x * 0.31 * w, -0.120 * w, 0.008 * w))

add_head_sk("mouthPucker", fn_mouth_pucker, smooth_passes=2)

def fn_mouth_funnel(i, p):
    if p.y > -1.0:
        return Vector()
    w = ellip_weight(p, Vector((0.0, MOUTH_Y, MOUTH_Z)), 0.30, 0.25, 0.18)
    sign = 1.0 - 2.0 * jaw_weights[i]
    return Vector((-p.x * 0.18 * w, -0.098 * w, 0.044 * sign * w))

add_head_sk("mouthFunnel", fn_mouth_funnel, smooth_passes=2)

def make_mouth_side(side):
    def fn(i, p):
        if p.y > -1.0:
            return Vector()
        w = ellip_weight(p, Vector((0.0, MOUTH_Y, MOUTH_Z)), 0.34, 0.24, 0.20)
        return Vector((side * 0.10 * w, 0.0, 0.0))
    return fn

add_head_sk("mouthLeft", make_mouth_side(+1))
add_head_sk("mouthRight", make_mouth_side(-1))

def make_mouth_stretch(side):
    corner = Vector((side * MOUTH_HALF_W, MOUTH_Y + 0.05, MOUTH_Z))
    def fn(i, p):
        if p.y > -1.0:
            return Vector()
        w = ellip_weight(p, corner, 0.24, 0.22, 0.17)
        return Vector((side * 0.090 * w, 0.036 * w, -0.015 * w))
    return fn

add_head_sk("mouthStretchLeft", make_mouth_stretch(+1))
add_head_sk("mouthStretchRight", make_mouth_stretch(-1))

def fn_cheek_puff(i, p):
    if is_inner_v[i] or p.y > -0.75:
        return Vector()
    wl = ellip_weight(p, Vector((0.54, -1.28, 15.96)), 0.40, 0.36, 0.30)
    wr = ellip_weight(p, Vector((-0.54, -1.28, 15.96)), 0.40, 0.36, 0.30)
    return Vector((0.155 * wl - 0.155 * wr, -0.110 * (wl + wr), 0.018 * (wl + wr)))

add_head_sk("cheekPuff", fn_cheek_puff)

def make_cheek_squint(side):
    def fn(i, p):
        if is_inner_v[i] or p.y > -0.85:
            return Vector()
        w = ellip_weight(p, Vector((side * 0.45, -1.32, 16.02)), 0.35, 0.29, 0.25)
        return Vector((side * 0.020 * w, -0.034 * w, 0.074 * w))
    return fn

add_head_sk("cheekSquintLeft", make_cheek_squint(+1))
add_head_sk("cheekSquintRight", make_cheek_squint(-1))

def make_nose_sneer(side):
    def fn(i, p):
        if is_inner_v[i] or p.y > -1.1:
            return Vector()
        w = ellip_weight(p, Vector((side * 0.17, -1.55, 16.01)), 0.18, 0.20, 0.16)
        return Vector((side * 0.016 * w, -0.013 * w, 0.060 * w))
    return fn

add_head_sk("noseSneerLeft", make_nose_sneer(+1))
add_head_sk("noseSneerRight", make_nose_sneer(-1))

# Speech shapes separate lip contact from jaw rotation. The lower lip rolls
# into the upper incisors on F/V without moving the whole chin forward.
def seal_lips(i, point):
    if point.y > -1.38:
        return Vector()
    w = ellip_weight(point, Vector((0.0, MOUTH_Y + 0.018, MOUTH_Z)), 0.259, 0.17, 0.087)
    lower = smoothstep(0.15, 0.65, jaw_weights[i])
    return Vector((0.0, -0.009 * w, (0.092 * lower - 0.031) * w))


def bite_lower_lip(i, point):
    if point.y > -1.34:
        return Vector()
    w = ellip_weight(point, Vector((0.0, MOUTH_Y + 0.018, MOUTH_Z - 0.026)), 0.213, 0.15, 0.098)
    w *= smoothstep(0.26, 0.70, jaw_weights[i])
    return Vector((0.0, 0.063 * w, 0.068 * w))


add_head_sk("speechSeal", seal_lips, smooth_passes=2)
add_head_sk("speechBite", bite_lower_lip, smooth_passes=2)

# --- 11D. EXPRESSIVE SYNCED UPPER & LOWER TEETH, GUMS & PLUSH TONGUE! ---
# Upper teeth & gums respond naturally to smiles, puckers, funnels, jaw opens & snarls (never frozen static!)
for upper_obj in [teeth_upper_obj, gum_upper_obj]:
    upper_obj.shape_key_add(name="Basis", from_mix=False)
    sk_sl = upper_obj.shape_key_add(name="mouthSmileLeft", from_mix=False)
    sk_sr = upper_obj.shape_key_add(name="mouthSmileRight", from_mix=False)
    sk_jw = upper_obj.shape_key_add(name="jawOpen", from_mix=False)
    sk_pk = upper_obj.shape_key_add(name="mouthPucker", from_mix=False)
    sk_fn = upper_obj.shape_key_add(name="mouthFunnel", from_mix=False)
    sk_pf = upper_obj.shape_key_add(name="cheekPuff", from_mix=False)
    sk_fl = upper_obj.shape_key_add(name="mouthFrownLeft", from_mix=False)
    sk_fr = upper_obj.shape_key_add(name="mouthFrownRight", from_mix=False)
    for sk in (sk_sl, sk_sr, sk_jw, sk_pk, sk_fn, sk_pf, sk_fl, sk_fr):
        sk.value = 0.0

    for i, v in enumerate(upper_obj.data.vertices):
        p = v.co
        # Asymmetric side weight so left/right smiles tilt & lift the arch organically!
        wl = max(0.0, min(1.0, (p.x + 0.16) / 0.34))
        wr = max(0.0, min(1.0, (-p.x + 0.16) / 0.34))
        sk_sl.data[i].co = Vector((p.x * (1.0 + 0.045 * wl), p.y - 0.014 * wl, p.z + 0.022 * wl))
        sk_sr.data[i].co = Vector((p.x * (1.0 + 0.045 * wr), p.y - 0.014 * wr, p.z + 0.022 * wr))
        sk_jw.data[i].co = p + Vector((0.0, -0.008, 0.012))
        # Tuck gracefully inward & narrower on pucker / funnel / puff so teeth never clip lips!
        sk_pk.data[i].co = Vector((p.x * 0.84, p.y + 0.056, p.z + 0.006))
        sk_fn.data[i].co = Vector((p.x * 0.90, p.y + 0.036, p.z + 0.010))
        sk_pf.data[i].co = Vector((p.x * 0.88, p.y + 0.045, p.z))
        sk_fl.data[i].co = p + Vector((0.0, 0.006 * wl, -0.010 * wl))
        sk_fr.data[i].co = p + Vector((0.0, 0.006 * wr, -0.010 * wr))

for lower_obj in [teeth_lower_obj, gum_lower_obj]:
    lower_obj.shape_key_add(name="Basis", from_mix=False)
    sk_j = lower_obj.shape_key_add(name="jawOpen", from_mix=False)
    sk_l = lower_obj.shape_key_add(name="jawLeft", from_mix=False)
    sk_r = lower_obj.shape_key_add(name="jawRight", from_mix=False)
    sk_sl = lower_obj.shape_key_add(name="mouthSmileLeft", from_mix=False)
    sk_sr = lower_obj.shape_key_add(name="mouthSmileRight", from_mix=False)
    sk_pk = lower_obj.shape_key_add(name="mouthPucker", from_mix=False)
    sk_fn = lower_obj.shape_key_add(name="mouthFunnel", from_mix=False)
    sk_pf = lower_obj.shape_key_add(name="cheekPuff", from_mix=False)
    for sk in (sk_j, sk_l, sk_r, sk_sl, sk_sr, sk_pk, sk_fn, sk_pf):
        sk.value = 0.0
    for i, v in enumerate(lower_obj.data.vertices):
        p = v.co
        rel = p - JAW_PIVOT
        wl = max(0.0, min(1.0, (p.x + 0.16) / 0.34))
        wr = max(0.0, min(1.0, (-p.x + 0.16) / 0.34))
        sk_j.data[i].co = JAW_PIVOT + (jaw_rot @ rel)
        if lower_obj == teeth_lower_obj:
            # Reveal the tips only as the jaw opens. The roots stay inside the chin.
            tip = smoothstep(15.55, 15.61, p.z) * smoothstep(0.17, 0.09, abs(p.x))
            sk_j.data[i].co.z += 0.025 * tip
        sk_l.data[i].co = p + Vector((+0.09, 0.0, 0.0))
        sk_r.data[i].co = p + Vector((-0.09, 0.0, 0.0))
        sk_sl.data[i].co = Vector((p.x * (1.0 + 0.04 * wl), p.y - 0.010 * wl, p.z + 0.014 * wl))
        sk_sr.data[i].co = Vector((p.x * (1.0 + 0.04 * wr), p.y - 0.010 * wr, p.z + 0.014 * wr))
        sk_pk.data[i].co = Vector((p.x * 0.84, p.y + 0.056, p.z - 0.006))
        sk_fn.data[i].co = Vector((p.x * 0.90, p.y + 0.036, p.z - 0.008))
        sk_pf.data[i].co = Vector((p.x * 0.88, p.y + 0.045, p.z))

tongue_obj.shape_key_add(name="Basis", from_mix=False)
sk_tg_jaw = tongue_obj.shape_key_add(name="jawOpen", from_mix=False)
sk_tg_left = tongue_obj.shape_key_add(name="jawLeft", from_mix=False)
sk_tg_right = tongue_obj.shape_key_add(name="jawRight", from_mix=False)
sk_tg_funnel = tongue_obj.shape_key_add(name="mouthFunnel", from_mix=False)
sk_tg_out = tongue_obj.shape_key_add(name="tongueOut", from_mix=False)
sk_tg_speech = tongue_obj.shape_key_add(name="speechTongue", from_mix=False)
sk_tg_jaw.value = sk_tg_out.value = sk_tg_speech.value = 0.0

tg_ys = [v.co.y for v in tongue_obj.data.vertices]
tg_y_back = max(tg_ys)
tg_y_front = min(tg_ys)

for i, v in enumerate(tongue_obj.data.vertices):
    rel = v.co - JAW_PIVOT
    sk_tg_jaw.data[i].co = JAW_PIVOT + (jaw_rot @ rel) + Vector((0.0, 0.019, 0.004))
    sk_tg_left.data[i].co = v.co + Vector((0.09, 0, 0))
    sk_tg_right.data[i].co = v.co + Vector((-0.09, 0, 0))
    sk_tg_funnel.data[i].co = Vector((v.co.x * 0.90, v.co.y + 0.032, v.co.z - 0.004))

    t_tip = max(0.0, min(1.0, (tg_y_back - v.co.y) / max(1e-4, tg_y_back - tg_y_front)))
    ext_y = -0.418 * smoothstep(0.04, 0.94, t_tip)
    # The middle clears the lower teeth. The last part turns down over the lip.
    ext_z = 0.119 * math.sin(t_tip * math.pi * 0.88) + 0.053 * t_tip - 0.070 * (t_tip ** 2.4)
    ext_x = v.co.x * (0.20 * t_tip)
    sk_tg_out.data[i].co = v.co + Vector((ext_x, ext_y - 0.015 * t_tip, ext_z + 0.010 * t_tip))
    sk_tg_speech.data[i].co = v.co + Vector((0.0, -0.196 * t_tip, 0.087 * t_tip ** 1.7))

# =========================================================
# 12. SCULPT TAILORED, STUDIO-CRAFTED 3D ACCESSORIES DIRECTLY ON EXACT HEAD SURFACE!
# =========================================================
# Probe exact surface points on head_bvh so every single accessory fits to the exact millimeter!
def ray_surface(origin, direction, fallback):
    hit, _, _, _ = head_bvh.ray_cast(Vector(origin), Vector(direction).normalized(), 5.0)
    return hit if hit is not None else Vector(fallback)

fit = runpy.run_path(str(ROOT / "scripts" / "accessory_fit.py"))
contact = runpy.run_path(str(ROOT / "scripts" / "accessory_contact.py"))
contact_surfaces = [fit["tree_for"]([head_obj], weights) for weights in fit["FIT_POSES"].values()]
wardrobe = runpy.run_path(str(ROOT / "scripts" / "wardrobe_geometry.py"))
keepsakes = runpy.run_path(str(ROOT / "scripts" / "keepsake_geometry.py"))

def front_detail(x, z, gap):
    hit, _, _, _ = head_bvh.ray_cast(Vector((x, -3.0, z)), Vector((0.0, 1.0, 0.0)), 5.0)
    if hit is None:
        raise RuntimeError(f"Could not seat a face detail at {x:.3f}, {z:.3f}")
    hit.y -= gap
    return hit

nose_bridge = ray_surface((0.0, -3.0, EYE_L.z - 0.03), (0.0, 1.0, 0.0), (0.0, -1.56, EYE_L.z - 0.03))
nose_tip_verts = [v.co for v in head_obj.data.vertices if abs(v.co.x) < 0.09 and EYE_L.z - 0.42 < v.co.z < EYE_L.z - 0.06]
nose_tip = min(nose_tip_verts, key=lambda p: p.y).copy() if nose_tip_verts else Vector((0.0, -1.72, EYE_L.z - 0.24))
temple_l = ray_surface((2.5, -0.85, EYE_L.z + 0.02), (-1.0, 0.0, 0.0), (0.85, -0.85, EYE_L.z + 0.02))

# Exact ear geometry landmarks (root, top crease & fleshy lower lobe) so Headphones, Glasses & Earrings align to the mm!
ear_root_verts = [v.co for v in head_obj.data.vertices if 0.90 < v.co.x < 1.24 and EYE_L.z - 0.34 < v.co.z < EYE_L.z + 0.16 and -0.45 < v.co.y < 0.45]
ear_root_l = sum(ear_root_verts, Vector()) / len(ear_root_verts) if ear_root_verts else Vector((1.02, -0.02, EYE_L.z - 0.09))
ear_top_l = ray_surface((2.5, ear_root_l.y - 0.14, EYE_L.z - 0.02), (-1.0, 0.0, 0.0), (0.96, ear_root_l.y - 0.14, EYE_L.z - 0.02))
crown_seat = ray_surface((0.0, -0.35, 19.5), (0.0, 0.0, -1.0), (0.0, -0.35, 17.35))
forehead_front = ray_surface((0.0, -3.0, EYE_L.z + 0.62), (0.0, 1.0, 0.0), (0.0, -1.35, EYE_L.z + 0.62))

ear_l_verts = [v.co for v in head_obj.data.vertices if 1.04 < v.co.x < 1.30 and 15.65 < v.co.z < 16.22]
ear_l_lobe = min(ear_l_verts, key=lambda p: p.z + abs(p.x - 1.14) * 0.45) if ear_l_verts else Vector((1.14, 0.0, 15.94))

print(f"Tailored Accessory Landmarks: nose_bridge={nose_bridge}, nose_tip={nose_tip}, ear_root_l={ear_root_l}, ear_l_lobe={ear_l_lobe}")

# Helper to build ZERO-TWIST smooth curved tube using parallel transport framing!
def create_tube(name, points, radius_fn, segs=16, mat=None, closed=False, fixed_up=None):
    bm_t = bmesh.new()
    rings = []
    n_pts = len(points)
    prev_b1 = None
    for idx, pt in enumerate(points):
        if closed:
            prev_p = points[(idx - 1) % n_pts]
            next_p = points[(idx + 1) % n_pts]
        else:
            prev_p = points[max(0, idx - 1)]
            next_p = points[min(n_pts - 1, idx + 1)]
        tang = (next_p - prev_p).normalized()

        if fixed_up is not None:
            b1 = tang.cross(fixed_up).normalized()
            b2 = tang.cross(b1).normalized()
        elif prev_b1 is None:
            up = Vector((0, -1, 0)) if abs(tang.y) < 0.85 else Vector((0, 0, 1))
            b1 = tang.cross(up).normalized()
            b2 = tang.cross(b1).normalized()
            prev_b1 = b1.copy()
        else:
            # Parallel transport: project previous normal perpendicular to new tangent -> ZERO TWIST!
            proj = prev_b1 - tang * prev_b1.dot(tang)
            if proj.length < 1e-4:
                up = Vector((0, -1, 0)) if abs(tang.y) < 0.85 else Vector((0, 0, 1))
                b1 = tang.cross(up).normalized()
            else:
                b1 = proj.normalized()
            b2 = tang.cross(b1).normalized()
            prev_b1 = b1.copy()

        t_param = idx / max(1, n_pts - 1)
        r = radius_fn(t_param) if callable(radius_fn) else radius_fn
        ring = []
        for s in range(segs):
            a = (s / segs) * math.pi * 2
            v = bm_t.verts.new(pt + (b1 * math.cos(a) + b2 * math.sin(a)) * r)
            ring.append(v)
        rings.append(ring)

    ring_count = n_pts if closed else n_pts - 1
    for i in range(ring_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n_pts]
        for s in range(segs):
            s1 = (s + 1) % segs
            bm_t.faces.new((r0[s], r0[s1], r1[s1], r1[s]))
    if not closed:
        bm_t.faces.new(list(reversed(rings[0])))
        bm_t.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces)
    mesh = bpy.data.meshes.new(name)
    bm_t.to_mesh(mesh)
    bm_t.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj

def curved_temple(name, hinge, side, radius, *, segs, mat):
    outer = abs(hinge.x)
    approach = min(0.82, outer + 0.17)
    points = [hinge, Vector((side * approach, hinge.y * 0.6 + temple_l.y * 0.4, hinge.z + 0.022)),
              Vector((side * (temple_l.x + 0.046), temple_l.y + 0.06,
                      (hinge.z + ear_top_l.z + 0.10) * 0.5))]
    # Sampled on the sculpt: climb over the upper rim, then turn inward and
    # descend in the gap between the rear of the ear and the scalp.
    points.extend(Vector((side * (ear_top_l.x + x), ear_top_l.y + y, ear_top_l.z + z)) for x, y, z in (
        (0.080, 0.077, 0.112), (0.146, 0.274, 0.131), (0.184, 0.385, 0.126),
        (0.174, 0.397, 0.083), (0.143, 0.391, 0.019), (0.095, 0.371, -0.080),
    ))
    return wardrobe["temple_arm"](name, points, radius, segs, mat, create_tube)


def make_acc_mat(name, color, rough=0.2, metal=0.0, coat=0.5, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (*color, 1.0)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = coat
        if alpha < 1.0 and "Alpha" in b.inputs:
            b.inputs["Alpha"].default_value = alpha
    return m

mat_acc_frame = make_acc_mat("AccPrimaryMat", (0.12, 0.13, 0.16), rough=0.18, metal=0.65, coat=0.7)
mat_acc_lens_clear = make_acc_mat("AccLensClear", (0.85, 0.94, 1.0), rough=0.04, metal=0.05, coat=1.0, alpha=0.22)
mat_acc_lens_dark = make_acc_mat("AccLensDark", (0.04, 0.05, 0.08), rough=0.03, metal=0.85, coat=1.0)
mat_acc_metal = make_acc_mat("AccMetalAccent", (0.88, 0.90, 0.94), rough=0.14, metal=0.95, coat=0.6)
mat_acc_head = make_acc_mat("AccHeadPrimary", (0.94, 0.72, 0.18), rough=0.22, metal=0.45, coat=0.6)
mat_acc_cushion = make_acc_mat("AccCushion", (0.14, 0.15, 0.19), rough=0.82, metal=0.0, coat=0.0)
mat_acc_gold = make_acc_mat("AccGold", (0.96, 0.76, 0.24), rough=0.12, metal=0.96, coat=0.8)
mat_hardware = make_acc_mat("AccHardware", wardrobe["linear_rgb"]("#dce4ee"), rough=0.16, metal=0.97, coat=0.52)
mat_acc_pearl = make_acc_mat("AccPearl", (0.99, 0.99, 1.0), rough=0.08, metal=0.1, coat=1.0)
mat_acc_knit = make_acc_mat("AccHeadPrimary", (0.94, 0.72, 0.18), rough=0.22, metal=0.45, coat=0.6)
mat_acc_patch = make_acc_mat("AccPatchBase", (0.98, 0.84, 0.74), rough=0.72, metal=0.0, coat=0.05)
mat_acc_patch_pad = make_acc_mat("AccPatchPad", (0.99, 0.95, 0.91), rough=0.78, metal=0.0, coat=0.0)
mat_acc_marble = make_acc_mat("AccMarbleInlay", (0.86, 0.88, 0.92), rough=0.14, metal=0.08, coat=0.95)
mat_acc_lens_star = make_acc_mat("AccLensStar", (0.95, 0.25, 0.55), rough=0.04, metal=0.35, coat=1.0, alpha=0.72)
mat_acc_gem = make_acc_mat("AccCrystalGem", (0.94, 0.97, 1.0), rough=0.02, metal=0.12, coat=1.0)

def assign_box_uvs(mesh, uv_scale=2.2):
    if mesh.uv_layers:
        return
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer.data[li].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                uv_layer.data[li].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                uv_layer.data[li].uv = (co.x * uv_scale, co.z * uv_scale)

acc_groups = {}

def join_to_group(group_name, objs):
    grp = bpy.data.objects.new(group_name, None)
    bpy.context.scene.collection.objects.link(grp)
    for o in objs:
        o.parent = grp
    acc_groups[group_name] = [grp] + objs
    return grp

costume = runpy.run_path(str(ROOT / "scripts" / "costume_geometry.py"))
costume_pivots = costume["make_costumes"](
    EYE_L, eye_l_obj.location, eye_radii, MOUTH_Z, crown_seat, contact_surfaces,
    contact["radial_point"], contact["raise_contact_vertices"],
    make_acc_mat, wardrobe["mesh_object"], create_tube, wardrobe["bead"], join_to_group,
)
costume_failures = {}
for name in ("Acc_Vandal", "Acc_PiratePatch", "Acc_Scouter", "Acc_PerchDevil"):
    hits = [part.name for part in acc_groups[name][1:]
            if any(fit["tree_for"]([part], {}).overlap(skin) for skin in contact_surfaces)]
    if hits:
        costume_failures[name] = hits
    else:
        print(f"{name} fit: no head intersections in {len(contact_surfaces)} poses")
if costume_failures:
    raise RuntimeError(f"Costume intersections: {costume_failures}")

# --- ACCESSORY 1: SCULPTED APPLE STUDIO ROUND GLASSES (CENTERED ON EYES & EAR ROOTS!) ---
g_round_parts = []
gl_y = nose_bridge.y - 0.095  # snug optical distance in front of big eyes!
gl_z = EYE_L.z
gl_x = EYE_L.x + 0.018
gl_r = 0.258

for side in (-1.0, 1.0):
    # Slightly curved rim wrapping naturally around face
    rim_pts = []
    for k in range(36):
        a = (k / 36.0) * math.pi * 2
        px = side * gl_x + math.cos(a) * gl_r
        pz = gl_z + math.sin(a) * gl_r
        wrap_y = 0.065 * ((abs(px) - 0.15) ** 2)
        rim_pts.append(Vector((px, gl_y + wrap_y, pz)))
    g_round_parts.append(create_tube(f"RoundRim_{side}", rim_pts, 0.022, segs=16, mat=mat_acc_frame, closed=True, fixed_up=Vector((0, -1, 0))))

    # Curved subtle clear glass lens
    bpy.ops.mesh.primitive_circle_add(vertices=32, radius=gl_r - 0.01, fill_type='TRIFAN', location=(0, 0, 0))
    lens = bpy.context.active_object
    lens.name = f"RoundLens_{side}"
    for v in lens.data.vertices:
        lx = side * gl_x + v.co.x
        lz = gl_z + v.co.y
        wrap_y = 0.065 * ((abs(lx) - 0.15) ** 2) - 0.012 * (1.0 - (v.co.length / gl_r) ** 2)
        v.co = Vector((lx, gl_y + wrap_y, lz))
    lens.data.update()
    for p in lens.data.polygons:
        p.use_smooth = True
    lens.data.materials.append(mat_acc_lens_clear)
    g_round_parts.append(lens)

    outer_x = side * (gl_x + gl_r)
    outer_y = gl_y + 0.065 * ((abs(outer_x) - 0.15) ** 2)
    hinge = Vector((outer_x, outer_y, gl_z + 0.03))
    g_round_parts.append(curved_temple(f"RoundArm_{side}", hinge, side,
                                       lambda t: 0.020 - 0.004 * t, segs=12, mat=mat_acc_frame))

# Curved saddle nose bridge resting cleanly on nose_bridge!
bridge_pts = []
for k in range(13):
    t = -1.0 + 2.0 * (k / 12.0)
    bx = t * (gl_x - gl_r + 0.015)
    bz = gl_z + 0.035 + 0.042 * (1.0 - t * t)
    by = nose_bridge.y - 0.045 - 0.05 * (t * t)
    bridge_pts.append(Vector((bx, by, bz)))
g_round_parts.append(create_tube("RoundBridge", bridge_pts, 0.018, segs=12, mat=mat_acc_frame))
join_to_group("Acc_GlassesRound", g_round_parts)

# --- ACCESSORY 2: SCULPTED CURVED WAYFARER ACETATE SUNGLASSES (CENTERED ON EYES!) ---
shades_parts = []
sh_x = EYE_L.x + 0.036
sh_w = 0.276
sh_h = 0.214
sh_z = EYE_L.z + 0.002

def wayfarer_point(side, u):
    # Smooth superellipse-trapezoid curve (authentic sculpted Wayfarer silhouette!)
    ang = u * math.pi * 2
    ca, sa = math.cos(ang), math.sin(ang)
    sx = math.copysign(abs(ca) ** 0.58, ca) * sh_w
    sz = math.copysign(abs(sa) ** 0.65, sa) * sh_h
    # Subtle iconic Wayfarer flare wider at upper outer corner, gently tapered at lower inner corner
    taper = 1.0 + 0.14 * (sz / sh_h) + side * 0.06 * (sx / sh_w)
    px = side * sh_x + sx * taper
    pz = sh_z + sz * (1.0 - 0.06 * abs(sx / sh_w))
    wrap_y = gl_y - 0.015 + 0.085 * ((abs(px) - 0.14) ** 2)
    return Vector((px, wrap_y, pz))

for side in (-1.0, 1.0):
    pts_w = [wayfarer_point(side, k / 44.0) for k in range(44)]
    shades_parts.append(create_tube(f"ShadesRim_{side}", pts_w, 0.038, segs=18, mat=mat_acc_frame, closed=True, fixed_up=Vector((0, -1, 0))))

    # Curved dark glossy lens filling the sculpted Wayfarer frame
    bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1.0, fill_type='TRIFAN', location=(0, 0, 0))
    lens = bpy.context.active_object
    lens.name = f"ShadesLens_{side}"
    center_w = sum(pts_w, Vector()) / len(pts_w)
    center_w.y -= 0.020
    for idx_v, v in enumerate(lens.data.vertices):
        if v.co.length < 0.01:
            v.co = center_w
        else:
            ang = math.atan2(v.co.y, v.co.x)
            u = (ang / (math.pi * 2)) % 1.0
            p = wayfarer_point(side, u)
            v.co = p.lerp(center_w, 0.08)
    lens.data.update()
    for p in lens.data.polygons:
        p.use_smooth = True
    lens.data.materials.append(mat_acc_lens_dark)
    shades_parts.append(lens)

    # Thick sculpted tapered Wayfarer temple arms hugging the temples cleanly!
    p_hinge = wayfarer_point(side, 0.06 if side > 0 else 0.44)
    hinge = p_hinge + Vector((side * 0.01, 0.01, 0.04))
    shades_parts.append(curved_temple(f"ShadesArm_{side}", hinge, side,
                                      lambda t: 0.036 - 0.014 * t, segs=12, mat=mat_acc_frame))

    # Metallic Wayfarer hinge pin accent
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.022, location=p_hinge + Vector((0, -0.035, 0.045)))
    pin = bpy.context.active_object
    pin.name = f"ShadesPin_{side}"
    pin.data.materials.append(mat_acc_metal)
    shades_parts.append(pin)

# Sculpted arched Wayfarer keyhole bridge
sh_bridge = []
for k in range(13):
    t = -1.0 + 2.0 * (k / 12.0)
    bx = t * 0.12
    bz = sh_z + 0.105 + 0.025 * (1.0 - t * t)
    by = nose_bridge.y - 0.065 - 0.035 * (t * t)
    sh_bridge.append(Vector((bx, by, bz)))
shades_parts.append(create_tube("ShadesBridge", sh_bridge, 0.034, segs=12, mat=mat_acc_frame))
join_to_group("Acc_Shades", shades_parts)

# --- ACCESSORY 3: SCULPTED WRAP-AROUND CYBER VISOR ---
visor_parts = []
bm_v = bmesh.new()
n_u, n_v = 40, 12
v_grid = []
v_rx = temple_l.x + 0.11
v_ry = abs(gl_y - temple_l.y) + 0.14
v_cy = temple_l.y + 0.08
for iv in range(n_v):
    tv = -1.0 + 2.0 * (iv / (n_v - 1))  # -1 bottom .. +1 top
    row = []
    for iu in range(n_u):
        tu = -1.0 + 2.0 * (iu / (n_u - 1))  # -1 right .. +1 left
        ang = tu * math.radians(74.0)
        x = math.sin(ang) * v_rx
        y = v_cy - math.cos(ang) * v_ry - 0.025 * (1.0 - tv * tv)
        # Sleek aerodynamic taper slightly narrower at temples, subtle nose cutout at bottom center!
        half_h = 0.215 * (1.0 - 0.18 * (tu * tu))
        nose_cut = 0.055 * math.exp(-(tu * tu) / 0.06) * max(0.0, -tv)
        z = EYE_L.z + 0.015 + tv * half_h + nose_cut
        row.append(bm_v.verts.new(Vector((x, y, z))))
    v_grid.append(row)

for iv in range(n_v - 1):
    for iu in range(n_u - 1):
        bm_v.faces.new((v_grid[iv][iu], v_grid[iv][iu+1], v_grid[iv+1][iu+1], v_grid[iv+1][iu]))
brow_pts = [v_grid[-1][iu].co.copy() + Vector((0, -0.012, 0.015)) for iu in range(n_u)]
visor_end_l = v_grid[n_v // 2][-1].co.copy()
visor_end_r = v_grid[n_v // 2][0].co.copy()

bmesh.ops.solidify(bm_v, geom=list(bm_v.faces), thickness=0.035)
bmesh.ops.recalc_face_normals(bm_v, faces=bm_v.faces)
vm = bpy.data.meshes.new("VisorShield")
bm_v.to_mesh(vm)
bm_v.free()
for p in vm.polygons:
    p.use_smooth = True
v_obj = bpy.data.objects.new("VisorShield", vm)
bpy.context.scene.collection.objects.link(v_obj)
v_obj.data.materials.append(mat_acc_frame)
visor_parts.append(v_obj)

# Sleek machined metallic top brow rail & side temple mounts
visor_parts.append(create_tube("VisorRail", brow_pts, 0.024, segs=12, mat=mat_acc_metal))
for side, end_p in [(-1.0, visor_end_r), (1.0, visor_end_l)]:
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.075, depth=0.06, location=end_p + Vector((side * 0.02, 0.02, 0)))
    pod = bpy.context.active_object
    pod.rotation_euler = (0, math.pi / 2, 0)
    pod.data.materials.append(mat_acc_metal)
    for p in pod.data.polygons:
        p.use_smooth = True
    visor_parts.append(pod)
join_to_group("Acc_Visor", visor_parts)

# --- ACCESSORY 4: FITTED Y2K STEM EARBUDS ---
crest_max_z = max(v.co.z for v in head_obj.data.vertices)
pod_shell = make_acc_mat("AccPodShell", wardrobe["linear_rgb"]("#a9baf4"), rough=0.22, metal=0.17, coat=0.56)
pod_chrome = make_acc_mat("AccPodChrome", (0.76, 0.80, 0.92), rough=0.15, metal=0.96, coat=0.26)
pod_rubber = make_acc_mat("AccPodSeal", (0.038, 0.043, 0.062), rough=0.65, metal=0, coat=0.03)
pod_anchor = Vector((ear_root_l.x + 0.041, 0, ear_root_l.z - 0.002))
pod_parts = [
    part for side in (-1, 1) for part in contact["stem_earbud"](
        side, pod_anchor, contact_surfaces, pod_shell, pod_chrome, pod_rubber,
        wardrobe["mesh_object"], create_tube, wardrobe["bead"],
    )
]
join_to_group("Acc_Headphones", pod_parts)

key_seat, key_grip, key_origin = keepsakes["wind_up_key"](
    contact_surfaces, contact["radial_point"], contact["raise_contact_vertices"], make_acc_mat,
    wardrobe["mesh_object"], create_tube, wardrobe["bead"],
)
key_parts = key_seat + key_grip
key_group = join_to_group("Acc_WindUpKey", key_parts)

# --- ACCESSORY 5: SCULPTED ROYAL MINI CROWN (SEATED FLUSH BETWEEN TWIN CRESTS!) ---
crown_parts = []
cr_y = crown_seat.y - 0.05
cr_z = crown_seat.z
cr_r_bot = 0.34
cr_r_top = 0.42

def crown_floor(angle):
    x = math.sin(angle) * cr_r_bot
    y = cr_y + math.cos(angle) * cr_r_bot * 0.92
    hit = ray_surface((x, y, 19.5), (0, 0, -1), (x, y, cr_z))
    return hit.z + 0.037

bm_c = bmesh.new()
n_seg = 60
n_rings = 7
c_rings = []
for ir in range(n_rings):
    tv = ir / (n_rings - 1)
    ring = []
    for iseg in range(n_seg):
        a = (iseg / n_seg) * math.pi * 2
        # 5 sculptural full-bodied royal crown arches meeting pearl finials cleanly!
        wave = (0.5 + 0.5 * math.cos(a * 5.0)) ** 1.12
        r = cr_r_bot + (cr_r_top - cr_r_bot) * tv
        h = 0.25 + 0.20 * wave
        z = crown_floor(a) + tv * h
        ring.append(bm_c.verts.new(Vector((math.sin(a) * r, cr_y + math.cos(a) * r * 0.92, z))))
    c_rings.append(ring)

for ir in range(n_rings - 1):
    for iseg in range(n_seg):
        s1 = (iseg + 1) % n_seg
        bm_c.faces.new((c_rings[ir][iseg], c_rings[ir][s1], c_rings[ir+1][s1], c_rings[ir+1][iseg]))

bmesh.ops.solidify(bm_c, geom=list(bm_c.faces), thickness=0.058)
bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
cm = bpy.data.meshes.new("SculptedCrown")
bm_c.to_mesh(cm)
bm_c.free()
for p in cm.polygons:
    p.use_smooth = True
c_obj = bpy.data.objects.new("SculptedCrown", cm)
bpy.context.scene.collection.objects.link(c_obj)
c_obj.data.materials.append(mat_acc_head)
crown_parts.append(c_obj)

# 5 glossy pearl finials nestled directly onto the 5 crown peaks!
for i in range(5):
    a = (i / 5.0) * math.pi * 2
    px = math.sin(a) * (cr_r_top - 0.022)
    py = cr_y + math.cos(a) * (cr_r_top - 0.022) * 0.92
    pz = crown_floor(a) + 0.455
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.054, location=(px, py, pz))
    pearl = bpy.context.active_object
    pearl.name = f"CrownPearl_{i}"
    for p in pearl.data.polygons:
        p.use_smooth = True
    pearl.data.materials.append(mat_acc_pearl)
    crown_parts.append(pearl)

crown_hem = [
    Vector((math.sin(a) * cr_r_bot, cr_y + math.cos(a) * cr_r_bot * 0.92, crown_floor(a)))
    for a in (math.tau * i / 96 for i in range(96))
]
crown_parts.append(contact["crown_lining"](
    "CrownPaddedFooting", crown_hem, Vector((0, cr_y, cr_z - 0.65)), contact_surfaces,
    mat_acc_cushion, wardrobe["mesh_object"],
))
join_to_group("Acc_Crown", crown_parts)

# --- ACCESSORY 6: SCULPTED FLOATING HALO (CLEAN BEVELED RING ABOVE CRESTS) ---
halo_pts = []
for k in range(80):
    a = (k / 80.0) * math.pi * 2
    halo_pts.append(Vector((
        math.cos(a) * 0.68,
        cr_y + math.sin(a) * 0.62,
        crest_max_z + 0.24 + math.sin(a) * 0.08
    )))
halo_obj = create_tube("SculptedHalo", halo_pts, 0.050, segs=20, mat=mat_acc_head, closed=True)
halo_parts = [halo_obj]
join_to_group("Acc_Halo", halo_parts)

# --- ACCESSORY 7: SURFACE-FITTED EAR STUDS & PIVOTED PENDULUM HOOPS ---
stud_parts = []
hoop_parts = []
pendulums = []


def register_pendulum(group, parts, origin, frequency, limit):
    pendulums.append({"group": group, "parts": parts, "origin": origin,
                      "frequency": frequency, "limit": limit})


for side in (-1.0, 1.0):
    lobe = Vector((side * ear_l_lobe.x, ear_l_lobe.y, ear_l_lobe.z))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.062, location=lobe + Vector((side * 0.015, -0.025, 0.0)))
    st_o = bpy.context.active_object
    st_o.name = f"EarStud_{side}"
    for p in st_o.data.polygons:
        p.use_smooth = True
    st_o.data.materials.append(mat_hardware)
    stud_parts.append(st_o)

    # The hoop hangs directly from the earlobe piercing.
    hp_pts = []
    for k in range(32):
        a = (k / 32.0) * math.pi * 2
        hp_pts.append(Vector((
            lobe.x + side * 0.015,
            lobe.y + math.cos(a) * 0.125,
            lobe.z - 0.098 + math.sin(a) * 0.125
        )))
    hoop_o = create_tube(f"EarHoop_{side}", hp_pts, 0.026, segs=14, mat=mat_hardware, closed=True)
    register_pendulum("Acc_EarHoops", [hoop_o], lobe + Vector((side * 0.015, 0.0, 0.015)), 10.4, 0.14)
    hoop_parts.append(hoop_o)

join_to_group("Acc_EarStuds", stud_parts)
join_to_group("Acc_EarHoops", hoop_parts)

# --- ACCESSORY 8: CONTINUOUS CREST-CUT CLOTH SHELLS ---
headwear_pattern = runpy.run_path(str(ROOT / "scripts" / "headwear_shell.py"))
beanie_center = Vector((0.0, -0.14, EYE_L.z + 0.36))
knit_cloth = make_acc_mat("AccBeanieCloth", (0.85, 0.61, 0.20), rough=0.90, metal=0, coat=0)
knit_hem = make_acc_mat("AccBeanieHem", (0.64, 0.40, 0.11), rough=0.90, metal=0, coat=0)
beanie, tip, _ = headwear_pattern["make_shell"](
    "CrestBeanie", beanie_center, contact_surfaces, knit_cloth, knit_hem, knit_hem,
    profile=(0.036, 0.005, 0.0, 0.02, "knit"), knit=True,
)
pom = wardrobe["bead"]("BeaniePom", tip + Vector((0.0, 0.012, 0.121)), (0.151, 0.151, 0.145), knit_cloth)
beanie_parts = [beanie, pom]
join_to_group("Acc_Beanie", beanie_parts)
edition = json.loads((ROOT / "src" / "wardrobeEdition.json").read_text())
cloth_items = {key: item for key, item in edition["headwear"].items() if item.get("mount") != "saddle"}
hat_groups = wardrobe["make_hats"](
    cloth_items, beanie_center, contact_surfaces, make_acc_mat, join_to_group, headwear_pattern["make_shell"], create_tube,
)
saddle_items = [item for item in edition["headwear"].values() if item.get("mount") == "saddle"]
keepsakes["make_headwear"](
    saddle_items, cr_y - 0.25,
    lambda x, y: ray_surface((x, y, 19.5), (0, 0, -1), (x, y, cr_z)),
    contact_surfaces, contact["raise_contact_vertices"], make_acc_mat, wardrobe["mesh_object"],
    create_tube, wardrobe["bead"], join_to_group, wardrobe["linear_rgb"],
)

# --- ACCESSORY 9: SURFACE-FITTED CHIBI NOSE BAND-AID (CENTERED ON BUTTON NOSE BRIDGE, BELOW EYES!) ---
patch_parts = []
bm_p = bmesh.new()
uv_p = bm_p.loops.layers.uv.new("UVMap")
n_pu, n_pv = 15, 7
p_grid = []
# Positioned sleekly across the cute protruding nose bridge just above the tip (clear of eyes & frown!)
nb_z = nose_tip.z + 0.068
for iv in range(n_pv):
    tv = -1.0 + 2.0 * (iv / (n_pv - 1))
    row = []
    for iu in range(n_pu):
        tu = -1.0 + 2.0 * (iu / (n_pu - 1))
        end_squeeze = math.sqrt(max(0.24, 1.0 - max(0.0, (abs(tu) - 0.62) / 0.38) ** 2))
        px = tu * 0.210
        pz = nb_z + tv * 0.048 * end_squeeze + 0.010 * tu * tu
        surf = ray_surface((px, -3.0, pz), (0.0, 1.0, 0.0), (px, nose_tip.y, pz))
        row.append(bm_p.verts.new(surf + Vector((0.0, -0.026, 0.0))))
    p_grid.append(row)

for iv in range(n_pv - 1):
    for iu in range(n_pu - 1):
        f = bm_p.faces.new((p_grid[iv][iu], p_grid[iv][iu+1], p_grid[iv+1][iu+1], p_grid[iv+1][iu]))
        u0, u1 = iu / (n_pu - 1), (iu + 1) / (n_pu - 1)
        v0, v1 = iv / (n_pv - 1), (iv + 1) / (n_pv - 1)
        for loop, uv_val in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
            loop[uv_p].uv = uv_val

bm_pad = bmesh.new()
pad_grid = []
for iv in range(1, n_pv - 1):
    prow = []
    for iu in range(4, n_pu - 4):
        prow.append(bm_pad.verts.new(p_grid[iv][iu].co + Vector((0.0, -0.008, 0.0))))
    pad_grid.append(prow)
for iv in range(len(pad_grid) - 1):
    for iu in range(len(pad_grid[0]) - 1):
        bm_pad.faces.new((pad_grid[iv][iu], pad_grid[iv][iu+1], pad_grid[iv+1][iu+1], pad_grid[iv+1][iu]))

bmesh.ops.solidify(bm_p, geom=list(bm_p.faces), thickness=0.020)
bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
pm = bpy.data.meshes.new("NosePatchBase")
bm_p.to_mesh(pm)
bm_p.free()
for p in pm.polygons:
    p.use_smooth = True
p_obj = bpy.data.objects.new("NosePatchBase", pm)
bpy.context.scene.collection.objects.link(p_obj)
p_obj.data.materials.append(mat_acc_patch)
patch_parts.append(p_obj)

bmesh.ops.solidify(bm_pad, geom=list(bm_pad.faces), thickness=0.010)
bmesh.ops.recalc_face_normals(bm_pad, faces=bm_pad.faces)
pdm = bpy.data.meshes.new("NosePatchPad")
bm_pad.to_mesh(pdm)
bm_pad.free()
for p in pdm.polygons:
    p.use_smooth = True
pad_obj = bpy.data.objects.new("NosePatchPad", pdm)
bpy.context.scene.collection.objects.link(pad_obj)
pad_obj.data.materials.append(mat_acc_patch_pad)
patch_parts.append(pad_obj)
join_to_group("Acc_NosePatch", patch_parts)

# --- ACCESSORY 10: TWIN SCULPTED GOLD CREST CUFF RINGS ---
crest_l_verts = [v.co for v in head_obj.data.vertices if v.co.x > 0.42 and v.co.z > EYE_L.z + 0.72]
crest_l_peak = max(crest_l_verts, key=lambda p: p.z + p.y * 0.35)
cring_parts = []
for side in (-1.0, 1.0):
    tip_pt = Vector((side * crest_l_peak.x, crest_l_peak.y, crest_l_peak.z))
    root_pt = Vector((side * (crest_l_peak.x * 0.56), crest_l_peak.y - 0.62, crest_l_peak.z - 0.28))
    axis = (tip_pt - root_pt).normalized()
    u_vec = axis.cross(Vector((0, 0, 1))).normalized()
    v_vec = axis.cross(u_vec).normalized()

    for r_idx, (frac_tip, r_thick) in enumerate([(0.62, 0.032), (0.76, 0.028)]):
        center = root_pt.lerp(tip_pt, frac_tip)
        ring_pts = []
        for k in range(28):
            a = (k / 28.0) * math.pi * 2.0
            rdir = (u_vec * math.cos(a) + v_vec * math.sin(a)).normalized()
            hit, _, _, _ = head_bvh.ray_cast(center + rdir * 0.60, -rdir, 0.58)
            if hit is not None and (hit - center).length < 0.36:
                ring_pts.append(hit + rdir * (r_thick * 0.52))
            else:
                ring_pts.append(center + rdir * 0.16)

        for _ in range(3):
            ring_pts = [
                (ring_pts[(k - 1) % len(ring_pts)] + ring_pts[k] * 2.0 + ring_pts[(k + 1) % len(ring_pts)]) * 0.25
                for k in range(len(ring_pts))
            ]
        cring_parts.append(create_tube(f"CrestRing_{side}_{r_idx}", ring_pts, r_thick, segs=14, mat=mat_hardware, closed=True))

join_to_group("Acc_CrestRings", cring_parts)

# --- ACCESSORY 11: MARBLED MOTHER-OF-PEARL DISCS IN POLISHED BEZELS ---
disc_parts = []
for side in (-1.0, 1.0):
    lobe = Vector((side * ear_l_lobe.x, ear_l_lobe.y, ear_l_lobe.z))
    disc_r = 0.33
    # Seat the polished clasp at the earlobe piercing.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.052, location=lobe + Vector((side * 0.018, -0.012, 0.0)))
    clasp = bpy.context.active_object
    clasp.name = f"EditorialDiscClasp_{side}"
    for p in clasp.data.polygons:
        p.use_smooth = True
    clasp.data.materials.append(mat_hardware)
    disc_parts.append(clasp)

    # Connect the top of the bezel to the clasp.
    disc_center = lobe + Vector((side * 0.055, -0.015, -disc_r + 0.012))
    yaw_rot = Matrix.Rotation(side * math.radians(-28.0), 3, 'Z') @ Matrix.Rotation(side * math.radians(8.0), 3, 'Y')
    n_disc = 48

    bm_d = bmesh.new()
    uv_d = bm_d.loops.layers.uv.new("UVMap")
    front_v = []
    back_v = []
    for k in range(n_disc):
        a = (k / n_disc) * math.pi * 2.0
        local_ring = Vector((0.0, math.cos(a) * disc_r, math.sin(a) * disc_r))
        p_base = disc_center + (yaw_rot @ local_ring)
        n_face = yaw_rot @ Vector((side, 0.0, 0.0))
        front_v.append(bm_d.verts.new(p_base + n_face * 0.020))
        back_v.append(bm_d.verts.new(p_base - n_face * 0.020))

    n_face = yaw_rot @ Vector((side, 0.0, 0.0))
    cf = bm_d.verts.new(disc_center + n_face * 0.025)
    cb = bm_d.verts.new(disc_center - n_face * 0.025)

    for k in range(n_disc):
        k1 = (k + 1) % n_disc
        a0 = (k / n_disc) * math.pi * 2.0
        a1 = (k1 / n_disc) * math.pi * 2.0
        u0, v0 = 0.5 + 0.49 * math.cos(a0), 0.5 + 0.49 * math.sin(a0)
        u1, v1 = 0.5 + 0.49 * math.cos(a1), 0.5 + 0.49 * math.sin(a1)
        f1 = bm_d.faces.new((cf, front_v[k], front_v[k1]))
        for lp, uv_val in zip(f1.loops, [(0.5, 0.5), (u0, v0), (u1, v1)]):
            lp[uv_d].uv = uv_val
        f2 = bm_d.faces.new((cb, back_v[k1], back_v[k]))
        for lp, uv_val in zip(f2.loops, [(0.5, 0.5), (u1, v1), (u0, v0)]):
            lp[uv_d].uv = uv_val
        bm_d.faces.new((front_v[k], back_v[k], back_v[k1], front_v[k1]))

    bmesh.ops.recalc_face_normals(bm_d, faces=bm_d.faces)
    dm = bpy.data.meshes.new(f"EditorialDiscInlay_{side}")
    bm_d.to_mesh(dm)
    bm_d.free()
    for p in dm.polygons:
        p.use_smooth = True
    d_obj = bpy.data.objects.new(f"EditorialDiscInlay_{side}", dm)
    bpy.context.scene.collection.objects.link(d_obj)
    d_obj.data.materials.append(mat_acc_marble)
    disc_parts.append(d_obj)

    bezel_pts = []
    for k in range(48):
        a = (k / 48.0) * math.pi * 2.0
        local_ring = Vector((0.0, math.cos(a) * (disc_r + 0.014), math.sin(a) * (disc_r + 0.014)))
        bezel_pts.append(disc_center + (yaw_rot @ local_ring))
    bz_obj = create_tube(f"EditorialDiscRim_{side}", bezel_pts, 0.028, segs=16, mat=mat_hardware, closed=True)
    disc_parts.append(bz_obj)
    register_pendulum("Acc_EditorialDiscs", [d_obj, bz_obj], clasp.location.copy(), 7.8, 0.12)

join_to_group("Acc_EditorialDiscs", disc_parts)

# --- ACCESSORY 13: Y2K / ANIME 5-POINT STAR SUNGLASSES (CENTERED ON EYES!) ---
star_sh_parts = []
st_x = EYE_L.x + 0.034
st_z = EYE_L.z + 0.004

def star_lens_point(side, u):
    # Smoothly rounded 5-point star silhouette!
    ang = u * math.pi * 2.0 + math.pi * 0.1
    wave = 0.5 + 0.5 * math.cos(5.0 * (ang - math.pi * 0.5))
    r = 0.195 + 0.125 * (wave ** 1.35)
    px = side * st_x + math.cos(ang) * r
    pz = st_z + math.sin(ang) * r
    wrap_y = gl_y - 0.025 + 0.08 * ((abs(px) - 0.15) ** 2)
    return Vector((px, wrap_y, pz))

for side in (-1.0, 1.0):
    s_pts = [star_lens_point(side, k / 60.0) for k in range(60)]
    star_sh_parts.append(create_tube(f"StarRim_{side}", s_pts, 0.022, segs=14, mat=mat_acc_gold, closed=True, fixed_up=Vector((0, -1, 0))))

    bpy.ops.mesh.primitive_circle_add(vertices=50, radius=1.0, fill_type='TRIFAN', location=(0, 0, 0))
    sl = bpy.context.active_object
    sl.name = f"StarLens_{side}"
    c_st = sum(s_pts, Vector()) / len(s_pts)
    c_st.y -= 0.012
    for v in sl.data.vertices:
        if v.co.length < 0.01:
            v.co = c_st
        else:
            u = (math.atan2(v.co.y, v.co.x) / (math.pi * 2.0)) % 1.0
            v.co = star_lens_point(side, u).lerp(c_st, 0.05)
    sl.data.update()
    for p in sl.data.polygons:
        p.use_smooth = True
    sl.data.materials.append(mat_acc_lens_star)
    star_sh_parts.append(sl)

    # Delicate metallic temple arms
    outer_p = star_lens_point(side, 0.0 if side > 0 else 0.5)
    star_sh_parts.append(curved_temple(f"StarArm_{side}", outer_p, side,
                                       lambda t: 0.018 - t * 0.004, segs=10, mat=mat_acc_gold))

st_bridge = [
    Vector((-0.14, nose_bridge.y - 0.08, st_z + 0.04)),
    Vector((0.0, nose_bridge.y - 0.055, st_z + 0.075)),
    Vector((0.14, nose_bridge.y - 0.08, st_z + 0.04)),
]
star_sh_parts.append(create_tube("StarBridge", st_bridge, 0.018, segs=10, mat=mat_acc_gold))
join_to_group("Acc_StarShades", star_sh_parts)

# --- ACCESSORY 14: EDITORIAL 3D CRYSTAL PEARLS & MICRO-GEMS ON CHEEKBONES & OUTER TEMPLES! ---
gem_parts = []
gem_specs = [
    # Editorial constellation on outer temples & high cheekbones (100% clear of eye sockets & eyelids!)
    (0.58, +0.03, 0.044, False),  # outer-upper temple faceted crystal
    (0.66, -0.10, 0.032, True),   # cheek-temple micro-pearl
    (0.51, -0.23, 0.038, False),  # high cheekbone sparkle crystal
    (0.39, -0.28, 0.027, True),   # mid-cheekbone pearl
    (0.29, -0.24, 0.022, True),   # delicate inner cheekbone micro-pearl
]
for side in (-1.0, 1.0):
    for g_idx, (gx, gz, gr, is_p) in enumerate(gem_specs):
        surf = ray_surface((side * gx, -3.0, EYE_L.z + gz), (0.0, 1.0, 0.0), (side * gx, -1.45, EYE_L.z + gz))
        if is_p:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=gr, location=surf + Vector((0, -gr * 0.45, 0)))
        else:
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=gr, location=surf + Vector((0, -gr * 0.42, 0)))
        g_o = bpy.context.active_object
        # Shape the underside to the cheek. The visible facets retain their height.
        for vertex in g_o.data.vertices:
            dx, dy, dz = vertex.co
            base = front_detail(surf.x + dx, surf.z + dz, 0.017)
            vertex.co.y = base.y - g_o.location.y - (gr - dy) * 0.66
        g_o.data.update()
        g_o.name = f"FaceGem_{side}_{g_idx}"
        for p in g_o.data.polygons:
            p.use_smooth = is_p  # faceted gems stay crisp-cut; pearls stay glossy smooth!
        g_o.data.materials.append(mat_acc_pearl if is_p else mat_acc_gem)
        gem_parts.append(g_o)
join_to_group("Acc_FaceGems", gem_parts)

# --- BROWLINE GLASSES: ACETATE BROW, THIN METAL RIM AND RECESSED OPTICAL LENSES ---
browline_parts = []
for side in (-1.0, 1.0):
    def browline_point(angle):
        c, s = math.cos(angle), math.sin(angle)
        # Squared outer corners and slightly tapered lower rim.
        x = math.copysign(abs(c) ** 0.76, c) * (0.252 + 0.014 * s)
        z = math.copysign(abs(s) ** 0.86, s) * 0.196
        px = side * (gl_x + x)
        return Vector((px, gl_y - 0.021 + 0.19 * abs(px) ** 2, gl_z + z + 0.016 * x))

    outline = [browline_point(math.tau * i / 72) for i in range(72)]
    browline_parts.append(create_tube(f"BrowlineRim_{side}", outline, 0.014, segs=10, mat=mat_acc_metal,
                                     closed=True, fixed_up=Vector((0, -1, 0))))
    upper = [browline_point(math.pi * i / 36) for i in range(37)]
    upper = [p + Vector((0.0, -0.005, 0.009)) for p in upper]
    browline_parts.append(create_tube(f"BrowlineEnamel_{side}", upper,
                                     lambda t: 0.019 + 0.017 * (math.sin(math.pi * t) ** 0.65),
                                     segs=12, mat=mat_acc_frame, fixed_up=Vector((0, -1, 0))))

    lens_center = sum(outline, Vector()) / len(outline) + Vector((0.0, 0.009, 0.0))
    lens_verts = [lens_center] + [p.lerp(lens_center, 0.025) for p in outline]
    lens_faces = [(0, 1 + i, 1 + (i + 1) % len(outline)) for i in range(len(outline))]
    if side < 0:
        lens_faces = [tuple(reversed(face)) for face in lens_faces]
    lens_mesh = bpy.data.meshes.new(f"BrowlineLens_{side}")
    lens_mesh.from_pydata(lens_verts, [], lens_faces)
    lens_mesh.update()
    lens_obj = bpy.data.objects.new(lens_mesh.name, lens_mesh)
    bpy.context.scene.collection.objects.link(lens_obj)
    lens_mesh.materials.append(mat_acc_lens_clear)
    for poly in lens_mesh.polygons:
        poly.use_smooth = True
    browline_parts.append(lens_obj)

    outer = outline[0]
    browline_parts.append(curved_temple(f"BrowlineArm_{side}", outer, side,
                                        lambda t: 0.023 - t * 0.008, segs=10, mat=mat_acc_frame))
    rivet = outer + Vector((0.0, -0.017, 0.022))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.019, location=rivet)
    pin = bpy.context.active_object
    pin.name = f"BrowlineRivet_{side}"
    for vert in pin.data.vertices:
        vert.co.y *= 0.45
    pin.data.materials.append(mat_acc_metal)
    browline_parts.append(pin)

browline_bridge = [
    Vector((i * 0.011, gl_y - 0.018, gl_z + 0.045 + 0.032 * math.cos(i / 6 * math.pi / 2)))
    for i in range(-6, 7)
]
browline_parts.append(create_tube("BrowlineBridge", browline_bridge, 0.015, segs=12, mat=mat_acc_metal))
join_to_group("Acc_Browline", browline_parts)


# --- ENAMEL BROW BAR & DOUBLE-RAIL EAR CUFFS ---
mat_enamel = make_acc_mat("AccHardwareEnamel", (0.075, 0.021, 0.13), rough=0.18, metal=0.18, coat=0.9)


brow_points = [
    front_detail(0.34 + 0.205 * (i / 23), EYE_L.z + 0.342 + 0.105 * (i / 23), 0.048)
    for i in range(24)
]
brow_pin = [
    create_tube("BrowBarFrame", brow_points, lambda t: 0.015 + 0.011 * math.sin(math.pi * t),
                segs=12, mat=mat_hardware),
    create_tube("BrowBarInlay", [p + Vector((0.0, -0.018, 0.0)) for p in brow_points[4:-4]],
                0.010, segs=10, mat=mat_enamel),
]
for i, point in enumerate((brow_points[0], brow_points[-1])):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.030, location=point)
    rivet = bpy.context.active_object
    rivet.name = f"BrowBarEnd_{i}"
    rivet.data.materials.append(mat_hardware)
    for poly in rivet.data.polygons:
        poly.use_smooth = True
    brow_pin.append(rivet)
    brow_pin.append(contact["ear_mount"](
        f"BrowBarSeat_{i}", point.x, point.z, front_detail, mat_hardware, wardrobe["mesh_object"],
    ))
brow_pin_group = join_to_group("Acc_BrowBar", brow_pin)

ear_cuffs = []
for side in (-1.0, 1.0):
    for rail in range(2):
        ear_points = []
        for i in range(25):
            t = i / 24
            x = side * (1.022 + t * 0.163 + rail * 0.016)
            z = EYE_L.z - 0.299 + 0.041 * rail + 0.068 * math.sin(t * math.pi * 0.63)
            ear_points.append(front_detail(x, z, 0.045))
        ear_cuffs.append(create_tube(f"EarCuffRail_{side}_{rail}", ear_points,
                                    lambda t: 0.013 + 0.010 * math.sin(math.pi * t),
                                    segs=10, mat=mat_hardware))
        ear_cuffs.append(create_tube(f"EarCuffInlay_{side}_{rail}", [
            point + Vector((0.0, -0.012, 0.0)) for point in ear_points[5:-5]
        ], 0.008, segs=8, mat=mat_enamel))
    for i, point in enumerate((ear_points[2], ear_points[-3])):
        ear_cuffs.append(contact["ear_mount"](
            f"EarCuffSeat_{side}_{i}", point.x, point.z, front_detail, mat_hardware, wardrobe["mesh_object"],
        ))
join_to_group("Acc_EarCuffs", ear_cuffs)
new_frames = wardrobe["make_frames"](
    edition["eyewear"], gl_x, gl_y, gl_z, curved_temple,
    create_tube, join_to_group, make_acc_mat, mat_acc_lens_clear,
)
extra_jewelry = wardrobe["make_jewelry"](
    edition["jewelry"], ear_l_lobe, front_detail, create_tube, make_acc_mat,
    join_to_group, mat_hardware, mat_acc_pearl, contact["ear_mount"], register_pendulum, keepsakes["make_charm"],
)

# Bind facial accessories to triangles in the neutral skin. Re-evaluate those
# triangles for each expression so the browser can share the head's morph weights.
head_obj.data.calc_loop_triangles()
skin_triangles = [tuple(tri.vertices) for tri in head_obj.data.loop_triangles]
skin_bvh = BVHTree.FromPolygons(basis_coords, skin_triangles, all_triangles=True)
skin_keys = head_obj.data.shape_keys.key_blocks


def bind_skin(point, direction=None):
    if direction is None:
        hit, _, triangle, _ = skin_bvh.find_nearest(point)
    else:
        hit, _, triangle, _ = skin_bvh.ray_cast(point - direction * 0.25, direction, 0.6)
        if hit is None:
            hit, _, triangle, _ = skin_bvh.find_nearest(point)
    indices = skin_triangles[triangle]
    a, b, c = (basis_coords[i] for i in indices)
    ab, ac, ap = b - a, c - a, hit - a
    ab2, ac2, cross = ab.length_squared, ac.length_squared, ab.dot(ac)
    area2 = ab2 * ac2 - cross * cross
    wb = (ac2 * ap.dot(ab) - cross * ap.dot(ac)) / area2
    wc = (ab2 * ap.dot(ac) - cross * ap.dot(ab)) / area2
    return indices, (1.0 - wb - wc, wb, wc)


def anchor_frame(binding, key):
    indices, weights = binding
    a, b, c = (key.data[i].co for i in indices)
    origin = a * weights[0] + b * weights[1] + c * weights[2]
    tangent = (b - a).normalized()
    normal = tangent.cross(c - a).normalized()
    return origin, Matrix((tangent, normal.cross(tangent), normal)).transposed()


def glasses_frame(key):
    nose, left, right = (anchor_frame(binding, key)[0] for binding in glasses_anchors)
    tangent = (left - right).normalized()
    depth = (left + right) * 0.5 - nose
    up = tangent.cross(depth).normalized()
    return nose, Matrix((tangent, up.cross(tangent), up)).transposed()


def bake_accessory_morphs(obj, frames):
    points = [obj.matrix_world @ v.co for v in obj.data.vertices]
    inverse = obj.matrix_world.inverted()
    rest_frames = frames(skin_keys[0])
    offsets = [
        basis.transposed() @ (point - origin)
        for point, (origin, basis) in zip(points, rest_frames)
    ]
    for key in list(skin_keys)[1:]:
        moved = [origin + basis @ offset for (origin, basis), offset in zip(frames(key), offsets)]
        if not any((p - rest).length_squared > 4e-7 for p, rest in zip(moved, points)):
            continue
        if obj.data.shape_keys is None:
            obj.shape_key_add(name="Basis", from_mix=False)
        shape = obj.shape_key_add(name=key.name, from_mix=False)
        for v, point in zip(shape.data, moved):
            v.co = inverse @ point


def bind_rigid_accessory(obj, frame):
    rest_origin, rest_basis = frame(skin_keys[0])
    poses = {}
    for key in list(skin_keys)[1:]:
        origin, basis = frame(key)
        shift = origin - rest_origin
        rotation = (basis @ rest_basis.transposed()).to_quaternion()
        if rotation.w < 0.0:
            rotation.negate()
        if shift.length_squared > 4e-7 or rotation.angle > 0.006:
            poses[key.name] = (shift, rotation)
    rigid_accessories.append((obj, rest_origin, poses))


rigid_accessories = []
front_to_skin = Vector((0.0, 1.0, 0.0))
for gem in gem_parts:
    binding = bind_skin(gem.matrix_world.translation, front_to_skin)
    bind_rigid_accessory(gem, lambda key: anchor_frame(binding, key))

for patch in patch_parts:
    bindings = [bind_skin(patch.matrix_world @ v.co, front_to_skin) for v in patch.data.vertices]
    bake_accessory_morphs(patch, lambda key: [anchor_frame(binding, key) for binding in bindings])

glasses_anchors = [
    bind_skin(nose_bridge.lerp(nose_tip, 0.40), front_to_skin),
    bind_skin(temple_l),
    bind_skin(Vector((-temple_l.x, temple_l.y, temple_l.z))),
]
eyewear_groups = ("Acc_GlassesRound", "Acc_Shades", "Acc_StarShades", "Acc_Visor", "Acc_Browline", *new_frames)
for group in eyewear_groups:
    bind_rigid_accessory(acc_groups[group][0], glasses_frame)

brow_binding = bind_skin(brow_points[len(brow_points) // 2], front_to_skin)
bind_rigid_accessory(brow_pin_group, lambda key: anchor_frame(brow_binding, key))

eyewear_fit = fit["fit_frames"](
    {name: acc_groups[name] for name in eyewear_groups},
    [head_obj, eye_l_obj, eye_r_obj],
    {"patch": (patch_parts, None), "gems": (gem_parts, None), "brow": (brow_pin, brow_pin_group)},
    rigid_accessories,
)
anchors = {obj: (pivot, poses) for obj, pivot, poses in rigid_accessories}
pad_material = make_acc_mat("AccNosePad", (0.20, 0.17, 0.19), rough=0.64, metal=0, coat=0.15)
for group_name in eyewear_groups:
    group, *parts = acc_groups[group_name]
    offsets = eyewear_fit[group]
    bridge = next((p for p in parts if p.name.endswith("Bridge") or p.name == "VisorRail"), None)
    if bridge is None:
        continue
    points = [bridge.matrix_world @ vertex.co for vertex in bridge.data.vertices]
    for side in (-1, 1):
        mount = min(points, key=lambda p: abs(p.x - side * 0.058) + 0.24 * abs(p.z - gl_z))
        added = contact["nose_rest"](
            group_name + ("NoseLeft" if side < 0 else "NoseRight"),
            mount, side, offsets["skin"], front_detail, pad_material, create_tube, wardrobe["mesh_object"],
        )
        for obj, factors in added:
            fit["wear_reach"](obj, factors, max(offsets.values()) - offsets["skin"])
            fit["clear_nose_rest"](obj, anchors[group], offsets, contact_surfaces)
            obj.parent = group
            acc_groups[group_name].append(obj)

def worn_eyewear(name, weights):
    group, *parts = acc_groups[name]
    transform = fit["placement"](anchors[group], weights)
    clearances = eyewear_fit[group]
    near = clearances["skin"]
    travel = max(clearances.values()) - near
    for lift in {max(near, value) for value in clearances.values()}:
        translation = Vector((0.0, -lift, 0.0))
        reach = (lift - near) / travel if travel else 0
        yield fit["face_geometry"](parts, {"wearReach": reach}, lambda point: transform(point) + translation)


headwear_parts = {
    "Beanie": beanie_parts, "Crown": crown_parts, "Halo": halo_parts,
    "Wind-up key": key_parts,
    **{key: acc_groups[key][1:] for key in hat_groups},
    **{item["group"]: acc_groups[item["group"]][1:] for item in saddle_items},
}
for turn in range(1, 8):
    rotation = Matrix.Rotation(math.tau * turn / 8, 3, 'Y')
    grip = fit["tree_for"](key_grip, {}, step=lambda point: key_origin + rotation @ (point - key_origin))
    if any(grip.overlap(scalp) for scalp in contact_surfaces):
        raise RuntimeError("The wind-up key touches the scalp while turning")
for prop, parts in (
    ("Ear cuff", ear_cuffs), ("Brow bar", brow_pin), ("Y2K Pods", pod_parts), *headwear_parts.items(),
    *((key, acc_groups[key][1:]) for key in extra_jewelry),
):
    for pose_name, weights in fit["FIT_POSES"].items():
        body = fit["tree_for"]([head_obj], weights)
        detail = fit["tree_for"](
            parts, weights, anchors,
            fit["placement"](anchors[brow_pin_group], weights) if prop == "Brow bar" else lambda p: p,
        )
        if detail.overlap(body):
            hits = [part.name for part in parts if fit["tree_for"]([part], weights, anchors).overlap(body)]
            raise RuntimeError(f"{prop} intersects the head in {pose_name}: {hits}")
    print(f"{prop} fit: no head intersections in {len(fit['FIT_POSES'])} poses")

hat_states = {
    name: [fit["tree_for"](parts, {"clothSettle": weight}) for weight in ((0, 1) if name in hat_groups else (0,))]
    for name, parts in headwear_parts.items()
}
pods = fit["tree_for"](pod_parts, {})
for name, states in hat_states.items():
    if any(pods.overlap(state) for state in states):
        raise RuntimeError(f"Y2K Pods intersect {name}")
wearable_states = {**hat_states, "Y2K Pods": [pods]}
jewelry_parts = {
    "crest rings": cring_parts, "ear cuffs": ear_cuffs, "hoops": hoop_parts,
    "marble discs": disc_parts, "studs": stud_parts,
    **{key: acc_groups[key][1:] for key in extra_jewelry},
}
for name, parts in jewelry_parts.items():
    jewelry = fit["tree_for"](parts, {})
    for hat, states in wearable_states.items():
        if any(state.overlap(jewelry) for state in states):
            raise RuntimeError(f"{name} intersects {hat}")
for pose_name, weights in fit["FIT_POSES"].items():
    brow_transform = fit["placement"](anchors[brow_pin_group], weights)
    brow = fit["tree_for"](brow_pin, weights, anchors, brow_transform)
    for hat, states in wearable_states.items():
        if any(state.overlap(brow) for state in states):
            raise RuntimeError(f"The brow bar intersects {hat} in {pose_name}")
    for name in eyewear_groups:
        for points, faces in worn_eyewear(name, weights):
            worn = BVHTree.FromPolygons(points, faces)
            for hat, states in wearable_states.items():
                if any(state.overlap(worn) for state in states):
                    raise RuntimeError(f"{name} intersects {hat} in {pose_name}")
print("Wearable layers: clear of visible jewelry, the brow bar, and fitted eyewear")

# Check the four corners and axes of the intended swing range. Keep the earlobe
# contact beyond the pivot's hardware fixed and shorten any swing that would clip.
scalps = [fit["tree_for"]([head_obj], weights) for weights in fit["FIT_POSES"].values()]
visible_wearables = [state for states in wearable_states.values() for state in states]
for swing in pendulums:
    origin = swing["origin"]
    points, faces = fit["face_geometry"](swing["parts"], {})
    free_faces = [face for face in faces if all((points[i] - origin).length > 0.095 for i in face)]
    for _ in range(5):
        limit = swing["limit"]
        for pitch, roll in [(x, z) for x in (-limit, 0, limit) for z in (-limit, 0, limit) if x or z]:
            turn = Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(-roll, 3, 'Y')
            moved = [origin + turn @ (p - origin) for p in points]
            motion = BVHTree.FromPolygons(moved, free_faces)
            if any(motion.overlap(body) for body in (*scalps, *visible_wearables)):
                break
        else:
            break
        swing["limit"] *= 0.72
    else:
        raise RuntimeError(f"{swing['group']} cannot swing clear of the head at {tuple(origin)}")
print(f"Jewelry motion: checked {len(pendulums)} ear pivots against the head and visible headwear")

# =========================================================
# 13. NORMALIZE & EXPORT DRACO-COMPRESSED HEAD GLB + TEXTURED ACCESSORIES GLB!
# =========================================================
pts = [v.co for v in head_obj.data.vertices]
mins = Vector((min(v.x for v in pts), min(v.y for v in pts), min(v.z for v in pts)))
maxs = Vector((max(v.x for v in pts), max(v.y for v in pts), max(v.z for v in pts)))
head_center = Vector((0.0, (mins.y + maxs.y) * 0.5, (mins.z + maxs.z) * 0.5))
height = maxs.z - mins.z
scale = 1.82 / height

print(f"Final v10 Chibi Head width={maxs.x - mins.x:.3f}, height={height:.3f}, scale={scale:.4f}")

# Print exact normalized cheek & eye coordinates for shader-driven blush/makeup/tattoos!
cheek_l_norm = (Vector((0.52, -1.36, 15.96)) - head_center) * scale
eye_l_norm = (EYE_L - head_center) * scale
mouth_norm = (Vector((0.0, MOUTH_Y, MOUTH_Z)) - head_center) * scale
nose_norm = (nose_bridge - head_center) * scale
print(f"Normalized Landmarks (glTF X,Y,Z): CheekL=({cheek_l_norm.x:.3f},{cheek_l_norm.z:.3f},{-cheek_l_norm.y:.3f}) EyeL=({eye_l_norm.x:.3f},{eye_l_norm.z:.3f},{-eye_l_norm.y:.3f}) Mouth=({mouth_norm.x:.3f},{mouth_norm.z:.3f},{-mouth_norm.y:.3f}) Nose=({nose_norm.x:.3f},{nose_norm.z:.3f},{-nose_norm.y:.3f})")

root = bpy.data.objects.new("FetumojiRoot", None)
bpy.context.scene.collection.objects.link(root)

head_parts = [
    head_obj, eye_l_obj, eye_r_obj,
    teeth_upper_obj, teeth_lower_obj, gum_upper_obj, gum_lower_obj,
    tongue_obj, mouth_dome_obj,
]

for o in head_parts:
    if o in (eye_l_obj, eye_r_obj):
        o.location = (o.location - head_center) * scale
        o.data.transform(Matrix.Scale(scale, 4))
    else:
        if o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                kb.value = 0.0
                for pt in kb.data:
                    pt.co = (pt.co - head_center) * scale
        else:
            for v in o.data.vertices:
                v.co = (v.co - head_center) * scale
        o.data.update()
        o.data.validate()
    o.parent = root

# Export DRACO-COMPRESSED HEAD GLB with LOSSLESS Color (COLOR_0) + _LOOKDEV!
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
for o in head_parts:
    o.select_set(True)

bpy.ops.export_scene.gltf(
    filepath=OUT_HEAD_GLB,
    export_format='GLB',
    use_selection=True,
    export_morph=True,
    export_morph_normal=False,
    export_normals=True,
    export_texcoords=True,
    export_vertex_color='ACTIVE',
    export_all_vertex_colors=False,
    export_attributes=True,
    export_materials='EXPORT',
    export_yup=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14,
    export_draco_normal_quantization=10,
    export_draco_color_quantization=10,
    export_draco_generic_quantization=12,
)
print(f"Exported v10 Draco Head GLB: {OUT_HEAD_GLB} ({os.path.getsize(OUT_HEAD_GLB) / 1024:.1f} KB)")

# Normalize, generate clean box UVs on any accessory missing explicit UVs, & export ACCESSORIES GLB!
acc_root = bpy.data.objects.new("AccessoriesRoot", None)
bpy.context.scene.collection.objects.link(acc_root)

to_gltf = Matrix.Rotation(-math.pi / 2, 3, 'X')
axes_rotation = to_gltf.to_quaternion()
for obj, offsets in eyewear_fit.items():
    obj["faceFit"] = json.dumps({key: value * scale for key, value in offsets.items()})

for obj, origin, poses in rigid_accessories:
    normalized_poses = {}
    for name, (shift, rotation) in poses.items():
        q = axes_rotation @ rotation @ axes_rotation.inverted()
        normalized_poses[name] = [*list(to_gltf @ (shift * scale)), q.x, q.y, q.z, q.w]
    obj["skinAnchor"] = json.dumps({
        "pivot": list(to_gltf @ ((origin - head_center) * scale)),
        "poses": normalized_poses,
    }, separators=(",", ":"))

all_acc_objs = []
swing_parents = {}
key_pivot = bpy.data.objects.new("WindUpKeyPivot", None)
bpy.context.scene.collection.objects.link(key_pivot)
key_pivot.parent = key_group
key_pivot.location = (key_origin - head_center) * scale
all_acc_objs.append(key_pivot)
for part in key_grip:
    swing_parents[part] = key_pivot, key_origin
for name, group, moving, origin in costume_pivots:
    pivot = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.parent = group
    pivot.location = (origin - head_center) * scale
    all_acc_objs.append(pivot)
    for part in moving:
        swing_parents[part] = pivot, origin
for swing in pendulums:
    group = swing["group"]
    suffix = "L" if swing["origin"].x > 0 else "R"
    pivot = bpy.data.objects.new(group + "Swing_" + suffix, None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.parent = acc_groups[group][0]
    pivot.location = (swing["origin"] - head_center) * scale
    pivot["pendulum"] = [swing["frequency"], swing["limit"]]
    all_acc_objs.append(pivot)
    for part in swing["parts"]:
        swing_parents[part] = pivot, swing["origin"]
for gname, objs in acc_groups.items():
    grp = objs[0]
    grp.parent = acc_root
    all_acc_objs.append(grp)
    for o in objs[1:]:
        o.data.transform(o.matrix_world, shape_keys=True)
        o.matrix_world = Matrix.Identity(4)
        parent, origin = swing_parents.get(o, (grp, head_center))
        o.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-origin), shape_keys=True)
        assign_box_uvs(o.data, uv_scale=2.6)
        o.data.update()
        o.data.validate()
        o.parent = parent
        all_acc_objs.append(o)

bpy.ops.object.select_all(action='DESELECT')
acc_root.select_set(True)
for o in all_acc_objs:
    o.select_set(True)

bpy.ops.export_scene.gltf(
    filepath=OUT_ACC_GLB,
    export_format='GLB',
    use_selection=True,
    export_morph=True,
    export_morph_normal=False,
    export_normals=True,
    export_texcoords=True,
    export_extras=True,
    export_materials='EXPORT',
    export_yup=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
print(f"Exported Draco Accessories GLB: {OUT_ACC_GLB} ({os.path.getsize(OUT_ACC_GLB) / 1024:.1f} KB)")
runpy.run_path(str(ROOT / "scripts" / "verify_fetumoji_models.py"))["verify_models"](options.output_dir)

# =========================================================
# 14. RENDER 5 V9 VERIFICATION CHECKS (CHIBI PROPORTIONS, ^ ^ LAUGH, SLEEPY+PATCH, BEANIE+RINGS, SHADES+CANS!)
# =========================================================
if options.renders is None:
    sys.exit(0)
options.renders.mkdir(parents=True, exist_ok=True)

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 28
scene.cycles.use_denoising = False
scene.render.resolution_x = 512
scene.render.resolution_y = 512
scene.view_settings.view_transform = 'AgX'

world = bpy.data.worlds.new("AppleStudioWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.94, 0.95, 0.97, 1.0)
    bg.inputs[1].default_value = 0.55

def add_area_light(name, loc, target, energy, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, type='AREA')
    ld.energy = energy
    ld.size = size
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return lo

add_area_light("Key", (2.0, -3.2, 2.2), (0, 0, 0), 95, 1.3, (1.0, 0.985, 0.965))
add_area_light("Fill", (-2.6, -2.0, 0.3), (0, 0, 0), 30, 2.4, (0.88, 0.94, 1.0))
add_area_light("Rim", (0.0, 2.6, 2.0), (0, 0, 0), 65, 1.8, (0.95, 0.97, 1.0))

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 58
cam_obj = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

morph_objs = [head_obj, teeth_upper_obj, gum_upper_obj, teeth_lower_obj, gum_lower_obj, tongue_obj]

def set_acc_visible(active_names):
    for gname, objs in acc_groups.items():
        vis = gname in active_names
        for o in objs:
            o.hide_render = not vis

def render_shot(filename, cam_loc, target=(0, 0, 0.02), shapes=None, accs=()):
    set_acc_visible(set(accs))
    for o in morph_objs:
        if o and o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                kb.value = 0.0
    if shapes:
        for k, val in shapes.items():
            for o in morph_objs:
                if o and o.data.shape_keys and k in o.data.shape_keys.key_blocks:
                    o.data.shape_keys.key_blocks[k].value = val
    cam_obj.location = Vector(cam_loc)
    cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(options.renders / filename)
    bpy.ops.render.render(write_still=True)

render_shot("smile.png", (0.15, -1.95, -0.44), target=(0.0, 0.0, -0.50), shapes={
    "mouthSmileLeft": 0.95, "mouthSmileRight": 0.95, "jawOpen": 0.56
})
render_shot("laugh.png", (0.65, -2.15, -0.35), target=(0.0, 0.0, -0.48), shapes={
    "mouthSmileLeft": 1.0, "mouthSmileRight": 1.0, "jawOpen": 0.86, "eyeHappyLeft": 1.0, "eyeHappyRight": 1.0
})
render_shot("cheeky.png", (0.25, -2.05, -0.40), target=(0.0, 0.0, -0.48), shapes={
    "mouthSmileLeft": 0.88, "mouthSmileRight": 0.82, "jawOpen": 0.66, "tongueOut": 1.0
})
render_shot("front.png", (0.0, -3.65, 0.02))
render_shot("beanie_back.png", (1.25, 3.55, 0.12), accs=("Acc_Beanie",))
