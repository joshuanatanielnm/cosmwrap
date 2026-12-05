#!/usr/bin/env python3
"""Fallback image fetch: pulls a public GHCR image via the registry HTTP API and
pipes it into `docker load`. Used only when `docker pull` fails (e.g. old Docker
Desktop daemons that get `denied` from ghcr.io for anonymous pulls).

usage: fetch-image.py ghcr.io/cosmos/simapp:0.53.4 [arch]
"""
import io, json, os, subprocess, sys, tarfile, urllib.request

ref = sys.argv[1]
arch = sys.argv[2] if len(sys.argv) > 2 else "arm64"
host, rest = ref.split("/", 1)
repo, tag = rest.rsplit(":", 1)
base = f"https://{host}/v2/{repo}"

tok = json.load(urllib.request.urlopen(f"https://{host}/token?scope=repository:{repo}:pull"))["token"]

def get(url, accept=None):
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {tok}"})
    if accept:
        req.add_header("Accept", accept)
    return urllib.request.urlopen(req).read()

ACC = ",".join([
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.v2+json",
])
idx = json.loads(get(f"{base}/manifests/{tag}", ACC))
if "manifests" in idx:
    m = next(m for m in idx["manifests"] if m.get("platform", {}).get("architecture") == arch and m["platform"].get("os") == "linux")
    man = json.loads(get(f"{base}/manifests/{m['digest']}", ACC))
else:
    man = idx

buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w") as tf:
    def add(name, data):
        ti = tarfile.TarInfo(name); ti.size = len(data); tf.addfile(ti, io.BytesIO(data))
    cfg_digest = man["config"]["digest"]
    cfg_name = cfg_digest.split(":")[1] + ".json"
    add(cfg_name, get(f"{base}/blobs/{cfg_digest}"))
    layers = []
    for i, l in enumerate(man["layers"]):
        print(f"layer {i+1}/{len(man['layers'])} {l['size']} bytes", file=sys.stderr)
        name = l["digest"].split(":")[1] + "/layer.tar"
        add(name, get(f"{base}/blobs/{l['digest']}"))
        layers.append(name)
    add("manifest.json", json.dumps([{"Config": cfg_name, "RepoTags": [ref], "Layers": layers}]).encode())

subprocess.run([os.environ.get("DOCKER", "docker"), "load"], input=buf.getvalue(), check=True)
