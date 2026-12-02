"""Check the model nodes and expression bindings required by the web studio."""
import argparse
import json
import math
from pathlib import Path
import struct


def read_glb(path):
    with path.open("rb") as file:
        magic, version, size = struct.unpack("<4sII", file.read(12))
        length, chunk_type = struct.unpack("<I4s", file.read(8))
        if (magic, version, size, chunk_type) != (b"glTF", 2, path.stat().st_size, b"JSON"):
            raise ValueError(f"{path.name} has an invalid glTF header")
        return json.loads(file.read(length))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def morphs(document, node):
    mesh = document["meshes"][node["mesh"]]
    names = set(mesh.get("extras", {}).get("targetNames", []))
    require(
        all(len(p.get("targets", [])) == len(names) for p in mesh["primitives"]),
        f"{node['name']} has incomplete morph geometry",
    )
    return names


def verify_models(output):
    head = read_glb(output / "fetumoji_head.glb")
    accessories = read_glb(output / "fetumoji_accessories.glb")
    head_nodes = {node["name"]: node for node in head["nodes"]}
    acc_nodes = {node["name"]: node for node in accessories["nodes"]}

    skin_morphs = morphs(head, head_nodes["FetumojiHead"])
    require({"eyeBlinkLeftCurve", "eyeBlinkRightCurve"} <= skin_morphs, "The eyelids need their mid-blink correction")
    require(
        {"jawOpen", "eyeBlinkLeft", "eyeBlinkRight", "mouthSmileLeft", "mouthSmileRight",
         "cheekPuff", "noseSneerLeft", "noseSneerRight",
         "speechSeal", "speechBite"} <= skin_morphs,
        "Head is missing a required expression",
    )
    require("beanieSeat" not in skin_morphs, "The beanie must fit without reshaping the head")
    require(not ({"cheekPullLeft", "cheekPullRight"} & skin_morphs), "Retired cheek-pull shapes are still exported")
    require(not any("EarTrumpet" in name for name in acc_nodes), "The retired ear trumpet is still exported")
    for part in ("TeethUpper", "TeethLower", "GumUpper", "GumLower", "Tongue"):
        require("jawOpen" in morphs(head, head_nodes[part]), f"{part} no longer follows the jaw")

    for part in ("NosePatchBase", "NosePatchPad"):
        patch_morphs = morphs(accessories, acc_nodes[part])
        require(
            {"noseSneerLeft", "noseSneerRight"} <= patch_morphs <= skin_morphs,
            f"{part} is missing compatible nose morphs",
        )
    gem_names = [name for name in acc_nodes if name.startswith("FaceGem_")]
    require(len(gem_names) == 10, "The face gem set is incomplete")
    require("speechTongue" in morphs(head, head_nodes["Tongue"]), "Tongue is missing its speech shape")
    require({"jawLeft", "jawRight", "mouthFunnel"} <= morphs(head, head_nodes["Tongue"]),
            "The tongue must track the lower jaw and rounded vowels")
    require(any(m["name"] == "LowerGumMat" for m in head["materials"]), "The lower gum needs its dark lining material")
    for part in ("PirateLeatherCup", "VandalBandanaPanel", "VandalKnot", "ScouterDisplay", "ScouterCeramicReceiver", "DevilPerchedFoot"):
        require("mesh" in acc_nodes.get(part, {}), f"{part} is missing from the costume wardrobe")
    for pivot in ("DevilBodyPivot", "DevilTailPivot"):
        require(acc_nodes.get(pivot, {}).get("children"), f"{pivot} needs articulated geometry")
    catalog = json.loads((Path(__file__).resolve().parents[1] / "src" / "wardrobeEdition.json").read_text())
    for products in catalog.values():
        for item in products.values():
            node = acc_nodes.get(item["group"], {})
            require(bool(node.get("children")), f"{item['label']} is missing geometry")
    require("Acc_BucketHat" not in acc_nodes, "The felt beret replaces the bucket hat")
    frame_names = ["Acc_GlassesRound", "Acc_Shades", "Acc_StarShades", "Acc_Visor", "Acc_Browline"] + [item["group"] for item in catalog["eyewear"].values()]
    for part in gem_names + frame_names + ["Acc_BrowBar"]:
        anchor = json.loads(acc_nodes[part]["extras"]["skinAnchor"])
        poses = anchor["poses"]
        require(poses and set(poses) <= skin_morphs, f"{part} is missing compatible skin anchors")
        require(len(anchor["pivot"]) == 3 and all(len(pose) == 7 for pose in poses.values()),
                f"{part} contains an invalid skin transform")

    for name in frame_names:
        fit = json.loads(acc_nodes[name]["extras"]["faceFit"])
        require(set(fit) == {"skin", "patch", "gems", "brow"}, f"{name} has incomplete layer clearance")
        require(all(math.isfinite(gap) and gap > 0.0 for gap in fit.values()), f"{name} has invalid offsets")
    for name in frame_names:
        for side in ("Left", "Right"):
            support = name + "Nose" + side + "Pad"
            require("mesh" in acc_nodes.get(support, {}), f"{name} is missing its {side.lower()} nose pad")
    for item in catalog["headwear"].values():
        if item.get("mount") == "saddle":
            require("mesh" in acc_nodes.get(item["group"] + "Footing", {}), f"{item['label']} needs a fitted saddle")
            continue
        crown = acc_nodes.get(item["group"] + "Felt", {})
        require("mesh" in crown and "clothSettle" in morphs(accessories, crown),
                f"{item['label']} is missing crown movement")
        require(crown.get("extras", {}).get("sewnShell") is True, f"{item['label']} needs a joined shell")
    halo_parts = [accessories["nodes"][i]["name"] for i in acc_nodes["Acc_Halo"]["children"]]
    require(halo_parts == ["SculptedHalo"], "The floating halo should contain only its ring")
    require(acc_nodes["Acc_CourtCapFelt"].get("extras", {}).get("openCrown") is True,
            "The visor should leave the crown exposed")
    require("mesh" in acc_nodes.get("CrownPaddedFooting", {}), "The crown is missing its padded footing")
    for side in ("L", "R"):
        for part in ("Shell", "Stem", "Mic", "StemInlay", "Vent", "Indicator"):
            node = f"Y2KPod{side}{part}"
            require("mesh" in acc_nodes.get(node, {}), f"{node} is missing its earbud geometry")
    require(acc_nodes.get("WindUpKeyPivot", {}).get("children") and "mesh" in acc_nodes.get("WindUpKeySeat", {}),
            "The wind-up key needs its fitted seat and moving grip")
    hardware = next((m for m in accessories["materials"] if m["name"] == "AccHardware"), {})
    pbr = hardware.get("pbrMetallicRoughness", {})
    rgb = pbr.get("baseColorFactor", [])
    require(pbr.get("metallicFactor", 0) >= 0.95 and len(rgb) == 4 and rgb[0] <= rgb[1] <= rgb[2],
            "Jewelry needs cool polished hardware")
    beanie = acc_nodes["CrestBeanie"]
    require("mesh" in beanie and beanie.get("extras", {}).get("sewnShell") is True,
            "The beanie needs a continuous shell and hem")
    require("BeanieCuff" not in acc_nodes and "BeanieSeatLining" not in acc_nodes,
            "The beanie hem must be part of the cloth mesh")
    require(sum(name.startswith("EarCuffRail_") for name in acc_nodes) == 4, "The double-rail cuffs are incomplete")
    for group in ("Acc_EarHoops", "Acc_EditorialDiscs", "Acc_PearlDrop", "Acc_ChainLink", "Acc_MoonDrop",
                  "Acc_RibbonDrop", "Acc_DecoFan", "Acc_PrismDrop", "Acc_SafetyPin", "Acc_ChimeDrop",
                  "Acc_LostKeys", "Acc_LaundryDay", "Acc_RainCheck"):
        for side in ("L", "R"):
            node = acc_nodes.get(f"{group}Swing_{side}", {})
            motion = node.get("extras", {}).get("pendulum", [])
            require(node.get("children") and len(motion) == 2 and 0 < motion[1] <= 0.15,
                    f"{group} needs a fitted {side} pivot")
    print("Verified jaw morphs, fitted wardrobe geometry, and accessory pivots.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output",
        nargs="?",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "public" / "models",
    )
    verify_models(parser.parse_args().output)
